/* ============================================================
   world/isles_goods.js — GOODS WITH A WEIGHT: the crates, sacks, cases and
   drums of The Isles, and the one way anybody picks one up.

   A thing here is never a number in a pocket. It stands somewhere (a stack
   on the quay, the trader's table, the deck of a boat), a body bends to it,
   both palms go on it, it comes up as the knees straighten, it is walked
   about at the pace its weight allows and it is set down again. You and
   the people of the harbor do it with the same two calls:

     CBZ.islesGoods.GOODS          what there is: name, size, weight
     .item(kind, o)                one of them (o.x o.y o.z o.yaw, or o.on:
                                   an Object3D it stands on, in its frame)
     .lift(who, item, o)           bend, grip, raise (o.onGrip, o.onDone)
     .put(who, spot, o)            the same way back. spot { x, y, z, yaw }
                                   in the world, or in spot.on's frame
     .drop(who)                    it falls where he stands
     .holding(who)                 what is in his arms
     .me()                         the player as a `who`; anybody with
                                   .char .group .pos is one
     .spots(fn)                    fn(item, x, z) -> [{x,y,z,label,put()}]:
                                   places for what YOU carry
     .remove(item)                 gone (sold, eaten by the sea)

   item.use(ctx) says what your hand does with one that is standing there:
   { label, can, before() -> false to refuse }. Without it, it is yours and
   the word is "Pick up".

   The pose is CBZ.charPoses.isleLoad (a body), and in first person the same
   crate is held in front of the lens. No material per item: one vertex
   coloured mesh each, one shared material, one shared geometry a kind.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE, g = CBZ.game, MODE = "archipelago";
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const ease = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const damp = function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function on() { return g.mode === MODE; }
  function sfx(n, o) { if (CBZ.sfx) { try { CBZ.sfx(n, o); } catch (e) {} } }

  /* ---- WHAT THERE IS ------------------------------------------------------
     w across the arms, h, d away from the chest, kg. `under`: carried on the
     forearms, not between the palms. `grip`: half the width the hands take
     when that is not the thing's own (a long board). */
  const GOODS = {
    fish:     { name: "Fish",     w: 0.58, h: 0.27, d: 0.40, kg: 26 },
    fruit:    { name: "Limes",    w: 0.54, h: 0.29, d: 0.38, kg: 20 },
    rum:      { name: "Rum",      w: 0.46, h: 0.34, d: 0.35, kg: 18 },
    dark:     { name: "Rum, no stamp", w: 0.46, h: 0.34, d: 0.35, kg: 18, dark: true },
    medicine: { name: "Medicine", w: 0.50, h: 0.35, d: 0.35, kg: 12 },
    cement:   { name: "Cement",   w: 0.62, h: 0.17, d: 0.40, kg: 40, under: true },
    fuel:     { name: "Fuel",     w: 0.38, h: 0.50, d: 0.38, kg: 34 },
    board:    { name: "Board",    w: 1.50, h: 0.028, d: 0.16, kg: 8, under: true, grip: 0.27, tool: true },
  };

  /* ---- THEIR SHAPES: boxes and drums in vertex colours, one mesh a kind -- */
  let MAT = null;
  const GEO = Object.create(null);
  const _c = new THREE.Color();
  function tint(geo, hex, x, y, z, rx, rz) {
    if (rx) geo.rotateX(rx);
    if (rz) geo.rotateZ(rz);
    geo.translate(x || 0, y || 0, z || 0);
    const n = geo.attributes.position.count, C = new Float32Array(n * 3);
    _c.setHex(hex);
    for (let i = 0; i < n; i++) { C[i * 3] = _c.r; C[i * 3 + 1] = _c.g; C[i * 3 + 2] = _c.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(C, 3));
    return geo;
  }
  function box(w, h, d, hex, x, y, z) { return tint(new THREE.BoxGeometry(w, h, d), hex, x, y, z); }
  function cyl(r0, r1, h, seg, hex, x, y, z, rx, rz) { return tint(new THREE.CylinderGeometry(r0, r1, h, seg), hex, x, y, z, rx, rz); }
  function ball(r, hex, x, y, z) { return tint(new THREE.SphereGeometry(r, 7, 5), hex, x, y, z); }
  function merge(list) {
    const U = THREE.BufferGeometryUtils || CBZ.BGU, f = U && (U.mergeGeometries || U.mergeBufferGeometries);
    const out = f ? f.call(U, list, false) : list[0];
    out._shared = true;
    out.computeBoundingSphere();
    return out;
  }
  // four sides and a floor: a box you can see into
  function tub(w, h, d, t, hex, lip) {
    const L = [box(w, 0.02, d, hex, 0, 0.012, 0), box(t, h, d, hex, -w / 2 + t / 2, h / 2, 0), box(t, h, d, hex, w / 2 - t / 2, h / 2, 0),
      box(w - t * 2, h, t, hex, 0, h / 2, -d / 2 + t / 2), box(w - t * 2, h, t, hex, 0, h / 2, d / 2 - t / 2)];
    if (lip != null) { L.push(box(w + 0.03, 0.03, 0.03, lip, 0, h - 0.014, -d / 2), box(w + 0.03, 0.03, 0.03, lip, 0, h - 0.014, d / 2), box(0.03, 0.03, d, lip, -w / 2, h - 0.014, 0), box(0.03, 0.03, d, lip, w / 2, h - 0.014, 0)); }
    return L;
  }
  const h01 = function (i, k) { return CBZ.hash01 ? CBZ.hash01(i * 3.7, k * 9.1, 4411) : ((i * 7 + k * 13) % 17) / 17; };
  const BUILD = {
    fish: function (S) {
      const L = tub(S.w, S.h, S.d, 0.024, 0x2f6f9c, 0x3d86ba);
      L.push(box(S.w - 0.06, 0.05, S.d - 0.06, 0xdfeaf0, 0, S.h - 0.075, 0));                    // the ice
      for (let i = 0; i < 6; i++) {                                                              // the catch on it, head to tail
        const z = -S.d / 2 + 0.07 + i * 0.052, x = (h01(i, 1) - 0.5) * 0.1, col = [0x8d9aa3, 0x9fb0ad, 0x74868f][i % 3];
        const f = tint(new THREE.SphereGeometry(1, 8, 5), col, 0, 0, 0); f.scale(0.17, 0.028, 0.030); f.rotateY((h01(i, 2) - 0.5) * 0.35); f.translate(x, S.h - 0.035 + h01(i, 3) * 0.012, z); L.push(f);
        L.push(box(0.05, 0.05, 0.006, col, x + 0.19 * (i % 2 ? 1 : -1), S.h - 0.032, z));
      }
      return L;
    },
    fruit: function (S) {
      const L = [box(S.w, 0.015, S.d, 0xb58a52, 0, 0.012, 0)];
      for (let k = 0; k < 3; k++) { const y = 0.05 + k * 0.092; L.push(box(S.w, 0.066, 0.014, 0xc39a60, 0, y, -S.d / 2 + 0.007), box(S.w, 0.066, 0.014, 0xc39a60, 0, y, S.d / 2 - 0.007), box(0.014, 0.066, S.d, 0xb88f55, -S.w / 2 + 0.007, y, 0), box(0.014, 0.066, S.d, 0xb88f55, S.w / 2 - 0.007, y, 0)); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) L.push(box(0.03, S.h - 0.02, 0.03, 0xa67c46, sx * (S.w / 2 - 0.026), S.h / 2, sz * (S.d / 2 - 0.026)));
      for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) L.push(ball(0.043, h01(i, k) > 0.7 ? 0xa8b53a : 0x5f8f2c, -S.w / 2 + 0.085 + i * 0.077, S.h - 0.055 + h01(k, i) * 0.02, -S.d / 2 + 0.075 + k * 0.078));
      return L;
    },
    rum: function (S, dark) {
      const L = tub(S.w, S.h - 0.07, S.d, 0.02, dark ? 0x7d6243 : 0xc8a067, null);
      for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
        const x = -S.w / 2 + 0.075 + i * 0.104, z = -S.d / 2 + 0.075 + k * 0.10;
        L.push(cyl(0.034, 0.036, 0.20, 8, 0x3a1f0f, x, 0.13, z), cyl(0.013, 0.020, 0.085, 6, 0x3a1f0f, x, 0.272, z), cyl(0.015, 0.015, 0.024, 6, dark ? 0x1b1b1b : 0xd9c48a, x, 0.325, z));
      }
      if (!dark) L.push(box(S.w + 0.004, 0.036, 0.05, 0x2f7a4a, 0, S.h - 0.105, S.d / 2 - 0.02), box(0.10, 0.07, 0.004, 0xeee6cf, 0, 0.13, S.d / 2 + 0.002));      // the duty stamp and the label
      return L;
    },
    dark: function (S) { return BUILD.rum(S, true); },
    medicine: function (S) {
      const L = [box(S.w, S.h - 0.07, S.d, 0xe9edf0, 0, (S.h - 0.07) / 2, 0), box(S.w + 0.02, 0.065, S.d + 0.02, 0x2d6fae, 0, S.h - 0.035, 0)];
      for (const s of [-1, 1]) L.push(box(0.15, 0.042, 0.004, 0x2c9a5b, 0, 0.14, s * (S.d / 2 + 0.002)), box(0.042, 0.15, 0.004, 0x2c9a5b, 0, 0.14, s * (S.d / 2 + 0.002)), box(0.02, 0.05, 0.16, 0x9fb0bc, s * (S.w / 2 + 0.008), 0.2, 0));
      return L;
    },
    cement: function (S) {
      const f = tint(new THREE.SphereGeometry(1, 10, 6), 0xb9b2a2, 0, 0, 0), p = f.attributes.position;
      for (let i = 0; i < p.count; i++) {                                                      // a sack is a box with the air let out of its corners
        const s = function (v) { return Math.sign(v) * Math.pow(Math.abs(v), 0.36); };
        p.setXYZ(i, s(p.getX(i)) * S.w / 2, (s(p.getY(i)) + 1) * S.h / 2, s(p.getZ(i)) * S.d / 2);
      }
      f.computeVertexNormals();
      return [f, box(S.w * 0.52, 0.004, S.d * 0.42, 0x8c3b2a, 0, S.h + 0.001, 0), box(S.w * 0.34, 0.005, S.d * 0.10, 0xe5dfd0, 0, S.h + 0.003, 0)];
    },
    fuel: function (S) {
      const r = S.w / 2, L = [cyl(r, r, S.h - 0.02, 14, 0xa4392c, 0, S.h / 2 - 0.01, 0), cyl(r - 0.02, r - 0.02, 0.012, 14, 0x8a2f24, 0, S.h - 0.02, 0), cyl(0.032, 0.032, 0.04, 8, 0x2a2a2a, 0.10, S.h, 0)];
      for (const y of [0.012, S.h * 0.34, S.h * 0.66, S.h - 0.02]) L.push(cyl(r + 0.008, r + 0.008, 0.018, 14, 0x7c2a20, 0, y, 0));
      return L;
    },
    board: function (S) { return [box(S.w, S.h, S.d, 0xc7a56d, 0, S.h / 2, 0), box(S.w - 0.02, 0.002, 0.012, 0xa9854e, 0, S.h + 0.001, 0.03), box(S.w - 0.10, 0.002, 0.008, 0xb08c55, 0, S.h + 0.001, -0.04)]; },
  };
  function material() {
    if (!MAT) { MAT = new THREE.MeshLambertMaterial({ vertexColors: true }); MAT.name = "isle-goods"; MAT._shared = true; }
    return MAT;
  }
  function mesh(kind) {
    const S = GOODS[kind];
    if (!S) return null;
    if (!GEO[kind]) GEO[kind] = merge(BUILD[kind](S));
    const m = new THREE.Mesh(GEO[kind], material());
    m.name = "isle-" + kind; m.castShadow = true; m.receiveShadow = true;
    m.userData.dynamic = true;
    return m;
  }

  /* ---- ONE OF THEM -------------------------------------------------------- */
  const ITEMS = [];
  function root() { const A = CBZ.surv && CBZ.surv.arena; return (A && A.root) || CBZ.scene; }
  function rest(it, x, y, z, yaw, onto) {
    const p = onto || root();
    if (it.obj.parent !== p) p.add(it.obj);
    it.on = onto || null;
    it.obj.position.set(x, y, z);
    it.obj.rotation.set(0, yaw || 0, 0);
    it.held = null;
    settle(it);
    return it;
  }
  // where it stands in the world (a deck moves under it: asked again as needed)
  const _w = new THREE.Vector3();
  function settle(it) {
    if (it.on) { it.on.updateWorldMatrix(true, false); _w.copy(it.obj.position).applyMatrix4(it.on.matrixWorld); it.x = _w.x; it.y = _w.y; it.z = _w.z; }
    else { it.x = it.obj.position.x; it.y = it.obj.position.y; it.z = it.obj.position.z; }
    return it;
  }
  function item(kind, o) {
    const S = GOODS[kind], obj = mesh(kind);
    if (!obj) return null;
    o = o || {};
    const it = { kind: kind, spec: S, obj: obj, x: 0, y: 0, z: 0, held: null, on: null, use: o.use || null, own: o.own || null, q: o.q || 0, gone: false, fall: 0, pos: null };
    if (S.look) S.look(it);
    ITEMS.push(it);
    rest(it, o.x || 0, o.y || 0, o.z || 0, o.yaw || 0, o.on || null);
    return it;
  }
  function remove(it) {
    if (!it || it.gone) return;
    it.gone = true;
    if (it.held) { const L = it.held.char && it.held.char._load; if (L && L.it === it) letGo(it.held); }
    if (it.obj.parent) it.obj.parent.remove(it.obj);
    const i = ITEMS.indexOf(it); if (i >= 0) ITEMS.splice(i, 1);
  }

  /* ---- WHO ---------------------------------------------------------------- */
  const ME = { get char() { return CBZ.playerChar; }, get group() { return CBZ.playerChar && CBZ.playerChar.group; }, get pos() { return CBZ.player.pos; }, player: true };
  function me() { return ME; }
  const LOADS = [];                    // everybody with something in his arms
  function holding(who) { const L = who && who.char && who.char._load; return L ? L.it : null; }
  function busy(who) { const L = who && who.char && who.char._load; return !!(L && L.ph !== "hold"); }

  const REACH_T = 0.42, RAISE_T = 0.72, LOWER_T = 0.62, LET_T = 0.16, UP_T = 0.34;
  function bendFor(who, y) { const f = who.group ? (who.group.updateWorldMatrix(true, false), who.group.matrixWorld.elements[13]) : who.pos.y; return clamp(1.02 - (y - f) / 0.86, 0, 1); }

  // how much further than arm's length it is: a crate across a rail is leaned out for
  function farOf(who, x, z, S) { const p = who._npcAttached || who.player ? (who.group.updateWorldMatrix(true, false), who.group.matrixWorld.elements) : null, d = p ? Math.hypot(x - p[12], z - p[14]) : Math.hypot(x - who.pos.x, z - who.pos.z); return clamp((d - 0.52 - S.d / 2) / 0.45, 0, 1); }
  function lift(who, it, o) {
    const ch = who && who.char;
    if (!ch || !it || it.gone || it.held || ch._load) return false;
    o = o || {};
    settle(it);
    it.held = who;
    if (who.player && CBZ.cityHolster) { try { if (CBZ.playerArmed && CBZ.playerArmed()) CBZ.cityHolster(true); } catch (e) {} }
    const L = ch._load = { who: who, it: it, S: it.spec, ph: "reach", t: 0, b: 0, B: bendFor(who, it.y), k: 0, from: new THREE.Vector3(it.x, it.y, it.z), q: new THREE.Quaternion(), p: new THREE.Vector3(), qy: 0,
      yaw0: 0, spot: null, onGrip: o.onGrip || null, onDone: o.onDone || null, slow: 0, had: ch.pose && ch.pose !== "isleLoad" ? ch.pose : null, step: 0, u: 0 };
    L.far = farOf(who, it.x, it.z, L.S);
    ch.pose = "isleLoad";
    LOADS.push(who);
    if (who.player && CBZ.player) CBZ.player.crouch = false;
    return true;
  }
  /* The way back. `spot` may ride something (spot.on, in its frame). */
  function put(who, spot, o) {
    const ch = who && who.char, L = ch && ch._load;
    if (!L || L.ph !== "hold" || !spot) return false;
    o = o || {};
    L.spot = spot; L.ph = "lower"; L.t = 0; L.slow = 0; L.onDone = o.onDone || null; L.onGrip = o.onDown || null;
    L.from.copy(L.p); L.yaw0 = L.qy;
    spotWorld(spot, _w);
    L.B = bendFor(who, _w.y); L.far = farOf(who, _w.x, _w.z, L.S);
    return true;
  }
  const _sq = new THREE.Quaternion(), _sv = new THREE.Vector3(), _ss = new THREE.Vector3(), _e = new THREE.Euler();
  function spotWorld(s, out) {
    if (s.on) { s.on.updateWorldMatrix(true, false); out.set(s.x, s.y, s.z).applyMatrix4(s.on.matrixWorld); s.on.matrixWorld.decompose(_sv, _sq, _ss); _e.setFromQuaternion(_sq, "YXZ"); s._yaw = _e.y + (s.yaw || 0); }
    else { out.set(s.x, s.y, s.z); s._yaw = s.yaw || 0; }
    return out;
  }
  function letGo(who) {
    const ch = who.char, L = ch && ch._load;
    if (L) { L.it.held = null; }
    if (ch) { ch._load = null; if (ch.pose === "isleLoad") ch.pose = L && L.had && !who.player ? L.had : null; }
    const i = LOADS.indexOf(who); if (i >= 0) LOADS.splice(i, 1);
  }
  function floorY(x, z, y) {
    const v = CBZ.groundAt ? CBZ.groundAt(x, z, y) : 0;
    return isFinite(v) ? v : 0;
  }
  function wet(x, z, y) { return CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(x, z) > y + 0.12 : false; }
  function drop(who) {
    const ch = who && who.char, L = ch && ch._load;
    if (!L) return null;
    const it = L.it, p = L.p.lengthSq() ? L.p : _w.set(it.x, it.y, it.z);
    const x = p.x, y = p.y, z = p.z, yaw = L.qy;
    letGo(who);
    if (who.player && CBZ.islesGoods.aboard && CBZ.islesGoods.aboard(it)) return it;          // (in a boat there is only her deck to put it on)
    rest(it, x, y, z, yaw, null);
    it.fall = 0.01;
    if (it.own === "job") it.own = "job-left";
    return it;
  }

  /* ---- WHERE IT IS WHILE HE HOLDS IT --------------------------------------
     Worked out inside the pose, from the body that is being posed this very
     frame, so the hands and the crate never disagree by a step. */
  const _hold = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3(), _fp = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function inFp(L) { return !!(L.who.player && CBZ.fpsActive && CBZ.fpsActive()); }
  function holdPoint(ch, L, out) {
    const S = L.S, gr = ch.group;
    gr.updateWorldMatrix(true, false);
    out.set(0, (S.under ? 0.96 : 1.10 - S.h * 0.5) + (ch.bob || 0) * 0.6, 0.23 + S.d / 2 + (ch.lean || 0) * 0.2).applyMatrix4(gr.matrixWorld);
    _e.setFromRotationMatrix(gr.matrixWorld, "YXZ");
    L.gy = _e.y;
    if (inFp(L) && CBZ.camera) {
      const c = CBZ.camera; _fp.set(0, 0, -1).applyQuaternion(c.quaternion); const yaw = Math.atan2(_fp.x, _fp.z), dn = clamp(_fp.y, -0.9, 0.5);
      L.gy = yaw;
      out.set(c.position.x + Math.sin(yaw) * (0.50 + S.d / 2), c.position.y - 0.52 - S.h * 0.5 + dn * 0.10, c.position.z + Math.cos(yaw) * (0.50 + S.d / 2));
    }
    return out;
  }
  function place(ch, L) {
    const o = L.it.obj;
    holdPoint(ch, L, _hold);
    if (L.ph === "reach") { settle(L.it); L.p.set(L.it.x, L.it.y, L.it.z); o.updateWorldMatrix(true, false); _e.setFromRotationMatrix(o.matrixWorld, "YXZ"); L.qy = _e.y; return; }
    if (L.ph === "raise") {
      const u = ease(L.t / RAISE_T), arc = Math.sin(Math.PI * Math.min(1, u)) * 0.05;
      L.p.lerpVectors(L.from, _hold, u); L.p.y += arc;
      const d = wrap(L.gy - L.yaw0), near = Math.abs(d) > Math.PI / 2 ? wrap(d + Math.PI) : d;      // (a crate is the same both ways round)
      L.off = wrap(near - d); L.qy = L.yaw0 + near * u;
    } else if (L.ph === "hold") { L.p.copy(_hold); L.qy = L.gy + (L.off || 0); }
    else if (L.ph === "lower") {
      const u = ease(L.t / LOWER_T); spotWorld(L.spot, _t);
      L.p.lerpVectors(_hold, _t, u); L.p.y += Math.sin(Math.PI * u) * 0.04;
      let d = wrap(L.spot._yaw - (L.gy + (L.off || 0))); if (Math.abs(d) > Math.PI / 2) d = wrap(d + Math.PI);
      L.qy = L.gy + (L.off || 0) + d * u;
    } else return;
    const pr = root();
    if (o.parent !== pr) pr.add(o);
    o.position.copy(L.p);
    o.rotation.set(L.ph === "hold" ? (ch.lean || 0) * 0.25 : 0, L.qy, 0);
    o.updateMatrixWorld(true);
  }
  function sideOf(ch, arm) { const p = ch.parts && ch.parts[arm === "l" ? "la" : "ra"]; return p && p.position.x >= 0 ? 1 : -1; }
  function hands(ch, L, dt) {
    const A = CBZ.charArmTo;
    if (!A || !A.plant || !ch.body) return;
    const S = L.S, hw = S.grip || S.w / 2, w = L.ph === "reach" ? 1 - Math.exp(-(6 + 16 * L.k) * dt) : L.ph === "rise" ? 0 : 1;
    if (w <= 0) return;
    const cy = Math.cos(L.gy), sy = Math.sin(L.gy);
    for (const arm of ["l", "r"]) {
      const s = sideOf(ch, arm);
      // his right and left, whichever way round the crate itself lies
      if (S.under) { _t.set(L.p.x + cy * hw * s, L.p.y - 0.006, L.p.z - sy * hw * s); _t.x -= sy * S.d * 0.12; _t.z -= cy * S.d * 0.12; _n.set(0, -1, 0); _f.set(sy, 0, cy); }
      else { _t.set(L.p.x + cy * hw * s, L.p.y + S.h * 0.40, L.p.z - sy * hw * s); _n.set(cy * s, -0.15, -sy * s).normalize(); _f.set(sy, -0.35, cy).normalize(); }
      A.plant(ch, _t, arm, _n, _f, w, "plant");
    }
    ch._ikPose = "isleLoad";
  }
  if (CBZ.charPoses && !CBZ.charPoses.isleLoad) {
    const pose = CBZ.charPoses.isleLoad = function (ch, dt, speed) {
      const L = ch._load;
      if (!L) return;
      L.posed = 1;
      const still = !(speed > 0.25);
      if (ch.body && still) {
        // knees and back share it: down to the thing, and up with it
        const b = L.b, B = L.S.under ? 0.94 : 1, out = (L.far || 0) * (L.ph === "reach" ? ease(L.k) : L.ph === "raise" ? 1 - ease(L.t / RAISE_T) : L.ph === "lower" ? ease(L.t / LOWER_T) : L.ph === "let" ? 1 : L.ph === "rise" ? 1 - ease(L.t / UP_T) : 0);
        ch.bob = damp(ch.bob || 0, -0.36 * b * B - 0.06 * out, 18, dt); ch.lean = damp(ch.lean || 0, Math.max(0.92 * b, 0.62 * out) + 0.20 * b * out - (L.ph === "hold" ? 0.075 : 0), 16, dt); ch.sway = damp(ch.sway || 0, 0, 14, dt);
        ch.body.position.y = ch.bob; ch.body.rotation.x = ch.lean; ch.body.rotation.z = ch.sway; ch.body.rotation.y = damp(ch.body.rotation.y || 0, 0, 14, dt);
        if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, b * 0.10, 12, dt);
        if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
      } else if (ch.body) {
        ch.lean = damp(ch.lean || 0, -0.07, 10, dt); ch.body.rotation.x = ch.lean;       // (the load in front, the man behind it)
        if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
      }
      place(ch, L);
      hands(ch, L, dt);
    };
    pose.carry = true; pose.twist = true;
  }

  /* ---- THE BEATS ---------------------------------------------------------- */
  function turnTo(who, x, z, dt) {
    const gr = who.group; if (!gr || who._noTurn) return;
    const want = Math.atan2(x - who.pos.x, z - who.pos.z);
    if (who.player) gr.rotation.y += wrap(want - gr.rotation.y) * (1 - Math.exp(-14 * dt));
    else if (!who._npcAttached && CBZ.cityPedFaceYaw) CBZ.cityPedFaceYaw(who, want, 0.4);
    else if (who._npcAttached) { const a = who._npcAttached.anchor; const py = who._npcAttached.parent.rotation ? who._npcAttached.parent.rotation.y : 0; a.yaw = (a.yaw || 0) + wrap(want - py - (a.yaw || 0)) * (1 - Math.exp(-9 * dt)); }
  }
  function finish(L, who) { const f = L.onDone; L.onDone = null; if (f) { try { f(L.it); } catch (e) { console.error("[isles goods]", e); } } }
  function beat(who, dt) {
    const ch = who.char, L = ch && ch._load;
    if (!L) { const i = LOADS.indexOf(who); if (i >= 0) LOADS.splice(i, 1); return; }
    if (ch.pose !== "isleLoad") ch.pose = "isleLoad";
    L.t += dt;
    const it = L.it;
    if (L.ph === "reach") {
      const u = clamp(L.t / REACH_T, 0, 1);
      settle(it);
      turnTo(who, it.x, it.z, dt);
      L.b = L.B * ease(u); L.k = u;
      if (who.player && CBZ.player) {            // the last half step up to it
        const P = CBZ.player.pos, dx = it.x - P.x, dz = it.z - P.z, d = Math.hypot(dx, dz), over = d - (0.34 + L.S.d / 2);
        if (over > 0.02) { const s = Math.min(over, 2.0 * dt); P.x += dx / d * s; P.z += dz / d * s; if (CBZ.collide) CBZ.collide(P, 0.32, P.y + 0.3, P.y + 1.7); }
      }
      if (u >= 1) {
        L.ph = "raise"; L.t = 0; L.from.set(it.x, it.y, it.z); it.obj.updateWorldMatrix(true, false); _e.setFromRotationMatrix(it.obj.matrixWorld, "YXZ"); L.yaw0 = _e.y; it.on = null;
        for (const q of ITEMS) if (q.under === it) q.under = null;                                          // (what it stood on is free again)
        if (who.player || nearMe(who.pos || L.p)) sfx(it.kind === "rum" || it.kind === "dark" ? "metal_hit" : "pickup");
        const f = L.onGrip; L.onGrip = null; if (f) { try { f(it); } catch (e) { console.error("[isles goods]", e); } }
      }
    } else if (L.ph === "raise") {
      const u = L.t / RAISE_T;
      L.b = L.B * (1 - ease(Math.max(0, (u - 0.08) / 0.92)));
      if (u >= 1) { L.ph = "hold"; L.t = 0; L.b = 0; L.slow = clamp(1.02 - it.spec.kg / 82, 0.5, 0.92); finish(L, who); }
    } else if (L.ph === "hold") { L.b = 0; }
    else if (L.ph === "lower") {
      const u = L.t / LOWER_T;
      spotWorld(L.spot, _t); turnTo(who, _t.x, _t.z, dt);
      L.b = L.B * ease(u);
      if (u >= 1) {
        const s = L.spot; rest(it, s.x, s.y, s.z, nearestYaw(s, L), s.on || null); it.held = who;
        L.p.set(it.x, it.y, it.z);
        if (nearMe(L.p)) { sfx("step"); if (CBZ.shake && who.player && it.spec.kg > 24) CBZ.shake(0.04); }
        const f = L.onGrip; L.onGrip = null; if (f) { try { f(it); } catch (e) { console.error("[isles goods]", e); } }
        L.ph = "let"; L.t = 0;
      }
    } else if (L.ph === "let") { L.b = L.B; if (L.t >= LET_T) { L.ph = "rise"; L.t = 0; if (CBZ.charArmTo && CBZ.charArmTo.plantRelease) CBZ.charArmTo.plantRelease(ch, "both"); } }
    else if (L.ph === "rise") {
      L.b = L.B * (1 - ease(L.t / UP_T));
      if (L.t >= UP_T) { letGo(who); it.held = null; finish(L, who); return; }
    }
    // a body too far off to be animated still carries it
    if (!L.posed) place(ch, L);
    L.posed = 0;
  }
  function nearestYaw(s, L) { spotWorld(s, _t); const d = wrap(L.qy - s._yaw); return (s.yaw || 0) + (Math.abs(d) > Math.PI / 2 ? Math.PI : 0); }
  function nearMe(p) { const P = CBZ.player && CBZ.player.pos; return !!(P && p && (p.x - P.x) * (p.x - P.x) + (p.z - P.z) * (p.z - P.z) < 26 * 26); }

  // what makes YOU let go of it: a blow, a gun in the hand, the water, a wheel
  function loseIt() {
    const P = CBZ.player; if (!P) return true;
    if (P.dead || (P.ko || 0) > 0 || P.driving || P._aircraft || P.prone) return true;
    if (P._phys && P._phys.down > 0) return true;
    if (CBZ.citySwimState) { try { const s = CBZ.citySwimState(); if (s && s.swimming) return true; } catch (e) {} }
    if (CBZ.playerArmed && CBZ.playerArmed()) return true;
    return CBZ.arrest && CBZ.arrest.playerCuffed ? !!CBZ.arrest.playerCuffed() : false;
  }

  CBZ.onUpdate(46.72, function (dt) {
    if (!LOADS.length && !ITEMS.length) return;
    if (!on()) { if (ITEMS.length) clear(); return; }
    if (g.state !== "playing" && g.state !== "paused") return;
    dt = Math.min(dt || 0, 0.1);
    for (let i = LOADS.length - 1; i >= 0; i--) {
      const w = LOADS[i];
      if (w.player ? loseIt() : (w.dead || (w.ko || 0) > 0 || !w.group || !w.group.parent)) { drop(w); continue; }
      beat(w, dt);
    }
    for (let i = ITEMS.length - 1; i >= 0; i--) {
      const it = ITEMS[i];
      if (!it.fall) continue;
      const p = it.obj.position, f = floorY(p.x, p.z, p.y + 0.3), w = wet(p.x, p.z, f);
      it.fall += 9.8 * dt; p.y -= it.fall * dt;
      if (w && p.y < CBZ.survSeaHeightAt(p.x, p.z) - 0.1) { if (nearMe(p)) sfx("water"); remove(it); continue; }
      if (!w && p.y <= f) { p.y = f; it.fall = 0; if (nearMe(p)) sfx("hit"); }
      settle(it);
    }
  });

  function clear() {
    while (LOADS.length) letGo(LOADS[LOADS.length - 1]);
    for (let i = ITEMS.length - 1; i >= 0; i--) { const it = ITEMS[i]; it.gone = true; if (it.obj.parent) it.obj.parent.remove(it.obj); }
    ITEMS.length = 0;
  }

  /* ---- YOUR HANDS --------------------------------------------------------- */
  const PLACES = [];
  function spots(fn) { PLACES.push(fn); }
  function freeHands() { const P = CBZ.player; return !!(P && !CBZ.islesGoods.pin && !P.driving && !P._aircraft && !P.dead && CBZ.playerChar && !CBZ.playerChar._load && !(CBZ.handVerbs && CBZ.handVerbs.held && CBZ.handVerbs.held())); }
  const _list = [];
  function standing(ctx, px, pz) {
    _list.length = 0;
    if (!on() || !freeHands()) return null;
    const py = CBZ.player.pos.y;
    for (let i = 0; i < ITEMS.length; i++) {
      const it = ITEMS[i];
      if (it.held || it.fall || it.hidden) continue;
      if (it.on) settle(it);
      if (Math.abs(it.x - px) > 2.2 || Math.abs(it.z - pz) > 2.2 || it.y - py > 1.5 || it.y - py < -1.7) continue;
      if (it.under && !it.under.gone && it.under.on === it.on && !it.under.held) continue;                 // (something stands on it)
      const u = it.use ? it.use(it) : null;
      if (it.use && !u) continue;
      it._u = u;
      _list.push(it);
    }
    return _list.length ? _list : null;
  }
  // the ground in front of you, if it will take a crate
  const _front = { x: 0, y: 0, z: 0, yaw: 0, label: "Set down", ground: true };
  function frontSpot(it) {
    const P = CBZ.player.pos, y = CBZ.playerChar.group.rotation.y, d = 0.44 + it.spec.d / 2;
    const fx = P.x + Math.sin(y) * d, fz = P.z + Math.cos(y) * d;
    let gy = floorY(fx, fz, P.y + 0.2);
    if (Math.abs(gy - P.y) > 0.7 || wet(fx, fz, gy)) return null;
    // on one that already stands there
    let x = fx, z = fz, yaw = y, on2 = null;
    for (const q of ITEMS) {
      if (q === it || q.held || q.on || q.fall || Math.abs(q.x - fx) > 0.42 || Math.abs(q.z - fz) > 0.42) continue;
      if (Math.abs(q.y - P.y) > 1.3) continue;
      const top = q.y + q.spec.h; if (top > gy - 0.01) { gy = top; x = q.x; z = q.z; yaw = q.obj.rotation.y; on2 = q; }
    }
    if (gy - P.y > 1.25) return null;
    _front.x = x; _front.y = gy; _front.z = z; _front.yaw = yaw; _front.under = on2;
    return _front;
  }
  const _spots = [];
  function placesNow(ctx, px, pz) {
    const it = on() ? holding(ME) : null;
    if (!it || busy(ME)) return null;
    _spots.length = 0;
    for (const fn of PLACES) { let L = null; try { L = fn(it, px, pz); } catch (e) { console.error("[isles goods places]", e); } if (L) for (const s of L) if (s) { if (s.on) { spotWorld(s, _w); s.wx = _w.x; s.wz = _w.z; s.wy = _w.y; } _spots.push(s); } }
    return _spots.length ? _spots : null;
  }
  function take(it) {
    const u = it._u || (it.use ? it.use(it) : null);
    if (u && u.can === false) return;
    if (u && u.before && u.before(it) === false) return;
    if (!it.use) it.own = it.own || "mine";
    lift(ME, it, { onGrip: function () { it.under = null; it.placed = null; if (it.off) { const f = it.off; it.off = null; f(it); } }, onDone: u && u.after ? u.after : null });
  }
  function setDown(s) {
    const it = holding(ME); if (!it) return;
    const spot = { x: s.x, y: s.y, z: s.z, yaw: s.yaw || 0, on: s.on || null, under: s.under || null };
    if (s.before && s.before(it) === false) return;
    put(ME, spot, { onDown: function () { it.under = null; if (spot.under && spot.under !== true) spot.under.under = it; if (s.done) s.done(it); } });
  }
  const FIT = CBZ.islandFit;
  if (FIT && FIT.fixtures) {
    FIT.fixtures("isle-goods", {
      prio: 9, look: false, list: standing, reach: function () { return 1.75; }, dot: function () { return 0.35; },
      name: function (it) { return it.spec.name; },
      verbs: [{ id: "isle-goods-take", slot: "e", prio: 20, label: function (it) { return (it._u && it._u.label) || "Pick up"; }, onSelect: take }],
    });
    // the places: what a spot is called is its own word ("Load", "Sell $62")
    FIT.fixtures("isle-place", {
      prio: 12, look: false, list: function (ctx, px, pz) { const L = placesNow(ctx, px, pz); if (!L) return null; return L.map(function (s) { const f = s._f || (s._f = { x: 0, z: 0, s: s }); f.x = s.on ? s.wx : s.x; f.z = s.on ? s.wz : s.z; f.s = s; return f; }); },
      reach: function (f) { return f.s.reach || 1.9; }, dot: function () { return 0.2; },
      name: function () { const it = holding(ME); return it ? it.spec.name : ""; },
      verbs: [{ id: "isle-place-put", slot: "e", prio: 24, label: function (f) { return f.s.label || "Put it there"; }, onSelect: function (f) { setDown(f.s); } }],
    });
    // and anywhere else: down in front of your feet
    const HERE = { x: 0, z: 0 };
    FIT.fixtures("isle-down", {
      prio: 2, look: false, list: function () { const it = on() ? holding(ME) : null; if (!it || busy(ME)) return null; const s = frontSpot(it); if (!s) return null; HERE.x = s.x; HERE.z = s.z; HERE.s = s; return [HERE]; },
      reach: function () { return 1.6; }, dot: function () { return -1; },
      name: function () { const it = holding(ME); return it ? it.spec.name : ""; },
      verbs: [{ id: "isle-down-put", slot: "e", prio: 1, label: "Set down", onSelect: function () { setDown(HERE.s); } }],
    });
  }

  CBZ.islesGoods = { GOODS: GOODS, mesh: mesh, item: item, items: function () { return ITEMS; }, lift: lift, put: put, drop: drop, holding: holding, busy: busy, me: me, spots: spots, rest: rest, settle: settle, remove: remove,
    clear: clear, letGo: letGo, freeHands: freeHands, material: material, box: box, cyl: cyl, ball: ball, tint: tint, merge: merge, floorY: floorY, wrap: wrap, ease: ease, turnTo: turnTo };
})();
