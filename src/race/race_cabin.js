/* ============================================================
   race/race_cabin.js — THE MAN IN THE SEAT. One skinned mesh a car:
   legs, body in its belts, helmet and HANS, both arms, gloves, the
   wheel he is holding and the window net. The race page only
   (race_car.build {real:true}); Gang City's cars keep the still figure
   that is part of race_car.js's lite interior.

   He is driven by the car, not by clips:
     hands     follow the rim (two-bone arms), the right one goes to the
               shifter when the box changes gear, both come off the wheel
               and into his chest when the car is about to hit hard
     wheel     where the front wheels are asked to be, with the shake of
               whatever is wrong down there in it: a rubbing fender, a
               flat, a tyre worn to the cords
     head      a weight on a spring: thrown right in the turns, forward
               on the brakes, knocked about by a hit; it looks where the
               driver looks (race_men.js car.eyes), mirror included
     gestures  car.hand {kind:"fist"|"wave"|"net"}: the fist at the
               window, the hand up for thanks, the net dropped to say he
               is all right in a car that is finished

   rig(THREE, {suit, helm, trim, fp}) → { group, sway, update(car, dt), net(k), reset(), dispose() }
     fp: his own body as he sees it from inside: no helmet, no wheel or net
         (the cockpit has those), finer hands.
     sway {x,y,z,pitch,yaw,roll}: how far his head is from where it sits:
         race_car.js puts the eye there.
   Coordinates are the car's: +x his LEFT, +y up, +z forward.
============================================================ */
(function (root) {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SX = 0.25;                                              // the seat's centreline
  const WHEEL = { x: SX, y: 0.79, z: 0.12, r: 0.165, tilt: 0.22 };        // tilt: the column runs forward and down, so the top of the rim is the far side
  const NECK = [SX, 0.845, -0.465], HELM = [SX, 0.965, -0.405];
  const SH = [[SX + 0.185, 0.745, -0.485], [SX - 0.185, 0.745, -0.485]];   // 0 left, 1 right
  const L1 = 0.295, L2 = 0.265;
  const KNOB = [0.02, 0.625, -0.02];
  const NET = { x: 0.8476, y: 0.90, z: -0.36 };
  const B = { body: 0, chest: 1, head: 2, wheel: 3, net: 4, arm: 5 };       // then 5 a side: upper, fore, hand, knuckle, finger
  const NB = 15;
  const DYE = { none: 0, suit: 1, helm: 2, trim: 3 };

  // ---- a mesh with bones, by hand --------------------------------------------------
  function Skin(T) {
    this.T = T; this.p = []; this.n = []; this.c = []; this.d = []; this.si = []; this.sw = []; this.i = [];
    this.v = new T.Vector3(); this.nm = new T.Matrix3(); this.m = new T.Matrix4(); this.q = new T.Quaternion(); this.e = new T.Euler(); this.k = new T.Color();
  }
  Skin.prototype.put = function (x, y, z, nx, ny, nz, dye, b0, b1, w) {
    const k = this.k; this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(k.r, k.g, k.b); this.d.push(dye);
    this.si.push(b0, b1 == null ? 0 : b1, 0, 0); this.sw.push(b1 == null ? 1 : w, b1 == null ? 0 : 1 - w, 0, 0);
    return this.p.length / 3 - 1;
  };
  Skin.prototype.hue = function (hex) { this.k.setHex(hex).convertSRGBToLinear(); };
  // a stock shape, rigid on one bone
  Skin.prototype.prim = function (geo, at, rot, size, hex, dye, bone, keep) {
    const T = this.T, v = this.v; this.hue(hex);
    this.e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, "YXZ"); this.q.setFromEuler(this.e);
    this.m.compose(v.set(at[0], at[1], at[2]), this.q, new T.Vector3(size[0], size[1], size[2])); this.nm.getNormalMatrix(this.m);
    const P = geo.attributes.position, N = geo.attributes.normal, base = this.p.length / 3;
    for (let k = 0; k < P.count; k++) {
      v.fromBufferAttribute(P, k).applyMatrix4(this.m); const x = v.x, y = v.y, z = v.z;
      v.fromBufferAttribute(N, k).applyMatrix3(this.nm).normalize(); this.put(x, y, z, v.x, v.y, v.z, dye, bone);
    }
    const I = geo.index ? geo.index.array : null, n = I ? I.length : P.count;
    for (let k = 0; k < n; k++) this.i.push(base + (I ? I[k] : k));
    if (!keep) geo.dispose();
  };
  Skin.prototype.box = function (at, size, hex, dye, bone, rot) { this.prim(this._b || (this._b = new this.T.BoxGeometry(1, 1, 1)), at, rot, size, hex, dye, bone, true); };
  /* a tube through rings [{p, rx, rz, b0, b1, w}], round X, along the path */
  Skin.prototype.loft = function (rings, seg, hex, dye, X, capA, capB) {
    this.hue(hex);
    const T = this.T, D = new T.Vector3(), x = new T.Vector3(), z = new T.Vector3(), n = rings.length, base = this.p.length / 3;
    for (let r = 0; r < n; r++) {
      const q = rings[r], a = rings[Math.max(0, r - 1)].p, b = rings[Math.min(n - 1, r + 1)].p;
      D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      x.set(X[0], X[1], X[2]); x.addScaledVector(D, -x.dot(D)).normalize(); z.crossVectors(D, x);
      for (let j = 0; j <= seg; j++) {
        const t = j / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), rz = q.rz == null ? q.rx : q.rz;
        const nl = 1 / Math.hypot(c / q.rx, s / rz), nc = c / q.rx * nl, ns = s / rz * nl;
        this.put(q.p[0] + x.x * c * q.rx + z.x * s * rz, q.p[1] + x.y * c * q.rx + z.y * s * rz, q.p[2] + x.z * c * q.rx + z.z * s * rz,
          x.x * nc + z.x * ns, x.y * nc + z.y * ns, x.z * nc + z.z * ns, dye, q.b0, q.b1, q.w);
      }
    }
    const W = seg + 1;
    for (let r = 0; r + 1 < n; r++) for (let j = 0; j < seg; j++) { const a = base + r * W + j, d = a + W; this.i.push(a, a + 1, d + 1, a, d + 1, d); }
    for (const [on, r, s] of [[capA, 0, -1], [capB, n - 1, 1]]) if (on) {
      const q = rings[r], o = rings[r + (s > 0 ? -1 : 1)].p; D.set(q.p[0] - o[0], q.p[1] - o[1], q.p[2] - o[2]).normalize();
      const c = this.put(q.p[0] + D.x * q.rx * 0.35, q.p[1] + D.y * q.rx * 0.35, q.p[2] + D.z * q.rx * 0.35, D.x, D.y, D.z, dye, q.b0, q.b1, q.w);
      for (let j = 0; j < seg; j++) { const a = base + r * W + j; if (s > 0) this.i.push(a, a + 1, c); else this.i.push(a + 1, a, c); }
    }
  };
  Skin.prototype.build = function () {
    const T = this.T, g = new T.BufferGeometry(), F = T.Float32BufferAttribute;
    g.setAttribute("position", new F(this.p, 3)); g.setAttribute("normal", new F(this.n, 3)); g.setAttribute("color", new F(this.c, 3)); g.setAttribute("dye", new F(this.d, 1));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(this.si, 4)); g.setAttribute("skinWeight", new F(this.sw, 4));
    g.setIndex(this.i); g.computeBoundingSphere(); if (this._b) this._b.dispose();
    return g;
  };

  function man(T, fp) {
    const K = new Skin(T), seg = fp ? 12 : 8;
    // body: hips to collar, the lean of the seat in it
    K.loft([
      { p: [SX, 0.26, -0.40], rx: 0.165, rz: 0.125, b0: B.body }, { p: [SX, 0.42, -0.47], rx: 0.155, rz: 0.112, b0: B.body, b1: B.chest, w: 0.5 },
      { p: [SX, 0.60, -0.50], rx: 0.188, rz: 0.124, b0: B.chest }, { p: [SX, 0.72, -0.50], rx: 0.198, rz: 0.112, b0: B.chest },
      { p: [SX, 0.785, -0.49], rx: 0.135, rz: 0.085, b0: B.chest }, { p: [SX, 0.84, -0.475], rx: 0.062, rz: 0.062, b0: B.chest }],
    fp ? 16 : 10, 0xffffff, DYE.suit, [1, 0, 0], false, true);
    for (const s of [1, -1]) {
      K.loft([{ p: [SX + s * 0.085, 0.29, -0.38], rx: 0.078, b0: B.body }, { p: [SX + s * 0.115, 0.42, -0.10], rx: 0.068, b0: B.body }, { p: [SX + s * 0.13, 0.465, 0.07], rx: 0.058, b0: B.body },
        { p: [SX + s * 0.12, 0.37, 0.28], rx: 0.052, b0: B.body }, { p: [SX + s * 0.11, 0.26, 0.48], rx: 0.040, b0: B.body }], fp ? 10 : 6, 0xffffff, DYE.suit, [1, 0, 0], false, false);
      K.box([SX + s * 0.11, 0.245, 0.55], [0.085, 0.09, 0.2], 0x17181a, 0, B.body, [-0.5, 0, 0]);
      // belts, and the stripe down the leg
      K.box([SX + s * 0.072, 0.63, -0.374], [0.046, 0.32, 0.012], 0xc21f1f, 0, B.chest, [0.03, 0, s * 0.05]);
      K.box([SX + s * 0.066, 0.795, -0.44], [0.046, 0.03, 0.13], 0xc21f1f, 0, B.chest, [-0.35, 0, 0]);
      K.box([SX + s * 0.12, 0.33, -0.285], [0.10, 0.04, 0.02], 0xc21f1f, 0, B.body, [-0.3, s * 0.3, s * 0.25]);
    }
    K.box([SX, 0.47, -0.352], [0.055, 0.055, 0.02], 0x9a9ea5, 0, B.chest);                         // the buckle
    K.box([SX, 0.665, -0.372], [0.13, 0.05, 0.008], 0xffffff, DYE.trim, B.chest, [0.03, 0, 0]);     // a sponsor's patch across the chest

    if (fp) for (const s of [1, -1]) K.box([SX + s * 0.05, 1.206, 0.012], [0.014, 0.066, 0.012], 0x2a2c30, 0, B.body, [0.1, 0, 0]);          // the mirror's two hangers, off the roof bar
    if (!fp) {
      // HANS yoke and its tethers
      K.box([SX, 0.832, -0.515], [0.22, 0.05, 0.10], 0x141516, 0, B.chest, [-0.2, 0, 0]);
      for (const s of [1, -1]) { K.box([SX + s * 0.085, 0.815, -0.41], [0.045, 0.022, 0.18], 0x141516, 0, B.chest, [0.12, 0, 0]); K.box([SX + s * 0.128, 0.90, -0.47], [0.012, 0.09, 0.02], 0x24262a, 0, B.head, [0.2, 0, 0]); }
      const S = (a, b, c, d) => new T.SphereGeometry(1, 16, 9, a == null ? 0 : a, b == null ? Math.PI * 2 : b, c == null ? 0 : c, d == null ? Math.PI : d);
      const R = [0.128, 0.142, 0.150], grow = (k) => R.map((r) => r * k);
      K.prim(S(0, Math.PI * 2, 0, 2.35), HELM, null, R, 0xffffff, DYE.helm, B.head);
      K.prim(S(Math.PI / 2 - 1.15, 2.3, 1.80, 0.72), [HELM[0], HELM[1] - 0.004, HELM[2] + 0.012], null, grow(1.05), 0xffffff, DYE.helm, B.head);   // chin bar
      K.prim(S(Math.PI / 2 - 1.08, 2.16, 1.18, 0.62), HELM, null, grow(1.022), 0x06080c, 0, B.head);                                               // visor
      K.prim(S(Math.PI / 2 - 1.10, 2.20, 1.10, 0.10), HELM, null, grow(1.032), 0xe8e8e8, 0, B.head);                                               // the tape across the top of it
      const st = new T.SphereGeometry(1, 16, 2, 2.03, 2.3, Math.PI / 2 - 0.16, 0.32);         // over the crown, visor to collar
      K.prim(st, HELM, [0, 0, Math.PI / 2], [R[1] * 1.012, R[0] * 1.012, R[2] * 1.012], 0xffffff, DYE.trim, B.head);
      K.prim(new T.TorusGeometry(0.088, 0.016, 5, 14), [HELM[0], HELM[1] - 0.112, HELM[2] - 0.008], [Math.PI / 2, 0, 0], [1, 1.1, 1], 0x101113, 0, B.head);
      // fresh air into the crown, off the left shoulder
      K.loft([{ p: [SX + 0.07, 1.075, -0.42], rx: 0.016, b0: B.head }, { p: [SX + 0.10, 1.085, -0.50], rx: 0.016, b0: B.head }, { p: [SX + 0.13, 1.03, -0.57], rx: 0.016, b0: B.head, b1: B.body, w: 0.5 }, { p: [SX + 0.16, 0.90, -0.62], rx: 0.016, b0: B.body }], 6, 0x23262b, 0, [1, 0, 0]);
      // the wheel he holds
      const w = [WHEEL.x, WHEEL.y, WHEEL.z], tl = [WHEEL.tilt, 0, 0], ct = Math.cos(WHEEL.tilt), sn = Math.sin(WHEEL.tilt);
      K.prim(new T.TorusGeometry(WHEEL.r, 0.016, 6, 18), w, tl, [1, 1, 1], 0x141414, 0, B.wheel);
      K.box(w, [0.31, 0.038, 0.012], 0x2c2e31, 0, B.wheel, tl);
      K.box([w[0], w[1] - 0.08 * ct, w[2] - 0.08 * sn], [0.036, 0.15, 0.012], 0x2c2e31, 0, B.wheel, tl);
      K.box([w[0], w[1] + WHEEL.r * ct, w[2] + WHEEL.r * sn], [0.014, 0.036, 0.036], 0xe8e8e8, 0, B.wheel, tl);             // the tape at the top
      K.prim(new T.CylinderGeometry(0.034, 0.034, 0.05, 8), [w[0], w[1], w[2] + 0.03], [Math.PI / 2 + WHEEL.tilt, 0, 0], [1, 1, 1], 0x8d9197, 0, B.wheel);
      // the window net, hinged along the sill
      const xAt = (y) => 0.86 - (y - 0.88) * 0.62, bar = (a, b, r, hex) => K.loft([{ p: a, rx: r, b0: B.net }, { p: b, rx: r, b0: B.net }], 4, hex, 0, Math.abs(a[2] - b[2]) > 0.1 ? [1, 0, 0] : [0, 0, 1]);
      for (let k = 0; k <= 6; k++) { const z = -0.72 + k * 0.12; bar([xAt(0.9), 0.9, z], [xAt(1.17), 1.17, z], 0.005, 0x0c0c0c); }
      for (let k = 0; k <= 4; k++) { const y = 0.9 + k * 0.0675; bar([xAt(y), y, -0.72], [xAt(y), y, 0], 0.005, 0x0c0c0c); }
      bar([xAt(1.175), 1.175, -0.72], [xAt(1.175), 1.175, 0], 0.011, 0x2a2c30);
    }

    // arms: modelled hanging straight down from the shoulder
    for (let a = 0; a < 2; a++) {
      const S = SH[a], s = a ? -1 : 1, b = B.arm + a * 5, U = b, F = b + 1, H = b + 2, F1 = b + 3, F2 = b + 4;
      const at = (y) => [S[0], S[1] + y, S[2]];
      K.loft([{ p: at(0.040), rx: 0.034, b0: U }, { p: at(0.012), rx: 0.060, b0: U }, { p: at(-0.10), rx: 0.058, b0: U }, { p: at(-0.22), rx: 0.050, b0: U },
        { p: at(-0.27), rx: 0.048, b0: U, b1: F, w: 0.78 }, { p: at(-0.295), rx: 0.049, b0: U, b1: F, w: 0.5 }, { p: at(-0.32), rx: 0.047, b0: U, b1: F, w: 0.22 },
        { p: at(-0.38), rx: 0.046, b0: F }, { p: at(-0.47), rx: 0.038, b0: F }, { p: at(-0.53), rx: 0.034, b0: F }], seg, 0xffffff, DYE.suit, [1, 0, 0], true, false);
      K.loft([{ p: at(-0.13), rx: 0.0595, b0: U }, { p: at(-0.18), rx: 0.0555, b0: U }], seg, 0xffffff, DYE.trim, [1, 0, 0]);           // the band round the sleeve
      const G = 0x1b1c1f, y0 = -(L1 + L2);
      K.loft([{ p: at(-0.515), rx: 0.042, b0: F }, { p: at(y0 + 0.005), rx: 0.036, b0: F, b1: H, w: 0.5 }, { p: at(y0 - 0.02), rx: 0.036, rz: 0.024, b0: H },
        { p: at(y0 - 0.055), rx: 0.044, rz: 0.021, b0: H }, { p: at(y0 - 0.088), rx: 0.043, rz: 0.017, b0: H }], seg, G, 0, [1, 0, 0], false, true);
      K.box([S[0], S[1] + y0 - 0.048, S[2] - 0.021], [0.055, 0.05, 0.006], 0xffffff, DYE.trim, H);                                        // the patch on the back of the glove
      const n = fp ? 4 : 1;
      for (let k = 0; k < n; k++) {
        const x = S[0] + (k - (n - 1) / 2) * 0.0212, len = fp ? 1 - 0.10 * Math.abs(k - (a ? 2 : 1)) : 1, r = fp ? 0.0105 : 0.040;
        const fr = (y, b0, b1, wt, q) => ({ p: [x, S[1] + y0 + y, S[2]], rx: r * q, rz: 0.0105 * q, b0, b1, w: wt });
        K.loft([fr(-0.078, H, F1, 0.5, 1), fr(-0.104, F1, null, 1, 1), fr(-0.125, F1, F2, 0.5, 1), fr(-0.125 - 0.026 * len, F2, null, 1, 0.98), fr(-0.125 - 0.052 * len, F2, null, 1, 0.82)], fp ? 7 : 6, G, 0, [1, 0, 0], false, true);
        if (fp) K.box([x, S[1] + y0 - 0.100, S[2] - 0.0115], [0.013, 0.026, 0.004], 0x3a3d42, 0, F1);                                // padding over the knuckles
      }
      K.loft([{ p: [S[0] + s * 0.026, S[1] + y0 - 0.022, S[2] + 0.002], rx: 0.017, b0: H }, { p: [S[0] + s * 0.046, S[1] + y0 - 0.052, S[2] + 0.012], rx: 0.0145, b0: H }, { p: [S[0] + s * 0.064, S[1] + y0 - 0.068, S[2] + 0.024], rx: 0.0125, b0: H }, { p: [S[0] + s * 0.084, S[1] + y0 - 0.073, S[2] + 0.034], rx: 0.0105, b0: H }], fp ? 9 : 6, G, 0, [0, 0, 1], false, true);       // the thumb lies up the near side of the rim
    }
    return K.build();
  }

  // ---- the colours he wears: one program, a material a car ------------------------------
  function cloth(T, o) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.08, side: T.DoubleSide });
    const lin = (h) => ({ value: new T.Color(h == null ? 0xffffff : h).convertSRGBToLinear() });
    const U = { uSuit: lin(o.suit), uHelm: lin(o.helm), uTrim: lin(o.trim) };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = "attribute float dye;\nvarying float vDye;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvDye = dye;");
      sh.fragmentShader = "uniform vec3 uSuit, uHelm, uTrim;\nvarying float vDye;\n" + sh.fragmentShader.replace("#include <color_fragment>",
        "#include <color_fragment>\n diffuseColor.rgb *= vDye < 0.5 ? vec3(1.0) : vDye < 1.5 ? uSuit : vDye < 2.5 ? uHelm : uTrim;")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n if (vDye > 1.5 && vDye < 2.5) roughnessFactor = 0.22;");
    };
    m.customProgramCacheKey = () => "raceMan";
    return m;
  }

  /* THE MIRROR is race_car.js's (it draws what is behind into it); where it
     hangs is the driver's business: a wide one, level, straight ahead of him at
     the top of the windscreen, slim enough to see under. The picture is cropped
     to the shape, never squeezed: the strip with the road and the cars in it. */
  const PANE = { w: 0.240, h: 0.030, y: 1.160, z: 0.0, low: 0.17, high: 0.17 + 0.030 / 0.240 * 0.325 / 0.061 };
  function hang(cockpit) {
    const g = cockpit && cockpit.children.find((q) => q.children.length > 1 && q.children[0].material && q.children[0].material.map && q.children[0].material.map.isRenderTargetTexture);
    if (!g || g.userData.hung) return; g.userData.hung = true;
    const face = g.children[0].geometry, back = g.children[1].geometry, uv = face.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, PANE.low + (PANE.high - PANE.low) * uv.getY(k)); uv.needsUpdate = true;
    face.computeBoundingBox(); back.computeBoundingBox(); const f = face.boundingBox, b = back.boundingBox;
    face.scale(PANE.w / (f.max.x - f.min.x), PANE.h / (f.max.y - f.min.y), 1); back.scale((PANE.w + 0.012) / (b.max.x - b.min.x), (PANE.h + 0.010) / (b.max.y - b.min.y), 1);
    g.position.set(SX, PANE.y, PANE.z); g.rotation.set(0.1, Math.PI, 0, "YXZ");
  }

  // ---- the rig ------------------------------------------------------------------------------
  function rig(T, o) {
    o = o || {};
    const fp = !!o.fp, G = (T.__raceMan = T.__raceMan || {}), key = fp ? "fp" : "all";
    const geo = G[key] || (G[key] = man(T, fp));
    const group = new T.Group(), bones = [];
    for (let i = 0; i < NB; i++) bones.push(new T.Bone());
    const rest = [[0, 0, 0], [SX, 0.40, -0.47], NECK, [WHEEL.x, WHEEL.y, WHEEL.z], [NET.x, NET.y, NET.z]];
    for (let i = 0; i < 5; i++) { bones[i].position.set(rest[i][0], rest[i][1], rest[i][2]); group.add(bones[i]); }
    for (let a = 0; a < 2; a++) {
      const b = B.arm + a * 5, S = SH[a];
      bones[b].position.set(S[0], S[1], S[2]); bones[b + 1].position.set(S[0], S[1] - L1, S[2]); bones[b + 2].position.set(S[0], S[1] - L1 - L2, S[2]);
      group.add(bones[b], bones[b + 1], bones[b + 2]);
      bones[b + 3].position.set(0, -0.088, 0); bones[b + 2].add(bones[b + 3]);
      bones[b + 4].position.set(0, -0.037, 0); bones[b + 3].add(bones[b + 4]);
    }
    const qTilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), WHEEL.tilt);
    bones[B.wheel].quaternion.copy(qTilt);
    const mat = cloth(T, o), mesh = new T.SkinnedMesh(geo, mat);
    group.add(mesh); group.updateMatrixWorld(true);
    const skel = new T.Skeleton(bones); mesh.bind(skel, new T.Matrix4());
    mesh.boundingSphere = new T.Sphere(new T.Vector3(SX + 0.1, 0.7, -0.15), 1.0);

    // ---- what moves
    const sway = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
    const h = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
    let t = 0, steer = 0, gear = 1, shift = 0, brace = 0, seen = -1, net = 0, gest = 0, curlL = 1, curlR = 1, look = 0;
    const ax = new T.Vector3(1, 0, 0), az = new T.Vector3(0, 0, 1), V = () => new T.Vector3(), Q = () => new T.Quaternion();
    const _s = V(), _w = V(), _e = V(), _d = V(), _x = V(), _y = V(), _z = V(), _p = V(), _n = V(), _r = V(), _q = Q(), _q2 = Q(), _m = new T.Matrix4(), _eu = new T.Euler(0, 0, 0, "YXZ"), chest0 = V().set(SX, 0.40, -0.47);
    const pole = [V().set(0.62, -0.75, -0.12).normalize(), V().set(-0.62, -0.75, -0.12).normalize()];
    const to = [{ p: V(), q: Q() }, { p: V(), q: Q() }], alt = { p: V(), q: Q() };

    // the hand on the rim at angle th: where the wrist is and how the hand is turned
    function onRim(th, out) {
      const c = Math.cos(th), s = Math.sin(th);
      _r.set(c, s, 0).applyQuaternion(qTilt); _n.set(0, 0, -1).applyQuaternion(qTilt);
      _p.copy(_r).multiplyScalar(WHEEL.r); _p.x += WHEEL.x; _p.y += WHEEL.y; _p.z += WHEEL.z;
      _y.copy(_n).multiplyScalar(0.90).addScaledVector(_r, 0.42).normalize();                       // hand's +Y runs back up the arm
      _z.copy(_r).negate(); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z);
      out.q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
      out.p.copy(_p).addScaledVector(_y, 0.098).addScaledVector(_z, -0.027);
    }
    // the hand somewhere else: wrist there, fingers pointing along f, palm toward k
    function hand(out, x, y, z, fx, fy, fz, kx, ky, kz) {
      _y.set(-fx, -fy, -fz).normalize(); _z.set(kx, ky, kz); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z);
      out.q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); out.p.set(x, y, z);
    }
    function aim(bone, from, dir, bx) {                                                              // bone's -Y along dir, its X the elbow's hinge
      _y.copy(dir).negate(); _x.copy(bx).addScaledVector(_y, -bx.dot(_y)).normalize(); _z.crossVectors(_x, _y);
      bone.position.copy(from); bone.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    }
    const _hinge = V(), _d1 = V(), _d2 = V();
    function arm(a, T_) {
      const b = B.arm + a * 5;
      _s.set(SH[a][0], SH[a][1], SH[a][2]).sub(chest0).applyQuaternion(bones[B.chest].quaternion).add(bones[B.chest].position);
      _d.copy(T_.p).sub(_s); let D = _d.length(); const top = L1 + L2 - 0.004;
      if (D > top) { _s.addScaledVector(_d, (D - top) / D * 0.6); _d.copy(T_.p).sub(_s); D = _d.length(); }              // he reaches with the shoulder
      const r = Math.min(D, top); _d.multiplyScalar(1 / D);
      const ca = clamp((L1 * L1 + r * r - L2 * L2) / (2 * L1 * r), -1, 1), sa = Math.sqrt(1 - ca * ca);
      _p.copy(pole[a]).addScaledVector(_d, -pole[a].dot(_d)).normalize();
      _e.copy(_s).addScaledVector(_d, L1 * ca).addScaledVector(_p, L1 * sa);
      _w.copy(_s).addScaledVector(_d, r);
      _d1.copy(_e).sub(_s).normalize(); _d2.copy(_w).sub(_e).normalize();
      _hinge.crossVectors(_d, _p).normalize();
      aim(bones[b], _s, _d1, _hinge); aim(bones[b + 1], _e, _d2, _hinge);
      bones[b + 2].position.copy(_w); bones[b + 2].quaternion.copy(T_.q);
    }
    // 0 open, 1 round the rim, 2 a fist
    function curl(a, k) { const b = B.arm + a * 5, c = Math.max(0, k - 1), o1 = Math.min(1, k); bones[b + 3].quaternion.setFromAxisAngle(ax, -0.15 * o1 - 1.2 * c); bones[b + 4].quaternion.setFromAxisAngle(ax, -1.55 * o1 - 0.25 * c); }
    function blend(T_, k) { T_.p.lerp(alt.p, k); T_.q.slerp(alt.q, k); }

    function update(car, dt) {
      if (fp && !hung) { hung = true; hang(group.parent); }
      dt = Math.min(dt || 0, 0.05); t += dt;
      const g = car.g || { lat: 0, long: 0 }, v = Math.abs(car.speed || 0), W = car.wheels;
      // ---- what comes up the column
      let bad = 0; if (W) for (let i = 0; i < 4; i++) { const w = W[i]; bad += (w.flat ? 0.6 : 0) + (w.rub || 0) * 0.5 + (w.broke ? 0.5 : 0) + Math.max(0, (w.wear || 0) - 0.82) * 1.6 + (i < 2 && w.slip > 0.35 ? (w.slip - 0.35) * 0.5 : 0); }
      bad = Math.min(1, bad) * clamp(v / 18, 0, 1);
      const want = car.steer || 0; steer += (want - steer) * Math.min(1, dt * 16);
      const wa = wheelA = -(steer * 1.6) + bad * 0.045 * Math.sin(t * 71) + bad * 0.02 * Math.sin(t * 113);
      bones[B.wheel].quaternion.copy(qTilt).multiply(_q.setFromAxisAngle(az, wa));

      // ---- the weight of his head
      const hq = car.hitSeq || 0;
      if (hq !== seen) {
        if (seen >= 0 && car.hits) for (let i = Math.max(seen, hq - 4); i < hq; i++) {
          const q = car.hits[i % car.hits.length]; if (!q || q.scrape) continue;
          const k = clamp(q.mag, 0, 26); h.vx -= q.nx * k * 0.075; h.vz -= q.nz * k * 0.075; h.vy += k * 0.02;       // the car goes with the hit, he goes on
          if (k > 9) brace = 1.3;
        }
        seen = hq;
      }
      const road = v * 0.011 * (Math.sin((car.lapS || 0) * 2.1) * 0.5 + Math.sin((car.lapS || 0) * 5.3 + 1) * 0.5) + bad * 0.9 * Math.sin(t * 64) + (W ? Math.max(W[2].slip, W[3].slip) * 0.7 * Math.sin(t * 52) : 0);
      const K = 330, C = 19;
      h.vx += dt * (-K * h.x - C * h.vx - g.lat * 9.81 * 0.95);
      h.vz += dt * (-K * h.z - C * h.vz - g.long * 9.81 * 0.95);
      h.vy += dt * (-K * 1.6 * h.y - C * h.vy + road * 26);
      h.x = clamp(h.x + h.vx * dt, -0.075, 0.075); h.y = clamp(h.y + h.vy * dt, -0.04, 0.04); h.z = clamp(h.z + h.vz * dt, -0.07, 0.11);
      const eyes = car.eyes ? car.eyes.yaw : clamp(steer * 0.35, -0.15, 0.4); look += (eyes - look) * Math.min(1, dt * 10);
      sway.x = h.x; sway.y = h.y; sway.z = h.z; sway.yaw = look; sway.roll = -h.x * 2.2; sway.pitch = h.z * 2.4 + h.y * 1.2;
      _eu.set(h.z * 0.7, 0, -h.x * 0.8); bones[B.chest].quaternion.setFromEuler(_eu);
      _w.set(NECK[0], NECK[1], NECK[2]).sub(chest0).applyQuaternion(bones[B.chest].quaternion).add(chest0);
      bones[B.head].position.set(_w.x + h.x * 0.55, _w.y + h.y * 0.6, _w.z + h.z * 0.55);
      _eu.set(sway.pitch, look, sway.roll); bones[B.head].quaternion.setFromEuler(_eu);

      // ---- the hands
      onRim(0.14 + wa, to[0]); onRim(Math.PI - 0.14 + wa, to[1]);
      let cL = 1, cR = 1;
      if (car.gear !== gear) { if (car.gear > 0 && gear > 0 && v > 3) shift = 0.44; gear = car.gear; }
      if (shift > 0) {
        shift -= dt; const k = clamp(Math.min((0.44 - shift) / 0.13, shift / 0.15), 0, 1), e = k * k * (3 - 2 * k), pull = shift < 0.27 ? 0.035 : 0;
        hand(alt, KNOB[0] + 0.004, KNOB[1] + 0.045, KNOB[2] - 0.085 - pull, 0.02, -0.12, 1, 0, -1, -0.15); blend(to[1], e); cR = 1 - 0.35 * e;
      }
      const H = car.hand, on = H && H.kind && H.t > 0 && !fp ? 1 : 0; gest += (on - gest) * Math.min(1, dt * 7);
      if (gest > 0.02) {
        const kind = H && H.kind ? H.kind : rigKind; rigKind = kind;
        if (kind === "net") {
          const late = net > 0.6 || H && H.t < 2.6; net = Math.min(1, net + (late ? dt * 1.8 : 0));
          if (!late) hand(alt, 0.60, 1.02, -0.30, 0.8, 0.45, 0, 0, -0.4, 1);                               // up to the latch
          else hand(alt, 0.80, 0.99, -0.16 + 0.07 * Math.sin(t * 6), 0.55, 0.8, 0.1 + 0.25 * Math.sin(t * 6), 0.2, 0, 1);      // and out of the window
          cL = late ? 0.1 : 0.7;
        } else if (kind === "fist") { hand(alt, 0.61, 0.90 + 0.035 * Math.sin(t * 13), -0.13 + 0.05 * Math.sin(t * 13 + 1), 0.25, 1, 0.12, -0.8, 0.1, 0.2); cL = 2; }
        else { hand(alt, 0.60, 0.90, -0.12, 0.25 + 0.22 * Math.sin(t * 8), 1, 0.1, 0.2, 0, 1); cL = 0.06; }
        blend(to[0], gest * gest * (3 - 2 * gest));
      }
      if (brace > 0) {                                                                                          // let go of it: a wheel that comes round breaks wrists
        brace -= dt; const k = clamp(Math.min((1.3 - brace) / 0.10, brace / 0.35), 0, 1);
        hand(alt, SX + 0.10, 0.66, -0.29, -0.55, 0.75, 0.15, 0, -0.2, -1); blend(to[0], k); hand(alt, SX - 0.10, 0.66, -0.29, 0.55, 0.75, 0.15, 0, -0.2, -1); blend(to[1], k); cL = cR = 2;
      }
      curlL += (cL - curlL) * Math.min(1, dt * 12); curlR += (cR - curlR) * Math.min(1, dt * 12); curl(0, curlL); curl(1, curlR);
      arm(0, to[0]); arm(1, to[1]);
      bones[B.net].quaternion.setFromAxisAngle(az, -2.5 * net * net * (3 - 2 * net));
    }
    let rigKind = "", wheelA = 0, hung = false, held = 0;
    // somebody else has hold of the net: k 0 latched, 1 hanging down the door
    function netTo(k) { if (k !== held || k) net = k; held = k; }
    function reset() { h.x = h.y = h.z = h.vx = h.vy = h.vz = 0; steer = 0; gear = 1; shift = brace = net = held = gest = 0; seen = -1; look = 0; }
    return { group, mesh, sway, update, reset, net: netTo, turn: () => wheelA, dispose() { mat.dispose(); skel.dispose(); if (group.parent) group.parent.remove(group); } };
  }

  /* the camera behind the car is on something too: it takes the big hits with it */
  let amp = 0, kc = null, ks = 0, kt = 0;
  function knock(cam, car, dt) {
    if (car !== kc) { kc = car; ks = car.hitSeq || 0; amp = 0; }
    kt += dt; amp *= Math.exp(-dt * 5.5);
    if (car.hits) for (let i = Math.max(ks, car.hitSeq - 4); i < car.hitSeq; i++) { const h = car.hits[i % car.hits.length]; if (h && !h.scrape) amp = Math.min(0.32, amp + h.mag * 0.011); }
    ks = car.hitSeq || 0;
    const W = car.wheels, sl = W ? Math.max(W[2].slip, W[3].slip) : 0, v = Math.abs(car.speed || 0), a = amp + 0.004 * clamp(v / 60, 0, 1) + (sl > 0.5 && v > 8 ? (sl - 0.5) * 0.02 : 0);
    cam.position.x += Math.sin(kt * 61) * a * 0.7; cam.position.y += Math.sin(kt * 53 + 1) * a; cam.position.z += Math.sin(kt * 47 + 2) * a * 0.7;
    cam.rotateZ(Math.sin(kt * 43) * amp * 0.05);
  }

  const api = { rig, knock, WHEEL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const CBZ = root.CBZ = root.CBZ || {}; CBZ.race = CBZ.race || {}; CBZ.race.cabin = api; }
})(typeof window !== "undefined" ? window : null);
