/* ============================================================
   city/crashparts.js — THE PARTS A CRASH BREAKS, AS YOU SEE THEM.

   OWNER: "make car crash and driving physics much realer while making the
   models realer ... all physical assets logic and see how each of these ideas
   combines".

   car._parts says what is broken (city/crashphys.js breakParts decides it from
   where the metal folded; a round into a lamp is written by vehicles.js). This
   file makes the car look it, and nothing here changes how it drives:
     lamps    the glass of THAT lamp goes: a dark socket, crumbs on the road.
              (city/carlamps.js stops throwing its light: the road is dark)
     mirrors  sheared off with their stalk, lying where it happened
     bumpers  the car's own bumper cover, cut out of its body: one end down on
              the road throwing sparks, or off, with the beam behind it bare
     doors    the car's own door, dented like the car: hanging open and swinging
              with it, or off its hinges on the road
     wheels   toed and leaned the way they were pushed, or off and rolling away
   Every piece is the car's own metal, taken from the per-car copy
   crashdeform.js keeps; a straightened car gets all of it back (reset).

   crashdeform.js calls it: show after a hit, step near the camera, reset when
   the car is put right. No work at all for a car that is whole.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.carDents) return;
  const A = CBZ.carDents.api, V3 = THREE.Vector3;
  const M = new THREE.Matrix4(), _p = new V3(), _q = new THREE.Quaternion(), _s = new V3();

  const st = (e) => e.shown || (e.shown = { lamps: 0, mirrors: 0, gone: 0, bump: { front: 0, rear: 0 }, doors: {}, wheels: [], add: [], whole: [], hang: null, swing: null, spark: 0 });
  const rootOf = (e) => { const g = e.car.group; return (g.userData && g.userData.carVisual) || g; };

  /* TAKE A PIECE OFF THE CAR. `planes` are functions of a point in the car's own
     frame, as it was built; every triangle where all of them are positive comes
     out of its mesh, cut along them. -> [{ mesh, geo, base }], in each mesh's
     own frame. (Dents are kept: only the asking is done on the undented shape.) */
  /* ONE MESH A FRAME, when there is time (show's `one`): a bumper is cut out of five meshes, and all of them in one
     frame were twenty milliseconds. What is cut waits (e.cutting), and the car changes only when the last is done;
     a new blow in between starts it again. -> null: not yet. */
  let slow = false;
  function takeOut(e, planes, which) {
    const grp = e.car.group, out = []; A.settle(e); grp.updateWorldMatrix(true, true);
    let J = slow ? e.cutting : null; if (J && J.n !== e.hitN) J = null; if (slow && !J) J = e.cutting = { n: e.hitN, done: new Set(), put: [] }; const t0 = performance.now(), put = J ? J.put : [];
    const inv = new THREE.Matrix4().copy(grp.matrixWorld).invert();
    for (const r of e.meshes) {
      if (J && J.done.has(r)) continue; if (J && performance.now() - t0 > 2.5) return null; if (J) J.done.add(r);
      const mesh = r.mesh; if (r.own || r.hole || (which && !which(mesh)) || (mesh.parent && mesh.parent.userData.carDoor) || outside(mesh, inv, planes)) continue;
      A.ready(e, r); const g0 = mesh.geometry; if (r.own || r.hole || !g0.attributes.position || (mesh.parent && mesh.parent.userData.carDoor) || (which && !which(mesh))) continue;
      M.multiplyMatrices(inv, mesh.matrixWorld); const m = M.elements, B = r.base, idx = g0.index ? g0.index.array : null, nT = (idx ? idx.length : g0.attributes.position.count) / 3 | 0;
      const names = Object.keys(g0.attributes), at = names.map((k) => g0.attributes[k]), W = 6 + at.reduce((n, a) => n + a.itemSize, 0);
      const F = new Float32Array(3 * planes.length), gone = new Uint8Array(nT), took = [], left = []; let any = 0;
      const pt = [0, 0, 0];
      for (let t = 0; t < nT; t++) {
        let outside = false, cross = false;
        for (let k = 0; k < 3; k++) {
          const i = (idx ? idx[t * 3 + k] : t * 3 + k) * 3, x = B[i], y = B[i + 1], z = B[i + 2];
          pt[0] = m[0] * x + m[4] * y + m[8] * z + m[12]; pt[1] = m[1] * x + m[5] * y + m[9] * z + m[13]; pt[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
          for (let q = 0; q < planes.length; q++) F[q * 3 + k] = planes[q](pt);
        }
        for (let q = 0; q < planes.length && !outside; q++) { const a = F[q * 3], b = F[q * 3 + 1], c = F[q * 3 + 2]; if (a <= 0 && b <= 0 && c <= 0) outside = true; else if (a < 0 || b < 0 || c < 0) cross = true; }
        if (outside) continue;
        gone[t] = 1; any++;
        let poly = [0, 1, 2].map((k) => {
          const i = idx ? idx[t * 3 + k] : t * 3 + k, v = new Float32Array(W), x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2]; let o = 6;
          v[0] = m[0] * x + m[4] * y + m[8] * z + m[12]; v[1] = m[1] * x + m[5] * y + m[9] * z + m[13]; v[2] = m[2] * x + m[6] * y + m[10] * z + m[14]; v[3] = x; v[4] = y; v[5] = z;
          for (const a of at) for (let n = 0; n < a.itemSize; n++) v[o++] = a.getComponent(i, n);
          return v;
        });
        if (cross) for (const f of planes) { poly = split(poly, f, left); if (!poly) break; }
        if (poly) took.push(poly);
      }
      if (!any || !took.length) continue;
      const keep = build(g0, names, at, r.base, idx, nT, gone, left, W), off = build(g0, names, at, null, null, 0, null, took, W);
      keep.geo.boundingSphere = g0.boundingSphere; off.geo.computeBoundingSphere(); put.push({ r: r, mesh: mesh, g0: g0, keep: keep, off: off });
    }
    if (J) e.cutting = null;
    for (const { r, mesh, g0, keep, off } of put) {
      if (!r.orig && !st(e).whole.some((q) => q.r === r)) st(e).whole.push({ r: r, geo: g0, base: r.base });      // a body of its own: kept, to put back
      if (r.orig) g0.dispose();
      mesh.geometry = keep.geo; r.base = keep.base;
      // the bullet holes in what came off go with it
      for (let k = mesh.children.length - 1; k >= 0; k--) { const h = mesh.children[k]; if (!h._bulletHole) continue; const S = h.geometry.boundingSphere || (h.geometry.computeBoundingSphere(), h.geometry.boundingSphere); _p.copy(S.center).applyMatrix4(h.matrixWorld).applyMatrix4(inv); if (planes.every((f) => f([_p.x, _p.y, _p.z]) > 0)) mesh.remove(h); }
      out.push({ mesh: mesh, geo: off.geo, base: off.base });
    }
    return out;
  }
  // none of it can be inside: its bounds are wholly behind one of the planes
  const _c = new V3(), _pt = [0, 0, 0];
  function outside(mesh, inv, planes) {
    const g = mesh.geometry._carLodSrc || mesh.geometry, S = g.boundingSphere; if (!S) return false;
    _c.copy(S.center).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv); const r = S.radius * 1.02;
    // (the planes are distances, or shorter: a bound that is further behind one than its own radius is out)
    _pt[0] = _c.x; _pt[1] = _c.y; _pt[2] = _c.z; for (const f of planes) if (f(_pt) < -r) return true;
    return false;
  }
  function split(poly, f, rest) {
    const a = [], b = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
      (fp >= 0 ? a : b).push(p);
      if ((fp >= 0) !== (fq >= 0)) { const o = new Float32Array(p.length), t = fp / (fp - fq); for (let k = 0; k < o.length; k++) o[k] = p[k] + (q[k] - p[k]) * t; a.push(o); b.push(o); }
    }
    if (b.length > 2) rest.push(b);
    return a.length > 2 ? a : null;
  }
  // one mesh out of the triangles that stay (keep) and the polygons that were cut
  function build(g0, names, at, base0, idx, nT, gone, polys) {
    let n = 0; for (let t = 0; t < nT; t++) if (!gone[t]) n += 3; for (const p of polys) n += (p.length - 2) * 3;
    const base = new Float32Array(n * 3), D = at.map((a) => new a.array.constructor(n * a.itemSize)); let o = 0;
    for (let t = 0; t < nT; t++) if (!gone[t]) for (let k = 0; k < 3; k++, o++) {
      const i = idx ? idx[t * 3 + k] : t * 3 + k;
      for (let a = 0; a < at.length; a++) { const S = at[a].itemSize, B = at[a].array, d = D[a]; for (let c = 0; c < S; c++) d[o * S + c] = B[i * S + c]; }
      base[o * 3] = base0[i * 3]; base[o * 3 + 1] = base0[i * 3 + 1]; base[o * 3 + 2] = base0[i * 3 + 2];
    }
    const g = new THREE.BufferGeometry(), nA = at.map((a, k) => new THREE.BufferAttribute(D[k], a.itemSize, a.normalized));
    for (const p of polys) for (let i = 1; i + 1 < p.length; i++) for (const v of [p[0], p[i], p[i + 1]]) {
      let w = 6; base[o * 3] = v[3]; base[o * 3 + 1] = v[4]; base[o * 3 + 2] = v[5];
      for (const a of nA) for (let c = 0; c < a.itemSize; c++) a.setComponent(o, c, v[w++]);
      o++;
    }
    names.forEach((k, a) => g.setAttribute(k, nA[a]));
    return { geo: g, base: base };
  }
  // the pieces as one object standing exactly where they were, its middle at (x,y,z) of the car
  function pieces(e, parts, x, y, z, name) {
    const g = new THREE.Group(), root = rootOf(e); g.name = name; g.userData.engineBay = true; g.position.set(x, y, z); root.add(g);
    const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert(), back = new THREE.Matrix4().makeTranslation(-x, -y, -z);
    for (const q of parts) { q.geo.applyMatrix4(M.multiplyMatrices(toRoot, q.mesh.matrixWorld)); q.geo.applyMatrix4(back); const k = new THREE.Mesh(q.geo, q.mesh.material); k.castShadow = false; k.userData.engineBay = true; k.renderOrder = q.mesh.renderOrder; g.add(k); }
    return g;
  }
  // off the car and onto the road (systems/debris.js: a body like any other),
  // or into the hands of whoever undid the bolts (take, below)
  let hands = null;
  function drop(e, obj, kind, up, out, spin, shade, thrown) {
    const c = e.car, h = c.heading || 0; obj.updateWorldMatrix(true, true);
    if (hands) { obj.matrixWorld.decompose(obj.position, obj.quaternion, obj.scale); if (obj.parent) obj.parent.remove(obj); hands.push(obj); return; }
    if (CBZ.debris && CBZ.debris.adopt) {
      try {
        const v = new V3((c.vx || 0) * 0.55 + Math.cos(h) * out, up, (c.vz || 0) * 0.55 - Math.sin(h) * out); if (thrown) { v.x += thrown.x; v.z += thrown.z; }
        const R = CBZ.debris.adopt(obj, { whole: "all", kind: kind, owner: "wreck", velocity: v, angular: spin || thrown && new V3(thrown.z * 0.35, (A.rng() - 0.5) * 9, -thrown.x * 0.35) || new V3((A.rng() - 0.5) * 5, (A.rng() - 0.5) * 4, (A.rng() - 0.5) * 5) });
        if (shade && CBZ.blobLoose && R && R.bodies && R.bodies[0]) CBZ.blobLoose(R.bodies[0], shade);
      } catch (err) {}
    }
    if (obj.parent) obj.parent.remove(obj);
  }
  const crumbs = (e, x, y, z) => { if (!CBZ.debris || !CBZ.debris.glassSpray || A.far(e, 60)) return; _p.set(x, y, z).applyMatrix4(e.car.group.matrixWorld); try { CBZ.debris.glassSpray(_p.x, _p.y, _p.z, { style: "tempered", color: 0xe8f4ff, dir: { x: 0, y: 0.6, z: 0 }, power: 0.55, spread: 0.12 }); } catch (err) {} };

  // ---- LAMPS
  const isTail = (o) => { const m = o._tailMat || o.material; return !!(m && m.emissive && m.emissive.r > 0.6 && m.emissive.g < 0.35 && m.emissive.b < 0.4); };
  function lamp(e, i, d) {
    const s = i & 1 ? -1 : 1, z = i & 2 ? -1 : 1, head = z > 0;
    const got = takeOut(e, [(p) => p[0] * s, (p) => p[2] * z - d.length * 0.2], (o) => (head ? A.isHeadMat(o.material) : isTail(o)));
    for (const q of got) {
      const k = new THREE.Mesh(q.geo, A.deadLamp(q.mesh._tailMat || q.mesh.material, head)); k.position.copy(q.mesh.position); k.quaternion.copy(q.mesh.quaternion); k.scale.copy(q.mesh.scale);
      k.renderOrder = q.mesh.renderOrder; k.userData.brokenLamp = true; q.mesh.parent.add(k); k.updateMatrixWorld(true); st(e).add.push(k);
      e.meshes.push({ mesh: k, orig: null, bsr: null, base: q.base, n: e.hitN || 0, extra: true });
    }
    if (head) takeOut(e, [(p) => p[0] * s, (p) => p[2] * z - d.length * 0.2], (o) => !!o.material._lampGlass);          // and the glass that lay over it
    if (got.length) crumbs(e, s * d.width * 0.37, d.height * 0.42, z * (d.length / 2 - 0.1));
  }
  // ---- MIRRORS: everything that stands out past the doors by the windscreen
  function mirror(e, i, d) {
    const s = i ? -1 : 1, z = d.length * 0.12, got = takeOut(e, [(p) => p[0] * s - d.width / 2 - 0.02, (p) => p[1] - d.height * 0.53, (p) => 0.7 - Math.abs(p[2] - z)]);
    if (got.length) drop(e, pieces(e, got, s * (d.width / 2 + 0.1), d.height * 0.62, z, "mirror"), "metal", 1.2, s * 1.4);
    if (got.length) crumbs(e, s * (d.width / 2 + 0.1), d.height * 0.6, z);
  }
  // ---- BUMPERS
  let beamMat = null, darkMat = null;
  function mats() { if (beamMat) return; beamMat = new THREE.MeshStandardMaterial({ color: 0x5d6166, metalness: 0.5, roughness: 0.55 }); darkMat = new THREE.MeshLambertMaterial({ color: 0x15161a }); beamMat._shared = darkMat._shared = true; }
  function bumper(e, end, d, state) {
    const S = st(e), root = rootOf(e); if (!(root.userData && root.userData.loftBody) || d.height > 2.3) return true;
    const z = end === "front" ? 1 : -1, y1 = d.height * 0.335, depth = Math.min(0.46, d.length * 0.1), x = e.car._parts.bumpX[end];
    if (S.bump[end] === 0) {
      const got = takeOut(e, [(p) => p[2] * z - (d.length / 2 - depth), (p) => y1 - p[1]]); if (!got) return false; if (!got.length) return true;
      const px = -x * d.width * 0.44, g = pieces(e, got, px, y1 - 0.05, z * (d.length / 2 - depth * 0.6), "bumper_" + end);
      // the bar it was clipped to, and the dark behind it
      mats();
      // (as straight as the day it was built, then given every hit the car has had: it is bent where the car is)
      const zz = d.length / 2 - 0.17, bar = (m, w, h, t, y, q) => { const g = new THREE.BoxGeometry(w, h, t, 8, 1, 1).toNonIndexed(), b = new THREE.Mesh(g, m); g.translate(0, y, z * q); b.userData.engineBay = true; root.add(b); b.updateMatrixWorld(true); S.add.push(b); A.adopt(e, b); };
      bar(beamMat, d.width * 0.80, 0.11, 0.07, y1 - 0.09, zz); bar(darkMat, d.width * 0.84, y1 - 0.2, 0.03, (y1 + 0.2) / 2, zz - 0.09);
      S.hang = S.hang || {}; S.hang[end] = { g: g, x: x, z: z, px: px, tilt: 0, want: Math.atan2(y1 - 0.12, d.width * 0.88) * 0.62 };
    }
    const H = S.hang && S.hang[end];
    if (H && state >= 2) { drop(e, H.g, "metal", 1.6, x * 0.8); S.hang[end] = null; }
    return true;
  }
  // ---- DOORS
  function leafOf(root, id) { return CBZ.carDoorGroup ? CBZ.carDoorGroup(root, id) : null; }
  function door(e, id, state) {
    const S = st(e), root = rootOf(e);
    if (state === 1 && CBZ.carDoorPose && !(S.swing && S.swing[id])) CBZ.carDoorPose(root, id, 0.032);      // (off its frame: a dark line all round)
    if (state === 1 || !CBZ.carDoorPose || !CBZ.carDoorPose(root, id, 0.2)) return;
    const sp = (CBZ.carDoors(root) || []).find((q) => q.id === id) || {};
    S.swing = S.swing || {};
    if (state === 2) { S.swing[id] = { a: 0.25, v: 1.6, side: sp.side || 1, h: e.car.heading || 0 }; return; }
    const leaf = leafOf(root, id); delete S.swing[id]; if (!leaf) return;
    leaf.updateWorldMatrix(true, true);
    const c = leaf.clone(true); leaf.matrixWorld.decompose(c.position, c.quaternion, c.scale); c.traverse((o) => { o.userData = {}; if (o.geometry) { o.geometry = o.geometry.clone(); o.geometry._shared = false; } });
    (CBZ.scene || root).add(c); const t = e.car._doorThrow; e.car._doorThrow = null; drop(e, c, "metal", t ? 1.6 + Math.hypot(t.x, t.z) * 0.14 : 2.2, (sp.side || 1) * 2.4, null, 0, t);      // (torn off by something that came by: it goes with that, doorshear.js)
    leaf._off = true; leaf.visible = false; CBZ.carDoorRigSplit && CBZ.carDoorRigSplit(root, true);
  }
  // ---- WHEELS: 0 front left (+x +z), 1 front right, 2 rear left, 3 rear right
  function wheels(root) {
    let L = root.userData && root.userData.playerWheels; if (!L) { L = []; root.traverse((o) => { if (o.userData && o.userData.playerWheel) L.push(o); }); }
    return L;
  }
  function wheel(e, i, P) {
    const S = st(e), root = rootOf(e), s = i & 1 ? -1 : 1, z = i & 2 ? -1 : 1;
    for (const w of wheels(root)) {
      const so = w.userData._so || { x: 0, z: 0 }; if ((w.position.x - so.x) * s <= 0 || (w.position.z - so.z) * z <= 0) continue;
      let q = S.wheels.find((k) => k.w === w); if (!q) S.wheels.push(q = { w: w, lean: 0, drop: 0, toe: 0, i: i });
      const d = A.dimsOf(e.car.group), under = P.press ? Math.max(0, Math.min(1.1, (0.74 - CBZ.crashPhys.PRESS.at(P.press, w.position.x, w.position.z, d.width || 1.9, d.length || 4.6)) * 3.4)) : 0;         // (a car under a tank: the arch comes down on it and it lies over, the top in)
      const lean = s * Math.max(under, Math.min(0.3, P.cam[i] * 0.55)), dr = under > 0.3 ? 0.33 * (1 - Math.cos(under)) - 0.1 * Math.sin(under) : Math.min(0.09, P.cam[i] * 0.12), toe = P.toe[i];
      if (P.rub[i] >= 0.95) w.rotation.x = 0;                 // (jammed: it leans the way it was pushed, whatever spoke was up)
      w.rotation.z += lean - q.lean; w.position.y -= dr - q.drop; w.userData.toe = toe; q.lean = lean; q.drop = dr;
      if (z < 0) { w.rotation.order = "YXZ"; w.rotation.y += toe - q.toe; } q.toe = toe;
      if (P.gone & 1 << i && !w._off) {
        w._off = true; w.updateWorldMatrix(true, true);
        const c = w.clone(true); w.matrixWorld.decompose(c.position, c.quaternion, c.scale); c.traverse((o) => { o.userData = {}; });
        (CBZ.scene || root).add(c); const v = Math.hypot(e.car.vx || 0, e.car.vz || 0);
        drop(e, c, "rubber", 1.5 + v * 0.08, s * (1.5 + v * 0.12), new V3(Math.cos(e.car.heading || 0) * v * 2, 0, -Math.sin(e.car.heading || 0) * v * 2), 0.34); w.visible = false;
      }
    }
  }

  // what a crash first shows, linked before the first crash (core/fxwarm.js, the declared warm sets)
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "crash-parts", order: 44, ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); },
    make: function () { mats(); return [CBZ.warmStandIn(beamMat, "nu"), CBZ.warmStandIn(darkMat, "nu")]; } });
  const X = CBZ.carDents.parts = {
    // what is broken now and was not when last looked
    // `one`: one part a call, true while there may be more (a crash spreads them over its frames)
    show: function (e, one) {
      const P = e.car._parts; if (!P || !e.meshes) return false; const S = st(e), d = A.dimsOf(e.car.group);
      for (let i = 0; i < 4; i++) if (P.cam[i] || P.toe[i] || P.gone & 1 << i) wheel(e, i, P);
      let lit = 0; for (let i = 0; i < 4; i++) if (P.lamps & 1 << i && !(S.lamps & 1 << i)) { S.lamps |= 1 << i; lamp(e, i, d); lit++; } if (lit && one) return true;
      for (let i = 0; i < 2; i++) if (P.mirrors & 1 << i && !(S.mirrors & 1 << i)) { S.mirrors |= 1 << i; mirror(e, i, d); if (one) return true; }
      for (const end of ["front", "rear"]) if (P.bump[end] > S.bump[end]) { slow = !!one; let ok = true; try { ok = bumper(e, end, d, P.bump[end]); } finally { slow = false; } if (!ok) return true; S.bump[end] = P.bump[end]; if (one) return true; }
      for (const id in P.doors) if (P.doors[id] > (S.doors[id] || 0)) { door(e, id, P.doors[id]); S.doors[id] = P.doors[id]; if (one) return true; }
      if (P.gap && !S.gap) { S.gap = 1; const D = CBZ.carDoors ? CBZ.carDoors(rootOf(e)) || [] : []; for (const d of D) if (d.row === 0 && !P.doors[d.id] && CBZ.carDoorPose) CBZ.carDoorPose(rootOf(e), d.id, 0.022); if (one) return true; }
      if (P.hood && !S.hood) { S.hood = 1; if (CBZ.engineBay && !hands && !(e.lids && e.lids.front)) { const l = CBZ.engineBay.take(e.car); if (l) drop(e, l, "metal", 2, 0.6); } }
      return false;
    },
    /* THE SAME PART, WITH A SPANNER (city/chopshop.js): "door:FL", "wheel:0..3",
       "bump:front", "hood", "motor". It is written down as missing exactly as if
       a crash had torn it off, and the piece itself, dents and paint and all, is
       handed over in the world's frame. Null: it is not there to take. */
    take: function (e, what) {
      const P = CBZ.carBroken(e.car), q = String(what).split(":"), k = q[0], n = q[1]; let got = null;
      if (k === "motor") {
        if (P.motor || !CBZ.engineBay) return null;
        const E = CBZ.carEngine(e.car); if (!E.kind) return null;
        P.motor = 1; got = CBZ.engineBay.motor(E.kind, E.stage); if (got) { got.position.set(E.at.x, E.at.y - got.userData.size.h * 0.9, E.at.z); got.rotation.y = e.car.heading || 0; }
        const H = CBZ.engineBay.get(e.car, E.rear ? "rear" : "front"); if (H) CBZ.engineBay.setStage(H, H.stage);
        return got;
      }
      if (k === "hood") { if (P.hood || !CBZ.engineBay) return null; got = CBZ.engineBay.take(e.car); if (got) { P.hood = 1; st(e).hood = 1; } return got; }
      if (k === "door") { if (P.doors[n] === 3) return null; P.doors[n] = 3; }
      else if (k === "wheel") { if (P.gone & 1 << n) return null; P.gone |= 1 << n; }
      else if (k === "bump") { if (P.bump[n] === 2) return null; P.bump[n] = 2; }
      else return null;
      hands = []; try { X.show(e); } finally { got = hands[hands.length - 1] || null; hands = null; }
      return got;
    },
    /* near the camera only: the doors swing with the car (its own turning and
       braking throw them, their hinges and the wind slow them), a hanging
       bumper finds the road and grinds along it. */
    step: function (e, dt, sp) {
      const S = e.shown, rims = sp > 5 && e.car._parts ? e.car._parts.gone | e.car._flats | 0 : 0; if (!S || (!S.swing && !S.hang && !rims)) return;
      // a bare hub, a rim with no rubber left: they write their own line of sparks (and light what runs out beside them: carfluids.js)
      if (rims && (S.rim = (S.rim || 0) - dt) <= 0 && CBZ.bulletImpact) {
        S.rim = 0.07 + A.rng() * 0.06; const d = A.dimsOf(e.car.group), n = [0, 1, 2, 3].filter((i) => rims & 1 << i), i = n[(A.rng() * n.length) | 0];
        _p.set((i & 1 ? -1 : 1) * d.width * 0.42, 0.05, (i & 2 ? -1 : 1) * (d.wheelbase || 2.8) / 2).applyMatrix4(e.car.group.matrixWorld);
        CBZ.bulletImpact(_p, { x: 0, y: 1, z: 0 }, { kind: "spark", power: 0.6 + Math.min(0.9, sp * 0.03) });
      }
      const c = e.car, root = rootOf(e), over = c._crash && c._crash.a, h = c.heading || 0, f = (c.vx || 0) * Math.sin(h) + (c.vz || 0) * Math.cos(h);
      const ax = dt > 0 ? Math.max(-30, Math.min(30, (f - (S.f || 0)) / dt)) : 0; S.f = f;
      if (S.swing) for (const id in S.swing) {
        const w = S.swing[id]; let r = h - w.h; w.h = h; r -= Math.PI * 2 * Math.round(r / (Math.PI * 2)); const yaw = dt > 0 ? r / dt : 0;
        if (over) { w.a = w.v = 0; } else {
          const t = Math.min(dt, 0.033);
          w.v += (-ax * 0.9 * Math.cos(w.a) + yaw * w.side * f * 0.5 - f * Math.abs(f) * 0.012 * Math.sin(w.a) - w.v * 1.1 + (0.55 - w.a) * 1.2) * t; w.a += w.v * t;
          if (w.a < 0.04) { w.a = 0.04; w.v *= -0.35; } else if (w.a > 1.1) { w.a = 1.1; w.v *= -0.3; }                        // its latch does not hold; its strap does
        }
        CBZ.carDoorPose(root, id, w.a / 1.15);
      }
      if (S.hang) for (const end in S.hang) {
        const H = S.hang[end]; if (!H) continue;
        H.tilt += (H.want + Math.sin((S.n = (S.n || 0) + dt * (6 + sp)) * 3) * Math.min(0.02, sp * 0.0015) - H.tilt) * Math.min(1, dt * 9);
        H.g.rotation.z = -H.x * H.tilt; H.g.rotation.y = H.x * H.z * -H.tilt * 0.35;
        if (sp > 4 && !over && (S.spark -= dt) <= 0 && CBZ.bulletImpact) {
          S.spark = 0.09 + A.rng() * 0.08; const d = A.dimsOf(c.group);
          _p.set(H.x * d.width * 0.44, 0.08, H.z * d.length * 0.47).applyMatrix4(c.group.matrixWorld);
          CBZ.bulletImpact(_p, { x: 0, y: 1, z: 0 }, { kind: "spark", power: 0.7 + Math.min(0.8, sp * 0.03) });
        }
      }
    },
    // straight again (or dropOnly: it is leaving the world, touch nothing that goes with it)
    reset: function (e, dropOnly) {
      const S = e.shown; if (!S) return; e.shown = null;
      if (S.hang) for (const k in S.hang) if (S.hang[k] && S.hang[k].g.parent) S.hang[k].g.parent.remove(S.hang[k].g);
      if (dropOnly) return;
      const root = rootOf(e);
      for (const o of S.add) { if (o.parent) o.parent.remove(o); if (o.geometry && !o.geometry._shared) o.geometry.dispose(); }
      if (e.meshes) e.meshes = e.meshes.filter((r) => !r.extra);
      for (const q of S.whole) { if (q.r.mesh.geometry !== q.geo) q.r.mesh.geometry.dispose(); q.r.mesh.geometry = q.geo; q.r.base = q.base; }
      for (const q of S.wheels) { const w = q.w; w.rotation.z -= q.lean; w.position.y += q.drop; w.userData.toe = 0; if (q.i > 1) w.rotation.y -= q.toe; if (w._off) { w._off = false; w.visible = true; } }
      for (const id in S.doors) { const l = leafOf(root, id); if (l && l._off) { l._off = false; l.visible = true; } if (CBZ.carDoorPose) CBZ.carDoorPose(root, id, 0); }
      if (CBZ.carDoorRigSplit) CBZ.carDoorRigSplit(root, false);
    },
    takeOut: takeOut,
  };
})();
