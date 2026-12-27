/* ============================================================
   modes/shark_riders.js: WHO TRAVELS WITH THE SHARK, in Shark Sim.

   A shark nobody fears has nobody with it. Eat, and the first REMORA finds you:
   it comes up from under, runs along your side and claps the sucker on top of
   its head to your skin. More come with every size you grow, and from the great
   white on PILOTFISH ride the push of water off your snout, banded blue and
   dark. They live on what you spill: when something dies in your mouth they let
   go and dart through the cloud for the scraps, then swim you down again.

   They have eyes of their own. When the orcas are about, the remoras leave your
   back and flanks for your belly and the pilotfish crowd in under your chin,
   before you have seen a thing.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.sharkRiders) return;
  const g = CBZ.game, PHONE = !!CBZ.isMobileDevice;
  const sin = Math.sin, cos = Math.cos, min = Math.min, max = Math.max, hyp = Math.hypot, R = Math.random, TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ez = (k, dt) => 1 - Math.exp(-k * dt);
  const seaY = (x, z) => (CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : -0.8);
  const MAXR = 6, MAXP = PHONE ? 3 : 5;

  // a small fish, nose +X, one metre long: rings along it, a tail, two pectorals, and for one of them the sucker
  function fish(kind) {
    const V = [], K = [], I = [], rem = kind === "remora", N = 9, C = 8;
    const prof = rem ? [[0.50, 0.012, 0.030], [0.47, 0.028, 0.050], [0.40, 0.040, 0.062], [0.28, 0.050, 0.064], [0.10, 0.056, 0.058], [-0.08, 0.052, 0.048], [-0.22, 0.038, 0.032], [-0.34, 0.022, 0.016], [-0.42, 0.018, 0.009]]
      : [[0.46, 0.010, 0.010], [0.42, 0.045, 0.034], [0.34, 0.080, 0.052], [0.22, 0.108, 0.064], [0.06, 0.112, 0.064], [-0.10, 0.092, 0.052], [-0.22, 0.060, 0.034], [-0.32, 0.028, 0.018], [-0.40, 0.020, 0.010]];
    const tone = function (x, a) {
      if (rem) { const s = Math.abs(cos(a)); return s > 0.72 ? [0.10, 0.11, 0.12] : s > 0.35 ? [0.52, 0.54, 0.54] : [0.13, 0.14, 0.15]; }      // grey, a pale stripe along each side of a dark one
      const b = sin((x + 0.03) * 34) > 0.1; return b ? [0.05, 0.08, 0.16] : [0.42 + 0.2 * max(0, -sin(a)), 0.55, 0.68];
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < C; j++) { const a = j / C * TAU, p = prof[i]; V.push(p[0], sin(a) * p[1], cos(a) * p[2]); const c = tone(p[0], a); K.push(c[0], c[1], c[2]); }
    for (let i = 0; i + 1 < N; i++) for (let j = 0; j < C; j++) { const a = i * C + j, b = i * C + (j + 1) % C; I.push(a, b, a + C, b, b + C, a + C); }
    const blade = function (P, c) { const b = V.length / 3; for (const p of P) { V.push(p[0], p[1], p[2]); K.push(c[0], c[1], c[2]); } for (let k = 1; k + 1 < P.length; k++) I.push(b, b + k, b + k + 1, b, b + k + 1, b + k); };
    const dk = rem ? [0.12, 0.13, 0.14] : [0.08, 0.12, 0.2], pale = [0.7, 0.74, 0.76], t = rem ? 0.085 : 0.15;
    blade([[-0.39, 0.012, 0], [-0.52, t, 0], [-0.475, 0, 0]], dk); blade([[-0.39, -0.012, 0], [-0.475, 0, 0], [-0.52, -t, 0]], dk); if (!rem) { blade([[-0.505, t * 0.8, 0], [-0.52, t, 0], [-0.50, t * 0.7, 0.002]], pale); }
    if (rem) { blade([[0.02, 0.05, 0], [-0.16, 0.10, 0], [-0.30, 0.035, 0]], dk); blade([[0.02, -0.05, 0], [-0.16, -0.10, 0], [-0.30, -0.03, 0]], dk); }
    else { blade([[0.10, 0.10, 0], [-0.06, 0.18, 0], [-0.28, 0.05, 0]], dk); blade([[-0.04, -0.09, 0], [-0.12, -0.17, 0], [-0.30, -0.04, 0]], dk); }
    for (const s of [-1, 1]) blade([[0.24, 0, s * 0.055], [0.12, rem ? 0.03 : -0.02, s * 0.15], [0.10, 0, s * 0.05]], dk);
    if (rem) for (let k = 0; k < 6; k++) { const x = 0.45 - k * 0.032; blade([[x, 0.050, -0.042], [x - 0.020, 0.054, -0.042], [x - 0.020, 0.054, 0.042], [x, 0.050, 0.042]], k % 2 ? [0.30, 0.30, 0.29] : [0.06, 0.06, 0.07]); }      // the slats of the sucker
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(V, 3)); G.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); G.setIndex(I); G.computeVertexNormals(); return G;
  }
  let M = null;
  function meshes() {
    if (M) return M;
    const mk = function (kind, n) {
      const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.name = kind;
      // the stroke: the back half of it swings, each on its own beat
      m.onBeforeCompile = function (sh) { sh.uniforms.uT = U; sh.vertexShader = "uniform float uT;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\n{ float b = clamp(0.25 - position.x, 0.0, 0.8); transformed.z += b * b * 0.55 * sin(uT * 13.0 + instanceMatrix[3].x * 0.7 + float(gl_InstanceID) * 2.1 + position.x * 5.0); }\n#endif"); };
      m.customProgramCacheKey = () => "shark-rider";
      const im = new THREE.InstancedMesh(fish(kind), m, n); im.name = kind; im.count = 0; im.frustumCulled = false; im.userData.dynamic = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.visible = false; CBZ.scene.add(im); return im;
    };
    return (M = { rem: mk("remora", MAXR), pil: mk("pilotfish", MAXP) });
  }
  const U = { value: 0 };
  const L = [], P = [];                                  // remoras, pilotfish
  let host = null, eaten = 0, fear = 0, addT = 6, feedT = 0;
  const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _bq = new THREE.Quaternion();
  const mbOf = (S) => S.group.userData && S.group.userData.marineBody;

  /* A place on its skin: how far along it, how far round it (0 the keel, PI the
     back), kept on the bone that carries that stretch, so it bends with it. */
  function anchor(S, r, belly) {
    const mb = mbOf(S), K = CBZ.marineBodyKit, spec = mb.tpl.spec, PF = spec._pf || (spec._pf = K.makeProfile(spec));
    const s = belly ? 0.24 + R() * 0.24 : 0.20 + R() * 0.40, al = (R() < 0.5 ? -1 : 1) * (belly ? 0.15 + R() * 0.55 : 0.7 + R() * 2.1), sec = K.sectionAt(spec, PF, s), p = K.ringPoint(sec, al);
    const ch = S.swim.chain; let b = 2, bd = 9; for (let k = 1; k < ch.length; k++) { const d = Math.abs(ch[k].xi - s); if (d < bd) { bd = d; b = k; } }
    const bone = ch[b].bone, bi = mb.bones.indexOf(bone), o = mb.tpl.bones[bi].p;
    r.bone = bone; r.ox = p[0] - o[0]; r.oy = p[1] - o[1]; r.oz = p[2] - o[2];
    const nl = hyp(p[1] - sec.yc, p[2]) || 1; r.ny = (p[1] - sec.yc) / nl; r.nz = p[2] / nl; r.belly = belly;
  }
  function spot(r, S) {                                                        // where its place is now: point, outward normal, the line of the host
    _v.set(r.ox, r.oy, r.oz).applyMatrix4(r.bone.matrixWorld);
    r.bone.getWorldQuaternion(_bq); _n.set(0, r.ny, r.nz).applyQuaternion(_bq); _x.set(1, 0, 0).applyQuaternion(_bq); void S;
  }
  function pose(im, i, r, sc) {                                                 // _x forward, _y up
    _z.crossVectors(_x, _y).normalize(); _y.crossVectors(_z, _x).normalize(); _m.makeBasis(_x, _y, _z); _m.scale(_s.set(sc, sc, sc)); _m.setPosition(r.x, r.y, r.z); im.setMatrixAt(i, _m);
  }
  const wantR = (t, n) => (t === 0 ? (n >= 3 ? 1 : 0) : t === 1 ? 2 : t === 2 ? 4 : MAXR), wantP = (t) => (t < 2 ? 0 : t === 2 ? min(3, MAXP) : MAXP);
  function join(S, list, kind) {
    const q = R() * TAU, len = S.swim.len * S.group.scale.x; list.push({ x: S.pos.x + cos(q) * (6 + len), y: S.pos.y - 4 - R() * 3, z: S.pos.z + sin(q) * (6 + len), vx: 0, vy: 0, vz: 0, fx: 1, fy: 0, fz: 0, mode: "come", t: 0, k: 0, sz: (kind ? 0.30 : 0.42) * (0.85 + R() * 0.35), ph: R() * TAU, next: 14 + R() * 26, bone: null, side: list.length % 2 ? 1 : -1, n: list.length });
  }
  function chase(r, tx, ty, tz, hv, S, sp, dt) {                                // it swims, and never through its host
    let dx = tx - r.x, dy = ty - r.y, dz = tz - r.z; const d = hyp(dx, dy, dz) || 1, v = min(sp, d * 5), k = ez(6, dt);
    const wx = dx / d * v + hv.x, wy = dy / d * v + hv.y, wz = dz / d * v + hv.z; r.vx += (wx - r.vx) * k; r.vy += (wy - r.vy) * k; r.vz += (wz - r.vz) * k;
    r.x += r.vx * dt; r.y = min(r.y + r.vy * dt, seaY(r.x, r.z) - 0.12); r.z += r.vz * dt;
    const l = hyp(r.vx, r.vy, r.vz); if (l > 0.3) { const e = ez(7, dt); r.fx += (r.vx / l - r.fx) * e; r.fy += (r.vy / l - r.fy) * e; r.fz += (r.vz / l - r.fz) * e; }
    return d;
  }
  const HV = { x: 0, y: 0, z: 0, px: null, py: 0, pz: 0 };
  function mouth(S, o) { const l = S.swim.len * S.group.scale.x * 0.5; o.x = S.pos.x + cos(S.heading) * l; o.y = S.pos.y; o.z = S.pos.z + sin(S.heading) * l; return o; }
  const _o = { x: 0, y: 0, z: 0 };
  function tick(dt, Q) {
    const S = Q.shark, B = meshes(); U.value += dt;
    if (S !== host) { host = S; HV.px = null; for (const r of L) { r.bone = null; r.mode = "come"; r.t = 0; } }
    const px = S.pos.x, py = S.pos.y, pz = S.pos.z;
    if (HV.px != null && hyp(px - HV.px, pz - HV.pz) < 6) { const k = ez(12, dt); HV.x += ((px - HV.px) / dt - HV.x) * k; HV.y += ((py - HV.py) / dt - HV.y) * k; HV.z += ((pz - HV.pz) / dt - HV.z) * k; } else HV.x = HV.y = HV.z = 0;
    HV.px = px; HV.py = py; HV.pz = pz;
    const speed = hyp(HV.x, HV.z), len = S.swim.len * S.group.scale.x, tier = Q.tier || 0;
    if (Q.eaten > eaten) feedT = 3.2; eaten = Q.eaten || 0; feedT = max(0, feedT - dt);
    // the pod: they know it by its clicks long before it is in sight
    let od = 1e9; const W = CBZ.sharkLife ? CBZ.sharkLife.hunters : []; for (let i = 0; i < W.length; i++) { const o = W[i]; if (!o.dead && o.species.id === "orca") od = min(od, hyp(o.pos.x - px, o.pos.z - pz)); }
    fear += ((od < 62 ? 1 : 0) - fear) * ez(od < 62 ? 3 : 0.4, dt);
    if ((addT -= dt) <= 0) { addT = 5 + R() * 7; if (fear < 0.3) { if (L.length < wantR(tier, eaten)) join(S, L, 0); else if (P.length < wantP(tier)) join(S, P, 1); } }
    S.group.updateMatrixWorld(true); mouth(S, _o);
    const far = CBZ.camera && hyp(CBZ.camera.position.x - px, CBZ.camera.position.z - pz) > 60;
    B.rem.count = 0; B.pil.count = 0;
    for (let i = 0; i < L.length; i++) {
      const r = L[i]; r.t += dt; const big = clamp(len / 5, 0.8, 1.5) * r.sz;
      if (!r.bone) anchor(S, r, fear > 0.5);
      spot(r, S);
      const cx = _v.x, cy = _v.y, cz = _v.z, nx = _n.x, ny = _n.y, nz = _n.z;
      if (r.mode === "on") {
        // held by the crown of its head: its back is to the host, its belly to the sea
        r.k = min(1, r.k + dt * 4); r.x += (cx + nx * 0.052 * big - r.x) * (r.k < 1 ? ez(18, dt) : 1); r.y += (cy + ny * 0.052 * big - r.y) * (r.k < 1 ? ez(18, dt) : 1); r.z += (cz + nz * 0.052 * big - r.z) * (r.k < 1 ? ez(18, dt) : 1);
        r.fx = _x.x; r.fy = _x.y; r.fz = _x.z; _y.set(-nx, -ny, -nz);
        const sway = 0.10 * sin(U.value * 2.3 + r.ph) * (1 - clamp(speed / 9, 0, 0.8)); _z.crossVectors(_x, _y); _x.addScaledVector(_z, sway).normalize();
        r.next -= dt;
        if (feedT > 2.4 && speed < 9 && R() < dt * 5) { r.mode = "feed"; r.t = 0; }
        else if ((fear > 0.5 && !r.belly && R() < dt * 2.2) || (r.next <= 0 && speed < 7)) { anchor(S, r, fear > 0.5); r.mode = "move"; r.t = 0; r.next = 14 + R() * 30; }
      } else {
        let tx, ty, tz, sp = 7 + speed * 0.25;
        if (r.mode === "feed") { const q = U.value * 3.1 + r.ph; tx = _o.x + sin(q) * (0.8 + len * 0.12); ty = _o.y + sin(q * 1.7) * 0.7 - 0.3; tz = _o.z + cos(q * 1.3) * (0.8 + len * 0.12); sp = 9; if (r.t > 2.4 + r.sz * 2 || feedT <= 0) { r.mode = "come"; r.t = 0; anchor(S, r, fear > 0.5); } }
        else { const off = clamp(hyp(cx - r.x, cy - r.y, cz - r.z) * 0.35, 0.10, 1.2); tx = cx + nx * off; ty = cy + ny * off; tz = cz + nz * off; }
        const d = chase(r, tx, ty, tz, HV, S, sp, dt);
        if (r.mode !== "feed" && d < 0.28) { r.mode = "on"; r.k = 0; }
        if (d > 40) { r.x = px - cos(S.heading) * (len + 8); r.y = py - 5; r.z = pz - sin(S.heading) * (len + 8); }
        _x.set(r.fx, r.fy, r.fz).normalize(); _y.set(0, 1, 0);
      }
      if (!far) pose(B.rem, B.rem.count++, r, big);
    }
    for (let i = 0; i < P.length; i++) {
      const r = P[i], big = clamp(len / 5.5, 0.9, 1.5) * r.sz, h = S.heading, a = U.value * 0.9 + r.ph, hide = fear > 0.5; let f, s, u;
      if (hide) { f = -len * 0.26 - 0.12 * i; s = r.side * 0.18 * len * 0.35; u = -len * 0.115 - 0.12; }
      else if (feedT > 0.4) { f = 0.3 + sin(a * 3.3) * 0.7; s = cos(a * 2.9) * 0.9; u = sin(a * 4.1) * 0.6; }
      else { f = 0.28 + 0.30 * (i >> 1) + 0.12 * sin(a); s = r.side * (0.24 + 0.16 * (i % 3)) + 0.10 * sin(a * 1.7); u = 0.10 * sin(a * 1.3) + (i % 3 - 1) * 0.16; }
      const d = chase(r, _o.x + cos(h) * f - sin(h) * s, _o.y + u, _o.z + sin(h) * f + cos(h) * s, HV, S, 10 + speed * 0.3, dt);
      if (d > 45) { r.x = _o.x - cos(h) * (len + 8); r.y = _o.y - 5; r.z = _o.z - sin(h) * (len + 8); }
      if (speed > 1) { const e = ez(6, dt); r.fx += (cos(h) - r.fx) * e; r.fy += (0 - r.fy) * e; r.fz += (sin(h) - r.fz) * e; }
      _x.set(r.fx, r.fy, r.fz).normalize(); _y.set(0, 1, 0);
      if (!far) pose(B.pil, B.pil.count++, r, big);
    }
    for (const im of [B.rem, B.pil]) { im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; }
  }
  function clear() { L.length = P.length = 0; host = null; eaten = 0; fear = 0; addT = 6; feedT = 0; HV.px = null; if (M) { M.rem.visible = M.pil.visible = false; M.rem.count = M.pil.count = 0; } }
  let match = -1;
  // after wildlife_tame.js has put the ridden shark where it is (@49.8) and the match has stepped (@94)
  CBZ.onAlways(94.4, function (dt) {
    const Q = CBZ.sharkSim;
    if (g.mode !== "sharksim" || !Q || g.state === "title") { if (match >= 0) { clear(); match = -1; } return; }
    if (g.state !== "playing" || !Q.on) return;
    if (match !== Q.match) { clear(); match = Q.match; }
    if (!Q.shark || Q.shark.dead || !Q.shark.swim || !mbOf(Q.shark) || !CBZ.marineBodyKit) { if (M) M.rem.visible = M.pil.visible = false; return; }
    tick(!dt || dt > 0.5 ? 0.05 : min(dt, 0.1), Q);
  });
  CBZ.sharkRiders = { list: L, pilots: P, read: function () { const m = {}; for (const r of L) m[r.mode] = (m[r.mode] || 0) + 1; return { rem: L.length, pil: P.length, modes: m, belly: L.filter((r) => r.belly).length, fear: +fear.toFixed(2) }; } };
})();
