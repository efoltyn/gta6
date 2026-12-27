/* ============================================================
   world/shark_floor.js: THE BOTTOM OF SHARK SIM'S SEA, laid out in places.

   The island stands on a shelf that falls away steeply all round. Off the pier
   it was sand and a stray rock the whole way. Now a shark learns the coast:

     REEF     two stretches of coral on boulders, down to twenty metres, with
              small bright fish hanging over every head. They live in it: come
              near and each cloud pours down into the branches and is gone, and
              comes out again by ones when the water has been quiet a while.
              By night nearly all of them are asleep in the branches.
     KELP     two forests, holdfast to surface. A shark that is not bleeding
              can lose a hunting pod in there: the orcas cannot see through it.
     GRASS    low meadows in the shallows.
     SAND     what is left, and what lies under it (modes/shark_life.js).
     THE WRECK a fishing boat on her side at the edge of the drop.

   Shapes: city/sea_life.js (CBZ.seaLifeShapes), one instanced mesh per shape
   and place. Placed once from the coast line itself; nothing is random.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.sharkFloor) return;
  const g = CBZ.game, PHONE = !!CBZ.isMobileDevice, TAU = Math.PI * 2;
  const sin = Math.sin, cos = Math.cos, min = Math.min, max = Math.max, hyp = Math.hypot;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ez = (k, dt) => 1 - Math.exp(-k * dt);
  const H = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5);
  const arena = () => CBZ.surv && CBZ.surv.arena, seaY = (x, z) => (CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : -0.8);
  // bearings round the island (rad from +X, the pier is at 0.30, the seals' rock near 3.15)
  const ZONES = [
    { k: "reef", a0: 1.36, a1: 2.36 }, { k: "reef", a0: 4.02, a1: 4.58 },
    { k: "kelp", a0: 2.60, a1: 2.96 }, { k: "kelp", a0: 5.02, a1: 5.44 },
    { k: "grass", a0: 0.46, a1: 0.86 }, { k: "grass", a0: 3.38, a1: 3.70 }, { k: "grass", a0: 4.82, a1: 5.0 }, { k: "grass", a0: 5.80, a1: 6.1 },
  ];
  const WRECK_A = 4.80;
  function zoneAt(x, z) {
    const A = arena(); if (!A) return "sand"; let a = Math.atan2(z - A.center.z, x - A.center.x); if (a < 0) a += TAU;
    for (const q of ZONES) if (a > q.a0 && a < q.a1) return q.k;
    return "sand";
  }

  const U = { value: 0 }; let F = null;
  function material(sway) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.name = sway ? "sea floor sway" : "sea floor";
    if (sway) {
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uSeaT = U;
        // the swell goes over the top of it and it goes with the swell, most at the tip
        sh.vertexShader = "attribute float aSway;\nuniform float uSeaT;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\n{ vec3 io = instanceMatrix[3].xyz; float ph = io.x * 0.21 + io.z * 0.17, w = aSway * aSway;\n transformed.x += w * (0.34 * sin(uSeaT * 0.62 + ph + position.y * 1.7) + 0.09 * sin(uSeaT * 1.7 + ph * 2.0 + position.y * 4.0));\n transformed.z += w * 0.24 * cos(uSeaT * 0.5 + ph * 1.3 + position.y * 1.5); }\n#endif");
      };
      m.customProgramCacheKey = () => "shark-floor-sway";
    }
    return CBZ.waterCausticMaterial ? CBZ.waterCausticMaterial(m) || m : m;
  }
  // a small deep-bodied fish, nose +X, 1 long
  function damsel() {
    const V = [], I = [], K = [], ring = [[0.46, 0.03, 0.02], [0.28, 0.20, 0.075], [0.04, 0.27, 0.09], [-0.18, 0.17, 0.05], [-0.32, 0.055, 0.02]];
    for (const r of ring) for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; V.push(r[0], sin(a) * r[1], cos(a) * r[2]); const c = 0.72 + 0.28 * sin(a); K.push(c, c, c); }
    for (let i = 0; i + 1 < ring.length; i++) for (let j = 0; j < 6; j++) { const a = i * 6 + j, b = i * 6 + (j + 1) % 6; I.push(a, b, a + 6, b, b + 6, a + 6); }
    const bl = (P) => { const b = V.length / 3; for (const p of P) { V.push(p[0], p[1], 0); K.push(0.8, 0.8, 0.8); } I.push(b, b + 1, b + 2); };
    bl([[-0.30, 0.05], [-0.52, 0.22], [-0.42, 0]]); bl([[-0.30, -0.05], [-0.42, 0], [-0.52, -0.22]]); bl([[0.16, 0.22], [-0.14, 0.38], [-0.22, 0.13]]); bl([[-0.02, -0.24], [-0.20, -0.34], [-0.22, -0.12]]);
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(V, 3)); G.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); G.setIndex(I); G.computeVertexNormals(); return G;
  }
  const COAT = [[0.16, 0.32, 0.85], [0.95, 0.72, 0.10], [0.92, 0.38, 0.12], [0.62, 0.70, 0.78], [0.35, 0.22, 0.60], [0.12, 0.60, 0.62]];
  const PAINT = [[0.50, 0.40, 0.26], [0.42, 0.47, 0.27], [0.56, 0.38, 0.48], [0.70, 0.46, 0.30], [0.36, 0.44, 0.50], [0.80, 0.42, 0.35], [0.62, 0.55, 0.38]];

  function build() {
    const A = arena(), S = CBZ.sharkSeaScene, SH = CBZ.seaLifeShapes;
    if (F || !A || !S || !S.built || !S.waterlineAt || !SH) return !!F;
    const root = new THREE.Group(); root.name = "shark sea floor"; root.userData.terrain = true;
    const cx = A.center.x, cz = A.center.z, sea = CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : -0.8, gy = (x, z) => A.groundHeightAt(x, z);
    const still = material(false), sway = material(true), geo = {};
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const heads = [], parts = [];
    function lay(kind, L) {
      if (!L.length) return; const G = geo[kind] || (geo[kind] = SH[kind]()), im = new THREE.InstancedMesh(G, kind === "weed" || kind === "kelp" ? sway : still, L.length); im.name = "floor " + kind;
      L.forEach(function (o, i) { q.setFromEuler(e.set(o.tx || 0, o.yaw, o.tz || 0, "YXZ")); im.setMatrixAt(i, m4.compose(v.set(o.x, o.y, o.z), q, s.set(o.w, o.h, o.w))); im.setColorAt(i, c.setRGB(o.c[0], o.c[1], o.c[2])); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.boundingSphere.radius += 2; im.castShadow = im.receiveShadow = false; im.userData.terrain = true; root.add(im); parts.push(im);
    }
    // a point off the coast: bearing, and how deep the water is there
    const out = {}; function at(a, d) { let lo = S.waterlineAt(a), hi = lo + 110; for (let k = 0; k < 12; k++) { const r = (lo + hi) / 2; if (sea - gy(cx + cos(a) * r, cz + sin(a) * r) < d) lo = r; else hi = r; } out.x = cx + cos(a) * lo; out.z = cz + sin(a) * lo; out.y = gy(out.x, out.z); return out; }
    const slope = (x, z) => { const h = gy(x, z); return [Math.atan2(gy(x, z + 1) - h, 1), -Math.atan2(gy(x + 1, z) - h, 1)]; };
    // laid out a stretch of coast at a time (about sixty metres), so that what is out of sight is one test each and not drawn
    const SEG = 0.22;
    ZONES.forEach(function (Z, zi) {
      const nseg = Math.max(1, Math.round((Z.a1 - Z.a0) / SEG));
      for (let q = 0; q < nseg; q++) {
        const B = { stone: [], horn: [], dome: [], weed: [], kelp: [] }, a0 = Z.a0 + (Z.a1 - Z.a0) * q / nseg, sp = (Z.a1 - Z.a0) / nseg;
        (Z.k === "reef" ? reef : Z.k === "kelp" ? forest : meadow)(B, a0, sp, sp * 275, 1000 + zi * 100 + q);
        for (const k in B) lay(k, B[k]);
      }
    });
    /* THE REEF grows the way reefs do on a shore with a swell: in spurs, ridges of
       it running straight out from the shallows down the slope, with lanes of
       bare sand in between that a shark can swim up. Boulders make the ridge,
       plates and brains cover its shoulders, antlers stand along the top where
       the light is, and fans on the deep end of it. */
    function reef(B, a0, sp, Lm, id) {
      const ns = Math.max(2, Math.round(Lm / 11.5));
      for (let i = 0; i < ns; i++) {
        const a1 = a0 + sp * (i + 0.25 + 0.5 * H(i, id, 1101)) / ns, deep = 8 + 10 * H(i, id, 1102), bend = (H(i, id, 1103) - 0.5) * 0.035, fat = 0.75 + 0.5 * H(i, id, 1104), N = Math.round((PHONE ? 7 : 12) * (0.7 + 0.5 * H(i, id, 1105))), P0 = PAINT[(H(i, id, 1106) * PAINT.length) | 0], P1 = PAINT[(H(i, id, 1107) * PAINT.length) | 0];
        for (let k = 0; k < N; k++) {
          const t = (k + 0.4 * H(k, id + i, 1108)) / N, d = 2.3 + deep * t, a = a1 + bend * sin(t * 4.2) + (H(k, id + i, 1109) - 0.5) * 0.006, p = at(a, d); if (S.blockedAt(p.x, p.z, 2)) continue;
          const x = p.x, y = p.y, z = p.z, w = fat * (1.3 + 1.3 * H(k, id + i, 1110)) * (1 - 0.35 * t), st = slope(x, z), g0 = 0.75 + 0.35 * H(k, id + i, 1111), dim = 1 - min(0.55, d / 34), top = 0.38 * w;
          B.stone.push({ x: x, y: y - 0.22 * w, z: z, yaw: H(k, id + i, 1112) * TAU, w: w, h: w * 1.1, tx: st[0] * 0.6, tz: st[1] * 0.6, c: [g0 * 0.95, g0 * 0.88, g0 * 0.74] });
          const nc = (PHONE ? 3 : 5) + ((H(k, id + i, 1113) * 3) | 0);
          for (let m = 0; m < nc; m++) {
            const s0 = k * 100 + m, q = m * 2.4 + H(s0, id + i, 1114) * 1.6, r = w * (m < 2 ? 0.30 * H(s0, id + i, 1115) : 0.5 + 0.6 * H(s0, id + i, 1115)), px = x + cos(q) * r, pz = z + sin(q) * r, on = r < w * 0.6, py = on ? y + top - 0.30 * r : gy(px, pz) - 0.04, pick = H(s0, id + i, 1116), col = pick < 0.5 ? P0 : pick < 0.8 ? P1 : PAINT[(H(s0, id + i, 1117) * PAINT.length) | 0], shade = dim * (0.8 + 0.4 * H(s0, id + i, 1118)), c1 = [col[0] * shade, col[1] * shade, col[2] * shade], big = H(s0, id + i, 1119), kind = H(s0, id + i, 1120);
            if (d > 9 && kind < 0.28) B.weed.push({ x: px, y: py - 0.03, z: pz, yaw: q, w: 0.7 + 0.5 * big, h: 0.8 + 0.7 * big, c: [c1[0] * 1.5, c1[1] * 0.7, c1[2] * 1.5] });                 // sea fans and whips
            else if (kind < 0.62) B.horn.push({ x: px, y: py - 0.05, z: pz, yaw: q, w: 0.5 + 0.8 * big, h: (0.5 + 0.8 * big) * (0.7 + 0.6 * H(s0, id + i, 1121)), c: c1 });
            else if (kind < 0.82) B.dome.push({ x: px, y: py - 0.06, z: pz, yaw: q, w: 0.8 + 1.0 * big, h: 0.25 + 0.2 * big, tx: st[0], tz: st[1], c: c1 });                                      // plates
            else B.dome.push({ x: px, y: py - 0.08, z: pz, yaw: q, w: 0.35 + 0.6 * big, h: 0.45 + 0.7 * big, c: c1 });
          }
          if (d < 15.5 && k % 2 === (i & 1)) heads.push({ x: x, y: y + top + 0.3, z: z, r: 0.5 + 0.45 * w, n: 0, c: COAT[(H(k, id + i, 1122) * COAT.length) | 0], quiet: 9, k: 1 });
        }
      }
    }
    /* THE KELP stands in clumps off holdfasts, thick enough between them that
       what is ten metres in is a shadow, with lanes a big shark can thread. */
    function forest(B, a0, sp, Lm, id) {
      const nc = Math.max(3, Math.round(Lm / 4.4));
      for (let i = 0; i < nc; i++) {
        const ca = a0 + sp * H(i, id, 1201), cd = 4.2 + 12.5 * Math.pow(H(i, id, 1202), 0.85), c0 = at(ca, cd), cx1 = c0.x, cz1 = c0.z, n = (PHONE ? 2 : 4) + ((H(i, id, 1203) * 4) | 0);
        for (let k = 0; k < n; k++) {
          const q = k * 2.4 + H(k, id + i, 1204) * 1.8, r = 0.5 + 2.4 * H(k, id + i, 1205), x = cx1 + cos(q) * r, z = cz1 + sin(q) * r, y = gy(x, z), d = sea - y; if (d < 3 || S.blockedAt(x, z, 0.6)) continue;
          const h = min(d - 0.35, 6 + 13 * H(k, id + i, 1206)), g0 = 0.75 + 0.5 * H(k, id + i, 1207);
          B.kelp.push({ x: x, y: y - 0.1, z: z, yaw: q, w: 2.3 + h * 0.15, h: h, c: [g0 * 1.15, g0, g0 * 0.8] });
          if (k < 2) B.stone.push({ x: x + 0.3, y: y - 0.2, z: z, yaw: q, w: 0.5 + 0.7 * H(k, id + i, 1208), h: 0.8, c: [0.7, 0.72, 0.6] });
        }
        for (let k = 0; k < (PHONE ? 1 : 3); k++) { const q = H(k, id + i, 1209) * TAU, r = 1 + 3 * H(k, id + i, 1210), x = cx1 + cos(q) * r, z = cz1 + sin(q) * r; B.weed.push({ x: x, y: gy(x, z) - 0.05, z: z, yaw: q, w: 1.4, h: 0.9 + H(k, id + i, 1211), c: [0.75, 0.6, 0.45] }); }
      }
    }
    // grass: beds with ragged edges, not one blade everywhere
    function meadow(B, a0, sp, Lm, id) {
      const nb = Math.max(2, Math.round(Lm / 7));
      for (let i = 0; i < nb; i++) {
        const c0 = at(a0 + sp * H(i, id, 1301), 2 + 6 * H(i, id, 1302)), bx = c0.x, bz = c0.z, R0 = 2.6 + 3.2 * H(i, id, 1303), n = Math.round(R0 * R0 * (PHONE ? 0.9 : 2.2));
        for (let k = 0; k < n; k++) {
          const q = H(k, id + i, 1304) * TAU, r = R0 * Math.sqrt(H(k, id + i, 1305)), x = bx + cos(q) * r * 1.4, z = bz + sin(q) * r, y = gy(x, z); if (sea - y < 1.5) continue; const g0 = 0.7 + 0.5 * H(k, id + i, 1306), e = 1 - 0.45 * r / R0;
          B.weed.push({ x: x, y: y - 0.05, z: z, yaw: q * 3, w: 1.3 + 0.7 * H(k, id + i, 1307), h: (0.8 + 0.8 * H(k, id + i, 1308)) * e, c: [g0 * 0.9, g0, g0 * 0.7] });
        }
      }
    }
    // the wreck: along the slope, heeled down it
    const w = at(WRECK_A, 24), yaw = -WRECK_A, W = { x: w.x, y: w.y - 0.3, z: w.z, yaw: yaw, ux: -sin(WRECK_A), uz: cos(WRECK_A), nx: cos(WRECK_A), nz: sin(WRECK_A) };
    const wm = new THREE.Mesh(SH.wreck(), still); wm.name = "floor wreck"; wm.scale.setScalar(1.25); wm.rotation.set(0, yaw, -0.42, "YXZ"); wm.position.set(W.x, W.y, W.z); wm.userData.terrain = true; root.add(wm); wm.geometry.computeBoundingSphere(); parts.push(wm);
    for (let k = 0; k < 3; k++) heads.push({ x: W.x + W.ux * (k - 1) * 4.5, y: W.y + 2.6, z: W.z + W.uz * (k - 1) * 4.5, r: 1.5, n: 0, c: COAT[k === 1 ? 3 : 1], quiet: 9, k: 1, far: 1 });
    A.root.add(root);
    // the small fish, shared out over the heads
    const N = PHONE ? 90 : 240, fish = []; const fm = new THREE.InstancedMesh(damsel(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), N); fm.material.name = "reef fish"; fm.name = "reef fish"; fm.count = 0; fm.frustumCulled = false; fm.userData.dynamic = true; fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fm.setColorAt(0, c.setRGB(1, 1, 1)); root.add(fm);
    F = { root: root, wreck: W, heads: heads, parts: parts, sightT: 0, fish: fish, fm: fm, N: N, scanT: 0 };
    return true;
  }

  // ---- the clouds over the coral ---------------------------------------------
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YZX"), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  function seat(f, h, fresh) { f.h = h; f.t = Math.random() * TAU; f.r = (0.25 + Math.random() * 0.75) * h.r; f.u = Math.random() * 1.15; f.w = (0.5 + Math.random() * 0.9) * (Math.random() < 0.5 ? -1 : 1); f.in = h.quiet < 3 ? 1 : 0; f.nerve = Math.random(); f.x = h.x; f.y = h.y - 0.3; f.z = h.z; f.sz = 0.075 + Math.random() * 0.07; f.fresh = fresh; h.n++; }
  function clouds(dt, C) {
    const T = U.value, dark = (CBZ.nightAmount || 0) > 0.6, fish = F.fish, L = CBZ.sharkLife ? CBZ.sharkLife.hunters : [];
    if ((F.scanT -= dt) <= 0) {                                                  // the heads near the eye have their fish; one left behind gives its own up
      F.scanT = 0.5; const near = F.heads.filter((h) => { h.d = hyp(h.x - C.x, h.y - C.y, h.z - C.z); return h.d < 34; }).sort((a, b) => a.d - b.d).slice(0, PHONE ? 7 : 14), per = Math.floor(F.N / max(1, PHONE ? 7 : 14));
      for (let i = fish.length - 1; i >= 0; i--) if (near.indexOf(fish[i].h) < 0) { fish[i].h.n--; fish.splice(i, 1); }
      for (const h of near) while (h.n < per && fish.length < F.N) { const f = {}; seat(f, h, 1); fish.push(f); }
      for (const h of near) { let d = 99; for (const o of L) if (!o.dead) d = min(d, hyp(o.pos.x - h.x, midY(o) - h.y, o.pos.z - h.z) - (o.swim ? o.swim.len * o.group.scale.x * 0.35 : 1)); if (d < 4.6) { if (h.quiet > 3 && h.d < 16 && CBZ.sfxAt) { try { CBZ.sfxAt("splash", h.x, h.z, { volume: 0.05, rate: 1.8, y: h.y }); } catch (e) {} } h.quiet = 0; } }
      F.near = near;
    }
    for (const h of F.near || []) h.quiet += dt;
    const im = F.fm; let n = 0;
    for (let i = 0; i < fish.length; i++) {
      const f = fish[i], h = f.h, hid = h.quiet < 2.6 + f.nerve * 5 || (dark && f.nerve > 0.12); f.t += dt * f.w * (hid ? 0.4 : 1);
      f.in += ((hid ? 1 : 0) - f.in) * ez(hid ? 9 + 5 * f.nerve : 1.1, dt);
      const k = 1 - f.in, r = f.r * (0.25 + 0.75 * k), bob = 0.12 * sin(T * 1.1 + f.nerve * 9), tx = h.x + cos(f.t) * r, ty = h.y - 0.75 * f.in + (f.u + bob) * k, tz = h.z + sin(f.t) * r, e = ez(hid ? 14 : 5, dt), vx = (tx - f.x) * e, vy = (ty - f.y) * e, vz = (tz - f.z) * e;
      f.x += vx; f.y += vy; f.z += vz; const l = hyp(vx, vz); if (l > 0.0008) { const a = Math.atan2(-vz, vx); let d = a - (f.a || 0); d -= TAU * Math.round(d / TAU); f.a = (f.a || 0) + d * ez(8, dt); f.p = clamp(Math.atan2(vy, l), -1, 1); }
      const z = f.sz * (h.far ? 1.5 : 1) * clamp(k * 3 + 0.02, 0, 1); if (z < 0.004) continue;
      _q.setFromEuler(_e.set(0, (f.a || 0) + 0.16 * sin(T * (hid ? 30 : 13) + f.nerve * 40), f.p || 0)); im.setMatrixAt(n, _m.compose(_v.set(f.x, f.y, f.z), _q, _s.set(z, z, z))); im.setColorAt(n, _c.setRGB(h.c[0], h.c[1], h.c[2])); n++;
    }
    im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
  }

  /* Under water nothing is seen past the water's own reach, so nothing past it is
     drawn; from the air the bed is seen through the surface only from near. */
  const _w = new THREE.Vector3();
  function sight(dt, c) {
    if ((F.sightT -= dt) > 0) return; F.sightT = 0.25;
    const wet = CBZ.cityCameraSubmerged && CBZ.cityCameraSubmerged(), reach = wet && CBZ.waterSight && CBZ.waterSight.maxRange ? min(95, CBZ.waterSight.maxRange()) : 80;
    for (const m of F.parts) { const b = m.boundingSphere || m.geometry.boundingSphere; _w.copy(b.center); if (!m.isInstancedMesh) _w.applyMatrix4(m.matrixWorld); m.visible = _w.distanceTo(c) - b.radius * (m.isInstancedMesh ? 1 : 1.25) < reach; }
  }
  const midY = (a) => a.pos.y + (CBZ.marineAxisUp ? CBZ.marineAxisUp(a) : 0);                 // the height the body is at (its pos is under it)
  // her hull is a hull: a shark goes round it (or over)
  function wreckSolid(S) {
    const W = F.wreck, dx = S.pos.x - W.x, dz = S.pos.z - W.z; if (dx * dx + dz * dz > 400) return; const P = CBZ.player, L = S.swim ? S.swim.len * S.group.scale.x * 0.5 : 1.4;
    for (const k of [0.8, 0]) {
      const x = dx + cos(S.heading) * L * k, z = dz + sin(S.heading) * L * k, u = x * W.ux + z * W.uz, n = x * W.nx + z * W.nz, y = midY(S) - W.y; if (Math.abs(u) > 9.6 || y > 3.3 || y < -3) continue;
      const w = 2.9 * (1 - 0.35 * Math.abs(u) / 9.6) + 0.3; if (Math.abs(n) >= w) continue;
      const out = (n >= 0 ? w - n : -w - n), k2 = clamp(out, -0.5, 0.5); S.pos.x += W.nx * k2; S.pos.z += W.nz * k2; if (P && P.pos) { P.pos.x = S.pos.x; P.pos.z = S.pos.z; } if (S._waterMove) { S._waterMove.x = S.pos.x; S._waterMove.z = S.pos.z; }
    }
  }
  // and a rock is the rock you see, not a circle round it (world/sea_scene.js S.skins): nose and shoulders come off its real side
  function rockSolid(S) {
    const Q = CBZ.sharkSeaScene, L = S.swim ? S.swim.len * S.group.scale.x : 2.8, P = CBZ.player; if (!Q || !Q.skins || !Q.skinR) return; const my = midY(S);
    for (const r of Q.skins) {
      if (hyp(S.pos.x - r.x, S.pos.z - r.z) > r.r + L) continue;
      for (let e = 0; e < 2; e++) {
        const f = e ? 0.12 : 0.46, w = L * (e ? 0.10 : 0.03) + 0.05, x = S.pos.x + cos(S.heading) * L * f - r.x, z = S.pos.z + sin(S.heading) * L * f - r.z, d = hyp(x, z) || 1, want = Q.skinR(r, my, x, z); if (!want || d >= want + w) continue;
        const k = min(want + w - d, 0.45); S.pos.x += x / d * k; S.pos.z += z / d * k; if (P && P.pos) { P.pos.x = S.pos.x; P.pos.z = S.pos.z; } if (S._waterMove) { S._waterMove.x = S.pos.x; S._waterMove.z = S.pos.z; }
      }
    }
  }
  /* LOST IN THE KELP. The pod hunts by eye at the end of it: a shark well inside
     the forest, not bleeding and with none of them on top of it, is a shark they
     have lost. (modes/shark_sim.js says each frame whether you may be hunted.) */
  let hidT = 0;
  function cover(S, dt) {
    let inside = zoneAt(S.pos.x, S.pos.z) === "kelp"; const surf = seaY(S.pos.x, S.pos.z), A = arena();
    if (inside) { const d = surf - A.groundHeightAt(S.pos.x, S.pos.z); if (d < 3 || d > 19) inside = false; }
    if (inside && CBZ.marineBleedingSev && CBZ.marineBleedingSev(S) > 0.15) inside = false;
    if (inside) { const L = CBZ.sharkLife ? CBZ.sharkLife.hunters : []; for (const o of L) if (!o.dead && o.species.id === "orca" && hyp(o.pos.x - S.pos.x, o.pos.z - S.pos.z) < 11) { inside = false; break; } }
    hidT = clamp(hidT + (inside ? dt : -dt * 3), 0, 3);
    if (hidT > 1.4) S.huntable = false;
  }
  CBZ.onAlways(94.1, function (dt) {
    const Q = CBZ.sharkSim, on = g.mode === "sharksim" && Q && g.state !== "title";
    if (!on) { if (F && F.root.visible) F.root.visible = false; hidT = 0; return; }
    if (!F && (g.state !== "playing" || !Q.on || !build())) return;
    const A = arena(); if (A && F.root.parent !== A.root) A.root.add(F.root); F.root.visible = true;
    if (g.state === "paused") return; dt = !dt || dt > 0.5 ? 0.05 : min(dt, 0.1); U.value += dt;
    const c = CBZ.camera && CBZ.camera.position; if (c) { sight(dt, c); clouds(dt, c); }
    if (Q.shark && !Q.shark.dead && g.state === "playing") { wreckSolid(Q.shark); rockSolid(Q.shark); cover(Q.shark, dt); }
  });
  CBZ.sharkFloor = { zoneAt: zoneAt, ZONES: ZONES, read: function () { return F ? { heads: F.heads.length, fish: F.fish.length, shown: F.fm.count, hidden: hidT > 1.4, wreck: [F.wreck.x, F.wreck.y, F.wreck.z].map((v) => +v.toFixed(1)) } : null; }, get F() { return F; } };
})();
