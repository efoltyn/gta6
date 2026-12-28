/* ============================================================
   systems/prisonlife.js: WHAT THE MEN IN HERE DO ALL DAY.

   The jail had a timetable and nobody living it. At chow a third of the wing
   walked to a stool and sat in front of a bare table; the steam table had no
   servers, the phones nobody on them, the mop nobody's hands on it.

   THE ENGINE. A man doing something has a life record, n._life, and what he
   does is one generator function read top to bottom: walk there, wait your
   turn, take it, use it, put it back. Its `finally` hands back whatever he was
   holding (his place in the line, a stool, a tray), so a fight, a baton, a
   lockdown or a new run can take him out of the middle of it at any line and
   nothing is left claimed or hung in the air. He walks on his own legs
   (entities/npc.js, the errand seam of systems/prisoncars.js); on a piece of
   equipment he is held to the spot (n._lifeHold) and entities/prisonposes.js
   has the body.

   WHO DOES WHAT is not a flat roll: a man has a taste for iron, for the ball,
   for company, for talk on the phone (trait), off his own name so he is the
   same man every day; he does what he likes and is near, with men his own car
   will let him sit with; and he gets sick of it (bored) and does something
   else after.

   HERE: chow (the line, the servers, the tray, the meal, the bin, the pile,
   and yours), dominoes, the phones, the mop, the laundry, the lap, and the
   small things a man does stood on his own patch. The iron and the ball are
   systems/prisonsport.js, on the same engine (CBZ.prisonLife.spot).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const HALF = Math.PI / 2, TAU = Math.PI * 2;
  const V3 = THREE.Vector3;
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sm = (v) => { v = c01(v); return v * v * (3 - 2 * v); };
  const mix = (a, b, t) => a + (b - a) * t;
  const rnd = Math.random;
  const V = (x, y, z) => new V3(x, y, z);

  function on() { const g = CBZ.game; return !!g && g.mode === "escape"; }
  function clock() { return (CBZ.game && CBZ.game.elapsed) || 0; }
  function sched() { const S = CBZ.prisonSchedule; return S && S.enabled && S.enabled() ? S : null; }
  function blockId() { const S = sched(); return S ? S.id() : "yard"; }
  function root() { return CBZ.prisonRoot || CBZ.scene; }
  function pose() { return CBZ.lifePose; }
  function sfx(name, x, z, o) { if (CBZ.worldSfx) CBZ.worldSfx(name, x, z, o); }
  function say(n, text, secs) { if (CBZ.prisonSay) CBZ.prisonSay(n, text, { secs: secs || 1.8 }); }
  function pick(a) { return a[(rnd() * a.length) | 0]; }

  /* ---- WHO HE IS: a number off his name, the same every day --------------- */
  function trait(n, salt) {
    const T = n._traits || (n._traits = {});
    if (T[salt] != null) return T[salt];
    const key = ((n.data && n.data.name) || "") + "|" + salt + "|" + ((n.region && n.region[0]) || 0);
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15;
    return (T[salt] = ((h >>> 0) % 9973) / 9973);
  }

  /* ============================================================
     THE ENGINE
     ============================================================ */
  const lives = [];
  // nothing else in the game wants this body
  function fit(n) {
    const s = n.aiState;
    if (n.dead || n.ko > 0 || n.escaped || !n.group || n._crowd) return false;
    if (s && s !== "wander" && s !== "socialize") return false;
    if (n.huntPlayer > 0 || n._demand || n.intimidMode || n.rage || n.cuffed || n._climb || n._haul || n.quest) return false;
    if (n._propLie || n._propBed || n._goHome) return false;
    if (n._duty || n._rioting || n._toss || n._medicFor || n._lawBy) return false;          // (a riot, a search, a litter, an arrest: whoever has him)
    if (CBZ.verbs && CBZ.verbs.busy && CBZ.verbs.busy(n)) return false;
    return true;
  }
  function inmate(n) { return !!n && !n._crowd && (n.kind === "inmate" || n.role === "inmate"); }
  function posted(n) { return n.role === "merchant" || n.role === "dealer" || n.crewRole === "lookout"; }
  function shutIn(n) { const c = CBZ.cellblock; return !!(c && c.held && c.held(n)); }
  function free(n) {
    if (!inmate(n) || n._life || posted(n) || !fit(n) || shutIn(n)) return false;
    const e = n._carErrand;
    return !(e && e.kind !== "mess" && e.kind !== "life");
  }
  function start(n, kind, fn, a, b) {
    if (n._life) return false;
    if (n.aiState === "socialize") { n.aiState = "wander"; n.social = null; }
    if (n._carErrand && CBZ.prisonCars) CBZ.prisonCars.release(n);
    const L = n._life = { n: n, kind: kind, speed: 0, stop: 0.3, face: null, hold: null, wait: 0, dt: 0, late: null, gen: null, t0: clock(), stuck: 0, best: 1e9, tx: 1e9, tz: 1e9 };
    L.gen = fn(n, L, a, b);
    lives.push(L);
    step(L, 0);
    return n._life === L;
  }
  function end(L, now) {
    const n = L.n;
    if (n._life !== L) return;
    n._life = null;
    const i = lives.indexOf(L); if (i >= 0) lives.splice(i, 1);
    try { L.gen.return(); } catch (e) { console.error("[prisonlife]", e); }
    n._lifeHold = false;
    if (n._carErrand && n._carErrand.kind === "life") n._carErrand = null;
    if (pose()) { if (now || n.dead || n.ko > 0) pose().drop(n); else pose().stop(n); }
    if (!n.dead && n._propSeat && CBZ.rest && !L.keepSeat) CBZ.rest.up(n);
    n.pause = 0;
    if (!n.dead && (!n.aiState || n.aiState === "wander")) n.aiTimer = Math.max(n.aiTimer || 0, 0.6 + rnd() * 1.4);
  }
  function step(L, dt) {
    L.dt = dt;
    let r;
    try { r = L.gen.next(); } catch (e) { console.error("[prisonlife " + L.kind + "]", e); end(L, true); return; }
    if (L.n._life !== L) return;
    if (r.done) end(L);
    else if (r.value > 0) L.wait = r.value;
  }
  function tick(dt) {
    for (let i = lives.length - 1; i >= 0; i--) {
      const L = lives[i]; if (!L) continue;
      const n = L.n;
      if (!fit(n)) { end(L, n.dead || n.ko > 0); continue; }
      if (!(n.aiTimer > 1)) n.aiTimer = 1;                        // his mind is on this
      if (n.aiState === "socialize") { n.aiState = "wander"; n.social = null; }
      if (L.hold) {
        const H = L.hold, p = n.group.position, k = 1 - Math.exp(-9 * dt), dx = H.x - p.x, dz = H.z - p.z;
        p.x += dx * k; p.z += dz * k;
        // shifting his feet to it, not sliding
        const sp = dt > 0 ? Math.hypot(dx, dz) * k / dt : 0; n._lifeSp = sp > 0.12 ? Math.min(1.4, sp) : 0;
        if (H.yaw != null) { let d = (H.yaw - n.group.rotation.y) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; n.group.rotation.y += d * k; }
      } else if (L.face != null) { n._faceYaw = L.face; n._faceTTL = 0.3; }
      if (L.wait > 0) { L.wait -= dt; continue; }
      step(L, dt);
    }
  }
  // stood on this exact spot, facing that way, and nothing walks or shoves him off it
  function hold(L, x, z, yaw) { L.hold = { x: x, z: z, yaw: yaw }; L.speed = 0; L.n._lifeHold = true; L.n._lifeSp = 0; }
  function unhold(L) { L.hold = null; L.n._lifeHold = false; }
  // one tick of walking there; returns what is left of the way
  function walk(L, x, z, speed, face, stop) {
    const n = L.n, p = n.group.position;
    if (L.hold) unhold(L);
    let e = n._carErrand;
    if (!e || e.kind !== "life") e = n._carErrand = { kind: "life", block: "", until: 1e9, x: x, z: z, yaw: null };
    e.x = x; e.z = z; e.block = blockId(); e.seat = L.seat || null;
    n.target.set(x, 0, z);
    n.pause = 0;
    L.speed = speed; L.stop = stop || 0.25; L.face = face == null ? null : face;
    const d = Math.hypot(x - p.x, z - p.z);
    if (Math.abs(x - L.tx) + Math.abs(z - L.tz) > 0.3) { L.tx = x; L.tz = z; L.best = d; L.stuck = 0; }
    if (d < L.best - 0.2) { L.best = d; L.stuck = 0; } else L.stuck += L.dt;
    return d;
  }
  function halt(L, face) { L.speed = 0; L.face = face == null ? L.face : face; }
  // walk all the way; false when there is no getting there
  function* go(L, x, z, speed, face, stop) {
    L.best = 1e9; L.tx = 1e9;
    for (;;) {
      const d = walk(L, x, z, speed, null, stop);
      if (face != null && d < 1.2) L.face = face;
      if (d <= (stop || 0.25) + 0.06) { halt(L, face); return true; }
      if (L.stuck > 8) { halt(L); return false; }
      yield;
    }
  }
  // run a number 0..1 over so many seconds, his pose reading it
  function* ramp(L, secs, fn) { let k = 0; while (k < 1) { fn(k); yield; k += L.dt / secs; } fn(1); }
  function settled(n) { return !(CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(n)); }
  function* sit(n, L, seat) {
    L.speed = 0; L.face = null; unhold(L);
    if (!CBZ.rest || !CBZ.rest.sit(n, seat)) return false;
    L.keepSeat = false;
    for (let t = 0; t < 5; t += L.dt) { if (n.char.sitting && settled(n)) return true; if (!n._propSeat && t > 0.5) return false; yield; }
    return !!n.char.sitting;
  }
  function* rise(n, L) {
    if (!n._propSeat && !n.char.sitting) return;
    if (CBZ.rest) CBZ.rest.up(n);
    for (let t = 0; t < 3; t += L.dt) { yield; if (!n.char.sitting && settled(n)) return; }
  }
  function reach(n, x, z) {
    const N = CBZ.prisonNav;
    return !N || !N.canReach || N.canReach(n, x, z);
  }

  /* ---- A POOL of one small thing: one draw however many are out ----------- */
  const pools = [];
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _u = new V3(), _w = new V3(), _e = new THREE.Euler();
  const UP = V(0, 1, 0);
  function pool(geo, mat, n, o) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false; m.castShadow = !!(o && o.cast); m.receiveShadow = !(o && o.recv === false);
    m.userData.dynamic = true; m.userData.mover = true;
    const P = { mesh: m, n: n, used: 0, top: -1, dirty: true, out: new Uint8Array(n) };
    for (let i = 0; i < n; i++) m.setMatrixAt(i, _m.makeScale(0, 0, 0));
    root().add(m);
    m.visible = false;
    pools.push(P);
    return P;
  }
  function put(P, i, x, y, z, q, sx, sy, sz) {
    if (!P) return;
    _m.compose(_p.set(x, y, z), q, _s.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz));
    P.mesh.setMatrixAt(i, _m); P.dirty = true;
    if (!P.out[i]) { P.out[i] = 1; P.used++; }
  }
  function hide(P, i) { if (!P || !P.out[i]) return; P.out[i] = 0; P.used--; P.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); P.dirty = true; }
  function flush() { for (let i = 0; i < pools.length; i++) { const P = pools[i]; if (P.dirty) { P.dirty = false; P.mesh.instanceMatrix.needsUpdate = true; } P.mesh.visible = P.used > 0; } }
  // many boxes and cylinders as one geometry
  function fuse(list) {
    let nv = 0; const L = list.map((g) => { const f = g.index ? g.toNonIndexed() : g; nv += f.attributes.position.count; return f; });
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3); let o = 0;
    for (const f of L) { pos.set(f.attributes.position.array, o); nor.set(f.attributes.normal.array, o); o += f.attributes.position.array.length; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    return g;
  }
  const bx = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const mat = (c) => CBZ.cmat(c);
  function yawQ(yaw, pitch) { return _q.setFromEuler(_e.set(pitch || 0, yaw, 0, "YXZ")); }

  /* ============================================================
     CHOW
     ============================================================ */
  const LX = -27.05, RAIL = { x: -26.43, y: 0.892 }, MANX = -26.02, ZS = [10.7, 12.2, 13.7];
  const PILE = { x: LX - 0.08, y: 0.862, z: 9.3 }, HEAD = { x: -26.2, z: 9.3 };
  const DIRTY = { x: -23.4, y: 0.952, z: 21.3 }, NEST = 0.022, TOP = 0.79;
  // where the line stands: the tray cart, back to the wall, along it to the door side
  const SLOTS = [[HEAD.x, 9.3, -HALF], [-26.2, 8.45, 0], [-26.22, 7.65, 0], [-26.0, 6.9, -0.4], [-25.2, 6.74, -HALF]];
  for (let i = 0; i < 6; i++) SLOTS.push([-24.42 - 0.0 + i * 0.78, 6.74, -HALF]);
  // the tray's three compartments, in the eater's own frame (left +x, ahead +z)
  const COMP = [[-0.105, 0, 0.098, 0.142], [0.118, -0.078, 0.092, 0.066], [0.118, 0.078, 0.092, 0.066]];
  const MEAL = [[0x7a4a2a, 0xe6dcb8, 0x5f7f38], [0xb5552e, 0xe0c98a, 0x5f7f38]];
  const C = { trays: [], clean: [], dirty: [], line: [], at: [null, null, null], srv: [null, null, null], open: false, meal: 0, key: "", fed: 0, P: null, me: null };

  function trayGeo() {
    const W = 0.457, D = 0.356, L = [bx(0, 0, 0, W - 0.02, 0.006, D - 0.02)];
    for (const e of [-1, 1]) { L.push(bx(0, 0.010, e * (D / 2 - 0.008), W, 0.022, 0.016)); L.push(bx(e * (W / 2 - 0.008), 0.010, 0, 0.016, 0.022, D)); }
    L.push(bx(0.006, 0.008, 0, 0.012, 0.012, D - 0.02)); L.push(bx(0.118, 0.008, 0, 0.21, 0.012, 0.012));
    return fuse(L);
  }
  function build() {
    const P = C.P = {
      tray: pool(trayGeo(), mat(0xa8743f), 30, { cast: false }),
      food: [0, 1, 2].map((i) => pool(new THREE.SphereGeometry(1, 12, 5, 0, TAU, 0, HALF), mat(MEAL[0][i]), 31, {})),
      spoon: pool(fuse([bx(0, 0, 0.055, 0.008, 0.004, 0.11), new THREE.SphereGeometry(0.017, 8, 5).scale(0.8, 0.35, 1.2).translate(0, -0.002, -0.012)]), mat(0xc8ced4), 24, {}),
      ladle: pool(fuse([bx(0, 0.045, 0.17, 0.010, 0.010, 0.33), new THREE.SphereGeometry(0.042, 10, 6, 0, TAU, HALF, HALF).translate(0, 0.03, 0)]), mat(0xb8bec4), 3, {}),
    };
    P.spoonFree = []; for (let i = 0; i < P.spoon.n; i++) P.spoonFree.push(i);
    C.trays.length = 0; C.clean.length = 0; C.dirty.length = 0;
    for (let i = 0; i < 30; i++) C.trays.push({ i: i, st: "clean", x: 0, y: 0, z: 0, yaw: 0, pitch: 0, food: [0, 0, 0], vy: 0, who: null });
    for (let i = 0; i < 30; i++) (i < 26 ? C.clean : C.dirty).push(C.trays[i]);
    layStack(C.clean, PILE); layStack(C.dirty, DIRTY);
  }
  function layStack(S, at) { for (let i = 0; i < S.length; i++) { const t = S[i]; t.st = S === C.clean ? "clean" : "dirty"; t.x = at.x; t.y = at.y + i * NEST; t.z = at.z; t.yaw = S === C.dirty ? ((i * 7) % 5 - 2) * 0.03 : 0; t.pitch = 0; t.who = null; t.food[0] = t.food[1] = t.food[2] = 0; drawTray(t); } }
  function drawTray(t) {
    const P = C.P; if (!P) return;
    const q = yawQ(t.yaw, t.pitch);
    put(P.tray, t.i, t.x, t.y, t.z, q);
    for (let k = 0; k < 3; k++) {
      const f = t.food[k];
      if (f <= 0.02) { hide(P.food[k], t.i); continue; }
      const c = COMP[k], g = 0.45 + 0.55 * f;
      _u.set(c[0], 0.002, c[1]).applyQuaternion(q);
      put(P.food[k], t.i, t.x + _u.x, t.y + _u.y, t.z + _u.z, q, c[2] * g, 0.030 * (0.35 + 0.65 * f), c[3] * g);
    }
  }
  // the world point over one compartment
  function foodAt(t, k, out) { const c = COMP[k], s = Math.sin(t.yaw), co = Math.cos(t.yaw); return out.set(t.x + c[0] * co + c[1] * s, t.y + 0.012, t.z - c[0] * s + c[1] * co); }
  // a tray in a man's two hands: y off his floor, z ahead of him
  function inHands(n, t, y, z, k) {
    const g = n.group.position, r = n.group.rotation.y, x1 = g.x + Math.sin(r) * z, z1 = g.z + Math.cos(r) * z, y1 = (g.y || 0) + y;
    if (k == null || k >= 1) { t.x = x1; t.y = y1; t.z = z1; t.yaw = r; t.pitch = 0; } else blend(t, x1, y1, z1, r, k);
    drawTray(t);
  }
  function blend(t, x, y, z, yaw, k) {
    t.x = mix(t.x, x, k); t.y = mix(t.y, y, k); t.z = mix(t.z, z, k);
    let d = (yaw - t.yaw) % Math.PI; if (d > HALF) d -= Math.PI; if (d < -HALF) d += Math.PI;      // (either way round is the same tray)
    t.yaw += d * k; t.pitch *= 1 - k;
  }
  // the tray pose's numbers off where the tray really is
  function aimTray(n, B, t) {
    const g = n.group.position, r = n.group.rotation.y, dx = t.x - g.x, dz = t.z - g.z, c = Math.cos(r), s = Math.sin(r);
    B.p.x = dx * c - dz * s; B.p.z = dx * s + dz * c; B.p.y = t.y - (g.y || 0);
  }
  function dropTray(t) { t.st = "fall"; t.vy = 0; t.who = null; }
  function falling(dt) {
    for (let i = 0; i < C.trays.length; i++) {
      const t = C.trays[i]; if (t.st !== "fall") continue;
      t.vy -= 9.8 * dt; t.y += t.vy * dt; t.pitch = Math.min(0.5, t.pitch + dt * 2.2);
      if (t.y <= 0.02) { t.y = 0.02; t.pitch = 0; t.st = "floor"; t.food[0] *= 0.5; t.food[1] = t.food[2] = 0; sfx("metal_hit", t.x, t.z, { y: 0.1, ref: 6, volume: 0.5, pitch: 0.8 }); sfx("glass", t.x, t.z, { y: 0.1, ref: 5, volume: 0.25, pitch: 0.7 }); }
      drawTray(t);
    }
  }
  /* THE TRAYS ARE ONE LOT. When it goes off in here (systems/prisonriotkit.js)
     these are what is thrown: the top one of a pile, or one that lies about, is
     taken off the meal's books (lend), is wherever the thrower says it is (at),
     and ends on the floor (lie) or back on the used pile (stack). */
  const bank = {
    used: DIRTY,
    near: function (x, z, r, floor) {
      let best = null, bd = r; if (!C.P) return null;
      const look = function (t) { if (!t || t.who) return; const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; best = t; } };
      if (!floor) { look(C.clean[C.clean.length - 1]); look(C.dirty[C.dirty.length - 1]); }
      for (const t of C.trays) if (t.st === "floor" || !floor && t.st === "table") look(t);
      return best;
    },
    loose: function () { let k = 0; for (const t of C.trays) if (t.st === "floor") k++; return k; },
    lend: function (t, who) {
      if (t.who) return null;
      for (const S of [C.clean, C.dirty]) if (S.indexOf(t) >= 0) t = S.pop();                          // (always the top one)
      t.who = who; t.st = "lent"; t.food[0] = t.food[1] = t.food[2] = 0; drawTray(t); return t;
    },
    at: function (t, p, q) { t.x = p.x; t.y = p.y; t.z = p.z; if (C.P) put(C.P.tray, t.i, p.x, p.y, p.z, q); },
    lie: function (t, yaw) { t.who = null; t.st = "floor"; t.yaw = yaw; t.pitch = 0; drawTray(t); },
    stack: function (t) { t.who = null; t.st = "dirty"; t.x = DIRTY.x; t.z = DIRTY.z; t.y = DIRTY.y + C.dirty.length * NEST; t.yaw = (rnd() - 0.5) * 0.1; t.pitch = 0; C.dirty.push(t); drawTray(t); },
  };
  function spoonOut() { return C.P.spoonFree.length ? C.P.spoonFree.pop() : -1; }
  function spoonBack(i) { if (i >= 0 && C.P) { hide(C.P.spoon, i); C.P.spoonFree.push(i); } }
  // a tool drawn from the fist to the bowl of it
  function drawTool(P, i, fist, bowl) {
    _w.copy(fist).sub(bowl); const l = _w.length() || 1; _w.multiplyScalar(1 / l);
    _q2.setFromUnitVectors(_u.set(0, 0, 1), _w);
    put(P, i, bowl.x, bowl.y, bowl.z, _q2);
  }

  /* ONE MAN'S MEAL */
  function* meal(n, L) {
    let t = null, spoon = -1, B = null;
    const LP = pose();
    const inLine = () => C.line.indexOf(n);
    n._ate = C.meal;
    try {
      C.line.push(n);
      if (n._propSeat) yield* rise(n, L);
      let said = 0;
      for (;;) {
        const i = inLine(), q = SLOTS[Math.min(i, SLOTS.length - 1)];
        const d = walk(L, q[0], q[1], i < 2 ? 0.95 : 1.35, null, 0.12);
        if (d < 1.0) L.face = q[2];
        if (i === 0 && d < 0.2 && !C.at[0]) { if (!C.clean.length) return; break; }
        if (!C.open && d > 2.5) { n._ate = 0; return; }             // the shutter is down before he got near it
        if (!C.open && clock() > C.shutAt + 9) { n._ate = 0; return; }
        if (L.stuck > 30) { n._ate = 0; return; }
        if (i > 3 && d < 0.3 && !said && trait(n, 11) > 0.72 && clock() - L.t0 > 14) { said = 1; say(n, pick(["Move it up.", "Come on, I'm starving.", "What's the hold up?"])); }
        yield;
      }
      // a tray off the top of the pile, both hands
      hold(L, HEAD.x, HEAD.z, -HALF);
      B = LP.play(n, "reach"); B.p.both = true; B.p.w = 0.15; B.p.at = V(PILE.x + 0.06, PILE.y + C.clean.length * NEST, PILE.z);
      yield* ramp(L, 0.42, (k) => { B.p.k = k; });
      t = C.clean.pop(); if (!t) return;
      t.who = n; t.st = "hand";
      sfx("click", t.x, t.z, { y: 1, ref: 3.5, volume: 0.35, pitch: 0.7 });
      B = LP.play(n, "tray");
      C.at[0] = n; C.line.splice(inLine(), 1);
      let lift = 0;
      L.late = (dt) => { lift = Math.min(1, lift + dt * 2.2); blend(t, RAIL.x, mix(RAIL.y + 0.12, RAIL.y, sm(lift * 1.6 - 0.6)), n.group.position.z, -HALF, Math.min(1, dt * 9)); drawTray(t); aimTray(n, B, t); };
      yield 0.45;
      t.st = "rail";
      // along the rail: a pan at a time, and nobody passes
      for (let s = 0; s < 3; s++) {
        if (s > 0) { while (C.at[s]) yield; C.at[s] = n; }
        B.p.walk = true; L.best = 1e9; L.tx = 1e9;
        while (walk(L, MANX, ZS[s], 0.85, -HALF, 0.05) > 0.13 && L.stuck < 4) { if (s > 0 && C.at[s - 1] === n && Math.abs(n.group.position.z - ZS[s - 1]) > 0.55) C.at[s - 1] = null; yield; }
        if (s > 0 && C.at[s - 1] === n) C.at[s - 1] = null;
        hold(L, MANX, ZS[s], -HALF); B.p.walk = false;
        const sv = C.srv[s];
        if (sv && sv.ready) {
          const q = sv.q = { t: t, slot: s };
          B.p.look = 0.05;
          for (let w = 0; w < 3 && t.food[s] <= 0; w += L.dt) yield;
          B.p.look = 0.2;
          if (sv.q === q) sv.q = null;
          yield 0.15 + rnd() * 0.25;
        }
      }
      if (!t.food[0] && !t.food[1] && !t.food[2]) { halt(L); }
      C.fed++;
      // off the rail and up to his chest
      t.st = "hand"; lift = 0; unhold(L); B.p.walk = true; delete B.p.look;
      L.late = (dt) => { lift = Math.min(1, lift + dt * 1.9); inHands(n, t, mix(RAIL.y, LP.TRAY.y, sm(lift)), LP.TRAY.z, lift < 1 ? Math.min(1, dt * 11) : 1); aimTray(n, B, t); };
      walk(L, MANX + 0.25, ZS[2] + 0.7, 0.7, null, 0.2);
      yield 0.35; C.at[2] = null;
      // his stool at his car's table
      const PC = CBZ.prisonCars;
      let seat = PC && PC.mealSeat ? PC.mealSeat(n) : null;
      if (!seat) seat = anyStool(n);
      let ate = false;
      if (seat) {
        L.seat = seat; seat._carFor = n;
        const ap = CBZ.rest.approach(seat);
        const got = yield* go(L, ap.x, ap.z, 1.12, null, 0.3);
        if (got && !seat.occupant) {
          // set down on the table as he gets a leg over the stool
          const sx = seat.x + Math.sin(seat.face) * 0.43, sz = seat.z + Math.cos(seat.face) * 0.43;
          let dn = 0;
          L.late = (dt) => { dn = Math.min(1, dn + dt * 1.1); blend(t, sx, TOP + 0.012 + 0.16 * Math.sin(Math.PI * Math.min(1, dn * 1.15)) * (1 - dn), sz, seat.face, Math.min(1, dt * (3 + 9 * dn))); drawTray(t); aimTray(n, B, t); if (dn > 0.8 && !L.thud) { L.thud = 1; sfx("thud", t.x, t.z, { y: 0.8, ref: 3, volume: 0.25, pitch: 1.5 }); } };
          B.p.walk = false;
          const sat = yield* sit(n, L, seat);
          if (sat) { L.late = null; t.st = "table"; t.x = sx; t.z = sz; t.y = TOP + 0.012; t.yaw = seat.face; drawTray(t); yield* eat(n, L, t, seat, (i) => { spoon = i; }); ate = true; spoonBack(spoon); spoon = -1; }
        }
      }
      // up with it, what is left in the bin, the tray on the pile
      if (n._propSeat || n.char.sitting) {
        B = LP.play(n, "tray"); aimTray(n, B, t); t.st = "hand"; let up = 0;
        L.late = (dt) => { up = Math.min(1, up + dt * 0.9); if (up > 0.25) inHands(n, t, LP.TRAY.y, LP.TRAY.z, up < 1 ? Math.min(1, dt * 7) : 1); aimTray(n, B, t); };
        yield* rise(n, L);
      } else { B = LP.play(n, "tray"); let up = 0; L.late = (dt) => { up += dt; inHands(n, t, LP.TRAY.y, LP.TRAY.z, up < 0.8 ? Math.min(1, dt * 9) : 1); aimTray(n, B, t); }; }
      B.p.walk = true;
      if (seat && seat._carFor === n) { seat._carFor = null; L.seat = null; }
      const M = CBZ.prisonMess, bin = M && M.bin ? M.bin.position : { x: -26, z: 20.9 };
      if (yield* go(L, bin.x + 0.25, bin.z - 0.72, 1.15, 0, 0.16)) {
        hold(L, bin.x + 0.1, bin.z - 0.66, 0);
        B = LP.play(n, "scrape"); let knocked = 0;
        L.late = () => { if (B.p.y != null) { inHands(n, t, B.p.y, B.p.z); t.pitch = B.p.tilt; drawTray(t); } };
        yield* ramp(L, 1.35, (k) => { B.p.k = k; if (k > 0.42 + knocked * 0.2 && knocked < 2) { knocked++; for (let j = 0; j < 3; j++) t.food[j] *= knocked > 1 ? 0 : 0.4; sfx("metal_hit", t.x, t.z, { y: 1, ref: 4, volume: 0.35, pitch: 0.75 }); } });
        B = LP.play(n, "tray"); B.p.walk = true; L.late = () => { inHands(n, t, LP.TRAY.y, LP.TRAY.z); aimTray(n, B, t); };
      }
      if (yield* go(L, DIRTY.x, 20.52, 1.1, 0, 0.14)) {
        hold(L, DIRTY.x, 20.5, 0); B.p.walk = false; B.p.lean = 0.22;
        const top = DIRTY.y + C.dirty.length * NEST; let dn = 0;
        L.late = (dt) => { dn = Math.min(1, dn + dt * 2); blend(t, DIRTY.x, top + 0.10 * (1 - dn), DIRTY.z, 0, Math.min(1, dt * 10)); drawTray(t); aimTray(n, B, t); };
        yield 0.55;
        L.late = null; t.food[0] = t.food[1] = t.food[2] = 0; t.x = DIRTY.x; t.z = DIRTY.z; t.y = DIRTY.y + C.dirty.length * NEST; t.pitch = 0; t.yaw = (rnd() - 0.5) * 0.1; t.st = "dirty"; t.who = null;
        C.dirty.push(t); drawTray(t); t = null;
        sfx("glass", DIRTY.x, DIRTY.z, { y: 1, ref: 3.5, volume: 0.22, pitch: 0.6 });
        yield 0.2;
      }
      if (ate && n.char) n._fed = clock();
    } finally {
      const i = inLine(); if (i >= 0) C.line.splice(i, 1);
      for (let s = 0; s < 3; s++) if (C.at[s] === n) C.at[s] = null;
      if (L.seat && L.seat._carFor === n) L.seat._carFor = null;
      spoonBack(spoon);
      if (t) { if (t.st === "table") t.who = null; else dropTray(t); }
    }
  }
  function anyStool(n) {
    const R = CBZ.prisonRestSeats, PC = CBZ.prisonCars; if (!R) return null;
    let best = null, bd = 1e9; const p = n.group.position;
    for (const s of R.mess) { if (s.occupant || s._carFor || (PC && !PC.maySit(n, s))) continue; const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  /* Nine spoonfuls and what goes between them: he eats what he likes first,
     he looks up and talks if he is that sort and there is somebody across from
     him, and a man who eats alone eats fast with his head down. */
  function* eat(n, L, t, seat, gotSpoon) {
    const LP = pose(), soc = trait(n, 3), pace = mix(1.35, 0.95, trait(n, 7)), fussy = trait(n, 5) > 0.7 ? 0.34 : 0;
    const B = LP.play(n, "eat"), sp = spoonOut(); gotSpoon(sp);
    const g = n.group.position, dist = 0.43;
    B.p.ty = TOP - (g.y || 0); B.p.tz = dist; B.p.food = V(0, 0, 0); foodAt(t, 0, B.p.food); B.p.k = 0;
    B.after = (b) => { if (sp >= 0 && b.p.bowl && b.hands.r.w > 0.5) drawTool(C.P.spoon, sp, b.hands.r.p, b.p.bowl); };
    const like = trait(n, 9);
    try {
      yield 0.25;
      for (let bite = 0; bite < 14; bite++) {
        let c = -1, bw = 0;
        for (let j = 0; j < 3; j++) { const left = t.food[j] - (j === 2 ? fussy : 0), w = left * (j === (like * 3 | 0) ? 1.7 : 1) + rnd() * 0.15; if (left > 0.05 && w > bw) { bw = w; c = j; } }
        if (c < 0) break;
        let took = false;
        foodAt(t, c, _w); const fx = B.p.food.x, fz = B.p.food.z, tx = _w.x, tz = _w.z, ty = _w.y;
        for (let k = 0; k < 1; k += L.dt / (1.75 / pace)) {
          B.p.k = k; const m = Math.min(1, k * 7); B.p.food.set(mix(fx, tx, m), ty, mix(fz, tz, m));
          if (!took && k > 0.3) { took = true; t.food[c] = Math.max(0, t.food[c] - 0.335); drawTray(t); if (rnd() < 0.4) sfx("click", t.x, t.z, { y: 0.9, ref: 2.2, volume: 0.18, pitch: 1.5 }); }
          yield;
        }
        if (C.shutAt && clock() > C.shutAt + 26) break;                       // the officers are clearing the hall
        if (rnd() < soc * 0.42) {
          const s = rnd() < 0.5 ? -1 : 1, hold = 0.8 + rnd() * 1.8; B.p.k = 0.95; B.p.up = 1;
          for (let q = 0; q < hold; q += L.dt) { B.p.lookY = s * 0.55 * sm(Math.min(q * 4, (hold - q) * 4)); yield; }
          B.p.up = 0; B.p.lookY = 0;
          if (rnd() < 0.14) say(n, pick(["What is this, anyway?", "Pass the salt.", "Tastes like the tray.", "Beats yesterday's.", "You gonna eat that?"]));
        } else if (rnd() < 0.3) yield 0.25 + rnd() * 0.5;
      }
      yield 0.3;
    } finally { B.after = null; }
  }
  /* THE MEN BEHIND THE COUNTER: three of the kitchen detail, a ladle each */
  const SRVX = -27.68;
  function* serve(n, L, s) {
    const LP = pose(), me = C.srv[s] = { n: n, q: null, ready: false, wait: 0 };
    n._ate = C.meal;
    try {
      if (!(yield* go(L, SRVX, ZS[s], 1.4, HALF, 0.18))) return;
      hold(L, SRVX, ZS[s], HALF); yield 0.2;
      const B = LP.play(n, "serve"); B.p.k = 0; B.p.pan = V(LX + 0.02, 0.935, ZS[s] - 0.2); B.p.tray = V(RAIL.x, RAIL.y, ZS[s]);
      B.after = (b) => { if (b.p.bowl && b.hands.r.w > 0.5) { drawTool(C.P.ladle, s, b.hands.r.p, b.p.bowl); if (b.p.full) put(C.P.food[s], 30, b.p.bowl.x, b.p.bowl.y + 0.028, b.p.bowl.z, _q.identity(), 0.036, 0.02, 0.036); else hide(C.P.food[s], 30); } };
      me.ready = true;
      let idle = 0;
      while (C.open || C.line.length || C.at[0] || C.at[1] || C.at[2] || (C.me && !C.me.done)) {
        const q = me.q;
        if (!q) { idle += L.dt; B.p.k = 0; B.p.turn = Math.sin(clock() * 0.6 + s * 2) * 0.25; if (!C.open && idle > 12) break; yield; continue; }
        idle = 0; let gave = false; B.p.turn = 0;
        for (let k = 0; k < 1; k += L.dt / 1.2) {
          B.p.k = k; if (q.t.st === "rail") foodAt(q.t, q.slot, B.p.tray);
          if (!gave && k > 0.66) { gave = true; if (q.t.st === "rail") { q.t.food[q.slot] = 1; drawTray(q.t); sfx("land", q.t.x, q.t.z, { y: 0.9, ref: 2.6, volume: 0.22, pitch: 1.7 }); } }
          yield;
        }
        if (me.q === q) me.q = null;
      }
      B.after = null;
    } finally { C.srv[s] = null; if (C.P) { hide(C.P.ladle, s); hide(C.P.food[s], 30); } }
  }
  const kitchen = [];
  function detail() {
    // the same three men every day, off who they are; a man down is replaced
    for (let i = kitchen.length - 1; i >= 0; i--) if (!kitchen[i] || kitchen[i].dead || kitchen[i].escaped || (CBZ.npcs || []).indexOf(kitchen[i]) < 0) kitchen.splice(i, 1);
    if (kitchen.length < 3) {
      const list = (CBZ.npcs || []).filter((n) => free(n) && n.gang < 0 && kitchen.indexOf(n) < 0 && !n.isLeader && reach(n, SRVX, ZS[1]));
      list.sort((a, b) => score(a) - score(b));
      while (kitchen.length < 3 && list.length) kitchen.push(list.shift());
    }
    function score(n) { return Math.hypot(n.group.position.x + 24, n.group.position.z - 14) / 40 + trait(n, 21) * 0.8; }
  }
  let chowT = 0;
  function chowOpen() {
    const S = sched(); if (!S) return false;
    const id = S.id();
    if (id === "mess" || id === "supper") return S.until() > 14;
    const nx = S.next && S.next();
    return !!(nx && (nx.id === "mess" || nx.id === "supper") && S.until() < 17);
  }
  function chowKey() { const S = sched(), id = S.id(); return id === "yard" || id === "mess" ? "noon" : "evening"; }
  function chowTick(dt) {
    if (!C.P) return;
    falling(dt);
    const was = C.open; C.open = chowOpen();
    if (C.open && !was) {
      const key = chowKey();
      if (key !== C.key) {
        // a new meal: the scullery has washed the pile, the pans are full
        C.key = key; C.meal++; C.fed = 0;
        for (const t of C.trays) if (t.st !== "clean" && !t.who) { const i = C.dirty.indexOf(t); if (i >= 0) C.dirty.splice(i, 1); if (C.clean.length < 26) C.clean.push(t); else C.dirty.push(t); }
        layStack(C.clean, PILE); layStack(C.dirty, DIRTY);
        const m = MEAL[C.meal % 2]; for (let k = 0; k < 3; k++) C.P.food[k].mesh.material = mat(m[k]);
      }
      detail();
    }
    if (!C.open && was) C.shutAt = clock();
    if (C.open) C.shutAt = 0;
    chowT -= dt;
    if (chowT > 0 || !C.open) return;
    chowT = 0.45;
    detail();
    for (let s = 0; s < 3; s++) if (!C.srv[s] && kitchen[s] && !kitchen[s]._life && free(kitchen[s])) { start(kitchen[s], "serve", serve, s); return; }
    // the line fills from whoever is nearest it and has not eaten
    if (C.line.length >= 9 || C.line.length >= C.clean.length) return;
    let best = null, bd = 1e9;
    for (const n of CBZ.npcs || []) {
      if (!hungry(n) || kitchen.indexOf(n) >= 0) continue;
      const p = n.group.position, d = Math.hypot(p.x - HEAD.x, p.z - 6.7) + (n._propSeat ? 3 : 0);
      if (d < bd) { bd = d; best = n; }
    }
    if (best && bd < 75) join(best);
  }
  function hungry(n) { return free(n) && n._ate !== C.meal && !(n._noRoute > clock()) && trait(n, 51) <= 0.9; }
  function join(n) {
    if (!reach(n, SLOTS[6][0], SLOTS[6][1])) { n._noRoute = clock() + 60; return false; }
    return start(n, "chow", meal);
  }
  // his car sends him to chow (systems/prisoncars.js errand): into the line if there is room in it
  function chow(n) {
    if (n._life) return true;
    if (!C.P || !C.open || !hungry(n) || C.line.length >= 9 || C.line.length >= C.clean.length) return false;
    return join(n);
  }

  /* ---- YOUR TRAY ----------------------------------------------------------- */
  const IN = (p) => p.x > -29 && p.x < -18.6 && p.z > 6 && p.z < 22;
  function meTick(dt) {
    const P = CBZ.player, g = CBZ.game;
    if (!P || !P.pos || !C.P) return;
    const p = P.pos, PR = CBZ.prisonPrompt;
    let M = C.me;
    if (!M) {
      if (!C.open && !(C.srv[0] && C.srv[0].ready)) return;
      if (g.role === "cop" || P.dead || P._propSeat || !C.clean.length || C.ateMe === C.meal || !PR) return;
      if (Math.hypot(p.x - HEAD.x, p.z - HEAD.z) < 1.35 && p.x > -26.8) PR("chow-tray", "@prisonTakeTray", "Take tray", { at: { x: PILE.x, y: 1.3, z: PILE.z }, bind: true });
      return;
    }
    const t = M.t, ch = CBZ.playerChar, r = ch && ch.group ? ch.group.rotation.y : 0;
    M.t0 += dt;
    if (P.dead || (P.ko || 0) > 0 || g.role === "cop" || !IN(p) || (CBZ.playerDowned && CBZ.playerDowned())) { dropMine(); return; }
    const seat = P._propSeat;
    if (seat && ch && ch.sitting) {
      const sx = seat.x + Math.sin(seat.face) * 0.43, sz = seat.z + Math.cos(seat.face) * 0.43;
      if (M.st !== "table") { M.st = "table"; t.st = "table"; }
      blend(t, sx, TOP + 0.012, sz, seat.face, Math.min(1, dt * 8)); drawTray(t);
      const left = t.food[0] + t.food[1] + t.food[2];
      if (M.eating) { eatMine(dt, M, t, left); return; }
      if (left > 0.05 && PR) PR("chow-eat", "@prisonEatTray", "Eat", { at: { x: sx, y: 0.95, z: sz }, bind: true });
      return;
    }
    if (M.eating) stopEating(M);
    // on the rail while you stand at it, up in your hands when you step off
    const onRail = p.x < -25.35 && p.z > 9.0 && p.z < 17.4;
    if (onRail) {
      t.st = "rail"; blend(t, RAIL.x, RAIL.y, p.z, -HALF, Math.min(1, dt * 9)); drawTray(t);
      for (let s = 0; s < 3; s++) {
        const sv = C.srv[s];
        if (sv && sv.ready && !sv.q && !t.food[s] && Math.abs(p.z - ZS[s]) < 0.5 && !(C.at[s] && Math.abs(C.at[s].group.position.z - ZS[s]) < 0.4)) sv.q = { t: t, slot: s };
      }
    } else {
      t.st = "hand"; M.st = "hand";
      const y = 0.98, z = 0.44;
      blend(t, p.x + Math.sin(r) * z, (p.y || 0) + y, p.z + Math.cos(r) * z, r, Math.min(1, dt * 22)); drawTray(t);
    }
    if (ch && pose() && !(CBZ.fpsActive && CBZ.fpsActive())) {
      const B = pose().play(meBody(), "tray"); if (B) { B.p.walk = true; aimTray(meBody(), B, t); }
    } else if (pose()) pose().stop(meBody());
    if (PR && p.z > 19.4 && Math.abs(p.x - DIRTY.x) < 1.5) PR("chow-back", "@prisonReturnTray", "Return tray", { at: { x: DIRTY.x, y: 1.15, z: DIRTY.z }, bind: true });
    if (P.sprint && M.t0 > 0.8 && !onRail && rnd() < dt * 0.6) for (let k = 0; k < 3; k++) if (t.food[k] > 0) { t.food[k] = Math.max(0, t.food[k] - 0.34); break; }   // run with it and you wear it
  }
  // the player as the pose layer wants a body
  const _me = { char: null, get group() { return CBZ.playerChar.group; }, get dead() { return !!CBZ.player.dead; }, get ko() { return CBZ.player.ko || 0; } };
  function meBody() { _me.char = CBZ.playerChar; return _me; }
  CBZ.prisonTakeTray = function () {
    if (C.me || !C.clean.length || !C.P) return;
    const t = C.clean.pop(); t.who = CBZ.player; t.st = "hand";
    C.me = { t: t, t0: 0, st: "hand", eating: false, k: 0 }; C.ateMe = C.meal;
    if (CBZ.sfx) CBZ.sfx("click");
    // there was a line
    const first = C.line[0], q = first && first.group.position;
    if (first && C.line.length > 1 && Math.hypot(q.x - HEAD.x, q.z - HEAD.z) < 2.2) {
      if (CBZ.prisonSay) CBZ.prisonSay(first, pick(["Line starts back there.", "There's a line.", "You see us standing here?"]), { secs: 2.2, force: true });
      if (CBZ.npcStare) CBZ.npcStare(first, 2.5, CBZ.player.pos);
      if (CBZ.addGangStanding && first.yardCar >= 0) CBZ.addGangStanding(first.yardCar, -2);
    }
  };
  CBZ.prisonEatTray = function () { const M = C.me; if (M && M.st === "table") { M.eating = true; M.k = 0; M.sp = spoonOut(); } };
  CBZ.prisonReturnTray = function () {
    const M = C.me; if (!M) return;
    const t = M.t; t.food[0] = t.food[1] = t.food[2] = 0; t.x = DIRTY.x; t.z = DIRTY.z; t.y = DIRTY.y + C.dirty.length * NEST; t.yaw = 0; t.pitch = 0; t.st = "dirty"; t.who = null;
    C.dirty.push(t); drawTray(t); C.me = null; if (pose()) pose().stop(meBody());
    if (CBZ.sfx) CBZ.sfx("thud");
  };
  function stopEating(M) { M.eating = false; spoonBack(M.sp); M.sp = -1; if (pose()) pose().stop(meBody()); }
  function eatMine(dt, M, t, left) {
    if (left <= 0.05) { stopEating(M); return; }
    const c = t.food[0] > 0.05 ? 0 : t.food[1] > 0.05 ? 1 : 2, ch = CBZ.playerChar;
    M.k += dt / 1.3;
    if (pose() && ch) {
      const B = pose().play(meBody(), "eat"); B.p.ty = TOP - (ch.group.position.y || 0); B.p.k = M.k; if (!B.p.food) B.p.food = V(0, 0, 0); foodAt(t, c, B.p.food);
      B.after = (b) => { if (M.sp >= 0 && b.p.bowl) drawTool(C.P.spoon, M.sp, b.hands.r.p, b.p.bowl); };
    }
    if (M.k > 0.3 && !M.took) { M.took = true; t.food[c] = Math.max(0, t.food[c] - 0.335); drawTray(t); if (CBZ.sfx) CBZ.sfx("click"); if (CBZ.hunger && CBZ.hunger.feed) CBZ.hunger.feed(6); }
    if (M.k >= 1) { M.k = 0; M.took = false; }
  }
  function dropMine() { const M = C.me; if (!M) return; stopEating(M); if (M.st !== "table") dropTray(M.t); else M.t.who = null; C.me = null; if (pose()) pose().stop(meBody()); }

  /* ============================================================
     THE SPOTS: every other thing there is to do in here
     ============================================================ */
  const spots = [];
  // S: {kind, x, z, cap, men:[], when:{block:1}, like(n) -> 0..1 how much he wants it, run(n, L, S)}
  function spot(S) { S.men = []; S.cool = 0; spots.push(S); return S; }
  function* visit(n, L, S) {
    S.men.push(n); L.spot = S;
    try { yield* S.run(n, L, S); }
    finally {
      const i = S.men.indexOf(n); if (i >= 0) S.men.splice(i, 1);
      const b = n._bored || (n._bored = {}); b[S.kind] = clock() + 40 + trait(n, 31) * 70;
    }
  }
  let spotI = 0, spotT = 0;
  function spotTick(dt) {
    spotT -= dt; if (spotT > 0 || !spots.length) return;
    spotT = 0.22;
    const blk = blockId(), S = spots[spotI++ % spots.length], now = clock();
    if (!S.when[blk] || S.men.length >= S.cap || S.cool > now || (S.ok && !S.ok())) return;
    const U = sched() ? sched().until() : 99, nx = sched() && sched().next && sched().next();
    if (U < 14 && nx && nx.home !== null) return;                          // nearly time to go in
    let best = null, bs = 0.02;
    for (const n of CBZ.npcs || []) {
      if (!inmate(n) || n._life || !free(n) || n._propSeat) continue;
      if (n._noSpot && n._noSpot[S.kind] > now) continue;
      if (n._bored && n._bored[S.kind] > now) continue;
      const p = n.group.position, d = Math.hypot(p.x - S.x, p.z - S.z);
      if (d > (S.far || 34)) continue;
      const s = S.like(n) - d / (S.far || 34) * 0.55;
      if (s > bs) { bs = s; best = n; }
    }
    if (!best) { S.cool = now + 3; return; }
    if (!reach(best, S.ax != null ? S.ax : S.x, S.az != null ? S.az : S.z)) { (best._noSpot || (best._noSpot = {}))[S.kind] = now + 90; return; }
    start(best, S.kind, visit, S);
  }

  /* ---- DOMINOES: a real game on a real table ------------------------------- */
  const PIP = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];
  const BONES = []; for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) BONES.push([a, b]);
  let boneMat = null;
  function bonesMat() {
    if (boneMat) return boneMat;
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 512; const x = cv.getContext("2d");
    x.fillStyle = "#e9e4d4"; x.fillRect(0, 0, 512, 512);
    const W = 128, H = 64; x.fillStyle = "#1b1a18";
    BONES.forEach((d, i) => {
      const cx = (i % 4) * W, cy = ((i / 4) | 0) * H;
      x.fillRect(cx + 63, cy + 9, 2, 46);
      for (let h = 0; h < 2; h++) for (const p of PIP[d[h]]) { x.beginPath(); x.arc(cx + 32 + h * 64 + p[1] * 17, cy + 32 + p[0] * 17, 6.2, 0, TAU); x.fill(); }
    });
    const tx = new THREE.CanvasTexture(cv); tx.anisotropy = 4;
    return (boneMat = new THREE.MeshLambertMaterial({ map: tx }));
  }
  const BL = 0.054, BW = 0.027, BT = 0.0105;
  const boneBase = new THREE.BoxGeometry(BL, BT, BW);
  function boneMesh() {
    const n = 28, vc = 24, g = new THREE.BufferGeometry(), idx = [], uv = new Float32Array(n * vc * 2), bu = boneBase.attributes.uv.array, bi = boneBase.index.array;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < bi.length; k++) idx.push(bi[k] + i * vc);
      const cx = (i % 4) / 4, cy = 1 - (((i / 4) | 0) + 1) / 8;
      for (let k = 0; k < vc; k++) { const top = k >= 8 && k < 12; uv[(i * vc + k) * 2] = top ? cx + bu[k * 2] / 4 : 0.985; uv[(i * vc + k) * 2 + 1] = top ? cy + bu[k * 2 + 1] / 8 : 0.03; }
    }
    g.setIndex(idx); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * vc * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * vc * 3), 3));
    const m = new THREE.Mesh(g, bonesMat()); m.frustumCulled = false; m.userData.dynamic = true; m.userData.mover = true; m.receiveShadow = true;
    return m;
  }
  function setBone(T, i, x, y, z, q) {
    const P = T.mesh.geometry.attributes.position, N = T.mesh.geometry.attributes.normal, bp = boneBase.attributes.position.array, bn = boneBase.attributes.normal.array, o = i * 24;
    for (let k = 0; k < 24; k++) {
      _u.set(bp[k * 3], bp[k * 3 + 1], bp[k * 3 + 2]).applyQuaternion(q); P.setXYZ(o + k, x + _u.x, y + _u.y, z + _u.z);
      _u.set(bn[k * 3], bn[k * 3 + 1], bn[k * 3 + 2]).applyQuaternion(q); N.setXYZ(o + k, _u.x, _u.y, _u.z);
    }
    P.needsUpdate = N.needsUpdate = true;
    const b = T.at[i]; b.x = x; b.y = y; b.z = z; b.q.copy(q);
  }
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const _bx = new V3(), _by = new V3(), _bz = new V3();
  // a tile lying face up along dir d (its low half first when rev is false)
  function flatQ(d, rev) { const a = Math.atan2(-DIRS[d][1], DIRS[d][0]) + (rev ? Math.PI : 0); return _q2.setFromAxisAngle(UP, a); }
  function table(x, z, seats, y) {
    const T = { x: x, z: z, y: y, seats: seats, sat: seats.map(() => null), at: [], mesh: null, live: false, gen: null, wait: 0, dt: 0, play: seats.map(() => null) };
    for (let i = 0; i < 28; i++) T.at.push({ x: x, y: y, z: z, q: new THREE.Quaternion() });
    return T;
  }
  function seatedAt(T) { let c = 0; for (const s of T.sat) if (s && s.ok) c++; return c; }
  // where tile k of h sits in seat s's row, stood on end, its face to him
  function rackPos(T, s, k, of, q) {
    const S = T.seats[s], dx = T.x - S.x, dz = T.z - S.z, l = Math.hypot(dx, dz) || 1, ux = -dx / l, uz = -dz / l, side = (k - (of - 1) / 2) * (BW + 0.004);
    _bx.set(0, 1, 0); _by.set(ux, 0, uz); _bz.crossVectors(_bx, _by);
    q.setFromRotationMatrix(_m.makeBasis(_bx, _by, _bz));
    return _w.set(T.x + ux * 0.335 - uz * side, T.y + BL / 2, T.z + uz * 0.335 + ux * side);
  }
  function* game(T) {
    const q = new THREE.Quaternion();
    for (;;) {
      while (seatedAt(T) < 2) yield 0.4;
      for (let w = 0; w < 4 && seatedAt(T) < T.seats.length; w += 0.5) yield 0.5;
      if (seatedAt(T) < 2) continue;
      if (!T.mesh) { T.mesh = boneMesh(); root().add(T.mesh); }
      // WASH THE BONES: face down, everybody's palms in it
      const a0 = [], r0 = []; for (let i = 0; i < 28; i++) { a0[i] = i * 2.399 + rnd(); r0[i] = 0.05 + 0.20 * Math.sqrt((i + 0.5) / 28); }
      const flip = new THREE.Quaternion().setFromAxisAngle(_u.set(1, 0, 0), Math.PI);
      const washers = [0, 1, 2, 3].filter((s) => T.sat[s] && T.sat[s].ok).slice(0, 2);
      for (const s of washers) T.play[s] = { wash: 1 };
      let near = true;
      for (let t = 0; t < 2.4; t += T.dt) {
        near = close(T.x, T.z, 45);
        const f = sm(t * 2);
        if (near) for (let i = 0; i < 28; i++) {
          const a = a0[i] + t * (i % 2 ? 2.4 : -2.0) * (0.6 + r0[i] * 3), b = T.at[i], tx = T.x + Math.cos(a) * r0[i], tz = T.z + Math.sin(a) * r0[i];
          q.setFromAxisAngle(UP, a * 1.7).multiply(flip);
          setBone(T, i, mix(b.x, tx, f), mix(b.y, T.y + BT / 2, f), mix(b.z, tz, f), q);
        }
        if (t % 0.4 < T.dt) sfx("click", T.x, T.z, { y: T.y, ref: 3.2, volume: 0.2, pitch: 1.2 + rnd() * 0.5 });
        yield;
      }
      for (const s of washers) T.play[s] = null;
      // DRAW: seven each (a boneyard when there are two or three of them)
      const deck = BONES.map((_, i) => i); for (let i = 27; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, v = deck[i]; deck[i] = deck[j]; deck[j] = v; }
      const hands = [[], [], [], []], order = [0, 1, 2, 3].filter((s) => T.sat[s] && T.sat[s].ok);
      for (let k = 0; k < 7; k++) for (const s of order) hands[s].push(deck.pop());
      const rack = (s) => { for (let k = 0; k < hands[s].length; k++) { const p = rackPos(T, s, k, hands[s].length, q); setBone(T, hands[s][k], p.x, p.y, p.z, q); } };
      for (const s of order) { rack(s); sfx("click", T.x, T.z, { y: T.y, ref: 3, volume: 0.25, pitch: 1.4 }); yield 0.35; }
      // PLAY. Two open ends; the biggest double goes first.
      const E = [{ x: T.x, z: T.z, d: 0, v: -1, row: 0 }, { x: T.x, z: T.z, d: 2, v: -1, row: 0 }];
      let turn = 0, high = -1; for (let i = 0; i < order.length; i++) for (const b of hands[order[i]]) if (BONES[b][0] === BONES[b][1] && BONES[b][0] > high) { high = BONES[b][0]; turn = i; }
      let passes = 0, winner = -1, first = true;
      while (winner < 0 && passes < order.length) {
        const s = order[turn % order.length]; turn++;
        const M = T.sat[s];
        if (!M || !M.ok) {                                        // he got up in the middle of it: his bones go face down in the yard
          if (hands[s].length) { for (const b of hands[s]) { const p = T.at[b]; q.setFromAxisAngle(UP, rnd() * 6).multiply(flip); setBone(T, b, p.x, T.y + BT / 2, p.z, q); deck.push(b); } hands[s].length = 0; }
          passes++; if (seatedAt(T) < 2) break; continue;
        }
        // what can he play: the heaviest that fits, a double when he has it
        const n = M.n; let bi = -1, end = 0, bs = -1;
        const look = () => { bi = -1; bs = -1; hands[s].forEach((b, k) => { const d = BONES[b]; for (let e = 0; e < 2; e++) if (first || d[0] === E[e].v || d[1] === E[e].v) { const v = d[0] + d[1] + (d[0] === d[1] ? 7 : 0) + (first && d[0] === d[1] ? 40 : 0); if (v > bs) { bs = v; bi = k; end = e; } } }); };
        look();
        yield 0.35 + rnd() * (0.4 + trait(n, 41) * 1.5);
        while (bi < 0 && deck.length && T.sat[s] && T.sat[s].ok) {      // to the boneyard
          const b = deck.pop(), p = T.at[b]; T.play[s] = { from: V(p.x, T.y, p.z), to: V(T.x + (T.seats[s].x - T.x) * 0.42, T.y, T.z + (T.seats[s].z - T.z) * 0.42), k: 0, hard: 0.35 };
          const pl = T.play[s]; while (pl.k < 1) { pl.k += T.dt / 0.8; yield; }
          hands[s].push(b); rack(s); T.play[s] = null; look();
        }
        if (bi < 0) { passes++; M.nod = 0.5; sfx("thud", T.x, T.z, { y: T.y, ref: 3, volume: 0.25, pitch: 1.8 }); if (rnd() < 0.2) say(n, "Pass."); yield 0.5; M.nod = 0; continue; }
        if (!T.sat[s] || !T.sat[s].ok) continue;
        passes = 0;
        const b = hands[s][bi], d = BONES[b], e = E[end], dbl = d[0] === d[1], last = hands[s].length === 1;
        // where it goes: on along the row, or round the corner before the edge of the table
        let dir = e.d, len = dbl ? BW : BL, cx, cz, nx, nz; const u = DIRS[dir], gap = 0.0015;
        const px = e.x + u[0] * (len + gap) - T.x, pz = e.z + u[1] * (len + gap) - T.z;
        const corner = e.turned ? !dbl : (Math.abs(px) > 0.235 && u[0] !== 0 && !dbl);
        if (first) { cx = T.x; cz = T.z; }
        else if (corner) {
          let nd; if (u[0] !== 0) { nd = end === 0 ? 1 : 3; e.was = dir; e.turned = true; } else { nd = (e.was + 2) % 4; e.turned = false; }
          const v = DIRS[nd], bxx = e.x + u[0] * (BW / 2 + gap) - v[0] * BW / 2, bzz = e.z + u[1] * (BW / 2 + gap) - v[1] * BW / 2;
          dir = nd; len = BL; cx = bxx + v[0] * len / 2; cz = bzz + v[1] * len / 2; nx = bxx + v[0] * len; nz = bzz + v[1] * len;
        } else { cx = e.x + u[0] * (len / 2 + gap); cz = e.z + u[1] * (len / 2 + gap); nx = e.x + u[0] * (len + gap); nz = e.z + u[1] * (len + gap); }
        const rev = first ? false : d[0] !== e.v;
        if (dbl) q.copy(flatQ((dir + 1) % 4, false)); else q.copy(flatQ(dir, rev));
        const from = T.at[b], pl = T.play[s] = { from: V(from.x, T.y + BL * 0.6, from.z), to: V(cx, T.y + BT, cz), k: 0, hard: last ? 1.4 : 0.5 + trait(n, 43) * 0.6 };
        let slam = false; const q0 = from.q.clone(), qk = new THREE.Quaternion();
        hands[s].splice(bi, 1);
        while (pl.k < 1) {
          pl.k += T.dt / (last ? 1.0 : 1.25);
          if (pl.k > 0.2 && pl.k < 0.57) { const h = T.sat[s] && T.sat[s].B && T.sat[s].B.hands.r; if (h && h.w > 0.6) { qk.copy(q0).slerp(q, sm((pl.k - 0.26) / 0.22)); setBone(T, b, h.p.x, h.p.y - 0.012, h.p.z, qk); } }
          if (!slam && pl.k >= 0.57) { slam = true; setBone(T, b, cx, T.y + BT / 2, cz, q); sfx("hit", T.x, T.z, { y: T.y, ref: last ? 6 : 4, volume: 0.2 + 0.25 * pl.hard, pitch: 1.9 }); rack(s); }
          yield;
        }
        if (!slam) setBone(T, b, cx, T.y + BT / 2, cz, q);
        T.play[s] = null;
        if (first) { first = false; const h = dbl ? BW / 2 : BL / 2; E[0].x = T.x + h; E[1].x = T.x - h; E[0].v = d[1]; E[1].v = d[0]; }
        else { e.x = nx; e.z = nz; e.d = dir; e.v = dbl ? e.v : (rev ? d[0] : d[1]); }
        if (!hands[s].length) winner = s;
        yield 0.15;
      }
      if (winner < 0 && seatedAt(T) > 1) { let lo = 1e9; for (const s of order) { if (!T.sat[s] || !T.sat[s].ok) continue; let v = 0; for (const b of hands[s]) v += BONES[b][0] + BONES[b][1]; if (v < lo) { lo = v; winner = s; } } }
      if (winner >= 0 && T.sat[winner]) {
        // the ones left holding bones turn them over
        for (const s of order) if (s !== winner) for (const b of hands[s]) { const p = T.at[b]; q.copy(flatQ(0, false)); setBone(T, b, p.x, T.y + BT / 2, p.z, q); }
        const W = T.sat[winner]; W.n._bones = (W.n._bones || 0) + 1; W.cheer = 1;
        say(W.n, pick(["Domino.", "Count 'em.", "That's game.", "Next."]), 2);
        for (const s of order) if (s !== winner && T.sat[s]) T.sat[s].nod = 0.45;
        yield 2.2;
        W.cheer = 0; for (const M of T.sat) if (M) { M.nod = 0; M.games++; }
      }
      yield 0.8;
    }
  }
  function close(x, z, r) { const p = CBZ.player && CBZ.player.pos; return !p || (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < r * r; }
  const tables = [];
  function tableTick(dt) { for (const T of tables) { if (T.wait > 0) { T.wait -= dt; continue; } let any = false; for (const s of T.sat) if (s) any = true; if (!any) continue; T.dt = dt; const r = T.gen.next(); if (r.value > 0) T.wait = r.value; } }
  function* bones(n, L, S) {
    const T = S.T, PC = CBZ.prisonCars; let s = -1, me = null;
    try {
      for (let i = 0; i < T.seats.length; i++) if (!T.sat[i] && !T.seats[i].occupant && (!PC || PC.maySit(n, T.seats[i]))) { const d = Math.hypot(T.seats[i].x - n.group.position.x, T.seats[i].z - n.group.position.z); if (s < 0 || d < me) { me = d; s = i; } }
      if (s < 0) return;
      const seat = T.seats[s]; me = T.sat[s] = { n: n, ok: false, games: 0, nod: 0, cheer: 0, B: null }; seat._carFor = n; L.seat = seat;
      const ap = CBZ.rest.approach(seat);
      if (!(yield* go(L, ap.x, ap.z, 1.25, null, 0.35))) return;
      if (!(yield* sit(n, L, seat))) return;
      const B = me.B = pose().play(n, "play"); B.p.ty = T.y; B.p.seed = trait(n, 13); me.ok = true;
      const stay = 1 + trait(n, 33) * 3 | 0; let alone = 0;
      for (;;) {
        const pl = T.play[s];
        B.p.wash = pl && pl.wash ? Math.min(1, (B.p.wash || 0) + L.dt * 4) : Math.max(0, (B.p.wash || 0) - L.dt * 4);
        if (pl && pl.from) { B.p.k = pl.k; B.p.from = pl.from; B.p.to = pl.to; B.p.hard = pl.hard; } else { B.p.from = null; B.p.k = 1; }
        B.p.nod = me.nod * Math.abs(Math.sin(clock() * 5)) * 0.5 - me.cheer * 0.35;
        B.p.lookY = me.cheer ? Math.sin(clock() * 3) * 0.5 : Math.sin(clock() * 0.31 + s * 1.7) * 0.22;
        alone = seatedAt(T) < 2 ? alone + L.dt : 0;
        if (alone > 26 || me.games >= stay || !S.when[blockId()]) break;
        yield;
      }
      me.ok = false; pose().stop(n);
      yield* rise(n, L);
    } finally { if (s >= 0) { if (T.sat[s] === me) T.sat[s] = null; T.play[s] = null; if (T.seats[s]._carFor === n) T.seats[s]._carFor = null; } }
  }

  /* ---- THE PHONES ----------------------------------------------------------- */
  const phones = [];
  const CALL = {
    in: ["It's me.", "Hey. You there?", "Put your mother on."],
    ok: ["Yeah. Yeah, I know.", "Tell her I said it.", "What did the lawyer say?", "Did the money land?", "Next visit. I promise.", "I can hear the TV. What's on?"],
    bad: ["You said Tuesday.", "Don't you hang up on me.", "Who's that? Who is that?", "Eleven years. Eleven."],
    out: ["Love you too.", "Same time Thursday.", "They're cutting me off."],
  };
  function* call(n, L, S) {
    const F = S.F, LP = pose(); let mine = false, B = null;
    F.q.push(n);
    try {
      let t = 0;
      for (;;) {
        const i = F.q.indexOf(n), z = F.z + (i ? 0.45 + i * 0.85 : 0), d = walk(L, F.x + (i ? 0.12 * (i % 2 ? 1 : -1) : 0), z, 1.2, null, i ? 0.25 : 0.12);
        if (d < 1) L.face = Math.PI;
        if (i === 0 && d < 0.2) break;
        if (i === 1 && d < 0.5) { t += L.dt; if (t > 13 && !L.said) { L.said = 1; say(n, pick(["Man, wrap it up.", "People waiting.", "You writing a book?"])); } if (t > 26 + trait(n, 17) * 25) return; }
        if (L.stuck > 12 && i === 0) return;
        yield;
      }
      hold(L, F.x, F.z, Math.PI);
      B = LP.play(n, "phone"); B.p.at = V(F.hx, 1.4, F.hz); B.p.lean = F.lean; B.p.k = 0;
      B.after = (b) => {
        const h = b.hands.l; if (!mine) return;
        if (b.p.set && b.phone > 0 && CBZ.carry) {                       // up to his ear, and there
          if (!F.set.userData.hold) F.set.userData.hold = CBZ.carry.receiver(0.038, 0.25, 0.038, 0.0175);
          if (CBZ.carry.phone(n.char, "ear", { prop: F.set, side: "l" })) return;
        } else if (CBZ.carry) CBZ.carry.drop(n.char, F.set, { leave: true });
        if (F.set.parent !== root()) { root().add(F.set); F.set.scale.setScalar(1); }
        F.set.position.copy(h.p); F.set.quaternion.setFromAxisAngle(UP, Math.PI);
      };
      yield* ramp(L, 0.45, (k) => { B.p.k = k * 0.42; });
      mine = true; B.p.set = true; sfx("click", F.x, F.z, { y: 1.4, ref: 3, volume: 0.35, pitch: 0.8 });
      yield* ramp(L, 0.8, (k) => { B.p.k = 0.42 + 0.58 * k; });
      yield 1.4; say(n, pick(CALL.in), 1.6);
      const bad = rnd() < 0.18 + (1 - ((n.personality && n.personality.nerve) || 0.5)) * 0.12, len = 14 + trait(n, 19) * 18;
      for (let k = 0; k < len;) {
        const on = 1 + rnd() * 3, off = 0.8 + rnd() * 2.6, hot = bad && k > len * 0.45 ? 1 : 0;
        for (let q = 0; q < on; q += L.dt) { B.p.talk = sm(Math.min(q * 3, (on - q) * 3)) * (0.35 + 0.65 * hot); B.p.hot = hot * 0.7; yield; }
        if (rnd() < 0.3) say(n, pick(hot ? CALL.bad : CALL.ok), 1.8);
        for (let q = 0; q < off; q += L.dt) { B.p.talk = 0; yield; }
        k += on + off;
      }
      B.p.talk = 0; if (!bad && rnd() < 0.6) say(n, pick(CALL.out), 1.6);
      yield* ramp(L, bad ? 0.35 : 0.7, (k) => { B.p.k = 1 - 0.58 * k; });
      B.p.set = false; mine = false; home(F);
      sfx(bad ? "metal_hit" : "click", F.x, F.z, { y: 1.4, ref: bad ? 7 : 3, volume: bad ? 0.5 : 0.35, pitch: bad ? 1 : 0.8 });
      yield* ramp(L, 0.35, (k) => { B.p.k = 0.4 * (1 - k); });
      if (bad) { LP.stop(n); hold(L, F.x, F.z, Math.PI); yield 1.2; }
    } finally { const i = F.q.indexOf(n); if (i >= 0) F.q.splice(i, 1); if (B) B.after = null; if (mine) home(F); }
  }
  function home(F) { const w = CBZ.carry && CBZ.carry.who(F.set); if (w) CBZ.carry.drop(w, F.set, { leave: true }); if (F.set.parent !== root()) root().add(F.set); F.set.scale.setScalar(1); F.set.position.set(F.hx, 1.4, F.hz); F.set.quaternion.identity(); }

  /* ---- THE MOP --------------------------------------------------------------
     Out of the bucket, wrung, then long passes walking backwards down the lane,
     so nobody walks on what is done. What he has done is wet, and it dries. */
  const LANES = [[[-20.35, 8.0], [-20.35, 19.4]], [[-21.6, 19.0], [-26.2, 19.0]], [[-25.6, 9.6], [-25.6, 17.8]]];
  const wet = { P: null, list: [], i: 0 };
  function wetTick(dt) {
    if (!wet.P) return;
    for (let i = 0; i < wet.list.length; i++) {
      const w = wet.list[i]; if (!w || w.t <= 0) continue;
      w.t -= dt; const k = w.t > 0 ? Math.min(1, w.t / 14) : 0;
      if (w.t <= 0) { hide(wet.P, i); continue; }
      if (((w.t * 4) | 0) !== w.s) { w.s = (w.t * 4) | 0; put(wet.P, i, w.x, 0.0205 + (i % 7) * 0.0003, w.z, yawQ(w.a, 0), w.r * (0.35 + 0.65 * k), 1, w.r * 0.8 * (0.35 + 0.65 * k)); }
    }
  }
  function soak(x, z, a) {
    if (!wet.P) return;
    const i = wet.i++ % wet.P.n; wet.list[i] = { x: x, z: z, a: a, r: 0.30, t: 34, s: -1 };
  }
  function* mop(n, L, S) {
    const M = CBZ.prisonMess && CBZ.prisonMess.mop, LP = pose(); if (!M) return;
    let has = false, B = null;
    try {
      const at = () => M.bucket.position;
      if (!(yield* go(L, at().x, at().z - 0.75, 1.2, 0, 0.2))) return;
      hold(L, at().x, at().z - 0.62, 0);
      B = LP.play(n, "mop"); B.p.ph = 0; B.p.press = 1; has = true; M.held = true;
      const q = new THREE.Quaternion();
      B.after = (b) => {
        if (!b.p.head) return;
        LP.world(b, b.p.head.x, b.p.head.y, b.p.head.z, _u); LP.world(b, b.p.top.x, b.p.top.y, b.p.top.z, _w);
        M.mesh.position.copy(_u); _w.sub(_u).normalize(); q.setFromUnitVectors(UP, _w); M.mesh.quaternion.copy(q);
      };
      yield 0.4;
      for (let k = 0; k < 2.2; k += L.dt) { B.p.ph += L.dt * 7; if (((k / 0.9) | 0) !== L.w) { L.w = (k / 0.9) | 0; sfx("splash", at().x, at().z, { y: 0.4, ref: 3, volume: 0.25, pitch: 1.2 }); } yield; }
      const ln = LANES[(S.next = ((S.next || 0) + 1) % LANES.length)];
      const flip = Math.hypot(ln[0][0] - n.group.position.x, ln[0][1] - n.group.position.z) > Math.hypot(ln[1][0] - n.group.position.x, ln[1][1] - n.group.position.z), a = flip ? ln[1] : ln[0], b = flip ? ln[0] : ln[1];
      B.p.press = 0; B.p.walk = true;
      if (!(yield* go(L, a[0], a[1], 0.9, null, 0.3))) return;
      // backwards down it
      const yaw = Math.atan2(a[0] - b[0], a[1] - b[1]), len = Math.hypot(a[0] - b[0], a[1] - b[1]); let side = 0;
      for (let s = 0; s < len; s += L.dt * 0.24) {
        const f = s / len; walk(L, mix(a[0], b[0], f), mix(a[1], b[1], f), 0.45, yaw, 0.05); L.stuck = 0;
        B.p.ph += L.dt * 3.3; const sd = Math.cos(B.p.ph) > 0 ? 1 : -1;
        if (sd !== side) { side = sd; sfx("whoosh", n.group.position.x, n.group.position.z, { y: 0.2, ref: 2.5, volume: 0.12, pitch: 0.6 }); }
        const w = Math.floor(B.p.ph / 0.7); if (w !== L.pass) { L.pass = w; LP.world(B, B.p.head ? B.p.head.x : 0, 0, B.p.head ? B.p.head.z : 1, _u); soak(_u.x, _u.z, yaw); }
        yield;
      }
      yield* go(L, at().x, at().z - 0.75, 1.0, 0, 0.2);
    } finally { if (B) B.after = null; if (has) { M.held = false; M.home(); } }
  }

  /* ---- THE LAUNDRY: a cart, a washer, a load in his arms ------------------- */
  const LOAD = { P: null, busy: [0, 0, 0, 0] };
  const WASH = [90, 93.5, 97, 100.5];
  function* laundry(n, L, S) {
    const LP = pose(); let id = S.men.indexOf(n) % 2, B = null, out = false;
    const cart = CBZ.prisonCarts && CBZ.prisonCarts[id] ? CBZ.prisonCarts[id].position : (id ? { x: -29.5, z: 99 } : { x: -31, z: 92 });
    const draw = (y, z) => { const g = n.group.position, r = n.group.rotation.y; put(LOAD.P, id, g.x + Math.sin(r) * z, y, g.z + Math.cos(r) * z, yawQ(r, 0.1), 0.25, 0.17, 0.20); };
    try {
      for (let trip = 0; trip < 2 + trait(n, 23) * 2; trip++) {
        // out of the cart
        const cx = cart.x, cz = cart.z, w = id ? 3 - (trip % 2) : trip % 2;
        if (!(yield* go(L, cx - 0.95, cz, 1.25, HALF, 0.2))) return;
        B = LP.play(n, "reach"); B.p.both = true; B.p.low = 0.05; B.p.grip = "open"; B.p.at = V(cx - 0.32, 1.14, cz);
        yield* ramp(L, 0.7, (k) => { B.p.k = k; }); sfx("cloth", cx, cz, { y: 0.8, ref: 3.5, volume: 0.35 });
        out = true; yield* ramp(L, 0.6, (k) => { B.p.k = 1 - k; draw(mix(1.18, 1.1, sm(k)) + 0.1 * Math.sin(Math.PI * k), mix(0.62, 0.38, sm(k))); });
        B = LP.play(n, "load"); L.late = () => draw(1.12 - 0.02, 0.38);
        // into the drum
        if (!(yield* go(L, -39.0 + 0.62, WASH[w], 1.05, -HALF, 0.16))) return;
        hold(L, -38.72, WASH[w], -HALF); L.late = null;
        sfx("metal_hit", -39.5, WASH[w], { y: 1, ref: 4, volume: 0.3, pitch: 1.3 });
        yield* ramp(L, 0.6, (k) => { B.p.out = k; draw(mix(1.1, 0.98, k), mix(0.38, 0.86, k)); });
        out = false; hide(LOAD.P, id);
        yield* ramp(L, 0.35, (k) => { B.p.out = 1 - k; });
        B = LP.play(n, "reach"); B.p.at = V(-39.45, 1.25, WASH[w] + 0.3); yield* ramp(L, 0.3, (k) => { B.p.k = k; }); sfx("click", -39.5, WASH[w], { y: 1.2, ref: 3, volume: 0.4 });
        LOAD.busy[w] = clock() + 26; yield* ramp(L, 0.3, (k) => { B.p.k = 1 - k; });
        LP.stop(n); yield 0.8 + rnd() * 1.5;
      }
    } finally { if (out) hide(LOAD.P, id); }
  }
  function rumble(dt) { S0 -= dt; if (S0 > 0) return; S0 = 1.7; for (let i = 0; i < 4; i++) if (LOAD.busy[i] > clock()) sfx("rumble", -40, WASH[i], { y: 1, ref: 5, volume: 0.16, pitch: 1.5, cutoff: 30, gap: 0.4 }); }
  let S0 = 0;

  /* ---- THE LAP: round the yard, alone or with a man he gets on with -------- */
  const LAP = [[-16, 26], [-16, 47.5], [0, 48.5], [17, 47.5], [17.5, 30], [16.5, 6], [3.4, 3.6], [-11.5, 4.2]];
  function* lap(n, L, S) {
    // a pal already walking: fall in beside him
    let lead = null; for (const o of S.men) if (o !== n && !o._lapWith && trait(n, 3) > 0.4) { lead = o; break; }
    const pace = 1.15 + trait(n, 27) * 0.35;
    try {
      if (lead) {
        lead._lapWith = n; n._lapOf = lead;
        for (let t = 0; lead._life && lead._life.spot === S && t < 90; t += L.dt) {
          const p = lead.group.position, r = lead.group.rotation.y, tx = p.x + Math.cos(r) * 0.85 + Math.sin(r) * 0.35, tz = p.z - Math.sin(r) * 0.85 + Math.cos(r) * 0.35;
          const d = walk(L, tx, tz, 1.3, null, 0.15); L.speed = d > 3 ? 1.9 : d > 0.7 ? 1.55 : 1.25; L.stuck = 0; L.best = 1e9;
          if (rnd() < L.dt * 0.03) say(n, pick(["So I told him no.", "Twenty two months.", "Hearing's in March.", "He didn't say that.", "You believe that?"]));
          yield;
        }
        return;
      }
      let k = 0, bd = 1e9; LAP.forEach((q, i) => { const d = Math.hypot(q[0] - n.group.position.x, q[1] - n.group.position.z); if (d < bd) { bd = d; k = i; } });
      const way = trait(n, 29) > 0.3 ? 1 : -1, laps = 1 + trait(n, 37) * 1.5;
      for (let i = 0; i < LAP.length * laps; i++) {
        const q = LAP[(k + i * way + LAP.length * 40) % LAP.length]; L.best = 1e9; L.tx = 1e9;
        while (walk(L, q[0], q[1], pace, null, 0.3) > 1.6) { if (L.stuck > 6) break; yield; }
        if (!S.when[blockId()]) return;
      }
    } finally { if (lead && lead._lapWith === n) lead._lapWith = null; n._lapWith = n._lapOf = null; }
  }

  /* ---- ON HIS OWN PATCH: what the waved arms used to stand for ------------- */
  function raining() { const w = CBZ.weather; return !!(w && w.raining && w.kind !== "ash"); }
  // under the sky: either yard, less the rooms built into them and the shelter
  function outdoors(x, z) { return z > -7 && !(x < -18.8 && z > 5.8 && z < 22.2) && !(x < -23.5 && z > 57) && !(Math.abs(x + 12) < 4 && Math.abs(z - 36.5) < 2.4); }
  function* fidget(n, L, what) {
    const LP = pose(); let B;
    if (what === "stretch") { B = LP.play(n, "stretch"); yield* ramp(L, 6.5, (k) => { B.p.k = k; }); }
    else if (what === "shadow") {
      B = LP.play(n, "shadow"); const rounds = 3 + rnd() * 4 | 0;
      for (let i = 0; i < rounds; i++) { yield* ramp(L, 1.35, (k) => { B.p.k = k; }); B.p.k = 0; yield 0.3 + rnd() * 0.9; }
      if (trait(n, 61) < 0.5) { B = LP.play(n, "blown"); yield 3; }
    } else if (what === "pushup") yield* pushups(n, L);
    else if (what === "cold") { B = LP.play(n, "cold"); for (let t = 0; t < 7 + rnd() * 6; t += L.dt) { B.p.lookY = Math.sin(clock() * 0.7) * 0.3; yield; } }
    LP.stop(n); yield 0.35;
  }
  /* sets that get harder: the last ones slow, his body sags, he blows after */
  function* pushups(n, L) {
    const LP = pose(), p = n.group.position; hold(L, p.x, p.z, n.group.rotation.y);
    let B = LP.play(n, "pushup"); B.p.k = 0; B.p.down = 0;
    yield* ramp(L, 1.25, (k) => { B.p.down = k; });
    const max = 7 + trait(n, 61) * 14 | 0, want = Math.max(4, max - (rnd() * 4 | 0));
    for (let r = 0; r < want; r++) { const f = r / max; B.p.strain = f * f; yield* ramp(L, 0.85 + 1.1 * f * f * f, (k) => { B.p.k = Math.pow(Math.sin(Math.PI * k), 0.8); }); if (f > 0.8) yield 0.25; }
    B.p.k = 0; yield* ramp(L, 1.1, (k) => { B.p.down = 1 - k; });
    unhold(L);
    if (want / max > 0.75) { LP.play(n, "blown"); yield 2 + rnd() * 2; }
  }
  // entities/npc.js asks this when a man has nothing to do and somewhere to stand
  function idle(n) {
    if (!pose() || !free(n) || n._propSeat || !close(n.group.position.x, n.group.position.z, 60)) return false;
    const fitness = trait(n, 61), r = rnd();
    const p = n.group.position, out = outdoors(p.x, p.z);
    if (out && raining() && r < 0.7) return start(n, "idle", fidget, "cold");
    if (out && fitness > 0.62 && r < 0.4) return start(n, "idle", fidget, fitness > 0.8 && r < 0.2 ? "shadow" : "pushup");
    if (r < 0.75) return start(n, "idle", fidget, "stretch");
    return false;
  }

  /* ============================================================
     THE DAY
     ============================================================ */
  let ready = false, lastT = 0;
  function setup() {
    const R = CBZ.prisonRestSeats;
    if (!R || !R.mess.length || !pose() || !(CBZ.npcs && CBZ.npcs.length)) return false;
    pose().install();
    build();
    const DAY = { yard: 1, work: 1 };
    // the round tables in the north yard: four stools round one middle
    const used = new Set();
    for (const s of R.yard) {
      if (used.has(s) || s.kind !== "stool") continue;
      const near = R.yard.filter((o) => o.kind === "stool" && !used.has(o) && Math.hypot(o.x - s.x, o.z - s.z) < 1.6);
      if (near.length !== 4) continue;
      let x = 0, z = 0; for (const o of near) { used.add(o); x += o.x / 4; z += o.z / 4; }
      const T = table(x, z, near, 0.764); T.gen = game(T); tables.push(T);
      spot({ kind: "bones", x: x, z: z, ax: x + 1.6, az: z, cap: 4, when: DAY, far: 30, T: T, run: bones, like: (n) => { const PC = CBZ.prisonCars; for (let i = 0; i < 4; i++) if (!T.sat[i] && !T.seats[i].occupant && (!PC || PC.maySit(n, T.seats[i]))) return 0.25 + trait(n, 3) * 0.75 + (seatedAt(T) ? 0.2 : 0); return 0; } });
    }
    for (const F of CBZ.prisonPhones || []) { F.q = []; phones.push(F); spot({ kind: "phone", x: F.x, z: F.z, cap: 3, when: DAY, far: 32, F: F, run: call, like: (n) => { const PC = CBZ.prisonCars, c = PC ? PC.carOf(n) : -1; return c >= 0 && PC.CARS[c].phone === F.i ? 0.2 + trait(n, 19) * 0.7 - F.q.length * 0.18 : 0; } }); }
    if (CBZ.prisonMess && CBZ.prisonMess.mop) {
      const g = new THREE.CircleGeometry(1, 18).rotateX(-HALF);
      wet.P = pool(g, new THREE.MeshPhongMaterial({ color: 0x20262b, specular: 0xb8c4cc, shininess: 90, transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 64, {}); wet.P.mesh.renderOrder = 2;
      spot({ kind: "mop", x: -22.6, z: 19.4, cap: 1, when: { yard: 1, work: 1 }, far: 60, run: mop, ok: () => !C.open && !C.line.length, like: (n) => (n.gang < 0 ? 0.55 + trait(n, 71) * 0.5 : trait(n, 71) * 0.4) });
    }
    LOAD.P = pool(new THREE.IcosahedronGeometry(1, 2), mat(0xd8d4c8), 2, {});
    { const a = LOAD.P.mesh.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 1 + 0.13 * Math.sin(x * 5 + y * 3) * Math.cos(z * 6 + y * 4); a.setXYZ(i, x * k, y * k, z * k); } LOAD.P.mesh.geometry.computeVertexNormals(); }
    spot({ kind: "laundry", x: -33, z: 96, ax: -30, az: 96, cap: 2, when: { work: 1, yard: 1 }, far: 40, run: laundry, like: (n) => 0.45 + trait(n, 73) * 0.5 });
    spot({ kind: "lap", x: 0, z: 28, cap: 5, when: DAY, far: 40, run: lap, ok: () => !raining(), like: (n) => 0.3 + trait(n, 27) * 0.6 });
    for (const fn of later) fn(API);
    return true;
  }
  const later = [];
  function clearAll() {
    while (lives.length) end(lives[lives.length - 1], true);
    if (C.me) { C.me.t.who = null; C.me = null; }
    if (pose()) pose().clear();
    C.line.length = 0; C.at.fill(null); C.srv.fill(null); C.open = false; C.key = ""; C.shutAt = 0; C.ateMe = 0; C.meal++; kitchen.length = 0;
    if (C.P) { C.clean.length = C.dirty.length = 0; for (const t of C.trays) (t.i < 26 ? C.clean : C.dirty).push(t); layStack(C.clean, PILE); layStack(C.dirty, DIRTY); }
    for (const n of CBZ.npcs || []) { n._life = null; n._lifeHold = false; n._ate = 0; n._bored = null; n._noSpot = null; n._noRoute = 0; n._lapWith = n._lapOf = null; }
    for (const F of phones) { F.q.length = 0; home(F); }
    for (const T of tables) { T.sat.fill(null); T.play.fill(null); T.wait = 0; T.gen = game(T); if (T.mesh) { root().remove(T.mesh); T.mesh.geometry.dispose(); T.mesh = null; } }
    for (let i = 0; i < wet.list.length; i++) { wet.list[i] = null; hide(wet.P, i); }
    for (const fn of API.resets) fn();
  }
  function teardown() {
    clearAll();
    for (const P of pools) { if (P.mesh.parent) P.mesh.parent.remove(P.mesh); P.mesh.dispose(); }
    pools.length = 0; spots.length = 0; tables.length = 0; phones.length = 0; C.P = null; C.trays.length = 0; wet.P = null; wet.list.length = 0; LOAD.P = null; ready = false;
  }
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(teardown);

  let wasOn = false;
  CBZ.onUpdate(21.4, function (dt) {
    if (!on()) { if (wasOn) { wasOn = false; if (ready) clearAll(); } return; }
    wasOn = true;
    if (!ready) { if (!setup()) return; ready = true; lastT = clock(); }
    const t = clock(); if (t < lastT - 0.5) clearAll(); lastT = t;                 // a new run
    if (CBZ.lockdownActive && CBZ.lockdownActive()) { while (lives.length) end(lives[lives.length - 1]); if (C.me && C.me.eating) stopEating(C.me); }
    else { const S = sched(); if (S && S.indoors && S.indoors()) { for (let i = lives.length - 1; i >= 0; i--) if (lives[i] && !lives[i].indoors) end(lives[i]); } else { chowTick(dt); spotTick(dt); } }
    tick(dt);
    tableTick(dt);
  });
  // after the bodies have moved (npc 22, the walls 25): what they carry goes with them
  CBZ.onUpdate(60, function (dt) {
    if (!ready || !on()) return;
    for (let i = 0; i < lives.length; i++) if (lives[i].late) lives[i].late(dt);
    meTick(dt); wetTick(dt); rumble(dt);
    for (const fn of API.lates) fn(dt);
  });
  CBZ.onUpdate(91.5, function () { if (ready && on()) flush(); });                 // (what is in a fist was placed at 91)

  const API = {
    lives: lives, start: start, end: end, spot: spot, spots: spots, on: function (fn) { later.push(fn); if (ready) fn(API); }, resets: [], lates: [],
    trait: trait, free: free, fit: fit, inmate: inmate, posted: posted, walk: walk, halt: halt, go: go, ramp: ramp, hold: hold, unhold: unhold, sit: sit, rise: rise, reach: reach, sfx: sfx, say: say, pick: pick, close: close,
    pool: pool, put: put, hide: hide, fuse: fuse, root: root, blockId: blockId, clock: clock, raining: raining, meBody: meBody, pushups: pushups,
    chow: chow, ate: function (n) { return n._ate === C.meal && C.meal > 0 && !n._life; }, idle: idle, state: C, trays: bank, tables: tables, phones: phones, wet: wet,
    audit: function () {
      const by = {}; for (const L of lives) by[L.kind] = (by[L.kind] || 0) + 1;
      return { ready: ready, lives: lives.length, by: by, line: C.line.length, open: C.open, fed: C.fed, clean: C.clean.length, dirty: C.dirty.length, floor: C.trays.filter((t) => t.st === "floor").length, table: C.trays.filter((t) => t.st === "table").length,
        servers: C.srv.filter((s) => s && s.ready).length, eating: lives.filter((L) => L.kind === "chow" && L.n.char.sitting).length, wet: wet.list.filter((w) => w && w.t > 0).length };
    },
  };
  CBZ.prisonLife = API;
})();
