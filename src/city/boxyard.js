/* ============================================================
   city/boxyard.js: THE CONTAINERS OF A YARD ARE THINGS.

   An aircraft came down in the container port and the stacks stood there as if painted. The boxes are drawn as instances
   (city/kingsport_docks.js), the same number for the same box in every level of detail, so the very boxes that stand there
   are the ones that fly: nothing is added, nothing is taken away.

   CBZ.boxYard.strike({ x, y, z, dx, dz, v, mass })   something heavy and fast has come down there: what stands on its way is
                                                      thrown, what stood on that falls, what burns is black afterwards
   .reset(), .stats()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || CBZ.boxYard) return;
  const PHONE = CBZ.isMobileDevice || CBZ.deviceClass === "phone", MOST = PHONE ? 12 : 34;
  let seed = 9241; const rnd = function () { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, sr = function () { return rnd() * 2 - 1; };
  let Y = null;                                                  // { G, all: [box], grid: Map }
  const MOVE = [], _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Color(), ONE = new THREE.Vector3(1, 1, 1), CELL = 13;
  const key = function (x, z) { return Math.floor(x / CELL) + "," + Math.floor(z / CELL); };
  // known a block at a time while he is in that part of the country, so that nothing has to be counted in the moment itself
  function read(all) {
    if (!Y || !Y.G.parent) { const G = CBZ.scene && CBZ.scene.getObjectByName("kingsport-container-stacks"); if (!G) return null; MOVE.length = 0; Y = { G: G, all: [], grid: new Map(), next: 0 }; G.updateMatrixWorld(true); if (!all) return Y; }
    do { const lod = Y.G.children[Y.next]; if (!lod) return Y; Y.next++;
      if (!lod.levels || !lod.levels.length) continue; const by = {}; lod.levels.forEach(function (L) { L.object.children.forEach(function (m) { const k = /^containers-(\d+)-/.exec(m.name || ""); if (k && m.isInstancedMesh) (by[k[1]] || (by[k[1]] = [])).push(m); }); });
      for (const len in by) { const M = by[len], g = M[0].geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, mid = b.getCenter(new THREE.Vector3()), half = b.getSize(new THREE.Vector3()).multiplyScalar(0.5);
        for (let i = 0; i < M[0].count; i++) { M[0].getMatrixAt(i, _m); const q = new THREE.Quaternion(), at = new THREE.Vector3(); _m.decompose(at, q, _v); const c = mid.clone().applyQuaternion(q).add(at).applyMatrix4(M[0].matrixWorld); const o = { M: M, i: i, mid: mid, half: half, q: q, p: c, p0: null, q0: null, on: true, sx: ext(q, half, 0), sz: ext(q, half, 2) }; o.sy = ext(q, half, 1); Y.all.push(o); put(o); } }
    } while (all); return Y;
  }
  // how far a turned box reaches along a world axis
  function ext(q, h, a) { let s = 0; for (let k = 0; k < 3; k++) { _u.set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).applyQuaternion(q); s += Math.abs(_u.getComponent(a)) * h.getComponent(k); } return s; }
  function put(o) { const k = key(o.p.x, o.p.z); o.k = k; let L = Y.grid.get(k); if (!L) Y.grid.set(k, L = []); L.push(o); }
  function out(o) { const L = Y.grid.get(o.k), i = L ? L.indexOf(o) : -1; if (i >= 0) L.splice(i, 1); }
  function near(x, z, f) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = Y.grid.get(key(x + a * CELL, z + b * CELL)); if (L) for (let i = L.length - 1; i >= 0; i--) f(L[i]); } }
  function show(o) { _m.makeRotationFromQuaternion(o.q); _v.copy(o.mid).applyQuaternion(o.q); o.M.forEach(function (m) { const w = m.matrixWorld.elements; _m.setPosition(o.p.x - _v.x - w[12], o.p.y - _v.y - w[13], o.p.z - _v.z - w[14]); m.setMatrixAt(o.i, _m); m.instanceMatrix.needsUpdate = true; }); }
  function loosen(o, vx, vy, vz, w, most) {
    if (!o.on || MOVE.length >= (most || MOST)) return false; o.on = false; out(o); if (!o.p0) { o.p0 = o.p.clone(); o.q0 = o.q.clone(); }
    o.v = new THREE.Vector3(vx, vy, vz); o.w = new THREE.Vector3(sr() * w, sr() * w * 0.5, sr() * w); o.t = 0; o.hits = 0; MOVE.push(o);
    o.M.forEach(function (m) { if (!m._far) { m._far = true; if (!m.boundingSphere) m.computeBoundingSphere(); m.boundingSphere = m.boundingSphere.clone(); m.boundingSphere.radius += 90; } }); return true;
  }
  function burn(o, k) { o.M.forEach(function (m) { if (!m.instanceColor) return; m.getColorAt(o.i, _c); if (!o.c0) o.c0 = _c.clone(); _c.copy(o.c0).multiplyScalar(1 - 0.86 * k); m.setColorAt(o.i, _c); m.instanceColor.needsUpdate = true; }); }
  function strike(s) {
    if (!(s.v > 12) || !read(true)) return 0; const l = Math.hypot(s.dx, s.dz) || 1, dx = s.dx / l, dz = s.dz / l, big = Math.min(1, Math.cbrt((s.mass || 2000) / 70000)), wide = 4 + 8 * big, run = Math.min(62, s.v * 0.5) * big + 4; let n = 0; const hit = [];
    for (const o of Y.all) { if (!o.on) continue; const x = o.p.x - s.x, z = o.p.z - s.z, f = x * dx + z * dz, a = x * -dz + z * dx, w = wide * (1 - 0.45 * Math.max(0, f) / run); if (f < -7 || f > run || Math.abs(a) > w + o.sz) continue; hit.push([f + Math.abs(a) * 0.7, o, a, f]); }
    hit.sort(function (a, b) { return a[0] - b[0]; });
    for (const h of hit) { const o = h[1], k = Math.max(0.12, 1 - Math.max(0, h[3]) / run) * (0.55 + 0.7 * rnd()), v = Math.min(34, s.v * 0.3) * k * (0.45 + 0.55 * big), side = (h[2] / wide) * 9 * k; if (loosen(o, dx * v - dz * side, (3 + 11 * rnd()) * k * (0.4 + 0.6 * big), dz * v + dx * side, 2.6 * k)) n++; if (rnd() < 0.7) burn(o, 0.45 + 0.5 * rnd()); }
    if (n && CBZ.sfx) { try { CBZ.sfx("crash", { x: s.x, z: s.z, volume: 1.3, pitch: 0.6 }); } catch (e) {} } return n;
  }
  function ground(x, z) { const f = CBZ.floorAt ? +CBZ.floorAt(x, z) : 0; return isFinite(f) ? f : 0; }
  // what is under it: the top of a box that stands there, or the ground
  function under(o, low) { let g = ground(o.p.x, o.p.z); near(o.p.x, o.p.z, function (b) { if (Math.abs(b.p.x - o.p.x) < b.sx + 0.5 && Math.abs(b.p.z - o.p.z) < b.sz + 0.5) { const t = b.p.y + b.sy; if (t > g && t < low + 1.4) g = t; } }); return g; }
  const _t = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  let look = 0;
  function step(dt) {
    if (!MOVE.length) { if (CBZ._kingsportStacks && (look -= dt) <= 0) { const e = CBZ.camera && CBZ.camera.position; if (Y && Y.G.parent && Y.next >= Y.G.children.length) look = 3; else if (!Y || !Y.G.parent) { look = 2; read(); } else { const c = Y.G.children[Y.next].position; look = e && Math.hypot(e.x - c.x, e.z - c.z) < 3000 ? 0.05 : 1; if (look < 1) read(); } } return; } if (!Y || !Y.G.parent) { MOVE.length = 0; Y = null; return; } dt = Math.min(dt, 0.05);
    for (let i = MOVE.length - 1; i >= 0; i--) {
      const o = MOVE[i]; o.t += dt; o.v.y -= 9.81 * dt; o.p.addScaledVector(o.v, dt); const wl = o.w.length(); if (wl > 1e-4) { _t.setFromAxisAngle(_v.copy(o.w).divideScalar(wl), wl * dt); o.q.premultiply(_t).normalize(); }
      let e = ext(o.q, o.half, 1); const g = under(o, o.p.y - e);
      if (o.p.y - e <= g) {
        const fall = -o.v.y; o.p.y = g + e; if (fall > 3) { o.hits++; if (o.hits < 4) { const G = CBZ.gpuParticles; if (G && G.emit) G.emit("dust", { x: o.p.x, y: g + 0.3, z: o.p.z, n: PHONE ? 2 : 5, r: 3, rUp: 0.15, vy: 0.6, vr: 3.5, life: 3.5, size: 0.8, grow: 4, tone: 0.45, op: 0.32, drag: 1.2 }); if (CBZ.sfx) try { CBZ.sfx("crash", { x: o.p.x, z: o.p.z, volume: Math.min(1, fall / 12), pitch: 0.7 }); } catch (x) {} } o.w.set(o.w.x * 0.45 + sr() * fall * 0.05, o.w.y * 0.5, o.w.z * 0.45 + sr() * fall * 0.05); }
        o.v.y = fall > 2.5 ? fall * 0.16 : 0; const fr = Math.exp(-(fall > 2.5 ? 6 : 3.4) * dt * (1 + 0.5 * Math.min(4, o.hits))); o.v.x *= fr; o.v.z *= fr; o.w.multiplyScalar(Math.exp(-3.2 * dt));
        // over on to its nearest side, quicker as it lies
        let best = -1, bs = 1; for (let k = 0; k < 3; k++) { _u.set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).applyQuaternion(o.q); const y = _u.y * (k === 0 && o.half.x > 3 || k === 2 && o.half.z > 3 ? 0.35 : 1); if (Math.abs(y) > best) { best = Math.abs(y); bs = Math.sign(y) || 1; _v.copy(_u); } }
        _v.multiplyScalar(bs); const a = _v.angleTo(UP); if (a > 1e-3) { _u.crossVectors(_v, UP).normalize(); o.lie = Math.min(3, (o.lie || 0) + 5 * dt); _t.setFromAxisAngle(_u, Math.min(a, o.lie * dt)); o.q.premultiply(_t).normalize(); e = ext(o.q, o.half, 1); o.p.y = Math.max(o.p.y, g + e); }
        if (a < 0.02 && o.v.lengthSq() < 0.05 && wl < 0.12 || o.t > 25) { o.p.y = g + ext(o.q, o.half, 1); o.sx = ext(o.q, o.half, 0); o.sz = ext(o.q, o.half, 2); o.sy = ext(o.q, o.half, 1); o.on = true; o.lie = 0; MOVE.splice(i, 1); put(o); }
      } else if (o.t < 3) o.lie = 0;
      show(o);
    }
    // what stood on one that is gone comes down as well
    if ((tick = (tick + dt)) > 0.12 && Y) { tick = 0; const seen = new Set(); for (const m of MOVE) if (m.t < 6) near(m.p0.x, m.p0.z, function (o) { if (!o.on || seen.has(o)) return; seen.add(o); const low = o.p.y - o.sy; if (low - under2(o, low) > 0.4) loosen(o, sr() * 0.8, 0, sr() * 0.8, 0.5, MOST * 3); }); }      // (whatever has lost its footing falls, however many there are)
  }
  let tick = 0;
  function under2(o, low) { let g = ground(o.p.x, o.p.z); near(o.p.x, o.p.z, function (b) { if (b !== o && Math.abs(b.p.x - o.p.x) < b.sx + o.sx * 0.5 && Math.abs(b.p.z - o.p.z) < b.sz) { const t = b.p.y + b.sy; if (t > g && t < low + 0.3) g = t; } }); return g; }
  function reset() { if (Y) Y.all.forEach(function (o) { if (o.p0) { if (o.on) out(o); o.p.copy(o.p0); o.q.copy(o.q0); o.p0 = o.q0 = null; o.on = true; o.sx = ext(o.q, o.half, 0); o.sy = ext(o.q, o.half, 1); o.sz = ext(o.q, o.half, 2); put(o); show(o); } if (o.c0) { burn(o, 0); o.c0 = null; } }); MOVE.length = 0; }
  if (CBZ.onUpdate) CBZ.onUpdate(33.74, step);
  CBZ.boxYard = { strike: strike, step: step, reset: reset, stats: function () { return { boxes: Y ? Y.all.length : 0, moving: MOVE.length, moved: Y ? Y.all.filter(function (o) { return o.p0; }).length : 0 }; } };
})();
