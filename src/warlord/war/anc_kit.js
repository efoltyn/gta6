/* ============================================================
   warlord/war/anc_kit.js : WHAT A MAN CARRIES AND HOW HE HOLDS IT, 218 BC.

   The Mare Nostrum map used to fight its battles with rifles. This file is
   the ancient soldier: the oval body shield and the round one, the bronze
   helmet, the mail shirt, the short sword, the thrusting spear, the
   javelin, the long pike; and every pose he holds them in.

   ONE POSE, TWO USES. The props lead and the hands follow: a pose says
   where the shield and the weapon are, and the arm solver
   (CBZ.charArmTo.plant) puts the fists on their grips. The same functions
   are baked into the instanced crowd (CBZ.crowdGPU.addClip, .gear) for the
   hundreds, and run live on the one full rig that is you.

     K.hang(ch)            hangs the kit on a rig, returns its handles
     K.pose(ch, id, t, H)  that clip at t (0..1), on a live rig
     K.wear({...})         gear code for crowdGPU.layer.add
     K.T[id], K.stride[id] seconds of a clip; metres of one stride cycle
     K.geo(name)           a prop's geometry, for things lying in the field
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.warlord) return;
  const WAR = (CBZ.warlord.war = CBZ.warlord.war || {});
  const K = (WAR.ancKit = {});
  const PI = Math.PI, TAU = PI * 2;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ------------------------------------------------------------ the forge
  // everything is one buffer with its own colours: a mould takes pieces
  function Mould() { this.p = []; this.n = []; this.c = []; }
  const _c = new THREE.Color(), _v = new THREE.Vector3(), _nm = new THREE.Matrix3();
  Mould.prototype.add = function (geo, hex, m, shade) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal;
    if (m) _nm.getNormalMatrix(m);
    _c.setHex(hex);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i); if (m) _v.applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z);
      const s = shade ? shade(_v.x, _v.y, _v.z) : 1; this.c.push(_c.r * s, _c.g * s, _c.b * s);
      _v.fromBufferAttribute(N, i); if (m) _v.applyMatrix3(_nm).normalize(); this.n.push(_v.x, _v.y, _v.z);
    }
    return this;
  };
  Mould.prototype.done = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g._shared = true;
    return g;
  };
  const at = (x, y, z, rx, ry, rz) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)).setPosition(x || 0, y || 0, z || 0);
  const cyl = (r0, r1, h, n, open) => new THREE.CylinderGeometry(r0, r1, h, n || 6, 1, !!open);
  const WOOD = 0x7a5532, WOOD_D = 0x54371f, IRON = 0x7d8187, BRONZE = 0xb07f38, LEATHER = 0x5a3822, HIDE = 0xd9c9a4;

  /* A SHIELD'S BOARD: a rounded oval, bent about its upright axis (the big
     oval) or dished (the round one). grip = the origin, face to +z, top +y. */
  function board(w, h, pw, bend, dish) {
    const RI = 4, SE = 22, rows = [];
    for (let r = 0; r <= RI; r++) {
      const k = r / RI, row = [];
      for (let s = 0; s < SE; s++) {
        const a = s / SE * TAU, c = Math.cos(a), q = Math.sin(a);
        const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / pw) * w / 2 * k, y = Math.sign(q) * Math.pow(Math.abs(q), 2 / pw) * h / 2 * k;
        row.push([x, y, 0.055 - bend * x * x - dish * k * k]);
      }
      rows.push(row);
    }
    return { rows, RI, SE };
  }
  function boardFace(B, off, flip, k0, k1) {
    const v = [], R = B.rows, tri = (a, b, c) => { const t = flip ? [a, c, b] : [a, b, c]; for (const p of t) v.push(p[0], p[1], p[2] + off); };
    for (let r = Math.round((k0 || 0) * B.RI); r < Math.round((k1 || 1) * B.RI); r++) for (let s = 0; s < B.SE; s++) {
      const n = (s + 1) % B.SE, a = R[r][s], b = R[r][n], c = R[r + 1][s], d = R[r + 1][n];
      if (r > 0) tri(a, d, b); tri(a, c, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }
  function boardRim(B, wd, th) {
    const v = [], R = B.rows[B.RI], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let s = 0; s < B.SE; s++) {
      const n = (s + 1) % B.SE, o = (p, k, z) => [p[0] * k, p[1] * k, p[2] + z], a = R[s], b = R[n], k = 1 + wd;
      quad(o(a, 0.96, th), o(a, k, th * 0.6), o(b, k, th * 0.6), o(b, 0.96, th));
      quad(o(a, k, th * 0.6), o(a, k, -th), o(b, k, -th), o(b, k, th * 0.6));
      quad(o(a, k, -th), o(a, 0.94, -th), o(b, 0.94, -th), o(b, k, -th));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }
  const G = {};
  K.geo = function (name) {
    if (G[name]) return G[name];
    const m = new Mould();
    switch (name) {
      case "ovalFace": { const B = board(0.70, 1.16, 2.5, 0.52, 0); m.add(boardFace(B, 0.006, false), 0xffffff); break; }
      case "oval": {                                   // everything on it that is not paint
        const B = board(0.70, 1.16, 2.5, 0.52, 0);
        m.add(boardFace(B, -0.006, true), WOOD, null, (x, y) => 0.86 + 0.14 * Math.sin(x * 60 + y * 3));
        m.add(boardRim(B, 0.02, 0.012), 0x9a7440);
        const sp = new THREE.CylinderGeometry(0.018, 0.018, 0.92, 5); m.add(sp, WOOD, at(0, 0, 0.066));          // the spine
        m.add(new THREE.SphereGeometry(0.105, 10, 5, 0, TAU, 0, PI / 2), IRON, at(0, 0, 0.055, PI / 2, 0, 0));    // the boss over the fist
        m.add(new THREE.BoxGeometry(0.30, 0.085, 0.01), IRON, at(0, 0, 0.058));
        m.add(new THREE.CylinderGeometry(0.014, 0.014, 0.20, 6), LEATHER, at(0, 0, 0, 0, 0, PI / 2));             // what the hand holds
        // a painted device: two wings off the boss, above and below
        for (const s of [1, -1]) for (const q of [1, -1]) m.add(new THREE.BoxGeometry(0.05, 0.27, 0.006), HIDE, at(0.10 * q, 0.27 * s, 0.056, 0, 0.1 * q, -0.55 * q * s));
        break;
      }
      case "roundFace": { const B = board(0.88, 0.88, 2, 0, 0.09); m.add(boardFace(B, 0.006, false), 0xffffff); break; }
      case "round": {
        const B = board(0.88, 0.88, 2, 0, 0.09);
        m.add(boardFace(B, -0.006, true), WOOD, null, (x, y) => 0.86 + 0.14 * Math.sin(y * 55));
        m.add(boardRim(B, 0.03, 0.014), BRONZE);
        m.add(new THREE.SphereGeometry(0.085, 9, 4, 0, TAU, 0, PI / 2), BRONZE, at(0, 0, 0.05, PI / 2, 0, 0));
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; m.add(new THREE.BoxGeometry(0.035, 0.17, 0.005), HIDE, at(Math.sin(a) * 0.22, Math.cos(a) * 0.22, 0.045, 0, 0, -a)); }       // a star
        m.add(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 6), LEATHER, at(0, 0, 0, 0, 0, PI / 2));
        break;
      }
      case "sword": {                                  // grip at the origin, point to +y
        m.add(new THREE.BoxGeometry(0.052, 0.50, 0.008), 0xb9bec4, at(0, 0.34, 0));
        m.add(new THREE.ConeGeometry(0.037, 0.10, 4), 0xc6cbd0, new THREE.Matrix4().makeScale(1, 1, 0.16).multiply(at(0, 0, 0, 0, PI / 4, 0)).setPosition(0, 0.64, 0));
        m.add(new THREE.BoxGeometry(0.10, 0.03, 0.045), WOOD_D, at(0, 0.075, 0));
        m.add(cyl(0.015, 0.017, 0.12, 6), HIDE, at(0, 0, 0));
        m.add(new THREE.SphereGeometry(0.030, 6, 5), WOOD_D, at(0, -0.075, 0));
        break;
      }
      case "spear": {                                  // 2.4 m, held a little behind the middle
        m.add(cyl(0.013, 0.015, 2.16, 6), WOOD, at(0, 0.16, 0));
        m.add(new THREE.ConeGeometry(0.036, 0.24, 4), IRON, new THREE.Matrix4().makeScale(1, 1, 0.35).setPosition(0, 1.36, 0));
        m.add(new THREE.ConeGeometry(0.018, 0.14, 5), BRONZE, at(0, -0.98, 0, PI, 0, 0));
        break;
      }
      case "javelin": {                                // the pilum: a wooden half and a thin iron half
        m.add(cyl(0.013, 0.014, 1.05, 6), WOOD, at(0, -0.12, 0));
        m.add(cyl(0.022, 0.018, 0.09, 6), WOOD_D, at(0, 0.44, 0));
        m.add(cyl(0.006, 0.008, 0.62, 5), IRON, at(0, 0.78, 0));
        m.add(new THREE.ConeGeometry(0.013, 0.06, 4), 0xb9bec4, at(0, 1.10, 0));
        break;
      }
      case "pike": {                                   // 4.8 m in two hands, the rear hand at the origin
        m.add(cyl(0.013, 0.019, 4.6, 6), WOOD, at(0, 1.40, 0));
        m.add(new THREE.ConeGeometry(0.032, 0.24, 4), IRON, new THREE.Matrix4().makeScale(1, 1, 0.35).setPosition(0, 3.80, 0));
        m.add(cyl(0.024, 0.024, 0.10, 6), BRONZE, at(0, -0.88, 0));
        break;
      }
      case "standard": {                               // planted in the ground at the origin
        m.add(cyl(0.017, 0.020, 2.9, 6), WOOD_D, at(0, 1.45, 0));
        m.add(cyl(0.011, 0.011, 0.62, 5), WOOD_D, at(0, 2.55, 0.02, 0, 0, PI / 2));
        for (let i = 0; i < 3; i++) m.add(cyl(0.09, 0.09, 0.02, 10), BRONZE, at(0, 1.62 - i * 0.24, 0.03, PI / 2, 0, 0));
        m.add(new THREE.SphereGeometry(0.06, 7, 5), BRONZE, at(0, 2.95, 0)); m.add(new THREE.BoxGeometry(0.34, 0.05, 0.03), BRONZE, at(0, 3.03, 0, 0, 0, 0.35)); m.add(new THREE.BoxGeometry(0.34, 0.05, 0.03), BRONZE, at(0, 3.03, 0, 0, 0, -0.35));
        break;
      }
      case "banner": { const g = new THREE.PlaneGeometry(0.56, 0.66, 4, 4), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, 0.03 * Math.sin(P.getX(i) * 13)); m.add(g, 0xffffff, at(0, 2.20, 0.03)); const b = g.clone(); b.scale(1, 1, 1); b.rotateY(PI); m.add(b, 0xe0e0e0, at(0, 2.20, 0.028)); break; }
      case "horn": {                                   // the great curved horn, over the shoulder, mouthpiece at the origin
        const pts = []; for (let i = 0; i <= 14; i++) { const a = -0.4 + i / 14 * 4.4; pts.push(new THREE.Vector3(0, 0.44 - Math.cos(a) * 0.46, 0.06 + Math.sin(a) * 0.46)); }
        const T = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.017, 5); m.add(T, BRONZE);
        const e = pts[14], d = pts[14].clone().sub(pts[13]).normalize(); m.add(cyl(0.085, 0.018, 0.2, 9, true), BRONZE, new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)).setPosition(e.x + d.x * 0.1, e.y + d.y * 0.1, e.z + d.z * 0.1));
        break;
      }
      case "ladder": {                                 // its foot at the origin, up along +y
        for (const q of [-0.24, 0.24]) m.add(cyl(0.030, 0.036, 6.3, 6), WOOD, at(q, 3.15, 0));
        for (let y = 0.30; y < 6.2; y += 0.30) { m.add(cyl(0.019, 0.019, 0.56, 5), WOOD_D, at(0, y, 0, 0, 0, PI / 2)); if (Math.round(y / 0.3) % 5 === 1) for (const q of [-0.24, 0.24]) m.add(cyl(0.045, 0.045, 0.07, 6), HIDE, at(q, y, 0)); }          // lashed where it has to hold
        break;
      }
      case "ram": {                                    // the trunk of a pine, its middle at the origin, the bronze head at +z
        m.add(cyl(0.15, 0.19, 5.0, 9), 0x6d4c30, at(0, 0, -0.15, PI / 2, 0, 0), (x, y, z) => 0.85 + 0.15 * Math.sin(z * 7 + x * 20));
        m.add(cyl(0.20, 0.17, 0.50, 9), BRONZE, at(0, 0, 2.45, PI / 2, 0, 0)); m.add(new THREE.SphereGeometry(0.20, 9, 6), BRONZE, at(0, 0, 2.70));
        for (const q of [-1, 1]) m.add(new THREE.TorusGeometry(0.12, 0.045, 6, 9, 4.4), BRONZE, at(0.17 * q, 0.02, 2.42, 0, PI / 2, 0));          // the horns of it
        for (const z of [1.75, 0.6, -0.55, -1.7]) { m.add(cyl(0.21, 0.21, 0.07, 9), HIDE, at(0, 0, z, PI / 2, 0, 0)); m.add(cyl(0.028, 0.028, 1.02, 6), WOOD_D, at(0, 0.02, z, 0, 0, PI / 2)); }          // a bar through it for two fists
        break;
      }
      case "stone": { m.add(new THREE.DodecahedronGeometry(0.17, 0), 0x9c9484, at(0, 0, 0, 0.4, 0.3, 0.1), (x, y) => 0.86 + y * 0.9); break; }
      case "helmet": {                                 // on a unit head: radius 1 at the brow, crown up. Scaled to the head it goes on
        m.add(new THREE.LatheGeometry([[1.10, -0.30], [1.08, -0.05], [1.02, 0.35], [0.84, 0.72], [0.50, 1.00], [0.16, 1.14], [0.0, 1.18]].map((p) => new THREE.Vector2(p[0], p[1])), 14), BRONZE, null, (x, y) => 0.86 + 0.16 * clamp01(y));
        m.add(new THREE.SphereGeometry(0.15, 6, 5), BRONZE, at(0, 1.24, 0));
        m.add(new THREE.CylinderGeometry(1.16, 1.42, 0.10, 14, 1, true, PI * 0.62, PI * 0.76), BRONZE, at(0, -0.33, 0));      // the guard over his neck
        for (const s of [1, -1]) m.add(new THREE.BoxGeometry(0.05, 0.72, 0.44), BRONZE, at(0.90 * s, -0.60, 0.30, 0.10, -0.28 * s, 0.20 * s));                       // the cheek pieces
        break;
      }
      case "plume": { m.add(new THREE.ConeGeometry(0.30, 1.5, 6), 0x3a2a20, at(0, 1.75, -0.35, -0.55, 0, 0)); break; }
      case "crest": {                                  // from ear to ear, a captain's
        for (let i = 0; i < 11; i++) { const a = (i / 10 - 0.5) * 2.5; m.add(new THREE.BoxGeometry(0.30, 0.70, 0.22), i % 2 ? 0xc2332a : 0xa82820, at(Math.sin(a) * 1.42, 0.12 + Math.cos(a) * 1.42, 0, 0, 0, -a)); }
        break;
      }
    }
    return (G[name] = m.done());
  };

  // ------------------------------------------------------------ on the rig
  // crowdGPU gear classes: 113 + i is bit 16 + i of the gear code; 1..5 its old ones
  const CLS = { helmet: 1, crest: 2, cloak: 4, plume: 5, oval: 113, round: 114, mail: 115, sword: 116, spear: 117, javelin: 118, pike: 119, dress: 120 };
  const S_SHIRT = 1, S_FIXED = 6, S_GEAR = 8;
  let matV = null, matP = null;
  const mats = () => { if (!matV) { matV = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }); matP = new THREE.MeshLambertMaterial({ color: 0x9a2a20, side: THREE.DoubleSide }); matV._shared = matP._shared = true; if (CBZ.lookMat) { CBZ.lookMat(matV); CBZ.lookMat(matP); } } };
  K.vmat = () => { mats(); return matV; };
  const _bx = new THREE.Box3(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
  // paint: colours for a live rig ({shield, tunic}); a baked one takes them from the instance
  K.hang = function (ch, paint) {
    if (ch._anc) return ch._anc;
    mats();
    const H = (ch._anc = { parts: {}, rh: new THREE.Group(), lh: new THREE.Group() });
    H.rh.name = "anc-right"; H.lh.name = "anc-left"; ch.group.add(H.rh, H.lh);
    const own = paint ? { shield: new THREE.MeshLambertMaterial({ color: paint.shield, side: THREE.DoubleSide }), tunic: new THREE.MeshLambertMaterial({ color: paint.tunic, side: THREE.DoubleSide }) } : null; if (own && CBZ.lookMat) { CBZ.lookMat(own.shield); CBZ.lookMat(own.tunic); }          // the one colour curve every body in the game goes through
    const put = function (cls, geo, parent, slot) {
      const m = new THREE.Mesh(geo, slot === S_FIXED ? matV : own ? (slot === S_SHIRT ? own.tunic : own.shield) : matP);
      m.name = "anc-" + cls; m.userData.cgGear = CLS[cls]; m.userData.cgSlot = slot; m.castShadow = !!paint;
      parent.add(m); (H.parts[cls] || (H.parts[cls] = [])).push(m); return m;
    };
    put("oval", K.geo("ovalFace"), H.lh, S_GEAR); put("oval", K.geo("oval"), H.lh, S_FIXED);
    put("round", K.geo("roundFace"), H.lh, S_GEAR); put("round", K.geo("round"), H.lh, S_FIXED);
    for (const w of ["sword", "spear", "javelin", "pike"]) put(w, K.geo(w), H.rh, S_FIXED);
    // the head as it is, hair and all: the helmet is made to it
    const reg = CBZ.human && CBZ.human.regions ? CBZ.human.regions(ch) : {};
    ch.group.updateMatrixWorld(true);
    const head = (reg.head || [])[0], hair = reg.hair || [];
    if (head) {
      const seat = head.parent; _m1.copy(seat.matrixWorld).invert(); _bx.makeEmpty();
      const far = new THREE.Box3(); far.makeEmpty();
      for (const h of [head].concat(hair)) { if (!h.geometry || !h.visible) continue; h.geometry.computeBoundingBox(); far.copy(h.geometry.boundingBox).applyMatrix4(_m2.multiplyMatrices(_m1, h.matrixWorld)); if (h === head || far.max.y < _bx.max.y + 0.2) _bx.union(far); }
      const hb = head.geometry.boundingBox.clone().applyMatrix4(_m2.multiplyMatrices(_m1, head.matrixWorld));
      const rx = (hb.max.x - hb.min.x) / 2 * 1.02, rz = (hb.max.z - hb.min.z) / 2 * 1.02, top = Math.max(hb.max.y, Math.min(_bx.max.y, hb.max.y + 0.04)), H0 = hb.max.y - hb.min.y;
      const wear = function (cls, geo) { const m = put(cls, geo, seat, S_FIXED); m.scale.set(rx * 1.13, H0 * 0.42, rz * 1.05); m.position.set((hb.max.x + hb.min.x) / 2, top - H0 * 0.42 * 1.06, (hb.max.z + hb.min.z) / 2 - rz * 0.03); };
      wear("helmet", K.geo("helmet")); wear("plume", K.geo("plume")); wear("crest", K.geo("crest"));
      H.hair = hair.slice();
      if (!paint) for (const h of hair) { h.userData.cgGear = 3; }           // (hair is not pressed through bronze)
    }
    // the mail: the chest he has, a finger proud of it, iron
    for (const t of (reg.torso || []).concat(reg.waist || [])) {
      if (!t.geometry || !t.geometry.attributes.normal || t.geometry.attributes.position.count < 24) continue;
      const g = t.geometry.index ? t.geometry.toNonIndexed() : t.geometry.clone(), P = g.attributes.position, N = g.attributes.normal, col = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) {
        P.setXYZ(i, P.getX(i) + N.getX(i) * 0.024, P.getY(i) + N.getY(i) * 0.012, P.getZ(i) + N.getZ(i) * 0.024);
        const k = 0.34 + 0.09 * Math.sin(P.getY(i) * 90) + 0.05 * Math.sin(P.getX(i) * 70); col[i * 3] = k; col[i * 3 + 1] = k * 1.02; col[i * 3 + 2] = k * 1.05;
      }
      const out = new THREE.BufferGeometry(); out.setAttribute("position", P); out.setAttribute("normal", N); out.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const m = put("mail", out, t.parent, S_FIXED); m.position.copy(t.position); m.quaternion.copy(t.quaternion); m.scale.copy(t.scale);
    }
    // the skirt of his tunic and the belt over it, off the hips
    const pel = (reg.pelvis || [])[0];
    if (pel) {
      const seat = pel.parent; pel.geometry.computeBoundingBox();
      const b = pel.geometry.boundingBox.clone().applyMatrix4(_m2.multiplyMatrices(_m1.copy(seat.matrixWorld).invert(), pel.matrixWorld));
      const rx = (b.max.x - b.min.x) / 2, rz = (b.max.z - b.min.z) / 2, cx = (b.max.x + b.min.x) / 2, cz = (b.max.z + b.min.z) / 2, L = 0.60;
      const sk = new THREE.CylinderGeometry(1, 1, 1, 18, 3, true), P = sk.attributes.position;
      for (let i = 0; i < P.count; i++) { const v = 0.5 - P.getY(i), a = Math.atan2(P.getX(i), P.getZ(i)), f = 1 + 0.05 * Math.sin(a * 9) * v; P.setXYZ(i, Math.sin(a) * (rx * 1.06 + 0.05 * v) * f, b.max.y - v * L, Math.cos(a) * (rz * 1.10 + 0.11 * v) * f); }
      sk.computeVertexNormals();
      const s = put("dress", sk, seat, S_SHIRT); s.position.set(cx, 0, cz);
      const be = new Mould().add(new THREE.CylinderGeometry(1, 1, 0.07, 18, 1, true).scale(rx * 1.11, 1, rz * 1.15), LEATHER).add(new THREE.BoxGeometry(0.09, 0.09, 0.02), BRONZE, at(0, 0, rz * 1.16)).done();
      const q = put("dress", be, seat, S_FIXED); q.position.set(cx, b.max.y - 0.05, cz);
    }
    // a captain's cloak, off the shoulders down his back
    if (ch.parts && ch.parts.la && ch.body) {
      const sh = ch.parts.la.position, w = Math.abs(sh.x) * 0.98, g = new THREE.PlaneGeometry(1, 1, 8, 6), P = g.attributes.position;
      for (let i = 0; i < P.count; i++) { const u = P.getX(i) * 2, v = 0.5 - P.getY(i); P.setXYZ(i, u * w * (1 + 0.22 * v), sh.y + 0.13 - v * 1.32, -0.21 - 0.21 * v - 0.05 * (1 - u * u) + 0.035 * Math.sin(u * 7.5) * v); }
      g.computeVertexNormals(); put("cloak", g, ch.body, S_GEAR);
    }
    return H;
  };
  // what is shown on a live rig
  K.show = function (ch, w) {
    const H = ch._anc; if (!H) return;
    for (const c in H.parts) for (const m of H.parts[c]) m.visible = !!w[c];
    if (H.hair) for (const h of H.hair) h.visible = !w.helmet;
  };
  const BIT = {}; for (const c in CLS) if (CLS[c] > 100) BIT[c] = Math.pow(2, CLS[c] - 97);
  // the code of what an instance wears; `paint` the shield's (and cloak's) colour
  const shieldIx = new Map();
  K.wear = function (o) {
    let c = shieldIx.get(o.paint);
    if (c == null) { c = CBZ.crowdGPU.gearCode({ hat: o.paint }); shieldIx.set(o.paint, c); }
    c += BIT.dress;
    if (o.helmet) c += 1;
    if (o.cloak) c += 4;
    if (o.crest) c += 2; else if (o.plume) c += 2 + 8;
    for (const w of ["oval", "round", "mail", "sword", "spear", "javelin", "pike"]) if (o[w]) c += BIT[w];
    return c;
  };

  // ------------------------------------------------------------ the poses
  /* hands off the middle of the shoulders in arm's lengths, x his left, y up,
     z ahead. d: where the weapon points. n: where the shield looks. */
  const P = {
    ease:    { R: [-0.50, -0.42, 0.30], d: [0.02, 1, 0.10], L: [0.46, -0.98, 0.28], n: [0.70, 0, 0.72] },
    easeS:   { R: [-0.46, -1.02, 0.12], d: [0.05, -0.55, 1], L: [0.46, -0.98, 0.28], n: [0.70, 0, 0.72] },
    march:   { R: [-0.52, -0.34, 0.34], d: [0.03, 1, 0.16], L: [0.50, -0.80, 0.26], n: [0.82, 0.02, 0.58] },
    guard:   { R: [-0.56, -0.80, 0.06], d: [0.16, 0.14, 1], L: [0.12, -0.70, 0.66], n: [-0.02, 0.06, 1] },
    over:    { R: [-0.60, 0.30, 0.02], d: [0.12, -0.10, 1], L: [0.16, -0.58, 0.62], n: [-0.02, 0.05, 1] },
    thr0:    { R: [-0.62, -0.72, -0.30], d: [0.14, 0.10, 1], L: [0.10, -0.60, 0.72], n: [-0.06, 0.10, 1] },
    thr1:    { R: [-0.14, -0.52, 1.02], d: [0.04, 0.14, 1], L: [0.36, -0.66, 0.52], n: [0.38, 0.05, 0.92] },
    cut0:    { R: [-0.58, 0.55, -0.12], d: [0.05, 0.80, -0.62], L: [0.12, -0.52, 0.72], n: [-0.05, 0.16, 1] },
    cut1:    { R: [-0.10, 0.06, 0.98], d: [0.22, 0.35, 1], L: [0.34, -0.66, 0.50], n: [0.32, 0.05, 0.94] },
    cut2:    { R: [0.22, -0.62, 0.62], d: [0.62, -0.62, 0.55], L: [0.38, -0.72, 0.42], n: [0.45, 0.05, 0.9] },
    ovr0:    { R: [-0.64, 0.42, -0.34], d: [0.10, -0.04, 1], L: [0.12, -0.50, 0.70], n: [-0.04, 0.08, 1] },
    ovr1:    { R: [-0.24, 0.16, 0.94], d: [0.06, -0.24, 1], L: [0.30, -0.60, 0.52], n: [0.28, 0.04, 0.95] },
    cast0:   { R: [-0.72, 0.34, -0.62], d: [0.16, 0.26, 1], L: [0.18, -0.10, 0.86], n: [0.10, 0.30, 1] },
    cast1:   { R: [-0.34, 0.56, 0.62], d: [0.06, 0.02, 1], L: [0.42, -0.62, 0.34], n: [0.60, 0.05, 0.8] },
    cast2:   { R: [0.02, -0.62, 0.66], d: [0.20, -0.60, 0.9], L: [0.44, -0.74, 0.24], n: [0.70, 0, 0.7] },
    push:    { R: [-0.42, -0.58, 0.30], d: [0.20, 0.30, 1], L: [0.06, -0.40, 0.52], n: [-0.02, 0.10, 1] },
    block:   { R: [-0.54, -0.74, -0.04], d: [0.20, 0.20, 1], L: [0.06, -0.28, 0.74], n: [-0.04, 0.42, 1] },
    brace:   { R: [-0.44, -0.62, 0.22], d: [0.10, 0.44, 1], L: [0.10, -0.52, 0.58], n: [0, 0.30, 1] },
    pikeUp:  { R: [-0.34, -0.78, 0.36], d: [0.03, 1, 0.05], L: [0.40, -0.30, 0.34], n: [0.60, 0.1, 0.8], two: 0.72 },
    pike:    { R: [-0.44, -0.72, -0.16], d: [0.16, 0.05, 1], L: [0.42, -0.22, 0.32], n: [0.25, 0.1, 1], two: 0.98 },
    pike1:   { R: [-0.30, -0.66, 0.30], d: [0.10, 0.03, 1], L: [0.42, -0.24, 0.36], n: [0.25, 0.1, 1], two: 0.74 },
    ride:    { R: [-0.62, -0.62, 0.20], d: [0.08, 0.10, 1], L: [0.52, -0.54, 0.34], n: [0.92, 0.02, 0.45] },
    ride0:   { R: [-0.62, -0.30, -0.36], d: [0.06, 0.06, 1], L: [0.44, -0.44, 0.40], n: [0.75, 0.05, 0.66] },
    ride1:   { R: [-0.50, -0.34, 0.86], d: [-0.02, -0.26, 1], L: [0.52, -0.52, 0.30], n: [0.90, 0.05, 0.45] },
    rideS:   { R: [-0.72, 0.30, 0.10], d: [-0.20, 0.90, 0.40], L: [0.48, -0.48, 0.36], n: [0.85, 0.05, 0.5] },
    rideS1:  { R: [-0.66, -0.62, 0.66], d: [-0.30, -0.70, 0.75], L: [0.52, -0.52, 0.30], n: [0.90, 0.05, 0.45] },
    up:      { R: [-0.52, 0.74, 0.20], d: [0.04, 1, 0.10], L: [0.40, -0.55, 0.42], n: [0.5, 0, 0.9] },
    up2:     { R: [-0.40, 0.92, 0.26], d: [0.10, 1, 0.24], L: [0.36, -0.42, 0.50], n: [0.4, 0, 0.9] },
    point:   { R: [-0.30, 0.10, 0.96], d: [0.02, 0.06, 1], L: [0.46, -0.72, 0.34], n: [0.6, 0, 0.8] },
    beat:    { R: [-0.08, -0.38, 0.90], d: [0.95, 0.35, -0.1], L: [0.16, -0.46, 0.62], n: [-0.1, 0.12, 1] },
    beat0:   { R: [-0.40, -0.36, 0.92], d: [0.75, 0.75, 0.2], L: [0.16, -0.46, 0.60], n: [-0.1, 0.12, 1] },
    roof:    { R: [-0.46, -1.02, 0.12], d: [0.05, -0.55, 1], L: [0.04, 0.62, 0.20], n: [0, 1, 0.24] },
    lean:    { R: [-0.40, -0.10, 0.46], d: [0.02, 1, -0.12], L: [0.50, -0.96, 0.24], n: [0.8, 0, 0.6] },
  };
  const V = () => new THREE.Vector3();
  const _R = V(), _D = V(), _L = V(), _N = V(), _t = V(), _w = V(), _f = V(), _b = V(), _n = V(), _x = V(), _z = V(), _y = V(), _s = V(), _p = V(), _mid = V();
  const _q = new THREE.Quaternion(), _gq = new THREE.Quaternion(), _m = new THREE.Matrix4(), _UP = new THREE.Vector3(0, 1, 0);
  const cur = { R: V(), d: V(), L: V(), n: V(), two: 0 };
  function key(name, k) {
    const q = P[name]; if (k <= 0) return;
    if (k >= 1) { cur.R.fromArray(q.R); cur.d.fromArray(q.d); cur.L.fromArray(q.L); cur.n.fromArray(q.n); cur.two = q.two || 0; return; }
    cur.R.lerp(_t.fromArray(q.R), k); cur.d.lerp(_t.fromArray(q.d), k); cur.L.lerp(_t.fromArray(q.L), k); cur.n.lerp(_t.fromArray(q.n), k); cur.two += ((q.two || 0) - cur.two) * k;
  }
  // a fist on a bar: where, along what, and from which elbow
  function fist(ch, arm, W, axis, ex, ey, ez) {
    const A = CBZ.charArmTo, S = arm === "l" ? ch.parts.la : ch.parts.ra;
    ch.body.localToWorld(_f.set(S.position.x * ex, S.position.y + ey, S.position.z + ez)); _f.subVectors(W, _f).normalize();
    _b.copy(axis).addScaledVector(_f, -axis.dot(_f));
    if (_b.lengthSq() < 0.06) _b.addScaledVector(_t.copy(_UP).addScaledVector(_f, -_f.y), 0.4 * (axis.y < -0.3 ? -1 : 1));
    _b.normalize(); _n.crossVectors(_f, _b);
    if (arm === "l") _n.multiplyScalar(1);
    A.rest && A.rest(ch, arm, 0.03);
    A.plant(ch, W, arm, _n, _f, 1, "grip");
    const cap = S.userData.cap;
    if (cap && A.contactOf) { const pc = A.contactOf("grip"), sd = cap.userData.side < 0 ? -1 : 1; cap.updateWorldMatrix(true, false); W.set(pc[0] * sd, pc[1], pc[2]); cap.localToWorld(W); }
    return W;
  }
  function stand(o, ch, W, X, Y, Z) {                  // a prop's group: here, these axes (world)
    _m.makeBasis(X, Y, Z); _q.setFromRotationMatrix(_m);
    ch.group.updateWorldMatrix(true, false); ch.group.matrixWorld.decompose(_p, _gq, _s);
    o.position.copy(W); ch.group.worldToLocal(o.position);
    o.quaternion.copy(_gq.invert()).multiply(_q); o.scale.setScalar(1 / (_s.x || 1));
  }
  // cur -> the props and the hands on them. free: "l" the shield is not there, he uses the hand
  function hold(ch, opt) {
    const H = ch._anc; if (!H || !ch.parts || !ch.parts.ra) return;
    ch.body.updateWorldMatrix(true, false); ch.group.updateWorldMatrix(true, false);
    const ra = ch.parts.ra, la = ch.parts.la, arm = -ra.userData.low.position.y * 2;
    _mid.addVectors(ra.position, la.position).multiplyScalar(0.5); _mid.z = 0;
    ch.group.getWorldQuaternion(_gq); const gq = _gq.clone();
    // the weapon
    ch.body.localToWorld(_R.copy(_mid).addScaledVector(cur.R, arm));
    _D.copy(cur.d).normalize().applyQuaternion(gq);
    fist(ch, "r", _R, _D, 1.3, -arm * 0.44, -arm * 0.10);
    _x.crossVectors(_D, _y.set(1, 0, 0).applyQuaternion(gq)); if (_x.lengthSq() < 1e-4) _x.set(0, 0, 1); _x.normalize(); _z.crossVectors(_x, _D).normalize();
    stand(H.rh, ch, _R, _x, _D, _z);
    // the shield
    ch.body.localToWorld(_L.copy(_mid).addScaledVector(cur.L, arm));
    _N.copy(cur.n).normalize().applyQuaternion(gq);
    _y.copy(_UP).addScaledVector(_N, -_N.y).normalize(); _x.crossVectors(_y, _N).normalize();
    if (cur.two > 0.05) {
      // both hands on the shaft; the shield hangs from its strap on his left shoulder
      const X = _x.clone(), Y = _y.clone(), Z = _N.clone(), S = _L.clone();
      _w.copy(_R).addScaledVector(_D, cur.two); fist(ch, "l", _w, _D, 1.25, -arm * 0.46, -arm * 0.05);
      stand(H.lh, ch, S, X, Y, Z);
    } else if (opt && opt.freeL) {
      fist(ch, "l", _L, (opt.back ? _D.clone().multiplyScalar(-1) : _t.set(1, 0, 0).applyQuaternion(gq).clone()), 1.25, -arm * 0.46, -arm * 0.05);
      if (opt.back) {                                  // both hands have work: the board hangs on his back by its strap
        _N.set(0, 0.16, -1).normalize().applyQuaternion(gq); _y.copy(_UP).addScaledVector(_N, -_N.y).normalize(); _x.crossVectors(_y, _N).normalize();
        ch.body.localToWorld(_w.copy(_mid).add(_t.set(0, -arm * 0.34, -0.27))); stand(H.lh, ch, _w, _x.clone(), _y.clone(), _N.clone());
      } else stand(H.lh, ch, _w.set(0, -5, 0), _x, _y, _N);
    } else {
      const X = _x.clone(), Y = _y.clone(), Z = _N.clone();
      fist(ch, "l", _L, _x.clone().multiplyScalar(-1), 1.2, -arm * 0.40, -arm * 0.10);
      stand(H.lh, ch, _L, X, Y, Z);
    }
  }
  const STEP = 1 / 60;
  function run(ch, speed, sec) { let left = sec; while (left > 1e-6) { const h = Math.min(STEP, left); CBZ.animChar(ch, speed, h); left -= h; } }
  function bend(ch, lean, nod, dip) {                  // the trunk over legs that do their own work
    if (!ch.body) return;
    ch.lean = lean; ch.body.rotation.x = lean; if (ch.neck) ch.neck.rotation.x = nod || 0;
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    void dip;
  }

  /* THE CLIPS. s: how fast the legs go (m/s); pose(ch, t, dt) sets `cur`, and
     may bend the trunk; the wrapper steps the legs and closes the hands. */
  const C = {};
  K.T = {}; K.stride = {}; K.once = {};
  function clip(id, o) { C[id] = o; K.T[id] = o.T; K.once[id] = !!o.once; if (o.step) K.stride[id] = o.step; }
  const sway = (t, a, k) => a * Math.sin(t * TAU * (k || 1));
  clip("aEase", { n: 8, T: 4.2, pose: (ch, t) => { key("ease", 1); cur.R.y += sway(t, 0.012); } });
  clip("aEaseS", { n: 8, T: 4.0, pose: (ch, t) => { key("easeS", 1); cur.R.y += sway(t, 0.012); } });
  clip("aMarch", { n: 20, s: 1.35, pose: (ch, t) => { key("march", 1); cur.R.y += sway(t, 0.03, 2); cur.d.z += sway(t, 0.05); } });
  clip("aMarchS", { n: 20, s: 1.35, pose: (ch, t) => { key("easeS", 1); cur.R.y += sway(t, 0.03, 2); cur.R.z += sway(t, 0.10); } });
  clip("aPikeMarch", { n: 20, s: 1.25, pose: (ch, t) => { key("pikeUp", 1); cur.d.z += sway(t, 0.02); } });
  clip("aGuard", { n: 10, T: 2.6, fight: 1, pose: (ch, t) => { key("guard", 1); cur.L.y += sway(t, 0.03); cur.R.z += sway(t, 0.05, 2); cur.L.x += sway(t, 0.02, 2); } });
  clip("aGuardGo", { n: 20, s: 0.95, fight: 1, pose: (ch, t) => { key("guard", 1); cur.L.y += sway(t, 0.03, 2); cur.R.z += sway(t, 0.05); } });
  clip("aOver", { n: 10, T: 2.4, fight: 1, pose: (ch, t) => { key("over", 1); cur.R.z += sway(t, 0.06, 2); cur.R.y += sway(t, 0.03); cur.L.y += sway(t, 0.025); } });
  clip("aOverGo", { n: 20, s: 0.95, fight: 1, pose: (ch, t) => { key("over", 1); cur.R.z += sway(t, 0.05); cur.L.y += sway(t, 0.03, 2); } });
  clip("aPike", { n: 8, T: 2.4, fight: 1, pose: (ch, t) => { key("pike", 1); cur.R.z += sway(t, 0.05); } });
  clip("aPikeGo", { n: 20, s: 0.95, fight: 1, pose: (ch, t) => { key("pike", 1); cur.R.z += sway(t, 0.07, 2); } });
  clip("aPikeJab", { n: 12, T: 0.95, once: 1, fight: 1, blow: "rifleThrust", at: 0.42, pose: (ch, t) => { key("pike", 1); const a = ss(0.05, 0.28, t) * (1 - ss(0.28, 0.42, t)), b = ss(0.28, 0.44, t) * (1 - ss(0.55, 1, t)); cur.R.z -= 0.18 * a; key("pike1", b); } });
  clip("aRun", { n: 18, s: 4.0, pose: (ch, t) => { key("guard", 1); cur.R.set(-0.56, -0.55, 0.20 + sway(t, 0.16)); cur.L.y = -0.62 + sway(t, 0.04, 2); } });
  clip("aRunOver", { n: 18, s: 4.0, pose: (ch, t) => { key("over", 1); cur.R.z += sway(t, 0.12); cur.L.y += sway(t, 0.04, 2); } });
  clip("aThrust", { n: 16, T: 0.72, once: 1, fight: 1, blow: "rifleThrust", at: 0.42, pose: (ch, t) => {
    key("guard", 1); key("thr0", ss(0, 0.26, t)); key("thr1", ss(0.27, 0.42, t)); key("guard", ss(0.58, 1, t)); } });
  clip("aCut", { n: 18, T: 0.86, once: 1, fight: 1, blow: "overhand", at: 0.46, pose: (ch, t) => {
    key("guard", 1); key("cut0", ss(0, 0.30, t)); key("cut1", ss(0.32, 0.46, t)); key("cut2", ss(0.46, 0.62, t)); key("guard", ss(0.70, 1, t)); } });
  clip("aStab", { n: 16, T: 0.78, once: 1, fight: 1, blow: "overhand", at: 0.44, pose: (ch, t) => {
    key("over", 1); key("ovr0", ss(0, 0.28, t)); key("ovr1", ss(0.29, 0.44, t)); key("over", ss(0.58, 1, t)); } });
  clip("aCast", { n: 20, T: 1.05, once: 1, fight: 1, blow: "overhand", at: 0.56, pose: (ch, t) => {
    key("over", 1); key("cast0", ss(0, 0.40, t)); key("cast1", ss(0.44, 0.56, t)); key("cast2", ss(0.56, 0.74, t)); key("guard", ss(0.80, 1, t)); } });
  clip("aPush", { n: 14, s: 0.62, fight: 1, lean: 0.34, pose: (ch, t) => { key("push", 1); cur.L.z += 0.05 * Math.abs(Math.sin(t * TAU)); cur.R.z += sway(t, 0.05); } });
  clip("aBlock", { n: 10, T: 0.46, once: 1, fight: 1, pose: (ch, t) => { key("guard", 1); key("block", ss(0, 0.22, t) * (1 - ss(0.45, 1, t))); bend(ch, -0.10 * ss(0.15, 0.35, t) * (1 - ss(0.45, 0.9, t)), 0.12 * ss(0.1, 0.3, t) * (1 - ss(0.5, 1, t))); } });
  clip("aReel", { n: 14, T: 0.70, once: 1, fight: 1, pose: (ch, t) => { key("guard", 1); const k = ss(0, 0.18, t) * (1 - ss(0.45, 1, t)); cur.L.x += 0.34 * k; cur.L.y += 0.10 * k; cur.n.x += 0.6 * k; cur.R.x -= 0.18 * k; cur.R.y += 0.25 * k; bend(ch, -0.30 * k, 0.25 * k); } });
  clip("aBrace", { n: 6, T: 2.2, kneel: 1, pose: (ch, t) => { key("brace", 1); cur.R.z += sway(t, 0.02); } });
  clip("aOrder", { n: 18, T: 1.7, once: 1, pose: (ch, t) => { key("easeS", 1); key("up2", ss(0, 0.26, t)); key("point", ss(0.42, 0.56, t)); key("easeS", ss(0.80, 1, t)); } });
  clip("aCheer", { n: 14, T: 0.95, pose: (ch, t) => { key("up", 1); key("up2", 0.5 - 0.5 * Math.cos(t * TAU)); } });
  clip("aBeat", { n: 12, T: 0.70, fight: 1, pose: (ch, t) => { key("beat0", 1); key("beat", Math.pow(0.5 - 0.5 * Math.cos(t * TAU), 2)); } });
  clip("aLean", { n: 6, T: 4.4, lean: 0.20, pose: (ch, t) => { key("lean", 1); cur.R.y += sway(t, 0.01); } });
  const rides = (ch, moving) => { ch.riding = { width: 0.62, moving, airborne: false, phase: 1.1, speed: moving ? 8 : 0 }; };
  clip("aRide", { n: 14, T: 0.55, ride: 1, pose: (ch, t) => { key("ride", 1); cur.R.y += sway(t, 0.05); cur.L.y += sway(t, 0.03); } });
  clip("aRideSit", { n: 6, T: 3.6, ride: 1, pose: (ch, t) => { key("ride", 1); cur.d.set(0.02, 1, 0.15); cur.R.set(-0.60, -0.50 + sway(t, 0.012), 0.24); } });
  clip("aRideStab", { n: 14, T: 0.62, once: 1, ride: 1, at: 0.45, pose: (ch, t) => { key("ride", 1); key("ride0", ss(0, 0.30, t)); key("ride1", ss(0.32, 0.45, t)); key("ride", ss(0.6, 1, t)); } });
  clip("aRideCut", { n: 14, T: 0.66, once: 1, ride: 1, at: 0.48, pose: (ch, t) => { key("ride", 1); key("rideS", ss(0, 0.32, t)); key("rideS1", ss(0.34, 0.50, t)); key("ride", ss(0.62, 1, t)); } });
  clip("aRideCast", { n: 16, T: 0.90, once: 1, ride: 1, at: 0.56, pose: (ch, t) => { key("ride", 1); key("cast0", ss(0, 0.40, t)); key("cast1", ss(0.44, 0.56, t)); key("ride", ss(0.66, 1, t)); } });
  // on his knees with his hands up and open; sitting on the ground with nothing left in him
  clip("aYield", { n: 8, T: 3.0, kneel: 1, bare: 1, pose: (ch, t) => {
    cur.R.set(-0.62, 0.42 + sway(t, 0.02), 0.26); cur.L.set(0.62, 0.42 - sway(t, 0.02), 0.26); cur.d.set(-1, 0.2, 0); cur.n.set(0, 0, 1); cur.two = 0; bend(ch, 0.10, 0.28); } });
  clip("aSpent", { n: 8, T: 4.0, bare: 1, sit: 1, pose: (ch, t) => {
    cur.R.set(-0.34, -0.62, 0.86); cur.L.set(0.34, -0.62, 0.86); cur.d.set(-1, 0, 0.1); cur.n.set(0, 0, 1); cur.two = 0; void ch; void t; } });
  // led off: hands tied before him
  clip("aLed", { n: 20, s: 0.95, bare: 1, pose: (ch, t) => { cur.R.set(-0.09, -0.92, 0.42); cur.L.set(0.09, -0.92, 0.42); cur.d.set(-1, 0.1, 0); cur.n.set(0, 0, 1); cur.two = 0; bend(ch, 0.12, 0.42); void t; } });
  // he puts the horn to his mouth and leans into it
  clip("aHorn", { n: 8, T: 1.6, bare: 1, pose: (ch, t) => { cur.R.set(-0.10, 0.10, 0.52); cur.L.set(0.02, 0.62, 0.40); cur.d.set(-0.2, 1, 0.1); cur.n.set(0, 0, 1); cur.two = 0; bend(ch, -0.10 - 0.04 * Math.sin(t * TAU), -0.18); } });

  // ---- before a wall
  const both = (x, y, z) => { cur.R.set(-x, y, z); cur.L.set(x, y, z); cur.d.set(-1, 0, 0); cur.n.set(0, 0, 1); cur.two = 0; };
  // up a ladder: a hand and the other foot, then the other two. One turn of it is two rungs
  clip("aClimb", { n: 14, T: 0.6, step: 0.6, back: 1, bare: 1, pose: (ch, t) => {
    const k = Math.sin(t * TAU); both(0.24, 0.22, 0.52); cur.R.y += 0.26 * k; cur.L.y -= 0.26 * k; bend(ch, 0.12, -0.34);
    for (const s of ["ll", "rl"]) { const p = ch.parts[s], lo = p && (p.userData.low || (ch.low && ch.low[s])), q = s === "ll" ? k : -k; if (p) p.rotation.set(-0.78 - 0.44 * q, 0, s === "ll" ? 0.10 : -0.10); if (lo) lo.rotation.set(1.16 + 0.42 * q, 0, 0); } } });
  // one end of a ladder on his right shoulder, the board still on his arm
  clip("aHaul", { n: 18, s: 1.5, pose: (ch, t) => { key("easeS", 1); cur.R.set(-0.42, 0.06, 0.26); cur.d.set(0, 0.05, 1); cur.L.z += sway(t, 0.05); bend(ch, 0.06, -0.04); } });
  // the trunk between two files: down at his side, both fists on the bar
  const ram = (q) => (ch, t) => { cur.R.set(q > 0 ? -0.66 : 0.30, q > 0 ? -0.86 : -0.74, q > 0 ? 0.08 : 0.42); cur.L.set(q > 0 ? -0.30 : 0.66, q > 0 ? -0.74 : -0.86, q > 0 ? 0.42 : 0.08); cur.d.set(-1, 0, 0); cur.n.set(0, 0, 1); cur.two = 0; bend(ch, 0.16 + 0.03 * Math.sin(t * TAU * 2), -0.10); };
  clip("aRamR", { n: 16, s: 1.2, bare: 1, back: 1, pose: ram(1) }); clip("aRamL", { n: 16, s: 1.2, bare: 1, back: 1, pose: ram(-1) });
  // a stone as big as a head: up over his own, and down on theirs
  clip("aHeave", { n: 18, T: 1.15, once: 1, bare: 1, at: 0.55, pose: (ch, t) => {
    const up = ss(0.02, 0.36, t), go = ss(0.42, 0.56, t), end = ss(0.66, 1, t); both(0.17, -0.55 + 1.34 * up - 0.74 * go - 0.62 * end, 0.56 - 0.50 * up * (1 - go) + 0.34 * go * (1 - end)); bend(ch, 0.20 * (1 - up) - 0.14 * up * (1 - go) + 0.34 * go * (1 - end), 0.1 + 0.2 * go); } });
  // both hands against it and his weight behind them
  clip("aShove", { n: 12, T: 1.1, bare: 1, fight: 1, pose: (ch, t) => { const k = 0.5 - 0.5 * Math.cos(t * TAU); both(0.25, -0.16, 0.62 + 0.26 * k); cur.d.set(0, 1, 0); bend(ch, 0.16 + 0.20 * k, -0.10); } });
  // the board flat over his head
  clip("aRoof", { n: 6, T: 3.2, fight: 1, pose: (ch, t) => { key("roof", 1); cur.L.y += sway(t, 0.02); bend(ch, 0.10, -0.12); } });
  clip("aRoofGo", { n: 18, s: 1.2, fight: 1, pose: (ch, t) => { key("roof", 1); cur.L.y += sway(t, 0.03, 2); cur.L.x += sway(t, 0.03); bend(ch, 0.12, -0.12); } });

  function dress(ch, o) {
    ch.fightStance = !!o.fight; ch.fightLow = o.fight ? 0.45 : 0;
    ch.soldier = o.kneel ? { carry: "low", stance: "crouch" } : null;
    if (o.ride) rides(ch, true); else ch.riding = null;
  }
  function strip(ch) {
    ch.fightStance = false; ch.fightLow = 0; ch.riding = null; ch.punchT = 0; ch._mHold = 0; ch.soldier = null; ch.crouch = false;
    try { CBZ.charArmTo.contactRelease(ch, "both", "relaxed"); } catch (e) {}
  }
  function sitDown(ch) {
    const a = ch.parts; if (!a || !a.ll) return;
    bend(ch, 0.42, 0.50);
    for (const s of ["ll", "rl"]) { const p = a[s], lo = p.userData.low || (ch.low && ch.low[s]); p.rotation.set(-1.75, 0, s === "ll" ? 0.16 : -0.16); if (lo) lo.rotation.set(1.85, 0, 0); }
    ch.group.position.y = -(ch.hipY > 0 ? ch.hipY : 0.95) * 0.70 + 0.10;
  }
  // one frame of a clip: the legs are where they are, now the rest of him
  function shape(ch, o, t) {
    if (o.lean) bend(ch, o.lean, -o.lean * 0.7);
    if (o.sit) sitDown(ch);
    o.pose(ch, t);
    hold(ch, o.bare ? { freeL: true, back: o.back } : null);
  }
  K.register = function () {
    const CG = CBZ.crowdGPU;
    if (!CG || !CG.addClip || !CG.gear || K.registered) return !!K.registered;
    if (CG.rebake) CG.rebake();                         // (the island's crowd may have been baked already, without any of this)
    let ok = true;
    CG.gear(function (ch) { K.hang(ch, null); if (!K.hip) K.hip = (ch.hipY > 0 ? ch.hipY : 0.95) * ((ch.group.userData && ch.group.userData.humanScale) || 1); });
    if (CG.farGear) CG.farGear(farKit);
    for (const id in C) {
      const o = C[id], n = o.n;
      ok = CG.addClip({
        id: id, n: n, period: o.T || 1, once: !!o.once, pose: function (ch, t) {
          if (!ch._anc) return;
          if (t <= 0) {
            ch.group.position.set(0, 0, 0); dress(ch, o); o._at = 0; o._hit = false;
            run(ch, o.s || 0, 1.6);
            if (o.s) {                                 // how long one whole stride takes, measured on the legs
              const p0 = ch.phase; run(ch, o.s, 0.5); const w = (ch.phase - p0) / 0.5;
              K.T[id] = w > 0.1 ? TAU / w : 1; K.stride[id] = o.s * K.T[id];
            }
          }
          const T = K.T[id], to = t * T;
          if (o.blow && !o._hit) { o._hit = true; const ip = (CBZ.meleePoses && CBZ.meleePoses.impactP) || 0.45; ch.punchKind = o.blow; ch.punchArm = "rear"; ch.punchDur = ch.punchT = o.at * T / ip; }
          run(ch, o.s || 0, to - o._at); o._at = to;
          shape(ch, o, t);
          if (t >= (o.once ? 1 : (n - 1) / n) - 1e-6) strip(ch);
        },
      }) && ok;
    }
    K.registered = true; K.ok = ok;
    return ok;
  };
  // what one sees of it from afar (crowdgpu's last two bodies): a board, a rod, a cap of bronze
  function farKit(add, ch) {
    const H = ch._anc; if (!H) return;
    ch.group.updateMatrixWorld(true);
    const on = (cls, geo, slot, hex, i) => { const m = H.parts[cls] && H.parts[cls][i || 0]; if (m) { const g = geo.clone(); g.applyMatrix4(m.matrixWorld); add(g, m, CLS[cls], slot, hex); } };
    const disc = (w, h) => new THREE.CylinderGeometry(0.5, 0.5, 0.04, 8).rotateX(PI / 2).scale(w, h, 1);
    on("oval", disc(0.72, 1.18), S_GEAR, 0, 0); on("round", disc(0.90, 0.90), S_GEAR, 0, 0);
    on("sword", new THREE.BoxGeometry(0.06, 0.62, 0.03).translate(0, 0.3, 0), S_FIXED, 0xb9bec4);
    on("spear", new THREE.BoxGeometry(0.035, 2.4, 0.035).translate(0, 0.25, 0), S_FIXED, WOOD);
    on("javelin", new THREE.BoxGeometry(0.03, 1.7, 0.03).translate(0, 0.22, 0), S_FIXED, WOOD);
    on("pike", new THREE.BoxGeometry(0.04, 4.8, 0.04).translate(0, 1.5, 0), S_FIXED, WOOD);
    on("helmet", new THREE.CylinderGeometry(0.5, 1.12, 1.45, 7).translate(0, 0.42, 0), S_FIXED, BRONZE);
    on("crest", new THREE.CylinderGeometry(1.7, 1.7, 0.25, 8, 1, false, -PI / 2 - 1.2, 2.4).rotateX(PI / 2), S_FIXED, 0xb52c24);
    for (const c of ["dress", "cloak", "mail"]) for (let i = 0; i < (H.parts[c] || []).length; i++) {
      const m = H.parts[c][i]; if (c === "dress" && i) continue; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = Math.max(0.03, b.max.z - b.min.z);
      const g = c === "cloak" ? new THREE.BoxGeometry(w, h, 0.05) : new THREE.CylinderGeometry(0.44, 0.5, 1, 7).scale(w, h, d); g.translate((b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2, (b.max.z + b.min.z) / 2);
      on(c, g, c === "mail" ? S_FIXED : c === "dress" ? S_SHIRT : S_GEAR, 0x5a5d61, i);
    }
  }
  // the same on a live rig: call after animChar, every frame. blend: how much of the pose before stays (0..1)
  const was = { R: V(), d: V(), L: V(), n: V(), two: 0, on: null };
  K.pose = function (ch, id, t, blend) {
    const o = C[id]; if (!o || !ch._anc) return;
    if (o.lean) bend(ch, o.lean, -o.lean * 0.7);
    o.pose(ch, t);
    if (was.on === ch && blend > 0) { cur.R.lerp(was.R, blend); cur.d.lerp(was.d, blend); cur.L.lerp(was.L, blend); cur.n.lerp(was.n, blend); cur.two += (was.two - cur.two) * blend; }
    was.on = ch; was.R.copy(cur.R); was.d.copy(cur.d); was.L.copy(cur.L); was.n.copy(cur.n); was.two = cur.two;
    hold(ch, o.bare ? { freeL: true, back: o.back } : null);
  };
  K.dress = function (ch, id) { const o = C[id]; if (o) { ch.fightStance = !!o.fight; ch.fightLow = o.fight ? 0.45 : 0; } };
  K.blow = function (ch, id) { const o = C[id]; if (!o || !o.blow) return; const ip = (CBZ.meleePoses && CBZ.meleePoses.impactP) || 0.45; ch.punchKind = o.blow; ch.punchArm = "rear"; ch.punchDur = ch.punchT = o.at * o.T / ip; };
  K.at = function (id) { const o = C[id]; return (o && o.at) || 0.5; };
  K.strip = strip;
  K.ids = Object.keys(C);
  K.Mould = Mould; K.mat4 = at;
})();
