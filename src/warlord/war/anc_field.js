/* ============================================================
   warlord/war/anc_field.js : THE GROUND A BATTLE OF 218 BC IS FOUGHT ON.

   Not the desert island: a field of the inland sea. Stubble and dry grass,
   a rise one side would like to hold, broken ground that spoils a line, a
   stream, olives and cypresses at the edges, hills in the haze, and a sun
   low enough to be in somebody's eyes.

     F.build({ seed, biome, river, high, wall }) -> field
       wall: an anc_siege.js plan. The ground is levelled for it, anc_walls.js puts
       it there and the town behind it; field.wall, field.step(dt, gate)
       field.h(x, z)      height, metres
       field.rough(x, z)  0..1: how far this ground pulls a line apart
       field.sun          {x, z}: where the low sun stands (unit, ground plan)
       field.dust         colour of what feet raise here
       field.R            half the fighting ground, metres
       field.light()      its light, once a frame
       field.dispose()
   The same seed is the same field.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.warlord) return;
  const WAR = (CBZ.warlord.war = CBZ.warlord.war || {});
  const F = (WAR.ancField = {});
  const TAU = Math.PI * 2, PHONE = CBZ.deviceClass === "phone";
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v), sm = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // what the ground is: grass, bare earth, its dust, the haze over it, how much grows
  const KIND = {
    gravel: { a: 0xa39a55, b: 0x7f8a45, c: 0x9c7f55, dust: 0xb79b70, sky: 0x6f9fcb, haze: 0xd9d6c4, tuft: 1, tree: 16, stone: 14, roll: 1 },
    wadi:   { a: 0x86944f, b: 0x65813f, c: 0x7b6744, dust: 0x9d8763, sky: 0x7ea3bd, haze: 0xcfd4c8, tuft: 1.3, tree: 20, stone: 6, roll: 0.5 },
    rock:   { a: 0x9a9160, b: 0x7b8150, c: 0x948a76, dust: 0xb3a27f, sky: 0x6c9ccc, haze: 0xd4d3c8, tuft: 0.7, tree: 13, stone: 46, roll: 2.2 },
    dune:   { a: 0xcfae72, b: 0xbf9d62, c: 0xb98f57, dust: 0xd3b27a, sky: 0x78a6cf, haze: 0xe6d6b4, tuft: 0.12, tree: 3, stone: 9, roll: 1.4 },
  };

  F.build = function (o) {
    const K = KIND[o.biome] || KIND.gravel, seed = (o.seed | 0) || 1, R = 95, EDGE = 420;
    let s = (seed ^ 0x9e3779b9) >>> 0;
    const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const n2 = (ix, iz) => { let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 144269) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const vn = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z), u = x - ix, v = z - iz, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (n2(ix, iz) * (1 - a) + n2(ix + 1, iz) * a) * (1 - b) + (n2(ix, iz + 1) * (1 - a) + n2(ix + 1, iz + 1) * a) * b; };
    /* THE RISE. high: +1 the other side has it (+z), -1 you do, 0 nobody. It
       is five metres over sixty: enough to be out of breath at the top of. */
    const hz = (o.high || 0) * 46, hx = (rnd() - 0.5) * 30, hy = o.high ? 5.2 * (0.8 + 0.3 * K.roll) : 0;
    const bx = (rnd() < 0.5 ? -1 : 1) * (26 + rnd() * 14), bz = (rnd() - 0.5) * 18, br = 9 + rnd() * 5;      // the broken ground
    const rz = o.river ? (o.high >= 0 ? 6 : -6) : 1e9, rp = rnd() * TAU, rAt = (x) => rz + 5 * Math.sin(x * 0.035 + rp);
    const P = o.wall || null, inTown = (z, b) => !!P && P.b(z) > b;
    const h = function (x, z) {
      const d = Math.hypot(x, z), far = sm(70, 260, d);
      let y = (vn(x * 0.03 + 9, z * 0.03) - 0.5) * 1.5 * K.roll + (vn(x * 0.11, z * 0.11 + 5) - 0.5) * 0.34;
      if (hy) y += hy * Math.exp(-(Math.pow((x - hx) / 46, 2) + Math.pow((z - hz) / 26, 2)));
      if (o.river) y -= 1.15 * Math.exp(-Math.pow((z - rAt(x)) / 3.4, 2));
      y += far * ((vn(x * 0.009, z * 0.009) - 0.32) * 46 + 4) * (0.6 + 0.4 * K.roll); return P ? P.flat(x, z, y) : y;
    };
    const rough = function (x, z) {
      if (inTown(z, -13)) return 0;
      let r = 1 - sm(br * 0.55, br, Math.hypot((x - bx) * 0.8, z - bz));
      if (o.river) r = Math.max(r, 1 - sm(1.6, 3.8, Math.abs(z - rAt(x))));
      const g = Math.hypot(h(x + 1, z) - h(x - 1, z), h(x, z + 1) - h(x, z - 1)) / 2; return cl(Math.max(r, (g - 0.16) * 2.2), 0, 1);
    };
    const root = new THREE.Group(); root.name = "ancient-field"; root.userData.dynamic = true;
    const own = []; const keep = (x) => { own.push(x); return x; };

    // ---- the ground: fine where they fight, coarse beyond
    const cA = new THREE.Color(K.a), cB = new THREE.Color(K.b), cC = new THREE.Color(K.c), c = new THREE.Color(), wet = new THREE.Color(0x4f5f58);
    const NG = PHONE ? 110 : 170, axis = (i) => { const u = i / NG * 2 - 1; return Math.sign(u) * (Math.abs(u) * 0.38 + Math.pow(Math.abs(u), 3.2) * 0.62) * EDGE; };
    const pos = [], col = [], uv = [], idx = [];
    for (let j = 0; j <= NG; j++) for (let i = 0; i <= NG; i++) {
      const x = axis(i), z = axis(j), y = h(x, z), r = rough(x, z), v = vn(x * 0.06 + 3, z * 0.06 + 1), w = vn(x * 0.24, z * 0.24);
      c.copy(cA).lerp(cB, sm(0.35, 0.75, v)).lerp(cC, cl(r * 0.85 + sm(0.62, 0.9, w) * 0.4 + (P ? 0.8 * sm(-7, 1, P.b(z)) * (0.75 + 0.5 * w) : 0), 0, 1));          // (in a town nothing grows where people walk)
      if (o.river) c.lerp(wet, 0.8 * Math.exp(-Math.pow((z - rAt(x)) / 2.6, 2)));
      const k = 0.88 + 0.20 * w; pos.push(x, y, z); col.push(c.r * k, c.g * k, c.b * k); uv.push(x / 5.5, z / 5.5);
    }
    for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) { const a = j * (NG + 1) + i, b = a + 1, d = a + NG + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    // blades and pebbles, painted: it is multiplied over the colour
    const cv = document.createElement("canvas"); cv.width = cv.height = 256; const q = cv.getContext("2d"); q.fillStyle = "#e6e4dc"; q.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const x = rnd() * 256, y = rnd() * 256, a = rnd(), l = 3 + rnd() * 9; q.strokeStyle = a < 0.5 ? "rgba(90,84,50,.28)" : "rgba(255,250,215,.30)"; q.lineWidth = 0.6 + rnd(); for (const ox of [0, -256, 256]) { q.beginPath(); q.moveTo(x + ox, y); q.lineTo(x + ox + (rnd() - 0.5) * 5, y - l); q.stroke(); } }
    for (let i = 0; i < 240; i++) { q.fillStyle = rnd() < 0.5 ? "rgba(80,66,48,.32)" : "rgba(250,240,215,.4)"; q.beginPath(); q.arc(rnd() * 256, rnd() * 256, 0.6 + rnd() * 1.7, 0, TAU); q.fill(); }
    const tex = keep(new THREE.CanvasTexture(cv)); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
    const look = (m) => keep(CBZ.lookMat ? CBZ.lookMat(m) : m), gm = look(new THREE.MeshLambertMaterial({ vertexColors: true, map: tex })); const ground = new THREE.Mesh(g, gm); ground.receiveShadow = true; ground.name = "field-ground"; root.add(ground);

    const at = new THREE.Matrix4(), qr = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), pt = new THREE.Vector3();
    const inst = function (geo, mat, list, name) { if (!list.length) return null; const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((t, i) => { eu.set(t.rx || 0, t.ry, t.rz || 0); qr.setFromEuler(eu); pt.set(t.x, t.y, t.z); sc.set(t.s * (t.w || 1), t.s, t.s * (t.w || 1)); at.compose(pt, qr, sc); m.setMatrixAt(i, at); if (t.c) m.setColorAt(i, t.c); }); m.name = name; m.userData.dynamic = true; m.frustumCulled = false; root.add(m); own.push(m); return m; };
    const M = WAR.ancKit.Mould, m4 = WAR.ancKit.mat4;

    // ---- tufts
    const bl = []; for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, d = 0.05 + 0.05 * (i % 3), H = 0.20 + 0.09 * (i % 4), lx = Math.sin(a) * 0.12, lz = Math.cos(a) * 0.12, px = Math.cos(a) * 0.016, pz = -Math.sin(a) * 0.016; bl.push(Math.sin(a) * d - px, 0, Math.cos(a) * d - pz, Math.sin(a) * d + px, 0, Math.cos(a) * d + pz, Math.sin(a) * d + lx, H, Math.cos(a) * d + lz); }
    const bg = keep(new THREE.BufferGeometry()); bg.setAttribute("position", new THREE.Float32BufferAttribute(bl, 3)); bg.setAttribute("normal", new THREE.Float32BufferAttribute(bl.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const bm = look(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })), tufts = [], NT = Math.round((PHONE ? 1300 : 5200) * K.tuft);
    for (let i = 0; i < NT; i++) { const d = Math.pow(rnd(), 0.7) * 105, a = rnd() * TAU, x = Math.sin(a) * d, z = Math.cos(a) * d; if (o.river && Math.abs(z - rAt(x)) < 1.8 || inTown(z, -2.2)) continue; const cc = new THREE.Color(rnd() < 0.6 ? K.a : K.b).multiplyScalar(0.78 + rnd() * 0.4); tufts.push({ x, z, y: h(x, z) - 0.02, ry: rnd() * TAU, s: 0.7 + rnd() * 1.1, c: cc }); }
    inst(bg, bm, tufts, "field-grass");

    // ---- olives and cypresses round the edges (nobody has to fight inside one)
    const vm = look(new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffffff, side: THREE.DoubleSide }));
    const lump = function (r, sx, sy, sz, k) { const g0 = new THREE.IcosahedronGeometry(r, 1), P = g0.attributes.position; for (let i = 0; i < P.count; i++) { const f = 1 + 0.22 * Math.sin(P.getX(i) * 7 + k) * Math.sin(P.getY(i) * 9 + k * 2) ; P.setXYZ(i, P.getX(i) * sx * f, P.getY(i) * sy * f, P.getZ(i) * sz * f); } g0.computeVertexNormals(); return g0; };
    const shadeY = (y0, y1) => (x, y) => 0.62 + 0.5 * sm(y0, y1, y);
    const ol = new M(); ol.add(new THREE.CylinderGeometry(0.14, 0.27, 1.5, 7), 0x6d5a45, m4(0, 0.7, 0, 0.1, 0, 0.12)); ol.add(new THREE.CylinderGeometry(0.07, 0.13, 1.3, 5), 0x6d5a45, m4(0.42, 1.75, 0.1, 0, 0, -0.75)); ol.add(new THREE.CylinderGeometry(0.07, 0.13, 1.3, 5), 0x6d5a45, m4(-0.36, 1.8, -0.1, 0.3, 0, 0.6));
    [[0.9, 2.5, 0.2, 1.05], [-0.8, 2.6, -0.3, 1.1], [0.05, 3.0, 0.1, 1.2], [0.1, 2.35, -0.9, 0.85], [-0.2, 2.4, 0.95, 0.9]].forEach((t, i) => ol.add(lump(t[3], 1, 0.72, 1, i), i % 2 ? 0x7d8b62 : 0x6f7f58, m4(t[0], t[1], t[2]), shadeY(1.7, 3.6)));
    const cy = new M(); cy.add(new THREE.CylinderGeometry(0.10, 0.16, 1, 6), 0x5b4836, m4(0, 0.4, 0)); cy.add(lump(1, 0.78, 3.3, 0.78, 2), 0x3c5236, m4(0, 3.9, 0), shadeY(0.8, 6.5));
    const oG = keep(ol.done()), cG = keep(cy.done()), oL = [], cL = [];
    for (let i = 0; i < K.tree * 5; i++) { const a = rnd() * TAU, d = 78 + Math.pow(rnd(), 1.4) * 190, x = Math.sin(a) * d * 1.1, z = Math.cos(a) * d; if (inTown(z, -14)) continue; const t = { x, z, y: h(x, z) - 0.12, ry: rnd() * TAU, s: 0.9 + rnd() * 0.7, c: new THREE.Color().setScalar(0.85 + rnd() * 0.25) }; (rnd() < 0.72 ? oL : cL).push(t); }
    inst(oG, vm, oL, "field-olives"); inst(cG, vm, cL, "field-cypress");

    // ---- stones: the broken ground has them, and what is left lies about
    const sg = new M(); sg.add(lump(0.5, 1.2, 0.72, 0.95, 5), 0xa39c8c, null, shadeY(-0.4, 0.4)); const sG = keep(sg.done()), st = [];
    for (let i = 0; i < K.stone; i++) { const a = rnd() * TAU, d = 20 + rnd() * 120, x = Math.sin(a) * d, z = Math.cos(a) * d; if (Math.abs(x) < 34 && Math.abs(z) < 60 && rnd() < 0.8 || inTown(z, -9)) continue; st.push({ x, z, y: h(x, z) + 0.02, ry: rnd() * TAU, s: 0.4 + rnd() * 1.6 }); }
    for (let i = 0; i < (PHONE ? 26 : 54); i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * br * 0.95, x = bx + Math.sin(a) * d / 0.8, z = bz + Math.cos(a) * d; if (!inTown(z, -13)) st.push({ x, z, y: h(x, z) - 0.02, ry: rnd() * TAU, s: 0.22 + Math.pow(rnd(), 3) * 1.1 }); }
    inst(sG, vm, st, "field-stones");
    if (o.river) { const pg = keep(new THREE.PlaneGeometry(EDGE * 1.2, 5.6, 60, 1).rotateX(-Math.PI / 2)), P = pg.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i) + rAt(x); P.setXYZ(i, x, h(x, rAt(x)) + 0.42, z); } const w = new THREE.Mesh(pg, keep(new THREE.MeshLambertMaterial({ color: 0x6d8f96, transparent: true, opacity: 0.72 }))); w.name = "field-stream"; root.add(w); }

    const walls = P ? WAR.ancWalls.build(P, { root, h, rnd, keep, look, inst }) : null;

    // ---- the sky: one dome, the low sun burnt into its haze
    const sa = rnd() * TAU, sun = { x: Math.sin(sa), z: Math.cos(sa) }, el = 0.36 + rnd() * 0.22;
    const sg2 = keep(new THREE.SphereGeometry(900, 40, 20)), SP = sg2.attributes.position, sc2 = [], up = new THREE.Color(K.sky), hz2 = new THREE.Color(K.haze), hot = new THREE.Color(0xfff2cf), S3 = new THREE.Vector3(sun.x * Math.cos(el), Math.sin(el), sun.z * Math.cos(el));
    for (let i = 0; i < SP.count; i++) { pt.fromBufferAttribute(SP, i).normalize(); c.copy(hz2).lerp(up, sm(0.0, 0.55, pt.y)); const d = Math.max(0, pt.dot(S3)); c.lerp(hot, Math.pow(d, 7) * 0.45 + Math.pow(d, 90) * 0.9); sc2.push(c.r, c.g, c.b); }
    sg2.setAttribute("color", new THREE.Float32BufferAttribute(sc2, 3));
    const dome = new THREE.Mesh(sg2, keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))); dome.renderOrder = -100; dome.frustumCulled = false; dome.name = "field-sky"; root.add(dome);

    CBZ.scene.add(root);
    // the page's one sun and one sky light, lent for as long as this field stands
    const mc = CBZ.micro || {}, L = mc.sun, HL = mc.hemiLight, was = { fog: CBZ.scene.fog, bg: CBZ.scene.background, dome: mc.skyDome && mc.skyDome.visible };
    if (L) { was.sun = { p: L.position.clone(), t: L.target && L.target.position.clone(), c: L.color.clone(), i: L.intensity, s: L.castShadow }; L.position.set(S3.x * 200, S3.y * 200, S3.z * 200); if (L.target) { L.target.position.set(0, 0, 0); L.target.updateMatrixWorld(); } L.color.setHex(0xffe6bd); L.intensity = 1.02; L.castShadow = false; }
    if (HL) { was.hemi = { c: HL.color.clone(), g: HL.groundColor && HL.groundColor.clone(), i: HL.intensity }; HL.color.setHex(0xcfe0ee); if (HL.groundColor) HL.groundColor.copy(cA).multiplyScalar(0.75); HL.intensity = 0.72; }
    if (mc.skyDome) mc.skyDome.visible = false;
    CBZ.scene.background = null; CBZ.scene.fog = new THREE.Fog(K.haze, 120, 620);
    const gc = cA.clone().multiplyScalar(0.75), hazeC = new THREE.Color(K.haze);
    return {
      // the page writes its own noon back into its lights every frame (core/microboot.js, order 9): this puts ours over it
      light() { if (L) L.intensity = 1.02; if (HL) { HL.color.setHex(0xcfe0ee); if (HL.groundColor) HL.groundColor.copy(gc); HL.intensity = 0.72; } if (CBZ.scene.fog) CBZ.scene.fog.color.copy(hazeC); },
      wall: P, step(dt, gate) { if (walls) walls.step(dt, gate); },
      h, rough, sun, sunEl: el, dust: K.dust, R, root, river: o.river ? rAt : null, broken: { x: bx, z: bz, r: br },
      dispose() {
        CBZ.scene.remove(root); for (const x of own) if (x && x.dispose) x.dispose();
        CBZ.scene.fog = was.fog; CBZ.scene.background = was.bg; if (mc.skyDome && was.dome != null) mc.skyDome.visible = was.dome;
        if (L && was.sun) { L.position.copy(was.sun.p); if (L.target && was.sun.t) { L.target.position.copy(was.sun.t); L.target.updateMatrixWorld(); } L.color.copy(was.sun.c); L.intensity = was.sun.i; L.castShadow = was.sun.s; }
        if (HL && was.hemi) { HL.color.copy(was.hemi.c); if (HL.groundColor && was.hemi.g) HL.groundColor.copy(was.hemi.g); HL.intensity = was.hemi.i; }
      },
    };
  };
})();
