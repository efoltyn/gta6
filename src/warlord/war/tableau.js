/* ============================================================
   warlord/war/tableau.js — THE PIECES BESIDE THE ARMIES (WAR.tableau)

   view.js paints the ground, the towns, the regiments and their standards.
   This is the rest of the table: what an army travels with and what it
   leaves on the land. Nothing here decides anything. Every piece is read off
   the sim the moment it is drawn, so what you see is what is true:

     a fleet      warships with your colour on the sail and the oars going;
                  the ones nobody is using lie at anchor off their own ports
     elephants    walking either side of the regiment, one for every fourteen
     ox carts     one for every week of bread left. No carts, no bread
     tents        when an army has been standing somewhere a few days
     a siege      stakes and a ditch closing round the town as the works go
                  on, towers when it is nearly done, the besiegers' camp
     wrecks       going down for two days after a sea fight
     a rider      on the road from the capital with whatever they decided
     a triumph    the army coming home through its own gate

   Every kind is one instanced mesh. The limbs move in the vertex shader.
   Sizes are in the painted soldier's own metres (he is 1.8 tall).
============================================================ */
(function () {
  "use strict";
  const G0 = typeof window !== "undefined" ? window : globalThis;
  const W = ((G0.CBZ = G0.CBZ || {}).warlord = G0.CBZ.warlord || {});
  const WAR = (W.war = W.war || {});
  const T = (WAR.tableau = WAR.tableau || {});
  if (typeof document === "undefined") return;

  let K = null, THREE = null, O = null;                 // the view's own tools, lent at mount
  let P = {}, ports = [], puffs = [], frac = 0, now = 0, wonAt = -1;
  const TAU = Math.PI * 2, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const WOOD = [0.36, 0.24, 0.13], DARK = [0.2, 0.13, 0.08], PITCH = [0.13, 0.09, 0.07], HIDE = [0.52, 0.41, 0.27], ROPE = [0.6, 0.5, 0.33], BRONZE = [0.6, 0.44, 0.17], SKIN = [0.62, 0.43, 0.3], WHITE = [1, 1, 1];

  /* ---------------------------------------------------------------- shapes */
  // a skin stretched over ribs: every rib is the same number of [x, y, z]
  function loft(ribs) {
    const v = [];
    for (let i = 0; i < ribs.length - 1; i++) for (let k = 0; k < ribs[i].length - 1; k++) {
      const a = ribs[i][k], b = ribs[i][k + 1], c = ribs[i + 1][k], d = ribs[i + 1][k + 1];
      v.push.apply(v, a.concat(b, c, b, d, c));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3)); return g;
  }
  const ball = function (r, sx, sy, sz, a, b) { const g = new THREE.SphereGeometry(r, a || 8, b || 6); g.scale(sx, sy, sz); return g; };
  const rod = function (r0, r1, h, n) { return new THREE.CylinderGeometry(r0, r1, h, n || 6); };
  // a rod from one point to another
  function strut(p, a, b, r0, r1, col, n) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), g = rod(r1, r0, L, n || 5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L)));
    K.part(p, g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, col);
  }
  // legs that walk, a head that nods: driven off the view's one clock, out of step from piece to piece
  // (z0..z1 is where its legs are, so a cart's wheels do not try to walk)
  function walker(rate, hip, amp, z0, z1, mat) {
    const m = mat || K.vcMat(), u = { uW: { value: rate }, uHip: { value: hip }, uAmp: { value: amp }, uLeg: { value: new THREE.Vector2(z0, z1) } };
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uT = K.clock; sh.uniforms.uW = u.uW; sh.uniforms.uHip = u.uHip; sh.uniforms.uAmp = u.uAmp; sh.uniforms.uLeg = u.uLeg;
      sh.vertexShader = "uniform float uT;uniform float uW;uniform float uHip;uniform float uAmp;uniform vec2 uLeg;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nfloat wph=0.0;\n#ifdef USE_INSTANCING\nwph=instanceMatrix[3].x*2.3+instanceMatrix[3].z*3.1;\n#endif\n" +
        "transformed.z+=sin(uT*uW+wph+(position.x*position.z>0.0?0.0:3.1416))*uAmp*max(uHip-position.y,0.0)*step(uLeg.x,position.z)*step(position.z,uLeg.y);\n" +
        "transformed.y+=abs(sin(uT*uW+wph))*uAmp*0.12*step(uHip,position.y);");
    };
    return m;
  }

  function shipGeos() {
    const hull = [], sail = [], oars = [], wake = [];
    const S = [-3.6, -3.1, -2.3, -1.2, 0, 1.2, 2.2, 2.9, 3.4], half = function (z) { return 0.56 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z) / 3.62, 2.6)), 0.7) + 0.03; };
    const deck = function (z) { return 0.62 + (z < -1.8 ? Math.pow((-z - 1.8) / 1.8, 1.7) * 0.95 : z > 2.2 ? (z - 2.2) * 0.32 : 0); }, keel = function (z) { return z < -2.3 ? (-z - 2.3) * 0.55 - 0.22 : -0.22; };
    const line = function (f) { return S.map(function (z) { const w = half(z); return f(z, w, deck(z), keel(z)); }); };
    for (const s of [-1, 1]) {
      hull.push({ geo: loft(line(function (z, w, d, k) { return [[0, k, z], [s * w * 0.75, k + 0.2, z], [s * w, k + 0.5, z]]; })), color: PITCH });
      hull.push({ geo: loft(line(function (z, w, d, k) { return [[s * w, k + 0.5, z], [s * w * 1.05, d - 0.12, z]]; })), color: WOOD });
      hull.push({ geo: loft(line(function (z, w, d) { return [[s * w * 1.05, d - 0.12, z], [s * w * 1.08, d + 0.04, z]]; })), color: [0.52, 0.17, 0.1] });
      K.part(hull, new THREE.CircleGeometry(0.1, 8), s * 0.3, 0.52, 3.02, [0.93, 0.9, 0.82], 0, s * 1.25);          // the painted eye that finds the way
      for (let i = 0; i < 11; i++) { const z = -2 + i * 0.4; strut(oars, [s * 0.5, 0.42, z], [s * 1.55, -0.12, z - 0.1], 0.02, 0.02, ROPE, 3); K.box(oars, 0.24, 0.02, 0.09, s * 1.58, -0.12, z - 0.1, WOOD); }
      const a = [[s * 0.35, 0.02, 2.4], [s * 0.6, 0.02, 2.4]], b = [[s * 2.3, 0.02, -6.4], [s * 2.8, 0.02, -6.4]]; wake.push({ geo: loft([a, b]), color: WHITE });
      const c = [[s * 0.1, 0.02, -3.2], [s * 0.5, 0.02, -3.2]], d = [[s * 0.2, 0.02, -8], [s * 0.7, 0.02, -8]]; wake.push({ geo: loft([c, d]), color: WHITE });
    }
    hull.push({ geo: loft(line(function (z, w, d) { return [[-w, d - 0.06, z], [w, d - 0.06, z]]; })), color: [0.45, 0.33, 0.2] });
    strut(hull, [0, 0.04, 3.2], [0, -0.02, 4.1], 0.13, 0.05, BRONZE);                                               // the ram
    strut(hull, [0, 1.35, -3.5], [0, 2.1, -3.15], 0.07, 0.05, WOOD); strut(hull, [0, 2.1, -3.15], [0, 2.15, -2.75], 0.05, 0.03, [0.52, 0.17, 0.1]);   // the curled stern
    strut(hull, [0, 0.5, 0.35], [0, 3.5, 0.35], 0.07, 0.045, WOOD); strut(hull, [-1.15, 3.1, 0.4], [1.15, 3.1, 0.4], 0.04, 0.04, WOOD);
    for (const e of [[0, 0.9, 3.1], [0, 1.4, -3.1]]) strut(hull, [0, 3.45, 0.35], e, 0.012, 0.012, ROPE, 3);
    for (let i = 0; i < 6; i++) { const z = -2 + i * 0.75; K.part(hull, rod(0.09, 0.12, 0.5, 5), (i % 2 ? 0.2 : -0.2), 0.8, z, [0.5, 0.22, 0.14]); K.part(hull, ball(0.09, 1, 1, 1, 5, 4), (i % 2 ? 0.2 : -0.2), 1.13, z, BRONZE); }
    // the sail bellies forward, with a darker band across it
    for (let r = 0; r < 4; r++) {
      const rib = function (q) { const y = 3.06 - q * 0.52, L = []; for (let k = 0; k <= 6; k++) { const u = k / 6 * 2 - 1; L.push([u * (1.08 - q * 0.02), y, 0.46 + (1 - u * u) * 0.5 * Math.sin(Math.min(1, q / 4 + 0.12) * Math.PI)]); } return L; };
      sail.push({ geo: loft([rib(r), rib(r + 1)]), color: r === 1 ? [0.55, 0.55, 0.55] : [0.96, 0.96, 0.96] });
    }
    return { hull: K.mergeParts(hull), sail: K.mergeParts(sail), oars: K.mergeParts(oars), wake: K.mergeParts(wake) };
  }
  function elephantGeos() {
    const b = [], c = [], G = [0.33, 0.3, 0.28], D = [0.25, 0.22, 0.21];
    K.part(b, ball(0.8, 0.88, 0.94, 1.32), 0, 1.92, 0, G); K.part(b, ball(0.52, 0.92, 1.06, 1), 0, 2.38, 1.28, G); K.part(b, ball(0.3, 1.1, 0.6, 0.8), 0, 2.78, 1.2, G);
    for (const s of [-1, 1]) {
      K.part(b, ball(0.46, 0.16, 1.05, 0.8, 7, 5), s * 0.58, 2.3, 1.02, D, 0, s * 0.35);
      for (const z of [-0.72, 0.66]) { K.part(b, rod(0.24, 0.21, 1.4, 7), s * 0.4, 0.7, z, G); K.part(b, rod(0.235, 0.245, 0.12, 7), s * 0.4, 0.06, z, D); }
      strut(b, [s * 0.22, 2.02, 1.66], [s * 0.3, 1.72, 2.06], 0.06, 0.05, [0.88, 0.84, 0.72]); strut(b, [s * 0.3, 1.72, 2.06], [s * 0.27, 1.86, 2.42], 0.05, 0.012, [0.88, 0.84, 0.72]);
    }
    const tr = [[0, 2.2, 1.7], [0, 1.72, 1.98], [0, 1.2, 2.02], [0, 0.76, 1.94], [0, 0.5, 2.1]]; for (let i = 0; i < 4; i++) strut(b, tr[i], tr[i + 1], 0.2 - i * 0.04, 0.17 - i * 0.04, G, 7);
    strut(b, [0, 2.0, -1.03], [0, 1.2, -1.2], 0.05, 0.03, D);
    // the tower on its back, two men in it, the mahout on the neck
    K.box(b, 0.98, 0.07, 1.16, 0, 2.74, -0.1, WOOD); for (const x of [-0.45, 0.45]) for (const z of [-0.62, 0.42]) K.box(b, 0.07, 0.75, 0.07, x, 3.1, z, DARK);
    for (const q of [[-0.2, 3.35, -0.3], [0.2, 3.35, 0.12], [0, 3.05, 1.0]]) { K.part(b, ball(0.13, 1, 1, 1, 6, 4), q[0], q[1] + 0.42, q[2], SKIN); K.part(b, ball(0.15, 1, 0.8, 1, 6, 4), q[0], q[1] + 0.49, q[2], BRONZE); }
    strut(b, [0.32, 2.9, 0.2], [0.42, 4.7, 0.5], 0.025, 0.02, WOOD);
    K.part(c, ball(0.83, 0.92, 0.9, 0.94), 0, 1.98, -0.1, [0.8, 0.8, 0.8]);                                        // the cloth over him
    for (const s of [-1, 1]) { K.box(c, 0.05, 0.42, 1.06, s * 0.46, 3.0, -0.1, WHITE); K.box(c, 0.88, 0.42, 0.05, 0, 3.0, -0.1 + s * 0.52, [0.86, 0.86, 0.86]); }
    for (const q of [[-0.2, 3.35, -0.3], [0.2, 3.35, 0.12], [0, 3.05, 1.0]]) K.part(c, rod(0.13, 0.17, 0.5, 6), q[0], q[1] + 0.06, q[2], [0.92, 0.92, 0.92]);
    return { body: K.mergeParts(b), cloth: K.mergeParts(c) };
  }
  function cartGeo() {
    const p = [], ox = [0.42, 0.3, 0.2], g = new THREE.TorusGeometry(0.44, 0.05, 4, 12); g.rotateY(Math.PI / 2);
    for (const s of [-1, 1]) { p.push({ geo: g.clone().translate(s * 0.62, 0.47, -1.1), color: DARK }); for (let k = 0; k < 3; k++) { const b = new THREE.BoxGeometry(0.04, 0.84, 0.05); b.rotateX(k * Math.PI / 3); K.part(p, b, s * 0.62, 0.47, -1.1, WOOD); } K.box(p, 0.05, 0.3, 1.7, s * 0.5, 0.86, -1.1, WOOD); }
    g.dispose(); K.box(p, 1.0, 0.07, 1.75, 0, 0.7, -1.1, WOOD); K.box(p, 1.25, 0.07, 0.07, 0, 0.47, -1.1, DARK); strut(p, [0, 0.72, -0.3], [0, 0.95, 1.25], 0.045, 0.04, WOOD);
    for (let i = 0; i < 7; i++) K.part(p, ball(0.26, 1, 0.75, 1.25, 6, 5), (i % 2 ? 0.22 : -0.22), 0.92 + (i > 4 ? 0.26 : 0), -1.75 + (i % 5) * 0.32, i % 3 ? [0.66, 0.56, 0.38] : [0.56, 0.47, 0.32]);
    for (const s of [-1, 1]) {
      const x = s * 0.36; K.part(p, ball(0.36, 0.72, 0.86, 1.6, 7, 5), x, 0.92, 0.85, s > 0 ? ox : [0.55, 0.46, 0.36]); K.part(p, ball(0.18, 0.85, 1, 1.4, 6, 4), x, 0.98, 1.56, ox);
      for (const z of [0.45, 1.2]) for (const q of [-0.13, 0.13]) K.box(p, 0.1, 0.62, 0.11, x + q, 0.31, z, DARK);
      for (const q of [-1, 1]) strut(p, [x + q * 0.09, 1.12, 1.5], [x + q * 0.26, 1.32, 1.6], 0.035, 0.012, ROPE, 4);
    }
    K.box(p, 1.1, 0.08, 0.09, 0, 1.26, 1.18, WOOD);
    K.part(p, rod(0.13, 0.2, 0.62, 6), 0, 1.15, -0.32, [0.5, 0.42, 0.3]); K.part(p, ball(0.13, 1, 1, 1, 6, 4), 0, 1.58, -0.32, SKIN); K.part(p, new THREE.ConeGeometry(0.25, 0.14, 8), 0, 1.7, -0.32, ROPE);
    return K.mergeParts(p);
  }
  function campGeos() {
    const t = [], s = [], w = [];
    // a hide tent: two slopes, an open mouth, pegs and a ridge pole
    const L = loft([[[-0.95, 0, -1.15], [0, 1.45, -1.15], [0.95, 0, -1.15]], [[-0.95, 0, 1.15], [0, 1.45, 1.15], [0.95, 0, 1.15]]]); t.push({ geo: L, color: HIDE });
    t.push({ geo: loft([[[-0.95, 0, -1.15], [-0.95, 0, -1.15]], [[0, 1.45, -1.15], [0.95, 0, -1.15]]]), color: [0.44, 0.34, 0.22] }); t.push({ geo: loft([[[-0.95, 0, 1.1], [-0.35, 0, 1.12]], [[0, 1.45, 1.1], [0, 1.4, 1.12]]]), color: [0.44, 0.34, 0.22] });
    strut(t, [0, 1.47, -1.35], [0, 1.47, 1.35], 0.04, 0.04, WOOD); K.box(t, 1.1, 0.02, 1.2, 0, 0.01, 0.6, [0.12, 0.09, 0.07]);
    // one length of the works, one unit long: ditch, bank, stakes
    K.box(s, 1.02, 0.02, 0.26, 0, 0.012, 0.36, [0.16, 0.11, 0.07]); s.push({ geo: loft([[[-0.51, 0, 0.24], [-0.51, 0.2, 0.05], [-0.51, 0, -0.2]], [[0.51, 0, 0.24], [0.51, 0.2, 0.05], [0.51, 0, -0.2]]]), color: [0.42, 0.33, 0.22] });
    for (let i = 0; i < 6; i++) { const x = -0.42 + i * 0.168, h = 0.5 + ((i * 7) % 3) * 0.05; K.part(s, rod(0.03, 0.045, h, 5), x, 0.12 + h / 2, 0.02, i % 2 ? WOOD : [0.42, 0.29, 0.16]); K.part(s, new THREE.ConeGeometry(0.045, 0.11, 5), x, 0.17 + h, 0.02, [0.62, 0.48, 0.3]); }
    K.box(s, 1.0, 0.03, 0.03, 0, 0.42, -0.03, DARK);
    // a tower on wheels, taller than a wall
    for (let i = 0; i < 4; i++) { const q = 0.62 - i * 0.07; K.box(w, q * 2, 1.12, q * 2, 0, 0.9 + i * 1.12, 0, i % 2 ? [0.46, 0.33, 0.2] : [0.4, 0.28, 0.16]); K.box(w, q * 2.16, 0.09, q * 2.16, 0, 1.46 + i * 1.12, 0, DARK); if (i) K.box(w, 0.2, 0.42, 0.03, 0, 0.95 + i * 1.12, q + 0.01, PITCH); }
    for (const x of [-0.6, 0.6]) for (const z of [-0.42, 0.42]) { const g = rod(0.34, 0.34, 0.14, 10); g.rotateZ(Math.PI / 2); K.part(w, g, x, 0.34, z, DARK); }
    const r = new THREE.BoxGeometry(0.66, 0.06, 1.0); r.rotateX(-0.85); K.part(w, r, 0, 4.5, 0.72, WOOD); for (const x of [-1, 1]) for (let i = 0; i < 3; i++) K.box(w, 0.2, 0.2, 0.06, x * 0.28, 5.05, -0.36 + i * 0.36, WOOD);
    return { tent: K.mergeParts(t), stake: K.mergeParts(s), tower: K.mergeParts(w) };
  }
  function riderGeos() {
    const h = [], c = [], B = [0.3, 0.18, 0.1];
    K.part(h, ball(0.36, 0.72, 0.86, 1.75, 8, 6), 0, 1.22, 0, B); strut(h, [0, 1.35, 0.5], [0, 1.95, 0.95], 0.2, 0.13, B, 7); K.part(h, ball(0.17, 0.75, 0.9, 1.75, 6, 5), 0, 1.98, 1.14, B); strut(h, [0, 1.42, -0.62], [0, 0.72, -0.92], 0.08, 0.03, PITCH);
    K.box(h, 0.05, 0.5, 0.2, 0, 1.86, 0.68, PITCH); for (const x of [-0.17, 0.17]) for (const z of [-0.42, 0.42]) K.part(h, rod(0.075, 0.05, 1.05, 5), x, 0.52, z, B);
    K.part(h, ball(0.13, 1, 1, 1, 6, 4), 0, 2.32, -0.02, SKIN); K.part(h, ball(0.16, 1, 0.8, 1, 6, 4), 0, 2.4, -0.02, BRONZE); for (const x of [-0.27, 0.27]) K.box(h, 0.11, 0.6, 0.14, x, 1.25, 0.08, SKIN);
    K.part(c, rod(0.17, 0.25, 0.68, 7), 0, 1.86, -0.02, WHITE); c.push({ geo: loft([[[-0.22, 2.16, -0.14], [0.22, 2.16, -0.14]], [[-0.32, 1.75, -0.6], [0.32, 1.75, -0.6]], [[-0.3, 1.5, -1.1], [0.3, 1.5, -1.1]]]), color: [0.84, 0.84, 0.84] });
    return { horse: K.mergeParts(h), cloak: K.mergeParts(c) };
  }

  /* ---------------------------------------------------------------- pieces */
  function piece(name, geo, mat, cap, tint) { P[name] = { m: K.instanced(geo, mat, cap, !!tint), n: 0, cap: cap, tint: !!tint }; }
  function put(name, x, y, z, yaw, s, css, pitch, roll) {
    const q = P[name]; if (q.n >= q.cap) return;
    O.position.set(x, y, z); O.rotation.set(pitch || 0, yaw, roll || 0, "YXZ"); O.scale.setScalar(s); O.updateMatrix(); q.m.setMatrixAt(q.n, O.matrix);
    if (q.tint) q.m.setColorAt(q.n, K.linColour(css, 1));
    q.n++;
  }
  const ground = function (x, z) { return K.groundY(x + K.M.w / 2, z + K.M.h / 2); };

  T.mount = function (kit) {
    K = kit; THREE = kit.THREE; O = new THREE.Object3D(); P = {}; ports = []; puffs = []; wonAt = -1;
    const two = function () { const m = K.vcMat(); m.side = THREE.DoubleSide; return m; };
    const s = shipGeos(), e = elephantGeos(), c = campGeos(), r = riderGeos(), oar = two();
    oar.onBeforeCompile = function (sh) {
      sh.uniforms.uT = K.clock;
      sh.vertexShader = "uniform float uT;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nfloat oph=uT*3.6;\n#ifdef USE_INSTANCING\noph+=instanceMatrix[3].x*1.9+instanceMatrix[3].z*1.3;\n#endif\n" +
        "float reach=max(abs(position.x)-0.45,0.0);transformed.z+=cos(oph)*0.34*reach;transformed.y+=(0.14+sin(oph)*0.24)*reach;");
    };
    const foam = K.track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })); foam.toneMapped = false;
    piece("hull", s.hull, two(), 420); piece("sail", s.sail, two(), 420, true); piece("oars", s.oars, oar, 260); piece("wake", s.wake, foam, 260);
    // each beast twice: once on the road, once standing about (the 0)
    const cart = cartGeo();
    for (const still of [0, 1]) {
      const z = still ? "0" : "", k = still ? 0.05 : 1;
      piece("elephant" + z, e.body, walker(still ? 0.9 : 4.2, 1.35, 0.3 * k, -9, 1.9), 200); piece("howdah" + z, e.cloth, walker(still ? 0.9 : 4.2, 1.35, 0.3 * k, -9, 1.9), 200, true);
      piece("cart" + z, cart, walker(still ? 0.7 : 5, 0.62, 0.35 * k, 0, 9), 300);
    }
    piece("tent", c.tent, two(), 900); piece("stake", c.stake, two(), 1500); piece("tower", c.tower, K.vcMat(), 120);
    piece("horse", r.horse, walker(13, 1.05, 0.62, -9, 9), 40); piece("cloak", r.cloak, walker(13, 1.05, 0.62, -9, 9, two()), 40, true);
    T.tick();
  };
  T.unmount = function () { K = null; P = {}; ports = []; puffs = []; };

  // once a day: which harbours the idle ships are lying in
  T.tick = function () {
    if (!K) return; const G = K.G, A = G.age, M = K.M; ports.length = 0; if (!A) return;
    for (let f = 1; f < G.ROGUE; f++) {
      let n = Math.min(12, Math.ceil(A.ships[f] / 20)); if (!n) continue;
      const L = []; for (let t = 0; t < M.towns.length; t++) if (A.water[t] >= 0 && G.townOwner[t] === f) L.push(t);
      L.sort(function (a, b) { return M.towns[b].pop - M.towns[a].pop; }); L.length = Math.min(L.length, 4); if (!L.length) continue;
      const at = L.map(function () { return 0; }); for (let i = 0; n > 0; i++, n--) at[i % L.length]++;
      L.forEach(function (t, i) { ports.push({ t: t, n: at[i], f: f }); });
    }
    while (puffs.length && G.day - puffs[0].day > 2) puffs.shift();
  };
  T.onEvents = function (list) {
    if (!K) return;
    for (const e of list) if (e.type === "sortie" || e.type === "key" || e.type === "sacked") { const q = K.M.towns[e.town]; puffs.push({ x: q.x, y: q.y, day: K.G.day }); }
  };

  /* ---------------------------------------------------------------- beside an army
     begin() before the armies, one of these for each, end() after. */
  T.begin = function (time, dayFrac) { now = time; frac = dayFrac; for (const k in P) P[k].n = 0; };
  // camped in front of a wall he stands outside the ditch, not on top of the town
  T.stand = function (a, v, dt, f, townZ) {
    let ox = 0, oy = 0;
    if (a.order.kind === "siege" && !a.battle) { const t = K.M.towns[a.order.town], g = a.id * 2.4, R = ring(t, townZ) * 1.25 + f * 1.15; ox = Math.sin(g) * R; oy = Math.cos(g) * R; v.look = Math.atan2(-ox, -oy); }
    else v.look = null;
    const k = Math.min(1, dt * 2.5); v.ox = (v.ox || 0) + (ox - (v.ox || 0)) * k; v.oy = (v.oy || 0) + (oy - (v.oy || 0)) * k;
    v.x += v.ox; v.y += v.oy;
    if (v.look != null) v.yaw = v.look;
  };
  T.fleet = function (a, v, css, f) {
    const n = clamp(Math.ceil(a.men / 5000), 2, 8), s = f / 1.8 * 0.62, X = K.wx(v.x), Z = K.wz(v.y), c = Math.cos(v.yaw), q = Math.sin(v.yaw);
    for (let i = 0; i < n; i++) {
      const row = (i + 1) >> 1, lx = (i ? (i % 2 ? 1 : -1) : 0) * row * 2.9 * s, lz = -row * 4.2 * s, x = X + lx * c + lz * q, z = Z - lx * q + lz * c, r = now * 1.2 + i * 1.7 + a.id;
      const y = 0.03 + Math.sin(r) * 0.06 * s, ro = Math.sin(r * 0.8) * 0.07, pi = Math.cos(r * 0.9) * 0.05;
      put("hull", x, y, z, v.yaw, s, null, pi, ro); put("sail", x, y, z, v.yaw, s, css, pi, ro); put("oars", x, y, z, v.yaw, s, null, pi, ro); if (v.moving) put("wake", x, 0.03, z, v.yaw, s);
    }
    v.br = f * 1.3; v.top = f * 0.15;
  };
  T.train = function (a, v, css, f, bw, bd, walking) {
    const s = f / 1.8, X = K.wx(v.x), Z = K.wz(v.y), c = Math.cos(v.yaw), q = Math.sin(v.yaw), w = walking ? "" : "0";
    const at = function (name, lx, lz, k, yaw, col) { const x = X + lx * c + lz * q, z = Z - lx * q + lz * c; put(name, x, ground(x, z), z, v.yaw + (yaw || 0), s * (k || 1), col); };
    const e = a.eles ? clamp(Math.ceil(a.eles / 14), 1, 8) : 0;
    for (let i = 0; i < e; i++) { const d = i % 2 ? 1 : -1, r = i >> 1, lx = d * (bw / 2 + f * 0.62), lz = bd / 2 - f * (0.35 + r * 1.35), k = 0.62 + ((i * 5) % 3) * 0.03; at("elephant" + w, lx, lz, k, 0); at("howdah" + w, lx, lz, k, 0, css); }
    if (a.home >= 0 || a.rogue || a.free) return;
    const n = a.food == null ? 0 : Math.ceil(a.food / 7), sat = a.order.kind === "siege" || (a.entrench >= 0.5 && !K.M.townAt[a.tile]);
    for (let i = 0; i < n; i++) at("cart" + w, (i % 2 ? 0.24 : -0.24) * f, -bd / 2 - f * (0.75 + i * 1.0), 0.5);
    // three days in one place and the tents are up
    if (!walking && !a.battle && sat) for (let i = 0; i < 6; i++) at("tent", ((i % 3) - 1) * f * 0.95 + f * 0.1, -bd / 2 - f * (1.3 + (i > 2 ? 0.95 : 0)) - n * f * 0.55, 0.5, (i % 2) * 0.3 - 0.15);
  };

  /* ---------------------------------------------------------------- on the land */
  const ring = function (t, townZ) { return ((t._groundR || 0.5) + 0.12) * townZ; };
  function siege(s, townZ) {
    const t = K.M.towns[s.t], R = ring(t, townZ), N = 34, n = Math.round(clamp(s.works * 1.25, 0.06, 1) * N), len = TAU * R / N;
    for (let i = 0; i < n; i++) {
      // it is dug from both ends at once
      const g = (i % 2 ? -1 : 1) * ((i + 1) >> 1) / N * TAU + s.t, x = K.wx(t.x) + Math.sin(g) * R, z = K.wz(t.y) + Math.cos(g) * R;
      if (!K.landAt(x, z)) continue;
      put("stake", x, ground(x, z), z, g + Math.PI, len);
    }
    const w = s.works < 0.45 ? 0 : s.works < 0.75 ? 1 : s.works < 0.98 ? 2 : 3;
    // they come closer to the wall as the ground in front of them is levelled
    for (let i = 0; i < w; i++) { const g = s.t + 0.9 + i * 2.1, r = R * (0.98 - (s.works - 0.45) * 0.28), x = K.wx(t.x) + Math.sin(g) * r, z = K.wz(t.y) + Math.cos(g) * r; if (K.landAt(x, z)) put("tower", x, ground(x, z), z, g + Math.PI, townZ * 0.062); }
  }
  function harbour(p, f) {
    // from high up a harbour is one or two hulls, and from higher still it is a dot on a coast
    const n = f > 1.3 ? 0 : f > 0.7 ? Math.min(2, p.n) : p.n; if (!n) return;
    const w = K.M.w, i = K.G.age.water[p.t], t = K.M.towns[p.t], s = f / 1.8 * 0.42, x0 = K.wx(i % w + 0.5), z0 = K.wz(((i / w) | 0) + 0.5), dx = x0 - K.wx(t.x), dz = z0 - K.wz(t.y), out = Math.atan2(dx, dz), c = Math.cos(out), q = Math.sin(out);
    for (let k = 0; k < n; k++) {
      const lx = (k - (n - 1) / 2) * 2.6 * s, lz = f * 0.5 + (k % 2) * 1.6 * s, x = x0 + lx * c + lz * q, z = z0 - lx * q + lz * c; if (K.landAt(x, z)) continue;
      const r = now * 0.8 + k * 2.1 + p.t; put("hull", x, 0.02 + Math.sin(r) * 0.03 * s, z, out + Math.sin(r * 0.3) * 0.06, s, null, 0, Math.sin(r * 0.9) * 0.04);
    }
  }
  function wreck(b, f) {
    const age = clamp((K.G.day - b.day + frac) / 3, 0, 1), s = f / 1.8 * 0.6;
    for (let k = 0; k < 4; k++) { const g = k * 1.7 + b.id, x = K.wx(b.x) + Math.sin(g) * f * 1.5, z = K.wz(b.y) + Math.cos(g) * f * 1.5, d = clamp(age * 1.4 - k * 0.12, 0, 1); if (d < 1) put("hull", x, -d * 2.6 * s, z, g * 2 + age, s, null, -0.15 - d * 0.75, (k % 2 ? 1 : -1) * (0.35 + d * 0.8)); }
  }
  // a road, and how far along it he is
  function rider(r, css, f) {
    const p = r.path, M = K.M; if (!p || p.length < 2) return;
    const u = clamp((K.G.day + frac - r.t0) / Math.max(1, r.t1 - r.t0), 0, 1) * (p.length - 1), i = Math.min(p.length - 2, u | 0), k = u - i;
    const ax = p[i] % M.w + 0.5, ay = ((p[i] / M.w) | 0) + 0.5, bx = p[i + 1] % M.w + 0.5, by = ((p[i + 1] / M.w) | 0) + 0.5, x = K.wx(ax + (bx - ax) * k), z = K.wz(ay + (by - ay) * k), yaw = Math.atan2(bx - ax, by - ay), s = f / 1.8 * 0.85;
    if (!M.land[p[k > 0.5 ? i + 1 : i]]) { const h = s * 0.62; put("hull", x, 0.03, z, yaw, h, null, 0, Math.sin(now) * 0.06); put("sail", x, 0.03, z, yaw, h, css, 0, Math.sin(now) * 0.06); put("oars", x, 0.03, z, yaw, h); return; }
    const y = ground(x, z) + Math.abs(Math.sin(now * 6.5)) * s * 0.16; put("horse", x, y, z, yaw, s); put("cloak", x, y, z, yaw, s, css);
  }
  /* THE TRIUMPH. In by the south gate and round the square, for as long as you
     care to watch: horse, foot in threes, the elephants you kept, the carts. */
  function parade(css, townZ) {
    const G = K.G, c = K.M.factions[G.player - 1].capital; if (c < 0) return; const t = K.M.towns[c], R = ring(t, townZ), L = R * 6, f = townZ * 0.1, X = K.wx(t.x), Z = K.wz(t.y);
    const eles = G.armies.some(function (a) { return a.owner === G.player && a.eles; });
    for (let i = 0; i < 34; i++) {
      const d = (now - wonAt) * 0.22 * townZ - i * f * 1.25; if (d < 0) continue; const u = d % (L + 34 * f * 1.25); if (u > L) continue;
      const z = Z + R * 3.2 - u * 0.55, bend = Math.sin(u / L * 5) * R * 0.22, x = X + bend, yaw = Math.PI - Math.cos(u / L * 5) * 0.35, y = ground(x, z), k = i % 17;
      if (k === 0) { put("horse", x, y, z, yaw, f / 1.8); put("cloak", x, y, z, yaw, f / 1.8, css); }
      else if (eles && (k === 7 || k === 8)) { put("elephant", x, y, z, yaw, f / 1.8); put("howdah", x, y, z, yaw, f / 1.8, css); }
      else if (k > 14) put("cart", x, y, z, yaw, f / 1.8);
      else { for (let s = -1; s <= 1; s++) K.putFigure(x + s * f * 0.42, y + Math.abs(Math.sin(now * 8 + i)) * f * 0.05, z, yaw, f, css); if (k % 4 === 1) K.putBanner(x, y, z, f * 2.3, css, i, now); }
    }
    // everybody who could get out of the house
    for (let i = 0; i < 44; i++) { const s = i % 2 ? 1 : -1, z = Z + R * 3 - (i >> 1) * R * 0.17, x = X + s * (R * 0.42 + ((i * 7) % 5) * f * 0.22); K.putFigure(x, ground(x, z) + Math.max(0, Math.sin(now * 5 + i * 1.9)) * f * 0.16, z, -s * Math.PI / 2, f * 0.92, i % 3 ? "#cbb98f" : css); }
  }
  // drawn before the figures are counted, because a triumph is made of them
  T.land = function (f, townZ) {
    const G = K.G, A = G.age; if (!A) return;
    for (let i = 0; i < A.sieges.length; i++) siege(A.sieges[i], townZ);
    for (let i = 0; i < ports.length; i++) harbour(ports[i], f);
    for (let i = 0; i < A.splash.length; i++) wreck(A.splash[i], f);
    const c = A.court, css = G.player ? G.factions[G.player].css : "";
    if (c && c.rider) rider(c.rider, css, f);
    // the order you gave your word on: your own standard, already planted outside the place
    if (c && c.order && c.order.st === "sworn" && c.order.town != null) { const t = K.M.towns[c.order.town], R = ring(t, townZ) * 1.12, x = t.x - R * 0.7, y = t.y + R * 0.7; K.putBanner(K.wx(x), K.groundY(x, y), K.wz(y), townZ * 0.62, css, 3, now); }
    if (A.won) { if (wonAt < 0) wonAt = now; if (now - wonAt < 120) parade(css, townZ); }
  };
  // smoke over what burned today; returns how many puffs it took
  T.smoke = function (n, get, f) {
    const A = K.G.age;
    for (let i = 0; i < puffs.length; i++) n = plume(puffs[i], n, get, f);
    if (A) for (let i = 0; i < A.splash.length; i++) n = plume(A.splash[i], n, get, f);
    return n;
  };
  function plume(b, n, get, f) {
    const fade = 1 - clamp((K.G.day - b.day + frac) / 3, 0, 1);
    for (let k = 0; k < 3; k++) {
      const s = get(n++), ph = (now * 0.22 + k / 3) % 1;
      s.visible = true; s.position.set(K.wx(b.x) + Math.sin(k * 2.3) * f * 0.5 + ph * f * 0.8, K.groundY(b.x, b.y) + f * (0.4 + ph * 2.6), K.wz(b.y) + Math.cos(k * 2.3) * f * 0.5);
      s.scale.setScalar(f * (0.9 + ph * 2)); s.material.opacity = 0.6 * (1 - ph) * fade;
    }
    return n;
  }
  T.end = function () { for (const k in P) { const q = P[k]; q.m.count = q.n; if (!q.n) continue; q.m.instanceMatrix.needsUpdate = true; if (q.m.instanceColor) q.m.instanceColor.needsUpdate = true; } };
})();
