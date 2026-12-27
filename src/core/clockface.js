/* ============================================================
   core/clockface.js — THE HANDS of every clock face, and every lit screen
   that shows the time.

   The one clock is CBZ.clock (core/daynight.js). A room or a tower paints
   its face (a plate, a dial texture) with NO hands and calls

     CBZ.clock.hang({ group, x, y, z, yaw, r, d1, d2, range, col, lh, lm, wh, wm, th })

   group  the Object3D the numbers are in (omitted: x, y, z are world)
   x y z  the centre of the face in that frame; yaw the way the face looks
          (its normal is (sin yaw, 0, cos yaw), the repo's forward)
   r      the face radius; d1 / d2 how far the hour / minute hand stands off
          the face along the normal
   range  how near the camera must be (metres, default 20; a tower says more)

   A LIT FACE goes up by the same call: { group, x, y, z, yaw, face, w, h },
   face a material of the two below, w x h metres. It is one flat mesh.
     CBZ.clock.digits(col)          "3:07 PM" in that colour on nothing, 8:3
                                    (h may be left out). One texture a colour.
     CBZ.clock.screen(w, h, paint)  a material whose picture is paint(cc, w, h)
   Both are painted when they are drawn and the game minute is not the one
   they show, so a screen nobody can see costs nothing. (The picture changed
   for another reason: material.stale(), and the next draw paints it.)

   A HAND ON A MODEL (a watch in a case, on the pavement, on a wrist):
     CBZ.clock.turn(geometry, { axis, at, hands: [[from, count, "h"|"m"|"s"]] })
   the geometry is drawn at twelve; those vertices are turned about `axis`
   ("x" "y" "z", the way the dial looks) through `at`. Every copy of the model
   shares the geometry, so all of them tell the time and none is on a list.

   EIGHT PAIRS OF HANDS, NOT ONE PAIR A CLOCK. A city has hundreds of faces
   and the player can read at most a few: one small box geometry and one
   flat material per colour serve a pool of POOL pairs, which every 0.25 s
   are moved onto the nearest faces that are in range, in front of the
   camera and in a group that is on screen. No new shader, nothing is
   drawn for a face nobody is near (a hidden pair costs nothing), and a
   face that is far shows its plate without hands. Hands turn with the game
   minute, so they change twice a real second at the sun's usual pace.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.clock || !THREE) return;
  const C = CBZ.clock;
  const POOL = 8, STEP = 0.25, LOST = 80, NEVER = 600;
  const sites = [];
  let acc = 0, geo = null, slots = null;
  const mats = Object.create(null);
  const _v = new THREE.Vector3(), _n = new THREE.Vector3();

  function matOf(col) {
    return mats[col] || (mats[col] = new THREE.MeshBasicMaterial({ color: col }));
  }
  function makeSlots() {
    // a hand: base at the pivot, a short tail behind it, the length along +y
    geo = new THREE.BoxGeometry(1, 1.12, 1); geo.translate(0, 0.44, 0);
    slots = [];
    for (let i = 0; i < POOL; i++) {
      const pair = { site: null, hr: null, mn: null };
      for (const k of ["hr", "mn"]) {
        const m = new THREE.Mesh(geo, matOf(0x15171b));
        m.rotation.order = "YXZ"; m.castShadow = false; m.receiveShadow = false; m.visible = false;
        m.matrixAutoUpdate = true; m.frustumCulled = false; m.name = "clock-hand";
        if (CBZ.scene) CBZ.scene.add(m);
        pair[k] = m;
      }
      slots.push(pair);
    }
  }
  function inScene(o) {
    for (let i = 0; o && i < 16; i++, o = o.parent) { if (o.isScene || o === CBZ.scene) return true; if (o.visible === false) return false; }
    return false;
  }
  function reach(o) { for (let i = 0; o && i < 16; i++, o = o.parent) if (o.isScene || o === CBZ.scene) return true; return false; }
  /* THE CLOCK HANGS IN THE HOUSE, NOT THE HOUSE ON THE CLOCK. A site knows its room weakly: held, it kept every room that ever had
     a clock, and through its parents the house, after both had gone (7.5 MB after three rounds of two towns, 24 Dec 2026). A
     house that is only put away is held by its street and comes back; one that is gone takes its clock off the list. */
  const weak = (g) => typeof WeakRef === "function" ? new WeakRef(g) : { deref: function () { return g; } };
  const NONE = {};
  function roomOf(s) { return s.ref ? s.ref.deref() || NONE : null; }
  function resolve(s, g) {
    if (s.ready) return true;
    if (g) {
      if (!reach(g)) return false;
      g.updateWorldMatrix(true, false);
      _v.set(s.x, s.y, s.z).applyMatrix4(g.matrixWorld);
      _n.set(Math.sin(s.yaw), 0, Math.cos(s.yaw)).transformDirection(g.matrixWorld);
      s.wx = _v.x; s.wy = _v.y; s.wz = _v.z; s.nx = _n.x; s.nz = _n.z;
    } else { s.wx = s.x; s.wy = s.y; s.wz = s.z; s.nx = Math.sin(s.yaw); s.nz = Math.cos(s.yaw); }
    s.yawW = Math.atan2(s.nx, s.nz);
    s.ready = true;
    return true;
  }
  function viewer() {
    const c = CBZ.camera;
    if (c && c.matrixWorld) { const e = c.matrixWorld.elements; _v.set(e[12], e[13], e[14]); return _v; }
    const p = CBZ.player && CBZ.player.pos;
    return p ? _v.set(p.x, p.y, p.z) : null;
  }
  function put(m, s, depth, len, wid, ang) {
    m.material = matOf(s.col);
    m.position.set(s.wx + s.nx * depth, s.wy, s.wz + s.nz * depth);
    m.rotation.set(0, s.yawW, -ang);
    m.scale.set(wid, len, s.th);
    m.visible = true;
  }
  const _cand = [];
  function tick() {
    turnAll();
    if (!sites.length) { if (slots) for (let i = 0; i < slots.length; i++) slots[i].hr.visible = slots[i].mn.visible = false; return; }
    const cam = viewer();
    if (!cam) return;
    const cx = cam.x, cy = cam.y, cz = cam.z;
    _cand.length = 0;
    for (let i = sites.length - 1; i >= 0; i--) {
      const s = sites[i], g = roomOf(s);
      // (its house has gone with its street: it was only asked about from near by, where nobody ever is again)
      if (g === NONE || g && CBZ.streamFreed && CBZ.streamFreed(g)) { sites.splice(i, 1); continue; }
      if (!resolve(s, g)) { if (++s.miss > NEVER) sites.splice(i, 1); continue; }
      const dx = s.wx - cx, dz = s.wz - cz, dy = s.wy - cy, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > s.range * s.range) continue;
      if (g && !inScene(g)) { if (!reach(g) && ++s.miss > LOST) sites.splice(i, 1); continue; }
      s.miss = 0;
      if (-dx * s.nx - dz * s.nz <= 0) continue;                 // seen from behind: nothing to read
      _cand.push(s); s.d2c = d2;
    }
    if (_cand.length > POOL) _cand.sort(function (a, b) { return a.d2c - b.d2c; });
    const n = Math.min(POOL, _cand.length);
    if (n && !slots) makeSlots();
    if (!slots) return;
    const H = C.hands();
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i], s = i < n ? _cand[i] : null;
      if (!s) { sl.site = null; sl.hr.visible = sl.mn.visible = false; continue; }
      sl.site = s;
      put(sl.hr, s, s.d1, s.lh, s.wh, H.h);
      put(sl.mn, s, s.d2, s.lm, s.wm, H.m);
    }
  }

  /* ---- LIT FACES ---- */
  C.screen = function (w, h, paint, opts) {
    const A = CBZ.liveCanvas(w, h);
    let shows = -1;
    const draw = function () { shows = C.minute(); paint(A.cc, w, h); };
    A.paintWith(draw);
    const m = new THREE.MeshBasicMaterial(Object.assign({ map: A.tex }, opts || {}));
    m._shared = A.tex._shared = true;
    m.onBeforeRender = function () { if (C.minute() !== shows) A.paintWith(draw); };
    m.stale = function () { shows = -1; };
    return m;
  };
  const lcds = Object.create(null);
  C.digits = function (col) {
    if (col == null) col = 0x9fe6b8;
    return lcds[col] || (lcds[col] = C.screen(128, 48, function (cc, w, h) {
      cc.clearRect(0, 0, w, h);
      cc.font = "700 31px Arial, sans-serif"; cc.textAlign = "center"; cc.textBaseline = "middle";
      cc.fillStyle = "#" + new THREE.Color(col).getHexString(); cc.fillText(C.text(), w / 2, h / 2 + 2, w - 4);
    }, { transparent: true, depthWrite: false }));
  };
  let pane = null;
  function plate(o) {
    if (!pane) { pane = new THREE.PlaneGeometry(1, 1); pane._shared = true; }
    const m = new THREE.Mesh(pane, o.face);
    m.name = "clock-face"; m.castShadow = m.receiveShadow = false;
    m.position.set(o.x, o.y, o.z); m.rotation.y = o.yaw || 0; m.scale.set(o.w, o.h || o.w * 0.375, 1);
    m.updateMatrix(); m.matrixAutoUpdate = false;
    (o.group || CBZ.scene).add(m);
    return m;
  }

  /* ---- HANDS ON MODELS ---- */
  const turned = [];
  let turnedMin = -1, turnedSec = -1;
  const AXIS = { x: 0, y: 1, z: 2 };
  function turnOne(t, g, H) {
    const P = g.attributes.position, N = g.attributes.normal, u = (t.ax + 1) % 3, v = (t.ax + 2) % 3, a = P.array, b = N && N.array;
    for (const [from, count, k] of t.hands) {
      const c = Math.cos(H[k]), s = -Math.sin(H[k]);               // clockwise, seen from in front of the dial
      for (let i = from * 3, e = i + count * 3; i < e; i += 3) {
        const y = t.p[i + u] - t.at[u], z = t.p[i + v] - t.at[v];
        a[i + u] = t.at[u] + y * c - z * s; a[i + v] = t.at[v] + y * s + z * c;
        if (b) { const m = t.n[i + u], n = t.n[i + v]; b[i + u] = m * c - n * s; b[i + v] = m * s + n * c; }
      }
    }
    P.needsUpdate = true; if (N) N.needsUpdate = true;
  }
  // (a second hand goes by real seconds, as the one on the wrist does: entities/watch.js)
  function handsNow() { const H = C.hands(); return { h: H.h, m: H.m, s: Math.floor(performance.now() / 1000) % 60 / 60 * Math.PI * 2 }; }
  function turnAll() {
    if (!turned.length) return;
    const mn = C.minute(), sc = Math.floor(performance.now() / 1000);
    if (mn === turnedMin && sc === turnedSec) return;
    const H = handsNow();
    for (let i = turned.length - 1; i >= 0; i--) {
      const t = turned[i], g = t.ref.deref();
      if (!g) { turned.splice(i, 1); continue; }
      if (mn !== turnedMin || t.sec) turnOne(t, g, H);
    }
    turnedMin = mn; turnedSec = sc;
  }
  C.turn = function (g, o) {
    const P = g.attributes.position, N = g.attributes.normal, at = o.at || [0, 0, 0];
    const t = { ref: weak(g), ax: AXIS[o.axis || "z"], at: at, hands: o.hands, p: P.array.slice(), n: N ? N.array.slice() : null, sec: o.hands.some(function (q) { return q[2] === "s"; }) };
    if (o.hands.length === 1 && o.hands[0][1] === P.count) {       // nothing but the hand: its sphere is what it sweeps
      let r = 0; for (let i = 0; i < t.p.length; i += 3) r = Math.max(r, Math.hypot(t.p[i] - at[0], t.p[i + 1] - at[1], t.p[i + 2] - at[2]));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(at[0], at[1], at[2]), r);
    }
    turnOne(t, g, handsNow()); turned.push(t);
    return g;
  };

  C._hang = function (o) {
    if (!o || !isFinite(o.x) || !isFinite(o.y) || !isFinite(o.z)) return null;
    if (o.face && o.face.isMaterial) return plate(o);          // (a number there is how far off a printed dial lies: city/fitout.js)
    const r = o.r > 0 ? o.r : 0.15;
    const s = {
      ref: o.group ? weak(o.group) : null, x: o.x, y: o.y, z: o.z, yaw: o.yaw || 0, r: r,
      d1: o.d1 != null ? o.d1 : 0.05, d2: o.d2 != null ? o.d2 : 0.054,
      range: o.range > 0 ? o.range : 20, col: o.col != null ? o.col : 0x15171b,
      lh: o.lh || r * 0.5, lm: o.lm || r * 0.78,
      wh: o.wh || Math.max(0.01, r * 0.075), wm: o.wm || Math.max(0.007, r * 0.05), th: o.th || Math.max(0.004, r * 0.02),
      ready: false, miss: 0, wx: 0, wy: 0, wz: 0, nx: 0, nz: 1, yawW: 0, d2c: 0,
    };
    sites.push(s);
    return s;
  };
  C.sites = function () { return sites.length; };
  C._step = tick;
  const q = C._q || []; C._q = [];
  for (let i = 0; i < q.length; i++) C._hang(q[i]);
  function frame(dt) {
    acc += dt > 0 ? dt : 0;
    if (acc < STEP) return;
    acc = 0;
    tick();
  }
  if (CBZ.onAlways) CBZ.onAlways(36.3, frame);
  else if (CBZ.always) CBZ.always.push({ order: 36.3, fn: frame });
})();
