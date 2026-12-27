/* ============================================================
   core/clockface.js — the HANDS of every wall clock and tower dial.

   The one clock is CBZ.clock (core/daynight.js). A room or a tower paints
   its face (a plate, a dial texture) with NO hands and calls

     CBZ.clock.hang({ group, x, y, z, yaw, r, d1, d2, range, col, lh, lm, wh, wm, th })

   group  the Object3D the numbers are in (omitted: x, y, z are world)
   x y z  the centre of the face in that frame; yaw the way the face looks
          (its normal is (sin yaw, 0, cos yaw), the repo's forward)
   r      the face radius; d1 / d2 how far the hour / minute hand stands off
          the face along the normal
   range  how near the camera must be (metres, default 20; a tower says more)

   FOUR PAIRS OF HANDS, NOT ONE PAIR A CLOCK. A city has hundreds of faces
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
  const POOL = 10, STEP = 0.25, LOST = 80, NEVER = 600;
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
  const weak = (g) => typeof WeakRef === "function" ? new WeakRef(g) : { deref: function () { return g; } };
  C._hang = function (o) {
    if (!o || !isFinite(o.x) || !isFinite(o.y) || !isFinite(o.z)) return null;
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
