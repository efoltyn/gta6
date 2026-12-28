/* ============================================================
   src/world/coast_people.js: the people of the Shark Sim beach.

   entities/survivorbot.js owns a body that walks or swims; this file gives
   each of those bodies a reason to be on the beach and a head of its own, and
   takes the body over only for what a walker or a swimmer cannot be: lying on
   a towel, on a board, floating on the back, in the tower, in somebody's arms.

     b._coast      what this person is doing and what they know (rec())
     b._coastOwn   this file owns the position and the pose right now
                   (survivorbot.js skips the body, exactly like _aboard)

   Nobody here knows where the shark is. They know what they saw (a fin, a
   dark shape, from where they stand and the way they face) or what somebody
   shouted and pointed at. The rest follows from that and from temperament.

   Shark Sim only: CBZ.beachDay.on is false in every other mode.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const wrap = function (a) { while (a > Math.PI) a -= 6.283185307; while (a < -Math.PI) a += 6.283185307; return a; };
  const smooth = function (k) { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const rnd = Math.random;                                   // live effects and choices in play, never placement
  const h01 = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b || 0, s || 0) : ((Math.sin(a * 12.9 + (b || 0) * 78.2 + (s || 0)) * 43758.5) % 1 + 1) % 1; };

  const PIER = 0.30;                                         // sea_scene.js: the pier's bearing
  const A0 = PIER - 0.42, A1 = PIER - 0.075;                 // the swim zone between the float lines
  const TOWER_A = PIER - 0.2;
  const BD = CBZ.beachDay = {
    on: false, bearing: PIER - 0.25, t: 0, flag: "green", closed: false,
    slots: [], calls: [], rescue: null, seenT: -99, seenX: 0, seenZ: 0, stats: {},
  };

  let A = null, cx = 0, cz = 0;
  const wlC = new Map();
  function depthAt(x, z) { return CBZ.survFloodDepthMeanAt ? CBZ.survFloodDepthMeanAt(x, z) : 0; }
  function ground(x, z) { return CBZ.surv.floorAt(x, z); }
  function seaY(x, z) { return CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : -0.8; }
  // where the water starts along a bearing (cached per half degree: the bed does not move)
  function wl(a) {
    const k = Math.round(wrap(a) * 115);
    let v = wlC.get(k);
    if (v != null) return v;
    let lo = A.radius * 0.9, hi = A.radius + 44;
    const c = Math.cos(k / 115), s = Math.sin(k / 115);
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (depthAt(cx + c * m, cz + s * m) > 0.02) hi = m; else lo = m; }
    v = (lo + hi) / 2; wlC.set(k, v);
    return v;
  }
  function angOf(p) { return Math.atan2(p.z - cz, p.x - cx); }
  function off(p) { return Math.hypot(p.x - cx, p.z - cz) - wl(angOf(p)); }      // metres past the waterline (minus is sand)
  BD.wl = wl; BD.off = off; BD.angOf = angOf; BD.seaY = seaY; BD.depthAt = depthAt; BD.ground = ground;
  BD.point = function (a, d) { const r = wl(a) + d; return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r }; };

  // ============================================================
  //  THINGS: towels, umbrellas, boards, the ball. One material, instanced.
  // ============================================================
  let G = null, MAT = null, towelIM = null, umbIM = null, boardIM = null, ballM = null;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color();
  // merged boxes and cones with one colour each: [geometry, hex, x, y, z, rx, ry, rz]
  function merge(list) {
    const P = [], N = [], C = [];
    for (const it of list) {
      const geo = it[0].index ? it[0].toNonIndexed() : it[0].clone();
      _e.set(it[5] || 0, it[6] || 0, it[7] || 0, "YXZ");
      _m.compose(_p.set(it[2] || 0, it[3] || 0, it[4] || 0), _q.setFromEuler(_e), _s.set(1, 1, 1));
      geo.applyMatrix4(_m);
      const p = geo.attributes.position.array, n = geo.attributes.normal.array;
      for (let i = 0; i < p.length; i += 3) {
        P.push(p[i], p[i + 1], p[i + 2]); N.push(n[i], n[i + 1], n[i + 2]);
        _c.setHex(typeof it[1] === "function" ? it[1](p[i], p[i + 1], p[i + 2], i / 9 | 0) : it[1]); C.push(_c.r, _c.g, _c.b);
      }
      geo.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    out.computeBoundingSphere();
    return out;
  }
  BD.merge = merge;
  BD.mat = function () { return MAT || (MAT = new THREE.MeshLambertMaterial({ vertexColors: true })); };
  BD.group = function () { return G; };
  function inst(geo, n, name) {
    const im = new THREE.InstancedMesh(geo, BD.mat(), n);
    im.name = name; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true;
    im.userData.dynamic = true;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) { im.setMatrixAt(i, _m); im.setColorAt(i, _c.setHex(0xffffff)); }
    G.add(im);
    return im;
  }
  const BOARD_L = 2.25, BOARD_N = 8, TOWEL_N = 12, UMB_N = 6;
  function boardGeo() {
    const b = new THREE.BoxGeometry(0.56, 0.075, BOARD_L, 4, 1, 14).toNonIndexed(), p = b.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      const t = p[i + 2] / (BOARD_L / 2);                    // -1 tail .. 1 nose
      const w = t > 0 ? Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.6))) : 1 - 0.42 * Math.pow(-t, 2.4);
      p[i] *= Math.max(0.03, w);
      p[i + 1] = p[i + 1] * (0.55 + 0.45 * w) + 0.11 * Math.pow(Math.max(0, t), 2.4) + 0.03 * t * t;   // rocker
    }
    b.computeVertexNormals();
    return merge([[b, function (x) { return Math.abs(x) < 0.05 ? 0x5a6a70 : 0xffffff; }],
      [new THREE.BoxGeometry(0.02, 0.15, 0.13), 0x23282b, 0, -0.1, -0.92, 0.35]]);
  }
  function buildThings() {
    if (G && G.parent === A.root) return;
    G = new THREE.Group(); G.name = "coastPeopleProps"; G.userData.dynamic = true;
    A.root.add(G);
    towelIM = inst(merge([[new THREE.BoxGeometry(0.92, 0.03, 1.9), 0xffffff], [new THREE.BoxGeometry(0.93, 0.032, 0.12), 0xd8d8d0, 0, 0, 0.72], [new THREE.BoxGeometry(0.93, 0.032, 0.12), 0xd8d8d0, 0, 0, -0.72]]), TOWEL_N, "beachTowels");
    const cone = new THREE.ConeGeometry(1.25, 0.46, 10, 1).toNonIndexed();
    umbIM = inst(merge([[new THREE.CylinderGeometry(0.022, 0.022, 2.35, 6), 0xe8e4da, 0, 1.0, 0],
      [cone, function (x, y, z) { const k = Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI / 5) + 0.5); return k & 1 ? 0xffffff : 0xb9c2c4; }, 0.12, 2.06, 0, 0, 0, -0.14]]), UMB_N, "beachUmbrellas");
    boardIM = inst(boardGeo(), BOARD_N, "beachBoards");
    const bg = new THREE.SphereGeometry(0.13, 12, 8).toNonIndexed();
    ballM = new THREE.Mesh(merge([[bg, function (x, y, z) { const k = Math.floor((Math.atan2(z, x) + Math.PI) / 1.0472); return k % 3 === 0 ? 0xd8a51f : k % 3 === 1 ? 0xf1efe6 : 0x2a62a8; }]]), BD.mat());
    ballM.name = "beachBall"; ballM.castShadow = true;
    G.add(ballM);
  }

  // ============================================================
  //  THE DAY'S PLACES. Seeded, so the same beach on every client.
  // ============================================================
  const TOWEL_COL = [0xe88a3c, 0x2f6fc8, 0xd8372f, 0xf2eee0, 0x3aa86a, 0xf2c94a, 0x1fa7a8, 0xe85a8a];
  const BOARD_COL = [0xf2eee0, 0x2f8fc0, 0xe0b23a, 0xd9583a, 0x7fc4a0, 0xf2eee0, 0x3a6ea8, 0xd8c23a];
  const towels = [], boards = [], umbs = [];
  function slot(job, a, d, extra) {
    const p = BD.point(a, d);
    const s = Object.assign({ job: job, a: a, d: d, x: p.x, z: p.z, who: null, mate: -1, i: BD.slots.length }, extra || {});
    BD.slots.push(s);
    return s;
  }
  // how far out along a bearing the water is that deep (between lo and hi metres off)
  function outTo(a, want, lo, hi) { for (let d = lo; d < hi; d += 0.75) { const p = BD.point(a, d); if (depthAt(p.x, p.z) >= want) return d; } return hi; }
  function layOut() {
    BD.slots.length = 0; towels.length = 0; boards.length = 0; umbs.length = 0;
    slot("guard", TOWER_A, -9);
    slot("flag", TOWER_A + 0.055, -7.5);
    // towels in pairs, feet to the sea, clear of the tower and the pier
    let k = 0;
    for (let i = 0; i < 9 && towels.length < 10; i++) {
      const a = PIER - 0.46 + i * 0.052, d = -6.5 - (i % 3) * 2.7;
      if (Math.abs(a - TOWER_A) < 0.045 || Math.abs(a - PIER) < 0.04) continue;
      const pair = [];
      for (let j = 0; j < 2 && towels.length < 10; j++) {
        const s = slot("sun", a + j * 0.0115, d + h01(i, j, 5) * 0.5, { sit: h01(i, j, 9) > 0.62, k: k++ });
        const ca = Math.cos(s.a), sa = Math.sin(s.a);
        s.towel = towels.length;
        towels.push({ x: s.x, z: s.z, yaw: Math.atan2(ca, sa) + (h01(i, j, 3) - 0.5) * 0.3, col: TOWEL_COL[(h01(i, j, 7) * TOWEL_COL.length) | 0], roll: 0 });
        pair.push(s);
      }
      if (pair.length === 2) { pair[0].mate = pair[1].i; pair[1].mate = pair[0].i; }
      if (i % 2 === 0 && umbs.length < UMB_N) { const u = BD.point(a - 0.008, d - 1.35); umbs.push({ x: u.x, z: u.z, ry: h01(i, 1, 11) * 6.28, col: TOWEL_COL[(h01(i, 4, 7) * TOWEL_COL.length) | 0] }); }
    }
    const bc = BD.point(PIER - 0.335, -3.6);
    for (let i = 0; i < 5; i++) { const s = slot("ball", PIER - 0.335, -3.6); s.x = bc.x + Math.cos(i * 1.2566) * 3.1; s.z = bc.z + Math.sin(i * 1.2566) * 3.1; s.n = i; }
    BD.ballC = bc;
    // standing about in the water in twos, knee to waist deep
    for (let i = 0; i < 4; i++) {
      const a = PIER - 0.39 + i * 0.075, d = 3.6 + h01(i, 3, 21) * 5;
      const s0 = slot("wade", a, d), s1 = slot("wade", a + 0.011, d + 0.35);
      s0.mate = s1.i; s1.mate = s0.i;
    }
    for (let i = 0; i < 3; i++) slot("lap", i & 1 ? A1 - 0.03 : A0 + 0.03, outTo(A0 + 0.17, 1.9, 12, 19.5) - i * 1.6, { n: i });
    for (let i = 0; i < 2; i++) {
      const a = PIER - 0.34 + i * 0.15;
      const d = outTo(a, 1.6, 9, 17), s0 = slot("float", a, d), s1 = slot("float", a + 0.016, d + 0.9);
      s0.mate = s1.i; s1.mate = s0.i;
    }
    for (let i = 0; i < 4; i++) slot("surf", PIER + 0.30 + i * 0.075, 27 + (i & 1) * 4, { board: i });
    const sn = outTo(PIER + 0.1, 1.6, 9, 24); slot("snorkel", PIER + 0.10, sn); slot("snorkel", PIER + 0.115, sn + 1.5);
    BD.slots[BD.slots.length - 1].mate = BD.slots.length - 2; BD.slots[BD.slots.length - 2].mate = BD.slots.length - 1;
    slot("jog", PIER - 0.7, -1.6, { n: 0 }); slot("jog", PIER + 0.8, -2.2, { n: 1 });
    // the rest of the shore: a few more who only stand in it
    for (let i = 0; i < 3; i++) { const a = PIER + 1.3 + i * 1.3, s0 = slot("wade", a, 4.5), s1 = slot("wade", a + 0.012, 5); s0.mate = s1.i; s1.mate = s0.i; }
    for (let i = 0; i < BOARD_N; i++) {
      const surf = i < 4, a = surf ? PIER + 0.30 + i * 0.03 : 0, p = surf ? BD.point(a, -4) : { x: 0, z: 0 };
      boards.push({ on: i < 5, x: p.x, z: p.z, y: 0, yaw: a * -1 + 0.6 + i * 0.4, pitch: 0, roll: 0, held: null, vx: 0, vz: 0, col: BOARD_COL[i], sand: true });
    }
    // number 4 is the lifeguard's: yellow, on the sand at the foot of the tower
    const rb = BD.point(TOWER_A + 0.022, -7.6);
    Object.assign(boards[4], { x: rb.x, z: rb.z, yaw: Math.atan2(Math.cos(TOWER_A), Math.sin(TOWER_A)), col: 0xe2b21a, home: { x: rb.x, z: rb.z } });
  }
  function drawStill() {
    for (let i = 0; i < TOWEL_N; i++) {
      const t = towels[i];
      if (!t || t.roll >= 1) { _m.makeScale(0, 0, 0); towelIM.setMatrixAt(i, _m); continue; }
      // rolled up from the foot end as it is packed
      _e.set(0, t.yaw, 0); _s.set(1, 1 + t.roll * 4, 1 - t.roll * 0.9);
      const r = t.roll * 0.85;
      _m.compose(_p.set(t.x - Math.sin(t.yaw) * r, ground(t.x, t.z) + 0.02 + t.roll * 0.05, t.z - Math.cos(t.yaw) * r), _q.setFromEuler(_e), _s);
      towelIM.setMatrixAt(i, _m); towelIM.setColorAt(i, _c.setHex(t.col));
    }
    towelIM.instanceMatrix.needsUpdate = true; if (towelIM.instanceColor) towelIM.instanceColor.needsUpdate = true;
    for (let i = 0; i < UMB_N; i++) {
      const u = umbs[i];
      if (!u) { _m.makeScale(0, 0, 0); umbIM.setMatrixAt(i, _m); continue; }
      _e.set(0, u.ry, 0);
      _m.compose(_p.set(u.x, ground(u.x, u.z) - 0.25, u.z), _q.setFromEuler(_e), _s.set(1, 1, 1));
      umbIM.setMatrixAt(i, _m); umbIM.setColorAt(i, _c.setHex(u.col));
    }
    umbIM.instanceMatrix.needsUpdate = true; if (umbIM.instanceColor) umbIM.instanceColor.needsUpdate = true;
    for (let i = 0; i < BOARD_N; i++) if (boards[i]) boardIM.setColorAt(i, _c.setHex(boards[i].col));
    if (boardIM.instanceColor) boardIM.instanceColor.needsUpdate = true;
  }
  function drawBoards() {
    for (let i = 0; i < BOARD_N; i++) {
      const b = boards[i];
      if (!b || !b.on) { _m.makeScale(0, 0, 0); boardIM.setMatrixAt(i, _m); continue; }
      _e.set(b.pitch, b.yaw, b.roll, "YXZ");
      _m.compose(_p.set(b.x, b.y, b.z), _q.setFromEuler(_e), _s.set(1, 1, i === 4 ? 1.35 : 1));
      boardIM.setMatrixAt(i, _m);
    }
    boardIM.instanceMatrix.needsUpdate = true;
  }
  // a board nobody has hold of: lies on the sand, or floats and drifts in
  function looseBoards(dt) {
    for (let i = 0; i < boards.length; i++) {
      const b = boards[i];
      if (!b.on || b.held) continue;
      const d = depthAt(b.x, b.z);
      if (d > 0.12) {
        b.sand = false;
        const a = angOf(b), k = Math.exp(-0.8 * dt);
        b.vx = b.vx * k - Math.cos(a) * 0.35 * dt; b.vz = b.vz * k - Math.sin(a) * 0.35 * dt;
        b.x += b.vx * dt; b.z += b.vz * dt;
        const y = seaY(b.x, b.z);
        b.pitch += ((y - seaY(b.x + Math.sin(b.yaw), b.z + Math.cos(b.yaw))) * 0.8 - b.pitch) * Math.min(1, 4 * dt);
        b.roll *= Math.exp(-1.5 * dt); b.y += (y + 0.01 - b.y) * Math.min(1, 9 * dt); b.yaw += Math.sin(BD.t * 0.4 + i) * 0.05 * dt;
      } else if (!b.sand) {                                    // dropped, or washed up: it falls flat and stays
        const y = ground(b.x, b.z) + 0.07, k = Math.exp(-9 * dt);
        b.vy = (b.vy || 0) - 9.8 * dt; b.y = Math.max(y, b.y + b.vy * dt); b.roll *= k; b.pitch *= k; b.vx = b.vz = 0;
        if (b.y <= y + 0.001 && Math.abs(b.roll) < 0.02) { b.sand = true; b.roll = b.pitch = b.vy = 0; b.y = y; }
      } else if (!b.y) b.y = ground(b.x, b.z) + 0.07;
    }
  }

  // ============================================================
  //  THE BODY, WHILE IT IS OURS
  // ============================================================
  // hip and knee flexion, arm swing and spread, elbows, back, neck
  const LLX = 0, LLZ = 1, KL = 2, RLX = 3, RLZ = 4, KR = 5, LAX = 6, LAZ = 7, EL = 8, RAX = 9, RAZ = 10, ER = 11, BX = 12, BY = 13, BZ = 14, NX = 15, NY = 16, NJ = 17;
  const F = function () { return Float32Array.from(arguments); };
  //            llx    llz    kl    rlx    rlz   kr    lax    laz    el     rax    raz    er     bx     by  bz  nx     ny
  const POSE = {
    stand: F(0, 0, 0, 0, 0, 0, 0, 0.08, -0.15, 0, -0.08, -0.15, 0, 0, 0, 0, 0),
    prone: F(0.06, -0.06, 0.12, 0.06, 0.06, 0.12, -1.6, 0.12, -0.3, -1.6, -0.12, -0.3, -0.20, 0, 0, -0.62, 0),
    straddle: F(-1.28, -0.52, 1.30, -1.28, 0.52, 1.30, -0.55, 0.12, -0.55, -0.55, -0.12, -0.55, 0.14, 0, 0, -0.05, 0),
    surf: F(-0.72, -0.30, 1.05, -0.62, 0.34, 0.95, -0.35, 1.15, -0.35, -0.55, -0.95, -0.45, 0.42, 0, 0, -0.25, 0),
    back: F(-0.14, -0.10, 0.20, -0.06, 0.10, 0.12, -0.25, 1.30, -0.18, -0.25, -1.30, -0.18, -0.06, 0, 0, -0.16, 0),
    limp: F(-0.10, -0.20, 0.25, -0.02, 0.22, 0.10, -0.10, 0.75, -0.35, 0.05, -0.55, -0.15, 0.04, 0, 0.05, -0.34, 0.45),
    crouch: F(-1.15, -0.1, 1.55, -0.95, 0.1, 1.45, -0.55, 0.2, -0.7, -0.55, -0.2, -0.7, 0.55, 0, 0, -0.3, 0),
    winded: F(-0.34, -0.1, 0.36, -0.34, 0.1, 0.36, -0.98, 0.05, -0.28, -0.98, -0.05, -0.28, 0.72, 0, 0, -0.35, 0),
    reach: F(-0.9, -0.1, 1.2, -0.3, 0.1, 0.9, -1.0, 0.1, -0.35, -1.0, -0.1, -0.35, 0.65, 0, 0, -0.35, 0),
    air: F(-0.7, -0.12, 0.9, -0.45, 0.12, 0.7, -1.2, 0.9, -0.4, -1.2, -0.9, -0.4, 0.15, 0, 0, 0.1, 0),
  };
  const T = new Float32Array(NJ);
  function hs(ch) { return (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.7; }
  function hipH(b) { const ch = b.char; return ch ? (ch.hipY > 0 ? ch.hipY : 1.0) * hs(ch) : 0.72; }
  function kneeOf(ch, leg) { return ch.low && ch.low[leg] ? ch.low[leg] : ch.parts[leg].userData.low; }
  // eased toward a pose and written over whatever the walk cycle left
  function pose(b, src, rate, dt) {
    const ch = b.char, c = b._coast;
    if (!ch || !ch.parts) return;
    let p = c.p;
    if (!p) {
      p = c.p = new Float32Array(NJ);
      p[LLX] = ch.parts.ll.rotation.x; p[RLX] = ch.parts.rl.rotation.x; p[LAX] = ch.parts.la.rotation.x; p[RAX] = ch.parts.ra.rotation.x;
      p[LAZ] = ch.parts.la.rotation.z; p[RAZ] = ch.parts.ra.rotation.z; p[BX] = ch.body ? ch.body.rotation.x : 0;
    }
    const k = 1 - Math.exp(-rate * dt);
    for (let i = 0; i < NJ; i++) p[i] += (src[i] - p[i]) * k;
    ch.parts.ll.rotation.set(p[LLX], 0, p[LLZ]); ch.parts.rl.rotation.set(p[RLX], 0, p[RLZ]);
    ch.parts.la.rotation.set(p[LAX], 0, p[LAZ]); ch.parts.ra.rotation.set(p[RAX], 0, p[RAZ]);
    const L = kneeOf(ch, "ll"), R = kneeOf(ch, "rl"), l = kneeOf(ch, "la"), r = kneeOf(ch, "ra");
    if (L) L.rotation.x = p[KL]; if (R) R.rotation.x = p[KR]; if (l) l.rotation.x = p[EL]; if (r) r.rotation.x = p[ER];
    if (ch.body) ch.body.rotation.set(p[BX], p[BY], p[BZ]);
    if (ch.neck) { ch.neck.rotation.x = p[NX]; ch.neck.rotation.y = p[NY]; }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    b._poseHeld = false;
  }
  // the arms only, over a walk the mover has already posed
  function arms(b, src, w) {
    const ch = b.char; if (!ch || !ch.parts || w <= 0) return;
    const la = ch.parts.la.rotation, ra = ch.parts.ra.rotation, l = kneeOf(ch, "la"), r = kneeOf(ch, "ra");
    la.x += (src[LAX] - la.x) * w; la.z += (src[LAZ] - la.z) * w; ra.x += (src[RAX] - ra.x) * w; ra.z += (src[RAZ] - ra.z) * w;
    if (l) l.rotation.x += (src[EL] - l.rotation.x) * w; if (r) r.rotation.x += (src[ER] - r.rotation.x) * w;
    b._poseHeld = false;
  }
  function own(b, secs) {
    const c = b._coast;
    c.from = c.from || { p: new THREE.Vector3(), q: new THREE.Quaternion() };
    if (!b._coastOwn) c.yaw = b.group.rotation.y;
    c.from.p.copy(b.pos); c.from.q.copy(b.group.quaternion); c.bl = 0; c.blT = secs || 0.35; c.p = null;
    b._coastOwn = true; b.speed = 0;
    if (b.char) b.char.swimming = false;
  }
  // put the body somewhere, blended out of wherever it was when it became ours
  function place(b, x, y, z, yaw, pitch, roll, dt) {
    const c = b._coast;
    c.yaw = yaw;
    _e.set(pitch || 0, yaw, roll || 0, "YXZ"); _q.setFromEuler(_e);
    if (c.bl < 1) {
      c.bl = Math.min(1, c.bl + dt / c.blT);
      const k = smooth(c.bl);
      b.pos.set(c.from.p.x + (x - c.from.p.x) * k, c.from.p.y + (y - c.from.p.y) * k, c.from.p.z + (z - c.from.p.z) * k);
      b.group.quaternion.copy(c.from.q).slerp(_q, k);
    } else { b.pos.set(x, y, z); b.group.quaternion.copy(_q); }
  }
  function letGo(b) {
    const c = b._coast;
    if (!b._coastOwn) return;
    b._coastOwn = false; c.p = null; c.lying = false;
    const M = CBZ.moves;
    if (M && M.posture && M.posture(b) !== "stand" && M.stand) M.stand(b, { instant: true });
    b.group.rotation.set(0, c.yaw || 0, 0);
    if (b.char && b.char.body) { b.char.body.rotation.set(0, 0, 0); }
    b.target.set(b.pos.x, 0, b.pos.z); b.pause = 0;
    b._floatY = b.pos.y;                                     // the swimmer's own float line starts from here
    if (c.board != null && boards[c.board] && boards[c.board].held === b) dropBoard(c);
  }
  const FLOAT_D = 1.45;                                      // about where survivorbot.js floats a swimmer's feet
  function slip(b, c, sx, sz) {
    if (c.board != null) dropBoard(c);
    if (!b._coastOwn) return;
    const h = hipH(b); _v.set(0, h, 0).applyQuaternion(b.group.quaternion);
    const flat = Math.hypot(_v.x, _v.z), x = b.pos.x + _v.x + (sx || 0), z = b.pos.z + _v.z + (sz || 0);
    if (flat < 0.12 && b.pos.y - ground(b.pos.x, b.pos.z) < 0.15) { letGo(b); return; }
    own(b, 0.7); c.act = "slip"; c.at = 0; c.hx = x; c.hz = z;
  }
  BD.slip = slip;
  function dropBoard(c) {
    const B = boards[c.board];
    if (B) { B.held = null; B.sand = false; B.vy = 0; }
    c.board = null;
  }
  BD.own = own; BD.place = place; BD.letGo = letGo; BD.pose = pose; BD.POSE = POSE; BD.arms = arms;

  // the town beach, either side of the pier. The coves round the back of the
  // island have no tower and no flag, and hear nothing of either
  function inTown(p) { return Math.abs(wrap(angOf(p) - BD.bearing)) < 0.95; }
  BD.inTown = inTown;
  const FAR_OUT = { surf: 1, lap: 1, snorkel: 1, float: 1 };
  // what a slot asks of the day: nobody far out under a yellow, nobody at all under a red
  function allowed(j, s) {
    if (j === "guard" || j === "flag" || !inTown(s)) return true;
    if (BD.closed || BD.flag === "red" || BD.flag === "purple") return false;
    return BD.flag === "green" || !FAR_OUT[j];
  }

  // ============================================================
  //  WHO THEY ARE
  // ============================================================
  function rec(b) {
    if (b._coast) return b._coast;
    const r = +b.reactivity || 0.5;
    const pe = (b._brain && b._brain.personality) || {};
    return (b._coast = {
      st: "calm", t: 0, job: null, slot: null, stam: 1, note: 0, react: 0.35 + r * 0.95,
      nerve: pe.courage != null ? pe.courage : 0.25 + r * 0.6, loyal: pe.loyalty != null ? pe.loyalty : 0.35 + ((r * 5.3) % 1) * 0.5,
      loud: ((r * 7.7) % 1), kx: 0, kz: 0, kt: -99, own1: false, heard: 0, fends: 0, bleed: 0, scar: false,
    });
  }
  const JOB_ORDER = ["guard", "flag", "ball", "wade", "sun", "surf", "lap", "float", "snorkel", "jog"];
  const WET = { wade: 1, lap: 1, float: 1, surf: 1, snorkel: 1 };
  function takeSlot(b, c) {
    const S = BD.slots;
    for (const j of JOB_ORDER) {
      if (c.scar && WET[j]) continue;                        // saw it happen: not going back in today
      if ((j === "guard" || j === "flag") !== !!b._guard) continue;
      for (let i = 0; i < S.length; i++) {
        const s = S[i];
        if (s.job !== j || (s.who && !s.who.dead && s.who._coast && s.who._coast.slot === s) || !allowed(j, s)) continue;
        if (BD.t > 1 && Math.hypot(s.x - b.pos.x, s.z - b.pos.z) > 90 && j !== "guard" && j !== "flag") continue;   // not round the island for a towel
        if (s.towel != null && towels[s.towel].roll > 0) { towels[s.towel].roll = 0; BD.stillDirty = true; }
        s.who = b; c.slot = s; c.job = j; c.jt = 0; c.phase = 0;
        return s;
      }
    }
    c.slot = null; c.job = "stroll";
    return null;
  }
  function mateOf(c) {
    const s = c.slot && c.slot.mate >= 0 ? BD.slots[c.slot.mate] : null, m = s && s.who;
    return m && !m.dead && m._coast && m._coast.slot === s ? m : null;
  }

  // ============================================================
  //  WHAT THE SHARK LOOKS LIKE FROM HERE
  // ============================================================
  const SH = BD.shark = { a: null, x: 0, y: 0, z: 0, len: 3, back: 9, fin: false, shape: false, air: false, v: 0, vx: 0, vz: 0 };
  function readShark(dt) {
    const a = CBZ.sharkSim && CBZ.sharkSim.shark;
    if (!a || a.dead || !a.pos) { SH.a = null; SH.fin = SH.shape = SH.air = false; return; }
    const ud = a.group && a.group.userData, mb = ud && ud.marineBody;
    SH.len = ((mb && mb.len) || 4.5) * ((a.group && a.group.scale && a.group.scale.x) || 1);
    if (SH.a === a && dt > 0) { const k = Math.min(1, 6 * dt); SH.vx += ((a.pos.x - SH.x) / dt - SH.vx) * k; SH.vz += ((a.pos.z - SH.z) / dt - SH.vz) * k; }
    SH.a = a; SH.x = a.pos.x; SH.y = a.pos.y; SH.z = a.pos.z;
    SH.v = Math.hypot(SH.vx, SH.vz);
    SH.back = seaY(SH.x, SH.z) - (SH.y + SH.len * 0.085);     // water over its back
    SH.fin = SH.back < SH.len * 0.085;                       // the dorsal stands out of it
    SH.shape = SH.back < 2.4;                                // or a dark shape under it
    SH.air = SH.back < -SH.len * 0.12;
  }
  /* 0 nothing, 1 something dark in the water, 2 that is a fin. A swimmer's eye
     is a hand above the sea and sees less than one on the sand; a face in the
     water with a mask on sees the animal at any depth, and only that far. */
  function sees(b, c, x) {
    if (!SH.a || c.lying) return 0;
    const dx = SH.x - b.pos.x, dz = SH.z - b.pos.z, d = Math.hypot(dx, dz);
    const wet = b.swim || c.board != null || c.job === "float" && b._coastOwn;
    let R = 0;
    if (SH.air) R = 170;
    else if (c.job === "snorkel" && b.swim) R = 15;
    else if (SH.fin) R = wet ? 15 + SH.len * 3 : 24 + SH.len * 5;
    else if (SH.shape) R = wet ? 3 + SH.len * 0.6 : 8 + SH.len * 1.6;
    if (x) R = Math.max(R, x);
    if (d > R) return 0;
    const yaw = b._coastOwn ? c.yaw : b.group.rotation.y;
    const cos = d > 0.1 ? (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d : 1;
    if (d > 2.5 && cos < (c.st !== "calm" || BD.flag !== "green" ? -0.35 : wet ? 0.4 : 0.12)) return 0;
    return SH.fin || SH.air || c.job === "snorkel" ? 2 : 1;
  }
  function know(c, x, z, first, at) {
    if (at != null && at <= c.kt) return;
    c.kx = x; c.kz = z; c.kt = at == null ? BD.t : at; if (first) c.own1 = true;
  }

  // ---- a voice on a beach carries; the shout says where to look -----------
  let callN = 0;
  function call(b, r, lx, lz, kind) {
    // (news is as old as whoever is shouting it: said again it is not made fresh)
    const c = b._coast, at = kind === "shout" && c && !b._guard ? c.kt : BD.t;
    BD.calls.push({ n: ++callN, t: BD.t, at: at, x: b.pos.x, z: b.pos.z, r: r, lx: lx, lz: lz, kind: kind, by: b });
    if (BD.calls.length > 12) BD.calls.shift();
    BD.stats[kind] = (BD.stats[kind] || 0) + 1;
    if (kind === "whistle") whistle(b.pos.x, b.pos.z); else shout(b, kind);
  }
  BD.call = call;
  BD.voice = out;
  function out(x, z, vol) {
    const ac = CBZ.getAudioCtx && CBZ.getAudioCtx(), bus = CBZ.audioSfxBus && CBZ.audioSfxBus(x, z);
    if (!ac || !bus || ac.state !== "running") return null;
    const p = CBZ.player && CBZ.player.pos, d = p ? Math.hypot(p.x - x, p.z - z) : 30;
    const n = ac.createGain();
    // heard from under water it is a dull thing
    const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = SH.a && SH.back > 1 ? 900 : 9000;
    n.gain.value = vol * clamp(1.15 - d / 150, 0.05, 1); n.connect(f); f.connect(bus);
    return { ac: ac, n: n };
  }
  function whistle(x, z) {
    const o = out(x, z, 0.16); if (!o) return;
    let t = o.ac.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {                            // three long blasts: out of the water
      const L = i === 2 ? 0.85 : 0.5;
      for (const f of [2870, 3190]) {
        const s = o.ac.createOscillator(), e = o.ac.createGain(), m = o.ac.createOscillator(), mg = o.ac.createGain();
        s.type = "triangle"; s.frequency.setValueAtTime(f * 0.93, t); s.frequency.linearRampToValueAtTime(f, t + 0.05);
        m.frequency.value = 43; mg.gain.value = 0.35; m.connect(mg); mg.connect(e.gain);     // the pea
        e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.6, t + 0.03); e.gain.setValueAtTime(0.6, t + L - 0.08); e.gain.linearRampToValueAtTime(0.0001, t + L);
        s.connect(e); e.connect(o.n); s.start(t); m.start(t); s.stop(t + L + 0.02); m.stop(t + L + 0.02);
      }
      t += L + 0.16;
    }
  }
  function shout(b, kind) {
    const o = out(b.pos.x, b.pos.z, kind === "scream" ? 0.3 : 0.2); if (!o) return;
    const fem = b._spec && b._spec.build === "f", t = o.ac.currentTime + 0.01, scream = kind === "scream", base = (fem ? 430 : 250) * (0.9 + (b.reactivity || 0.5) * 0.25) * (scream ? 1.7 : 1);
    const L = scream ? 1.1 : 0.42, reps = scream ? 1 : 2;
    for (let i = 0; i < reps; i++) {
      const s = o.ac.createOscillator(), e = o.ac.createGain(), f1 = o.ac.createBiquadFilter(), f2 = o.ac.createBiquadFilter(), t0 = t + i * (L + 0.12);
      s.type = "sawtooth";
      s.frequency.setValueAtTime(base * 0.86, t0); s.frequency.linearRampToValueAtTime(base * 1.18, t0 + L * 0.3); s.frequency.linearRampToValueAtTime(base * 0.8, t0 + L);
      f1.type = "bandpass"; f1.frequency.value = scream ? 1250 : 820; f1.Q.value = 2.2; f2.type = "peaking"; f2.frequency.value = 2600; f2.gain.value = 9; f2.Q.value = 1.5;
      e.gain.setValueAtTime(0.0001, t0); e.gain.linearRampToValueAtTime(1, t0 + 0.05); e.gain.setValueAtTime(0.9, t0 + L * 0.6); e.gain.linearRampToValueAtTime(0.0001, t0 + L);
      s.connect(f1); f1.connect(f2); f2.connect(e); e.connect(o.n); s.start(t0); s.stop(t0 + L + 0.02);
    }
  }

  // ============================================================
  //  THINKING. survivorbot.js calls this first, on its own stagger.
  // ============================================================
  function go(b, x, z, how, urg) {
    b.target.set(x, 0, z); b.state = how; b.urg = urg || 0; b.pause = 0;
    if (how === "panic") { b.panicT = 0.7; b.foe = SH.a || b.foe; } else if (b.panicT > 0) { b.panicT = 0; b.foe = null; }
  }
  function stay(b, lx, lz) {
    b.target.set(b.pos.x, 0, b.pos.z); b.urg = 0; b.pause = 0;
    if (b.panicT > 0) { b.panicT = 0; b.foe = null; }
    if (lx != null) { b.state = "look"; b._lookX = lx; b._lookZ = lz; b._coastFace = true; } else b.state = "move";
  }
  function setSt(c, st) { if (c.st !== st) { c.st = st; c.t = 0; BD.stats[st] = (BD.stats[st] || 0) + 1; } }

  function startle(b, c, first, x, z, at) {
    know(c, x, z, first, at);
    if (c.st !== "calm" || b._guard && !b.swim) return;        // on duty: he looks, and does his job
    setSt(c, "startle");
    c.wait = c.react * (first ? 1 : 0.7) * (b.swim ? 1 : 0.8);
    if (c.lying || (CBZ.moves && CBZ.moves.posture && CBZ.moves.posture(b) !== "stand" && c.job === "sun")) { riseFrom(b, c); }
  }
  function decide(b, c) {
    const o = off(b.pos), wet = b.wet || b.swim || c.board != null || b._coastOwn && WET[c.job];
    const d = Math.hypot(c.kx - b.pos.x, c.kz - b.pos.z);
    // the loud ones shout before they move, and point at it
    if (c.own1 && c.loud > 0.42 && !c.called) { c.called = true; c.point = 1.6; call(b, 30, c.kx, c.kz, "shout"); }
    if (wet) {
      if (b._coastOwn && c.board == null) slip(b, c);
      if (c.board != null && c.slot && c.slot.job === "surf") { setSt(c, "flee"); return; }       // he has a board: he paddles
      const P = CBZ.sharkSeaScene && CBZ.sharkSeaScene.pontoon;
      if (o > 9 && P && nearPontoon(b.pos, 15)) { setSt(c, "climb"); return; }
      // too far to outswim it and it is right there: do not splash, turn with it
      if (o > 20 && d < 15 && c.nerve > 0.42 && c.own1) { setSt(c, "still"); return; }
      setSt(c, "flee");
    } else if (c.nerve > 0.4 || c.loyal > 0.6 || c.job === "ball") setSt(c, "warn");
    else setSt(c, "watch");
  }

  BD.think = function (b) {
    if (!A) return false;
    const c = rec(b);
    if (b.dead) return false;
    const dt = clamp(BD.t - (c.lt == null ? BD.t : c.lt), 0, 0.3); c.lt = BD.t;
    c.t += dt;
    // off a boat that is still there: she is coming back for him, and he for her
    const home = b._lostOf;
    if (home) {
      if (b.armed) { b.armed = false; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(b); }
      if (home.dead || home._capsized || home._lost.indexOf(b) < 0) { b._lostOf = null; c.wave = 0; know(c, b.pos.x, b.pos.z, false); setSt(c, off(b.pos) < 90 ? "flee" : "still"); }
      else if (Math.hypot(home.pos.x - b.pos.x, home.pos.z - b.pos.z) > 42 && !(SH.a && sees(b, c))) {
        // she has run off without him: no sense chasing her. He treads water,
        // keeps her in sight, and waves in spells until she turns round
        stay(b, home.pos.x, home.pos.z); c.wave = (BD.t * 0.17 + c.react) % 1 < 0.6 ? 1 : 0; return true;
      }
      else { c.wave = 0; go(b, home.pos.x, home.pos.z, SH.a && sees(b, c) ? "panic" : "move", 1); return true; }
    }
    // heard anything?
    for (let i = 0; i < BD.calls.length; i++) {
      const k = BD.calls[i];
      if (k.n <= c.heard) continue;
      c.heard = k.n;
      if (k.by === b || BD.t - k.t > 2.5) continue;
      const dd = Math.hypot(k.x - b.pos.x, k.z - b.pos.z);
      if (dd > k.r) continue;
      if (k.kind === "whistle") { c.out = BD.t; if (c.st === "calm" && (b.wet || b.swim || c.board != null || c.act === "float")) startle(b, c, false, k.lx, k.lz); }
      else if (BD.t - k.at > 14) continue;                     // old news
      else if (c.st === "calm") startle(b, c, false, k.lx, k.lz, k.at);
      else if (k.kind !== "help") know(c, k.lx, k.lz, false, k.at);
    }
    const v = c.job === "guard" ? 0 : sees(b, c);
    if (v) {
      c.note = Math.min(1.2, c.note + dt * (v === 2 ? 2.6 : 1.1) * (c.st === "calm" ? 1 : 3));
      if (c.note > 0.5) {
        BD.sighted(b, SH.x, SH.z);
        if (c.st === "calm") startle(b, c, true, SH.x, SH.z); else know(c, SH.x, SH.z, true);
      }
    } else c.note = Math.max(0, c.note - dt * 0.6);
    if (CBZ.survNearestThreat && c.st === "calm" && b.wet) {   // some other animal, close enough to feel
      const o = CBZ.survNearestThreat(b.pos.x, b.pos.z);
      if (o && o !== SH.a && Math.hypot(o.pos.x - b.pos.x, o.pos.z - b.pos.z) < 10) startle(b, c, true, o.pos.x, o.pos.z);
    }
    const wet = b.swim;
    c.stam = clamp(c.stam + (c.st === "flee" && wet ? -dt / 24 : dt / 30), 0, 1);
    b._swimK = c.st === "hurt" ? 0.34 : c.st === "flee" ? 0.5 + 0.5 * Math.min(1, c.stam * 2.2) : c.job === "snorkel" ? 0.5 : c.job === "lap" ? 1.05 : 1;
    if (b._coastOwn) return true;                              // the frame tick has him
    const f = THINK[c.st];
    return f ? f(b, c, dt) : false;
  };

  function shorePoint(b, d) {
    const a = angOf(b.pos), r = wl(a) + d;
    _w.set(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r);
    // the thing is between him and the sand: round it, not through it
    if (BD.t - 3 < b._coast.kt) {
      const c = b._coast, sx = _w.x - b.pos.x, sz = _w.z - b.pos.z, L = Math.hypot(sx, sz) || 1;
      const kx = c.kx - b.pos.x, kz = c.kz - b.pos.z, al = (kx * sx + kz * sz) / L, ac = (kx * sz - kz * sx) / L;
      if (al > 0 && al < 16 && Math.abs(ac) < 8 && L > 6) { const s = ac > 0 ? -1 : 1; _w.x += (sz / L) * s * 13; _w.z += (-sx / L) * s * 13; }
    }
    return _w;
  }
  // somebody still in there to shout at
  function swimmersNear(b) {
    const L = CBZ.bots;
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o !== b && !o.dead && !o._aboard && o.wet && o._coast && off(o.pos) > 2.5 && Math.hypot(o.pos.x - b.pos.x, o.pos.z - b.pos.z) < 45) return true; }
    return false;
  }
  const THINK = {
    calm: function (b, c, dt) {
      // somebody only strolling looks for a place now and again
      if (!c.slot && (c.job !== "stroll" || (c.jt = (c.jt || 0) - dt) < 0)) { takeSlot(b, c); if (!c.slot) c.jt = 9 + rnd() * 14; }
      if (BD.closed && !b._guard && inTown(b.pos)) { setSt(c, "leave"); return true; }
      const f = JOBS[c.job];
      return f ? f(b, c, dt) : false;
    },
    // the first half second of it: he stops, and looks
    startle: function (b, c) {
      if (b._coastOwn) return true;
      stay(b, c.kx, c.kz);
      if (c.t > c.wait) decide(b, c);
      return true;
    },
    flee: function (b, c, dt) {
      const o = off(b.pos), m = mateOf(c);
      // somebody he came with is hurt, or spent, behind him
      if (m && !c.asked && (m._coast.st === "hurt" || m._coast.st === "spent") && Math.hypot(m.pos.x - b.pos.x, m.pos.z - b.pos.z) < 26) {
        c.asked = true;
        if (c.loyal * 0.6 + c.nerve * 0.5 - SH.len * 0.012 > 0.5 && c.stam > 0.3 && !BD.rescueOf(m)) { BD.startRescue(b, m, "swim"); return true; }
        BD.stats.abandon = (BD.stats.abandon || 0) + 1;
      }
      if (b.swim && c.stam < 0.1 && o > 14) { setSt(c, "spent"); call(b, 60, b.pos.x, b.pos.z, "help"); return true; }
      if (o < -4.5) { setSt(c, "watch"); c.wind = 3.2 * (1.1 - c.stam); return true; }
      const w = shorePoint(b, -7);
      go(b, w.x, w.z, "panic", b.wet ? 1 : 0.7);
      return true;
    },
    // out of strength: upright, head back, calling
    spent: function (b, c) {
      if (BD.rescueOf(b)) { stay(b, c.kx, c.kz); return true; }
      stay(b, c.kx, c.kz);
      c.wave = 1;
      if (c.t > 7) { c.stam = 0.45; c.wave = 0; setSt(c, "flee"); }
      return true;
    },
    // upright, quiet, always facing it: he backs away a stroke at a time
    still: function (b, c) {
      const d = Math.hypot(c.kx - b.pos.x, c.kz - b.pos.z);
      stay(b, c.kx, c.kz);
      if (off(b.pos) < 90 && (BD.t - c.kt > 5 || d > 24)) setSt(c, "flee");
      return true;
    },
    climb: function (b, c) {
      const p = nearPontoon(b.pos, 40);
      if (!p) { setSt(c, "flee"); return true; }
      if (Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < 1.25) { BD.climbOut(b, c, p); return true; }
      go(b, p.x, p.z, "panic", 1);
      return true;
    },
    // down to the water's edge, arms up, shouting them in
    warn: function (b, c) {
      const a = Math.atan2(c.kz - cz, c.kx - cx), own = angOf(b.pos), aa = own + clamp(wrap(a - own), -0.07, 0.07), r = wl(aa) - 1.6;
      const tx = cx + Math.cos(aa) * r, tz = cz + Math.sin(aa) * r;
      if (Math.hypot(tx - b.pos.x, tz - b.pos.z) > 1.4) go(b, tx, tz, "flee", 0.6);
      else { stay(b, c.kx, c.kz); c.wave = 1; if (c.loud > 0.3 && BD.t - (c.lastCall || -9) > 3.5 + c.t * 0.25 && BD.t - c.kt < 12 && swimmersNear(b)) { c.lastCall = BD.t + rnd(); call(b, 34, c.kx, c.kz, "shout"); } }
      if (c.t > 9 + c.loyal * 6 && BD.t - c.kt > 3) { c.wave = 0; setSt(c, "watch"); }
      return true;
    },
    watch: function (b, c) {
      if (off(b.pos) > -2.5) { const w = shorePoint(b, -5); go(b, w.x, w.z, "flee", 0.5); return true; }
      stay(b, c.kx, c.kz);
      const town = inTown(b.pos);
      if (BD.closed && town && c.t > 6 + c.nerve * 10) { setSt(c, "leave"); return true; }
      if (!(BD.closed && town) && BD.t - c.kt > (town ? 10 + (1 - c.nerve) * 16 : 6 + (1 - c.nerve) * 12) && (!town || BD.flag !== "red" && BD.flag !== "purple")) {
        c.called = c.asked = false; c.own1 = false; c.note = 0;
        if (c.scar || c.slot && !allowed(c.job, c.slot)) { if (c.slot && c.slot.who === b) c.slot.who = null; c.job = null; c.slot = null; }
        setSt(c, "calm");
      }
      return true;
    },
    // pack up and go home: back to the towel, roll it, up the sand
    leave: function (b, c) {
      const s = c.slot;
      if (s && s.towel != null && towels[s.towel].roll < 1) {
        const w = towels[s.towel];
        if (Math.hypot(w.x - b.pos.x, w.z - b.pos.z) > 1.3) { go(b, w.x, w.z, "move"); return true; }
        own(b, 0.3); c.act = "pack"; c.at = 0; return true;
      }
      const a = angOf(b.pos), r = A.radius * 0.9;
      go(b, cx + Math.cos(a) * r, cz + Math.sin(a) * r, "move");
      if (off(b.pos) < -14) BD.gone(b);
      return true;
    },
    // bitten and still alive. He makes for the sand as long as he can.
    hurt: function (b, c) {
      const o = off(b.pos);
      if (BD.rescueOf(b)) { stay(b); return true; }
      c.wave = b.swim && c.t % 5 < 2.4 ? 1 : 0;
      if (c.t - (c.lastCall || 0) > 6) { c.lastCall = c.t; call(b, 70, b.pos.x, b.pos.z, "help"); }
      if (!b.swim && o < 3.5) { own(b, 0.9); c.act = "down"; c.at = 0; return true; }
      if (b.swim && c.t > 15) { own(b, 1.4); c.act = "driftHurt"; c.at = 0; return true; }
      const w = shorePoint(b, -3); go(b, w.x, w.z, "panic", 0.4);
      return true;
    },
    limp: function (b, c) {                                    // patched up: up the beach, slowly
      const a = angOf(b.pos), r = A.radius * 0.9;
      go(b, cx + Math.cos(a) * r, cz + Math.sin(a) * r, "wander"); b.pause = 0;
      if (off(b.pos) < -14) BD.gone(b);
      return true;
    },
    help: function () { return true; },                       // the rescue drives him
  };
  const leavers = [];                                        // out of the crowd at the end of the frame, never while it is being walked
  BD.gone = function (b, now) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!now && cam && Math.hypot(cam.x - b.pos.x, cam.z - b.pos.z) < 26) return;
    if (b._coast.slot && b._coast.slot.who === b) b._coast.slot.who = null;
    if (leavers.indexOf(b) < 0) leavers.push(b);
  };
  function nearPontoon(p, R) {
    const P = CBZ.sharkSeaScene && CBZ.sharkSeaScene.pontoon; if (!P) return null;
    const dx = P.x1 - P.x0, dz = P.z1 - P.z0, L2 = dx * dx + dz * dz;
    const k = clamp(((p.x - P.x0) * dx + (p.z - P.z0) * dz) / L2, 0.06, 0.94), x = P.x0 + dx * k, z = P.z0 + dz * k;
    return Math.hypot(x - p.x, z - p.z) < R ? { x: x, z: z, y: P.y, inx: P.inx, inz: P.inz } : null;
  }

  // ---- the ordinary day ----------------------------------------------------
  const JOBS = {
    guard: function (b, c) {
      const L = towerPath(); if (!L) return true;
      const top = L[L.length - 1];
      if (Math.hypot(top.x - b.pos.x, top.z - b.pos.z) < 0.8 && Math.abs(top.y - b.pos.y) < 0.6) { own(b, 0.2); c.act = "tower"; c.at = 0; return true; }
      if (Math.hypot(L[0].x - b.pos.x, L[0].z - b.pos.z) > 1.1) { go(b, L[0].x, L[0].z, "flee", 0.1); return true; }
      own(b, 0.3); c.act = "mount"; c.at = 0; c.leg = 0;
      return true;
    },
    /* Nobody's towel, nobody's ball: up and down the sand, a stop to look at
       the water, in to the knees, now and then a swim. Where a flag says not
       to, they stay dry. */
    stroll: function (b, c, dt) {
      c.sw = (c.sw || 0) - dt;
      const there = c.gx == null || Math.hypot(c.gx - b.pos.x, c.gz - b.pos.z) < 1.2, dry = c.scar || inTown(b.pos) && (BD.closed || BD.flag === "red" || BD.flag === "purple");
      if (dry && c.gd > -1) c.sw = 0;
      if (there && !c.held) { c.held = true; c.sw = Math.min(c.sw, c.gd > 9 ? 1.5 + rnd() * 3 : c.gd > 0 ? 8 + rnd() * 14 : 3 + rnd() * 7); }
      if (c.sw <= 0) {
        const o = angOf(b.pos), u = inTown(b.pos) ? rnd() : 0.16 + rnd() * 0.84;      // the coves are for swimming, there is nothing else there
        c.gd = dry || u < 0.42 ? -1.6 - rnd() * 9 : u < 0.76 ? 1 + rnd() * 6 : (inTown(b.pos) && BD.flag !== "green" ? 4 : 9) + rnd() * 7;
        const p = BD.point(o + (rnd() - 0.5) * 0.3, c.gd); c.gx = p.x; c.gz = p.z; c.held = false; c.sw = 26;
      }
      if (c.held) { const a = angOf(b.pos), m = Math.sin(BD.t * 0.21 + c.react * 9) * 0.7; stay(b, b.pos.x + Math.cos(a + m) * 30, b.pos.z + Math.sin(a + m) * 30); }
      else go(b, c.gx, c.gz, c.gd > 6 ? "move" : "wander");
      return true;
    },
    flag: function (b, c) {
      const s = c.slot, F0 = BD.flagJob;
      if (F0) { if (Math.hypot(F0.x - b.pos.x, F0.z - b.pos.z) > 0.55) go(b, F0.x, F0.z, F0.run ? "flee" : "move", 0.3); else { stay(b, F0.lx, F0.lz); F0.at = b; } return true; }
      if (Math.hypot(s.x - b.pos.x, s.z - b.pos.z) > 1.2) { go(b, s.x, s.z, "move"); return true; }
      const a = angOf(b.pos); stay(b, cx + Math.cos(a + Math.sin(BD.t * 0.13) * 0.25) * 200, cz + Math.sin(a + Math.sin(BD.t * 0.13) * 0.25) * 200);
      return true;
    },
    sun: function (b, c) {
      const s = c.slot;
      if (c.dip > 0) { c.dip -= 0.1; const p = BD.point(s.a, 4 + (s.k % 4)); go(b, p.x, p.z, "move"); if (Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < 1) stay(b, b.pos.x + Math.cos(s.a) * 9, b.pos.z + Math.sin(s.a) * 9); return true; }
      if (Math.hypot(s.x - b.pos.x, s.z - b.pos.z) > 1.7) { go(b, s.x, s.z, "move"); return true; }
      layDown(b, c, false);
      return true;
    },
    ball: function (b, c) {
      const s = c.slot, L = BALL;
      let tx = s.x, tz = s.z;
      if (L.to === b && L.mode === "fly") { tx = L.lx; tz = L.lz; }
      else if (L.mode === "loose" && L.fetch === b) { tx = L.p.x; tz = L.p.z; }
      if (Math.hypot(tx - b.pos.x, tz - b.pos.z) > (L.to === b || L.fetch === b ? 0.3 : 1)) go(b, tx, tz, "flee", L.to === b ? 0.35 : 0);
      else stay(b, L.p.x, L.p.z);
      return true;
    },
    wade: function (b, c, dt) {
      const s = c.slot, m = mateOf(c);
      c.jt -= dt;
      if (c.jt <= 0 || c.wx == null) { c.jt = 6 + rnd() * 9; const a = rnd() * 6.28; c.wx = s.x + Math.cos(a) * 1.1; c.wz = s.z + Math.sin(a) * 1.1; }
      if (Math.hypot(c.wx - b.pos.x, c.wz - b.pos.z) > 0.6 && Math.hypot(s.x - b.pos.x, s.z - b.pos.z) > 0.8 + c.nerve) go(b, c.wx, c.wz, "wander");
      else if (m) { stay(b, m.pos.x, m.pos.z); if (rnd() < 0.006 && Math.hypot(m.pos.x - b.pos.x, m.pos.z - b.pos.z) < 3.2) c.flick = 0.7; }
      else stay(b, b.pos.x + Math.cos(s.a) * 9, b.pos.z + Math.sin(s.a) * 9);
      return true;
    },
    lap: function (b, c) {
      const s = c.slot, a = c.phase & 1 ? A0 + 0.03 : A1 - 0.035, p = BD.point(a, s.d);
      if (Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < 2) c.phase++;
      go(b, p.x, p.z, "wander");
      return true;
    },
    float: function (b, c, dt) {
      const s = c.slot;
      if (Math.hypot(s.x - b.pos.x, s.z - b.pos.z) > 3) { go(b, s.x, s.z, "wander"); return true; }
      if (!b.swim && depthAt(b.pos.x, b.pos.z) < 0.7) { const a = angOf(b.pos); go(b, b.pos.x + Math.cos(a) * 3, b.pos.z + Math.sin(a) * 3, "wander"); return true; }
      own(b, 1.5); c.act = "float"; c.at = 0; c.fl = 18 + rnd() * 26;
      return true;
    },
    snorkel: function (b, c) {
      const s = c.slot;
      if (c.sx == null || Math.hypot(c.sx - b.pos.x, c.sz - b.pos.z) < 1.5) { const p = BD.point(s.a + (rnd() - 0.5) * 0.09, s.d - 5 + rnd() * 11); c.sx = p.x; c.sz = p.z; }
      go(b, c.sx, c.sz, "wander");
      return true;
    },
    jog: function (b, c) {
      const s = c.slot; if (c.ja == null) { c.ja = angOf(b.pos); c.jd = s.n ? -1 : 1; }
      const own = angOf(b.pos); c.ja = own + c.jd * 0.07;
      if (Math.abs(wrap(c.ja - PIER)) > 1.15 && Math.sign(wrap(c.ja - PIER)) === c.jd) c.jd = -c.jd;
      const p = BD.point(c.ja, s.d - (Math.abs(wrap(c.ja - PIER)) < 0.06 ? 0.3 : 0));
      go(b, p.x, p.z, "flee", 0);
      return true;
    },
    surf: function (b, c) {
      const s = c.slot, B = boards[s.board];
      if (!B || !B.on || (B.held && B.held !== b)) { c.slot.who = null; c.slot = null; c.job = null; return true; }
      if (Math.hypot(B.x - b.pos.x, B.z - b.pos.z) > 1.4) { go(b, B.x, B.z, "move"); return true; }
      own(b, 0.5); c.board = s.board; B.held = b; c.act = B.sand ? "lift" : "paddle"; c.at = 0; c.v = 0;
      return true;
    },
  };
  function layDown(b, c, now) {
    const s = c.slot, w = towels[s.towel], M = CBZ.moves;
    if (!M || !b.char && !(CBZ.ensureSurvivorBotRig && CBZ.ensureSurvivorBotRig(b))) return;
    if (M.busy(b)) return;
    const y = ground(w.x, w.z), hx = -Math.sin(w.yaw), hz = -Math.cos(w.yaw);      // the head end, up the beach
    b.pos.y = y;
    let ok;
    if (s.sit) ok = M.sit(b, { x: w.x + hx * 0.35, y: y, z: w.z + hz * 0.35, face: w.yaw, cushion: 0.17, floorBelow: 0, kind: "towel", entry: { x: w.x - hx * 0.5, z: w.z - hz * 0.5 } }, { instant: !!now });
    else ok = M.lie(b, { x: w.x, y: y, z: w.z, hx: hx, hz: hz, len: 1.9, top: y + 0.04, kind: "towel" }, { instant: !!now });
    if (!ok) { stay(b); return; }
    b._coastOwn = true; c.act = "towel"; c.at = 0; c.dipIn = 30 + rnd() * 70; c.lying = false; c.yaw = w.yaw; c.p = null;
    b.speed = 0;
  }
  function riseFrom(b, c) {
    c.lying = false;
    if (CBZ.moves && CBZ.moves.stand) CBZ.moves.stand(b, {});
    if (b._coastOwn && c.act === "towel") c.act = "rise";
  }

  // ============================================================
  //  THE BALL. It is in the air because somebody hit it.
  // ============================================================
  const BALL = BD.ball = { p: new THREE.Vector3(), v: new THREE.Vector3(), mode: "off", to: null, by: null, lx: 0, lz: 0, t: 0, fetch: null, rally: 0, best: 0, roll: 0 };
  const GRAV = 7.2;                                          // a light beach ball: drag eats some of the fall
  function players() { const o = []; for (const s of BD.slots) if (s.job === "ball" && s.who && !s.who.dead && s.who._coast.slot === s && s.who._coast.st === "calm" && Math.hypot(s.who.pos.x - BD.ballC.x, s.who.pos.z - BD.ballC.z) < 9) o.push(s.who); return o; }
  function sendTo(from, list) {
    let o = null, n = 0;
    for (const p of list) if (p !== from && rnd() * ++n < 1) o = p;
    if (!o) { BALL.mode = "held"; BALL.by = from; BALL.t = 0; return; }
    const miss = 0.5 + (1 - (from.reactivity || 0.5)) * 1.5, T0 = 1.05 + rnd() * 0.35;
    BALL.lx = o.pos.x + (rnd() - 0.5) * miss * 2; BALL.lz = o.pos.z + (rnd() - 0.5) * miss * 2;
    const y1 = o.pos.y + 1.45;
    BALL.v.set((BALL.lx - BALL.p.x) / T0, (y1 - BALL.p.y) / T0 + 0.5 * GRAV * T0, (BALL.lz - BALL.p.z) / T0);
    BALL.to = o; BALL.by = from; BALL.mode = "fly"; BALL.t = T0; BALL.rally++; BALL.best = Math.max(BALL.best, BALL.rally);
    if (CBZ.sfxAt) CBZ.sfxAt("step", BALL.p.x, BALL.p.z, { volume: 0.35 });
  }
  function ballTick(dt) {
    const L = BALL; if (!ballM) return;
    const list = players();
    if (L.mode === "off") { if (list.length >= 2) { const s = list[0]; L.mode = "held"; L.by = s; L.t = 1.2; } else { ballM.visible = L.p.y !== 0; } }
    if (L.mode === "held") {
      const b = L.by;
      if (!b || b.dead || list.indexOf(b) < 0) { L.mode = "loose"; L.v.set(0, 0, 0); L.fetch = null; }
      else {
        const y = b.group.rotation.y; L.p.set(b.pos.x + Math.sin(y) * 0.36, b.pos.y + 0.98, b.pos.z + Math.cos(y) * 0.36);
        L.t -= dt; if (L.t <= 0) { L.rally = 0; sendTo(b, list); }
      }
    } else if (L.mode === "fly") {
      L.t -= dt; L.v.y -= GRAV * dt; L.p.addScaledVector(L.v, dt); L.roll += dt * 5;
      const b = L.to;
      if (L.t <= 0 && b && !b.dead && b._coast.st === "calm" && Math.hypot(b.pos.x - L.p.x, b.pos.z - L.p.z) < 0.62) { L.p.y = b.pos.y + 1.48; sendTo(b, list); }
      else if (L.p.y < ground(L.p.x, L.p.z) + 0.13) { L.mode = "loose"; L.fetch = null; L.rally = 0; L.v.y = Math.abs(L.v.y) * 0.45; }
    } else if (L.mode === "loose") {
      const wet = depthAt(L.p.x, L.p.z) > 0.08, gy = wet ? seaY(L.p.x, L.p.z) + 0.02 : ground(L.p.x, L.p.z) + 0.13;
      L.v.y -= 9.8 * dt; L.p.addScaledVector(L.v, dt);
      if (L.p.y < gy) { L.p.y = gy; L.v.y = L.v.y < -0.6 ? -L.v.y * 0.4 : 0; const k = Math.exp(-(wet ? 1.2 : 2.4) * dt); L.v.x *= k; L.v.z *= k; }
      L.roll += Math.hypot(L.v.x, L.v.z) * dt * 7;
      if (!L.fetch || L.fetch.dead || L.fetch._coast.st !== "calm") { L.fetch = null; let bd = 14; for (const p of list) { const d = Math.hypot(p.pos.x - L.p.x, p.pos.z - L.p.z); if (d < bd) { bd = d; L.fetch = p; } } }
      const b = L.fetch;
      if (b && Math.hypot(b.pos.x - L.p.x, b.pos.z - L.p.z) < 0.55) { L.mode = "held"; L.by = b; L.t = 1.1; L.fetch = null; b._coast.stoop = 0.55; }
    }
    ballM.position.copy(L.p); ballM.rotation.set(L.roll, L.roll * 0.37, 0);
  }

  // ============================================================
  //  THE FRAME: bodies this file owns, and arms over bodies it does not
  // ============================================================
  function standY(x, z) { return ground(x, z); }
  function rideBoard(b, c, B, dt, turn, v, tune) {
    // a board and the man on it are one thing: yaw, speed, the slope of the sea under it
    c.v += clamp(v - c.v, -3 * dt, 2.2 * dt);
    if (turn != null) B.yaw += clamp(wrap(turn - B.yaw), -1.5 * dt, 1.5 * dt);
    const fx = Math.sin(B.yaw), fz = Math.cos(B.yaw);
    let nx = B.x + fx * c.v * dt, nz = B.z + fz * c.v * dt;
    const sc = CBZ.sharkSeaScene;
    if (sc && sc.blockedAt && sc.blockedAt(nx, nz, 0.5)) { B.yaw += 1.4 * dt; nx = B.x; nz = B.z; }
    B.x = nx; B.z = nz;
    const y = seaY(B.x, B.z), yf = seaY(B.x + fx, B.z + fz), ys = seaY(B.x + fz * 0.5, B.z - fx * 0.5);
    B.y += (y + (tune || 0) - B.y) * Math.min(1, 12 * dt);
    B.pitch += (-(yf - y) - B.pitch) * Math.min(1, 7 * dt); B.roll += ((ys - y) * 0.8 - B.roll) * Math.min(1, 7 * dt);
    B.sand = false;
  }
  function prone(b, B, dt, back) {
    const h = hipH(b), k = h * 0.98 + (back || 0), fx = Math.sin(B.yaw), fz = Math.cos(B.yaw);
    place(b, B.x - fx * k, B.y + 0.16 - Math.sin(-B.pitch) * k, B.z - fz * k, B.yaw, Math.PI / 2 + B.pitch, B.roll, dt);
  }
  function stroke(c, rate, dt, both) {
    c.ph = (c.ph || 0) + rate * dt;
    T.set(POSE.prone);
    for (let i = 0; i < 2; i++) {
      const a = c.ph + (i && !both ? Math.PI : 0), s = Math.sin(a), k = i ? RAX : LAX;
      T[k] = -1.75 + 1.15 * Math.cos(a); T[i ? ER : EL] = -0.18 - 0.75 * Math.max(0, -s); T[i ? RAZ : LAZ] = (i ? -1 : 1) * (0.16 + 0.3 * Math.max(0, -s));
    }
    T[BX] = -0.2 + 0.03 * Math.sin(c.ph * 2); T[LLX] = 0.05 + 0.05 * Math.sin(c.ph); T[RLX] = 0.05 - 0.05 * Math.sin(c.ph);
    return T;
  }
  function splashAt(x, z, m, v) { if (CBZ.waterHit) { try { CBZ.waterHit(x, seaY(x, z), z, { kind: "drop", mass: m, speed: v }); } catch (e) {} } }

  const ACT = {
    slip: function (b, c, dt, near) {
      c.at += dt;
      const y = Math.max(ground(c.hx, c.hz), seaY(c.hx, c.hz) - FLOAT_D);
      place(b, c.hx, y, c.hz, c.yaw, 0, 0, dt);
      if (near) { T.set(POSE.air); const q = Math.sin(c.at * 9) * 0.3; T[LLX] += q; T[RLX] -= q; T[LAZ] += q * 0.5; T[RAZ] += q * 0.5; pose(b, T, 7, dt); }
      if (c.at > 0.75) letGo(b);
    },
    tower: null,                                             // the guard's own (guardTick)
    towel: function (b, c, dt, near) {
      const M = CBZ.moves, busy = M.busy(b);
      if (!busy) c.lying = !c.slot.sit;
      c.dipIn -= dt;
      if (near) { CBZ.animChar(b.char, 0, dt); b._poseHeld = false; }
      if (c.dipIn < 0 && !busy && BD.flag === "green" && c.slot.k % 2 === 0) { c.dipIn = 1e9; c.dip = 28; riseFrom(b, c); }
      if (BD.closed && !busy && c.st === "calm") { riseFrom(b, c); }
    },
    rise: function (b, c, dt, near) {
      if (near) { CBZ.animChar(b.char, 0, dt); b._poseHeld = false; }
      if (!CBZ.moves.busy(b)) { c.yaw = b.group.rotation.y; letGo(b); }
    },
    float: function (b, c, dt, near) {
      const y = seaY(b.pos.x, b.pos.z), h = hipH(b);
      c.at += dt;
      if (c.fx == null) { c.fx = b.pos.x; c.fz = b.pos.z; }
      const yaw = c.yaw + 0.03 * dt; c.fx += Math.sin(BD.t * 0.3 + h * 9) * 0.05 * dt; c.fz += Math.cos(BD.t * 0.23) * 0.05 * dt;
      place(b, c.fx + Math.sin(yaw) * h, y - 0.10 + Math.sin(BD.t * 1.1 + h * 5) * 0.02, c.fz + Math.cos(yaw) * h, yaw, -Math.PI / 2 + 0.1, 0, dt);
      if (near) { T.set(POSE.back); T[LAZ] += Math.sin(BD.t * 0.9) * 0.14; T[RAZ] -= Math.sin(BD.t * 0.9) * 0.14; T[LLX] += Math.sin(BD.t * 1.7) * 0.05; T[RLX] -= Math.sin(BD.t * 1.7) * 0.05; pose(b, T, 4, dt); }
      if (c.at > c.fl || c.st !== "calm") { c.fx = null; c.slot && (c.slot.d = 12 + rnd() * 5, c.slot.a = clamp(c.slot.a + (rnd() - 0.5) * 0.06, A0 + 0.05, A1 - 0.06), Object.assign(c.slot, BD.point(c.slot.a, c.slot.d))); slip(b, c); }
    },
    // the board up off the sand, under the arm, down to the water
    lift: function (b, c, dt, near) {
      const B = boards[c.board]; c.at += dt;
      if (c.job === "surf" && c.st === "flee") { hopOff(b, c); return; }
      const k = smooth(c.at / 0.9), y = standY(b.pos.x, b.pos.z);
      if (near) CBZ.animChar(b.char, 0, dt);
      const yaw = c.yaw, sx = Math.cos(yaw), sz = -Math.sin(yaw);
      const dn = Math.sin(clamp(c.at / 0.9, 0, 1) * Math.PI);
      place(b, b.pos.x, y - dn * 0.24, b.pos.z, yaw, 0, 0, dt); c.bl = 1;
      if (near) { T.set(POSE.stand); for (let i = 0; i < NJ; i++) T[i] += (POSE.crouch[i] - T[i]) * dn * 0.9; pose(b, T, 14, dt); }
      B.x += (b.pos.x + sx * 0.33 - B.x) * k; B.z += (b.pos.z + sz * 0.33 - B.z) * k; B.y = y + 0.07 + k * (hipH(b) * 1.12 - 0.07); B.yaw += wrap(yaw - B.yaw) * k; B.roll = 1.45 * k; B.pitch = 0;
      if (c.at >= 0.9) { c.act = "carry"; c.at = 0; }
    },
    carry: function (b, c, dt, near) {
      const B = boards[c.board], a = angOf(b.pos), d = depthAt(b.pos.x, b.pos.z), want = Math.atan2(Math.cos(a), Math.sin(a));
      c.at += dt;
      if (c.job === "surf" && c.st === "flee") { hopOff(b, c); return; }
      const yaw = c.yaw + clamp(wrap((c.heading != null ? c.heading : want) - c.yaw), -3 * dt, 3 * dt), v = (c.run ? 4.6 : 1.7) * (1 - 0.55 * clamp(d / 0.9, 0, 1));
      const x = b.pos.x + Math.sin(yaw) * v * dt, z = b.pos.z + Math.cos(yaw) * v * dt;
      place(b, x, standY(x, z), z, yaw, 0, 0, dt); c.bl = 1;
      if (near) { CBZ.animChar(b.char, v, dt); const l = b.char.parts.la.rotation, e = kneeOf(b.char, "la"); l.x = -0.1; l.z = 0.42; if (e) e.rotation.x = -0.75; b._poseHeld = false; }
      const lift = clamp((d - 0.35) / 0.3, 0, 1);            // afloat beside him once it is deep enough
      B.x = x + Math.cos(yaw) * 0.33; B.z = z - Math.sin(yaw) * 0.33; B.yaw = yaw; B.roll = 1.45 * (1 - lift);
      B.y = (standY(x, z) + hipH(b) * 1.12) * (1 - lift) + (seaY(x, z) + 0.02) * lift; B.pitch = 0;
      if (d > 0.72) { splashAt(x, z, 30, 2.2); own(b, 0.6); c.act = "paddle"; c.at = 0; c.v = v * 0.7; if (c.job === "surf") c.lap = 0; }
    },
    paddle: function (b, c, dt, near) {
      const B = boards[c.board], s = c.slot;
      c.at += dt;
      let tx = s ? s.x : cx, tz = s ? s.z : cz, v = 1.35, rate = 5.2;
      if (c.st === "flee") { const p = BD.point(angOf(B), -2); tx = p.x; tz = p.z; v = 2.3; rate = 8.5; }
      const dx = tx - B.x, dz = tz - B.z, d = Math.hypot(dx, dz);
      rideBoard(b, c, B, dt, Math.atan2(dx, dz), v);
      prone(b, B, dt);
      if (near) pose(b, stroke(c, rate, dt), 12, dt);
      if (c.st === "flee") { if (depthAt(B.x, B.z) < 0.5) { hopOff(b, c); } }
      else if (d < 2.5) { own(b, 0.8); c.act = "lineup"; c.at = 0; c.wt = 5 + rnd() * 9; }
    },
    // sat up on it, outside, watching the sea for one worth having
    lineup: function (b, c, dt, near) {
      const B = boards[c.board], a = angOf(B), sea = Math.atan2(Math.cos(a), Math.sin(a));
      c.at += dt;
      rideBoard(b, c, B, dt, sea, 0, -0.03);
      const h = hipH(b), fx = Math.sin(B.yaw), fz = Math.cos(B.yaw);
      place(b, B.x - fx * 0.12, B.y + 0.09 - h, B.z - fz * 0.12, B.yaw, B.pitch * 0.4, B.roll * 0.5, dt);
      if (near) { T.set(POSE.straddle); T[NY] = Math.sin(BD.t * 0.5 + h * 20) * 0.5; T[LAX] += Math.sin(BD.t * 1.3) * 0.08; T[KL] += Math.sin(BD.t * 1.1) * 0.12; T[KR] += Math.sin(BD.t * 1.1 + 2) * 0.12; pose(b, T, 6, dt); }
      if (c.st === "flee") { own(b, 0.6); c.act = "paddle"; return; }
      if (c.st !== "calm") return;
      // a swell standing up behind him
      const x1 = B.x + Math.cos(a) * 7, z1 = B.z + Math.sin(a) * 7, rise = seaY(x1, z1) - seaY(B.x, B.z);
      if (c.at > c.wt && (rise > 0.10 || c.at > c.wt + 9)) { own(b, 0.55); c.act = "take"; c.at = 0; }
    },
    take: function (b, c, dt, near) {
      const B = boards[c.board], a = angOf(B), sh = Math.atan2(-Math.cos(a), -Math.sin(a)) + (c.slot && c.slot.i & 1 ? 0.35 : -0.35);
      c.at += dt;
      const turned = Math.abs(wrap(sh - B.yaw)) < 0.5;
      if (!turned) B.yaw += clamp(wrap(sh - B.yaw), -1.7 * dt, 1.7 * dt);
      rideBoard(b, c, B, dt, sh, turned ? 3.4 : 0.5);
      prone(b, B, dt);
      if (near) pose(b, stroke(c, turned ? 10 : 6, dt), 14, dt);
      if (c.st === "flee") { c.act = "paddle"; return; }
      if (turned && c.v > 2.5) { own(b, 0.5); c.act = "ride"; c.at = 0; c.carve = 0; splashAt(B.x, B.z, 12, 2); }
    },
    ride: function (b, c, dt, near) {
      const B = boards[c.board], a = angOf(B), d = depthAt(B.x, B.z), sh = Math.atan2(-Math.cos(a), -Math.sin(a));
      c.at += dt;
      const lean = Math.sin(c.at * 1.35 + (c.slot ? c.slot.i : 0)) * 0.55, cr = 0.8 + 0.2 * Math.sin(c.at * 2.7);
      c.v = Math.max(c.v, 3); rideBoard(b, c, B, dt, sh + lean, 5.4 * clamp(1.25 - c.at * 0.06, 0.55, 1), 0.02);
      B.roll += lean * 0.4 * Math.min(1, 6 * dt); B.pitch -= 0.05 * dt;
      const sink = 0.10 * cr * hipH(b) + 0.02;               // the knees fold: the hips come down, the feet stay on the deck
      place(b, B.x, B.y + 0.05 - sink, B.z, B.yaw + Math.PI / 2, 0, -lean * 0.35, dt);
      if (near) { T.set(POSE.surf); T[NY] = -1.0; T[BX] += lean * 0.12; T[LAZ] += lean * 0.5; T[RAZ] += lean * 0.5; for (const j of [LLX, KL, RLX, KR]) T[j] *= cr; pose(b, T, 12, dt); }
      c.wk = (c.wk || 0) - dt; if (c.wk < 0 && near) { c.wk = 0.16; splashAt(B.x - Math.sin(B.yaw) * 1.1, B.z - Math.cos(B.yaw) * 1.1, 6, 1.6); }
      if (d < 0.75 || c.at > 9.5 || c.v < 1.2) { BD.stats.waves = (BD.stats.waves || 0) + 1; c.rode = (c.rode || 0) + 1; c.act = "off"; c.at = 0; c.vy = 1.6; }
    },
    // off the back of it, feet first
    off: function (b, c, dt, near) {
      const B = boards[c.board]; c.at += dt; c.vy -= 9.8 * dt;
      const vf = c.vf || -1.1, yaw = c.yaw, x = b.pos.x + Math.sin(yaw) * vf * dt, z = b.pos.z + Math.cos(yaw) * vf * dt, d = depthAt(x, z), fl = Math.max(ground(x, z), seaY(x, z) - 1.3);
      let y = b.pos.y + c.vy * dt; if (y < fl) y = fl;
      place(b, x, y, z, yaw, 0, 0, dt); c.bl = 1;
      if (near) pose(b, POSE.air, 9, dt);
      if (B) { B.x += Math.sin(B.yaw) * c.v * dt; B.z += Math.cos(B.yaw) * c.v * dt; c.v *= Math.exp(-2.4 * dt); B.y += (seaY(B.x, B.z) - B.y) * 0.2; }
      if (!c.wet1 && y < seaY(x, z) - 0.2) { c.wet1 = true; splashAt(x, z, 70, 3); }
      if (c.at > 1.1) {
        c.wet1 = false; c.vf = 0;
        if (B && c.st === "calm" && d > 0.35) { own(b, 0.8); c.act = "paddle"; c.at = 0; c.v = 0.4; }
        else hopOff(b, c);
      }
    },
    pack: function (b, c, dt, near) {
      const w = towels[c.slot.towel]; c.at += dt;
      const k = clamp(c.at / 2.2, 0, 1), dn = Math.sin(clamp(k * 1.15, 0, 1) * Math.PI);
      const yaw = Math.atan2(w.x - b.pos.x, w.z - b.pos.z);
      place(b, b.pos.x, standY(b.pos.x, b.pos.z) - dn * 0.24, b.pos.z, c.yaw + clamp(wrap(yaw - c.yaw), -4 * dt, 4 * dt), 0, 0, dt); c.bl = 1;
      if (near) { CBZ.animChar(b.char, 0, dt); T.set(POSE.stand); for (let i = 0; i < NJ; i++) T[i] += (POSE.crouch[i] - T[i]) * dn; T[LAX] -= 0.5 * dn * (0.6 + 0.4 * Math.sin(c.at * 9)); T[RAX] -= 0.5 * dn * (0.6 - 0.4 * Math.sin(c.at * 9)); pose(b, T, 12, dt); }
      if (k > 0.25) { w.roll = clamp((k - 0.25) / 0.6, 0, 1); BD.stillDirty = true; }
      if (k >= 1) { w.roll = 1; letGo(b); }
    },
    // got to the sand and that was all he had
    down: function (b, c, dt, near) {
      c.at += dt;
      const a = angOf(b.pos), y = standY(b.pos.x, b.pos.z), sea = Math.atan2(Math.cos(a), Math.sin(a));
      if (c.dx == null) { c.dx = b.pos.x; c.dz = b.pos.z; c.dyaw = c.yaw; }
      place(b, c.dx, Math.max(y, seaY(c.dx, c.dz) - 0.25) + 0.13, c.dz, c.dyaw + wrap(sea - c.dyaw) * smooth(c.at / 1.4), -Math.PI / 2, 0, dt);
      if (near) { T.set(POSE.limp); const br = Math.sin(BD.t * 2.6); T[BX] += br * 0.03; T[LAX] = -0.5; T[EL] = -1.5; T[LAZ] = -0.2; T[KL] = 0.5 + br * 0.05; T[LLX] = -0.35; pose(b, T, 5, dt); }
      bleed(b, c, dt);
    },
    driftHurt: function (b, c, dt, near) {
      const h = hipH(b); c.at += dt;
      if (c.fx == null) { c.fx = b.pos.x; c.fz = b.pos.z; }
      const y = seaY(c.fx, c.fz);
      place(b, c.fx + Math.sin(c.yaw) * h, y - 0.13, c.fz + Math.cos(c.yaw) * h, c.yaw, -Math.PI / 2 + 0.25, 0, dt);
      if (near) { T.set(POSE.limp); T[RAX] = -2.4 + Math.sin(BD.t * 2.2) * 0.35; T[RAZ] = -0.4; pose(b, T, 4, dt); }
      bleed(b, c, dt);
    },
    carried: function (b, c, dt) { bleed(b, c, dt * 0.35); },  // somebody has him: the rescue poses him
    treated: function (b, c, dt, near) {
      c.at += dt;
      place(b, c.dx, standY(c.dx, c.dz) + 0.13, c.dz, c.yaw, -Math.PI / 2, 0, dt);
      if (near) { T.set(POSE.limp); T[BX] += Math.sin(BD.t * 1.6) * 0.03; pose(b, T, 4, dt); }
      if (c.at > 6) { own(b, 1.6); c.act = "getup"; c.at = 0; }
    },
    getup: function (b, c, dt, near) {
      c.at += dt;
      place(b, c.dx, standY(c.dx, c.dz), c.dz, c.yaw, 0, 0, dt);
      if (near) { const k = Math.sin(clamp(c.at / 1.6, 0, 1) * Math.PI); T.set(POSE.stand); for (let i = 0; i < NJ; i++) T[i] += (POSE.crouch[i] - T[i]) * k; pose(b, T, 7, dt); }
      if (c.at > 1.7) { letGo(b); c.dx = null; setSt(c, "limp"); b.hp = Math.max(b.hp, 55); }
    },
    // up the side of the pontoon: hands on the edge, chest, knee, feet
    climbing: function (b, c, dt, near) {
      c.at += dt;
      const P = c.pon, k = clamp(c.at / 1.7, 0, 1), up = smooth((k - 0.12) / 0.62), inn = smooth((k - 0.45) / 0.5);
      const y0 = seaY(P.x, P.z) - 1.2, x = P.x + P.inx * (-0.42 + inn * 1.25), z = P.z + P.inz * (-0.42 + inn * 1.25);
      place(b, x, y0 + (P.y - y0) * up, z, Math.atan2(P.inx, P.inz), 0, 0, dt);
      if (near) {
        CBZ.animChar(b.char, 0, dt);
        T.set(POSE.stand); const f = Math.sin(k * Math.PI);
        for (let i = 0; i < NJ; i++) T[i] += (POSE.crouch[i] - T[i]) * f;
        T[RLX] -= 0.7 * f; T[LAX] = -2.2 + 2.1 * up; T[RAX] = -2.2 + 2.1 * up; T[EL] = T[ER] = -0.5 * f; pose(b, T, 11, dt);
        if (k < 0.72 && CBZ.charArmTo) for (const s of [-1, 1]) { _v.set(P.x + P.inx * 0.1 + P.inz * 0.2 * s, P.y + 0.02, P.z + P.inz * 0.1 - P.inx * 0.2 * s); CBZ.charArmTo(b.char, _v, s > 0 ? "l" : "r", 1); }
      }
      if (k >= 1) { c.act = "raft"; c.at = 0; c.px = x; c.pz = z; }
    },
    raft: function (b, c, dt, near) {
      c.at += dt;
      const yaw = Math.atan2(c.kx - c.px, c.kz - c.pz);
      place(b, c.px, c.pon.y, c.pz, c.yaw + clamp(wrap(yaw - c.yaw), -2.5 * dt, 2.5 * dt), 0, 0, dt);
      if (near) { CBZ.animChar(b.char, 0, dt); if (c.at < 4) { T.set(POSE.winded); T[BX] += Math.sin(BD.t * 5) * 0.04; pose(b, T, 6, dt); } else { c.p = null; if (BD.t - c.kt < 4) pointAt(b, c); b._poseHeld = false; } }
      // nothing for a good while: in, and straight for the sand
      if (BD.t - c.kt > 20 + c.react * 9) { c.act = "off"; c.vy = 2.4; c.vf = 1.9; c.yaw = Math.atan2(-c.pon.inx, -c.pon.inz); c.at = 0; c.board = null; c.called = c.asked = false; c.own1 = false; c.note = 0; setSt(c, BD.closed ? "leave" : "calm"); }
    },
  };
  // aground and off: feet down, board left to wash in
  function hopOff(b, c) {
    if (c.board != null) dropBoard(c);
    c.act = null; slip(b, c);
  }
  function bleed(b, c, dt) {
    if (!(c.bleed > 0)) return;
    c.bleed -= dt;
    if (c.bleed <= 0) { const at = c; b._coastOwn = false; at.act = null; CBZ.surv.hurt(b, 999, { cause: "bled out", fling: 0, force: 0 }); BD.stats.bledOut = (BD.stats.bledOut || 0) + 1; if (BD.onVictim) BD.onVictim(true); }
  }
  BD.climbOut = function (b, c, p) { c.pon = p; own(b, 0.3); c.act = "climbing"; c.at = 0; splashAt(b.pos.x, b.pos.z, 20, 1.5); };
  function pointAt(b, c) {
    const ch = b.char; if (!ch || !CBZ.charArmTo) return;
    const d = Math.hypot(c.kx - b.pos.x, c.kz - b.pos.z) || 1;
    _v.set(b.pos.x + (c.kx - b.pos.x) / d * 1.1, b.pos.y + 1.12, b.pos.z + (c.kz - b.pos.z) / d * 1.1);
    CBZ.charArmTo(ch, _v, "r", 1); b._poseHeld = false;
  }

  // ---- arms over a body the mover has walked or swum this frame ------------
  const TW = new Float32Array(NJ);
  function overlay(b, c, dt) {
    const ch = b.char; if (!ch || !ch.parts) return;
    c.aw = c.aw || 0;
    if (c.point > 0) { c.point -= dt; pointAt(b, c); return; }
    if (c.kick > 0) {                                        // both feet and a fist at the snout
      c.kick -= dt; const k = Math.sin(clamp(1 - c.kick / 0.55, 0, 1) * Math.PI);
      ch.parts.rl.rotation.x += (-1.5 - ch.parts.rl.rotation.x) * k; const kn = kneeOf(ch, "rl"); if (kn) kn.rotation.x *= 1 - k;
      _v.set(SH.x, SH.y, SH.z).sub(b.pos).setLength(0.9).add(b.pos); _v.y = b.pos.y + 1.0;
      if (CBZ.charArmTo) CBZ.charArmTo(ch, _v, "r", k); b._poseHeld = false; return;
    }
    let want = null, w = 0;
    if (c.wave && (c.st === "warn" || c.st === "spent" || c.st === "hurt" || b._lostOf)) {
      const q = Math.sin(BD.t * 6.5 + c.react * 9); TW.set(POSE.stand);
      TW[LAX] = -2.9; TW[RAX] = -2.9; TW[LAZ] = 0.32 + q * 0.34; TW[RAZ] = -0.32 + q * 0.34; TW[EL] = TW[ER] = -0.25; want = TW; w = 1;
    } else if (c.wind > 0 && b.speed < 0.3) { c.wind -= dt; want = POSE.winded; w = 1; if (ch.body) { ch.body.rotation.x += (0.7 + Math.sin(BD.t * 5.5) * 0.05 - ch.body.rotation.x) * c.aw; CBZ.lockCharacterHips(ch); } }
    else if (c.stoop > 0) { c.stoop -= dt; const k = Math.sin(clamp(1 - c.stoop / 0.55, 0, 1) * Math.PI); if (ch.body) { ch.body.rotation.x += (0.95 - ch.body.rotation.x) * k; CBZ.lockCharacterHips(ch); } want = POSE.reach; w = k; }
    else if (c.flick > 0) {                                  // a handful of water at whoever he is with
      const was = c.flick; c.flick -= dt; TW.set(POSE.stand); const k = 1 - c.flick / 0.7; TW[RAX] = k < 0.45 ? 0.5 : -1.5; TW[ER] = -0.4; want = TW; w = 0.9;
      if (was > 0.36 && c.flick <= 0.36) { const y = b.group.rotation.y; splashAt(b.pos.x + Math.sin(y) * 0.8, b.pos.z + Math.cos(y) * 0.8, 5, 2); }
    } else if (c.job === "ball" && c.st === "calm") {
      const L = BALL;
      if (L.mode === "held" && L.by === b) { for (const s of [-1, 1]) { _v.set(L.p.x + Math.cos(b.group.rotation.y) * 0.13 * s, L.p.y, L.p.z - Math.sin(b.group.rotation.y) * 0.13 * s); CBZ.charArmTo && CBZ.charArmTo(ch, _v, s > 0 ? "l" : "r", 1); } b._poseHeld = false; return; }
      const mine = L.mode === "fly" && (L.to === b && L.t < 0.42 || L.by === b && L.v && c.follow > 0);
      if (L.mode === "fly" && L.to === b && L.t < 0.42) c.follow = 0.22;
      else if (c.follow > 0) c.follow -= dt;
      if (mine) { const k = L.to === b ? smooth(1 - L.t / 0.42) : 1; for (const s of [-1, 1]) { _v.set(L.p.x + Math.cos(b.group.rotation.y) * 0.12 * s, Math.min(L.p.y, b.pos.y + 1.62), L.p.z - Math.sin(b.group.rotation.y) * 0.12 * s); CBZ.charArmTo && CBZ.charArmTo(ch, _v, s > 0 ? "l" : "r", k); } b._poseHeld = false; return; }
    }
    c.aw += ((want ? 1 : 0) - c.aw) * Math.min(1, 7 * dt);
    if (want) { c.lw = c.lw || new Float32Array(NJ); c.lw.set(want); arms(b, want, w * c.aw); }
    else if (c.aw > 0.03 && c.lw) arms(b, c.lw, c.aw);
  }

  // ============================================================
  //  THE LIFEGUARD, AND ANYBODY WHO GOES BACK
  // ============================================================
  let binoM = null;
  function buildBinos() {
    if (binoM) return;
    const t = new THREE.CylinderGeometry(0.032, 0.026, 0.13, 8);
    binoM = new THREE.Mesh(merge([[t, 0x1b1f21, 0.036, 0, 0, Math.PI / 2], [t, 0x1b1f21, -0.036, 0, 0, Math.PI / 2], [new THREE.BoxGeometry(0.03, 0.02, 0.05), 0x2b3033, 0, 0.01, 0]]), BD.mat());
    binoM.name = "lifeguardBinoculars";
  }
  function towerStand() {
    const S = CBZ.sharkSeaScene, W = S && S.tower; if (!W) return null;
    const a = Math.atan2(W.z - cz, W.x - cx);
    return { x: W.x + Math.cos(a) * 1.85, z: W.z + Math.sin(a) * 1.85, y: W.y + 0.12, a: a };
  }
  function towerPath() {
    const S = CBZ.sharkSeaScene, W = S && S.tower; if (!W) return null;
    if (W.path) return W.path;
    const a = Math.atan2(W.z - cz, W.x - cx), ox = Math.cos(a), oz = Math.sin(a);
    const at = function (o, s, y) { const x = W.x + ox * o - oz * s, z = W.z + oz * o + ox * s; return { x: x, z: z, y: y == null ? ground(x, z) : y }; };
    const d = W.y + 0.12;
    return (W.path = [at(-4.6, 0), at(-1.42, 0, d), at(-1.3, 1.3, d), at(1.2, 1.3, d), at(1.85, 0, d)]);
  }
  ACT.mount = function (b, c, dt, near) {
    const L = towerPath(), q = L && L[c.leg + 1];
    if (!q) { own(b, 0.25); c.act = "tower"; c.at = 0; return; }
    const p = L[c.leg], len = Math.hypot(q.x - p.x, q.z - p.z) || 1, v = c.leg === 0 ? 1.5 : 1.15;
    c.at += v * dt; const k = Math.min(1, c.at / len), yaw = Math.atan2(q.x - p.x, q.z - p.z);
    place(b, p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k, c.yaw + clamp(wrap(yaw - c.yaw), -5 * dt, 5 * dt), 0, 0, dt);
    if (near) { CBZ.animChar(b.char, v, dt); if (c.leg === 0 && b.char.body) { b.char.body.rotation.x += 0.16; CBZ.lockCharacterHips(b.char); } b._poseHeld = false; }
    if (k >= 1) { c.leg++; c.at = 0; }
  };
  ACT.tower = function (b, c, dt, near) {
    const W = towerStand(); c.at += dt;
    if (!W) { letGo(b); return; }
    const sea = Math.atan2(Math.cos(W.a), Math.sin(W.a));
    /* He sweeps the water left to right and back, naked eye most of the time,
       glasses up when something holds him. What is outside the sweep, he has
       not seen. */
    const told = c.kt > BD.seenT, held = BD.t - Math.max(BD.seenT, c.kt) < 9, sweep = Math.sin(BD.t * 0.36) * 1.15;
    let yaw = sea + sweep;
    if (held) yaw = told ? Math.atan2(c.kx - W.x, c.kz - W.z) : Math.atan2(BD.seenX - W.x, BD.seenZ - W.z);
    c.yaw += clamp(wrap(yaw - c.yaw), -1.6 * dt, 1.6 * dt);
    place(b, W.x, W.y, W.z, c.yaw, 0, 0, dt);
    c.glass = clamp((c.glass || 0) + ((held || Math.sin(BD.t * 0.19 + 1) > 0.35) ? dt : -dt) * 2.2, 0, 1);
    if (SH.a) {
      const dx = SH.x - W.x, dz = SH.z - W.z, d = Math.hypot(dx, dz), cs = (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / (d || 1);
      const far = c.glass > 0.8, R = SH.air ? 220 : SH.fin ? (far ? 120 : 60) : SH.shape ? (far ? 55 : 30) : 0;
      if (d < R && cs > (far && d > 30 ? 0.955 : 0.45)) c.note += dt * (SH.fin ? 2.2 : 0.9); else c.note = Math.max(0, c.note - dt * 0.4);
      if (c.note > 0.8) { c.note = 0.8; know(c, SH.x, SH.z, true); BD.sighted(b, SH.x, SH.z, true); }
    }
    const blow = BD.whistleT > 0;
    if (near) {
      CBZ.animChar(b.char, 0, dt); c.p = null;
      const ch = b.char, H = ch.neck; if (!H) return;
      H.updateWorldMatrix(true, false);
      if (blow) { BD.whistleT -= dt; _v.set(0, 0.2, 0.3); H.localToWorld(_v); CBZ.charArmTo && CBZ.charArmTo(ch, _v, "l", 1); pointAt(b, { kx: BD.seenX, kz: BD.seenZ }); }
      else if (c.glass > 0.02) {
        // hands on the glasses, glasses at the eyes
        if (binoM.parent !== H) H.add(binoM);
        binoM.visible = c.glass > 0.55; binoM.position.set(0, 0.34, 0.36); binoM.scale.setScalar(1 / hs(ch));
        for (const s of [-1, 1]) { _v.set(0.1 * s, 0.27, 0.36); H.localToWorld(_v); CBZ.charArmTo && CBZ.charArmTo(ch, _v, s > 0 ? "l" : "r", smooth(c.glass)); }
      } else binoM.visible = false;
      b._poseHeld = false;
    } else if (blow) BD.whistleT -= dt;
  };

  function boardOf(i) { return boards[i]; }
  BD.rescueOf = function (v) { return BD.rescue && BD.rescue.v === v ? BD.rescue : null; };
  /* by "board" (the guard) or "swim" (whoever he came with). The victim is
     brought up the sand by the same hands and looked after there. */
  BD.startRescue = function (h, v, by) {
    if (BD.rescue || h.dead || v.dead) return false;
    const c = rec(h), vc = rec(v);
    BD.rescue = { h: h, v: v, by: by, st: by === "board" ? "leap" : by === "aid" ? "runto" : "reach", t: 0 };
    BD.stats["rescue_" + by] = (BD.stats["rescue_" + by] || 0) + 1;
    setSt(c, "help"); c.wave = 0; vc.wave = 0;
    if (by === "board") { c.yaw = c.yaw || 0; c.act = "resc"; if (binoM) binoM.visible = false; own(h, 0.12); }
    return true;
  };
  function endRescue(why) {
    const R = BD.rescue; if (!R) return;
    BD.rescue = null; BD.stats[why] = (BD.stats[why] || 0) + 1;
    const c = R.h._coast, vc = R.v._coast;
    if (!R.h.dead) { if (CBZ.moves && CBZ.moves.posture(R.h) !== "stand") CBZ.moves.stand(R.h, { instant: false }); slip(R.h, c); setSt(c, "calm"); if (c.slot && c.slot.job !== "guard") setSt(c, "watch"); }
    if (!R.v.dead && vc && vc.act === "carried") { if (depthAt(R.v.pos.x, R.v.pos.z) > 0.9) { own(R.v, 0.5); vc.act = "driftHurt"; vc.fx = null; } else { own(R.v, 0.5); vc.act = "down"; vc.dx = null; } vc.at = 0; }
    if (boards[4] && !boards[4].held && boards[4].home) boards[4].back = 8;
  }
  function carryVictim(R, x, y, z, yaw, pitch, dt) {
    const v = R.v, vc = v._coast;
    if (vc.act !== "carried" || R.grip !== R.st) { R.grip = R.st; own(v, R.st === "haul" ? 1.6 : 0.9); vc.act = "carried"; vc.fx = null; }   // each new hold is eased into
    place(v, x, y, z, yaw, pitch, 0, dt);
    if (v.char) { T.set(POSE.limp); T[BX] += Math.sin(BD.t * 2.2) * 0.02; pose(v, T, 5, dt); }
  }
  function rescueTick(dt) {
    const R = BD.rescue; if (!R) return;
    const h = R.h, v = R.v, c = h._coast, vc = v._coast;
    if (h.dead || v.dead || (CBZ.body && CBZ.body.busy(h))) { endRescue(h.dead ? "rescuerLost" : "victimLost"); return; }
    R.t += dt;
    const vx = v.pos.x, vz = v.pos.z, d = Math.hypot(vx - h.pos.x, vz - h.pos.z);
    const next = function (st) { R.st = st; R.t = 0; };
    switch (R.st) {
      case "leap": {                                         // over the front rail and down to the sand
        const a = angOf(h.pos), k = clamp((R.t - 0.25) / 0.62, 0, 1);
        if (!R.y0) { R.y0 = h.pos.y; R.x0 = h.pos.x; R.z0 = h.pos.z; R.x1 = R.x0 + Math.cos(a) * 3.2; R.z1 = R.z0 + Math.sin(a) * 3.2; }
        const y1 = ground(R.x1, R.z1), y = R.y0 + (y1 - R.y0) * k * k + Math.sin(k * Math.PI) * 0.75 * (1 - k * 0.5);
        const ld = clamp((R.t - 0.87) / 0.35, 0, 1), sink = R.t < 0.25 ? 0.16 * Math.sin(R.t / 0.25 * 1.57) : 0.26 * Math.sin(ld * Math.PI);
        place(h, R.x0 + (R.x1 - R.x0) * k, y - sink, R.z0 + (R.z1 - R.z0) * k, Math.atan2(Math.cos(a), Math.sin(a)), 0, 0, dt);
        CBZ.animChar(h.char, 0, dt); pose(h, k > 0 && k < 1 ? POSE.air : ld < 1 || R.t < 0.25 ? POSE.crouch : POSE.stand, 13, dt);
        if (R.t > 0.87 && !R.thud) { R.thud = true; if (CBZ.sfxAt) CBZ.sfxAt("step", R.x1, R.z1, { volume: 0.8 }); }
        if (R.t > 1.25) { h.pos.y = y1; letGo(h); next("fetch"); }
        break;
      }
      case "fetch": {
        const B = boardOf(4);
        if (!B || !B.on || B.held) { R.by = "swim"; next("reach"); break; }
        go(h, B.x, B.z, "flee", 1);
        if (Math.hypot(B.x - h.pos.x, B.z - h.pos.z) < 1.15) { own(h, 0.2); c.board = 4; B.held = h; c.act = "lift"; c.at = 0; c.run = true; next("launch"); }
        break;
      }
      case "launch":                                         // lift, carry and the first strokes are the surfer's own
        c.heading = Math.atan2(vx - h.pos.x, vz - h.pos.z);
        /* He will not paddle over the top of it. A big one, still up there by
           the swimmer, and he waits at the edge with the board until it moves
           off: what he knows is the last place anybody saw it. */
        if (c.act === "carry" && SH.len > 7 && BD.t - BD.seenT < 6 && Math.hypot(BD.seenX - vx, BD.seenZ - vz) < 14 && off(h.pos) > -1) c.run = false, c.at = 0, h.pos.x -= Math.sin(c.yaw) * 1.6 * dt, h.pos.z -= Math.cos(c.yaw) * 1.6 * dt;
        if (c.act === "paddle") { c.act = "resc"; next("paddle"); }
        break;
      case "paddle": {
        const B = boardOf(4), dd = Math.hypot(vx - B.x, vz - B.z);
        rideBoard(h, c, B, dt, Math.atan2(vx - B.x, vz - B.z), dd > 4 ? 3.1 : 1.1);
        prone(h, B, dt, 0.25); pose(h, stroke(c, 8.5, dt, true), 13, dt);
        if (depthAt(vx, vz) < 0.5) { next("aidrun"); hopOff(h, c); break; }
        if (dd < 1.7) { own(h, 0.7); next("haul"); }
        break;
      }
      case "haul": {                                         // an arm under his, a leg over, and he is on the front
        const B = boardOf(4), k = smooth(R.t / 1.9), fx = Math.sin(B.yaw), fz = Math.cos(B.yaw), hh = hipH(v);
        rideBoard(h, c, B, dt, null, 0, -0.05); B.roll += Math.sin(R.t * 3.2) * 0.02;
        const kx = B.x - fx * 0.78, kz = B.z - fz * 0.78, kn = hipH(h);
        place(h, kx, B.y + 0.12 - kn * 0.55, kz, B.yaw, 0, 0, dt);                  // knees on the tail
        T.set(POSE.reach); T[KL] = T[KR] = 1.9; T[LLX] = T[RLX] = -0.35; T[BX] = 0.7 - k * 0.2; pose(h, T, 9, dt);
        const side = 0.75 * (1 - k);
        carryVictim(R, B.x + fx * (0.6 - hh) + fz * side, B.y - 0.35 * (1 - k) + 0.17, B.z + fz * (0.6 - hh) - fx * side, B.yaw, Math.PI / 2, dt);
        for (const s of [-1, 1]) { _v.set(B.x + fx * 0.12 + fz * (side + 0.16 * s), B.y + 0.2, B.z + fz * 0.12 - fx * (side + 0.16 * s)); CBZ.charArmTo && CBZ.charArmTo(h.char, _v, s > 0 ? "l" : "r", 0.9); }
        if (R.t > 1.9) { c.v = 0; next("home"); }
        break;
      }
      case "home": {
        const B = boardOf(4), a = angOf(B), p = BD.point(a, -3), fx = Math.sin(B.yaw), fz = Math.cos(B.yaw), kn = hipH(h), hh = hipH(v);
        rideBoard(h, c, B, dt, Math.atan2(p.x - B.x, p.z - B.z), 2.3, -0.05);
        place(h, B.x - fx * 0.78, B.y + 0.12 - kn * 0.55, B.z - fz * 0.78, B.yaw, 0, 0, dt);
        c.ph = (c.ph || 0) + 5.5 * dt; const s = Math.sin(c.ph);                     // kneeling, both arms together
        T.set(POSE.reach); T[KL] = T[KR] = 1.9; T[LLX] = T[RLX] = -0.35; T[BX] = 0.55 + s * 0.25; T[LAX] = T[RAX] = -0.9 - s * 0.9; T[LAZ] = 0.4; T[RAZ] = -0.4; T[EL] = T[ER] = -0.3; pose(h, T, 12, dt);
        carryVictim(R, B.x + fx * (0.6 - hh), B.y + 0.17, B.z + fz * (0.6 - hh), B.yaw, Math.PI / 2 + B.pitch, dt);
        if (depthAt(B.x, B.z) < 0.55) { dropBoard(c); own(h, 0.6); next("drag"); }      // off the board onto his feet, eased down by place()
        break;
      }
      case "reach":                                          // a friend, swimming back out to him
        go(h, vx, vz, "panic", 1); h.foe = null;
        if (d < 1.2) { own(h, 0.5); c.fx = null; next(depthAt(vx, vz) < 0.9 ? "drag" : "tow"); }
        else if (R.t > 40) endRescue("gaveUp");
        break;
      case "tow": {                                          // on his side, one arm across the chest behind him
        const a = angOf(h.pos), p = BD.point(a, -3), yaw = c.yaw + clamp(wrap(Math.atan2(p.x - h.pos.x, p.z - h.pos.z) - c.yaw), -1.2 * dt, 1.2 * dt), sp = 0.85;
        const x = h.pos.x + Math.sin(yaw) * sp * dt, z = h.pos.z + Math.cos(yaw) * sp * dt, y = seaY(x, z);
        place(h, x, y - 0.18, z, yaw, Math.PI / 2 - 0.12, 0.5, dt);
        T.set(stroke(c, 4.5, dt)); T[RAX] = 0.5; T[RAZ] = -0.4; T[ER] = -0.6; T[LLX] = Math.sin(c.ph * 1.2) * 0.4; T[RLX] = -T[LLX]; T[KL] = T[KR] = 0.4; pose(h, T, 10, dt);
        const vh = hipH(v); carryVictim(R, x - Math.sin(yaw) * (vh * 1.6), y - 0.14, z - Math.cos(yaw) * (vh * 1.6), wrap(yaw + Math.PI), -Math.PI / 2, dt);
        if (depthAt(x, z) < 0.7) { own(h, 0.6); next("drag"); }
        break;
      }
      case "drag": {                                         // backwards up the sand, hands under the arms, heels leaving a line
        const a = angOf(h.pos), sea = Math.atan2(Math.cos(a), Math.sin(a)), sp = 1.05 * (0.75 + 0.35 * Math.sin(R.t * 4)), x = h.pos.x - Math.cos(a) * sp * dt, z = h.pos.z - Math.sin(a) * sp * dt, y = ground(x, z);
        c.yaw += clamp(wrap(sea - c.yaw), -5 * dt, 5 * dt);
        place(h, x, y - 0.10, z, c.yaw, 0, 0, dt);
        CBZ.animChar(h.char, sp, dt);
        const P = h.char.parts, keep = [P.ll.rotation.x, P.rl.rotation.x, kneeOf(h.char, "ll").rotation.x, kneeOf(h.char, "rl").rotation.x];
        T.set(POSE.reach); T[LLX] = keep[0] - 0.35; T[RLX] = keep[1] - 0.35; T[KL] = keep[2] + 0.45; T[KR] = keep[3] + 0.45; T[BX] = 0.72; pose(h, T, 16, dt);
        const vh = hipH(v) * 1.62, vy = Math.max(ground(x + Math.cos(a) * (0.3 + vh), z + Math.sin(a) * (0.3 + vh)), seaY(x, z) - 0.3);
        carryVictim(R, x + Math.cos(a) * (0.3 + vh), vy + 0.12, z + Math.sin(a) * (0.3 + vh), sea, -Math.PI / 2 + 0.16, dt);
        for (const s of [-1, 1]) { _v.set(x + Math.cos(a) * 0.42 - Math.sin(a) * 0.2 * s, y + 0.36, z + Math.sin(a) * 0.42 + Math.cos(a) * 0.2 * s); CBZ.charArmTo && CBZ.charArmTo(h.char, _v, s > 0 ? "r" : "l", 0.95); }
        if (off(h.pos) < -5.5) { R.ax = v.pos.x; R.az = v.pos.z; next("settle"); }
        break;
      }
      case "runto": case "aidrun":                           // he made it to the sand on his own; go to him
        go(h, vx, vz, "flee", 1);
        if (d < 1.5) { own(h, 0.25); next("settle"); } else if (R.t > 30) endRescue("gaveUp");
        break;
      case "settle": {                                       // round to his side and down on one knee
        if (vc.act !== "down") { own(v, 0.4); vc.act = "down"; vc.dx = v.pos.x; vc.dz = v.pos.z; vc.dyaw = vc.yaw; vc.at = 9; }
        const a = angOf(v.pos), hx = v.pos.x - Math.cos(a) * 0.55, hz = v.pos.z - Math.sin(a) * 0.55;   // over his hips
        const tx = hx - Math.sin(a) * 0.62, tz = hz + Math.cos(a) * 0.62;
        if (R.t < 0.02 || !R.k0) { R.k0 = true; own(h, 0.7); }
        const dn = smooth((R.t - 0.55) / 0.6), face = Math.atan2(hx - tx, hz - tz);
        place(h, tx, ground(tx, tz) - dn * hipH(h) * 0.50, tz, face, 0, 0, dt);
        T.set(POSE.stand); T[LLX] = -0.12 * dn; T[KL] = 1.75 * dn; T[RLX] = -1.45 * dn; T[KR] = 1.45 * dn; T[BX] = 0.62 * dn; T[LAX] = T[RAX] = -0.7 * dn; pose(h, T, 9, dt);
        R.wx = hx; R.wz = hz;
        if (R.t > 1.3) next("aid");
        break;
      }
      case "aid": {                                          // weight on the wound, then the wrap, round and round
        const wrapT = R.t > 7, q = Math.sin(BD.t * (wrapT ? 4.2 : 3.1)), y = ground(R.wx, R.wz) + 0.24;
        T.set(POSE.stand); T[LLX] = -0.12; T[KL] = 1.75; T[RLX] = -1.45; T[KR] = 1.45; T[BX] = 0.66 + (wrapT ? 0.03 : 0.07) * q; T[NX] = 0.2; T[LAX] = T[RAX] = -0.7; pose(h, T, 9, dt);
        const a = angOf(v.pos);
        for (const s of [-1, 1]) { const o = wrapT ? 0.13 * Math.cos(BD.t * 4.2 + (s > 0 ? 3.1 : 0)) : 0.04 * s; _v.set(R.wx + Math.cos(a) * (0.12 + o), y + (wrapT ? 0.1 * Math.max(0, q * s) : -0.03 * q), R.wz + Math.sin(a) * (0.12 + o)); CBZ.charArmTo && CBZ.charArmTo(h.char, _v, s > 0 ? "l" : "r", 1); }
        vc.bleed = Math.max(vc.bleed, 30);
        if (R.t > 13) { vc.bleed = 0; own(v, 0.3); vc.act = "treated"; vc.at = 0; vc.dx = v.pos.x; vc.dz = v.pos.z; next("up"); own(h, 0.8); BD.stats.saved = (BD.stats.saved || 0) + 1; }
        break;
      }
      case "up":
        place(h, h.pos.x, ground(h.pos.x, h.pos.z), h.pos.z, c.yaw, 0, 0, dt); pose(h, POSE.stand, 6, dt);
        if (R.t > 1) endRescue("rescued");
        break;
    }
  }
  // somebody in trouble that a guard could reach: seen from the tower, or heard
  function dispatch() {
    if (BD.rescue) return;
    const gs = BD.slots[0], G0 = gs && gs.who, bots = CBZ.bots;
    let v = null, bd = 1e9;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i], c = b._coast; if (!c || b.dead || (c.st !== "hurt" && c.st !== "spent")) continue;
      const d = G0 && !G0.dead ? Math.hypot(b.pos.x - G0.pos.x, b.pos.z - G0.pos.z) : 0;
      if (c.t > 1.2 && d < bd && d < 85) { bd = d; v = b; }
    }
    if (!v) return;
    const vc = v._coast, ashore = vc.act === "down" && off(v.pos) < 3.5;
    if (G0 && !G0.dead && G0._coast.act === "tower" && G0._coastOwn) { BD.startRescue(G0, v, "board"); return; }
    if (!ashore) return;
    // no guard: somebody on the sand who can stand to do it
    let best = null, sc = 0.45;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i], c = b._coast; if (!c || b === v || b.dead || b._coastOwn || b.wet || (c.st !== "watch" && c.st !== "warn")) continue;
      const d = Math.hypot(b.pos.x - v.pos.x, b.pos.z - v.pos.z), s = c.loyal * 0.6 + c.nerve * 0.5 - d / 60 + (mateOf(c) === v ? 0.5 : 0);
      if (s > sc) { sc = s; best = b; }
    }
    if (best) BD.startRescue(best, v, "aid");
  }

  // ============================================================
  //  TEETH
  // ============================================================
  /* city/wildlife_tame.js asks before a ridden shark's bite on a person is
     billed. Taken from below or behind, or by something that opens wider than
     he is long, it is what it always was. Somebody who has seen it coming and
     is turned to it gets a foot and a fist to the snout first: the mouth
     closes badly, once, and lets go. */
  CBZ.coastBite = function (b, a, damage) {
    if (!BD.on || !b || !b._coast || b.dead) return damage;
    const c = b._coast, len = SH.len, yaw = b._coastOwn ? c.yaw : b.group.rotation.y;
    const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, d = Math.hypot(dx, dz) || 1, facing = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
    const saw = BD.t - c.kt < 2.2 && Math.hypot(c.kx - a.pos.x, c.kz - a.pos.z) < 7;
    BD.attacked(b, a.pos.x, a.pos.z);
    if (len > 7.5 || c.fends >= (len > 4.6 ? 1 : 2) || !saw || c.lying || c.act === "carried" || c.stam < 0.12) return damage;
    // turned to it: squarely if he held still, over the shoulder if he is running from it
    if (!(facing > 0.25 || (c.st === "still" && facing > -0.2) || (c.st === "hurt" && c.nerve > 0.5 && facing > 0))) return damage;
    c.fends++; c.kick = 0.55; c.stam -= 0.3; BD.stats.fended = (BD.stats.fended || 0) + 1;
    a._dragT = 0.45; a._dragK = 5.5;                          // it feels it: way comes off
    splashAt(b.pos.x, b.pos.z, 45, 4);
    if (CBZ.sfxAt) CBZ.sfxAt("hit", b.pos.x, b.pos.z, { volume: 0.5 });
    return Math.min(damage, (b.hp || 100) * 0.09);            // the bus multiplies by five: just under half of him
  };
  CBZ.coastBitten = function (b) {                            // after the bus has had it
    if (!BD.on || !b || !b._coast) return;
    const c = b._coast;
    if (BD.onVictim) BD.onVictim(!!b.dead);
    if (b.dead) { if (c.slot && c.slot.who === b) c.slot.who = null; if (c.board != null) dropBoard(c); return; }
    if (b._coastOwn && !(BD.rescue && BD.rescue.v === b)) { if (c.board != null) { boards[c.board].vx = SH.vx * 0.4; boards[c.board].vz = SH.vz * 0.4; } slip(b, c); }
    if (c.board != null) dropBoard(c);
    c.bleed = 75; c.lastCall = 0; setSt(c, "hurt"); c.fx = c.dx = null;
    call(b, 70, SH.x, SH.z, "scream");
  };
  // a shark under a board does not need to bite it: the bump puts him in
  function bumps() {
    if (!SH.a || SH.v < 3 || SH.back > 1.6) return;
    for (let i = 0; i < boards.length; i++) {
      const B = boards[i], b = B.held;
      if (!b || b.dead || !b._coast || !b._coastOwn || depthAt(B.x, B.z) < 0.7) continue;
      const dx = B.x - SH.x, dz = B.z - SH.z, fx = SH.vx / SH.v, fz = SH.vz / SH.v, al = dx * fx + dz * fz, ac = Math.abs(dx * fz - dz * fx);
      if (al < -SH.len * 0.2 || al > SH.len * 0.55 || ac > 0.45 + SH.len * 0.07) continue;
      const c = b._coast, R = BD.rescue;
      B.roll = (dx * fz - dz * fx > 0 ? 1 : -1) * 1.2; B.vx = fx * SH.v * 0.5; B.vz = fz * SH.v * 0.5;
      splashAt(B.x, B.z, 90, 4.5); BD.stats.bumped = (BD.stats.bumped || 0) + 1;
      if (R && (R.h === b || R.v === b)) endRescue("bumped");
      if (b._coastOwn) slip(b, c, fx * 1.3, fz * 1.3);
      know(c, SH.x, SH.z, true); c.own1 = true; setSt(c, "flee"); call(b, 45, SH.x, SH.z, "scream");
    }
  }

  // ---- what the beach as a whole has been told (coast_answer.js acts on it)
  BD.sighted = function (b, x, z, guard) {
    BD.seenT = BD.t; BD.seenX = x; BD.seenZ = z;
    if (BD.onSighting) BD.onSighting(b, x, z, !!guard);
  };
  BD.attacked = function (b, x, z) {
    // who saw it: anyone awake with a line to it. They tell the rest.
    let n = 0; const L = CBZ.bots;
    for (let i = 0; i < L.length; i++) {
      const o = L[i], c = o._coast; if (o === b || o.dead) continue;
      const d = Math.hypot(o.pos.x - x, o.pos.z - z);
      if (o._aboard) { if (d < 60) n++; continue; }            // a boat has a radio
      if (!c || c.lying) continue;
      const yaw = o._coastOwn ? c.yaw : o.group.rotation.y, cos = d > 0.1 ? ((x - o.pos.x) * Math.sin(yaw) + (z - o.pos.z) * Math.cos(yaw)) / d : 1;
      if (d < 85 && (d < 14 || cos > (d < 40 ? -0.2 : 0.25))) { n++; c.scar = c.scar || d < 45; if (c.st === "calm" || c.st === "watch") startle(o, c, d < 50, x, z); else know(c, x, z, d < 50); }
    }
    BD.seenT = BD.t; BD.seenX = x; BD.seenZ = z;
    if (BD.onAttack) BD.onAttack(b, x, z, n);
  };

  // ============================================================
  //  START, FRAME, END
  // ============================================================
  /* shark_sim.js restock(): how many the beach holds today, and where the
     next one walks on from: the top of the sand, somewhere you are not. */
  let shortTown = 0;
  BD.short = function () {                                   // people missing, from the town beach and from the coves, each on its own count
    let t = 0, c = 0; const L = CBZ.bots;
    for (let i = 0; i < L.length; i++) { const b = L[i]; if (b.dead || b._aboard || b._guard) continue; if (inTown(b.pos)) t++; else c++; }
    shortTown = Math.max(0, (BD.closed ? 0 : BD.crowd) - t);
    return shortTown + Math.max(0, BD.COVES - c);
  };
  BD.COVES = 18;
  BD.entry = function () {
    const cam = CBZ.camera && CBZ.camera.position;
    for (let i = 0; i < 8; i++) {
      // a shut beach gets nobody; somebody is always walking down to one of the coves
      const a = shortTown <= 0 ? BD.bearing + 1.25 + rnd() * 3.7 : PIER - 0.5 + rnd() * 1.1, r = A.radius * 0.97, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (!cam || Math.hypot(cam.x - x, cam.z - z) > 45 || i === 7) return { x: x, z: z };
    }
  };
  BD.start = function () {
    A = CBZ.surv && CBZ.surv.arena;
    if (!A || !CBZ.bots || !CBZ.sharkSeaScene || !CBZ.sharkSeaScene.built) return false;
    cx = A.center.x; cz = A.center.z; wlC.clear();
    buildThings(); buildBinos(); layOut();
    if (binoM.parent) binoM.parent.remove(binoM);
    G.visible = true;
    Object.assign(BD, { on: true, t: 0, flag: "green", closed: false, rescue: null, seenT: -99, whistleT: 0, stats: {}, crowd: 28, flagJob: null });
    BD.calls.length = 0; leavers.length = 0; callN = 0; SH.a = null; SH.vx = SH.vz = 0; BD.killedBy = null;
    Object.assign(BALL, { mode: "off", to: null, by: null, fetch: null, rally: 0, best: 0 }); BALL.p.set(BD.ballC.x, ground(BD.ballC.x, BD.ballC.z) + 0.13, BD.ballC.z);
    // everybody is already where they would be: this has been going on all morning
    // the lifeguards come dressed for it, and are nobody's holiday crowd
    if (BD.dressed) BD.dressed("guard", function () { for (let i = 0; i < 2; i++) { const s = BD.slots[i], b = CBZ.spawnSurvivorBotAt(s.x, s.z); if (b) { b._guard = true; CBZ.bots.unshift(CBZ.bots.pop()); } } });
    let n = 0;
    for (let i = 0; i < CBZ.bots.length; i++) {
      const b = CBZ.bots[i]; if (!b || b.dead || b._aboard) continue;
      b._coast = null; b._coastOwn = false;
      const c = rec(b), s = n++ < 48 ? takeSlot(b, c) : null;
      if (!s) { c.job = "stroll"; continue; }
      let x = s.x, z = s.z;
      b.group.rotation.set(0, h01(i, 3, 31) * 6.28, 0);
      if (s.job === "surf") { const p = BD.point(s.a, s.d - 6 * (s.board & 1)); x = p.x; z = p.z; }
      b.pos.set(x, ground(x, z), z); b.target.set(x, 0, z);
      if (depthAt(x, z) > 1.4) { b.pos.y = seaY(x, z) - 1.4; }
      if (s.job === "surf") { const B = boards[s.board]; B.x = x; B.z = z; B.y = seaY(x, z); B.sand = false; B.yaw = Math.atan2(Math.cos(s.a), Math.sin(s.a)); }
      if (s.job === "guard") { const W = towerStand(); if (W) b.pos.set(W.x, W.y, W.z); }
      if (s.job === "sun") layDown(b, c, true);
    }
    drawStill(); drawBoards();
    if (BD.onStart) BD.onStart();
    return true;
  };
  BD.stop = function () {
    if (!BD.on) return;
    BD.on = false; BD.rescue = null;
    if (binoM && binoM.parent) binoM.parent.remove(binoM);
    if (G) G.visible = false;
    for (const b of CBZ.bots || []) { if (b._coastOwn) { try { letGo(b); } catch (e) {} } b._coastOwn = false; }
    if (BD.onStop) BD.onStop();
  };

  let dispT = 0;
  CBZ.onUpdate(23.6, function (dt) {
    if (!BD.on) return;
    if (g.mode !== "sharksim") { BD.stop(); return; }
    BD.t += dt;
    readShark(dt);
    const bots = CBZ.bots, cam = CBZ.camera && CBZ.camera.position, body = CBZ.body;
    ballTick(dt);
    bumps();
    dispT -= dt; if (dispT <= 0) { dispT = 0.5; dispatch(); }
    rescueTick(dt);
    const R = BD.rescue;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i], c = b._coast;
      if (!c || b._aboard) continue;
      if (b.dead) { if (b._coastOwn) { b._coastOwn = false; if (c.board != null) dropBoard(c); } continue; }
      if (body && body.busy(b)) { if (b._coastOwn) { if (c.board != null) dropBoard(c); b._coastOwn = false; c.act = null; c.p = null; } continue; }
      const dx = cam ? b.pos.x - cam.x : 0, dz = cam ? b.pos.z - cam.z : 0, d2 = dx * dx + dz * dz;
      const near = d2 < 95 * 95 && !!(b.char || CBZ.ensureSurvivorBotRig && CBZ.ensureSurvivorBotRig(b) && b.char);
      if (b._coastOwn) {
        if (R && (R.h === b && c.act === "resc" || R.v === b && c.act === "carried")) { if (c.act === "carried") ACT.carried(b, c, dt); continue; }
        // startled or told, while lying, floating or sat on a board
        if (c.st === "startle" && c.t > c.wait && c.act !== "towel" && c.act !== "rise") decide(b, c);
        const f = ACT[c.act];
        if (f) f(b, c, dt, near); else letGo(b);
        continue;
      }
      // a treading swimmer the mover leaves facing anywhere turns to what he is watching
      if (b.swim && b.state === "look" && b._coastFace) { const y = Math.atan2(b._lookX - b.pos.x, b._lookZ - b.pos.z), r = b.group.rotation; r.y += clamp(wrap(y - r.y), -2.4 * dt, 2.4 * dt); }
      if (near && d2 < 70 * 70 && b.char) overlay(b, c, dt);
    }
    while (leavers.length) { const b = leavers.pop(); if (!b.dead && CBZ.dropSurvivorBot) CBZ.dropSurvivorBot(b); }
    looseBoards(dt); drawBoards();
    // the guard's board goes back to the tower when nobody is using it
    const Y = boards[4];
    if (Y && Y.back > 0 && !Y.held && (Y.back -= dt) <= 0) { const f = BD.slots[1] && BD.slots[1].who; if (cam && Math.hypot(cam.x - Y.home.x, cam.z - Y.home.z) > 30 && f) { Y.x = Y.home.x; Y.z = Y.home.z; Y.sand = true; Y.y = ground(Y.x, Y.z) + 0.07; Y.pitch = Y.roll = 0; } else Y.back = 4; }
    if (BD.stillDirty) { BD.stillDirty = false; drawStill(); }
    if (BD.tick) BD.tick(dt);
  });
  CBZ.onAlways(92.5, function () { if (BD.on && g.mode !== "sharksim") BD.stop(); });

  CBZ.beachDayAudit = function () {
    const st = {}, act = {}, job = {}; let own = 0, wet = 0;
    for (const b of CBZ.bots || []) { const c = b._coast; if (!c || b.dead || b._aboard) continue; st[c.st] = (st[c.st] || 0) + 1; job[c.job] = (job[c.job] || 0) + 1; if (b._coastOwn) { own++; act[c.act] = (act[c.act] || 0) + 1; } if (b.wet || b.swim || c.board != null || c.act === "float") wet++; }
    return { on: BD.on, t: +BD.t.toFixed(1), flag: BD.flag, closed: BD.closed, st: st, job: job, act: act, own: own, wet: wet, ball: BALL.mode + ":" + BALL.rally + "/" + BALL.best, rescue: BD.rescue && (BD.rescue.by + ":" + BD.rescue.st), stats: Object.assign({}, BD.stats) };
  };
})();
