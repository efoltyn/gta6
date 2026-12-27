/* CBZ.boxWork: A WALL OF DEPOSIT BOXES, FORCED ONE AFTER ANOTHER.

   city/bank_fitout.js draws the wall shut and says where each door is
   (depositPlan). A bar goes into the seam of one and the little door gives; the
   tin comes out, its lid goes over, what somebody kept in it goes into his
   jacket, and the tin goes on the floor. What is open stays as it was left, in
   the strongroom's own record.

     CBZ.boxWork.wall(o) -> W        o: { parent, x, z, yaw, len, maxH, id, book() }
     CBZ.boxWork.next(W, pos)        the one a man standing there would take, or -1
     CBZ.boxWork.at(W, i, out)       where its door is, in the world
     CBZ.boxWork.force(actor, W, o)  one after another, until he moves off
     CBZ.boxWork.redraw(W) / drop(W)

   The record of a box: { s, a, out, lid }. s: 1 its door is off the lock, 2 the
   tin is open, 3 it is empty, 4 the tin is on the floor. */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {}, THREE = window.THREE;
  if (!THREE) return;
  const X = CBZ.boxWork = {};
  const V3 = THREE.Vector3, UP = new V3(0, 1, 0), REACH = [0.72, 1.62];
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const smooth = function (v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const hash = function (a, b) { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _one = new V3(1, 1, 1);
  function sfx(n, x, z, vol) { const P = CBZ.player && CBZ.player.pos; if (CBZ.sfx) try { CBZ.sfx(n, { dist: P ? Math.hypot(P.x - x, P.z - z) : 0, volume: vol }); } catch (e) {} }
  const pose = function (x, y, z, rx, ry, rz, out) { return out.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0)), _one); };

  /* ---- what people keep in one: a third of them nothing but paper */
  const KEPT = [["Gold Chain", 0.16], ["Diamond Ring", 0.10], ["Rolex", 0.08], ["Gold Bar", 0.07], ["Earrings", 0.09]];
  function kept(W, i) { let r = hash(W.seed + 0.37, i * 1.7 + 3); for (const k of KEPT) { if (r < k[1]) return k[0]; r -= k[1]; } return null; }
  const TW = 0.226, TD = 0.42, TIN = 0x8d949b, IN = 0x34383d, FACE = 0xb4bac1, STEEL = 0x767d85;
  const tall = function (c) { return Math.min(0.17, c.h - 0.034); };

  /* ---- its parts, each in its own frame */
  function doorPart(k, c) {                                  // hung at x = 0, its face to +z
    const w = c.w - 0.016, h = c.h - 0.014;
    k.box(w / 2, 0, 0, w, h, 0.012, FACE, "metal");
    k.box(w / 2 + 0.018, Math.min(0.03, c.h * 0.22), 0.008, 0.07, Math.min(0.022, c.h * 0.2), 0.004, 0x23262b, "solid");
    k.box(w / 2, 0, -0.008, w - 0.03, h - 0.03, 0.005, STEEL, "metal");
    k.box(w - 0.045, -Math.min(0.02, c.h * 0.16), -0.020, 0.05, 0.03, 0.022, 0x9a7a35, "metal");                 // the lock's case, and its bolt
    k.box(w - 0.012, -Math.min(0.02, c.h * 0.16), -0.020, 0.024, 0.012, 0.008, 0xc9ced4, "metal", 0, 0.35, 0);
  }
  function tinPart(k, c) {                                   // its front at z = 0, its floor at y = 0
    const h = tall(c), t = 0.004;
    k.box(0, h / 2, -t / 2, TW, h, t, TIN, "metal"); k.box(0, t / 2, -TD / 2, TW, t, TD, IN, "metal");
    for (const s of [-1, 1]) k.box(s * (TW / 2 - t / 2), h / 2, -TD / 2, t, h, TD, TIN, "metal");
    k.box(0, h - 0.002, -TD * 0.76, TW, 0.004, TD * 0.48, TIN, "metal");
    for (const s of [-1, 1]) k.box(s * 0.032, h * 0.5, 0.010, 0.006, 0.006, 0.020, 0x23262b, "metal");
    k.box(0, h * 0.5, 0.020, 0.070, 0.008, 0.008, 0x23262b, "metal");
  }
  function lidPart(k) { k.box(0, 0.002, TD * 0.26, TW + 0.004, 0.004, TD * 0.52, TIN, "metal"); k.box(0, -0.004, TD * 0.515, TW + 0.004, 0.012, 0.004, TIN, "metal"); }
  function paperPart(k, W, i) {
    const n = 1 + Math.floor(hash(W.seed, i + 40) * 3), C = [0xf0eee6, 0xd9bd7f, 0xe6dfcc, 0xb9c2c9];
    for (let j = 0; j < n; j++) k.box(0.02 * (hash(i, j) - 0.5), 0.008 + j * 0.006, -0.11 - 0.02 * hash(j, i), 0.10 + 0.09 * hash(i + 3, j), 0.004, 0.15 + 0.03 * hash(i, j + 5), C[Math.floor(hash(i + 9, j) * 4)], "solid", 0, 0.3 * (hash(i, j + 9) - 0.5), 0);
  }
  // the dark behind the door: its four walls going back
  const HOLE = {};
  function holePart(k, c) {
    const key = c.h.toFixed(3); let g = HOLE[key];
    if (!g) {
      const a = [(c.w - 0.018) / 2, (c.h - 0.016) / 2], b = [a[0] * 0.62, a[1] * 0.62], P = [], C = [], quad = function (p, q, r, s, v) { for (const o of [p, q, r, p, r, s]) { P.push(o[0], o[1], 0); C.push(v, v, v * 1.05); } };
      const A = [[-a[0], -a[1]], [a[0], -a[1]], [a[0], a[1]], [-a[0], a[1]]], B = [[-b[0], -b[1]], [b[0], -b[1]], [b[0], b[1]], [-b[0], b[1]]];
      [0.17, 0.11, 0.055, 0.11].forEach(function (v, i) { const j = (i + 1) % 4; quad(A[i], A[j], B[j], B[i], v); }); quad(B[0], B[1], B[2], B[3], 0.018);
      g = HOLE[key] = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
    }
    k.put(g, k.F, 0xffffff, "solid", false, true);
  }
  // where each stands in the wall's frame, for a record r
  function doorAt(W, c, r, out) { return pose(c.x - c.w / 2 + 0.008, c.y, W.deep + 0.016, 0, -r.a, 0.03 * Math.min(1, r.a), out); }
  function tinAt(W, i, c, r, out) {
    if (r.s === 4) {
      const h = hash(W.seed + 5, i), side = h > 0.45, f = hash(i, W.seed + 6);
      return pose(c.x + 0.7 * (h - 0.4), side ? TW / 2 : 0.004, W.deep + 0.42 + 0.35 * f, 0, 6.28 * f, side ? Math.PI / 2 : 0, out);
    }
    return pose(c.x, c.y - tall(c) / 2, W.deep - 0.02 + r.out, 0.10 * smooth((r.out - 0.16) / 0.12), 0, 0, out);
  }
  function lidAt(W, i, c, r, out) { pose(0, tall(c), -TD * 0.52, -r.lid, 0, 0, _m2); return tinAt(W, i, c, r, out).multiply(_m2); }

  X.wall = function (o) {
    const K = CBZ.bankKit, KIT = CBZ.storeFixtureKit; if (!K || !K.depositPlan || !KIT || !o.parent) return null;
    const P = K.depositPlan(o.len, o.maxH), g = new THREE.Group(); g.name = "deposit-boxes"; g.position.set(o.x, 0, o.z); g.rotation.y = o.yaw; o.parent.add(g);
    let seed = 7; for (const ch of String(o.id)) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
    const W = { o: o, group: g, deep: P.deep, boxes: P.boxes, seed: seed, book: o.book, drawn: null, job: null, live: -1 };
    redraw(W);
    return W;
  };
  X.drop = function (W) { if (!W) return; if (W.job && !W.job.done) W.job.stop("stopped"); wipe(W.group); if (W.group.parent) W.group.parent.remove(W.group); };
  function wipe(g) { for (const m of g.children.slice()) { g.remove(m); m.traverse(function (o) { if (o.isMesh && o.geometry && !o.geometry._shared) o.geometry.dispose(); }); } }
  // all that is open and left alone, in one mesh a finish
  function redraw(W) {
    const k = CBZ.storeFixtureKit.create(), B = W.book(); let n = 0;
    if (W.drawn) { wipe(W.drawn); W.group.remove(W.drawn); W.drawn = null; }
    for (const i in B) {
      if (+i === W.live || !W.boxes[i]) continue; const c = W.boxes[i], r = B[i]; n++;
      pose(c.x, c.y, W.deep + 0.0185, 0, 0, 0, k.F); holePart(k, c); doorAt(W, c, r, k.F); doorPart(k, c);
      tinAt(W, i, c, r, k.F); tinPart(k, c); if (r.s < 4 || hash(i, 3) > 0.4) paperPart(k, W, +i); lidAt(W, i, c, r, k.F); lidPart(k);
      if (r.s === 4) for (let j = 0; j < 3; j++) { const x = c.x + 0.9 * (hash(i, j + 60) - 0.5), z = W.deep + 0.25 + 0.7 * hash(j + 7, i); pose(x, 0.004 + 0.001 * ((+i * 3 + j) % 7), z, 0, 6.28 * hash(i, j + 70), 0, k.F); k.box(0, 0, 0, 0.21, 0.0012, 0.29, j ? 0xf0eee6 : 0xe6dfcc, "solid"); }
    }
    if (!n) return;
    W.drawn = new THREE.Group(); W.drawn.name = "forced-boxes"; k.build(W.drawn); W.group.add(W.drawn);
    for (const i in B) if (+i !== W.live && B[i].s < 3) { const m = thing(W, +i); if (m) { W.drawn.add(m); tinAt(W, i, W.boxes[i], B[i], _m); lay(m, _m, W.boxes[i]); } }
  }
  function thing(W, i) {
    const n = kept(W, i); if (!n || !CBZ.itemAssetBaked) return null;
    let m = null; try { m = CBZ.itemAssetBaked(null, n); } catch (e) { m = null; } if (!m) return null;
    m.name = "kept"; m.userData.item = n; m.geometry._shared = true; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    return m;
  }
  function lay(m, tin, c) { const b = m.geometry.boundingBox; m.position.set(0, 0.026 - b.min.y, -0.115).applyMatrix4(tin); m.quaternion.setFromRotationMatrix(tin); }

  X.redraw = redraw;
  X.at = function (W, i, out) { const c = W.boxes[i]; W.group.updateWorldMatrix(true, false); const p = _p.set(c.x, c.y, W.deep).applyMatrix4(W.group.matrixWorld); out.x = p.x; out.y = p.y; out.z = p.z; return out; };
  // the nearest at a height he can lean on, an open one with something left in it first
  X.next = function (W, pos) {
    const B = W.book(); let best = -1, bd = 1e9;
    W.group.updateWorldMatrix(true, false); _p.set(pos.x, pos.y || 0, pos.z); W.group.worldToLocal(_p);
    const px = _p.x, py = _p.y, pz = _p.z; if (pz < W.deep - 0.1 || pz > W.deep + 2.2) return -1;
    for (let i = 0; i < W.boxes.length; i++) {
      const c = W.boxes[i], r = B[i], y = c.y - py; if (y < REACH[0] || y > REACH[1] || r && (r.s > 2 || r.s === 2 && !kept(W, i))) continue;
      const d = Math.abs(c.x - px) + 0.55 * Math.abs(y - 1.18) - (r ? 0.5 : 0); if (Math.abs(c.x - px) > 0.95) continue;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };

  /* ============================================================
     THE BAR, THE TIN, THE LID, THE HAND
     ============================================================ */
  X.force = function (actor, W, o) {
    o = o || {};
    const V = CBZ.verbs, BW = CBZ.boltwork, isP = !actor || actor === CBZ.player || actor.isPlayer === true, who = isP ? CBZ.player : actor;
    if (!V || !V.work || !BW || !BW.tool || W.job && !W.job.done) return null;
    let i = X.next(W, who.pos); if (i < 0) return null;
    const G = W.group.matrixWorld, n = new V3(G.elements[8], 0, G.elements[10]).normalize(), R = new V3(G.elements[0], 0, G.elements[2]).normalize();
    const at = { x: 0, z: 0, yaw: Math.atan2(-n.x, -n.z), speed: 1.6 }, look = new V3(), focus = new V3(), pt = new V3(), A = new V3(), L = new V3(), T = new V3(), Lh = new V3(), Hh = new V3(), bar = BW.tool("crowbar");
    const loc = function (x, y, z, out) { return out.set(x, y, z).applyMatrix4(G); };
    let c = null, r = null, ph = "", u = 0, v = 0, hang = 0, live = null, item = null, from = new V3(), q0 = new THREE.Quaternion(), fall = null, bup = new V3();
    const stand = function (x, z) { loc(x, 0, z, _p); at.x = _p.x; at.z = _p.z; };
    // one part of the live box, in the wall's frame
    const part = function (fn) { const g = new THREE.Group(), k = CBZ.storeFixtureKit.create(); fn(k); k.build(g); g.matrixAutoUpdate = false; W.group.add(g); return g; };
    const begin = function (j) {
      i = j; c = W.boxes[i]; const B = W.book(); r = B[i] || { s: 0, a: 0, out: 0, lid: 0 }; W.live = i; if (B[i]) redraw(W);
      live = null; if (r.s) raise(); ph = r.s < 1 ? "bar" : r.s < 2 ? "tin" : "take"; u = 0; loc(c.x, c.y, W.deep, focus); stand(c.x + 0.09, W.deep + 0.73);
    };
    function raise() {                                       // off the wall's own mesh and into pieces that move
      if (live) return;
      W.book()[i] = r;
      const w = function (k) { k.F.identity(); return k; };
      live = { hole: part(function (k) { holePart(w(k), c); }), door: part(function (k) { doorPart(w(k), c); }), tin: part(function (k) { tinPart(w(k), c); paperPart(w(k), W, i); }), lid: part(function (k) { lidPart(w(k)); }) };
      pose(c.x, c.y, W.deep + 0.0185, 0, 0, 0, live.hole.matrix); item = r.s < 3 ? thing(W, i) : null; if (item) W.group.add(item); settle();
    }
    function settle() {
      if (!live) return;
      doorAt(W, c, r, live.door.matrix); if (!fall) { tinAt(W, i, c, r, live.tin.matrix); lidAt(W, i, c, r, live.lid.matrix); }
      if (item && ph !== "pocket") lay(item, live.tin.matrix, c);
      for (const k in live) live[k].matrixWorldNeedsUpdate = true;
    }
    function lower() { if (live) for (const k in live) { W.group.remove(live[k]); wipe(live[k]); } live = null; if (item && item.parent) item.parent.remove(item); item = null; fall = null; W.live = -1; redraw(W); }
    const spring = function (dt) { if (r.a < 2.05) { v += 14 * dt; r.a += v * dt; } if (r.a >= 2.05) { r.a = 2.05; v = -0.22 * v; if (Math.abs(v) < 0.4) v = 0; } };
    // the bar: in the seam and leant on, or hanging out of his left hand
    function lever(J, a, back, k) {
      const P = J.B.pos, y0 = P.y || 0;
      loc(c.x + c.w / 2 - 0.006, c.y, W.deep + 0.012, pt);
      L.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(R, Math.sin(a)); L.y += 0.08; L.normalize(); T.copy(pt).addScaledVector(L, back);
      if (k > 0) {
        Hh.set(P.x - R.x * 0.27 + n.x * -0.10, y0 + 0.90, P.z - R.z * 0.27 + n.z * -0.10); Lh.copy(n).multiplyScalar(0.55).addScaledVector(R, -0.10); Lh.y = 0.80; Lh.normalize();
        L.lerp(Lh, k).normalize(); Hh.addScaledVector(Lh, -0.30); T.lerp(Hh, k);
      }
      _p.copy(T).addScaledVector(L, 0.318); bup.copy(Math.abs(L.y) > 0.9 ? n : UP);
      if (J.t < 0.6) { BW.coat(J, smooth((J.t - 0.12) / 0.45), _p, L, bup, false); T.copy(_p).addScaledVector(L, -0.318); }
      if (bar) { bar.visible = J.near && J.l.w > 0.8; BW.toolAt(bar, _p, L, bup); }
      const bx = R.x * 0.75 + n.x * 0.35, bz = R.z * 0.75 + n.z * 0.35;
      J.l.to(T.x + L.x * 0.30, T.y + L.y * 0.30, T.z + L.z * 0.30, lerp(-bx * 0.2, -R.x, k), 0.95 - 0.75 * k, lerp(-bz * 0.2, -R.z, k), lerp(R.x * 0.9 - n.x * 0.2, -n.x, k), -0.2, lerp(R.z * 0.9 - n.z * 0.2, -n.z, k), "grip"); J.l.rate = 40;
      if (k <= 0) J.r.to(T.x + L.x * 0.48, T.y + L.y * 0.48, T.z + L.z * 0.48, R.x * 0.25, 0.95, R.z * 0.25, -R.x * 0.7 - n.x * 0.6, -0.1, -R.z * 0.7 - n.z * 0.6, "grip");
    }
    begin(i);
    const J = W.job = V.work(actor, {
      key: "boxes", at: at, calm: true, focus: focus, broken: o.broken, lens: { pitch: 0.16, boom: 2.3, up: 1.22, x: R.x * 0.6, z: R.z * 0.6 },
      tick: function (J, dt) {
        const b = J.body, pace = dt * (o.pace || 1); b.look = look; b.leanMax = 0.6; b.lean = 0.10; b.drop = 0; b.roll = 0; b.twist = null; look.copy(focus);
        if (live && ph !== "bar") spring(dt);
        if (ph === "bar") {
          const ready = J.there && J.t > 0.6; if (hang > 0) hang = Math.max(0, hang - pace / 0.26);
          const push = ready && hang <= 0 ? smooth((u - 0.10) / 0.26) : 0; if (ready && hang <= 0) u += pace;
          lever(J, lerp(-0.30, 0.62, push), 0.05 * (1 - smooth(u / 0.10)), hang); if (hang > 0) J.r.to(J.l.p.x + L.x * 0.18, J.l.p.y + L.y * 0.18, J.l.p.z + L.z * 0.18, 0, 1, 0, -R.x * 0.7 - n.x * 0.6, -0.1, -R.z * 0.7 - n.z * 0.6, "grip");
          b.lean = 0.12 + 0.08 * push; b.twist = -0.10 + 0.34 * push; b.roll = 0.10 * push; b.drop = 0.06 * push;
          if (push > 0.35 && !live) { raise(); sfx("metal_hit", pt.x, pt.z, 0.5); }
          if (live && r.s < 1) r.a = 0.16 * push;
          if (push >= 1) {
            r.s = 1; v = 5; ph = "tin"; u = 0; sfx("car_metal", pt.x, pt.z, 0.5); sfx("thud", pt.x, pt.z, 0.5); if (o.noise) o.noise();
            if (CBZ.volfx && J.near) CBZ.volfx.sparks(pt.x, pt.y, pt.z, 4, { r: 0.01, speed: 1.8, nrm: { x: n.x, y: 0.2, z: n.z }, floorY: who.pos.y || 0, life: 0.25 });
          }
        } else if (ph === "tin" || ph === "lid" || ph === "take" || ph === "pocket" || ph === "fling") {
          hang = Math.min(1, hang + pace / 0.24); lever(J, 0.62, 0, hang);
          const h = tall(c), y = c.y - h / 2;
          if (ph === "tin") {                                // by its handle, and out
            loc(c.x, y + h * 0.5, W.deep + 0.004 + r.out, A); look.copy(A); J.r.rate = u > 0 ? 60 : 30;
            J.r.to(A.x, A.y, A.z, 0, 1, 0, -n.x, -0.15, -n.z, "grip");
            if (u <= 0 && (hang < 1 || J.r.q.distanceTo(A) > 0.05)) { if ((J._w = (J._w || 0) + dt) < 0.8) { settle(); return false; } }
            J._w = 0; u += pace / 0.34; r.out = Math.max(r.out, 0.27 * smooth(u)); b.lean = 0.10 - 0.06 * smooth(u);
            if (u >= 1) { ph = "lid"; u = 0; sfx("metal_hit", A.x, A.z, 0.25); }
          } else if (ph === "lid") {
            u += pace / 0.30; r.lid = 1.95 * smooth((u - 0.35) / 0.65);
            loc(c.x + 0.03, y + h + 0.012 + 0.20 * Math.sin(Math.min(1.5, r.lid)), W.deep - 0.02 + r.out - 0.018 - 0.20 * (1 - Math.cos(Math.min(1.5, r.lid))), A); look.copy(A); J.r.rate = 34;
            J.r.to(A.x, A.y, A.z, n.x * 0.35, 0.9, n.z * 0.35, -n.x, 0.20, -n.z, "scoop");
            if (u >= 1) { r.s = 2; ph = item ? "take" : "fling"; u = 0; if (o.opened) o.opened(i, item ? item.userData.item : null); }
          } else if (ph === "take") {
            item.getWorldPosition(A); look.copy(A); b.lean = 0.16; J.r.rate = 30;
            J.r.to(A.x, A.y + 0.035, A.z, 0, 1, 0, -n.x, -0.22, -n.z, u > 0.55 ? "clasp" : "scoop"); u += pace / 0.34;
            if (u >= 1 && (hang >= 1 || u > 3)) {
              r.s = 3; ph = "pocket"; u = 0; const root = CBZ.moneyWork.root(); root.attach(item); from.copy(item.position); q0.copy(item.quaternion);
              if (o.took) o.took(item.userData.item); sfx("pickup", A.x, A.z, 0.6);
            }
          } else if (ph === "pocket") {
            const P = J.B.pos; u += pace / 0.42; const e = smooth(u);
            b.lean = 0.06; A.set(P.x - n.x * 0.19 - R.x * 0.02, (P.y || 0) + 1.12, P.z - n.z * 0.19 - R.z * 0.02); item.position.copy(from).lerp(A, e); item.position.y += 0.06 * Math.sin(Math.PI * e); item.quaternion.copy(q0); look.copy(item.position);
            J.r.rate = 60; J.r.to(item.position.x, item.position.y + 0.03, item.position.z, R.x * 0.3 * e, 1 - 0.4 * e, R.z * 0.3 * e, -n.x * (1 - e) - R.x * e, -0.6, -n.z * (1 - e) - R.z * e, "clasp");
            if (u >= 1) { if (item.parent) item.parent.remove(item); item = null; ph = "fling"; u = 0; sfx("cloth", A.x, A.z, 0.6); }
          } else {                                           // out of the way with it
            const away = hash(W.seed + 9, i) < 0.55;
            if (away && !fall) {
              r.s = 3; loc(c.x, y + h * 0.5, W.deep + 0.004 + r.out, A); look.copy(A); J.r.rate = 45; J.r.to(A.x, A.y, A.z, 0, 1, 0, -n.x, -0.15, -n.z, "grip"); u += pace / 0.22;
              if (u > 0.6) r.out = Math.max(r.out, lerp(0.27, 0.47, smooth((u - 0.6) / 0.8)));
              if (u >= 1.4) { fall = { t: 0, m0: live.tin.matrix.clone(), p: new V3(), q: new THREE.Quaternion(), p1: new V3(), q1: new THREE.Quaternion(), s: new V3(), lid: 0 }; fall.m0.decompose(fall.p, fall.q, fall.s); r.s = 4; tinAt(W, i, c, r, _m).decompose(fall.p1, fall.q1, fall.s); }
            }
            if (!away) { r.s = 3; done(); return false; }
          }
        }
        if (fall) {
          J.r.off(); const drop = Math.max(0.05, fall.p.y - fall.p1.y), secs = Math.sqrt(2 * drop / 9.8); fall.t += dt; const k = Math.min(1, fall.t / secs);
          _p.copy(fall.p).lerp(fall.p1, k); _p.y = fall.p.y - drop * k * k; live.tin.matrix.compose(_p, _q.copy(fall.q).slerp(fall.q1, smooth(k)), _one);
          pose(0, tall(c), -TD * 0.52, -r.lid, 0, 0, _m2); live.lid.matrix.multiplyMatrices(live.tin.matrix, _m2);
          if (k >= 1) { loc(c.x, 0, W.deep + 0.5, A); sfx("metal_hit", A.x, A.z, 0.7); done(); return false; }
        }
        settle();
        return ph === "";
        function done() { lower(); const j = X.next(W, J.B.pos); if (j < 0 || o.once) { ph = ""; return; } begin(j); }
      },
      end: function (J, cut) { if (item && ph === "pocket" && item.parent) { item.parent.remove(item); item = null; } if (fall) r.s = 4; lower(); BW.putAway(bar, J); if (o.done) o.done(cut); },
    });
    if (!J) { lower(); if (bar && bar.parent) bar.parent.remove(bar); }
    return J;
  };
})();
