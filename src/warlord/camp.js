/* ============================================================
   warlord/camp.js — THE HALT FOR THE NIGHT (W.camp)

   Dusk used to be a tint. Now a column stops, and stopping is work: bundles
   come off the camels, canvas goes flat on the sand, four pegs are hammered
   in, two men walk the pole up. Fires are laid, blown on, lit. The animals are
   roped to a line and rubbed down. Men queue at a pot, eat, throw dice, sing if
   they are the kind of army that sings, and go to bed two to a tent while
   others walk the ring with rifles. In the morning it all comes down again.

   IT IS LOAD BEARING. A wounded man heals in a night's camp and not on the
   march (army.js asks W.camp.rested()). An army that has not slept drags its
   feet and says so. A sentry sees what is coming at night long before you do.

   EVERY PARTY ON THE ISLAND DOES THE SAME (C.halt): after dark the caravans
   and the warlords' columns stop, light fires and lie down. A light on the sand
   is somebody; how many lights is how many men.

   HOW IT IS BUILT. The camp is a plan (where each tent, fire and post goes) and
   a list of units of work. A free man takes the nearest unit nobody has: carry,
   peg, peg, peg, peg, raise. Five men put up two tents slowly and sixty put up
   fourteen fast, out of the same rule. Bodies and postures are cast.js's.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const S = W.state, TAU = Math.PI * 2, clamp = W.clamp, lerp = W.lerp;
  const K = W.camp = {};
  const smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const pick = function (a) { return a[(Math.random() * a.length) | 0]; };
  let ctx = null, C = null, X = null, M = null, P = null;
  const gy = function (x, z) { const D = W.desert; return D.renderHeightAt ? D.renderHeightAt(x, z) : D.heightAt(x, z); };
  const now = function () { return S.day * 24 + (S.hour < 6 ? S.hour + 24 : S.hour); };   // the day turns at six
  const evening = function () { return S.hour > 16.5 || S.hour < 4.6; };
  const dark = function () { return S.hour > 19.6 || S.hour < 5.4; };
  const bedtime = function () { return S.hour > 22.2 || S.hour < 5.2; };

  let cp = null;                 // the camp you are in
  const old = [];                // what a camp leaves behind: ash, until you are gone
  let restedDay = -9, sleptH = 0;

  K.on = function () { return !!cp; };
  K.phase = function () { return cp ? cp.phase : null; };
  K.pace = function () { return cp && cp.phase === "strike" && cp.t > 7 ? 1 : 0.19; };
  /* a man is on his feet again after a night on his back, not after a midnight */
  K.rested = function () { return sleptH >= 3 || (W.outpost && W.outpost.current && !!W.outpost.current()); };
  K.here = function () { return cp ? { x: cp.x, z: cp.z, yaw: cp.yaw, table: cp.table, fires: cp.fires, R: cp.R, phase: cp.phase, t: cp.t } : null; };

  /* ============================================================ THE GROUND */
  function flat(x, z, r) {
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < 9; i++) { const a = i / 8 * TAU, q = i ? r : 0, y = W.desert.heightAt(x + Math.cos(a) * q, z + Math.sin(a) * q); if (y < lo) lo = y; if (y > hi) hi = y; }
    return hi - lo;
  }
  function radius() { return 13 + Math.sqrt(S.army.length + 1) * 1.55; }
  K.can = function () {
    if (cp || W.phase() !== "campaign" || C.speed() > 0.35 || (ctx.verbsOpen && ctx.verbsOpen())) return false;
    if (W.outpost && W.outpost.nearest && W.outpost.nearest(S.you.x, S.you.z, 78)) return false;
    for (let i = 0; i < S.bands.length; i++) { const b = S.bands[i]; if (b.mood === "hunt" && Math.hypot(b.x - S.you.x, b.z - S.you.z) < 420) return false; }
    if (flat(S.you.x, S.you.z, radius() * 0.8) > radius() * 0.26) return false;
    return true;
  };
  // the men want one: it is late, somebody is hurt, nobody has slept, or the sky is brown
  function wanted() {
    if (evening()) return true;
    if (W.air && (W.air.storm() > 0.25)) return true;
    if (K.tired() > 17) return true;
    for (let i = 0; i < S.army.length; i++) if (S.army[i].wounded) return true;
    return false;
  }
  K.tired = function () { const f = S.flags.march; return f && f.tired || 0; };

  /* ============================================================ THE PLAN
     Everything faces the middle: fires in a ring, tents outside them with their
     doors to the light, yours at the head of it with a table under an awning,
     the animals downwind on a rope, the hurt on mats by the first fire. */
  const _w = { x: 0, z: 0 };
  function at(r, f) { const c = Math.cos(cp.yaw), s = Math.sin(cp.yaw); return { x: cp.x + r * c + f * s, z: cp.z - r * s + f * c }; }
  function toward(x, z, tx, tz) { return Math.atan2(tx - x, tz - z); }
  function plan() {
    const n = S.army.length, seed = (S.seed | 0) % 9973 + S.day * 31;
    const F = n < 1 ? 1 : clamp(Math.ceil(n / 9), 1, 6), T = n < 2 ? 0 : clamp(Math.ceil(n / 3.2), 1, 14);
    cp.fires = []; cp.tents = [];
    const Rf = F === 1 ? 0 : 4.4 + F * 1.25;
    for (let i = 0; i < F; i++) {
      const a = i / F * TAU + 0.55, p = !n ? at(0, 1.35) : F === 1 ? at(0, 2.5) : at(Math.sin(a) * Rf, Math.cos(a) * Rf);
      const f = { i: i, x: p.x, z: p.z, seats: [], line: [], k: 0, lit: 0, pot: i < 2 && n >= 3, seed: seed + i };
      const N = 8;
      for (let k = 0; k < N * 2; k++) {
        const b = (k % N) / N * TAU + (k >= N ? Math.PI / N : 0) + (W.hash01(i, k, seed) - 0.5) * 0.24, r = k >= N ? 3.55 : 2.15 + W.hash01(k, i, 41) * 0.35;
        const x = f.x + Math.sin(b) * r, z = f.z + Math.cos(b) * r;
        f.seats.push({ x: x, z: z, yaw: toward(x, z, f.x, f.z), who: null, k: k });
      }
      cp.fires.push(f);
    }
    const Rt = Rf + 8.6;
    // the tents take the back two thirds of the ring; the front is left open for the road
    for (let i = 0; i < T; i++) {
      const a = Math.PI + (T === 1 ? 0.7 : (i + 0.5) / T * 4.6 - 2.3 + (i >= T / 2 ? 0.2 : -0.2)), rr = Rt + (W.hash01(i, 7, seed) - 0.5) * 1.6;
      const p = at(Math.sin(a) * rr, Math.cos(a) * rr);
      cp.tents.push({ i: i, x: p.x, z: p.z, yaw: toward(p.x, p.z, cp.x, cp.z) + (W.hash01(i, 9, seed) - 0.5) * 0.2, s: 1, c: 0, k: 0, st: 0, pegs: 0, busy: [], beds: [null, null], tint: W.hash01(i, 3, seed) });
    }
    if (n >= 6) {
      const p = at(0, -(Rt + 1.5));
      cp.tents.push({ i: T, x: p.x, z: p.z, yaw: cp.yaw, s: 1.5, c: 0, k: 0, st: 0, pegs: 0, busy: [], beds: null, tint: 0.95, big: 1 });
      const q = at(0, -(Rt - 3.4));
      cp.table = { x: q.x, z: q.z, yaw: cp.yaw };
    }
    const q = at(Rt + 7, 1), v = at(-(Rf + 3.4), -2.5), b = at(Rt + 3.4, -4.5);
    cp.picket = { x: q.x, z: q.z, yaw: cp.yaw, len: 0, up: 0 };
    cp.sick = { x: v.x, z: v.z };
    cp.pile = { x: b.x, z: b.z };
    cp.R = Rt + 4;
    cp.posts = [];
    const G = n < 3 ? 0 : clamp(Math.ceil(n / 10), 1, 6);
    for (let i = 0; i < G; i++) {
      const a = (i + 0.35) / G * TAU, r = cp.R + 11, p1 = at(Math.sin(a - 0.3) * r, Math.cos(a - 0.3) * r), p2 = at(Math.sin(a + 0.3) * r, Math.cos(a + 0.3) * r);
      cp.posts.push({ a: p1, b: p2, out: Math.atan2(p1.x + p2.x - 2 * cp.x, p1.z + p2.z - 2 * cp.z), who: null });
    }
    for (let i = 0; i < cp.fires.length; i++) X.block("camp", cp.fires[i].x, cp.fires[i].z, 1.15);
    if (cp.table) X.block("camp", cp.table.x, cp.table.z, 1.0);
  }

  /* ============================================================ WHAT STANDS THERE */
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function put(im, i, x, y, z, ry, sx, sy, sz, rx, rz) { im.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0, "YXZ")), _s.set(sx, sy, sz))); }
  function build() {
    const g = cp.g = new THREE.Group(); g.name = "warlordCamp";
    CBZ.scene.add(g);
    if (cp.tents.length) {
      cp.canvas = P.tents(cp.tents.map(function (t) { return { x: t.x, y: 0, z: t.z, yaw: t.yaw, s: 0.001, tint: t.tint }; }));
      cp.canvas.frustumCulled = false; g.add(cp.canvas);
      const beds = P.tentBeds(cp.tents.map(function (t) { return { x: t.x, y: gy(t.x, t.z), z: t.z, yaw: t.yaw, s: t.big ? 1.15 : 1 }; }));
      cp.beds = beds.children.map(function (im) { const keep = im.instanceMatrix.array.slice(); for (let i = 0; i < im.count; i++) im.setMatrixAt(i, ZERO); im.frustumCulled = false; return { im: im, keep: keep }; });
      g.add(beds);
      cp.pegsM = new THREE.InstancedMesh(pegGeo(), P.mat("post"), cp.tents.length * 4);
      for (let i = 0; i < cp.pegsM.count; i++) cp.pegsM.setMatrixAt(i, ZERO);
      cp.pegsM.frustumCulled = false; g.add(cp.pegsM);
      // rolled canvas: what a tent is before and after it is a tent
      cp.rolls = new THREE.InstancedMesh(P.pillowGeo(0.95, 0.3, 0.32), P.mat("canvas"), cp.tents.length);
      cp.rolls.castShadow = true; cp.rolls.frustumCulled = false; g.add(cp.rolls);
      for (let i = 0; i < cp.tents.length; i++) setTent(cp.tents[i]);
      for (let i = 0; i < cp.tents.length; i++) pileRoll(i, true);
      cp.rolls.instanceMatrix.needsUpdate = true;
    }
    if (cp.table) buildTable();
    buildPicket();
  }
  let _peg = null;
  function pegGeo() { if (!_peg) { _peg = new THREE.CylinderGeometry(0.02, 0.014, 0.3, 5); _peg.translate(0, 0.1, 0); } return _peg; }
  const CORNER = [[-1.25, -1.8], [1.25, -1.8], [1.25, 1.8], [-1.25, 1.8]];
  function inTent(t, lx, lz) { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); _w.x = t.x + lx * c * t.s + lz * s * t.s; _w.z = t.z - lx * s * t.s + lz * c * t.s; return _w; }
  function pileRoll(i, on) {
    const k = i % 5, l = (i / 5) | 0, x = cp.pile.x + (k - 2) * 0.36, z = cp.pile.z + (l & 1) * 0.1;
    if (on) put(cp.rolls, i, x, gy(cp.pile.x, cp.pile.z) + 0.16 + l * 0.27, z, 1.35, 1, 1, 1); else cp.rolls.setMatrixAt(i, ZERO);
    cp.rolls.instanceMatrix.needsUpdate = true;
  }
  /* CANVAS, FLAT TO STANDING: spread wide on the sand (c), then the ridge comes
     up and the sides come in (k), and it shakes itself out as it arrives. */
  function setTent(t) {
    const k = smooth(t.k), y = gy(t.x, t.z), wob = t.k > 0.02 && t.k < 1 ? Math.sin(cp.t * 9 + t.i) * 0.03 : 0;
    if (t.c <= 0) cp.canvas.setMatrixAt(t.i, ZERO);
    else put(cp.canvas, t.i, t.x, y - 0.02, t.z, t.yaw, t.s * lerp(0.4, lerp(1.42, 1, k), smooth(t.c)), t.s * lerp(0.035, 1, k) * (1 + wob), t.s * lerp(1.06, 1, k) * smooth(t.c), wob * 0.5, wob);
    cp.canvas.instanceMatrix.needsUpdate = true;
    for (let p = 0; p < 4; p++) {
      const on = t.pegs > p && t.c > 0;
      if (on) { const w = inTent(t, CORNER[p][0], CORNER[p][1]); put(cp.pegsM, t.i * 4 + p, w.x, gy(w.x, w.z), w.z, t.yaw, 1, 1, 1, CORNER[p][1] > 0 ? 0.35 : -0.35, CORNER[p][0] > 0 ? -0.35 : 0.35); }
      else cp.pegsM.setMatrixAt(t.i * 4 + p, ZERO);
    }
    cp.pegsM.instanceMatrix.needsUpdate = true;
  }
  function setBeds(t, on) {
    for (let b = 0; b < cp.beds.length; b++) {
      const B = cp.beds[b], a = B.im.instanceMatrix.array;
      for (let k = 0; k < 2; k++) { const o = (t.i * 2 + k) * 16; for (let j = 0; j < 16; j++) a[o + j] = on ? B.keep[o + j] : (j === 15 ? 1 : 0); }
      B.im.instanceMatrix.needsUpdate = true;
    }
  }
  function mesh(g, geom, mat, x, y, z, rx, ry, rz) { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; }
  let _box = null, _rod = null, mapMat = null;
  function box(g, w, h, d, mat, x, y, z, rx, ry, rz) { if (!_box) _box = new THREE.BoxGeometry(1, 1, 1); const m = mesh(g, _box, P.mat(mat), x, y, z, rx, ry, rz); m.scale.set(w, h, d); return m; }
  function rod(g, r, l, mat, x, y, z, rx, ry, rz) { if (!_rod) _rod = new THREE.CylinderGeometry(1, 1, 1, 7); const m = mesh(g, _rod, P.mat(mat), x, y, z, rx, ry, rz); m.scale.set(r, l, r); return m; }
  /* THE TABLE: a door on two trestles, and on it the island, the real one. */
  function buildTable() {
    const t = cp.table, g = new THREE.Group();
    box(g, 1.7, 0.05, 1.0, "wood", 0, 0.86, 0);
    for (let s = -1; s <= 1; s += 2) for (let q = -1; q <= 1; q += 2) rod(g, 0.026, 0.95, "woodDark", s * 0.62, 0.43, q * 0.2, q * 0.34);
    if (!mapMat && W.desert.mapTexture) {
      let tex = null;
      try { const c = W.desert.mapTexture(256); tex = c && c.isTexture ? c : new THREE.CanvasTexture(c); } catch (e) {}
      mapMat = new THREE.MeshLambertMaterial({ map: tex, color: 0xf2e2c0 });
    }
    if (mapMat) { const m = mesh(g, _mapGeo || (_mapGeo = new THREE.PlaneGeometry(0.92, 0.86)), mapMat, 0, 0.889, 0.02, -Math.PI / 2, 0, Math.PI); m.castShadow = false; }
    for (let i = 0; i < 4; i++) mesh(g, _stone || (_stone = new THREE.IcosahedronGeometry(0.05, 0)), P.mat("rockDark"), (i & 1 ? 1 : -1) * 0.44, 0.91, (i & 2 ? 1 : -1) * 0.4 + 0.02, i, i * 2, 0);
    if (P.canopy) { const c = P.canopy({ w: 4.6, d: 3.6, h: 2.6, sag: 0.45, seed: cp.seed }); c.position.z = 0; g.add(c); }
    const b = P.banner(youColour(), { h: 6, seed: cp.seed }); b.position.set(3.1, 0, 1.2); g.add(b);
    g.position.set(t.x, gy(t.x, t.z), t.z); g.rotation.y = t.yaw; g.visible = false;
    cp.g.add(g); cp.tableG = g;
  }
  let _mapGeo = null, _stone = null;
  function youColour() { return W.territory && W.territory.colourOf ? W.territory.colourOf("you") : 0xff8a3d; }
  function buildPicket() {
    const g = new THREE.Group(), n = animals(), len = cp.picket.len = Math.max(3, n * 1.5);
    if (!n) return;
    for (let s = -1; s <= 1; s += 2) rod(g, 0.045, 1.5, "post", 0, 0.7, s * len / 2, s * 0.08);
    const r = rod(g, 0.013, len, "rope", 0, 1.3, 0, Math.PI / 2); r.castShadow = false;
    g.position.set(cp.picket.x, gy(cp.picket.x, cp.picket.z), cp.picket.z); g.rotation.y = cp.picket.yaw; g.visible = false;
    cp.g.add(g); cp.picketG = g;
  }
  function animals() { let n = M.camels(); for (let i = 0; i < S.army.length && i < 60; i++) if (S.army[i].mount) n++; if (S.you.mount) n++; return Math.min(18, n); }
  function buildFire(f) {
    f.g = P.fire({ seed: f.seed, r: 0.72, smokeH: 8 });
    f.g.position.set(f.x, gy(f.x, f.z), f.z); f.g.scale.setScalar(0.01);
    f.g.userData.live.visible = false;
    cp.g.add(f.g);
  }
  function buildPot(f) {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.3; rod(g, 0.02, 1.75, "post", Math.sin(a) * 0.36, 0.8, Math.cos(a) * 0.36, Math.cos(a) * -0.42, 0, Math.sin(a) * 0.42); }
    if (!_pot) _pot = new THREE.LatheGeometry([[0, -0.2], [0.17, -0.18], [0.27, -0.04], [0.25, 0.12], [0.28, 0.15], [0.24, 0.15], [0.22, 0.1], [0, 0.08]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 14);
    mesh(g, _pot, P.mat("metalDark"), 0, 0.72, 0);
    rod(g, 0.006, 0.7, "metalDark", 0, 1.2, 0);
    g.position.set(f.x, gy(f.x, f.z), f.z); cp.g.add(g); f.potG = g;
  }
  let _pot = null, _mat = null;
  function buildMats(n) {
    const im = new THREE.InstancedMesh(_mat || (_mat = P.pillowGeo(0.8, 0.09, 2.0)), P.mat("canvasDark"), n);
    cp.mats = [];
    for (let i = 0; i < n; i++) {
      const c = Math.cos(cp.yaw), s = Math.sin(cp.yaw), x = cp.sick.x + (i % 4) * -1.35 * c - ((i / 4) | 0) * 2.6 * s, z = cp.sick.z + (i % 4) * 1.35 * s - ((i / 4) | 0) * 2.6 * c;
      put(im, i, x, gy(x, z) + 0.05, z, cp.yaw, 1, 1, 1);
      cp.mats.push({ x: x, z: z, yaw: cp.yaw, who: null });
    }
    im.instanceMatrix.needsUpdate = true; im.receiveShadow = true; im.frustumCulled = false; cp.g.add(im); cp.matsM = im;
  }

  /* ============================================================ THE LIGHT OF IT
     Every fire on the island that is burning tonight, in one buffer: a warm
     breath in the air up close, and past half a mile a point you can ride for. */
  const LN = 72;
  let glow = null, gN = 0;
  function makeGlow() {
    const g = new THREE.BufferGeometry();
    glow = { pos: new Float32Array(LN * 3), a: new Float32Array(LN * 2) };
    g.setAttribute("position", new THREE.BufferAttribute(glow.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aL", new THREE.BufferAttribute(glow.a, 2).setUsage(THREE.DynamicDrawUsage));
    glow.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPx: { value: 700 }, uT: { value: 0 }, uR: { value: 1 } },
      vertexShader: "attribute vec2 aL; uniform float uPx; uniform float uT; uniform float uR; varying float vK; varying float vF;\n" +
        "void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = max(1.0, -mv.z); mv.z += 1.2; float fl = 0.86 + 0.14 * sin(uT * 9.0 + position.x) * sin(uT * 5.3 + position.z);\n" +
        "vF = smoothstep(160.0, 700.0, d); vK = aL.y * fl; gl_PointSize = max(4.5 * uR * smoothstep(9000.0, 5200.0, d), min(520.0, aL.x * uPx / d)); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "precision mediump float; varying float vK; varying float vF; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float soft = exp(-r * r * 4.2) * (1.0 - smoothstep(0.8, 1.0, r)); float hard = 1.0 - smoothstep(0.25, 0.9, r); gl_FragColor = vec4(mix(vec3(0.5, 0.19, 0.05) * soft * 0.55, vec3(1.0, 0.46, 0.14) * hard, vF) * vK, 1.0); }",
    }));
    glow.mesh.frustumCulled = false; glow.mesh.renderOrder = 8; glow.mesh.name = "warlordFires";
    CBZ.scene.add(glow.mesh);
  }
  function light(x, y, z, size, k) { if (gN >= LN) return; glow.pos[gN * 3] = x; glow.pos[gN * 3 + 1] = y; glow.pos[gN * 3 + 2] = z; glow.a[gN * 2] = size; glow.a[gN * 2 + 1] = k; gN++; }
  const nightK = function () { const h = S.hour; return h > 12 ? smooth((h - 18.4) / 1.6) : 1 - smooth((h - 4.9) / 1.3); };
  function stepGlow(dt) {
    if (!glow) makeGlow();
    gN = 0;
    const n = nightK();
    if (cp) for (let i = 0; i < cp.fires.length; i++) { const f = cp.fires[i]; if (f.lit > 0) light(f.x, f.y + 0.55, f.z, 7.5, f.lit * (0.12 + 0.88 * n)); }
    if (n > 0.02) for (let i = 0; i < S.bands.length && gN < LN; i++) {
      const b = S.bands[i];
      if (!b._camp && !(b.halted && b.spd === 0)) continue;
      const d = Math.hypot(b.x - S.you.x, b.z - S.you.z);
      if (d > 7000) continue;
      const c = b._camp, g = c && c.g;
      if (g) { for (let k = 0; k < c.fires.length; k++) light(c.fires[k].x, c.y + 0.6, c.fires[k].z, 7, n * c.k); }
      else light(b.x, W.desert.heightAt(b.x, b.z) + 1, b.z, 8, n);
    }
    const g = glow.mesh.geometry, U = glow.mesh.material.uniforms, cam = CBZ.camera;
    g.setDrawRange(0, gN); g.attributes.position.needsUpdate = g.attributes.aL.needsUpdate = true;
    const pr = CBZ.renderer && CBZ.renderer.getPixelRatio ? CBZ.renderer.getPixelRatio() : 1;
    U.uPx.value = window.innerHeight * pr / (2 * Math.tan((cam.fov || 60) * Math.PI / 360)); U.uR.value = pr; U.uT.value += dt;
    glow.mesh.visible = gN > 0;
  }

  /* ============================================================ UNITS OF WORK */
  const free = function (a) { return !a.q && !a.hold && !a.role; };
  function nearestFree(x, z, ok) {
    let best = null, bd = 1e9;
    for (let i = 0; i < cp.men.length; i++) { const a = cp.men[i]; if (a.out || !free(a) || a.limp || (ok && !ok(a))) continue; const d = (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z); if (d < bd) { bd = d; best = a; } }
    return best;
  }
  function pegStep(t, p) {
    const w = inTent(t, CORNER[p][0] * 1.16, CORNER[p][1] * 1.1), x = w.x, z = w.z, k = inTent(t, CORNER[p][0], CORNER[p][1]), kx = k.x, kz = k.z;
    return { x: x, z: z, yaw: toward(x, z, kx, kz), act: "hammer", secs: 2.7, pace: 1.7, beat: function (a) { X.snd("peg", a.x, a.z); if (t.pegs <= p) { t.pegs = Math.max(t.pegs, p + 1); setTent(t); } } };
  }
  /* what is there to do on this tent, and how many hands can do it at once */
  function pitchUnit(t) {
    if (t.st === 0) return t.busy.length ? null : "carry";
    if (t.st === 1) return t.busy.length >= 2 || t.next >= 4 ? null : "peg";
    if (t.st === 2) return t.busy.length >= 2 ? null : t.lift ? "haul" : "raise";
    return null;
  }
  function begin(a, t, u) {
    t.busy.push(a);
    const over = function () { const i = t.busy.indexOf(a); if (i >= 0) t.busy.splice(i, 1); };
    if (u === "carry") {
      const back = inTent(t, 0, -0.6), bx = back.x, bz = back.z;
      X.run(a, [
        { x: cp.pile.x + (Math.random() - 0.5) * 1.6, z: cp.pile.z + 0.9, yaw: Math.PI, act: "kneel", secs: 0.5, pace: 2.0, end: function () { pileRoll(t.i, false); } },
        { x: bx, z: bz, yaw: t.yaw, as: "carry", act: "kneel", secs: 0.5, pace: 1.5, start: function () { X.snd("drop", bx, bz); }, end: function () { t.spread = 1; X.snd("cloth", bx, bz); } },
        { act: "haul", secs: 1.3 },
      ], function () { t.st = 1; t.next = 0; over(); });
    } else if (u === "peg") {
      const p = t.next++;
      X.run(a, [pegStep(t, p)], function () { t.done = (t.done || 0) + 1; if (t.done >= 4) t.st = 2; over(); });
    } else if (u === "raise") {
      t.lift = a;
      const w = inTent(t, 0, 1.95), fx = w.x, fz = w.z;
      X.run(a, [{ x: fx, z: fz, yaw: t.yaw + Math.PI, act: "raise", secs: 0.8, pace: 1.8, tick: function (q) { q.k = t.k; } }, { act: "raise", until: function () { return t.k >= 1; }, start: function () { t.rise = 1; X.snd("cloth", t.x, t.z); }, tick: function (q) { q.k = t.k; } }],
        function (q) { q.k = 0; t.st = 3; t.lift = null; setBeds(t, true); if (t.big && cp.tableG) { cp.tableG.visible = true; X.snd("cloth", cp.table.x, cp.table.z); } over(); });
    } else {
      const w = inTent(t, 0, -3.1), hx = w.x, hz = w.z;
      X.run(a, [{ x: hx, z: hz, yaw: t.yaw, act: "haul", secs: 0.4, pace: 1.8, until: function () { return t.k >= 1 || t.st !== 2; } }], over);
    }
  }
  function strikeUnit(t) { return t.busy.length ? null : t.st === 3 ? "down" : null; }
  function beginDown(a, t) {
    t.busy.push(a); t.st = 4;
    const w = inTent(t, 0, 2.0), x = w.x, z = w.z;
    X.run(a, [
      { x: x, z: z, yaw: t.yaw + Math.PI, act: "haul", secs: 0.4, pace: 2.4, start: function () { setBeds(t, false); }, end: function () { t.fall = 1; X.snd("cloth", t.x, t.z); } },
      { act: "haul", until: function () { return t.k <= 0; } },
      { act: "kneel", secs: 1.1, start: function () { t.roll = 1; if (t.big && cp.tableG) cp.tableG.visible = false; }, until: function () { return t.c <= 0; } },
      { x: cp.pile.x + (Math.random() - 0.5) * 1.6, z: cp.pile.z + 0.9, yaw: Math.PI, as: "carry", act: "kneel", secs: 0.4, pace: 2.3, end: function () { pileRoll(t.i, true); X.snd("drop", a.x, a.z); } },
    ], function () { t.st = 5; t.busy.length = 0; });
  }
  function stepTents(dt) {
    for (let i = 0; i < cp.tents.length; i++) {
      const t = cp.tents[i]; let d = false;
      if (t.spread && t.c < 1) { t.c = Math.min(1, t.c + dt / 1.1); d = true; }
      if (t.rise && t.k < 1) { t.k = Math.min(1, t.k + dt / (t.busy.length > 1 ? 2.2 : 3.4)); d = true; if (t.k >= 1) t.rise = 0; }
      if (t.fall && t.k > 0) { t.rise = 0; t.k = Math.max(0, t.k - dt / 1.1); d = true; if (t.k <= 0) { t.fall = 0; X.snd("drop", t.x, t.z); } }
      if (t.roll && t.c > 0) { t.spread = 0; t.pegs = 0; t.c = Math.max(0, t.c - dt / 1.2); d = true; }
      if (d) setTent(t);
    }
  }
  function fireJob(a, f) {
    a.role = "fire";
    const q = Math.random() * TAU, x = f.x + Math.sin(q) * 1.25, z = f.z + Math.cos(q) * 1.25;
    X.run(a, [
      { x: cp.pile.x - 1.4, z: cp.pile.z + 0.6, act: "kneel", secs: 0.5, pace: 2 },
      { x: x, z: z, yaw: toward(x, z, f.x, f.z), as: "lug", act: "kneel", secs: 2.4, pace: 1.5, start: function () { if (!f.g) buildFire(f); X.snd("drop", f.x, f.z); }, tick: function (m, dt) { f.k = Math.min(1, f.k + dt / 2); f.g.scale.setScalar(Math.max(0.01, smooth(f.k))); } },
      { act: "blow", secs: 3.2, end: function () { f.lit = 0.05; f.g.userData.live.visible = true; X.snd("lit", f.x, f.z); if (f.pot && !f.potG) buildPot(f); } },
    ], function () { a.role = null; if (f.pot) cook(a, f); });
  }
  function cook(a, f) {
    a.role = "cook"; f.cook = a;
    const b = cp.yaw + Math.PI * 0.5 + f.i, x = f.x + Math.sin(b) * 0.95, z = f.z + Math.cos(b) * 0.95;
    X.go(a, x, z, { yaw: toward(x, z, f.x, f.z), then: "stir" });
    f.serve = { x: f.x + Math.sin(b + 1.1) * 1.35, z: f.z + Math.cos(b + 1.1) * 1.35, dx: Math.sin(b + 1.1), dz: Math.cos(b + 1.1) };
  }
  /* THE ROPE: the led camels first, then the riding animals, noses to the line. */
  function herd() {
    cp.beasts = [];
    const n = animals(), c = Math.cos(cp.picket.yaw), s = Math.sin(cp.picket.yaw), L = [];
    for (let i = 0; i < M.camels(); i++) { const b = M.bagAt(i) || { x: S.you.x, z: S.you.z, yaw: S.you.yaw }; L.push({ key: "bag" + i, kind: "camel:led", x: b.x, z: b.z, yaw: b.yaw, bag: i }); }
    if (S.you.mount) L.push({ key: "you", kind: S.you.mount + ":bare", x: S.you.x, z: S.you.z, yaw: S.you.yaw });
    for (let i = 0; i < S.army.length && i < 60; i++) { const m = S.army[i]; if (!m.mount) continue; const p = M.where(m.id) || S.you; L.push({ key: "ma" + m.id, kind: m.mount + ":bare", x: p.x, z: p.z, yaw: p.yaw || S.you.yaw }); }
    for (let i = 0; i < n && i < L.length; i++) {
      const b = L[i], o = (i - (n - 1) / 2) * 1.5, side = i & 1 ? 1 : -1;
      b.tx = cp.picket.x + o * s + side * 2.1 * c; b.tz = cp.picket.z + o * c - side * 2.1 * s; b.ty = Math.atan2(-side * c, side * s);
      b.spd = 0; b.wait = i * 0.6; cp.beasts.push(b);
    }
  }
  function stepHerd(dt) {
    for (let i = 0; i < cp.beasts.length; i++) {
      const b = cp.beasts[i];
      if (b.wait > 0) b.wait -= dt;
      else {
        const dx = b.tx - b.x, dz = b.tz - b.z, d = Math.hypot(dx, dz);
        const want = d > 0.3 ? Math.atan2(dx, dz) : b.ty;
        let q = want - b.yaw; while (q > Math.PI) q -= TAU; while (q < -Math.PI) q += TAU;
        b.yaw += clamp(q, -dt * 1.6, dt * 1.6);
        const v = d > 0.3 ? Math.min(1.7, d * 0.8 + 0.3) * (Math.abs(q) > 1 ? 0.25 : 1) : 0;
        b.x += dx / (d || 1) * Math.min(d, v * dt); b.z += dz / (d || 1) * Math.min(d, v * dt);
        if (d <= 0.3 && !b.home) { b.home = 1; if (cp.picketG) cp.picketG.visible = true; if (b.kind.indexOf("camel") === 0 && Math.random() < 0.5) X.snd("camel", b.x, b.z); }
      }
      C.beast(b.key, b.kind, b.x, b.z, b.yaw);
    }
  }
  function groom(a) {
    const b = cp.beasts[(Math.random() * cp.beasts.length) | 0];
    if (!b || !b.home || b.kind.indexOf("technical") === 0) return false;
    const s = Math.random() < 0.5 ? 1 : -1, x = b.x + Math.cos(b.yaw) * 0.95 * s, z = b.z - Math.sin(b.yaw) * 0.95 * s;
    X.run(a, [{ x: x, z: z, yaw: toward(x, z, b.x, b.z), act: "groom", secs: 9 + Math.random() * 14 }]);
    return true;
  }

  /* ============================================================ THE WATCH
     Out and back along his own piece of the ring, a stop at each end with his
     back to the light. Relieved at one in the morning. */
  function post(a, p) {
    a.role = "watch"; p.who = a; a.post = p;
    const leg = function () {
      if (a.out || a.role !== "watch") return;
      X.run(a, [
        { x: p.a.x, z: p.a.z, yaw: p.out - 0.3, as: "guard", act: "guard", secs: 5 + Math.random() * 6, pace: 1.15 },
        { x: p.b.x, z: p.b.z, yaw: p.out + 0.3, as: "guard", act: "guard", secs: 5 + Math.random() * 6, pace: 1.15 },
      ], leg);
    };
    leg();
  }
  function relieve() {
    cp.relieved = 1;
    for (let i = 0; i < cp.posts.length; i++) {
      const p = cp.posts[i], was = p.who;
      const a = cp.men.find(function (q) { return !q.out && !q.role && !q.hold && !q.limp && q.act === "lie" && q !== was; });
      if (!a) return;
      leaveBed(a);
      X.run(a, [{ act: "stretch", secs: 2.4 }], function () { post(a, p); });
      if (was) { was.role = null; was.post = null; X.free(was); X.say(was, pick(["All yours.", "Quiet out there.", "Something moved by the ridge. A fox."])); toBed(was); }
    }
  }
  /* WHAT THE WATCH SEES. A band that is hunting you, coming in the dark: the
     shout goes up and the camp gets on its feet with rifles, facing it. */
  function watchOut() {
    if (cp.alarm) {
      const b = cp.alarm;
      if (S.bands.indexOf(b) < 0 || Math.hypot(b.x - cp.x, b.z - cp.z) > 520 || b.mood !== "hunt") { cp.alarm = null; cp.men.forEach(function (a) { if (a.role === "stand") { a.role = null; X.free(a); } }); const w = cp.posts[0] && cp.posts[0].who; if (w) X.say(w, "They have gone. Back to sleep.", { important: true }); }
      return;
    }
    if (!cp.posts.length) return;
    const R = 330 * (1 - 0.6 * (W.air ? W.air.storm() : 0));
    for (let i = 0; i < S.bands.length; i++) {
      const b = S.bands[i];
      if (b.mood !== "hunt" || b.held) continue;
      const d = Math.hypot(b.x - cp.x, b.z - cp.z);
      if (d > R) continue;
      cp.alarm = b; cp.sleep = 0; C.hourRate = 1; standUp();
      let w = null, bd = 1e9;
      for (let k = 0; k < cp.posts.length; k++) { const p = cp.posts[k]; if (!p.who) continue; const e = Math.hypot(p.who.x - b.x, p.who.z - b.z); if (e < bd) { bd = e; w = p.who; } }
      const y = toward(cp.x, cp.z, b.x, b.z);
      if (w) { X.say(w, "To arms! From the " + M.bearing(b.x - cp.x, b.z - cp.z) + "!", { important: true }); X.snd("horn", w.x, w.z, { R: 400 }); }
      const L = cp.men.filter(function (a) { return !a.out && a.role !== "watch" && !a.limp && a.act !== "tend"; });
      L.forEach(function (a, k) {
        const row = (k / 12) | 0, o = (k % 12) - Math.min(11, L.length - 1) / 2;
        leaveBed(a); a.role = "stand"; a.hold = null;
        const r = cp.R + 3 - row * 2, x = cp.x + Math.sin(y) * r + Math.cos(y) * o * 1.6, z = cp.z + Math.cos(y) * r - Math.sin(y) * o * 1.6;
        X.run(a, [{ x: x, z: z, yaw: y, as: "guard", act: "guard", pace: 4.6, secs: 9999 }]);
      });
      W.emit("camp:alarm", { band: b });
      return;
    }
  }

  /* THE ONES WHO WENT DOWN ON THE LAST MILE are within a walk of the fires:
     somebody goes out with water and brings them in. */
  function bringIn() {
    const L = M.fallen();
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      if (v.claimed && !v.claimed.out && v.claimed.role === "fetch") continue;
      if (v.st !== "down" || Math.hypot(v.x - cp.x, v.z - cp.z) > 330) continue;
      const a = nearestFree(v.x, v.z);
      if (!a) return;
      v.claimed = a; a.role = "fetch"; leaveSeat(a);
      const y = toward(a.x, a.z, v.x, v.z);
      X.run(a, [{ x: v.x - Math.sin(y) * 0.85, z: v.z - Math.cos(y) * 0.85, yaw: y, as: "bucket", act: "tend", pace: 2, secs: 4.2, start: function () { X.act(v, "sitDrink"); X.say(a, pick(["Slowly. Small sips.", "There you are.", "Up you get."])); }, end: function () { v.group = "camp"; v.st = null; v.why = null; v.claimed = null; v.gait = 1; v.rush = 0; X.act(v, "stand"); if (cp.men.indexOf(v) < 0) cp.men.push(v); W.emit("march:saved", { s: v.s }); } }], function () { a.role = null; });
      return;
    }
  }

  /* ============================================================ THE EVENING */
  function seatFor(a, f0) {
    let best = null, bd = 1e9, bf = null;
    for (let i = 0; i < cp.fires.length; i++) {
      const f = cp.fires[i];
      if (f0 && f !== f0) continue;
      for (let k = 0; k < f.seats.length; k++) { const s = f.seats[k]; if (s.who) continue; const d = Math.hypot(s.x - a.x, s.z - a.z) + (k >= 8 ? 6 : 0); if (d < bd) { bd = d; best = s; bf = f; } }
    }
    if (best) { best.who = a; a.seat = best; a.fire = bf; }
    return best;
  }
  function leaveSeat(a) { if (a.seat) { a.seat.who = null; a.seat = null; } if (a.dice) { const g = a.dice; g.at[a.diceI] = null; a.dice = null; } }
  function leaveBed(a) { if (a.bed) { a.bed.t.beds[a.bed.k] = null; a.bed = null; } a.lift = 0; }
  const IDLE = ["sitWarm", "sitTalk", "sitDrink", "sit", "sitWarm", "sitTalk"];
  function settle(a, act) {
    const s = a.seat || seatFor(a);
    if (!s) { X.run(a, [{ act: "talk", secs: 8 + Math.random() * 10 }]); return; }
    X.run(a, [{ x: s.x, z: s.z, yaw: s.yaw, as: act === "sitEat" ? "bowl" : null, act: act || pick(IDLE), secs: act === "sitEat" ? 22 + Math.random() * 14 : 16 + Math.random() * 26 }]);
  }
  function queue(a) {
    let f = null, n = 1e9;
    for (let i = 0; i < cp.fires.length; i++) { const q = cp.fires[i]; if (q.cook && q.serve && q.line.length < n) { n = q.line.length; f = q; } }
    if (!f || n > 7) return false;
    a.role = "line"; a.lineI = -1; a.wantsAt = f; f.line.push(a);
    return true;
  }
  function stepLines(dt) {
    for (let i = 0; i < cp.fires.length; i++) {
      const f = cp.fires[i];
      for (let k = 0; k < f.line.length; k++) {
        const a = f.line[k];
        if (a.out || a.role !== "line") { f.line.splice(k--, 1); continue; }
        const x = f.serve.x + f.serve.dx * k * 0.85, z = f.serve.z + f.serve.dz * k * 0.85;
        if (a.lineI !== k) { a.lineI = k; a.t0 = 0; X.free(a); X.go(a, x, z, { yaw: toward(x, z, f.x, f.z), then: k ? pick(["stand", "listen", "stand"]) : "stand", pace: 1.3 }); }
        if (k || a.to) continue;
        a.t0 += dt;
        if (a.t0 < 1.5) continue;
        f.line.shift(); a.role = null; a.ate = 1; X.snd("ladle", f.x, f.z);
        leaveSeat(a); settle(a, "sitEat"); k = -1;
      }
      if (f.cook && f.line.length === 0 && (f.idleT = (f.idleT || 0) + dt) > 26 && !f.cook.ate) { f.cook.role = null; f.cook.ate = 1; const c = f.cook; f.cook = null; settle(c, "sitEat"); }
      else if (f.line.length) f.idleT = 0;
    }
  }
  /* DICE on a cloth, four at a time, for money: the man who is up says so and
     the man who is down blames the dice. */
  function dice(a) {
    if (!cp.games) cp.games = [];
    let g = cp.games.find(function (q) { return q.at.indexOf(null) >= 0; });
    if (!g) {
      if (cp.games.length >= Math.min(2, cp.fires.length)) return false;
      const f = cp.fires[cp.games.length], b = cp.yaw + 2.2 + f.i * 1.7, x = f.x + Math.sin(b) * 5.1, z = f.z + Math.cos(b) * 5.1;
      const m = mesh(cp.g, _cloth || (_cloth = new THREE.CircleGeometry(0.62, 9).rotateX(-Math.PI / 2)), P.cloth("tarp"), x, gy(x, z) + 0.035, z); m.castShadow = false;
      g = { x: x, z: z, at: [null, null, null, null], turn: 0, yaw: b, won: 0 }; cp.games.push(g);
    }
    const i = g.at.indexOf(null), b = g.yaw + i * Math.PI / 2, x = g.x + Math.sin(b) * 1.05, z = g.z + Math.cos(b) * 1.05;
    leaveSeat(a); g.at[i] = a; a.dice = g; a.diceI = i; a.purse = a.purse || 0;
    X.run(a, [{ x: x, z: z, yaw: toward(x, z, g.x, g.z), act: "sitDice", secs: 40 + Math.random() * 45, beat: function (q) { throwDice(g, q); } }], function () { leaveSeat(a); });
    return true;
  }
  let _cloth = null;
  function throwDice(g, a) {
    X.snd("dice", g.x, g.z, { R: 40 });
    const L = g.at.filter(function (q) { return q && q.act === "sitDice"; });
    if (L.length < 2 || Math.random() > 0.42) return;
    const up = Math.random() < 0.5, o = L[(L.indexOf(a) + 1) % L.length];
    a.purse += up ? 1 : -1; o.purse += up ? -1 : 1;
    X.snd("coins", g.x, g.z, { R: 40 });
    if (Math.random() < 0.5) X.say(up ? a : o, up ? pick(["Pay up.", "Again. Same stake.", "Look at that. Look at it."]) : pick(["Those dice are crooked.", "One more.", "That was my bread money."]), { ear: 70 });
    if (o.purse <= -3 && !cp.fell && o.s.captain !== 1) { cp.fell = 1; quarrel(o, a); }
  }
  /* AND NOW AND THEN IT ENDS THE WAY IT ENDS. */
  function quarrel(loser, winner) {
    leaveSeat(loser); leaveSeat(winner); loser.purse = 0; loser.hold = winner.hold = "row"; X.free(loser); X.free(winner);
    X.say(loser, "You palmed that. I saw your hand.", { important: true });
    X.go(loser, winner.x + Math.sin(winner.yaw) * 0.85, winner.z + Math.cos(winner.yaw) * 0.85, { yaw: winner.yaw + Math.PI, then: "scold", done: function () {
      X.act(winner, "plead"); X.say(winner, "Sit down. You lost. It happens.");
      M.after(2.6, function () {
        if (loser.out || winner.out) return;
        X.act(loser, "slap"); loser.onBeat = function () { loser.onBeat = null; X.snd("slap", winner.x, winner.z); X.act(winner, "stung"); };
        M.after(2.2, function () {
          const j = cp && nearestFree(loser.x, loser.z, function (q) { return q !== loser && q !== winner; });
          if (j) { j.hold = "row"; X.go(j, (loser.x + winner.x) / 2, (loser.z + winner.z) / 2, { pace: 3.4, near: 0.7, then: "scold", done: function () { X.say(j, "Enough! The next one digs latrines till spring.", { important: true }); X.act(loser, "listen"); X.act(winner, "listen"); M.after(3.6, function () { [j, loser, winner].forEach(function (q) { q.hold = null; }); }); } }); }
          else loser.hold = winner.hold = null;
          W.emit("camp:quarrel", { a: loser.s, b: winner.s });
        });
      });
    } });
  }
  /* THE HURT: laid on mats by the first fire, and one man going from one to the
     next with a cloth and a skin of water. What he gets round to is what heals. */
  function sickbay(dt) {
    const hurt = cp.men.filter(function (a) { return !a.out && a.limp; });
    if (!hurt.length) return;
    if (!cp.mats) buildMats(Math.min(8, hurt.length));
    for (let i = 0; i < hurt.length; i++) {
      const a = hurt[i];
      if (a.bunk || a.hold) continue;
      const m = cp.mats.find(function (q) { return !q.who; });
      if (!m) break;
      m.who = a; a.bunk = m; a.role = "hurt"; leaveSeat(a); X.free(a);
      X.go(a, m.x, m.z, { yaw: m.yaw, then: "lie", pace: 1 });
    }
    if (!cp.medic || cp.medic.out) {
      const m = nearestFree(cp.sick.x, cp.sick.z, function (q) { return !cp.fires.some(function (f) { return f.cook === q; }); });
      if (m) { cp.medic = m; m.role = "medic"; leaveSeat(m); }
    }
    const d = cp.medic;
    if (d && !d.q) {
      const L = cp.mats.filter(function (m) { return m.who && m.who.act === "lie"; });
      if (!L.length) return;
      const m = L[(cp.round = (cp.round || 0) + 1) % L.length], c = Math.cos(m.yaw), s = Math.sin(m.yaw), x = m.x + 0.75 * c, z = m.z - 0.75 * s;
      X.run(d, [{ x: x, z: z, yaw: toward(x, z, m.x, m.z), as: "bucket", act: "tend", secs: 7 + Math.random() * 5, start: function () { X.snd("water", x, z, { R: 40 }); if (Math.random() < 0.4) X.say(m.who, pick(["Will I keep it?", "It's not so bad.", "Don't tell them I shouted.", "Is there any more of that?"])); }, end: function () { const w = m.who && m.who.s; if (w) { w.tended = S.day; w.hp = Math.min(w.maxHp, (w.hp || 1) + w.maxHp * 0.12); } } }]);
    }
  }
  function toBed(a) {
    leaveSeat(a);
    if (a.bunk) return;
    // a tent if there is a place in one, else his own spot by the fire with his feet to it
    let best = null, bd = 1e9, bk = 0;
    for (let i = 0; i < cp.tents.length; i++) { const t = cp.tents[i]; if (t.st !== 3 || !t.beds) continue; for (let k = 0; k < 2; k++) if (!t.beds[k]) { const d = Math.hypot(t.x - a.x, t.z - a.z); if (d < bd) { bd = d; best = t; bk = k; } } }
    if (best) {
      best.beds[bk] = a; a.bed = { t: best, k: bk };
      const door = inTent(best, bk ? 0.3 : -0.3, 2.5), dx = door.x, dz = door.z, w = inTent(best, bk ? 0.46 : -0.46, -0.05), x = w.x, z = w.z;
      X.run(a, [{ x: dx, z: dz, near: 0.4, pace: 1.3 }, { x: x, z: z, yaw: best.yaw, act: "lie", pace: 0.9, tick: function () { a.lift = 0.12 * smooth(a.roll); }, until: function () { return !bedtime(); }, end: function () { leaveBed(a); } }]);
    } else {
      const s = seatFor(a);
      if (s) X.run(a, [{ x: s.x, z: s.z, yaw: s.yaw, act: "lie", until: function () { return !bedtime(); }, end: function () { leaveSeat(a); } }]);
      else X.run(a, [{ act: "lie", until: function () { return !bedtime(); } }]);
    }
  }
  K.toBed = toBed;
  // down to the edge with a jar and back up with it full
  function fetchWater(a) {
    const w = cp.water, o = Math.random() * 3 - 1.5, y = toward(cp.x, cp.z, w.x, w.z), x = w.x + Math.cos(y) * o, z = w.z - Math.sin(y) * o, px = cp.pile.x - 1.2 + Math.random(), pz = cp.pile.z + 1.4;
    X.run(a, [
      { x: x, z: z, yaw: y, as: "jar", act: "tend", secs: 3.6, start: function () { X.snd("water", x, z); } },
      { x: px, z: pz, yaw: Math.PI, as: "jar", act: "pour", secs: 2.4, pace: 1.15, end: function () { M.refill(M.cap() * 0.12); X.snd("water", px, pz, { vol: 0.6 }); } },
    ]);
    return true;
  }
  function idleMan(a) {
    if (bedtime()) { toBed(a); return; }
    if (!a.ate && cp.fires.some(function (f) { return f.cook; }) && queue(a)) return;
    const r = Math.random();
    if (a.seat && r < 0.5) { settle(a); return; }
    if (r < 0.66 && dice(a)) return;
    if (cp.water && M.water() < M.cap() * 0.98 && r < 0.86 && fetchWater(a)) { leaveSeat(a); return; }
    if (r < 0.76 && cp.beasts.length && groom(a)) { leaveSeat(a); return; }
    leaveSeat(a); settle(a);
  }

  /* ============================================================ WHAT THEY SAY
     Every line is a thing that is true tonight, and a man beside him may have
     an answer. Nobody says what was said in the last hour. */
  const heard = [];
  function gossip(a) {
    const f = S.flags, ev = f.ev || {}, L = [], s = a.s, loy = W.events && W.events.loyalty ? W.events.loyalty() : 60, st = S.stats || {}, m = f.march, cap = f.cap;
    const put = function (q, r) { if (heard.indexOf(q) < 0) L.push([q, r]); };
    if (a.act === "sitEat") { put("More salt.", "You had the salt."); put("It's goat. I think it's goat.", "Don't ask it."); put("Hot, at least."); put("Who cooked this?", "Nobody is saying."); }
    if (W.payroll && S.gold < W.payroll()) { put("Is there pay tomorrow?", "Somebody said no."); put("I have seen the chest. It is mostly chest."); }
    else if (loy > 70) { put("I have served worse men.", "You have served four men. I knew two."); put("He eats what we eat. I noticed that."); }
    if (loy < 34) { put("My brother walked home from here once.", "Did he get there?"); put("Keep your voice down."); put("How long do you give him?", "A week. Less if it's hot."); }
    if (K.tired() > 18) { put("I could sleep on a camel. I did sleep on a camel."); put("If I take these boots off, they stay off.", "Then please don't."); }
    const gone = m && m.lost && m.lost.find(function (q) { return !q.dead; });
    if (gone) { put("We left " + gone.s.name.split(" ")[0] + " out there.", "I know."); put("Do you think he found water?", "Eat your food."); }
    if (st.battles > 0 && s.kills > 0) put("I counted " + (s.kills === 1 ? "one" : s.kills) + ". I stopped looking at faces.");
    if (st.lost > 0) put("There were more of us round this fire.", "There were two more fires.");
    if (st.battles > 2 && st.won >= st.battles - 1) put("They tell it bigger every place we stop.", "Good. Let them.");
    if (ev.wea === "heat") put("Tomorrow we march before the sun or not at all.");
    if (S.prisoners && S.prisoners.length > 3) put("Who is feeding the prisoners?", "Who is feeding me?");
    if (cap && cap.list && cap.list.length && !s.captain) {
      const q = cap.list[s.id % cap.list.length], c = S.army.find(function (w) { return w.id === q.id; });
      if (c) { const n = c.name.split(" ")[0]; put({ hard: n + " wants us up before the birds.", careful: n + " counted my cartridges. Twice.", greedy: n + " says there's a share coming.", proud: n + " polished his buttons again.", kind: n + " carried my pack from noon." }[q.t], { hard: "There are no birds.", careful: "How many did you have?", greedy: "He says that.", proud: "Somebody should. Look at yours.", kind: "He carried mine yesterday." }[q.t]); if (q.foe) put(n + " won't sit at that fire.", "Would you?"); }
    }
    if (cap && cap.graves && cap.graves.length) put("They got a deep one. I helped dig it.");
    const t = s.captain ? -1 : W.tierIndex(s.tier);
    if (t === 0) { put("At home they'd be bringing the goats in."); put("Does the rifle always pull left?", "No. You do."); put("What do you do, when it starts?", "Get behind something. Then do your job."); }
    if (t === 1) { put("I had a shop, you know.", "Selling what?"); put("Is that a jackal?", "It's Ferro."); }
    if (t === 3) { put("Sleep when you can. Eat when you can."); put("I had a captain once who talked at night. Had."); put("Clean it before you eat, not after."); }
    if (m && m.camels > 2) put("That grey camel bites.", "It only bites you.");
    if (cp && cp.water) put("Fish in there, do you think?", "In that?");
    put("Look at all those. You never see them in town.", "Town has roofs."); put("Move your feet, you're on my blanket."); put("That one doesn't move. You steer by it.", "And when it's cloudy?"); put("My hands smell of camel.", "It's not your hands.");
    if (!L.length) { heard.length = 0; return ["Pass the pot."]; }
    const q = pick(L); heard.push(q[0]); if (heard.length > 14) heard.shift();
    return q;
  }
  K.gossip = gossip;
  // the same seat, the same job, other hands
  function swap(a, act) { if (a.st) a.st.act = act; X.act(a, act); }
  function reply(a, text) {
    let b = null, bd = 6;
    for (let i = 0; i < cp.men.length; i++) { const q = cp.men[i]; if (q === a || q.out || q.hold || q.to || q.act === "lie") continue; const d = Math.hypot(q.x - a.x, q.z - a.z); if (d < bd) { bd = d; b = q; } }
    if (!b) return;
    sayT += 2.4;
    M.after(1.5 + Math.random(), function () { if (!cp || b.out || b.hold || cp.song) return; if (b.act === "sit" || b.act === "sitWarm") swap(b, "sitTalk"); X.say(b, text, { ear: 80, force: false }); });
  }
  let sayT = 6, singT = 0, singN = 0;
  function evenings(dt) {
    sayT -= dt;
    if (sayT <= 0) {
      sayT = 5 + Math.random() * 6;
      let best = null, bs = 1e9;
      for (let i = 0; i < cp.men.length; i++) { const a = cp.men[i]; if (a.out || a.hold || a.to || a.act === "lie" || a.act === "stand") continue; const d = Math.hypot(a.x - S.you.x, a.z - S.you.z) + Math.random() * 9; if (d < bs) { bs = d; best = a; } }
      if (best && bs < 34 && !cp.song) { if (best.act === "sit" || best.act === "sitWarm") swap(best, "sitTalk"); const g = gossip(best); X.say(best, g[0], { ear: 80, force: false }); if (g[1]) reply(best, g[1]); }
    }
    // the song: one fire, one voice, the rest answering, a man on his feet if it is that kind of night
    if (!cp.sang && S.hour > 20.4 && S.hour < 22 && cp.men.length > 6 && (W.events && W.events.loyalty ? W.events.loyalty() : 60) >= 46 && !cp.alarm) {
      let f = null, n = 3;
      for (let i = 0; i < cp.fires.length; i++) { let k = 0; const q = cp.fires[i]; for (let j = 0; j < q.seats.length; j++) if (q.seats[j].who && /^sit/.test(q.seats[j].who.act)) k++; if (k > n) { n = k; f = q; } }
      if (f) { cp.sang = 1; cp.song = f; singT = 1.2; singN = 0; }
    }
    if (cp.song) {
      const f = cp.song, L = f.seats.map(function (s) { return s.who; }).filter(function (a) { return a && !a.hold && /^sit/.test(a.act); });
      if (L.length < 3 || cp.alarm || singN >= 12) { cp.song = null; L.forEach(function (a) { if (a.act === "sitClap") swap(a, "sitTalk"); }); if (singN >= 12 && W.events && W.events.nudge) W.events.nudge(1.6, "they sang round the fires"); if (cp.dancer) { cp.dancer.hold = null; cp.dancer = null; } return; }
      singT -= dt;
      if (singT <= 0) {
        const ans = singN & 1, who = L[0];
        singT = M.phrase(who.s, ans, f.x, f.z) + 0.2;
        X.say(ans ? L[1 + (singN % (L.length - 1))] : who, M.words(singN >> 1, ans), { ear: 120 });
        if (!ans) for (let i = 1; i < L.length; i++) if (L[i].st && Math.random() < 0.8) swap(L[i], "sitClap");
        if (singN === 3 && !cp.dancer && L.length > 4 && W.events && W.events.loyalty && W.events.loyalty() > 58) {
          const d = cp.dancer = L[L.length - 1]; d.hold = "dance"; leaveSeat(d); X.free(d);
          const y = cp.yaw, x = f.x + Math.sin(y) * 1.75, z = f.z + Math.cos(y) * 1.75;
          X.go(d, x, z, { yaw: y, then: "dance" });
        }
        singN++;
      }
    }
  }

  /* ============================================================ YOU, IN IT */
  function fireNear() {
    if (!cp) return null;
    for (let i = 0; i < cp.fires.length; i++) { const f = cp.fires[i]; if (f.lit > 0.3 && Math.hypot(f.x - S.you.x, f.z - S.you.z) < 9) return f; }
    return null;
  }
  function sitDown() {
    const f = fireNear();
    if (!f || C.youAct || cp.youSeat) return;
    const s = f.seats.filter(function (q) { return !q.who; }).sort(function (p, q) { return Math.hypot(p.x - S.you.x, p.z - S.you.z) - Math.hypot(q.x - S.you.x, q.z - S.you.z); })[0];
    if (!s) return;
    cp.youSeat = s; s.who = { act: "you", you: 1, out: false, to: null };
    // whoever is next to it makes room and says something
    const L = f.seats.filter(function (q) { return q.who && q.who.s && /^sit/.test(q.who.act); }).sort(function (a, b) { return Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z); });
    if (L[0]) X.say(L[0].who, pick(["Sit, sit.", "There's a warm stone here.", "Move over. Let him in.", "Captain. There's tea."]));
    C.rideTo(s.x, s.z, 0.35, function () {
      if (!cp || cp.youSeat !== s) return;
      C.youAct = { name: "sitWarm", low: 0 };
      if (!cp.sat) { cp.sat = 1; if (W.events && W.events.nudge) W.events.nudge(1.8, "you sat at their fire"); }
      paint();
    });
  }
  function standUp() {
    if (cp && cp.youSeat) { cp.youSeat.who = null; cp.youSeat = null; }
    if (C.youAct && !C.youAct.up) C.youAct.up = true;
    if (cp) cp.sleep = 0;
    C.hourRate = 1;
  }
  K.stand = standUp;
  function sleep() {
    if (!cp || cp.sleep || cp.alarm) return;
    if (!C.youAct && !cp.youSeat && fireNear()) sitDown();
    else if (!C.youAct && !cp.youSeat) { C.stop(); C.youAct = { name: "sit", low: 0 }; }
    cp.sleep = 1;
  }

  /* ============================================================ MAKE, KEEP, BREAK */
  K.make = function () {
    if (!K.can()) return false;
    C.stop();
    cp = { x: S.you.x, z: S.you.z, yaw: S.you.yaw + (S.army.length ? Math.PI : 0), phase: "pitch", t: 0, men: [], beasts: [], fires: [], tents: [], posts: [], seed: S.day * 7 + 3, sleep: 0 };
    plan(); build();
    for (let i = 0; i < cp.fires.length; i++) cp.fires[i].y = gy(cp.fires[i].x, cp.fires[i].z);
    const were = {};
    X.people.forEach(function (a) { if (a.s && (a.group === "scout" || a.group === "fetch")) were[a.s.id] = { x: a.x, z: a.z, yaw: a.yaw }; });
    M.callIn();
    cp.water = M.waterNear();
    for (let i = 0; i < S.army.length && i < 60; i++) {
      const s = S.army[i];
      if (C.away[s.id] === 1 && X.of("fallen").some(function (a) { return a.s === s; })) continue;
      const p = were[s.id] || M.where(s.id), back = 4 + i * 0.7;
      C.away[s.id] = 1;
      const a = X.man({ key: "a" + s.id, s: s, x: p ? p.x : S.you.x - Math.sin(S.you.yaw) * back, z: p ? p.z : S.you.z - Math.cos(S.you.yaw) * back, yaw: p ? p.yaw : S.you.yaw, group: "camp" });
      a.gait = 1.3 + W.hash01(s.id, 4, 19) * 0.45; a.wait = W.hash01(s.id, 6, 23) * 1.8; a.mount = null; a.rush = 3 + W.hash01(s.id, 8, 29) * 0.8;
      cp.men.push(a);
    }
    C.youFoot = true;
    herd();
    // the watch goes out first, the best men who can walk
    const L = cp.men.filter(function (a) { return !a.limp && !a.s.captain; }).sort(function (a, b) { return W.tierIndex(b.s.tier) - W.tierIndex(a.s.tier) || a.s.id - b.s.id; });
    for (let i = 0; i < cp.posts.length && L.length > cp.fires.length + 2; i++) post(L.shift(), cp.posts[i]);
    if (!cp.men.length) solo();
    else for (let i = 0; i < cp.fires.length; i++) { const a = nearestFree(cp.pile.x, cp.pile.z, function (q) { return !q.s.captain; }) || nearestFree(cp.pile.x, cp.pile.z); if (a) fireJob(a, cp.fires[i]); }
    M.voice(pick(["Halt! Tents up, fires lit!", "This will do. Get them unloaded.", "Canvas off the camels. Move."]));
    W.emit("camp:made", {});
    paint();
    return true;
  };
  // one man alone: he lays his own
  function solo() {
    const f = cp.fires[0]; buildFire(f);
    C.youAct = { name: "blow", low: 0 }; cp.solo = 1;
  }
  K.strike = function (why) {
    if (!cp || cp.phase === "strike") return false;
    standUp();
    cp.phase = "strike"; cp.t = 0; cp.alarm = null; cp.song = null;
    if (cp.men.length && why !== "gone") M.voice(pick(["Up! On your feet!", "Strike the tents. We march.", "Up, all of you. Roll it and load it."]));
    X.snd("horn", cp.x, cp.z, { R: 300, vol: 0.7 });
    for (let i = 0; i < cp.men.length; i++) { const a = cp.men[i]; if (a.out) continue; leaveSeat(a); leaveBed(a); X.free(a); a.role = null; a.hold = null; a.lift = 0; a.bunk = null; a.up = 0; a.wait = Math.random() * 1.6; }
    W.emit("camp:strike", { why: why || "" });
    paint();
    return true;
  };
  function douse(a, f) {
    const q = Math.random() * TAU, x = f.x + Math.sin(q) * 1.6, z = f.z + Math.cos(q) * 1.6;
    f.claimed = 1;
    X.run(a, [{ x: x, z: z, yaw: toward(x, z, f.x, f.z), act: "dig", secs: 3.6, pace: 2.2, beat: function () { X.snd("dig", f.x, f.z); f.lit *= 0.3; }, end: function () { f.lit = 0; f.out = 1; f.g.userData.live.visible = false; } }]);
  }
  function release(a) { a.group = "fetch"; X.free(a); a.role = null; a.lift = 0; if (a.s && S.army.indexOf(a.s) >= 0) M.home(a); else { delete C.away[a.s.id]; X.gone(a); } }
  function finish() {
    for (let i = 0; i < cp.men.length; i++) if (!cp.men[i].out && cp.men[i].group === "camp") release(cp.men[i]);
    for (let i = 0; i < cp.beasts.length; i++) { const b = cp.beasts[i], q = b.bag != null && M.bagAt(b.bag); if (q) { q.x = b.x; q.z = b.z; q.yaw = b.yaw; } }
    leaveAsh(); clear();
  }
  function leaveAsh() {
    // the stones and the black ring stay where the fire was
    const g = new THREE.Group();
    for (let i = 0; i < cp.fires.length; i++) { const f = cp.fires[i]; if (!f.g) continue; f.g.userData.live.visible = false; g.add(f.g); }
    if (g.children.length) { CBZ.scene.add(g); old.push({ g: g, x: cp.x, z: cp.z }); }
    while (old.length > 5) scrap(old.shift());
  }
  function scrap(o) { CBZ.scene.remove(o.g); if (P.forget) try { P.forget(o.g); } catch (e) {} o.g.traverse(function (q) { if (q.isInstancedMesh) q.dispose(); }); }
  function clear() {
    if (!cp) return;
    X.unblock("camp"); X.drop("camp");
    CBZ.scene.remove(cp.g);
    if (P.forget) try { P.forget(cp.g); } catch (e) {}
    cp.g.traverse(function (q) { if (q.isInstancedMesh) q.dispose(); });
    C.youAct = null; C.youFoot = false; C.hourRate = 1;
    cp = null; paint();
  }

  let slowT = 0, lastH = null, crackT = 0;
  function frame(dt) {
    if (W.phase() !== "campaign" || !S.you.placed) return;
    const g = Math.min(1.5, dt * (W.clock ? W.clock.scale() : 1));
    hours();
    stepBands(g);
    stepGlow(dt);
    for (let i = old.length - 1; i >= 0; i--) if (Math.hypot(old[i].x - S.you.x, old[i].z - S.you.z) > 900) scrap(old.splice(i, 1)[0]);
    if (!cp) { slowT -= dt; if (slowT <= 0) { slowT = 0.4; paint(); } return; }
    cp.t += g;
    stepTents(g);
    for (let i = 0; i < cp.fires.length; i++) { const f = cp.fires[i]; if (f.lit > 0 && f.lit < 1 && !f.claimed) f.lit = Math.min(1, f.lit + g / 4); }
    if (cp.solo && cp.phase === "pitch") { const f = cp.fires[0]; f.k = Math.min(1, f.k + g / 4); f.g.scale.setScalar(Math.max(0.01, smooth(f.k))); if (cp.t > 5.5 && !f.lit) { f.lit = 0.05; f.g.userData.live.visible = true; X.snd("lit", f.x, f.z); C.youAct = { name: "sitWarm", low: 0 }; cp.phase = "evening"; } }
    crackT -= dt;
    if (crackT <= 0) { crackT = 0.09 + Math.random() * 0.5; const f = cp.fires[(Math.random() * cp.fires.length) | 0]; if (f.lit > 0.4) X.snd("crackle", f.x, f.z, { R: 30 }); }
    // somebody who died, deserted or was taken since: he is not in the camp either
    slowT -= g;
    if (slowT <= 0) { slowT = 0.5; for (let i = cp.men.length - 1; i >= 0; i--) { const a = cp.men[i]; if (!a.out && !a.leaving && S.army.indexOf(a.s) < 0) { leaveSeat(a); leaveBed(a); if (a.post) a.post.who = null; X.gone(a); }
      if (a.out) { cp.men.splice(i, 1); continue; }
      if (a.limp && !a.s.wounded) { a.limp = 0; if (a.bunk) { a.bunk.who = null; a.bunk = null; a.role = null; a.lift = 0; } } } paint(); }
    if (cp.phase === "strike") striking(g); else living(g);
    if (!cp) return;
    const d = Math.hypot(S.you.x - cp.x, S.you.z - cp.z);
    if (cp.phase !== "strike" && d > cp.R + 30) { if (cp.solo) { finish(); return; } K.strike("rode"); }
    if (cp.youSeat) {
      if (C.youAct) { S.you.yaw = turn(S.you.yaw, cp.youSeat.yaw, dt * 4); if (C.speed() > 0.6) standUp(); }
      else if (!C.heading()) { cp.youSeat.who = null; cp.youSeat = null; }          // you went somewhere else instead
    } else if (C.youAct && !C.youAct.up && C.speed() > 0.6) C.youAct.up = true;
  }
  function living(dt) {
    if (cp.phase === "pitch") {
      let left = 0;
      for (let i = 0; i < cp.tents.length; i++) {
        const t = cp.tents[i];
        if (t.st === 3) continue;
        left++;
        const u = pitchUnit(t);
        if (!u) continue;
        const a = nearestFree(u === "carry" ? cp.pile.x : t.x, u === "carry" ? cp.pile.z : t.z, function (q) { return !q.s.captain || cp.men.length < 6; });
        if (a) begin(a, t, u);
      }
      if ((!left && cp.fires.every(function (f) { return f.lit > 0; }) && !cp.solo) || cp.t > 110) {
        for (let i = 0; i < cp.tents.length; i++) { const t = cp.tents[i]; if (t.st !== 3) { t.c = t.k = 1; t.pegs = 4; t.st = 3; t.busy.length = 0; setTent(t); setBeds(t, true); pileRoll(t.i, false); } }
        if (cp.tableG) cp.tableG.visible = true;
        cp.phase = "evening"; W.emit("camp:up", {});
      }
    } else {
      const was = cp.phase; cp.phase = bedtime() ? "night" : "evening";
      if (was !== cp.phase) W.emit("camp:" + cp.phase, {});
      if (cp.phase === "night" && !cp.relieved && S.hour > 1 && S.hour < 4) relieve();
    }
    for (let i = 0; i < cp.men.length; i++) if (cp.men[i].bunk) cp.men[i].lift = 0.09 * smooth(cp.men[i].roll);
    sickbay(dt); stepLines(dt); watchOut(); bringIn();
    // after the work, the evening; before the last tent is up nobody sits who could carry
    const spare = cp.phase !== "pitch" || cp.t > 12;
    if (cp.phase !== "pitch") for (let i = 0; i < cp.men.length; i++) cp.men[i].rush = 0;
    if (spare) for (let i = 0; i < cp.men.length; i++) { const a = cp.men[i]; if (!a.out && free(a) && !a.to && !(a.next)) { if (cp.phase === "pitch" && cp.tents.some(function (t) { return pitchUnit(t); })) break; idleMan(a); } }
    if (cp.phase === "evening" && !cp.sleep) evenings(dt);
    if (cp.sleep) { cp.st = Math.min(1, (cp.st || 0) + dt / 2.5); C.hourRate = 1 + 13 * smooth(cp.st); if (cp.phase !== "pitch" && S.hour > 5.55 && S.hour < 9) { cp.sleep = 0; C.hourRate = 1; if (cp.solo) finish(); else K.strike("dawn"); } }
    else cp.st = 0;
  }
  function striking(dt) {
    let busy = 0;
    for (let i = 0; i < cp.tents.length; i++) {
      const t = cp.tents[i];
      if (t.st === 5) continue;
      busy++;
      if (t.st < 3) { t.st = 3; t.busy.length = 0; if (t.c <= 0) { t.st = 5; continue; } }
      if (strikeUnit(t)) { const a = nearestFree(t.x, t.z, function (q) { return q.up; }); if (a) beginDown(a, t); }
    }
    for (let i = 0; i < cp.fires.length; i++) { const f = cp.fires[i]; if (f.g && !f.claimed && f.lit > 0) { const a = nearestFree(f.x, f.z, function (q) { return q.up; }); if (a) douse(a, f); } if (f.g && !f.out) busy++; }
    for (let i = 0; i < cp.men.length; i++) {
      const a = cp.men[i];
      if (a.out || a.group !== "camp" || a.q || a.to || a.wait > 0) continue;
      if (!a.up) { a.up = 1; if (W.hash01(a.s.id, S.day, 5) < 0.6 && cp.t < 8) X.run(a, [{ act: "stretch", secs: 2.4 }]); continue; }
      const work = cp.tents.some(function (t) { return t.st === 3; }) || cp.fires.some(function (f) { return f.g && !f.claimed && f.lit > 0; });
      if (!work || cp.t > 26) release(a);
    }
    const d = Math.hypot(S.you.x - cp.x, S.you.z - cp.z);
    if (!busy || cp.t > 48 || d > cp.R + 130) finish();
  }
  function hours() {
    const h = now();
    if (lastH == null || h < lastH || h - lastH > 30) { lastH = h; return; }
    const dh = h - lastH; lastH = h;
    if (dh <= 0) return;
    const f = S.flags.march; if (!f) return;
    const asleep = cp && cp.phase === "night";
    if (asleep) { sleptH += dh; f.tired = Math.max(0, (f.tired || 0) - dh * 3.4); } else f.tired = Math.min(60, (f.tired || 0) + dh);
    if (S.hour > 6.4 && S.hour < 21) sleptH = 0;
  }

  /* ============================================================ EVERYBODY ELSE'S NIGHT */
  K.halted = function (b) { return !!b.halted; };
  function wantsHalt(b) {
    if (b.mood === "hunt" || b.mood === "flee" || b.held || b.joining || b.mutiny || b.cast || b.transient || b.envoy || b._garrison) return false;
    const e = W.hash01(b.x * 0 + (b.seed || strId(b.id)), 3, 5) * 0.9, h = S.hour;
    return h > 19.9 + e || h < 4.9 + e * 0.8;
  }
  function strId(id) { let h = 7; id = String(id); for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) % 100003; }
  const NEARB = 760;
  let buildT = 0;
  function stepBands(dt) {
    buildT -= dt;
    for (let i = 0; i < S.bands.length; i++) {
      const b = S.bands[i];
      const c = b._camp, d = Math.hypot(b.x - S.you.x, b.z - S.you.z), want = b.halted && d < NEARB;
      if (!c) {
        if (want && buildT <= 0) { buildT = 0.45; pitchBand(b); }
        continue;
      }
      const far = d > NEARB + 160;
      c.k = clamp(c.k + (b.halted && !far ? dt : -dt) / 9, 0, 1);
      c.g.scale.y = Math.max(0.001, smooth((c.k - 0.15) / 0.45));             // unrolled, stacked, lit: up off the sand in a few seconds
      if ((c.k <= 0 && !b.halted) || far || S.bands[i] !== b) { dropBand(b); }
    }
    // a camp whose party is gone (joined you, died) folds too
    for (let i = camps.length - 1; i >= 0; i--) if (S.bands.indexOf(camps[i].b) < 0) dropBand(camps[i].b);
  }
  const camps = [];
  function pitchBand(b) {
    if (camps.length >= 7) return;
    const n = W.bandSize(b);
    let g = null;
    try { g = P.bivouac({ men: Math.min(n, 60), seed: strId(b.id), colour: b.colour, banner: false }); } catch (e) { return; }
    const yaw = (strId(b.id) % 628) / 100, y = gy(b.x, b.z);
    g.position.set(b.x, y, b.z); g.rotation.y = yaw;
    CBZ.scene.add(g);
    const c = Math.cos(yaw), s = Math.sin(yaw), U = g.userData;
    const put = function (p) { return { x: b.x + p.x * c + p.z * s, z: b.z - p.x * s + p.z * c, yaw: p.yaw == null ? 0 : p.yaw + yaw }; };
    /* NOT AN OWN PROPERTY OF THE SAVE: the band is JSON-saved whole, a scene is not */
    Object.defineProperty(b, "_camp", { value: { g: g, y: y, k: 0, fires: (U.fires || []).map(put), beds: (U.beds || []).map(put), R: U.R || 8, act: [], x: b.x, z: b.z, yaw: yaw }, enumerable: false, configurable: true, writable: true });
    camps.push({ b: b });
  }
  function dropBand(b) {
    for (let i = camps.length - 1; i >= 0; i--) if (camps[i].b === b) camps.splice(i, 1);
    const c = b._camp;
    if (!c) return;
    CBZ.scene.remove(c.g);
    if (P.forget) try { P.forget(c.g); } catch (e) {}
    b._camp = null;
  }
  /* a man of a halted party: at his bedroll, sitting on it with his back to the
     dark or lying along it; one in seven is up and walking round */
  function onBandMan(m, b, k, phase, dt) {
    const c = b._camp;
    if (!c || c.k <= 0.02 || !c.beds.length) return;
    let A = c.act[k];
    if (!A) A = c.act[k] = { low: 0, roll: 0, k: 0, x: m.x, z: m.z, yaw: m.yaw };
    const h = W.hash01(strId(b.id), k, 3), guard = k % 7 === 3, bed = c.beds[k % c.beds.length], extra = k >= c.beds.length;
    let tx = bed.x, tz = bed.z, ty = bed.yaw, act;
    const sleepy = S.hour > 21.6 + h * 1.2 || S.hour < 4.2 + h * 0.6;
    if (guard || extra) {
      const a = k * 2.39996 + (guard ? (performance.now() * 0.000045 * (k & 1 ? 1 : -1)) : 0), r = c.R * (guard ? 1.35 : 1.0) + 1;
      tx = c.x + Math.sin(a) * r; tz = c.z + Math.cos(a) * r; ty = guard ? a : a + Math.PI; act = guard ? "guard" : sleepy ? "lie" : "sitWarm";
    } else act = sleepy ? "lie" : ["sitWarm", "sitEat", "sitTalk", "sitDrink", "sit"][(k + ((S.hour * 2) | 0)) % 5];
    const g = Math.min(0.5, dt * (W.clock ? W.clock.scale() : 1));
    const gx = b.halted ? tx : m.x, gz = b.halted ? tz : m.z, dx = gx - A.x, dz = gz - A.z, d = Math.hypot(dx, dz);
    if (d > 60) { A.x = gx; A.z = gz; }
    const go = d > 0.35 || !b.halted;
    if (go && A.low > 0) { A.roll = Math.max(0, A.roll - g / 1.2); if (A.roll <= 0) A.low = Math.max(0, A.low - g / 0.7); m.act = A.name; }
    else if (go) { const v = b.halted ? Math.min(1.5, d + 0.3) : Math.min(5, d * 0.8 + 1.2); A.x += dx / (d || 1) * Math.min(d, v * g); A.z += dz / (d || 1) * Math.min(d, v * g); if (d > 0.35) A.yaw = turn(A.yaw, Math.atan2(dx, dz), g * 5); else A.yaw = turn(A.yaw, m.yaw, g * 4); m.spd = d > 0.35 ? v : m.spd; m.act = null; }
    else {
      A.yaw = turn(A.yaw, ty, g * 4); m.spd = 0; m.act = act; A.name = act;
      const lie = act === "lie";
      if (act !== "guard") { A.low = Math.min(1, A.low + g / 0.9); A.roll = lie && A.low >= 1 ? Math.min(1, A.roll + g / 1.4) : lie ? 0 : Math.max(0, A.roll - g / 1.2); if (!lie && A.roll > 0) m.act = "lie"; } else { A.low = A.roll = 0; }
      if (lie && !extra) m.lift = 0.12;
    }
    m.x = A.x; m.z = A.z; m.yaw = A.yaw; m.y = gy(A.x, A.z); m.actor = A; m.mount = null;
  }
  function turn(y, want, r) { let d = want - y; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return y + clamp(d, -r, r); }

  /* ============================================================ THE BUTTONS
     Under MAP, and only while they do something. */
  let bar = null, wasKey = "";
  function paint() {
    const host = document.getElementById("wlCampHud");
    if (!host) return;
    if (!bar || !bar.parentNode) {
      const st = document.createElement("style");
      st.textContent = "#wlCampBar{position:absolute;right:calc(var(--wl-safe-r, env(safe-area-inset-right,0px)) + 14px);top:calc(var(--wl-safe-t, env(safe-area-inset-top,0px)) + 100px);display:flex;flex-direction:column;gap:8px;align-items:flex-end}" +
        "#wlCampBar button{pointer-events:auto;cursor:pointer;appearance:none;border:1px solid rgba(255,255,255,.2);border-radius:12px;background:rgba(12,9,5,.62);color:#f4ecd8;padding:12px 14px;min-height:44px;font:700 12px/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:.16em}" +
        "@media (min-width:900px), (min-width:600px) and (max-height:520px){body.wl-rail #wlCampBar{display:none}}";
      host.appendChild(st);
      bar = document.createElement("div"); bar.id = "wlCampBar"; host.appendChild(bar);
      bar.addEventListener("click", function (e) { const b = e.target.closest("button"); if (!b) return; e.stopPropagation(); press(b.dataset.do); });
      wasKey = "";
    }
    const L = [];
    if (W.phase() === "campaign") {
      if (!cp) { if (wanted() && K.can()) L.push(["camp", "MAKE CAMP"]); }
      else if (cp.phase !== "strike") {
        if (cp.sleep) L.push(["wake", "WAKE"]);
        else {
          if (C.youAct && !C.youAct.up) L.push(["stand", "STAND UP"]); else if (!C.youAct && !cp.youSeat && fireNear()) L.push(["sit", "SIT"]);
          if (cp.phase !== "pitch" && (S.hour > 18.6 || S.hour < 5) && !cp.alarm) L.push(["sleep", "SLEEP"]);
          L.push(["break", "BREAK CAMP"]);
        }
      }
    }
    const key = L.map(function (l) { return l[1]; }).join("|");
    if (key === wasKey) return;
    wasKey = key;
    bar.innerHTML = L.map(function (l) { return '<button data-do="' + l[0] + '">' + l[1] + "</button>"; }).join("");
  }
  function press(what) {
    if (what === "camp") K.make();
    else if (what === "sit") sitDown();
    else if (what === "stand" || what === "wake") standUp();
    else if (what === "sleep") sleep();
    else if (what === "break") { if (cp && cp.solo) finish(); else K.strike("asked"); }
    paint();
  }
  K.press = press;

  /* men captains.js borrows for a scene, and gives back */
  K.men = function () { return cp ? cp.men : []; };
  K.actorOf = function (s) { return cp ? cp.men.find(function (a) { return a.s === s && !a.out; }) || null : null; };
  K.borrow = function (a, why) { leaveSeat(a); leaveBed(a); if (a.post) { a.post.who = null; a.post = null; } X.free(a); a.role = null; a.hold = why || "scene"; };
  K.giveBack = function (a) { a.hold = null; };
  K.release = release;

  K.audit = function () {
    if (!cp) return { on: false, halted: camps.length, glow: gN };
    const acts = {}; cp.men.forEach(function (a) { acts[a.act] = (acts[a.act] || 0) + 1; });
    return { on: true, phase: cp.phase, t: Math.round(cp.t), men: cp.men.length, tents: cp.tents.length, up: cp.tents.filter(function (t) { return t.st === 3; }).length, fires: cp.fires.length, lit: cp.fires.filter(function (f) { return f.lit > 0.2; }).length, acts: acts, beasts: cp.beasts.length, posts: cp.posts.filter(function (p) { return p.who; }).length, tired: Math.round(K.tired()), slept: Math.round(sleptH * 10) / 10, halted: camps.length, hour: Math.round(S.hour * 10) / 10 };
  };

  W.module("camp", Object.assign(K, {
    needs: ["campaign", "cast", "march", "props"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast; M = W.march; P = W.props;
      C.halt = function (b) { const h = wantsHalt(b); if (!h && b.halted) b.halted = 0; else if (h) b.halted = 1; return h; };
      C.onBandMan = onBandMan;
      C.extras.push(function (dt) { if (cp) stepHerd(Math.min(1.5, dt * (W.clock ? W.clock.scale() : 1))); });
      ctx.micro.onFrame(frame, { order: 8, id: "warlord-camp" });
      window.addEventListener("keydown", function (e) { if (e.code !== "KeyC" || e.repeat || W.phase() !== "campaign" || document.body.classList.contains("wl-screen")) return; const b = bar && bar.querySelector("button"); if (b && (b.dataset.do === "camp" || cp)) press(cp ? "break" : "camp"); });
      const wipe = function () { clear(); while (old.length) scrap(old.pop()); while (camps.length) dropBand(camps[0].b); lastH = null; sleptH = 0; if (glow) glow.mesh.visible = false; };
      W.on("newgame", wipe); W.on("loaded", wipe);
      W.on("outpost:rest", function () { const f = S.flags.march; if (f) { f.tired = 0; f.water = M.cap(); f.dry = 0; } });
      W.on("phase:leave:campaign", function () { clear(); while (camps.length) dropBand(camps[0].b); if (glow) glow.mesh.visible = false; paint(); });
      W.on("phase:campaign", function () { paint(); });
    },
  }));
})();
