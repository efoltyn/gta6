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

   TWO MEN COME WITH IT, when it is somebody's own truck and nobody is after you: they
   climb down on the free side, one stands where he sees the load and gives the crane its
   signs (up: the arm raised, the hand going round; down: the same hand low; over: the arm
   out to that side; stop: both arms out), the other takes the load by hand. Then they get
   back in. The crane waits for them, not for ever. Hit one and they are men like any other.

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
  /* WHAT HAS NO PICTURE ON IT IS ONE MESH: steel, rubber, black and lids, each in its own
     material, were a draw apiece. Their colour goes into the corners (M.crew: white). */
  const _c = new THREE.Color(), _w = new THREE.Vector3(), _n3 = new THREE.Matrix3(), KEPT = {};
  function bake(parts) {                                      // [{ g, c: Color, m: [Matrix4] }]
    let n = 0; parts = parts.map(function (q) { const g = q.g.index ? q.g.toNonIndexed() : q.g; n += g.attributes.position.count * q.m.length; return { g: g, own: g !== q.g, c: q.c, m: q.m }; });
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 3); let o = 0;
    parts.forEach(function (q) {
      const p = q.g.attributes.position, r = q.g.attributes.normal, k = q.g.attributes.color;
      q.m.forEach(function (m) { _n3.getNormalMatrix(m); for (let i = 0; i < p.count; i++, o += 3) { _w.fromBufferAttribute(p, i).applyMatrix4(m); P[o] = _w.x; P[o + 1] = _w.y; P[o + 2] = _w.z; _w.fromBufferAttribute(r, i).applyMatrix3(_n3).normalize(); N[o] = _w.x; N[o + 1] = _w.y; N[o + 2] = _w.z; K[o] = q.c.r * (k ? k.getX(i) : 1); K[o + 1] = q.c.g * (k ? k.getY(i) : 1); K[o + 2] = q.c.b * (k ? k.getZ(i) : 1); } });
      if (q.own) q.g.dispose();
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(K, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
  const plain = function (m) { const a = m.material; return !!a && a.isMeshLambertMaterial && !a.map && !a.transparent && (!a.emissive || a.emissive.r + a.emissive.g + a.emissive.b === 0); };
  function flat(group, M, key) {
    const L = group.children.slice(), one = L.filter(plain); if (one.length < 2) return L; const id = key + ":" + (M.sc && (M.sc.id || M.sc.base));
    const g = KEPT[id] || (KEPT[id] = bake(one.map(function (m) { const at = []; if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { const q = new THREE.Matrix4(); m.getMatrixAt(i, q); at.push(q); } else { m.updateMatrix(); at.push(m.matrix); } return { g: m.geometry, c: _c.clone().copy(m.material.color), m: at }; })));
    const m = new THREE.Mesh(g, M.crew); m.name = key; m.userData.hkKey = "crew"; m.castShadow = m.receiveShadow = true; return L.filter(function (q) { return one.indexOf(q) < 0; }).concat(m);
  }
  function dress(group, rig, M) {
    const S = shapes(), mat = CBZ.munitions.material(), body = rig.body, U = CBZ.unitKit;
    // the hull's own bare parts too; and it carries no gun
    const hull = { children: body.children.filter(function (m) { return m.isMesh && !m.isInstancedMesh && /^hull:/.test(m.name); }) }, few = flat(hull, M, "ammo-hull");
    if (few.length < hull.children.length) { hull.children.forEach(function (m) { if (few.indexOf(m) < 0) body.remove(m); }); body.add(few[few.length - 1]); }
    if (rig.turret) rig.turret.visible = false;
    const mesh = function (g, p) { const m = new THREE.Mesh(g, mat); m.castShadow = true; p.add(m); return m; };
    const post = mesh(S.post, body); post.position.set(COL.x, COL.y, COL.z);
    const head = new THREE.Group(); head.position.set(COL.x, REST, COL.z); body.add(head);
    const c = { head: head, mast: mesh(S.mast, head), arm: mesh(S.arm, head), mid: mesh(S.mid, head), tip: mesh(S.tip, head), cable: mesh(S.cable, head), post: post, hook: mesh(S.hook, head), sling: mesh(S.sling, head), load: { m270_mlrs: [], patriot_launcher: [] }, body: body, seenT: 0 };
    c.sling.visible = false; group.userData.crane = c;
    // (all loads of a kind are one set of instances: the bed costs a few draws, however full)
    const put = function (id, n, x, y, step) {
      const D = U.get(id); if (!D || !D.spare) return; const s = D.spare(M), sets = [], L = c.load[id];
      flat(s.group, M, id).forEach(function (m) {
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
  // at rest the whole crane is one mesh (a pod hangs from seven)
  let LAID = null;
  function rest(c) {
    c.sling.visible = false; pose(c, COL.x, REST - 0.45, COL.z - 3.05, REST);
    if (!c.laid) {
      if (!LAID) { c.head.updateMatrix(); const at = function (m) { m.updateMatrix(); return m.parent === c.head ? new THREE.Matrix4().multiplyMatrices(c.head.matrix, m.matrix) : m.matrix.clone(); }; LAID = bake([c.post, c.mast, c.arm, c.mid, c.tip, c.cable, c.hook].map(function (m) { return { g: m.geometry, c: new THREE.Color(1, 1, 1), m: [at(m)] }; })); }
      c.laid = new THREE.Mesh(LAID, CBZ.munitions.material()); c.laid.name = "crane"; c.laid.castShadow = true; c.body.add(c.laid);
    }
    c.laid.visible = true; c.head.visible = c.post.visible = false;
  }
  function wake(c) { c.laid.visible = false; c.head.visible = c.post.visible = true; }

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
    j.l._loading = j.R.loading = false; if (j.men && !j.men.gone) { j.men.linger = 0.6; HOME.push(j.men); } else j.t._loading = false; const c = j.c;
    // (what was set down stays where it lies when the truck drives off)
    if (c.spent && j.t.group.parent) c.spent.forEach(function (g) { if (g.parent === c.body) j.t.group.parent.attach(g); });
  }
  function hang(j, p, yaw) { const H = j.held; if (!H) return; const s = Math.sin(yaw), k = Math.cos(yaw); H.g.rotation.set(0, yaw, 0); H.g.position.set(p.x + s * H.len / 2, p.y - SLING - H.h, p.z + k * H.len / 2); draw(H); }
  // ---- the two men --------------------------------------------------------------------
  const HOME = [], DOOR = { x: 1.95, z: 2.5 }, SILL = { x: 0.8, y: 1.0 };      // (hull space: beside the step, and in the door)
  const damp = function (a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); };
  // both arms: swing (forward and up are minus), out to the side, the elbows
  function arms(ch, dt, lx, lz, rx, rz, el, er) { const P = ch.parts || {}, J = ch.low || {}; if (P.la) { P.la.rotation.x = damp(P.la.rotation.x, lx, 9, dt); P.la.rotation.z = damp(P.la.rotation.z, lz, 9, dt); } if (P.ra) { P.ra.rotation.x = damp(P.ra.rotation.x, rx, 9, dt); P.ra.rotation.z = damp(P.ra.rotation.z, rz, 9, dt); } if (J.la) J.la.rotation.x = damp(J.la.rotation.x, el, 9, dt); if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, er, 9, dt); }
  const beat = function (ch, dt) { return (ch._craneT = (ch._craneT || 0) + dt) * 6; };
  const SIGNS = {
    craneUp: function (ch, dt) { const t = beat(ch, dt); arms(ch, dt, -0.05, 0.1, -2.75 + Math.sin(t) * 0.14, -0.2 + Math.cos(t) * 0.14, -0.15, -0.35); },
    craneDown: function (ch, dt) { const t = beat(ch, dt); arms(ch, dt, -0.05, 0.1, -0.55 + Math.sin(t) * 0.14, -0.55 + Math.cos(t) * 0.14, -0.15, -0.12); },
    craneLeft: function (ch, dt) { arms(ch, dt, -0.12, 1.5, -0.05, -0.1, -0.05, -0.15); },
    craneRight: function (ch, dt) { arms(ch, dt, -0.05, 0.1, -0.12, -1.5, -0.15, -0.05); },
    craneStop: function (ch, dt) { arms(ch, dt, -0.12, 1.45, -0.12, -1.45, -0.05, -0.05); },
    craneHold: function (ch, dt) { const t = beat(ch, dt) * 0.3; arms(ch, dt, -1.75 + Math.sin(t) * 0.08, 0.05, -1.75 - Math.sin(t) * 0.08, -0.05, -0.35, -0.35); },
  };
  function sign(m, k) { const ch = m.p.char; if (m.sign === k || !ch) return; m.sign = k; const S = CBZ.charPoses; if (S && !S.craneUp) Object.assign(S, SIGNS); if (CBZ.setCharPose) CBZ.setCharPose(ch, k || "stand"); }
  const out = function (t, x, y, z) { t.group.updateMatrixWorld(true); return new THREE.Vector3(x, y, z).applyMatrix4(t.group.matrixWorld); };
  function crew(j) {
    // (the next pair for the same launcher: they are still standing there)
    for (let i = 0; i < HOME.length; i++) { const q = HOME[i]; if (q.t === j.t && !q.home && !q.gone) { HOME.splice(i, 1); q.j = j; q.linger = 0; return q; } }
    const g = CBZ.game, L = CBZ.npcLife, root = j.t.group.parent; if (!CBZ.cityPostNpc || !L || !L.attach || j.t.hot || (g && g.wanted > 0) || HOME.some(function (q) { return q.t === j.t; })) return null;
    const to = slotOf(j, j.id === "m270_mlrs" ? 0 : 6.1), s = to.x > 0 ? -1 : 1, tail = Math.min(-5.2, to.z - 3.4), men = [];
    const spots = [[to.x * 0.45, tail], j.id === "m270_mlrs" ? [s * 4.9, -1.6] : [to.x - s * 1.9, to.z]];
    for (let i = 0; i < 2; i++) {
      const w = out(j.t, s * SILL.x, 0, DOOR.z); let p = null;
      try { p = CBZ.cityPostNpc(w.x, w.z, { archetype: "military", kind: "security", job: "Loader", armed: false, hp: 100, controlled: true, allowVisibleSpawn: true, src: "ammo-truck", attach: { parent: j.t.group, x: s * SILL.x, y: SILL.y, z: DOOR.z, yaw: s * Math.PI / 2, pose: "stand", state: "idle" } }); } catch (e) { p = null; }
      if (!p) break; p.controlled = true; if (p.group && i) p.group.visible = false;
      men.push({ p: p, i: i, s: s, q: 0, wait: i * 1.3, at: "door", hp: p.hp, way: [[s * DOOR.x, -4.7], spots[i]].slice(i && j.id === "m270_mlrs" ? 1 : 0), k: 0, t: 0, there: false, sign: null });
    }
    if (!men.length) return null; men.t = j.t; men.j = j; men.root = root; return men;
  }
  // one of them is hurt, dead, afraid: he is his own man again, and the other too
  function free(men) { men.gone = true; men.t._loading = !!busy(men.t); men.forEach(function (m) { const p = m.p; if (m.at === "in") return; sign(m, null); if (p._npcAttached) CBZ.npcLife.detach(p, { parent: men.root, state: "walk" }); if (p.pos) p.pos.y = CBZ.floorAt ? +CBZ.floorAt(p.pos.x, p.pos.z) || 0 : 0; p.controlled = false; }); }
  function send(p, w) { p.controlled = true; p.path = [{ x: w.x, z: w.z }]; p.finalGoal = p.path[0]; if (p.target && p.target.set) p.target.set(w.x, 0, w.z); p.state = "walk"; p.pause = 0; }
  function stand(p, x, z) { p.path = null; p.finalGoal = null; p.state = "idle"; p.speed = 0; p.pause = 2; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z); if (p.group) { let d = wrap(Math.atan2(x - p.pos.x, z - p.pos.z) - p.group.rotation.y); p.group.rotation.y += d * 0.12; } }
  function step1(men, m, dt) {
    const p = m.p, t = men.t;
    if (m.at === "in") return;
    if (m.at === "door" || m.at === "up") {                   // down the step backwards, or up it: 0.9 s
      if ((m.wait -= dt) > 0) return; if (p.group && m.at === "door" && m.q === 0) p.group.visible = true;
      m.q = Math.min(1, m.q + dt / 0.9); const a = m.at === "door" ? m.q : 1 - m.q, k = a * a * (3 - 2 * a), n = p._npcAttached && p._npcAttached.anchor; if (n) { n.x = m.s * (SILL.x + (DOOR.x - SILL.x) * k); n.y = SILL.y * (1 - Math.pow(k, 1.6)); n.yaw = -m.s * Math.PI / 2; }
      sign(m, "craneHold"); if (CBZ.animChar && p.char && p.group.visible) CBZ.animChar(p.char, 0, dt);      // (a man in a seat is nobody else's to move)
      if (m.q < 1) return; m.q = 0; if (m.at === "up") { m.at = "in"; CBZ.cityUnpostNpc(p); return; }
      CBZ.npcLife.detach(p, { parent: men.root, state: "walk" }); p.pos.y = CBZ.floorAt ? +CBZ.floorAt(p.pos.x, p.pos.z) || 0 : 0; sign(m, null); m.at = "go"; m.t = 0; m.k = -1;
    }
    if (men.home && m.at === "stand") { m.at = "back"; sign(m, null); m.way = m.way.slice(0, -1).reverse().concat([[m.s * DOOR.x, DOOR.z]]); m.k = -1; m.t = 0; }
    if (men.home && m.at === "go") { m.at = "back"; m.way = [[m.s * DOOR.x, DOOR.z]]; m.k = -1; m.t = 0; }
    if (m.at === "go" || m.at === "back") {
      const w = m.k >= 0 ? out(t, m.way[m.k][0], 0, m.way[m.k][1]) : null, d = w ? Math.hypot(w.x - p.pos.x, w.z - p.pos.z) : 0; m.t += dt;
      if (!w || d < 0.55 || m.t > 9) {
        if (m.k + 1 < m.way.length) { m.k++; m.t = 0; send(p, out(t, m.way[m.k][0], 0, m.way[m.k][1])); return; }
        if (m.at === "go") { m.at = "stand"; m.there = true; }
        else if (d < 1.6) { m.at = "up"; m.wait = 0; CBZ.npcLife.attach(p, t.group, { x: m.s * DOOR.x, y: 0, z: DOOR.z, yaw: -m.s * Math.PI / 2, pose: "stand", state: "idle" }); }
        else { m.at = "in"; p.controlled = false; }            // (he cannot get there: he stays a man on the street)
      } else if (!p.path || !p.path.length) send(p, w);
      return;
    }
    if (m.at !== "stand") return;
    // what the crane does just now, said with the arms
    const j = men.j, L = j.legs && j.legs[j.k], a = j.at, b = L && L.p; if (men.stop > 0 && !m.i) men.stop -= dt;
    const hook = j.hook || (b && b), look = hook ? out(t, hook.x, 0, hook.z) : out(t, 0, 0, 0); stand(p, look.x, look.z);
    if (!L || men.stop > 0) { sign(m, m.i ? null : L ? "craneStop" : null); return; }
    const near1 = Math.hypot(look.x - p.pos.x, look.z - p.pos.z) < 3.4, low = hook && hook.y < 3.4;
    if (m.i) { sign(m, j.held && near1 && low ? "craneHold" : null); return; }
    if (Math.hypot(b.x - a.x, b.z - a.z) < 0.4) { sign(m, b.y > a.y ? "craneUp" : "craneDown"); return; }
    const to = out(t, b.x, 0, b.z), h = p.group.rotation.y, side = Math.cos(h) * (to.x - look.x) - Math.sin(h) * (to.z - look.z);      // (+x is his left)
    if (Math.abs(side) > 0.3 || !m.sign) sign(m, side > 0 ? "craneLeft" : "craneRight");
  }
  function crewStep(men, dt) {
    if (men.gone) return true; if (!whole(men.t) || men.some(function (m) { const p = m.p; return m.at !== "in" && (!p || p.dead || p.ko > 0 || p.hp < m.hp || p.state === "flee" || p.state === "surrender"); })) { free(men); return true; }
    if (men.linger > 0 && (men.linger -= dt) <= 0) men.home = true;
    men.forEach(function (m) { step1(men, m, dt); });
    if (!men.home || men.some(function (m) { return m.at !== "in"; })) return false; men.t._loading = !!busy(men.t); return true;
  }
  const wrap = function (a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const _p = { x: 0, y: 0, z: 0 };
  function step(j, dt) {
    if (!whole(j.l) || !whole(j.t)) { if (j.held && whole(j.t)) { j.held.g.visible = false; draw(j.held); } if (j.R.pod) j.R.pod.visible = true; return true; }
    const R = j.R, c = j.c;
    if (!j.legs) {                                            // it lies down first
      if (CBZ.cityAnimateUnit && !(CBZ.cityArmorRec && CBZ.cityArmorRec() === j.l)) CBZ.cityAnimateUnit(j.l.group.userData.unitVeh, dt);      // (nobody sits in it: it still lies down)
      j.wait = (j.wait || 0) + dt; const lies = j.id === "m270_mlrs" ? Math.abs(R.el) < 0.01 && Math.abs(R.yaw) < 0.01 : R.elev < 0.002 && Math.abs(R.trav) < 0.002;
      if (!j.asked) { j.asked = true; j.men = crew(j); }
      if (!lies) return j.wait > 40; plan(j);
    }
    // (it waits until he stands there who gives the signs, but not for ever)
    if (j.men && !j.go) { if (!j.men.gone && !j.men[0].there && (j.hold = (j.hold || 0) + dt) < 14) return false; j.go = true; }
    if (!j.woke) { j.woke = true; wake(c); }
    const L = j.legs[j.k], a = j.at, b = L.p; j.q = Math.min(1, j.q + dt / L.s); const u = j.q * j.q * (3 - 2 * j.q);
    // round the column, never through it
    const a0 = Math.atan2(a.x - COL.x, a.z - COL.z), a1 = Math.atan2(b.x - COL.x, b.z - COL.z), r0 = Math.hypot(a.x - COL.x, a.z - COL.z), r1 = Math.hypot(b.x - COL.x, b.z - COL.z), w = a0 + wrap(a1 - a0) * u, r = r0 + (r1 - r0) * u, yaw = a.yaw + wrap(b.yaw - a.yaw) * u;
    _p.x = COL.x + Math.sin(w) * r; _p.z = COL.z + Math.cos(w) * r; _p.y = a.y + (b.y - a.y) * u; const upTo = L.p.rest ? REST : HI; j.up += Math.max(-0.9 * dt, Math.min(0.9 * dt, upTo - j.up)); if (_p.y > j.up - 0.25) _p.y = j.up - 0.25;
    c.yaw = yaw; pose(c, _p.x, _p.y, _p.z, j.up); j.hook = _p; hang(j, _p, yaw);
    if (j.q >= 1) { if (L.act) { L.act(); hang(j, b, b.yaw); if (j.men) j.men.stop = 0.8; } j.at = b; j.q = 0; if (++j.k >= j.legs.length) { rest(c); return true; } }
    return false;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(11.62, function (dt) {
    for (let i = JOBS.length - 1; i >= 0; i--) { const j = JOBS[i]; let done = true; try { if (j.men) crewStep(j.men, dt); done = step(j, dt); } catch (e) { console.warn("[ammo truck]", e); } if (done) { end(j); JOBS.splice(i, 1); } }
    for (let i = HOME.length - 1; i >= 0; i--) { const m = HOME[i]; let done = true; try { done = crewStep(m, dt); } catch (e) { console.warn("[ammo truck]", e); free(m); } if (done) HOME.splice(i, 1); }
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
  CBZ.ammoTruck = { dress: dress, signs: SIGNS, tend: tend, near: near, busy: busy, step: step, jobs: JOBS };
})();
