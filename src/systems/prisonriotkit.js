/* ============================================================
   systems/prisonriotkit.js — THE THINGS A RIOT USES, and they are in the room
   every day of the year.

   MATTRESSES  four spare ones stood against the mess's south wall for the men
               who sleep on the floor, TABLES two folding ones on edge along
               the east wall. Either is a body with a place: at home, dragged
               by a man (one end in his fists, the other on the floor behind
               it), stood against the door, or flat on the floor where it fell.
   TRAYS       the two stacks world/cafeteria.js sets out. They are drawn
               here, one instanced mesh, so a tray that is taken is gone from
               the stack, flies as itself, and lies where it stopped.
   SHIELDS     the gun room's own riot shield (world/armorykit.js) in the left
               hand of an officer who came for this.

   CBZ.riotKit
     ready()                                 built (the jail is standing)
     piece(kind)  pieces[]                   .st home|drag|move|slot|floor .by
     standFor(P, where)                      where a man stands to lift it / set it
     take(P, n) drag(P, n) send(P, "home"|"slot", i) topple(P) loose(P, k)
     shove(k)                                the pile given ground, 0..1
     tray.near(x, z, r) take(T, n) tuck(T, n) toss(T, by, x, y, z) put(T) list
     shield(g, on) shielded(g)
   Nothing here decides anything: systems/prisonriot.js does.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.prisonDuty) return;
  const DUTY = CBZ.prisonDuty, now = DUTY.now, rng = DUTY.rng;
  const h01 = CBZ.hash01 || (() => 0.5);
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0), Q4 = () => new THREE.Quaternion();
  const UP = V3(0, 1, 0), _x = V3(), _y = V3(), _z = V3(), _p = V3(), _m = new THREE.Matrix4(), _q = Q4(), _q2 = Q4(), _s = V3(1, 1, 1), _a = V3(), _b = V3();   // (_a, _b: a piece's own up and across while it is posed)

  // the mess (world/cafeteria.js): inner faces, its door in the east wall, the floor
  const IN = { x0: -28.7, x1: -19.25, z0: 6.25, z1: 21.75 }, DOOR = { x: -19.25, out: -18.75, z: 14, z0: 12.3, z1: 15.7 }, FY = 0.06;
  const MW = 0.76, ML = 1.90, MT = 0.11, TW = 0.76, TL = 1.83;

  let built = null, pieces = [], pushK = 0;

  /* ================================================================ shapes */
  function merge(list) { const U = THREE.BufferGeometryUtils || {}, f = U.mergeGeometries || U.mergeBufferGeometries; return f ? f(list, false) : list[0]; }
  function tint(g, hex, fn) {
    if (g.index) g = g.toNonIndexed();
    const c = new THREE.Color(hex), P = g.attributes.position, A = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { const k = fn ? fn(P.getX(i), P.getY(i), P.getZ(i)) : 1; A[i * 3] = c.r * k; A[i * 3 + 1] = c.g * k; A[i * 3 + 2] = c.b * k; }
    g.setAttribute("color", new THREE.BufferAttribute(A, 3)); g.deleteAttribute("uv");
    return g;
  }
  // a prison mattress: a slab of foam in sealed vinyl, fat in the middle, a welted seam round the edge
  function mattressGeo() {
    const g = new THREE.BoxGeometry(MW, ML, MT, 8, 16, 2), P = g.attributes.position, hw = MW / 2, hl = ML / 2;
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const u = Math.abs(x) / hw, v = Math.abs(y) / hl, e = Math.max(u, v);
      // the plan's corners rounded, the faces falling to the seam
      const cx = Math.max(0, Math.abs(x) - (hw - 0.07)), cy = Math.max(0, Math.abs(y) - (hl - 0.07)), cr = Math.hypot(cx, cy);
      if (cx > 0 && cy > 0 && cr > 0.07) { x -= Math.sign(x) * cx * (1 - 0.07 / cr); y -= Math.sign(y) * cy * (1 - 0.07 / cr); }
      const fall = e > 0.8 ? 1 - 0.42 * Math.pow((e - 0.8) / 0.2, 2) : 1, lump = 1 + 0.06 * Math.sin(x * 9 + 1.3) * Math.sin(y * 5.1 + 0.4);
      z *= fall * lump;
      P.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    const body = tint(g, 0x4c6a63, (x, y, z) => Math.abs(z) < 0.02 ? 0.62 : 0.94 + 0.06 * Math.sin(y * 3.1));
    const parts = [body];
    for (const s of [-1, 1]) {                                          // the welt, top and bottom seam
      const w = new THREE.BoxGeometry(MW - 0.10, 0.012, 0.012); w.translate(0, s * (hl - 0.002), 0); parts.push(tint(w, 0x2f443f));
      const l = new THREE.BoxGeometry(0.012, ML - 0.12, 0.012); l.translate(s * (hw - 0.002), 0, 0); parts.push(tint(l, 0x2f443f));
    }
    const tag = new THREE.PlaneGeometry(0.10, 0.06); tag.translate(0.22, -hl + 0.16, MT / 2 + 0.002); parts.push(tint(tag, 0xd9d4c2));
    return merge(parts);
  }
  // six feet of folding table: laminate, a steel lip, both leg frames folded into the back of it
  function tableGeo() {
    const parts = [], box = (w, h, d, x, y, z, hex) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); parts.push(tint(g, hex)); };
    box(TW, TL, 0.022, 0, 0, 0.010, 0xa79f8d);
    for (const s of [-1, 1]) { box(0.014, TL + 0.01, 0.034, s * TW / 2, 0, 0.004, 0x4a5058); box(TW + 0.01, 0.014, 0.034, 0, s * TL / 2, 0.004, 0x4a5058); }
    for (const s of [-1, 1]) {
      const y0 = s * 0.74, y1 = s * 0.08;
      for (const e of [-1, 1]) { const g = new THREE.CylinderGeometry(0.0135, 0.0135, Math.abs(y1 - y0), 7); g.translate(e * 0.29, (y0 + y1) / 2, -0.026 - (s > 0 ? 0.022 : 0)); parts.push(tint(g, 0x5a626b)); }
      const b = new THREE.CylinderGeometry(0.0135, 0.0135, 0.58, 7); b.rotateZ(Math.PI / 2); b.translate(0, y1, -0.026 - (s > 0 ? 0.022 : 0)); parts.push(tint(b, 0x5a626b));
      const br = new THREE.CylinderGeometry(0.008, 0.008, 0.62, 6); br.rotateZ(0.95 * s); br.translate(0, (y0 + y1) / 2, -0.02); parts.push(tint(br, 0x767e88));
      box(0.60, 0.04, 0.02, 0, y0, -0.012, 0x4a5058);
    }
    return merge(parts);
  }
  function trayGeo() {
    const W = 0.457, D = 0.356, parts = [], box = (w, h, d, x, y, z, k) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); parts.push(tint(g, 0xffffff, () => k)); };
    box(W - 0.02, 0.006, D - 0.02, 0, -0.008, 0, 0.80);
    for (const e of [-1, 1]) { box(W, 0.022, 0.016, 0, 0.002, e * (D / 2 - 0.008), 1); box(0.016, 0.022, D, e * (W / 2 - 0.008), 0.002, 0, 1); }
    box(0.012, 0.014, D - 0.04, 0.03, -0.002, 0, 0.92); box(0.19, 0.014, 0.012, 0.13, -0.002, 0.01, 0.92);      // the compartments' walls
    return merge(parts);
  }

  /* ========================================================= where things go */
  // an upright frame: long axis Y, broad axis X, back Z
  function basis(Y, X, q) { _y.copy(Y).normalize(); _x.copy(X).addScaledVector(_y, -_y.dot(X)).normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x, _y, _z); return q.setFromRotationMatrix(_m); }
  function homeOf(P, out) {
    if (P.kind === "mattress") {
      const c = P.i % 2, r = (P.i / 2) | 0, lean = 0.13 + 0.012 * r, j = (h01(P.i, 3.7, 0x51a) - 0.5) * 0.05;
      const Y = _a.set(j, Math.cos(lean), -Math.sin(lean));
      basis(Y, _b.set(1, 0, 0), out.q);
      out.p.set(-20.76 + c * 0.84 + j * 0.4, FY + 0.01, IN.z0 + 0.31 + r * 0.125).addScaledVector(Y.normalize(), ML / 2);
    } else {
      const lean = 0.24, X = _b.set(Math.sin(lean), Math.cos(lean), 0);
      basis(_a.set(0, 0, 1), X, out.q);
      out.p.set(IN.x1 - 0.23 - P.i * 0.075, FY, 8.62 + P.i * 0.09).addScaledVector(X, TW / 2);
    }
    return out;
  }
  // against the door, and how far the men outside have put it back (k)
  function slotOf(P, k, out) {
    const back = k * 1.05;
    if (P.kind === "mattress") {
      const lean = 0.10 + 0.30 * k + 0.03 * h01(P.i, 9.1, 0x51b), Y = _a.set(Math.sin(lean) * (1 - 2 * k), Math.cos(lean), 0.03 * (P.i % 2 ? 1 : -1));
      basis(Y, _b.set(0, 0, 1), out.q);
      out.p.set(DOOR.x - 0.20 - back * (0.85 + 0.3 * h01(P.i, 2.2, 0x51c)), FY + 0.01, DOOR.z0 + 0.43 + P.i * 0.847).addScaledVector(Y.normalize(), ML / 2);
    } else {
      const lean = 0.16 - 0.5 * k, X = _b.set(Math.sin(lean), Math.cos(lean), 0);
      basis(_a.set(0.10 * k * (P.i ? 1 : -1), 0, 1), X, out.q);
      out.p.set(DOOR.x - 0.50 - back, FY, 13.08 + P.i * 1.86).addScaledVector(X, TW / 2);
    }
    return out;
  }
  function floorOf(P, out) {
    const a = (h01(P.i, P.kind === "table" ? 4 : 1, 0x51d) - 0.5) * 0.9;
    if (P.kind === "mattress") { basis(_a.set(-Math.cos(a), 0.02, Math.sin(a)), _b.set(Math.sin(a), 0, Math.cos(a)), out.q); out.p.set(DOOR.x - 1.30 - 0.35 * (P.i % 2), FY + MT / 2 + (P.i % 2 ? 0.05 : 0), 12.55 + P.i * 0.97); }
    else { basis(_a.set(Math.sin(a) * 0.5, 0, 1), _b.set(-1, 0.03, 0), out.q); out.p.set(DOOR.x - 1.85, FY + 0.05 + 0.12 * P.i, 13.0 + P.i * 1.9); }
    return out;
  }
  const TO = { home: homeOf, slot: (P, o) => slotOf(P, pushK, o), floor: floorOf };
  // where his feet go to have hold of it there
  function standFor(P, where) {
    if (where === "slot") return P.kind === "mattress" ? { x: DOOR.x - 1.15, z: DOOR.z0 + 0.43 + P.i * 0.847, fx: DOOR.x, fz: DOOR.z0 + 0.43 + P.i * 0.847 } : { x: DOOR.x - 1.35, z: 13.08 + P.i * 1.86, fx: DOOR.x, fz: 13.08 + P.i * 1.86 };
    if (where === "home") return P.kind === "mattress" ? { x: -20.76 + (P.i % 2) * 0.84, z: IN.z0 + 1.02, fx: -20.76 + (P.i % 2) * 0.84, fz: IN.z0 } : { x: IN.x1 - 1.0, z: 8.7, fx: IN.x1, fz: 8.7 };
    // where it lies: at whichever end is nearer the middle of the room
    _y.set(0, 1, 0).applyQuaternion(P.m.quaternion); const L = P.kind === "mattress" ? ML : TL, s = (P.m.position.x + _y.x > P.m.position.x - _y.x) ? -1 : 1;
    const ex = P.m.position.x + s * _y.x * (L / 2 + 0.35), ez = P.m.position.z + s * _y.z * (L / 2 + 0.35);
    return { x: Math.min(IN.x1 - 0.7, ex), z: ez, fx: P.m.position.x, fz: P.m.position.z };
  }

  /* ==================================================================== solid */
  function solid(P, on) {
    if (P.col) { if (CBZ.colliderRemove) CBZ.colliderRemove(P.col); P.col = null; }
    if (!on || !CBZ.colliderAdd) return;
    P.m.updateMatrixWorld(true);
    const b = P.box.copy(P.geo.boundingBox).applyMatrix4(P.m.matrixWorld);
    P.col = CBZ.colliderAdd({ minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z, y0: 0, y1: Math.max(0.12, b.max.y), ref: P.m, noBreach: true });
  }

  /* ==================================================================== build */
  function build() {
    const root = CBZ.prisonRoot || CBZ.scene;
    if (built || !root || !DUTY.on()) return built;
    built = { root };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat._shared = true;
    const mg = mattressGeo(), tg = tableGeo(); mg.computeBoundingBox(); tg.computeBoundingBox(); mg._shared = tg._shared = true;
    const add = (kind, i) => {
      const geo = kind === "mattress" ? mg : tg, m = new THREE.Mesh(geo, mat);
      m.name = kind === "mattress" ? "spare mattress" : "folding table"; m.castShadow = m.receiveShadow = true; m.userData.dynamic = true;
      root.add(m);
      const P = { kind, i, m, geo, st: "home", by: null, box: new THREE.Box3(), col: null, a: null, fx: 0, fz: 0, len: kind === "mattress" ? ML : TL, l: V3(), r: V3(), at: 0 };
      const o = homeOf(P, { p: m.position, q: m.quaternion }); void o;
      pieces.push(P); solid(P, true);
    };
    for (let i = 0; i < 4; i++) add("mattress", i);
    for (let i = 0; i < 2; i++) add("table", i);
    buildTrays(root, mat);
    return built;
  }

  /* =================================================== a man and his mattress */
  const HAND = 0.84;
  function hands(P) {
    // the end he has: whichever is up
    _y.set(0, 1, 0).applyQuaternion(P.m.quaternion); _x.set(1, 0, 0).applyQuaternion(P.m.quaternion);
    const s = P.end || 1;
    _p.copy(P.m.position).addScaledVector(_y, s * (P.len / 2 - 0.05));
    P.l.copy(_p).addScaledVector(_x, 0.26); P.r.copy(_p).addScaledVector(_x, -0.26);
    const ch = P.by && P.by.char;
    if (!ch) return;
    // his left is on his left
    const yaw = P.by.group.rotation.y, lx = Math.cos(yaw), lz = -Math.sin(yaw), left = ch.parts && ch.parts.la && ch.parts.la.position.x >= 0 ? 1 : -1;
    if (((P.l.x - P.r.x) * lx + (P.l.z - P.r.z) * lz) * left < 0) { _z.copy(P.l); P.l.copy(P.r); P.r.copy(_z); }
  }
  function grip(P, on) {
    const ch = P.by && P.by.char; if (!ch || !CBZ.hurtPoses) return;
    if (on) { if (!P.G) P.G = { l: P.l, r: P.r, k: 1 }; hands(P); if (ch.grips !== P.G) CBZ.hurtPoses.grips(ch, P.G); }
    else if (ch.grips) CBZ.hurtPoses.grips(ch, null);
  }
  function letGo(P) { grip(P, false); P.by = null; }
  // the pose of it in his hands: his end at his belt, the other wherever it has been dragged to
  function dragPose(P, out) {
    const g = P.by.group, yaw = g.rotation.y, hx = g.position.x + Math.sin(yaw) * 0.40, hz = g.position.z + Math.cos(yaw) * 0.40, flat = Math.sqrt(P.len * P.len - (HAND - 0.1) * (HAND - 0.1));
    let dx = P.fx - hx, dz = P.fz - hz, d = Math.hypot(dx, dz);
    if (d < 0.05) { dx = Math.sin(yaw); dz = Math.cos(yaw); d = 1; }
    P.fx = hx + dx / d * flat; P.fz = hz + dz / d * flat;
    _p.set(hx, FY + HAND, hz);
    const Y = _a.set(hx - P.fx, HAND - 0.1, hz - P.fz), X = _b.crossVectors(Y, UP);
    basis(Y, X, out.q); out.p.set((hx + P.fx) / 2, FY + (HAND + 0.1) / 2, (hz + P.fz) / 2);
    return out;
  }
  const T1 = { p: V3(), q: Q4() };
  function begin(P, st, dur, lift) { P.st = st; P.a = { p0: P.m.position.clone(), q0: P.m.quaternion.clone(), t: 0, dur, lift: lift || 0, to: null }; }
  // he has hold of it: it comes off the wall and down behind his hands
  function take(P, n) {
    if (P.by && P.by !== n) return false;
    P.by = n; P.end = 1; solid(P, false);
    if (P.st === "floor") { _y.set(0, 1, 0).applyQuaternion(P.m.quaternion); const g = n.group.position; if ((_y.x * (g.x - P.m.position.x) + _y.z * (g.z - P.m.position.z)) < 0) { P.m.quaternion.multiply(_q.setFromAxisAngle(_z.set(0, 0, 1), Math.PI)); } }
    _y.set(0, -1, 0).applyQuaternion(P.m.quaternion);
    P.fx = P.m.position.x + _y.x * P.len / 2; P.fz = P.m.position.z + _y.z * P.len / 2;
    begin(P, "drag", 0.7, 0.05); P.at = now();
    return true;
  }
  function send(P, where) { begin(P, "move", where === "floor" ? 0.55 : 0.95, where === "floor" ? 0 : 0.10); P.a.to = where; }
  function drop(P) { if (P.st === "drag" || P.st === "move") { letGo(P); begin(P, "move", 0.5, 0); P.a.to = "fall"; } else P.by = null; }
  function fallPose(P, out) {
    // where it is, let go of: flat on the floor under itself
    const Y = _a.set(P.fx - P.m.position.x, 0, P.fz - P.m.position.z); if (Y.lengthSq() < 0.01) Y.set(0, 0, 1);
    Y.multiplyScalar(-1); basis(Y, _b.set(Y.z, 0, -Y.x), out.q); out.p.set(P.a.p0.x, FY + (P.kind === "table" ? 0.05 : MT / 2), P.a.p0.z); return out;
  }
  function settle(P, st) { P.st = st; P.a = null; if (P.by) letGo(P); solid(P, st === "home" || st === "slot" || st === "floor"); P.at = now(); if (st === "slot" || st === "floor") sound(P.kind === "table" ? "metal_hit" : "thud", P.m.position.x, P.m.position.z, 0.7); }
  function movePieces(dt) {
    for (const P of pieces) {
      if (P.by && (P.by.dead || (P.by.ko || 0) > 0 || !P.by.group)) { drop(P); }
      if (P.st === "drag") {
        dragPose(P, T1);
        if (P.a) { P.a.t += dt; const k = Math.min(1, P.a.t / P.a.dur), e = k * k * (3 - 2 * k); P.m.position.lerpVectors(P.a.p0, T1.p, e); P.m.quaternion.slerpQuaternions(P.a.q0, T1.q, e); if (k >= 1) P.a = null; }
        else { P.m.position.copy(T1.p); P.m.quaternion.copy(T1.q); }
        grip(P, true);
        if ((P.scr = (P.scr || 0) - dt) < 0 && (P.by._vx || P.by._vz)) { P.scr = 0.7; sound("cloth", P.fx, P.fz, 0.5); }
      } else if (P.st === "move" && P.a) {
        P.a.t += dt;
        const k = Math.min(1, P.a.t / P.a.dur), e = k * k * (3 - 2 * k), fall = P.a.to === "floor" || P.a.to === "fall", w = fall ? k * k : e;
        (P.a.to === "fall" ? fallPose : TO[P.a.to])(P, T1);
        P.m.position.lerpVectors(P.a.p0, T1.p, w); P.m.position.y += P.a.lift * Math.sin(Math.PI * e); P.m.quaternion.slerpQuaternions(P.a.q0, T1.q, w);
        if (P.by) { if (k < 0.72) grip(P, true); else grip(P, false); }
        if (k >= 1) settle(P, P.a.to === "fall" ? "floor" : P.a.to);
      } else if (P.st === "slot" && P.dirty) {
        P.dirty = false; slotOf(P, pushK, T1); P.m.position.copy(T1.p); P.m.quaternion.copy(T1.q);
        if (Math.abs(pushK - (P.colK || 0)) > 0.3) { P.colK = pushK; solid(P, true); }
      }
    }
  }
  function shove(k) { k = Math.max(0, Math.min(1, k)); if (Math.abs(k - pushK) < 1e-4) return; pushK = k; for (const P of pieces) if (P.st === "slot") P.dirty = true; if (!k) for (const P of pieces) P.colK = 0; }

  /* ==================================================================== trays */
  let mesh = null; const trays = [], CAP = 26, free3 = V3();
  function buildTrays(root) {
    const S = CBZ.prisonTrayStacks || [];
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat._shared = true;
    mesh = new THREE.InstancedMesh(trayGeo(), mat, CAP); mesh.name = "mess trays"; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.dynamic = true;
    const c = new THREE.Color();
    for (const s of S) for (let k = 0; k < s.n && trays.length < CAP; k++) {
      const T = { i: trays.length, st: "stack", s, k, p: V3(s.x, s.y + 0.008 + k * 0.022, s.z), q: Q4(), v: V3(), spin: 0, by: null, from: null, t: 0 };
      T.q.setFromAxisAngle(UP, (h01(k, s.z, 0x51e) - 0.5) * 0.08); trays.push(T); mesh.setColorAt(T.i, c.setHex(s.color));
    }
    mesh.count = trays.length; for (const T of trays) write(T); root.add(mesh);
  }
  function write(T) { _m.compose(T.p, T.q, _s); mesh.setMatrixAt(T.i, _m); mesh.instanceMatrix.needsUpdate = true; }
  // the top one of a stack, or any that lies on the floor
  function nearTray(x, z, r, floor) {
    let best = null, bd = r;
    for (const T of trays) {
      if (T.by || T.st !== "floor" && (floor || T.st !== "stack")) continue;
      if (T.st === "stack" && trays.some((o) => o.st === "stack" && o.s === T.s && o.k > T.k)) continue;
      const d = Math.hypot(T.p.x - x, T.p.z - z); if (d < bd) { bd = d; best = T; }
    }
    return best;
  }
  function takeTray(T, n) { if (T.by) return false; T.by = n; T.st = "hand"; T.tuck = -1; return true; }
  function leaveTray(T) { if (T.st !== "hand") return; T.st = "air"; T.from = T.by; T.by = null; T.v.set(0, 0, 0); T.spin = 1; T.t = 0; }
  function handAt(n, w, out) {
    const ch = n.char, k = ch.sockets && (w === "r" ? ch.sockets.rightHand : ch.sockets.leftHand);
    if (k) { k.updateWorldMatrix(true, false); return k.getWorldPosition(out); }
    const J = ch.low && ch.low[w === "r" ? "ra" : "la"]; if (!J) return out.copy(n.group.position).setY(1.1);
    J.updateWorldMatrix(true, false); return J.localToWorld(out.set(0, -0.27, 0));
  }
  // out of his hand at a point: flat, fast and spinning, and it carries
  const G = 6.2;
  function toss(T, n, x, y, z, speed) {
    handAt(n, "r", T.p);
    const dx = x - T.p.x, dz = z - T.p.z, d = Math.hypot(dx, dz) || 1, v = speed || 12.5, t = d / v;
    T.v.set(dx / d * v, (y - T.p.y) / t + 0.5 * G * t, dz / d * v); T.v.y = Math.max(-3, Math.min(4.5, T.v.y));
    T.q.setFromAxisAngle(_z.set(-dz / d, 0, dx / d), 0.16 + rng() * 0.12); T.spin = 17; T.st = "air"; T.from = n; T.by = null; T.t = 0; T.hit = null;
  }
  // back on a stack: the shortest of the two
  function putTray(T, S) { let k = 0; for (const o of trays) if (o !== T && o.st === "stack" && o.s === S) k++; T.s = S; T.k = k; T.st = "stack"; T.by = null; T.p.set(S.x, S.y + 0.008 + k * 0.022, S.z); T.q.setFromAxisAngle(UP, (rng() - 0.5) * 0.1); write(T); sound("click", S.x, S.z, 0.5); }
  let hitFn = null, _ty = 0;
  const tall = (c) => (c.y1 == null || _ty < c.y1) && (c.y0 == null || _ty > c.y0) && !c.off;
  function sound(name, x, z, vol) { if (CBZ.worldSfx) { try { CBZ.worldSfx(name, x, z, { volume: vol == null ? 1 : vol, ref: 9 }); } catch (e) {} } }
  function bodyHit(T, a, x, y, z) {
    if (a === T.from || a === T.hit || a.dead) return false;
    const p = a === CBZ.player ? a.pos : a.group && a.group.position; if (!p) return false;
    const h = (a.ko || 0) > 0 ? 0.5 : 1.85; if (y < p.y || y > p.y + h) return false;
    const dx = x - p.x, dz = z - p.z; return dx * dx + dz * dz < 0.17;
  }
  function moveTrays(dt) {
    if (!mesh) return;
    for (const T of trays) {
      if (T.st === "hand") {
        const n = T.by;
        if (!n || n.dead || (n.ko || 0) > 0 || !n.group) { leaveTray(T); continue; }
        const yaw = n.group.rotation.y, g = n.group.position, lead = n.char.parts && n.char.parts.la && n.char.parts.la.position.x >= 0 ? 1 : -1;
        if (T.tuck >= 0) {                                             // under his left arm
          const o = lead * (0.27 + T.tuck * 0.024), cx = Math.cos(yaw), sx = Math.sin(yaw);
          T.p.set(g.x + cx * o + sx * 0.03, g.y + 1.06, g.z - sx * o + cx * 0.03);
          T.q.setFromAxisAngle(UP, yaw + Math.PI / 2); T.q.multiply(_q.setFromAxisAngle(_z.set(1, 0, 0), Math.PI / 2 - 0.12)); 
        } else {
          handAt(n, "r", T.p); T.p.x += Math.sin(yaw) * 0.10; T.p.z += Math.cos(yaw) * 0.10; T.p.y += 0.02;
          T.q.setFromAxisAngle(UP, yaw); T.q.multiply(_q.setFromAxisAngle(_z.set(0, 0, 1), -lead * 0.25));
        }
        write(T); continue;
      }
      if (T.st !== "air") continue;
      T.t += dt;
      const x0 = T.p.x, z0 = T.p.z; T.v.y -= G * (T.spin > 6 ? 1 : 1.6) * dt;
      let x = x0 + T.v.x * dt, z = z0 + T.v.z * dt, y = T.p.y + T.v.y * dt;
      const fast = Math.hypot(T.v.x, T.v.z);
      if (fast > 1 && CBZ.segmentHitsCollider) {
        _ty = y; if (CBZ.segmentHitsCollider(x0, z0, x, z, 0.05, tall)) {
          sound("metal_hit", x0, z0, Math.min(1, fast / 12)); T.v.x *= -0.22; T.v.z *= -0.22; T.v.x += (rng() - 0.5) * 1.6; T.v.z += (rng() - 0.5) * 1.6; T.spin = 5; x = x0; z = z0;
        }
      }
      if (fast > 4.5) {
        let h = null;
        for (const g of CBZ.guards || []) if (bodyHit(T, g, x, y, z)) { h = g; break; }
        if (!h) for (const n of CBZ.npcs || []) if (!n._crowd && bodyHit(T, n, x, y, z)) { h = n; break; }
        if (!h && CBZ.player && bodyHit(T, CBZ.player, x, y, z)) h = CBZ.player;
        if (h) {
          T.hit = h; const dir = { x: T.v.x / fast, z: T.v.z / fast }, stop = hitFn ? hitFn(h, T.from, dir, y, fast) : null;
          if (stop === "shield") { sound("metal_hit", x, z, 1); T.v.x *= -0.35; T.v.z *= -0.35; T.v.y = 2.4 + rng() * 1.6; T.spin = 9; }
          else { sound("thud", x, z, 0.9); T.v.x *= -0.12; T.v.z *= -0.12; T.v.y = 1.2; T.spin = 4; }
          x = x0; z = z0;
        }
      }
      const fl = floorAt(x, z, y);
      if (y <= fl + 0.02) {
        y = fl + 0.012; if (T.v.y < -1.2) { sound("metal_hit", x, z, 0.45); T.v.y *= -0.3; T.spin *= 0.6; } else T.v.y = 0;
        const f = Math.max(0, 1 - 4.5 * dt); T.v.x *= f; T.v.z *= f; T.spin *= f;
        // it comes down flat
        free3.set(0, 1, 0).applyQuaternion(T.q); _q2.setFromUnitVectors(free3, _z.set(0, free3.y < 0 ? -1 : 1, 0)); _q2.multiply(T.q); T.q.slerp(_q2, Math.min(1, 14 * dt));
        if (Math.hypot(T.v.x, T.v.z) < 0.12 && !T.v.y) { T.q.copy(_q2); T.st = "floor"; T.at = now(); T.from = null; }
      }
      T.p.set(x, y, z);
      if (T.spin > 0.1) T.q.multiply(_q.setFromAxisAngle(UP, T.spin * dt));
      write(T);
    }
  }
  function floorAt(x, z, y) { const f = CBZ.floorAt ? CBZ.floorAt(x, z, y + 0.4) : 0; return f === f && f != null && f <= y + 0.45 ? f : (x > IN.x0 && x < IN.x1 && z > IN.z0 && z < IN.z1 ? FY : 0); }

  /* ================================================================== shields */
  let shieldGeos = null; const held = new Set();
  function shieldMesh() {
    const K = CBZ.armoryKit; if (!K || !K.riotShield) return null;
    if (!shieldGeos) { const b = K.bin(), hold = new THREE.Group(); K.riotShield(b, 0, 0, 0, 0); b.flush(hold); shieldGeos = hold.children.map((m) => { m.geometry._shared = true; return m; }); }
    const G2 = new THREE.Group(); G2.name = "riot shield"; G2.userData.dynamic = true;
    for (const m of shieldGeos) { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow; c.renderOrder = m.renderOrder; G2.add(c); }
    return G2;
  }
  function shield(g, on) {
    if (!on) { const S = g._rshield; if (S) { if (S.m.parent) S.m.parent.remove(S.m); if (g.char && CBZ.hurtPoses && g.char.grips === S.G) CBZ.hurtPoses.grips(g.char, null); g._rshield = null; held.delete(g); } return null; }
    if (g._rshield) return g._rshield;
    const m = shieldMesh(); if (!m || !built) return null;
    built.root.add(m); g._rshield = { m, up: 0, x: 0, z: 0, G: { l: V3(), r: V3(), k: 1 }, down: false, kick: 0 }; held.add(g);
    return g._rshield;
  }
  function moveShields(dt) {
    for (const g of held) {
      const S = g._rshield, ch = g.char;
      if (!S || !g.group || !g.group.parent) { if (S && S.m.parent) S.m.parent.remove(S.m); g._rshield = null; held.delete(g); continue; }
      const out = g.dead || (g.ko || 0) > 0 || (ch.fall && ch.fall.on);
      if (out) {
        if (!S.down) { S.down = true; S.t = 0; S.y0 = S.m.position.y; S.q0 = S.m.quaternion.clone(); if (CBZ.hurtPoses && ch.grips === S.G) CBZ.hurtPoses.grips(ch, null); sound("metal_hit", g.group.position.x, g.group.position.z, 0.8); }
        S.t = Math.min(1, S.t + dt * 2.6); const k = S.t * S.t, yaw = g.group.rotation.y;
        _q.setFromAxisAngle(UP, yaw); _q.multiply(_q2.setFromAxisAngle(_z.set(1, 0, 0), Math.PI / 2)); S.m.quaternion.slerpQuaternions(S.q0, _q, k); S.m.position.y = S.y0 + (floorAt(S.m.position.x, S.m.position.z, 1) + 0.04 - S.y0) * k;
        continue;
      }
      if (S.down) { S.down = false; S.up = 0; S.rise = 0; S.p0 = S.m.position.clone(); S.q0 = S.m.quaternion.clone(); }      // he stoops and it comes up off the floor with him
      S.up += ((S.want ? 1 : 0) - S.up) * Math.min(1, dt * 7); S.kick = Math.max(0, S.kick - dt * 3.4);
      const yaw = g.group.rotation.y, s = Math.sin(yaw), c = Math.cos(yaw), left = ch.parts && ch.parts.la.position.x >= 0 ? 1 : -1, u = S.up, p = g.group.position;
      const fwd = 0.30 + 0.12 * u + 0.20 * Math.sin(Math.PI * Math.min(1, S.kick)), sd = left * (0.24 - 0.20 * u), y = 0.50 + 0.12 * u + 0.012 * Math.sin((ch.phase || 0) * 2);
      S.m.position.set(p.x + s * fwd + c * sd, p.y + y, p.z + c * fwd - s * sd);
      _q.setFromAxisAngle(UP, yaw + left * 0.55 * (1 - u)); S.m.quaternion.copy(_q).multiply(_q2.setFromAxisAngle(_z.set(1, 0, 0), -0.06 * u + 0.10 * (1 - u)));
      if (S.rise != null) { S.rise += dt * 2.2; if (S.rise >= 1) S.rise = null; else { const r = S.rise * S.rise * (3 - 2 * S.rise); S.m.position.lerpVectors(S.p0, S.m.position, r); S.m.quaternion.slerpQuaternions(S.q0, _q2.copy(S.m.quaternion), r); } }
      S.m.updateMatrixWorld(true);
      // left fist on the grip, right heel of the hand on the pads when it is up
      S.G.l.set(0, 0.42, -0.10); S.m.localToWorld(S.G.l);
      if (u > 0.5) { S.G.r = S.Gr || (S.Gr = V3()); S.G.r.set(-left * 0.13, 0.62, -0.07); S.m.localToWorld(S.G.r); } else S.G.r = null;
      if (g.group.visible && CBZ.hurtPoses && ch.grips !== S.G && !ch.grips) CBZ.hurtPoses.grips(ch, S.G);
    }
  }

  /* ================================================================== the tick */
  CBZ.onUpdate(42.6, function (dt) {
    if (!DUTY.on() || (CBZ.game && CBZ.game.state !== "playing")) return;
    if (!built && !build()) return;
    movePieces(dt); moveTrays(dt);
  });
  CBZ.onUpdate(91.4, function (dt) { if (built && held.size && DUTY.on()) moveShields(dt); });

  function reset() {
    shove(0);
    for (const P of pieces) { if (P.by) letGo(P); P.a = null; P.st = "home"; homeOf(P, { p: P.m.position, q: P.m.quaternion }); solid(P, true); }
    if (mesh) { let i = 0; for (const s of CBZ.prisonTrayStacks || []) for (let k = 0; k < s.n && i < trays.length; k++, i++) { const T = trays[i]; T.s = s; T.k = k; T.st = "stack"; T.by = T.from = T.hit = null; T.p.set(s.x, s.y + 0.008 + k * 0.022, s.z); T.q.setFromAxisAngle(UP, (h01(k, s.z, 0x51e) - 0.5) * 0.08); write(T); } }
    for (const g of Array.from(held)) shield(g, false);
  }
  DUTY.onReset(reset);
  // (the jail is taken down: core/prisonlazy.js)
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { for (const P of pieces) solid(P, false); for (const g of Array.from(held)) shield(g, false); pieces.length = 0; trays.length = 0; mesh = null; built = null; pushK = 0; });

  CBZ.riotKit = {
    IN, DOOR, FY,
    ready() { return !!built; }, pieces, trays, standFor, take, send, drop, shove, shield, handAt,
    get push() { return pushK; },
    topple(P) { if (P.st === "slot" || P.st === "drag") { if (P.by) letGo(P); solid(P, false); send(P, "floor"); } },
    slots() { let k = 0; for (const P of pieces) if (P.st === "slot") k++; return k; },
    tray: { near: nearTray, take: takeTray, leave: leaveTray, toss, put: putTray, loose() { let k = 0; for (const T of trays) if (T.st === "floor") k++; return k; } },
    onTrayHit(f) { hitFn = f; },
    shielded(g, dir) { const S = g && g._rshield; if (!S || S.down || S.up < 0.5) return false; const yaw = g.group.rotation.y; return -(dir.x * Math.sin(yaw) + dir.z * Math.cos(yaw)) > 0.35; },
  };
})();
