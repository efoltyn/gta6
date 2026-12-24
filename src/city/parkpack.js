/* ============================================================
   city/parkpack.js — A MACHINE THAT STANDS STILL IS A FEW MESHES, NOT SEVENTY.

   A missile launcher is 72 draws and a rocket launcher 36: every ram, jack, rim and
   hatch is a part of its own, because it moves. Four of them stood behind Fort
   Brandt's earth walls and cost more than the rest of that corner together, with
   nobody in them.

   While one stands and nothing about it stirs, the very same corners are drawn out of
   one buffer a material: what has only a colour goes together (its colour in its
   corners), camouflage, glass, lamps and writing each by themselves. It is the same
   shape to the millimetre at every distance, so nothing pops, near or far. The moment
   anything moves it (city/unitmodels.js animateUnit, the hand on the door, a crane)
   its own parts are back, in the same frame.

   MADE A SPOONFUL AT A TIME: at most BUDGET ms a frame, one machine after the other.
   Two of a kind in the same attitude share one. Twenty bytes a corner (twenty-eight
   with a picture on it). Thrown away when the player is far, or the base is.

     CBZ.parkPack = { ask(group)   pack it when there is time
                      wake(group)  its own parts, now
                      drop()       free what no machine shows any more
                      stats() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE) return;
  const BUDGET = 1.6, CHUNK = 500, R = 24, SHAPES = {}, Q = [];       // (R: metres from the machine's middle a corner may be: 0.7 mm steps)
  const clock = function () { return typeof performance !== "undefined" ? performance.now() : Date.now(); };
  const bare = function (m) { return m.isMeshLambertMaterial && !m.map && !m.transparent && !m.alphaTest && !(m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0) && m.side !== THREE.DoubleSide; };
  const seen = function (o, top) { for (let p = o; p && p !== top; p = p.parent) if (!p.visible) return false; return true; };
  // what its look hangs on: the kind, the paint, which parts are out and how they stand
  function signature(g) {
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), m = new THREE.Matrix4(); let h = 2166136261, n = 0; const mix = function (v) { h = Math.imul(h ^ (v | 0), 16777619); };
    g.traverse(function (o) {
      if (!o.isMesh || !seen(o, g) || !o.geometry || !o.geometry.attributes.position) return; n++; m.multiplyMatrices(inv, o.matrixWorld); const e = m.elements; for (let i = 0; i < 16; i++) mix(Math.round(e[i] * 400)); mix(o.geometry.id); mix(o.material.id);
      if (o.isInstancedMesh) { mix(o.count); const a = o.instanceMatrix.array; for (let i = 0; i < o.count * 16; i++) mix(Math.round(a[i] * 400)); }
    });
    return (g.userData.unitId || "?") + ":" + n + ":" + (h >>> 0).toString(36);
  }
  // the buffers, corner after corner; hands back after every CHUNK of them
  function* bake(g) {
    g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), sets = new Map(), crew = CBZ.baseKit && CBZ.baseKit.fusedMat ? CBZ.baseKit.fusedMat() : null; if (!crew) return null;
    g.traverse(function (o) {
      if (!o.isMesh || !seen(o, g) || Array.isArray(o.material) || !o.geometry || !o.geometry.attributes.position) return; const flat = bare(o.material), mat = flat ? crew : o.material, S = sets.get(mat) || sets.set(mat, { mat: mat, flat: flat, n: 0, L: [], order: o.renderOrder, cast: false }).get(mat);
      const q = o.geometry, c = q.index ? q.index.count : q.attributes.position.count, k = o.isInstancedMesh ? o.count : 1; S.cast = S.cast || o.castShadow;
      for (let i = 0; i < k; i++) { const m = new THREE.Matrix4(); if (o.isInstancedMesh) { o.getMatrixAt(i, m); if (Math.abs(m.determinant()) < 1e-9) continue; m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld); m.premultiply(inv); S.L.push({ g: q, m: m, c: c, col: flat ? o.material.color : null }); S.n += c; }
    });
    yield; const out = [], v = new THREE.Vector3(), nm = new THREE.Matrix3(); let since = 0;
    for (const S of sets.values()) {
      if (!S.n) continue; const P = new Int16Array(S.n * 4), N = new Int8Array(S.n * 4), K = new Uint16Array(S.n * 4), U = S.mat.map ? new Float32Array(S.n * 2) : null, box = new THREE.Box3(); let o = 0; yield;
      for (const J of S.L) {
        const A = J.g.attributes, ix = J.g.index ? J.g.index.array : null, p = A.position, r = A.normal, k = A.color, u = A.uv, c = J.col; nm.getNormalMatrix(J.m); const mirror = J.m.determinant() < 0;
        for (let i = 0; i < J.c; i++, o++) {
          let a = mirror ? i - i % 3 + 2 - i % 3 : i; if (ix) a = ix[a];
          v.fromBufferAttribute(p, a).applyMatrix4(J.m); box.expandByPoint(v); P[o * 4] = Math.round(v.x / R * 32767); P[o * 4 + 1] = Math.round(v.y / R * 32767); P[o * 4 + 2] = Math.round(v.z / R * 32767);
          v.fromBufferAttribute(r, a).applyMatrix3(nm).normalize(); N[o * 4] = Math.round(v.x * 127); N[o * 4 + 1] = Math.round(v.y * 127); N[o * 4 + 2] = Math.round(v.z * 127);
          // (its colours are light, not paint: a byte of it is too coarse for black rubber)
          const x = k ? k.getX(a) : 1, y = k ? k.getY(a) : 1, z = k ? k.getZ(a) : 1; K[o * 4] = Math.min(65535, (c ? c.r : 1) * x * 65535); K[o * 4 + 1] = Math.min(65535, (c ? c.g : 1) * y * 65535); K[o * 4 + 2] = Math.min(65535, (c ? c.b : 1) * z * 65535);
          if (U && u) { U[o * 2] = u.getX(a); U[o * 2 + 1] = u.getY(a); }
          if (++since >= CHUNK) { since = 0; yield; }
        }
      }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.BufferAttribute(P, 4, true)); q.setAttribute("normal", new THREE.BufferAttribute(N, 4, true)); if (S.mat.vertexColors) q.setAttribute("color", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(K, 4), 3, 0, true));      // (three of the four: with an alpha it would be another shader)
      if (U) q.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      box.min.divideScalar(R); box.max.divideScalar(R); q.boundingBox = box; q.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      out.push({ g: q, mat: S.mat, cast: S.cast && !S.mat.transparent, order: S.order, bytes: S.n * (12 + (U ? 8 : 0) + (S.mat.vertexColors ? 8 : 0)) }); yield;
    }
    return out;
  }
  function show(g, sig, L) {
    const top = new THREE.Group(), hid = []; top.name = "stood"; top.scale.setScalar(R);
    L.forEach(function (q) { const m = new THREE.Mesh(q.g, q.mat); m.name = "stood:" + (q.mat.map ? "picture" : "flat"); m.userData._fleetCast = q.cast; m.castShadow = q.cast && g.userData._fleetSh !== false; m.receiveShadow = true; m.renderOrder = q.order; m.raycast = function () {}; top.add(m); });      // (a ray still finds its real parts)
    g.children.forEach(function (c) { if (c.visible) { hid.push(c); c.visible = false; } }); g.add(top); top.updateMatrixWorld(true); g.userData.stood = { top: top, hid: hid, sig: sig }; SHAPES[sig].use++;
  }
  function wake(g) {
    const s = g && g.userData.stood; if (g) g.userData._standAsk = false; if (!s) return; g.userData.stood = null; s.hid.forEach(function (c) { c.visible = true; }); g.remove(s.top); if (SHAPES[s.sig]) SHAPES[s.sig].use--;
  }
  function ask(g) { if (!g || g.userData.stood || g.userData._standAsk) return; g.userData._standAsk = true; Q.push({ g: g, it: null, sig: null }); }
  function drop() { for (const k in SHAPES) if (SHAPES[k].use <= 0) { SHAPES[k].L.forEach(function (q) { q.g.dispose(); }); delete SHAPES[k]; } }
  let worst = 0;
  function step() {
    const t0 = clock();
    while (Q.length && clock() - t0 < BUDGET) {
      const j = Q[0], g = j.g; if (!g.parent || !g.userData._standAsk) { Q.shift(); continue; }
      if (!j.it) { g.updateMatrixWorld(true); j.sig = signature(g); if (SHAPES[j.sig]) { show(g, j.sig, SHAPES[j.sig].L); Q.shift(); continue; } j.it = bake(g); continue; }
      const r = j.it.next(); if (!r.done) continue; Q.shift(); if (!r.value) continue; SHAPES[j.sig] = { L: r.value, use: 0 }; show(g, j.sig, r.value);
    }
    worst = Math.max(worst, clock() - t0);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(55.14, function () { if (Q.length) step(); });
  CBZ.parkPack = { ask: ask, wake: wake, drop: drop, step: step, stats: function () { let b = 0, n = 0; for (const k in SHAPES) { n++; SHAPES[k].L.forEach(function (q) { b += q.bytes; }); } return { shapes: n, kB: Math.round(b / 1024), waiting: Q.length, worst: +worst.toFixed(2) }; } };
})();
