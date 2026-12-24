/* ============================================================
   city/ammotruck.js — A LAUNCHER IS LOADED AGAIN BY A SECOND TRUCK.

   An empty rocket launcher filled itself out of nothing. Now its rounds come on
   another truck: the cargo truck (units/vehicles/fmtv.js) without its benches and
   canvas, two pods for the rocket launcher and three double canisters for the
   missile launcher on its bed, and a crane behind the cab. Put the two beside each
   other and stand still: the crane takes the empty pod off and sets it down, then
   brings a full one; canisters it pushes in at the mouths, two at a time. What is on
   the ground stays there, what has gone off the bed is gone. The truck is full again
   when nobody has been near it for a while.

   Both may be left, driven off or shot meanwhile: neither can roll while it hangs on
   the hook (`_loading`, city/militaryvehicles.js), a wreck ends the work.

   PUBLIC: CBZ.ammoTruck = {
     dress(group, rig, mats)     city/unitmodels.js, when it builds an "ammo_truck"
     tend(launcherRec)           start if it wants rounds and a truck is in reach -> bool
     near(launcherRec)           { rec, d } the nearest truck that has some for it, or null
     busy(rec)                   is this one (launcher or truck) at it now? }
   Cost: nothing while no crane works.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !window.THREE || CBZ.ammoTruck) return;
  const THREE = window.THREE;
  const COL = { x: -0.22, z: 1.17, y: 1.10 }, REACH = 9.2, HI = 5.35, REST = 3.75, SLING = 0.75;   // the column (hull space), m from it, the head at work and lying down, the hook over the load
  const JOBS = [];
  let SHAPE = null;
  function shapes() {
    if (SHAPE) return SHAPE; const K = CBZ.munitions.kit, O = 0x4b5320, D = 0x3a4020, S = 0x8d9296, B = 0x1f2226, Y = 0xc9a414;
    const cyl = function (r, y0, y1, n) { const g = new THREE.CylinderGeometry(r, r, y1 - y0, n || 12); g.translate(0, (y0 + y1) / 2, 0); return g; };
    return (SHAPE = {
      post: K.merge([{ g: K.box(0.62, 0.22, 0.42, 0, 0.11, 0), c: D }, { g: cyl(0.17, 0.2, 2.35, 14), c: O }, { g: cyl(0.20, 2.25, 2.37, 14), c: D }]),
      mast: K.merge([{ g: cyl(0.115, -2.1, 0, 12), c: S }]),
      // the arm along +Z from the head: the turning head, the box beam, its ram
      arm: K.merge([{ g: cyl(0.21, -0.2, 0.16, 14), c: O }, { g: K.box(0.24, 0.30, 3.0, 0, 0.1, 1.45), c: O }, { g: K.box(0.30, 0.34, 0.5, 0, 0.1, -0.32), c: D }, { g: K.box(0.26, 0.05, 0.4, 0, 0.1, 2.75), c: Y }]),
      mid: K.merge([{ g: K.box(0.18, 0.23, 3.0, 0, 0.1, 1.45), c: S }]),
      tip: K.merge([{ g: K.box(0.13, 0.17, 3.0, 0, 0.1, 1.45), c: S }, { g: K.box(0.20, 0.26, 0.24, 0, 0.06, 2.95), c: B }]),
      cable: K.merge([{ g: cyl(0.014, -1, 0, 5), c: B }]),
      hook: K.merge([{ g: K.box(0.16, 0.24, 0.16, 0, 0.1, 0), c: Y }, { g: cyl(0.03, -0.14, 0, 6), c: B }]),
      // the spreader and its four slings, down to the corners of a load
      sling: K.merge([[-0.42, -1.3], [0.42, -1.3], [-0.42, 1.3], [0.42, 1.3]].map(function (p) { const h = Math.hypot(p[0], p[1], SLING), g = new THREE.CylinderGeometry(0.011, 0.011, h, 4); g.translate(0, -h / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(p[0], -SLING, p[1]).normalize())); return { g: g, c: B }; })),
    });
  }
  function dress(group, rig, M) {
    const S = shapes(), mat = CBZ.munitions.material(), body = rig.body, U = CBZ.unitKit;
    const mesh = function (g, p) { const m = new THREE.Mesh(g, mat); m.castShadow = true; p.add(m); return m; };
    const post = mesh(S.post, body); post.position.set(COL.x, COL.y, COL.z);
    const head = new THREE.Group(); head.position.set(COL.x, REST, COL.z); body.add(head);
    const c = { head: head, mast: mesh(S.mast, head), arm: mesh(S.arm, head), mid: mesh(S.mid, head), tip: mesh(S.tip, head), cable: mesh(S.cable, head), hook: mesh(S.hook, head), sling: mesh(S.sling, head), load: { m270_mlrs: [], patriot_launcher: [] }, body: body, seenT: 0 };
    c.sling.visible = false; group.userData.crane = c;
    // (all loads of a kind are one set of instances: the bed costs a few draws, however full)
    const put = function (id, n, x, y, step) {
      const D = U.get(id); if (!D || !D.spare) return; const s = D.spare(M), sets = [], L = c.load[id];
      s.group.children.forEach(function (m) {
        const own = m.isInstancedMesh ? m.count : 1, im = new THREE.InstancedMesh(m.geometry, m.material, n * own), at = [], q = new THREE.Matrix4();
        for (let k = 0; k < own; k++) { if (m.isInstancedMesh) m.getMatrixAt(k, q); else q.identity(); at.push(q.clone()); }
        im.name = "load"; im.userData.hkKey = m.userData.hkKey; im.castShadow = m.castShadow; im.receiveShadow = true; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, -2), 13); body.add(im); sets.push({ im: im, at: at });
      });
      for (let i = 0; i < n; i++) { const g = new THREE.Object3D(), at = new THREE.Vector3(x, y + i * step, 0.62); g.position.copy(at); L.push({ g: g, len: s.len, h: s.h, at: at, on: true, i: i, sets: sets }); draw(L[i]); }
    };
    put("m270_mlrs", 2, 0.60, 1.60, 0.99); put("patriot_launcher", 3, -0.59, 1.60, 0.62);
    rest(c);
  }
  const _z = new THREE.Matrix4().makeScale(0, 0, 0), _q = new THREE.Matrix4();
  function draw(L) { if (!L.sets) return; L.g.updateMatrix(); L.sets.forEach(function (S) { const n = S.at.length; for (let k = 0; k < n; k++) S.im.setMatrixAt(L.i * n + k, L.g.visible ? _q.multiplyMatrices(L.g.matrix, S.at[k]) : _z); S.im.instanceMatrix.needsUpdate = true; }); }
  // the crane with its hook at (x, y, z), hull space; up: how high the head stands
  function pose(c, x, y, z, up) {
    const dx = x - COL.x, dz = z - COL.z, r = Math.max(3.05, Math.hypot(dx, dz)), h = c.head;
    h.position.y = up; h.rotation.y = Math.atan2(dx, dz); const e = r - 3.0; c.mid.position.z = e * 0.5; c.tip.position.z = e;
    const d = Math.max(0.1, up - y - 0.1); c.cable.position.set(0, -0.05, r - 0.05); c.cable.scale.y = d; c.hook.position.set(0, -d - 0.1, r - 0.05); c.sling.position.copy(c.hook.position); c.sling.position.y -= 0.12; c.sling.rotation.y = -h.rotation.y + (c.yaw || 0);
  }
  function rest(c) { c.sling.visible = false; pose(c, COL.x, REST - 0.45, COL.z - 3.05, REST); }

  const REC = function (id, r) { return (r.unitId || (r.group && r.group.userData.unitId)) === id; };
  const whole = function (r) { const v = r && r.group && r.group.userData.unitVeh; return !!(r && r.group && r.group.parent && !r.destroyed && v && !v.dead && !v.vs.wreck && !(r.fuse > 0)); };
  const still = function (r) { return Math.abs(r.v || 0) < 0.2; };
  function busy(r) { for (let i = 0; i < JOBS.length; i++) if (JOBS[i].l === r || JOBS[i].t === r) return JOBS[i]; return null; }
  function wants(l) { const R = l.group.userData.rig; return !R || R.dead ? false : REC("m270_mlrs", l) ? R.left <= 0 : REC("patriot_launcher", l) ? (R.left <= 0 || l._fill) && R.emptyPair() >= 0 : false; }
  const full = function (c, id) { const L = c.load[id]; for (let i = L.length - 1; i >= 0; i--) if (L[i].on) return L[i]; return null; };
  function near(l) {
    let best = null, bd = 1e9; const all = CBZ.cityMilitaryVehicles || [], id = l.unitId;
    for (let i = 0; i < all.length; i++) { const t = all[i], c = t.group && t.group.userData.crane; if (!c || t === l || !whole(t) || !c.load[id] || !full(c, id)) continue; const d = Math.hypot(t.pos.x - l.pos.x, t.pos.z - l.pos.z); if (d < bd) { bd = d; best = t; } }
    return best ? { rec: best, d: bd } : null;
  }

  // ---- where things are, in the truck's hull space ------------------------------------
  const _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _v = new THREE.Vector3();
  // the middle of the top of a load that sits at matrix `w` (world), and which way it lies
  function spot(c, w, L, slide) {
    _m.multiplyMatrices(_i.copy(c.body.matrixWorld).invert(), w); const e = _m.elements; _v.set(0, L.h, -L.len / 2 - (slide || 0)).applyMatrix4(_m);
    return { x: _v.x, y: _v.y + SLING, z: _v.z, yaw: Math.atan2(e[8], e[10]) };
  }
  function slotOf(j, slide) {
    const R = j.R; j.l.group.updateMatrixWorld(true); j.t.group.updateMatrixWorld(true);
    if (j.id === "m270_mlrs") return spot(j.c, R.pod.matrixWorld, j.load, slide);
    const p = R.cellWorld(j.cell, new THREE.Vector3(), 0), q = R.cellWorld(j.cell + 1, new THREE.Vector3(), 0), w = R.cradle.matrixWorld.clone(); p.add(q).multiplyScalar(0.5); w.setPosition(p.x, p.y - j.load.h / 2, p.z); return spot(j.c, w, j.load, slide);
  }
  const lift = function (p, y) { return { x: p.x, y: y, z: p.z, yaw: p.yaw }; };
  function tend(l) {
    if (!l || busy(l)) return false; if (!whole(l) || !still(l) || !wants(l)) { l._fill = false; return false; }
    const n = near(l); l._fill = false; if (!n || busy(n.rec) || !still(n.rec) || n.d > 14) return false;
    const c = n.rec.group.userData.crane, j = { l: l, t: n.rec, c: c, id: l.unitId, R: l.group.userData.rig, load: full(c, l.unitId), k: 0, q: 0, at: null, legs: null, cell: 0, held: null };
    if (j.id === "patriot_launcher") j.cell = j.R.emptyPair();
    const p = slotOf(j, 0); if (Math.hypot(p.x - COL.x, p.z - COL.z) > REACH) return false;
    l._loading = n.rec._loading = l._fill = j.R.loading = true; l.v = n.rec.v = 0; JOBS.push(j); return true;
  }
  /* THE WORK, once the launcher lies flat: a list of places for the hook, how long each takes, and what is done there */
  function plan(j) {
    const c = j.c, L = j.load, over = HI - 0.75, from = { x: L.at.x, y: L.at.y + L.h + SLING, z: L.at.z - L.len / 2, yaw: 0 }, W = [];
    const go = function (p, s, act) { W.push({ p: p, s: s, act: act }); };
    if (j.id === "m270_mlrs") {
      const to = slotOf(j, 0), side = to.x > 0 ? -1 : 1, down = { x: side * 3.1, y: 0, z: -1.6, yaw: 0 };
      _v.set(down.x, 0, down.z).applyMatrix4(c.body.matrixWorld); const gy = CBZ.floorAt ? +CBZ.floorAt(_v.x, _v.z) || 0 : 0; down.y = gy - _v.y + L.h + SLING + 0.03;
      go(lift(to, over), 2.0); go(to, 1.0, function () { empty(j); }); go(lift(to, over), 1.2); go(lift(down, over), 2.2); go(down, 1.5, function () { j.held = null; c.sling.visible = false; });
      go(lift(down, over), 0.9); go(lift(from, over), 1.5); go(from, 0.8, function () { take(j, L); }); go(lift(from, over), 1.2); go(lift(to, over), 2.2); go(to, 1.3, function () { drop(j); j.R.pod.visible = true; j.R.reload(); });
    } else {
      const out = slotOf(j, 6.1), to = slotOf(j, 0);
      go(lift(from, over), 1.6); go(from, 0.8, function () { take(j, L); }); go(lift(from, over), 1.0); go(lift(out, over), 2.2); go(out, 1.2); go(to, 1.8, function () { drop(j); j.R.fillPair(j.cell); });
    }
    j.at = { x: COL.x, y: REST - 0.45, z: COL.z - 3.05, yaw: Math.PI * 0 }; j.up = REST; j.legs = W;
    if (W[W.length - 1].p.y < over && j.id !== "m270_mlrs") go(lift(slotOf(j, 0), over), 0.5); else go(lift(W[W.length - 1].p, over), 0.6);
    go({ x: COL.x, y: REST - 0.45, z: COL.z - 3.05, yaw: 0, rest: true }, 2.0);
  }
  // the spent pod comes off: it is the launcher's own, on the hook
  function empty(j) { const g = j.R.pod.clone(); const k = g.getObjectByName("caps"); if (k) g.remove(k); g.position.set(0, 0, 0); j.R.pod.visible = false; j.c.body.add(g); (j.c.spent = j.c.spent || []).push(g); j.held = { g: g, len: j.load.len, h: j.load.h }; j.c.sling.visible = true; }
  function take(j, L) { L.on = false; j.held = L; j.c.sling.visible = true; }
  function drop(j) { j.held.g.visible = false; draw(j.held); j.held = null; j.c.sling.visible = false; }
  function end(j) {
    j.l._loading = j.t._loading = j.R.loading = false; const c = j.c;
    // (what was set down stays where it lies when the truck drives off)
    if (c.spent && j.t.group.parent) c.spent.forEach(function (g) { if (g.parent === c.body) j.t.group.parent.attach(g); });
  }
  function hang(j, p, yaw) { const H = j.held; if (!H) return; const s = Math.sin(yaw), k = Math.cos(yaw); H.g.rotation.set(0, yaw, 0); H.g.position.set(p.x + s * H.len / 2, p.y - SLING - H.h, p.z + k * H.len / 2); draw(H); }
  const wrap = function (a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const _p = { x: 0, y: 0, z: 0 };
  function step(j, dt) {
    if (!whole(j.l) || !whole(j.t)) { if (j.held && whole(j.t)) { j.held.g.visible = false; draw(j.held); } if (j.R.pod) j.R.pod.visible = true; return true; }
    const R = j.R, c = j.c;
    if (!j.legs) {                                            // it lies down first
      if (CBZ.cityAnimateUnit && !(CBZ.cityArmorRec && CBZ.cityArmorRec() === j.l)) CBZ.cityAnimateUnit(j.l.group.userData.unitVeh, dt);      // (nobody sits in it: it still lies down)
      j.wait = (j.wait || 0) + dt; const flat = j.id === "m270_mlrs" ? Math.abs(R.el) < 0.01 && Math.abs(R.yaw) < 0.01 : R.elev < 0.002 && Math.abs(R.trav) < 0.002;
      if (!flat) return j.wait > 40; plan(j);
    }
    const L = j.legs[j.k], a = j.at, b = L.p; j.q = Math.min(1, j.q + dt / L.s); const u = j.q * j.q * (3 - 2 * j.q);
    // round the column, never through it
    const a0 = Math.atan2(a.x - COL.x, a.z - COL.z), a1 = Math.atan2(b.x - COL.x, b.z - COL.z), r0 = Math.hypot(a.x - COL.x, a.z - COL.z), r1 = Math.hypot(b.x - COL.x, b.z - COL.z), w = a0 + wrap(a1 - a0) * u, r = r0 + (r1 - r0) * u, yaw = a.yaw + wrap(b.yaw - a.yaw) * u;
    _p.x = COL.x + Math.sin(w) * r; _p.z = COL.z + Math.cos(w) * r; _p.y = a.y + (b.y - a.y) * u; const upTo = L.p.rest ? REST : HI; j.up += Math.max(-0.9 * dt, Math.min(0.9 * dt, upTo - j.up)); if (_p.y > j.up - 0.25) _p.y = j.up - 0.25;
    c.yaw = yaw; pose(c, _p.x, _p.y, _p.z, j.up); hang(j, _p, yaw);
    if (j.q >= 1) { if (L.act) { L.act(); hang(j, b, b.yaw); } j.at = b; j.q = 0; if (++j.k >= j.legs.length) { rest(c); return true; } }
    return false;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(11.62, function (dt) {
    for (let i = JOBS.length - 1; i >= 0; i--) { const j = JOBS[i]; let done = true; try { done = step(j, dt); } catch (e) { console.warn("[ammo truck]", e); } if (done) { end(j); JOBS.splice(i, 1); } }
    tick(dt);
  });
  // full again when nobody has been near it for two minutes; the spent pods on the ground go with it
  let T = 0;
  function tick(dt) {
    if ((T += dt) < 2) return; T = 0; const all = CBZ.cityMilitaryVehicles || [], P = CBZ.player; if (!P || !P.pos) return;
    for (let i = 0; i < all.length; i++) {
      const t = all[i], c = t.group && t.group.userData.crane; if (!c || t._loading) continue; const far = Math.hypot(P.pos.x - t.pos.x, P.pos.z - t.pos.z) > 400;
      c.seenT = far ? c.seenT + 2 : 0; if (c.seenT < 120) continue; c.seenT = 0;
      Object.keys(c.load).forEach(function (id) { c.load[id].forEach(function (L) { L.on = true; L.g.visible = true; L.g.position.copy(L.at); L.g.rotation.set(0, 0, 0); draw(L); }); });
      c.spent = (c.spent || []).filter(function (g) { if (Math.hypot(g.position.x - P.pos.x, g.position.z - P.pos.z) < 400) return true; if (g.parent) g.parent.remove(g); return false; });
    }
  }
  CBZ.ammoTruck = { dress: dress, tend: tend, near: near, busy: busy, step: step, jobs: JOBS };
})();
