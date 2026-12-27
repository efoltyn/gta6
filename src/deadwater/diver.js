/* ============================================================
   src/deadwater/diver.js: you.

   The body is the shared rig; what it wears is built onto it, and what the
   water does to it is here: buoyancy that swells as you rise, ears that need
   clearing, gas that goes faster the deeper it is breathed, cold, nitrogen,
   fear. None of it is a bar on the screen. The gauge is on the left wrist and
   is read by looking at it; the rest is felt: a tight breath, a squeal in the
   ear, hands that shake.

   A line runs from the boat's rail to your harness. It bends round what you
   have gone round, it is how the man on deck talks to you, and it is the way
   back out of a wreck you cannot see in.

   Body axes: the rig faces +z, stands along +y; +x is its left.
============================================================ */
DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, { clamp, c01, lerp, sm, ez, wrap } = DW, V3 = THREE.Vector3, scene = CBZ.scene, B = DW.boat, S = DW.snd;

  // ---- what the two hands could do this moment: one thing at hand, one thing of the body --------
  const verbs = DW.verbs = { use: null, body: null };
  DW.offer = function (slot, pri, label, act) { const c = verbs[slot]; if (!c || pri > c.pri) { const o = slots[slot]; o.pri = pri; o.label = label; o.act = act; verbs[slot] = o; } };
  const slots = { use: { pri: 0, label: "", act: null }, body: { pri: 0, label: "", act: null } };

  const KIT0 = { tank: 0, dry: false, lamp: 0, torch: false, bags: 0, bigBag: false };
  const TANKS = [{ cap: 2280, min: 14, name: "single" }, { cap: 3200, min: 19.5 }, { cap: 4560, min: 28 }];
  const me = DW.me = {
    mode: "gunwale", t: 0, p: new V3(), v: new V3(), b: { x: -1.8, y: 1.12, z: 0.62 }, yaw: 0, pitch: 0, look: new V3(0, 0, 1), right: new V3(-1, 0, 0), byaw: 0, climb: 0.2, bank: 0,
    kit: Object.assign({ minutes: 14, cap: 2280 }, KIT0), health: 1, gas: 2280, lastOut: 9, overhead: false, deep: 0, answered: false, out: false, wet: false, hauled: 0,
    fear: 0, cold: 0, n2: [0.79, 0.79], bends: 0, narc: 0, ear: 1, earD: 0, habit: 0, vertigo: 0, deaf: 0, air: 1, co2: 0, effort: 0, bcd: 0, lamp: false, gauge: 0, carry: null, work: null, hang: false, bleed: 0, afloat: false, kick: 0, down: 0,
    hand: { l: new V3(), r: new V3() }, stretch: 0, shake: 0,
  };
  me.depth = () => Math.max(0, DW.surfY(me.p.x, me.p.z) - me.p.y);
  me.head = new V3();

  // ---- the body and what it wears ------------------------------------------------------------
  let g = null, rig = null, wing = null, mask = null, reg = null, fins = null, gauge = null, gface = null, knifeOn = null; const LIMB = [], lampM = lampMesh(), hose = new DW.Rope(12, 0.011, 0x17191a, { sides: 5 });
  const HUES = { suit: 0x17191d, rub: 0x101214, dry: 0x7c3224, web: 0x24282b, steel: 0xb4b9ba, tankA: 0xc9a227, tankB: 0x8f9a9c };
  function lampMesh() { const m = DW.toy((q) => { q.cyl([0, 0, -0.10], [0, 0, 0.05], 0.026, 0.026, 10, 0x25292b); q.cyl([0, 0, 0.05], [0, 0, 0.12], 0.028, 0.05, 12, 0x25292b, false); q.cyl([0, 0, 0.115], [0, 0, 0.125], 0.05, 0.05, 12, 0x3b4043); q.pipe([[0, 0.03, -0.07], [0, 0.075, -0.05], [0, 0.075, 0.03], [0, 0.03, 0.05]], 0.009, 0x25292b, 5); }); const l = new THREE.Mesh(new THREE.CircleGeometry(0.044, 14), new THREE.MeshBasicMaterial({ color: 0x55584f })); l.position.z = 0.127; m.add(l); m.userData.lens = l; scene.add(m); return m; }
  const wear = (node, fn) => { const m = new DW.Mold(); m.m = new THREE.Matrix4().copy(node.matrixWorld).invert(); fn(m); const q = m.mesh(DW.mat.plain); q.receiveShadow = false; node.add(q); return q; };
  me.dress = function () {
    const K = me.kit, T = TANKS[K.tank]; K.cap = T.cap; K.minutes = T.min;
    if (g) { scene.remove(g); if (CBZ.studio.drop) try { CBZ.studio.drop(g); } catch (e) {} }
    const s = K.dry ? HUES.dry : HUES.suit; g = me.g = CBZ.studio.cast("civilian", { color: s, variant: 3, beard: false, uniform: { legs: K.dry ? 0x1b1e22 : HUES.suit, torso: s, collar: HUES.rub, arms: s, shoes: HUES.rub, cap: HUES.rub, capKind: "balaclava" } }); rig = me.rig = g.userData.charRig; g.name = "dw-diver"; scene.add(g); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0, "YXZ"); g.updateMatrixWorld(true); CBZ.playerChar = rig; me.group = g;
    // cylinders, boots, valve, bands
    wear(rig.body, (m) => {
      const X = K.tank === 2 ? [-0.098, 0.098] : [0], r = K.tank === 1 ? 0.102 : 0.088, z = -0.105 - r, y0 = 0.80, y1 = K.tank === 1 ? 1.36 : 1.33, hue = K.tank === 2 ? HUES.tankB : HUES.tankA;
      for (const x of X) { m.cyl([x, y0 - 0.02, z], [x, y0 + 0.08, z], r + 0.006, r + 0.006, 14, 0x1b1d1f); m.cyl([x, y0 + 0.08, z], [x, y1, z], r, r, 14, hue, false); m.cyl([x, y1, z], [x, y1 + 0.07, z], r, 0.03, 14, hue, false); m.cyl([x, y1 + 0.07, z], [x, y1 + 0.13, z], 0.02, 0.02, 8, HUES.steel); m.cyl([x - 0.05, y1 + 0.10, z], [x - 0.02, y1 + 0.10, z], 0.022, 0.022, 8, 0x26292b); for (const y of [y0 + 0.17, y1 - 0.12]) m.cyl([x, y, z], [x, y + 0.04, z], r + 0.007, r + 0.007, 14, HUES.web, false); }
      if (X.length > 1) m.cyl([X[0], y1 + 0.10, z], [X[1], y1 + 0.10, z], 0.014, 0.014, 6, HUES.steel); m.cyl([0, y1 + 0.10, z], [0, y1 + 0.10, z + 0.07], 0.028, 0.03, 9, HUES.steel);
      m.box(0.24, 0.42, 0.03, 0, 1.08, -0.112, HUES.web);
      for (const e of [-1, 1]) { m.pipe([[e * 0.10, 1.26, -0.115], [e * 0.125, 1.335, -0.03], [e * 0.125, 1.30, 0.06], [e * 0.115, 1.17, 0.118], [e * 0.13, 1.0, 0.118], [e * 0.165, 0.93, 0.02]], 0.02, HUES.web, 6); m.box(0.035, 0.035, 0.02, e * 0.118, 1.14, 0.138, 0x8b9091); m.box(0.12, 0.13, 0.045, e * 0.105, 0.985, 0.13, 0x2a2f33); }
      m.box(0.24, 0.03, 0.012, 0, 1.12, 0.135, HUES.web); m.box(0.045, 0.04, 0.02, 0, 1.12, 0.142, 0x8b9091);
      // lead on a belt
      for (let i = 0; i < 9; i++) { const a = -2.5 + i * 0.625; m.box(0.075, 0.055, 0.034, Math.sin(a) * 0.178, 0.885, Math.cos(a) * 0.122, i % 2 ? 0x5a5f60 : 0x24282b, 0, a, 0); }
      m.pipe([[0.15, 1.20, -0.10], [0.19, 1.24, 0.02], [0.15, 1.12, 0.13], [0.13, 1.02, 0.15]], 0.017, 0x17191a, 6);
    });
    // the wing: what the air in the jacket looks like
    wing = wear(rig.body, (m) => { for (const e of [-1, 1]) { m.lump(e * 0.155, 1.10, -0.135, 0.075, 0.235, 0.075, 0x2c3236, 3, 2); } m.lump(0, 0.93, -0.14, 0.17, 0.075, 0.07, 0x2c3236, 5, 2); });
    knifeOn = wear(rig.low.rl, (m) => { m.box(0.028, 0.20, 0.018, -0.155, 0.32, 0.0, 0x202325); m.cyl([-0.155, 0.41, 0], [-0.155, 0.51, 0], 0.014, 0.014, 7, 0xc4552a); });
    // mask: a pivot over the brow, so it can be pushed up on deck
    mask = new THREE.Group(); { const inv = new THREE.Matrix4().copy(rig.head.matrixWorld).invert(), q = new V3(0, 1.60, 0.03).applyMatrix4(inv), k = inv.getMaxScaleOnAxis(); mask.position.copy(q); mask.scale.setScalar(k); const m = new DW.Mold(), sg = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.55), ring = (i, w, z) => { const a = i / 20 * 6.2832, x = sg(Math.cos(a)), y = sg(Math.sin(a)); return [x * 0.076 * w * (y < 0 ? 0.88 : 1), -0.028 + y * 0.043 * w + (y < 0 && Math.abs(x) < 0.45 ? 0.012 : 0), z - 0.016 * x * x]; };
      for (let i = 0; i < 20; i++) { m.quad(ring(i, 1.10, 0.066), ring(i + 1, 1.10, 0.066), ring(i + 1, 1, 0.112), ring(i, 1, 0.112), 0x15181a); m.cyl(ring(i, 1, 0.113), ring(i + 1, 1, 0.113), 0.0055, 0.0055, 5, 0x2f3639, false); } for (const e of [-1, 1]) { m.box(0.012, 0.022, 0.15, e * 0.090, -0.028, 0.012, 0x15181a, 0, e * -0.05, 0); m.box(0.014, 0.028, 0.022, e * 0.088, -0.028, 0.075, 0x2f3639); } m.lump(0, -0.060, 0.112, 0.021, 0.026, 0.022, 0x15181a, 2, 1); m.cyl([0, 0.010, 0.114], [0, -0.052, 0.114], 0.0045, 0.0045, 5, 0x2f3639, false);
      const f = m.mesh(DW.mat.plain); f.receiveShadow = false; mask.add(f); const pane = new THREE.Shape(); for (let i = 0; i <= 20; i++) { const q = ring(i, 0.98, 0); if (i) pane.lineTo(q[0], q[1]); else pane.moveTo(q[0], q[1]); } const gl = new THREE.Mesh(new THREE.ShapeGeometry(pane), new THREE.MeshPhongMaterial({ color: 0x9fc4c8, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.22, depthWrite: false })); gl.position.z = 0.106; mask.add(gl); rig.head.add(mask); }
    reg = DW.toy((m) => { m.cyl([0, 0, 0.0], [0, 0, 0.045], 0.036, 0.04, 12, 0x1c1f21); m.cyl([0, 0, 0.045], [0, 0, 0.055], 0.034, 0.03, 12, 0xb8bcbc); m.box(0.075, 0.03, 0.03, 0, -0.035, 0.012, 0x1c1f21); m.cyl([-0.035, 0, 0.022], [-0.06, 0, 0.018], 0.013, 0.013, 7, HUES.steel); m.box(0.04, 0.022, 0.03, 0, 0, -0.012, 0x1c1f21); }); g.add(reg);
    fins = []; for (const s of ["ll", "rl"]) { const ft = rig.parts[s].userData.foot, q = new V3(); ft.getWorldPosition(q); const f = wear(ft, (m) => { const x = q.x, H = 0x1e2326, V = K.dry ? 0xb5542c : 0xc7b23a; m.box(0.128, 0.105, 0.255, x, 0.050, 0.030, H); m.box(0.12, 0.03, 0.05, x, 0.085, -0.095, H); const E = [[0.055, 0.045, 0.14], [0.075, 0.035, 0.26], [0.095, 0.02, 0.40], [0.112, 0.0, 0.54], [0.118, -0.015, 0.60]]; for (let i = 0; i + 1 < E.length; i++) { const a = E[i], b = E[i + 1]; for (const t of [0.007, -0.007]) { const P = [[x - a[0], a[1] + t, a[2]], [x + a[0], a[1] + t, a[2]], [x + b[0], b[1] + t, b[2]], [x - b[0], b[1] + t, b[2]]]; if (t > 0) m.quad(P[3], P[2], P[1], P[0], i > 2 ? V : H); else m.quad(P[0], P[1], P[2], P[3], i > 2 ? V : H); } for (const e of [-1, 1]) m.cyl([x + e * a[0], a[1], a[2]], [x + e * b[0], b[1], b[2]], 0.011, 0.008, 5, H, false); } }); fins.push(f); }
    // the gauge, strapped above the left hand
    gauge = new THREE.Group(); { const lo = rig.low.la, inv = new THREE.Matrix4().copy(lo.matrixWorld).invert(), hand = rig.sockets.leftHand.getWorldPosition(new V3()), el = lo.getWorldPosition(new V3()), w = new V3().lerpVectors(el, hand, 0.60), k = inv.getMaxScaleOnAxis(); gauge.position.copy(w.applyMatrix4(inv)); gauge.scale.setScalar(k); gauge.add(DW.toy((m) => { m.cyl([0, -0.02, 0], [0, 0.02, 0], 0.041, 0.043, 12, 0x17191a, false); m.cyl([0, 0, 0.034], [0, 0, 0.046], 0.03, 0.034, 14, 0x26292b); })); const f = gface = new THREE.Group(); f.position.z = 0.045; f.add(DW.toy((m) => { m.box(0.090, 0.076, 0.020, 0, 0, 0, 0x1c1f21); })); const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.080, 0.0667), dialMat); scr.position.z = 0.0106; f.add(scr); f.rotation.z = -1.5708; gauge.add(f); lo.add(gauge); }
    LIMB.length = 0; const P = rig.parts, L = rig.low; LIMB.push([P.ll.rotation, "x"], [P.ll.rotation, "z"], [P.rl.rotation, "x"], [P.rl.rotation, "z"], [L.ll.rotation, "x"], [L.rl.rotation, "x"], [P.ll.userData.foot.rotation, "x"], [P.rl.userData.foot.rotation, "x"], [P.la.rotation, "x"], [P.la.rotation, "y"], [P.la.rotation, "z"], [P.ra.rotation, "x"], [P.ra.rotation, "y"], [P.ra.rotation, "z"], [L.la.rotation, "x"], [L.ra.rotation, "x"], [rig.neck.rotation, "x"], [rig.neck.rotation, "y"], [rig.neck.rotation, "z"], [rig.body.rotation, "x"], [rig.body.rotation, "y"], [rig.body.rotation, "z"]);
    neutral();
  };
  // joints, by name, in the order LIMB holds them
  const N = { llx: 0, llz: 1, rlx: 2, rlz: 3, lkx: 4, rkx: 5, lfx: 6, rfx: 7, lax: 8, lay: 9, laz: 10, rax: 11, ray: 12, raz: 13, lex: 14, rex: 15, nx: 16, ny: 17, nz: 18, bx: 19, by: 20, bz: 21 }, J = new Float32Array(22), W = new Float32Array(22);
  const neutral = () => { for (let i = 0; i < 22; i++) W[i] = 0; W[N.laz] = 0.12; W[N.raz] = -0.12; W[N.lex] = W[N.rex] = -0.25; };
  const readJ = () => { for (let i = 0; i < 22; i++) J[i] = LIMB[i][0][LIMB[i][1]]; };
  const pose = (dt, k) => { const e = ez(k, dt); for (let i = 0; i < 22; i++) { J[i] += (W[i] - J[i]) * e; LIMB[i][0][LIMB[i][1]] = J[i]; } rig.model.position.multiplyScalar(1 - e); rig.model.rotation.x *= 1 - e; rig.model.rotation.z *= 1 - e; rig.body.position.x *= 1 - e; rig.body.position.z *= 1 - e; };

  // ---- the gauge's face: gas on a dial, depth, and minutes owed on the way up --------------------
  const dc = document.createElement("canvas"); dc.width = 192; dc.height = 160; const dg = dc.getContext("2d"), dtex = new THREE.CanvasTexture(dc), dialMat = new THREE.MeshBasicMaterial({ map: dtex }); let dialT = 0;
  function dial(dt) {
    dialT -= dt; if (dialT > 0 || me.gauge < 0.05) return; dialT = 0.15; const f = c01(me.gas / me.kit.cap), d = me.depth(), W0 = 192, H0 = 160; dg.fillStyle = "#0b1310"; dg.fillRect(0, 0, W0, H0);
    const cx = 62, cy = 84, R = 50, a = (t) => 2.5 + t * 4.42; dg.lineWidth = 9; dg.strokeStyle = "#2c3a34"; dg.beginPath(); dg.arc(cx, cy, R, a(0), a(1)); dg.stroke(); dg.strokeStyle = "#c2472c"; dg.beginPath(); dg.arc(cx, cy, R, a(0), a(0.2)); dg.stroke(); dg.strokeStyle = "#dfe9d8"; dg.lineWidth = 5; dg.beginPath(); dg.moveTo(cx - Math.cos(a(f)) * 10, cy - Math.sin(a(f)) * 10); dg.lineTo(cx + Math.cos(a(f)) * 44, cy + Math.sin(a(f)) * 44); dg.stroke(); dg.fillStyle = "#dfe9d8"; dg.beginPath(); dg.arc(cx, cy, 7, 0, 7); dg.fill(); dg.font = "700 20px ui-sans-serif, system-ui, sans-serif"; dg.textAlign = "center"; dg.fillText(String(Math.round(f * 200 / 10) * 10), cx, cy + 42);
    dg.textAlign = "right"; dg.font = "800 44px ui-sans-serif, system-ui, sans-serif"; dg.fillText(d < 10 ? d.toFixed(1) : String(Math.round(d)), 184, 58); dg.font = "600 16px ui-sans-serif, system-ui, sans-serif"; dg.fillStyle = "#8ba396"; dg.fillText("m", 184, 76);
    if (me.owed > 0) { dg.fillStyle = "#e9b13c"; dg.fillRect(122, 92, 66, 54); dg.fillStyle = "#0b1310"; dg.font = "800 17px ui-sans-serif, system-ui, sans-serif"; dg.fillText("5 m", 182, 112); dg.font = "800 24px ui-sans-serif, system-ui, sans-serif"; dg.fillText(Math.ceil(me.owed / 10) + "'", 182, 138); } dtex.needsUpdate = true;
  }

  // ---- light: a beam, what it throws back off the walls near you, and the work light of a cutting torch ------
  const beam = new THREE.SpotLight(0xfff1d8, 0, 34, 0.42, 0.55, 2), spill = new THREE.PointLight(0xfff1d8, 0, 9, 2), work = new THREE.PointLight(0x9fd0ff, 0, 13, 2); beam.name = "dw-beam"; scene.add(beam, beam.target, spill, work); me.workLight = work; work.userData.k = 0;
  const cone = new THREE.Mesh((() => { const c = new THREE.CylinderGeometry(0.045, 1, 1, 22, 1, true); c.translate(0, -0.5, 0); c.rotateX(-Math.PI / 2); return c; })(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, col: { value: new THREE.Color(0xfff1d8) } }, vertexShader: "varying float vT; varying vec3 vN; varying vec3 vE; void main(){ vT = position.z; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-m.xyz); gl_Position = projectionMatrix * m; }", fragmentShader: "uniform float k; uniform vec3 col; varying float vT; varying vec3 vN; varying vec3 vE; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vE))), 1.7); float a = k * e * pow(1.0 - clamp(vT, 0.0, 1.0), 1.8); gl_FragColor = vec4(col * a, a); }" })); cone.renderOrder = 5; cone.frustumCulled = false; cone.name = "dw-cone"; scene.add(cone);
  const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _f = new V3(), _h = new V3(), _cu = { x: 0, y: 0, z: 0 }, _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), axis = new V3(0, 1, 0), UP = new V3(0, 1, 0);
  me.axis = axis;                                                         // which way the top of the head points
  let lampK = 0, flick = 0;
  function light(dt) {
    const K = me.kit, on = me.lamp && me.mode !== "out" ? 1 : 0; lampK += (on - lampK) * ez(14, dt); flick = Math.max(0, flick - dt); const f = flick > 0 ? (Math.sin(flick * 60) > 0 ? 1 : 0.25) : 1, k = lampK * f, big = K.lamp;
    const h = me.hand.r; lampM.visible = me.mode !== "deck" && me.mode !== "dock" && me.mode !== "helm" || me.lamp; lampM.position.copy(h); _a.copy(me.look); if (me.aim) _a.copy(me.aim); lampM.quaternion.setFromRotationMatrix(_m.lookAt(_a, _b.set(0, 0, 0), UP)); lampM.userData.lens.material.color.setHex(k > 0.3 ? 0xfffbe8 : 0x55584f);
    beam.position.copy(h).addScaledVector(_a, 0.14); beam.target.position.copy(beam.position).addScaledVector(_a, 5); const dark = 1 - 0.55 * c01(DW.light == null ? 1 : DW.light); beam.intensity = k * (big ? 5.4 : 3.6) * dark; beam.distance = big ? 52 : 34; beam.angle = big ? 0.5 : 0.42; spill.position.copy(h).addScaledVector(_a, 0.7); spill.position.y += 0.15; spill.intensity = k * (big ? 0.5 : 0.34) * dark;
    const s = DW.siltAt(beam.position.x + _a.x * 1.5, beam.position.y + _a.y * 1.5, beam.position.z + _a.z * 1.5), L = big ? 13 : 9; cone.visible = k > 0.02 && DW.camUnder; cone.position.copy(beam.position); cone.quaternion.copy(lampM.quaternion); cone.scale.set(L * Math.tan(beam.angle * 0.86), L * Math.tan(beam.angle * 0.86), L); cone.material.uniforms.k.value = k * dark * (0.055 + 0.34 * s) * (camD < 0.9 ? 0.35 : 1);
    const U = DW.puffU; U.uLampP.value.copy(beam.position); U.uLampD.value.copy(_a); U.uLampK.value = k * dark; work.userData.k = Math.max(0, work.userData.k - dt * 9); work.intensity = work.userData.k; me.lit = k;
  }
  me.flicker = (s) => { flick = Math.max(flick, s); };

  /* ---- THE LINE ----------------------------------------------------------------------------------
     From the rail to a ring on the harness, round every corner you went round. */
  const rope = new DW.Rope(64, 0.0075, 0xd8d2bd, { sides: 4 }), L = DW.line = { on: false, max: 110, crumbs: [], pay: 0, len: 0, tw: 0, pulls: 0 }, rail = new V3(), tie = new V3(), last = new V3(); let popT = 0, seg = [];
  L.clip = function () { L.on = true; L.crumbs.length = 0; L.len = 0; rope.show(true); };
  L.off = function () { L.on = false; L.crumbs.length = 0; rope.show(false); };
  L.cut = function (why) { if (!L.on) return; L.off(); L.parted = why || "cut"; S.clank(me.p, 0.25); me.fear = Math.min(1, me.fear + 0.25); if (me.mode === "swim") DW.mate.once("parted", 60, () => { DW.mate.lost = true; }); };
  L.jerk = function (n, i) { L.tw = 1; const a = anchorPt(); _a.copy(a).sub(me.p).normalize(); me.v.addScaledVector(_a, 0.30); me.jolt = Math.min(1, (me.jolt || 0) + 0.35); S.hiss({ bus: "body", dur: 0.09, f0: 900, f1: 300, gain: 0.16 }); L.heard = { n, t: me.clock }; if (n === 1 && i === 1) me.asked = 8; };
  const anchorPt = () => (L.crumbs.length ? L.crumbs[L.crumbs.length - 1] : rail); L.anchor = anchorPt;
  function lineStep(dt) {
    B.W(-1.95, 1.32, 0.62, rail); if (!L.on) return; tie.set(0.17, 0.93, -0.04).applyMatrix4(bodyRest); const C = L.crumbs, a = anchorPt(); L.tw = Math.max(0, L.tw - dt * 2.4);
    if (me.mode === "swim") {
      if (!DW.sees(a, tie)) { if (last.lengthSq() > 0 && last.distanceToSquared(a) > 0.06 && DW.sees(a, last) && C.length < 26) { C.push(last.clone()); popT = 0; } } else { last.copy(tie); if (C.length) { const b = C.length > 1 ? C[C.length - 2] : rail; if (DW.sees(b, tie) && DW.sees(b, a)) { popT += dt; if (popT > 0.12) { C.pop(); popT = 0; } } else popT = 0; } }
    }
    let len = 0, q = rail; for (const c of C) { len += q.distanceTo(c); q = c; } len += q.distanceTo(tie); L.pay = clamp((len - L.len) / Math.max(dt, 1e-3), -1.5, 1.5) * 0.3 + L.pay * 0.7; L.len = len;
    // the end of it
    if (len > L.max && me.mode === "swim") { const over = len - L.max; _a.copy(anchorPt()).sub(tie).normalize(); const vn = me.v.dot(_a); if (vn < 0) me.v.addScaledVector(_a, -vn); me.p.addScaledVector(_a, Math.min(over, 0.5) * ez(5, dt)); L.taut = 0.4; if (over > 9) L.cut("run"); }
    L.taut = Math.max(0, (L.taut || 0) - dt);
    // drawn: hanging a little in each reach, bellied by the current, twitched when it is pulled
    seg.length = 0; q = rail; let acc = 0; for (const c of C) { const d = q.distanceTo(c); seg.push(q, c, acc, d); acc += d; q = c; } seg.push(q, tie, acc, q.distanceTo(tie)); acc += q.distanceTo(tie); const tight = L.taut > 0 || me.hauled > 0 ? 0 : 1; DW.current(me.p.x, -2, me.p.z, _cu); let i = 0;
    rope.set((t, o) => { const s = t * acc; while (i + 4 < seg.length && s > seg[i + 2] + seg[i + 3]) i += 4; const A = seg[i], D = seg[i + 1], d = seg[i + 3] || 1e-3, u = c01((s - seg[i + 2]) / d), b = 4 * u * (1 - u) * Math.min(1.5, d * 0.07) * tight * (1 - 0.8 * L.tw); o.x = lerp(A.x, D.x, u) + _cu.x * b * 2; o.y = lerp(A.y, D.y, u) - b * 0.7 + L.tw * Math.sin(u * 22 - me.clock * 40) * 0.04 * Math.min(1, d); o.z = lerp(A.z, D.z, u) + _cu.z * b * 2; const f = DW.bedY(o.x, o.z) + 0.03; if (o.y < f) o.y = f; }); i = 0; rope.draw();
  }
  /* YOUR PULLS. n tugs, a beat apart, and the man on deck counts them. */
  me.signal = function (n) { if (!L.on || me.tug) return false; me.tug = { n, t: 0, i: 0 }; return true; };
  function tugStep(dt) {
    if (me.pulls > 0 && !me.tug) { me.pullT -= dt; if (me.pullT <= 0) { const n = Math.min(4, me.pulls); me.pulls = 0; tell(n); } }
    const q = me.tug; if (!q) return; const was = q.t; q.t += dt; if (Math.floor(q.t / 0.46) !== Math.floor(was / 0.46) || was === 0) { if (q.i < q.n) { q.i++; L.tw = 0.7; S.hiss({ bus: "body", dur: 0.08, f0: 700, f1: 300, gain: 0.13 }); } else { me.tug = null; tell(q.n); } }
  }
  const tell = (n) => { if (!L.on) return; if (n === 1) { me.answered = true; me.asked = 0; } DW.mate.feel(n); };

  // ---- breath, pressure, cold, gas in the blood ---------------------------------------------------
  const br = { ph: "in", t: 0, d: 1.4, lung: 0.4, take: 0, stiff: 0 }; me.br = br; const TIME = 8;                         // a minute at depth is worth eight on this clock
  const M0 = [3.0, 2.0], HALF = [300 / TIME, 1200 / TIME];
  function breathe(dt, P, headUp) {
    const src = headUp || me.mode !== "swim" ? "air" : me.hang ? "spare" : "tank"; me.src = src; br.t += dt; me.lastOut += dt;
    const need = c01(0.25 + me.effort * 0.75 + me.fear * 0.5 + me.shiver * 0.3 + me.co2 * 0.4), rate = 2.6 * (0.72 + 1.0 * need) * P, frac = c01(me.gas / me.kit.cap); br.stiff = src === "tank" ? sm(0.14, 0.0, frac) : 0; const di = lerp(1.7, 0.75, need), dout = lerp(3.0, 1.15, need);
    if (src === "tank" && me.gas <= 0) {                                 // nothing comes
      if (br.ph !== "none") { br.ph = "none"; br.t = 0; br.n = 5 * P * br.lung; S.inhale(0.5, 1, 1); me.sucked = 0; }
      me.air = Math.max(0, me.air - dt / (34 - 12 * me.effort - 8 * me.fear - 4 * me.cold)); if (br.t - me.sucked > 5) { me.sucked = br.t; S.inhale(0.3, 0.5, 1); }
      const vol = br.n / P; me.stretch = Math.max(0, (vol - 5.2) / 1.4); br.lung = clamp(vol / 6, 0.15, 1.1); if (me.stretch > 1) { br.n = 5.2 * P; me.stretch = 0; me.hurt(0.38, "lungs"); S.gasp(); DW.bleed(me.head.x, me.head.y, me.head.z, 0.6); DW.bubbles(me.head.x, me.head.y, me.head.z, 24, 0.014, 0.25); }
      if (me.air <= 0) me.faint("air"); return;
    }
    if (br.ph === "none") { br.ph = "in"; br.t = 0; br.d = 0.6; me.stretch = 0; S.gasp(); me.co2 = Math.min(1, me.co2 + 0.4); }
    me.air = Math.min(1, me.air + dt * (src === "air" ? 0.5 : 0.25));
    if (br.ph === "in") {
      if (br.take === 0) { br.take = 1; br.d = di * (1 + 0.5 * br.stiff); if (src === "tank") me.gas = Math.max(0, me.gas - rate * (di + dout)); if (src !== "air" || me.co2 > 0.25) S.inhale(br.d, need, br.stiff); }
      br.lung = lerp(0.32, 0.72 + 0.2 * need, sm(0, br.d, br.t)); if (br.t >= br.d) { br.ph = "out"; br.t = 0; br.take = 0; br.d = dout; if (src !== "air") S.exhale(dout * 0.8, need); me.lastOut = 0; }
    } else {
      const u = br.t / br.d; br.lung = lerp(0.72 + 0.2 * need, 0.32, sm(0, 0.8, u)); if (src !== "air" && u < 0.75) { me.lastOut = 0; br.b = (br.b || 0) + dt * (10 + 14 * need); while (br.b > 1) { br.b--; const s = Math.random() < 0.5 ? 0.06 : -0.06; DW.bubbles(me.head.x + me.right.x * s + me.look.x * 0.08, me.head.y + 0.02, me.head.z + me.right.z * s + me.look.z * 0.08, 1, 0.010 + 0.012 * Math.random(), 0.05); } }
      if (br.t >= br.d) { br.ph = "in"; br.t = 0; br.take = 0; }
    }
  }
  const PAIN = 0.30;
  me.clear = function () {                                                  // blow against a pinched nose
    if (me.pinch > 0.25) return; me.pinch = 0.62; me.popT = 0.26;
  };
  function ears(dt, P, vy) {
    me.pinch = Math.max(0, (me.pinch || 0) - dt); if (me.popT > 0) { me.popT -= dt; if (me.popT <= 0 && me.earD > 0.02) { const was = me.earD; me.ear = Math.min(P, me.ear + 0.40); S.pop(); if (was > 0.08 && was < PAIN) me.habit++; } }
    if (P < me.ear) me.ear += (P - me.ear) * ez(4, dt);                    // coming up they look after themselves
    me.earD = P - me.ear; if (me.earD > 0.14) { me.sq = (me.sq || 0) - dt; if (me.sq <= 0) { me.sq = 0.7; S.squeal(c01(me.earD / 0.42)); } }
    // a diver who has done it a few times this day does it without being told, if he is not dropping like a stone
    if (me.habit > 7 && me.earD > 0.13 && vy > -1.25) me.clear();
    if (me.earD > 0.40 && vy < -0.12) { me.push = (me.push || 0) + dt; if (me.push > 1.6) { me.push = 0; me.ear = P; me.vertigo = 11; me.deaf = 60; me.hurt(0.16, "ear"); S.pop(); S.squeal(1); DW.bleed(me.head.x, me.head.y, me.head.z, 0.25); } } else me.push = Math.max(0, (me.push || 0) - dt);
    me.vertigo = Math.max(0, me.vertigo - dt); me.deaf = Math.max(0, me.deaf - dt); S.ears(me.deaf > 0 ? 0.75 : c01(me.earD / 0.5) * 0.6);
  }
  function blood(dt, P) {
    const spare = me.src === "spare", pn = P * (spare ? 0.40 : 0.79), n = me.n2; let ex = 0, owed = 0;
    for (let i = 0; i < 2; i++) { n[i] += (pn - n[i]) * (1 - Math.exp(-0.6931 * dt / HALF[i])); ex = Math.max(ex, (n[i] - (M0[i] + (P - 1) * 1.25)) / M0[i]); const at5 = spare ? 0.6 : 1.185; if (n[i] > M0[i]) owed = Math.max(owed, Math.log((n[i] - at5) / Math.max(0.05, M0[i] - at5)) * HALF[i] / 0.6931); }
    me.owed = owed; if (ex > 0) me.bubble = Math.min(1.3, (me.bubble || 0) + ex * dt * 0.16); else me.bubble = Math.max(0, (me.bubble || 0) - dt * (P > 1.35 ? 0.02 : 0.0025));
    // it comes on after, in the joints first
    me.bends += clamp(c01(me.bubble) - me.bends, -dt * 0.02, dt * 0.035); if (me.bends > 0.3 && Math.random() < dt * 0.25) me.cramp = 1.2; me.cramp = Math.max(0, (me.cramp || 0) - dt); if (me.bends > 0.6) me.hurtSlow(dt * 0.02, "bends");
    me.narc = sm(2.6, 6.2, me.narcP = lerp(me.narcP || 1, P, ez(0.25, dt)));
  }
  me.temp = (d) => lerp(lerp(19, 11, sm(17, 23, d)), 4, sm(38, 110, d));
  function warmth(dt, d) {
    if (me.mode === "swim") { const t = me.temp(d), loss = (0.0009 + (19 - t) * 0.00042) * (me.kit.dry ? 0.28 : 1) * (me.torn ? 1.5 : 1); me.cold = c01(me.cold + loss * dt); if (Math.abs(d - 20) < 3) { if (!me.cline) { me.cline = true; me.jolt = 0.3; me.co2 = Math.min(1, me.co2 + 0.15); } } else if (d < 14) me.cline = false; } else me.cold = Math.max(0, me.cold - dt * (me.b.z > 1.2 && me.mode !== "dock" ? 0.022 : 0.012));
    me.shiver = sm(0.42, 0.9, me.cold);
  }
  me.grip = () => 1 - 0.45 * me.shiver - 0.35 * me.bends - (me.cramp > 0 ? 0.4 : 0);                          // how well the hands still work
  me.hurt = function (k, why, from) {
    if (me.mode === "out" || me.dead) return; me.health = Math.max(0, me.health - k); me.why = why; me.jolt = Math.min(1.4, (me.jolt || 0) + 0.5 + k); me.fear = Math.min(1, me.fear + 0.3 + k); if (why === "bite") { me.bleed = Math.min(70, me.bleed + 90 * k); me.torn = true; if (from) me.v.addScaledVector(_a.copy(me.p).sub(from).normalize(), 1.6); S.gasp(); } if (me.health <= 0) { me.dead = true; DW.game.over(why === "bite" ? "eaten" : why === "lungs" || why === "bends" ? "bent" : "drowned"); }
  };
  me.hurtSlow = (k, why) => { me.health = Math.max(0, me.health - k); me.why = why; if (me.health <= 0 && !me.dead) { me.dead = true; DW.game.over(why === "bends" ? "bent" : "drowned"); } };
  me.faint = function (why) { if (me.out || me.dead) return; me.out = true; me.outT = 0; me.carryDrop && me.carryDrop(); me.work = null; me.hang = false; };

  // ---- under water ----------------------------------------------------------------------------------
  const SUIT = 5; me.vStar = (P) => 6.4 - SUIT / P;                       // litres in the jacket that make you weigh nothing here
  let kickPh = 0, frogT = 0, siltT = 0, ohT = 0, surfT = 0;
  const wish = new V3(), tgt = new V3(), nrm = new V3();
  function swim(dt, I) {
    const p = me.p, v = me.v, top = DW.surfY(p.x, p.z), d = Math.max(0, top - p.y), P = 1 + d / 10, F = me.look, R = me.right, w = me.work, item = me.carry; me.deep = -d; me.wet = true;
    ohT -= dt; if (ohT <= 0) { ohT = 0.18; me.overhead = d > 0.8 && DW.ray(p.x, p.y + 0.3, p.z, 0, 1, 0, Math.min(40, d)) < d - 0.5; me.wreck = DW.wreckAt(p); me.inside = !!DW.inside(p); me.tight = me.overhead || DW.ray(p.x, p.y, p.z, R.x, 0, R.z, 1.7) < 1.6 && DW.ray(p.x, p.y, p.z, -R.x, 0, -R.z, 1.7) < 1.6; }
    DW.current(p.x, p.y, p.z, _cu); if (me.inside) { _cu.x *= 0.06; _cu.z *= 0.06; }
    // up top: on your back pocket of air until you tip your head down and go
    const nose = me.pitch < -0.32 && I.my > 0.3; if (me.afloat) { if (I.down || nose) { me.afloat = false; surfT = 1.2; S.hiss({ bus: "wet", dur: 0.9, f0: 1900, f1: 900, gain: 0.12, at: 0.1 }); DW.bubbles(p.x, top - 0.12, p.z, 16, 0.012, 0.3); me.bcd = me.vStar(1.1) * 0.7; } } else if (surfT > 0) surfT -= dt; else if (d < 0.42 && !I.down && !nose && me.climbUp !== false) { me.afloat = true; }
    const busy = w ? 0.25 : 1, load = item ? 1 / (1 + item.kg / 26) : 1, weak = (1 - 0.25 * me.shiver) * (1 - 0.35 * me.bends) * (0.7 + 0.3 * sm(0, 0.35, me.health)); const fast = I.fast && !w && (!item || item.kg < 9) ? 1 : 0; let sp = (fast ? 1.95 - 0.55 * me.co2 : 1.12) * load * weak * busy; if (me.kit.tank === 2) sp *= 0.93;
    wish.set(0, 0, 0); if (me.afloat) { wish.set(Math.sin(me.yaw), 0, Math.cos(me.yaw)).multiplyScalar(I.my).addScaledVector(R, I.mx * 0.7); sp *= 0.8; } else { wish.copy(F).multiplyScalar(I.my > 0 ? I.my : I.my * 0.55).addScaledVector(R, I.mx * 0.7); wish.y += (I.up ? 0.8 : 0) - (I.down ? 0.8 : 0); }
    const wl = wish.length(); if (wl > 1) wish.multiplyScalar(1 / wl); const go = Math.min(1, wl); me.go = go; me.fast = fast && go > 0.2;
    // air in the jacket: swells as the water over it thins, and only spills when the shoulder is the highest part of you
    const star = me.vStar(P), vol = me.bcd / P; me.excess = vol - star; if (me.afloat) me.bcd += (11 - me.bcd) * ez(1.6, dt); else { if (vol < star && !I.down) { const add = Math.min(2.4 * P * dt, (star - vol) * P); me.bcd += add; if (me.src === "tank" && me.gas > 0) me.gas -= add; } else if (vol > star) { const r = axis.y < -0.25 ? 0 : 0.24 + (I.down ? 3 : 0); me.bcd = Math.max(star * P, me.bcd - r * P * dt); } if (vol > 13) { me.bcd = 13 * P; DW.bubbles(p.x, p.y + 0.2, p.z, 2, 0.014, 0.2); } }
    let net = vol - star + (br.lung - 0.5) * 0.9; if (item && !item.floats) net -= item.kg * 0.10; const vb = Math.sign(net) * Math.sqrt(Math.abs(net) * 10 / 250);
    tgt.copy(wish).multiplyScalar(sp); tgt.x += _cu.x; tgt.z += _cu.z; if (!me.afloat) tgt.y += vb;
    if (me.earD > PAIN - 0.03 && tgt.y < 0) tgt.y *= 1 - sm(PAIN - 0.03, 0.46, me.earD);                 // the head will not go down any further
    if (me.vertigo > 0) { const a = me.clock * 1.7, k = 0.5 * c01(me.vertigo / 6); tgt.x += Math.sin(a) * k; tgt.y += Math.cos(a * 1.3) * k; }
    if (me.hauled > 0 && L.on) { me.hauled -= dt; const a = anchorPt(); _a.copy(a).sub(p); const l = _a.length(); if (l > 0.4) tgt.addScaledVector(_a, 1.15 / l); if (L.crumbs.length && l < 0.6) L.crumbs.pop(); }
    if (me.follow > 0 && L.on && L.crumbs.length) { me.follow -= dt; const a = anchorPt(); _a.copy(a).sub(p); const l = _a.length(); tgt.set(_a.x, _a.y, _a.z).multiplyScalar((0.95 * weak) / Math.max(0.3, l)); wish.copy(_a).normalize(); me.go = 0.8; if (l < 0.55) L.crumbs.pop(); const yw = Math.atan2(_a.x, _a.z), pt = Math.asin(clamp(_a.y / Math.max(0.3, l), -1, 1)); if (!(I.lx || I.ly)) { me.yaw += wrap(yw - me.yaw) * ez(2.2, dt); me.pitch += (pt * 0.8 - me.pitch) * ez(1.6, dt); } }
    if (w && w.at) { _a.copy(w.at).sub(p); const l = _a.length(), want = w.reach || 0.72; if (l > want + 0.06) tgt.addScaledVector(_a, Math.min(1, (l - want) * 2.2) / l); else if (l < want - 0.12) tgt.addScaledVector(_a, -0.5 / Math.max(0.2, l)); }
    if (me.hang) { const q = B.bar.position; if (go > 0.25 || !B.shot.on) { me.hang = false; me.bcd = star * P; } else { _a.set(q.x - Math.sin(me.byaw) * 0.42, q.y - 0.36, q.z - Math.cos(me.byaw) * 0.42).sub(p); tgt.copy(_a).multiplyScalar(2.4); } }
    if (me.out) { tgt.set(_cu.x, me.hauled > 0 ? tgt.y : -0.22, _cu.z).addScaledVector(_a, me.hauled > 0 ? 1.1 : 0); }
    v.x += (tgt.x - v.x) * ez(me.go > 0.1 ? 2.0 : 1.15, dt); v.z += (tgt.z - v.z) * ez(me.go > 0.1 ? 2.0 : 1.15, dt); v.y += (tgt.y - v.y) * ez(me.go > 0.1 || me.hang ? 2.0 : 1.1, dt);
    p.addScaledVector(v, dt); if (me.afloat) { const q = top - 0.30; p.y += (q - p.y) * ez(3.2, dt); v.y = 0; } else if (p.y > top - 0.26) { p.y = top - 0.26; if (v.y > 1.1) S.splash(p, 0.5); v.y = Math.min(0, v.y); }
    // solid things: chest, head and hips each find their own way out
    let bump = DW.push(p, 0.33, nrm); if (bump) { const vn = v.dot(nrm); if (vn < 0) { if (vn < -1.0) { S.thud(p, 0.5); me.jolt = 0.4; DW.silt(p.x, p.y, p.z, 0.5); } v.addScaledVector(nrm, -vn * 1.02); } }
    _b.copy(p).addScaledVector(axis, 0.46); _c.copy(_b); if (DW.push(_b, 0.17)) p.add(_b.sub(_c).multiplyScalar(0.7)); _b.copy(p).addScaledVector(axis, -0.62); _c.copy(_b); if (DW.push(_b, 0.20)) p.add(_b.sub(_c).multiplyScalar(0.45)); if (DW.push(p, 0.30, nrm)) { const vn = v.dot(nrm); if (vn < 0) v.addScaledVector(nrm, -vn); }
    DW.rockPush(p, 0.32); const bed = DW.bedY(p.x, p.z); if (p.y < bed + 0.34) { if (v.y < -0.6) DW.silt(p.x, bed, p.z, 0.8); p.y = bed + 0.34; v.y = Math.max(0, v.y); } B.keel(p, v);
    // how the body lies in it
    const mv = wish.lengthSq() > 0.01 && me.go > 0.1, hs = Math.hypot(wish.x, wish.z); let c, yw = me.yaw;
    if (me.out) c = 0.1; else if (me.hang) c = 1.25; else if (w) { c = w.climb == null ? 0.75 : w.climb; if (w.at) yw = Math.atan2(w.at.x - p.x, w.at.z - p.z); } else if (me.afloat) c = mv ? 0.34 : 1.2; else if (mv) { c = Math.atan2(wish.y, hs + 1e-3); if (hs < 0.25) c = clamp(c, 0.2, 1.3); if (I.my >= -0.1 && hs > 0.2) yw = Math.atan2(wish.x, wish.z); if (item && item.kg > 9) c = Math.max(c, 0.35); } else c = 0.24;
    const s = w ? 3.2 : mv ? 3.6 : 2.0, dy = wrap(yw - me.byaw); me.climb += (clamp(c, -1.38, 1.38) - me.climb) * ez(mv ? 2.6 : 1.9, dt); me.byaw += dy * ez(s, dt); me.bank += (clamp(-dy * 0.8, -0.6, 0.6) * (mv ? 1 : 0.3) - me.bank) * ez(2.4, dt);
    // legs: a flutter in the open, a frog kick indoors where a flutter would bury you in silt
    const frog = me.tight && !fast && !me.follow; neutral(); const amp = me.afloat && !mv ? 0.22 : mv || me.fast ? (fast ? 0.46 : 0.30) : 0.05, hz = fast ? 1.65 : mv ? 1.0 : 0.45; kickPh += dt * hz * 6.283 * (me.out ? 0 : 1); me.effort += ((me.go * (fast ? 1 : 0.42) + (item ? item.kg / 60 : 0) + (w ? w.effort || 0.3 : 0)) - me.effort) * ez(0.7, dt); me.co2 = c01(me.co2 + (me.effort > 0.75 ? 0.075 : -0.09) * dt);
    if (me.hang) { W[N.llx] = -0.25; W[N.rlx] = -0.12; W[N.lkx] = 0.5; W[N.rkx] = 0.35; W[N.lfx] = W[N.rfx] = 0.4; }
    else if (frog && mv) { frogT = (frogT + dt * 0.62) % 1; const rec = sm(0.40, 0.72, frogT) * (1 - sm(0.76, 0.90, frogT)), sn = sm(0.74, 0.90, frogT) * (1 - sm(0.93, 1.0, frogT)); for (const e of [0, 1]) { const z = e ? -1 : 1; W[e ? N.rlx : N.llx] = -0.62 * rec + 0.05; W[e ? N.rlz : N.llz] = z * (0.42 * rec + 0.46 * sn); W[e ? N.rkx : N.lkx] = 0.12 + 1.5 * rec; W[e ? N.rfx : N.lfx] = 0.55 - 0.8 * rec; } if (frogT > 0.76 && !me.snap) { me.snap = true; } if (frogT < 0.5) me.snap = false; }
    else { const bend = mv ? 0 : me.afloat ? 0.2 : 0.75; for (const e of [0, 1]) { const f = kickPh + e * Math.PI, sF = Math.sin(f); W[e ? N.rlx : N.llx] = -amp * sF - (mv ? 0.02 : 0.10) - (w ? 0.25 : 0); W[e ? N.rkx : N.lkx] = 0.12 + bend * 0.9 + (w ? 0.5 : 0) + amp * 1.5 * Math.max(0, Math.cos(f + 0.5)); W[e ? N.rfx : N.lfx] = 0.42 + 0.7 * amp * Math.cos(f); W[e ? N.rlz : N.llz] = (e ? -1 : 1) * (0.05 + (mv ? 0 : 0.10)); } }
    // fins near the bottom lift it; so does backing into a corner of a cabin
    siltT -= dt * (0.25 + me.go) * (fast ? 2 : 1); if (siltT <= 0 && me.go > 0.1) { siltT = 0.55; _b.copy(p).addScaledVector(axis, -1.25); const low = _b.y - DW.bedY(_b.x, _b.z), fl = me.wreck ? DW.ray(_b.x, _b.y, _b.z, 0, -1, 0, 1.4) : 9, h = Math.min(low, fl); if (h < 1.25) DW.silt(_b.x, _b.y - h * 0.8, _b.z, (fast ? 1.1 : frog ? 0.22 : 0.55) * (1.25 - h)); if (fast) S.hiss({ bus: "wet", dur: 0.3, f0: 260, f1: 140, gain: 0.05, at: 0.4 }); }
    // the trunk and the head
    W[N.bx] = mv && !w ? -0.10 : -0.04; W[N.by] = mv && !frog ? Math.sin(kickPh) * 0.07 : 0; W[N.nx] = clamp(me.climb - 1.5708 - me.pitch, -0.87, 0.6); W[N.ny] = clamp(wrap(me.yaw - me.byaw), -1.1, 1.1); if (me.out) { W[N.nx] = 0.5; W[N.ny] = 0.3; }
    W[N.lax] = mv ? 0.1 : -1.25; W[N.laz] = mv ? 0.18 : 0.10; W[N.lex] = mv ? -0.35 : -1.1; W[N.rax] = -2.1; W[N.raz] = -0.1; W[N.rex] = -0.5; if (me.cramp > 0) { W[N.lkx] += 0.8; W[N.llx] -= 0.7; W[N.bx] += 0.3; W[N.lex] -= 0.8; }
    if (me.shiver > 0) { const q = me.shiver * 0.05 * Math.sin(me.clock * 57); W[N.lex] += q * 3; W[N.nz] += q; W[N.bz] += q; }
    pose(dt, me.out ? 2.5 : 9); axis.set(Math.cos(me.climb) * Math.sin(me.byaw), Math.sin(me.climb), Math.cos(me.climb) * Math.cos(me.byaw)); const bob = (br.lung - 0.5) * 0.03; g.rotation.set(1.5708 - me.climb, me.byaw, 0, "YXZ"); rig.model.rotation.y += (me.bank - rig.model.rotation.y) * ez(6, dt); g.position.copy(p).addScaledVector(axis, -1.05); g.position.y += bob;
    // a wound leaves a trail anything can follow
    if (me.bleed > 0) { me.bleed -= dt; me.bt = (me.bt || 0) - dt; if (me.bt <= 0) { me.bt = 0.5; DW.bleed(p.x, p.y, p.z, 0.10 + 0.004 * me.bleed); } me.hurtSlow(dt * 0.0016, "bite"); }
    return P;
  }

  // ---- arms ------------------------------------------------------------------------------------------
  const HT = { l: new V3(), r: new V3() }, HK = { l: 0, r: 0 }, HW = { l: 0, r: 0 }, SHO = { l: new V3(), r: new V3() };
  // send a hand somewhere this frame (world)
  me.reach = function (s, x, y, z, k) { HT[s].set(x, y, z); HW[s] = k == null ? 1 : k; };
  const frame = (f, r, u, out) => out.copy(me.p).addScaledVector(axis, 0.27).addScaledVector(me.look, f).addScaledVector(me.right, r).addScaledVector(UP, u);
  function arms(dt) {
    const w = me.work, m = me.mode; me.aim = null;
    if (m === "swim" && !me.out) {
      // the lamp goes where the eyes go
      if (!(HW.r > 0)) { frame(0.50, 0.17, -0.10, _a); me.reach("r", _a.x, _a.y, _a.z, 0.95); }
      if (w) { if (w.r) me.reach("r", w.r.x, w.r.y, w.r.z); if (w.l) me.reach("l", w.l.x, w.l.y, w.l.z); if (w.at) { _d.copy(w.at).sub(me.hand.r).normalize(); me.aim = _d; } }
      else if (me.pinch > 0) { _a.set(0, 1.525, 0.175).applyMatrix4(headRest); me.reach("l", _a.x, _a.y, _a.z, 1); }
      else if (me.gauge > 0.05) { frame(0.33, -0.05, -0.05, _a); me.reach("l", _a.x, _a.y, _a.z, me.gauge); }
      else if (me.hang) { const q = B.bar.position; me.reach("l", q.x + 0.18, q.y, q.z + 0.05); }
      else if (me.tug) { const s = Math.max(0, Math.sin(me.tug.t / 0.46 * 6.283)), a = anchorPt(); _a.copy(a).sub(tie).normalize(); _b.copy(tie).addScaledVector(_a, 0.42 - 0.22 * s).addScaledVector(me.look, 0.2); me.reach("l", _b.x, _b.y, _b.z, 1); }
      else if (me.follow > 0 && L.crumbs.length) { const a = anchorPt(); _a.copy(a).sub(me.p).normalize(); const s = (me.clock * 0.9) % 1, k = Math.abs(s - 0.5) * 2; _b.copy(me.p).addScaledVector(axis, 0.1).addScaledVector(_a, 0.25 + 0.4 * k); me.reach("l", _b.x, _b.y, _b.z, 1); }
      else if (B.winch.held && !me.carry) { frame(0.42, -0.20, -0.18, _a); me.reach("l", _a.x, _a.y, _a.z, 1); }
      else if (me.bleed > 22) { _a.copy(me.p).addScaledVector(axis, -0.05); me.reach("l", _a.x, _a.y, _a.z, 0.7); }
    }
    g.updateMatrixWorld(true);
    for (const s of ["l", "r"]) { const k = HK[s] += (HW[s] - HK[s]) * ez(HW[s] > HK[s] ? 8 : 6, dt); if (HW[s] > 0) { if (SHO[s].lengthSq() === 0 || SHO[s].distanceToSquared(HT[s]) > 9) SHO[s].copy(HT[s]); } if (HW[s] > 0) { _e.copy(me.p).sub(me.wasP || me.p); SHO[s].add(_e).lerp(HT[s], ez(13, dt)); } else if (k > 0.02) SHO[s].add(_e.copy(me.p).sub(me.wasP || me.p)); if (k > 0.02) CBZ.charArmTo(rig, SHO[s], s, k); else SHO[s].set(0, 0, 0); HW[s] = 0; }
    (me.wasP = me.wasP || new V3()).copy(me.p); g.updateMatrixWorld(true); rig.sockets.leftHand.getWorldPosition(me.hand.l); rig.sockets.rightHand.getWorldPosition(me.hand.r);
    const grip = (s, p) => { if (rig["_dw" + s] !== p) { rig["_dw" + s] = p; if (rig.setHandPose) rig.setHandPose(s, p); } }; grip("left", w || me.hang || me.carry || me.tug || me.follow > 0 || B.winch.held ? "fist" : "relaxed"); grip("right", lampM.visible || w ? "fist" : "relaxed");
  }
  me.handPoint = (out, s) => out.copy(me.hand[s || "l"]);
  me.reachable = (q, r) => me.p.distanceTo(q) < r;

  // things worn that move with the head or the breath, after the pose is made
  const headRest = new THREE.Matrix4(), bodyRest = new THREE.Matrix4(), REST = { h: new THREE.Matrix4(), b: new THREE.Matrix4() }; let regIn = 0, maskOn = 0, finOn = 0;
  function rest() { g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true); REST.h.copy(rig.head.matrixWorld).invert(); REST.b.copy(rig.body.matrixWorld).invert(); }
  const dress0 = me.dress; me.dress = function () { dress0(); rest(); readJ(); };
  function worn(dt) {
    headRest.multiplyMatrices(rig.head.matrixWorld, REST.h); bodyRest.multiplyMatrices(rig.body.matrixWorld, REST.b); const m = me.mode, on = m === "swim" || m === "roll" || m === "gunwale" && me.ready || m === "ladder" && me.t < 0.5 ? 1 : 0; regIn += (on - regIn) * ez(5, dt); maskOn += (on - maskOn) * ez(6, dt); me.head.set(0, 1.54, 0.09).applyMatrix4(headRest); me.eye = (me.eye || new V3()).set(0, 1.575, 0.075).applyMatrix4(headRest);
    mask.rotation.x = -1.02 * (1 - maskOn); for (const f of fins) f.visible = finOn > 0.5; if (B.finRack) B.finRack.visible = finOn < 0.5;
    // the regulator: between the teeth, or hanging on its hose
    _a.set(0, 1.498, 0.118).applyMatrix4(headRest); _b.set(-0.07, 1.04, 0.19).applyMatrix4(bodyRest); _c.lerpVectors(_b, _a, regIn); _q.setFromRotationMatrix(headRest); _q2.setFromRotationMatrix(bodyRest); _q2.slerp(_q, regIn); _m.copy(g.matrixWorld).invert(); reg.position.copy(_c).applyMatrix4(_m); g.getWorldQuaternion(_q); reg.quaternion.copy(_q.invert().multiply(_q2));
    hose.show(true); const y1 = me.kit.tank === 1 ? 1.46 : 1.43; _a.set(-0.02, y1, -0.15).applyMatrix4(bodyRest); _b.set(-0.30, 1.42, -0.02).applyMatrix4(bodyRest); _d.set(-0.20, lerp(1.0, 1.44, regIn), 0.20).applyMatrix4(bodyRest); _e.set(-0.055, 0, 0.018).applyQuaternion(_q2).add(_c); hose.set((t, o) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; o.x = a * _a.x + b * _b.x + c * _d.x + d * _e.x; o.y = a * _a.y + b * _b.y + c * _d.y + d * _e.y; o.z = a * _a.z + b * _b.z + c * _d.z + d * _e.z; }); hose.draw();
    const air = clamp((me.mode === "swim" ? me.bcd / (1 + me.depth() / 10) : 2) / 11, 0, 1); wing.scale.x += (0.86 + 0.24 * air - wing.scale.x) * ez(4, dt); wing.scale.z = 0.8 + (wing.scale.x - 0.86) * 1.6; rig.body.scale.z = rig.body.scale.z || 1;
    // the gauge turns to the eye
    gauge.updateWorldMatrix(true, false); _a.copy(CBZ.camera.position); if (camD > 0.9 && me.gauge < 0.4) _a.copy(me.eye); rig.low.la.worldToLocal(_a).sub(gauge.position); const want = Math.atan2(_a.x, _a.z); gauge.rotation.y += wrap(want - gauge.rotation.y) * ez(8, dt);
  }

  // ---- on your feet, on her deck or ashore --------------------------------------------------------------
  /* OVER THE GAP, boat to pier or back: weight down, one long step with the arms
     out for it, and the knee takes it on the other side. */
  const HP = { from: new V3(), to: new V3(), x: 0, y: 0, z: 0, yaw: 0, boat: false, mode: "dock" };
  me.hop = function (mode, boat, x, y, z, yaw) { HP.mode = mode; HP.boat = boat; HP.x = x; HP.y = y; HP.z = z; HP.yaw = yaw; HP.from.copy(g.position); me.to("hop"); from.yaw = g.rotation.y; me.wx = me.wz = 0; };
  function hop(dt) {
    const t = me.t / 1.05, dip = sm(0, 0.16, t) * (1 - sm(0.18, 0.34, t)), over = sm(0.18, 0.74, t), land = sm(0.66, 0.76, t) * (1 - sm(0.78, 1, t)), air = Math.sin(Math.PI * c01((t - 0.18) / 0.56)); if (HP.boat) B.W(HP.x, HP.y, HP.z, HP.to); else HP.to.set(HP.x, HP.y, HP.z); const yaw = HP.yaw + (HP.boat ? B.rec.heading : 0); neutral();
    W[N.llx] = -0.95 * air - 0.45 * dip - 0.5 * land; W[N.lkx] = 0.75 * air * (1 - over) + 0.8 * dip + 0.85 * land; W[N.rlx] = 0.55 * air - 0.45 * dip - 0.2 * land; W[N.rkx] = 0.35 * air + 0.8 * dip + 0.7 * land; W[N.laz] = 0.12 + 0.75 * air + 0.3 * land; W[N.raz] = -W[N.laz]; W[N.lex] = W[N.rex] = -0.35; W[N.bx] = 0.10 + 0.22 * dip + 0.26 * land; W[N.nx] = 0.30 * (1 - over); pose(dt, 16);
    g.position.lerpVectors(HP.from, HP.to, over); g.position.y += 0.20 * air - 0.10 * (dip + land); g.rotation.set(0, from.yaw + wrap(yaw - from.yaw) * sm(0, 0.35, t), 0, "YXZ"); rig.model.rotation.y *= 1 - ez(8, dt); axis.set(0, 1, 0); me.p.set(g.position.x, g.position.y + 1.15, g.position.z); me.wet = me.inside = me.overhead = me.tight = false; if (t > 0.70 && !HP.hit) { HP.hit = true; S.thud(me.p, 0.3, "air"); if (HP.boat && CBZ.hullHeelImpulse) CBZ.hullHeelImpulse(B.rec, 0.8, { x: Math.sign(HP.x || 1), z: 0, from: "step", dur: 0.2 }); }
    if (t >= 1) { HP.hit = false; me.b.x = HP.x; me.b.y = HP.y; me.b.z = HP.z; me.byaw = HP.yaw; me.mode = HP.mode; me.t = 0; }
  }
  const deck = { floor: (x, z, y) => B.floorAt(x, z, y, 0.12), block: (p, r) => B.blockWalk(p, r), W: (x, y, z, o) => B.W(x, y, z, o), yaw: () => B.rec.heading, tilt: 1 }; me.ground = deck; me.deckGround = deck;
  function walk(dt, I, G) {
    const b = me.b, loc = me.yaw - G.yaw(), run = I.fast ? 1 : 0, tired = 1 - 0.25 * me.bends; let mx = Math.sin(loc) * I.my - Math.cos(loc) * I.mx, mz = Math.cos(loc) * I.my + Math.sin(loc) * I.mx; const l = Math.min(1, Math.hypot(mx, mz)); const sp = l * (run ? 2.6 : 1.45) * tired, tx = l > 0.05 ? mx / Math.hypot(mx, mz) * sp : 0, tz = l > 0.05 ? mz / Math.hypot(mx, mz) * sp : 0;
    me.wx = (me.wx || 0) + (tx - (me.wx || 0)) * ez(8, dt); me.wz = (me.wz || 0) + (tz - (me.wz || 0)) * ez(8, dt); const nx = b.x + me.wx * dt, nz = b.z + me.wz * dt; _f.set(nx, b.y, nz); G.block(_f, 0.24); let f = G.floor(_f.x, _f.z, b.y); if (f > -5) { b.x = _f.x; b.z = _f.z; } else { f = G.floor(_f.x, b.z, b.y); if (f > -5) b.x = _f.x; else { f = G.floor(b.x, _f.z, b.y); if (f > -5) b.z = _f.z; else f = b.y; } }
    b.y += (f - b.y) * ez(f > b.y ? 13 : 16, dt); const v = Math.hypot(me.wx, me.wz); if (v > 0.15) me.byaw += wrap(Math.atan2(me.wx, me.wz) - me.byaw) * ez(9, dt); stand(dt, G, v);
  }
  function stand(dt, G, v) {
    const b = me.b, t = B.group.rotation; G.W(b.x, b.y, b.z, _a); g.position.copy(_a); g.rotation.set(G.tilt ? -t.x * 0.6 : 0, G.yaw() + me.byaw, G.tilt ? -t.z * 0.6 : 0, "YXZ"); rig.model.rotation.y *= 1 - ez(6, dt); CBZ.animChar(rig, v, dt); me.p.set(_a.x, _a.y + 1.15, _a.z); me.v.set(0, 0, 0); me.wet = false; me.overhead = false; me.inside = false; me.tight = false; axis.set(0, 1, 0);
    const n = clamp(wrap(me.yaw - G.yaw() - me.byaw), -1.1, 1.1); DW.lookTo(me, rig, n, clamp(-me.pitch * 0.7, -0.6, 0.6), 6, dt); rig.body.rotation.x += 0.07 + 0.35 * me.bends + 0.16 * me.shiver; if (me.shiver > 0.1) rig.body.rotation.z += Math.sin(me.clock * 57) * 0.012 * me.shiver; readJ();
  }

  // ---- the roll, the ladder, the wheel ---------------------------------------------------------------------
  const SEAT = { x: -1.80, y: 1.13, z: 0.62, yaw: 1.5708 };
  const from = { x: 0, y: 0, z: 0, yaw: 0 }; me.to = function (mode) { me.mode = mode; me.t = 0; from.x = me.b.x; from.y = me.b.y; from.z = me.b.z; from.yaw = me.byaw; me.work = null; readJ(); };
  const sitPose = (lean) => { W[N.llx] = -1.42; W[N.rlx] = -1.36; W[N.lkx] = 1.42; W[N.rkx] = 1.30; W[N.llz] = 0.12; W[N.rlz] = -0.14; W[N.lfx] = 0; W[N.rfx] = 0; W[N.bx] = lean; };
  // the hips on a point, the body turned by R about it
  const seatAt = (q, rx, yaw, tilt) => { g.rotation.set(rx, yaw, tilt || 0, "YXZ"); _q.setFromEuler(g.rotation); _b.set(0, 0.80, -0.03).applyQuaternion(_q); g.position.copy(q).sub(_b); axis.set(0, 1, 0).applyQuaternion(_q); me.p.copy(q).addScaledVector(axis, 0.34); };
  const DECK_ACT = {
    sit: { tap() { me.to("gunwale"); me.ready = false; } }, up: { tap() { me.b.x = -1.30; me.b.y = 0.585; me.b.z = 0.62; me.to("deck"); finOn = 0; me.ready = false; L.off(); } }, roll: { tap() { me.to("roll"); } },
    helm: { tap() { me.to("helm"); B.helmed = true; B.throttle = 0; me.yaw = B.rec.heading; me.pitch = -0.16; } }, off: { tap() { me.to("deck"); me.b.x = -0.1; me.b.y = 1.24; me.b.z = 2.6; B.helmed = false; B.throttle = 0; B.steer = 0; } },
    anchor: { tap() { if (B.anchor.on) B.weigh(); else B.dropAnchor(); } }, shot: { tap() { if (B.shot.on) B.liftShot(); else B.dropShot(); } }, pump: { hold(dt) { B.pump(dt); me.pumping = 0.3; } }, board: { tap() { me.to("ladder"); me.side = B.L(me.p, _a).x > 0 ? 1.05 : -1.05; me.hang = false; } },
    clear: { tap() { me.clear(); }, hold() { if (me.pinch <= 0.12 && me.earD > 0.02) me.clear(); } }, dump: { tap() { dump(1.6); }, hold(dt) { dump(7 * dt); } }, blow: { hold(dt) { const P = 1 + me.depth() / 10; br.n = Math.max(0.9 * P, br.n - 1.9 * P * dt); me.air = Math.min(1, me.air + dt * 0.022); me.lastOut = 0; DW.bubbles(me.head.x, me.head.y, me.head.z, 2, 0.012, 0.06); me.blowT = (me.blowT || 0) - dt; if (me.blowT <= 0) { me.blowT = 0.6; S.exhale(0.6, 0.5); } } },
    follow: { hold() { me.follow = 0.25; } }, answer: { tap() { me.signal(1); } }, lamp: { tap() { me.lamp = true; S.click(null, 0.5); } }, peek: { hold() { me.peek = 0.3; } }, haul: { tap() { me.signal(4); } }, hang: { tap() { me.hang = true; me.bcd = me.vStar(1 + me.depth() / 10) * (1 + me.depth() / 10); } },
    warm: { hold(dt) { me.cold = Math.max(0, me.cold - 0.05 * dt); } },
  };
  const dump = (l) => { const P = 1 + me.depth() / 10; if (me.excess < -1.5) return; me.bcd = Math.max(0, me.bcd - l * P); _b.set(0.13, 1.33, -0.06).applyMatrix4(bodyRest); DW.bubbles(_b.x, _b.y, _b.z, Math.ceil(l * 6), 0.016, 0.12); me.dumpS = (me.dumpS || 0) - l; if (me.dumpS < 0) { me.dumpS = 1.4; S.hiss({ bus: "wet", dur: 0.35, f0: 2400, f1: 1500, gain: 0.12, at: 0.15 }); } };

  function gunwale(dt, I) {
    const k = sm(0, 0.85, me.t); neutral(); B.W(SEAT.x, SEAT.y, SEAT.z, _h); const busy = me.t > 0.9 && !me.ready; sitPose(busy ? 0.75 : 0.10 + 0.03 * Math.sin(me.clock * 1.1)); W[N.ny] = clamp(wrap(me.yaw - B.rec.heading - SEAT.yaw), -1.2, 1.2) * k; W[N.nx] = clamp(-me.pitch * 0.6, -0.5, 0.5);
    if (k < 1) { const x = lerp(from.x, SEAT.x, k), z = lerp(from.z, SEAT.z, k); B.W(x, lerp(from.y + 0.80, SEAT.y, k), z, _h); me.byaw = from.yaw + wrap(SEAT.yaw - from.yaw) * sm(0, 0.6, me.t); } else me.byaw = SEAT.yaw;
    pose(dt, 7); seatAt(_h, -B.group.rotation.x * 0.5, B.rec.heading + me.byaw, 0); me.wet = false; me.b.x = lerp(from.x, SEAT.x, k); me.b.z = lerp(from.z, SEAT.z, k); me.b.y = SEAT.y; me.deep = 0;
    if (me.t > 0.9 && !me.ready) { const f = me.t < 1.7 ? "ll" : "rl"; rig.parts[f].userData.foot.getWorldPosition(_a); me.reach("l", _a.x, _a.y + 0.06, _a.z); me.reach("r", _a.x, _a.y + 0.10, _a.z); if (me.t > 1.3 && finOn < 0.5) { finOn = 1; S.thud(me.p, 0.2, "air"); } if (me.t > 2.3) { me.ready = true; me.gas = me.kit.cap; L.clip(); last.set(0, 0, 0); S.hiss({ bus: "air", dur: 0.4, f0: 3000, gain: 0.08 }); } }
    else if (me.ready) { const q = (me.clock % 13); if (q < 1.7) { frame(0.30, -0.02, 0.0, _a); me.reach("l", _a.x, _a.y, _a.z, sm(0, 0.4, q) * (1 - sm(1.3, 1.7, q))); } else B.W(-1.55, 0.98, 0.98, _a), me.reach("l", _a.x, _a.y, _a.z, 0.0); B.W(-1.42, 1.13, 0.36, _a); me.reach("r", _a.x, _a.y, _a.z, 0.8); if (!DW.title) { DW.offer("use", 5, "Roll in", DECK_ACT.roll); DW.offer("body", 1, "Get up", DECK_ACT.up); } }
  }
  const pv = new V3(), pvv = new V3();
  function roll(dt) {
    const t = me.t, h = B.rec.heading + SEAT.yaw; neutral(); let rx;
    if (t < 0.62) {                                                       // chin down, a hand over the mask, one breath, weight going back
      const a = sm(0, 0.35, t), b = sm(0.35, 0.62, t); rx = 0.16 * a - 0.55 * b; sitPose(0.18 * a + 0.25 * b); W[N.nx] = 0.55; B.W(SEAT.x, SEAT.y, SEAT.z, pv); pvv.set(-Math.sin(h) * 1.15, 0.35, -Math.cos(h) * 1.15); me.wetT = 0;
    } else {
      const top = DW.surfY(pv.x, pv.z), under = pv.y < top - 0.1; if (!under) pvv.y -= 9.8 * dt; else { if (!me.wetT) { me.wetT = t; S.splash(pv, 1); S.exhale(1.0, 1); me.jolt = 0.9; for (let i = 0; i < 9; i++) DW.bubbles(pv.x, top - 0.15 - i * 0.12, pv.z, 9, 0.016, 0.7); for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, s = 0.6 + Math.random() * 1.6; DW.puff(pv.x + Math.cos(a) * 0.3, top + 0.05, pv.z + Math.sin(a) * 0.3, { air: true, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 1.6 + Math.random() * 2.6, gravity: 9.8, size: 0.09 + Math.random() * 0.12, life: 0.9, alpha: 0.5, hex: 0xdfeef0, drag: 0.4 }); } if (CBZ.waterRippleAt) CBZ.waterRippleAt(pv.x, pv.z, 1.6); if (CBZ.waterImpactAt) try { CBZ.waterImpactAt(pv.x, pv.z, 0.6); } catch (e) {} } const q = ez(2.6, dt); pvv.x *= 1 - q; pvv.z *= 1 - q; pvv.y += (0.55 * sm(0.5, 1.4, t - me.wetT) - pvv.y) * ez(3.4, dt); }
      pv.addScaledVector(pvv, dt); const u = t - 0.62; rx = -0.39 - 5.60 * sm(0, 2.15, u); sitPose(0.42 * (1 - sm(0.7, 1.5, u))); const op = sm(0.8, 1.9, u); W[N.llx] = lerp(-1.5, -0.35, op); W[N.rlx] = lerp(-1.4, -0.15, op); W[N.lkx] = lerp(1.2, 0.5, op); W[N.rkx] = lerp(1.1, 0.35, op); W[N.lfx] = W[N.rfx] = 0.3; W[N.nx] = lerp(0.55, -0.2, op);
      if (u > 2.15) { me.mode = "swim"; me.t = 0; me.climb = 1.5708 - (rx + 6.2832); me.byaw = h; me.v.copy(pvv); me.afloat = false; surfT = 1.0; me.bcd = me.vStar(1.1) * 1.3; me.ear = 1; rig.model.rotation.y = 0; me.bank = 0; me.down = 0; seatAt(pv, rx, h, 0); return; }
    }
    pose(dt, 12); seatAt(pv, rx, h, 0); _a.set(0, 1.53, 0.19).applyMatrix4(headRest); if (t < 2.0) me.reach("r", _a.x, _a.y, _a.z, 1); _a.set(0.03, 1.10, 0.20).applyMatrix4(bodyRest); if (t < 1.9) me.reach("l", _a.x, _a.y, _a.z, 1); me.deep = 0; B.L(me.p, _a); me.b.x = _a.x; me.b.z = _a.z;
  }
  function ladder(dt) {
    const slow = 1 + 0.35 * (me.kit.tank === 2) + 0.4 * me.shiver + 0.5 * me.bends; const t = me.t = me.t - dt + dt / slow, x = me.side || 1.05; if (!me.lad) { me.lad = B.L(me.p, new V3()); me.ladY = me.byaw - B.rec.heading; S.splash(me.p, 0.35); } neutral();
    const a = sm(0, 0.7, t), c = sm(0.7, 3.0, t), o = sm(3.0, 3.9, t), step = clamp((t - 0.7) / 2.3, 0, 1) * 4, s = Math.sin(step * Math.PI), fy = lerp(-1.55, 0.28, c), px = lerp(me.lad.x, x, a), pz = lerp(lerp(me.lad.z, -7.18, a), -5.55, o), py = lerp(lerp(me.lad.y - 1.05, fy, a), 0.60, o);
    const lift = Math.max(0, s), low = Math.max(0, -s); if (o <= 0) { W[N.llx] = -0.35 - 0.75 * lift; W[N.lkx] = 0.55 + 0.75 * lift; W[N.rlx] = -0.35 - 0.75 * low; W[N.rkx] = 0.55 + 0.75 * low; W[N.bx] = 0.28; W[N.nx] = -0.45; } else { const q = Math.sin(o * Math.PI); W[N.llx] = -0.9 * q; W[N.lkx] = 1.1 * q; W[N.rlx] = 0.15 * q; W[N.bx] = 0.45 * q; }
    pose(dt, 9); g.rotation.set(lerp(1.5708 - me.climb, 0, a), B.rec.heading + me.ladY * (1 - a) + 0, 0, "YXZ"); rig.model.rotation.y *= 1 - ez(8, dt); B.W(px, py, pz, _a); g.position.copy(_a); me.p.set(_a.x, _a.y + 1.15, _a.z); axis.set(0, 1, 0); if (t > 0.45 && finOn > 0.5) { finOn = 0; }
    if (o < 0.6) { const h = 0.28 - 0.0, up = c * 0.95; for (const e of [-1, 1]) { const alt = (e > 0 ? lift : low) * 0.16; B.W(x + e * 0.22, Math.min(h + up + 0.25 + alt - 0.2, 1.35), -6.80 + 0.35 * c, _b); me.reach(e > 0 ? "l" : "r", _b.x, _b.y, _b.z, a); } }
    if (Math.random() < dt * 24 * (1 - o)) DW.puff(me.p.x + (Math.random() - 0.5) * 0.5, me.p.y - 0.4 + Math.random() * 0.4, me.p.z + (Math.random() - 0.5) * 0.4, { air: true, gravity: 9.8, size: 0.025, life: 0.6, alpha: 0.6, hex: 0xdfeef0, vy: 0 });
    if (o >= 1) { me.lad = null; me.b.x = x; me.b.y = 0.6; me.b.z = -5.55; me.byaw = 0; me.to("deck"); me.ready = false; L.off(); me.wet = false; S.thud(me.p, 0.4, "air"); if (DW.onBoard) DW.onBoard(); }
  }
  function helm(dt, I) {
    neutral(); const k = sm(0, 0.7, me.t); B.W(lerp(from.x, -0.62, k), lerp(from.y + 0.8, 1.82, k), lerp(from.z, 3.02, k), _h); me.byaw = from.yaw + wrap(0 - from.yaw) * k; sitPose(0.06); pose(dt, 7); seatAt(_h, -B.group.rotation.x * 0.5, B.rec.heading + me.byaw, -B.group.rotation.z * 0.5); me.wet = false; me.deep = 0; me.b.x = -0.62; me.b.y = 1.24; me.b.z = 3.0; W[N.ny] = clamp(wrap(me.yaw - B.rec.heading), -1, 1);
    B.steer += (clamp(I.mx, -1, 1) - B.steer) * ez(5, dt); if (Math.abs(I.my) > 0.15) { const was = B.throttle; B.throttle = clamp(B.throttle + I.my * dt * (Math.sign(I.my) !== Math.sign(was) && Math.abs(was) > 0.05 ? 2.2 : 0.8), -0.5, me.top || 0.72); if (was !== 0 && Math.sign(was) !== Math.sign(B.throttle)) { B.throttle = 0; me.gate0 = 0.35; } if (me.gate0 > 0) { me.gate0 -= dt; B.throttle = 0; } } else if (Math.abs(B.throttle) < 0.08) B.throttle = 0;
    const a = B.steer * 1.4; for (const e of [-1, 1]) { const q = a + (e > 0 ? 0 : Math.PI); B.W(-0.62 + Math.cos(q) * 0.185, 2.14 + Math.sin(q) * 0.17, 3.36 - Math.sin(q) * 0.05, _a); me.reach(e > 0 ? "l" : "r", _a.x, _a.y, _a.z, k); }
    if (k >= 1) { const slow = Math.abs(B.rec.v) < 1.6; if (B.moor) { } else if (B.anchor.on || slow) DW.offer("use", 4, B.anchor.on ? (B.anchor.up ? "Weighing" : "Weigh anchor") : "Drop anchor", DECK_ACT.anchor); DW.offer("body", 2, "Leave the wheel", DECK_ACT.off); }
  }
  function deckVerbs() {
    const b = me.b, by = (x, z, r) => Math.hypot(b.x - x, b.z - z) < r; if (me.bends > 0.75) return;
    if (by(-1.35, 0.62, 0.75) && !B.moor && Math.abs(B.rec.v) < 1.2) DW.offer("use", 5, "Suit up", DECK_ACT.sit); if (by(-0.62, 2.7, 0.85) && b.y > 1) DW.offer("use", 6, "Take the wheel", DECK_ACT.helm); if (by(1.15, 0.75, 0.7) && b.y < 1 && B.water > 0.03) DW.offer("use", 6, "Pump", DECK_ACT.pump);
    if (by(-1.2, -2.7, 0.95) && !B.moor && Math.abs(B.rec.v) < 1) DW.offer("use", 4, B.shot.on ? "Lift the shot line" : "Drop the shot line", DECK_ACT.shot);
  }
  function swimVerbs(P) {
    const d = me.depth(), v = me.v, p0 = me.p; if (me.out) return;
    if (br.ph === "none" && d > 0.6 && (v.y > 0.15 || me.stretch > 0.05)) DW.offer("body", 10, "Breathe out", DECK_ACT.blow); else if (me.excess > 2.2 && v.y > 0.12 && !me.afloat) DW.offer("body", 9, "Dump air", DECK_ACT.dump); else if (me.earD > 0.10) DW.offer("body", 8, "Equalize", DECK_ACT.clear);
    else if (me.asked > 0 && L.on) DW.offer("body", 7, "Pull back once", DECK_ACT.answer); else if (L.on && (me.gas < me.kit.cap * 0.10 || me.health < 0.4 || me.bends > 0.5) && d > 3 && DW.mate.order !== "haul") DW.offer("body", 6, "Pull four: haul me up", DECK_ACT.haul); else if (L.on && L.crumbs.length && me.inside && (me.gas < me.kit.cap * 0.45 || me.fear > 0.4 || L.crumbs.length > 3 || DW.siltAt(p0.x, p0.y, p0.z) > 0.25)) DW.offer("body", 5, "Follow the line", DECK_ACT.follow); else if (L.taut > 0) DW.offer("body", 4, "Follow the line", DECK_ACT.follow); else if (!me.lamp && (me.inside || DW.light < 0.32) && d > 1) DW.offer("body", 3, "Lamp on", DECK_ACT.lamp); else if (me.unread > 75 && d > 3 && me.src === "tank") DW.offer("body", 2, "Read the gauge", DECK_ACT.peek);
    if (B.shot.on && !me.hang && me.p.distanceTo(B.bar.position) < 1.5) DW.offer("use", me.owed > 0 ? 9 : 3, "Hold the bar", DECK_ACT.hang);
    B.L(me.p, _a); if (Math.abs(_a.x) < 2.0 && _a.z < -6.2 && _a.z > -9.4 && d < 1.3 && Math.abs(B.rec.v) < 1.4) DW.offer("use", 8, "Climb aboard", DECK_ACT.board);
  }

  /* ---- THE EYE -----------------------------------------------------------------------------------------
     Over the shoulder in open water; it closes in as the walls do until it is
     your own eye behind the glass. */
  let camD = 2.6, camF = 0, shX = 0; const eye = new V3(), aim = new V3(), jig = new V3(); me.camD = () => camD;
  function camera(dt) {
    const C = CBZ.camera, m = me.mode, p = me.p; let want, up, side; me.look.set(Math.cos(me.pitch) * Math.sin(me.yaw), Math.sin(me.pitch), Math.cos(me.pitch) * Math.cos(me.yaw)); me.right.set(-Math.cos(me.yaw), 0, Math.sin(me.yaw));
    if (m === "helm") { want = 10.5; up = 3.4; side = 0; } else if (m === "deck" || m === "dock" || m === "hop") { want = m === "deck" && me.b.z > 1.2 ? 1.0 : 3.1; up = 0.55; side = 0.35; } else if (m === "gunwale" || m === "roll") { want = 3.9; up = 0.35; side = 0; } else if (m === "ladder") { want = 3.6; up = 0.5; side = 0; } else { want = 2.85; up = 0.58; side = 0.50; }
    if (me.gauge > 0.3 && m === "swim") want = 0; aim.set(p.x, p.y + (m === "swim" ? up : up + 0.1), p.z); if (m === "helm") B.W(0, 2.2 + 0.0, 1.2, aim), aim.y += 0.4; const F = me.look, R = me.right;
    const s = side * c01(camD / 1.6); _a.copy(aim).addScaledVector(R, s); if (m === "swim" && s > 0.02) { const h = DW.ray(aim.x, aim.y, aim.z, R.x, 0, R.z, s, 0.12); _a.copy(aim).addScaledVector(R, Math.min(s, h)); }
    let hit = want; if (want > 0 && m !== "helm") { hit = Math.min(want, DW.ray(_a.x, _a.y, _a.z, -F.x, -F.y, -F.z, want, 0.16)); if (m === "dock" && DW.dock && DW.dock.ray) hit = Math.min(hit, DW.dock.ray(_a, F, want)); } if (hit < 0.95 && m === "swim") hit = 0;
    camD += (hit - camD) * ez(hit < camD ? 12 : 2.2, dt); const f = sm(1.0, 0.45, camD) * (m === "swim" ? 1 : 0); camF = f; eye.copy(_a).addScaledVector(F, -camD); if (m === "helm") eye.y += up; const e = me.eye || p; eye.lerp(_b.copy(e).addScaledVector(F, 0.02), f);
    const bed = m === "dock" || m === "hop" ? -99 : DW.bedY(eye.x, eye.z) + 0.25; if (eye.y < bed) eye.y = bed; if (m !== "swim" && m !== "roll") { const top = DW.surfY(eye.x, eye.z) + 0.35; if (eye.y < top) eye.y = top; } else if (m === "swim") { const top = DW.surfY(eye.x, eye.z), q = eye.y - top; if (Math.abs(q) < 0.16) eye.y = top + (me.afloat ? 0.16 : -0.16); }
    // what the head goes through
    me.jolt = Math.max(0, (me.jolt || 0) - dt * 2.6); const j = me.jolt * me.jolt * 0.09, c = me.clock; jig.set(Math.sin(c * 61) * j, Math.sin(c * 73 + 1) * j, Math.sin(c * 67 + 2) * j); eye.add(jig); const drift = me.narc * 0.05 + 0.004; C.position.copy(eye); _c.copy(F); _c.addScaledVector(R, Math.sin(c * 0.43) * drift); _c.y += Math.sin(c * 0.57 + 1) * drift + (br.lung - 0.5) * 0.012 * f; if (me.gauge > 0.02 && m === "swim") { gauge.getWorldQuaternion(_q).invert(); _d.set(0, 1, 0).applyQuaternion(_q); if (_d.x * _d.x + _d.y * _d.y > 0.02) gface.rotation.z += wrap(Math.atan2(-_d.x, _d.y) - gface.rotation.z) * ez(10, dt); _d.copy(me.hand.l); gauge.getWorldPosition(_d); _d.sub(eye).normalize(); _c.lerp(_d, sm(0.2, 0.9, me.gauge) * 0.85); }
    _d.copy(eye).add(_c); C.up.set(0, 1, 0); if (me.vertigo > 0 || me.out) { const r = me.out ? 0.6 * c01(me.outT / 2) : Math.sin(c * 1.9) * 0.55 * c01(me.vertigo / 5); C.up.addScaledVector(R, r); } C.lookAt(_d); const fov = m === "helm" ? 62 : lerp(68, 76, f) - (me.gauge > 0.5 ? 14 : 0) + (me.fast ? 3 : 0); shX += (fov - shX) * ez(5, dt); if (Math.abs(C.fov - shX) > 0.05) { C.fov = shX; C.updateProjectionMatrix(); } C.updateMatrixWorld(true); if (CBZ.player) CBZ.player.pos.copy(p);
    const hide = f > 0.55 || C.position.distanceTo(e) < 0.34; rig.neck.visible = !hide; reg.visible = !hide; hose.mesh.visible = !hide;
  }
  me.camera = camera;

  // ---- one step of all of it --------------------------------------------------------------------------------
  me.clock = 0; let heartT = 0;
  me.step = function (dt, I) {
    if (dt <= 0) return; me.clock += dt; me.t += dt; me.asked = Math.max(0, (me.asked || 0) - dt); if (me.hauled > 0 && me.mode !== "swim") me.hauled = 0;
    const m = me.mode; me.yaw = wrap(me.yaw + I.lx); me.pitch = clamp(me.pitch + I.ly, -1.45, 1.45); if (I.lamp) { me.lamp = !me.lamp; S.click(null, 0.5); } if (I.line && L.on && m === "swim") { me.pulls = (me.pulls || 0) + 1; me.pullT = 0.75; L.tw = 0.7; S.hiss({ bus: "body", dur: 0.08, f0: 700, f1: 300, gain: 0.13 }); } me.gauge += (((I.gauge || me.peek > 0) && m === "swim" && !me.out ? 1 : 0) - me.gauge) * ez(6, dt); me.peek = Math.max(0, (me.peek || 0) - dt); me.unread = me.gauge > 0.7 ? 0 : (me.unread || 0) + dt; tugStep(dt); if (me.follow > 0 && m !== "swim") me.follow = 0;
    let P = 1; if (m === "swim") { P = swim(dt, I); me.down += dt; swimVerbs(P); } else { me.v.set(0, 0, 0); if (m === "deck") { walk(dt, I, deck); deckVerbs(); if (me.pumping > 0) { me.pumping -= dt; const s = Math.sin(me.clock * 7) * 0.12; B.W(1.2, 1.18 + s, 0.95, _a); me.reach("r", _a.x, _a.y, _a.z); B.W(1.28, 1.14 + s, 0.9, _a); me.reach("l", _a.x, _a.y, _a.z); rig.body.rotation.x += 0.3 + s; } } else if (m === "dock") walk(dt, I, DW.dock.ground); else if (m === "hop") hop(dt); else if (m === "gunwale") gunwale(dt, I); else if (m === "roll") roll(dt); else if (m === "ladder") ladder(dt); else if (m === "helm") helm(dt, I); me.effort += (0.1 - me.effort) * ez(0.4, dt); me.co2 = Math.max(0, me.co2 - dt * 0.06); me.bleed = Math.max(0, me.bleed - dt * 3); if (!me.dead) me.health = Math.min(1, me.health + dt * (me.bends > 0.3 ? 0 : 0.006)); }
    const headUp = m !== "swim" || me.head.y > DW.surfY(me.head.x, me.head.z) - 0.02 || me.afloat; if (m !== "out") { breathe(dt, P, headUp); ears(dt, P, me.v.y); blood(dt, P); warmth(dt, me.depth()); }
    me.fear = Math.max(0, me.fear - dt * (me.fear > 0.5 ? 0.05 : 0.025)); if (me.inside && DW.siltAt(me.p.x, me.p.y, me.p.z) > 0.45 && !L.on) me.fear = Math.min(0.8, me.fear + dt * 0.06); const beat = Math.max(me.fear - 0.35, 1 - me.air - 0.2, me.co2 - 0.6, 0); heartT -= dt; if (beat > 0.02 && heartT <= 0) { heartT = lerp(0.95, 0.42, c01(beat * 1.6)); S.heart(c01(beat * 1.4)); }
    if (me.out) { me.outT += dt; if (me.outT > 1.4 && L.on && !B.sunk) { me.hauled = 0.4; } if (me.outT > 5.2) { if (L.on && !B.sunk) me.saved(); else if (!me.dead) { me.dead = true; DW.game.over("drowned"); } } }
    const hz = me.out ? c01(me.outT / 1.6) : Math.max(sm(0.45, 0.0, me.air), me.wake > 0 ? me.wake : 0); me.wake = Math.max(0, (me.wake || 0) - dt * 0.35); if (CBZ.eyes && CBZ.eyes.hurt) CBZ.eyes.hurt(hz, "air");
    arms(dt); worn(dt); lineStep(dt); camera(dt); light(dt); dial(dt);
  };
  // hauled up without you: you come to on the boards, coughing, with the time gone
  me.saved = function () {
    me.out = false; me.dead = false; me.air = 1; me.gas = me.kit.cap; me.health = Math.max(0.3, Math.min(me.health, 0.42)); me.wake = 1; me.bubble = Math.max(me.bubble || 0, me.owed > 0 ? 0.55 : 0); me.n2[0] = me.n2[1] = Math.min(1.5, me.n2[1]); me.cold = 0.7; me.fear = 0.2; br.ph = "in"; br.t = 0; br.take = 0; me.stretch = 0; L.off(); finOn = 0; me.b.x = -0.3; me.b.y = 0.585; me.b.z = -3.2; me.byaw = 2.6; me.mode = "deck"; me.t = 0; me.ready = false; me.lad = null; S.gasp(); if (DW.onSaved) DW.onSaved();
  };
  me.sitAt = function () { me.mode = "gunwale"; me.t = 3; me.ready = true; me.b.x = SEAT.x; me.b.y = SEAT.y; me.b.z = SEAT.z; from.x = SEAT.x; from.y = SEAT.y - 0.5; from.z = SEAT.z; from.yaw = SEAT.yaw; me.byaw = SEAT.yaw; finOn = 1; regIn = maskOn = 1; L.clip(); last.set(0, 0, 0); };
  // she is solid to a swimmer, and so is her screw
  B.keel = function (p, v) { const top = DW.surfY(p.x, p.z); if (p.y < top - 1.6) return; B.L(p, _f); const w = 2.05, z0 = -6.6, z1 = 6.2, nose = _f.z > 1 ? w * (1 - ((_f.z - 1) / 5.4) ** 2) : w; if (_f.z > z0 && _f.z < z1 && Math.abs(_f.x) < nose + 0.3 && _f.y > -1.15 && _f.y < 1.2) { const ex = nose + 0.3 - Math.abs(_f.x), ey = _f.y + 1.15; if (ey < ex && ey < 0.6) _f.y = -1.15; else if (_f.z < z0 + 0.6) _f.z = z0; else _f.x = Math.sign(_f.x || 1) * (nose + 0.3); B.W(_f.x, _f.y, _f.z, _f); v.addScaledVector(_c.copy(_f).sub(p), 1); p.copy(_f); } };
  B.finRack = DW.toy((m) => { for (const e of [0, 1]) { m.box(0.115, 0.17, 0.08, e * 0.14, 0.09, 0, 0x1e2326); m.quad([e * 0.14 - 0.055, 0.17, 0.02], [e * 0.14 + 0.055, 0.17, 0.02], [e * 0.14 + 0.11, 0.62, -0.03], [e * 0.14 - 0.11, 0.62, -0.03], 0x1e2326, 0xc7b23a); } }); B.finRack.position.set(-1.62, 0.6, 1.0); B.finRack.rotation.y = 1.57; B.group.add(B.finRack);

  me.reset = function (kit) {
    me.kit = Object.assign({ minutes: 14, cap: 2280 }, KIT0, kit || {}); me.dress(); Object.assign(me, { health: 1, gas: me.kit.cap, lastOut: 9, overhead: false, deep: 0, answered: false, asked: 0, out: false, dead: false, wet: false, hauled: 0, fear: 0, cold: 0, bends: 0, bubble: 0, narc: 0, narcP: 1, ear: 1, earD: 0, habit: 0, vertigo: 0, deaf: 0, air: 1, co2: 0, effort: 0, bcd: 0, gauge: 0, carry: null, work: null, hang: false, bleed: 0, torn: false, afloat: false, jolt: 0, tug: null, pulls: 0, follow: 0, stretch: 0, shiver: 0, cramp: 0, wake: 0, owed: 0, lad: null, climb: 0.2, bank: 0, push: 0, pinch: 0, popT: 0, lamp: false, down: 0, peek: 0, unread: 0 }); me.n2[0] = me.n2[1] = 0.79; br.ph = "in"; br.t = br.take = 0; me.wasP = null; HK.l = HK.r = 0; L.off(); me.sitAt(); me.v.set(0, 0, 0); me.ground = deck;
  };
});
