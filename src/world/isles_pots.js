/* ============================================================
   world/isles_pots.js — LOBSTER POTS: work you do with your own back, from
   your own deck, wherever the bottom is right.

   DROP IT OVER   a pot in your arms and deep water under you: it goes onto
                  her rail, the coil comes off its lid into your left hand,
                  the right one shoves it off; the line runs out after it and
                  the float is thrown last.
   THE FLOATS     one for every pot you have down, riding the swell where you
                  left them, orange. The harbors that fish have three of their
                  own out past the light, blue, set new every morning.
   HAUL           alongside one: the boat hook takes the float, the float
                  comes in over the rail, the line comes up hand over hand (the
                  deeper, the longer), and the pot breaks the water with what
                  has walked into it. Then it is a thing in your arms like any
                  other (isles_goods.js): onto her deck, over the side again,
                  or up to the stall, where they buy what is in it.
   WHAT IS IN IT  about one for every couple of hours it lay there, up to
                  four where the bottom is near (they sit along the rocks),
                  fewer out deep.

   The record is isles_life.js's S.pots ({ i: island, x, z, t: the day it went
   down, n: what was in it then }) and S.his (whose blue ones you took, when).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.islesLife || !CBZ.islesMoves) return;
  const THREE = window.THREE, G = CBZ.islesGoods, L = CBZ.islesLife, M = CBZ.islesMoves, B = L.boat, PI = Math.PI, ease = G.ease, wrap = G.wrap;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const mix = function (a, b, u) { return a + (b - a) * u; };
  const hash = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : (((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) >>> 0) / 4294967296; };
  const V = function () { return new THREE.Vector3(); };
  const _a = V(), _b = V(), _c = V(), _d = V(), _p = V(), _r = V(), UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();

  /* in the hull's own frame: her gunwale, and the clear deck amidships between
     the crates, where there is room to work */
  const RAIL = 0.94, RAILY = 0.665, DECK = 0.145, Z0 = 0.12, FEET = 0.37, MAX = 12, HIS = 8;
  function sea(x, z) { const A = L.arena(); return CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(x, z) : A ? A.oceanY : 0; }
  function depth(x, z) { const y = CBZ.groundAt ? CBZ.groundAt(x, z, -1) : -20; return sea(x, z) - (isFinite(y) ? y : -20); }
  function snd(n, x, z, v) { const P = CBZ.player.pos; L.sfx(n, { dist: Math.hypot(P.x - x, P.z - z), volume: v == null ? 1 : v }); }
  function ripple(x, z, s) { if (CBZ.waterRippleAt) CBZ.waterRippleAt(x, z, s); }
  function splash(x, z, s) { if (CBZ.waterSplashAt) CBZ.waterSplashAt(x, sea(x, z), z, s); }

  /* ---- YOU ON YOUR OWN DECK ------------------------------------------------ */
  function hull() { const c = B.car; return c && B.raw.dressed && !c.dead && !c._sinking ? B.hull() : null; }
  function slow() { return Math.abs((B.car && B.car.v) || 0) < 1.4; }
  function toHull(h, x, y, z, out) { return h.worldToLocal(out.set(x, y, z)); }
  // (leaves where you stand on her in _a)
  function onDeck(h) {
    const P = CBZ.player; if (!h || !P || P.driving || P.dead) return false;
    h.updateWorldMatrix(true, false); toHull(h, P.pos.x, P.pos.y, P.pos.z, _a);
    return Math.abs(_a.x) < 1.05 && Math.abs(_a.z) < 2.8 && _a.y > -0.4 && _a.y < 1.3;
  }
  function atHelm() { const P = CBZ.player; return !!(P && P.driving && B.car && P._vehicle === B.car); }
  function near(x, z, r) { return L.near(x, z, r); }

  /* ======================================================================
     THE FLOATS
     ====================================================================== */
  const FL = [], HISAT = Object.create(null);
  let sync = 0, isle = null;
  // where his lie: past the light to the east, the first place on each bearing deep enough to need a line and shallow enough for rock
  function hisSpots(A) {
    if (HISAT[A.id]) return HISAT[A.id];
    const q = L.quay(A), out = HISAT[A.id] = [];
    if (!q || !L.person("skipper:" + A.id)) return out;
    for (let k = 0; k < 3; k++) {
      const x = q.x0 + 176 + k * 34 + 16 * hash(k, 3, 71); let z = q.z1 + 58 + 22 * hash(k, 4, 71), deep = null, at = null;
      for (let i = 0; i < 16 && !at; i++, z += 13) { const d = depth(x, z); if (d > 7 && d < 48) at = [x, z]; else if (d >= 48 && !deep) deep = [x, z]; }
      if (at || deep) out.push(at || deep);
    }
    return out;
  }
  // his day begins before light: what you took yesterday is down again
  function today() { return Math.floor(L.days() - 0.02); }
  function took(id, k) { const T = L.state().his, r = T && T[id]; return r ? r[k] : null; }
  // (one of his that you put down again still has his float on it)
  function blue(f) { return !!(f.his || (f.rec && f.rec.n & HIS)); }
  function addFloat(f) {
    const kit = G.gear(blue(f)), m = f.m = kit.float; kit.remove(m); m.position.set(f.x, sea(f.x, f.z), f.z); m.rotation.set(0, 0, 0); m.scale.setScalar(1); L.root().add(m);
    f.x0 = f.x; f.z0 = f.z; f.ph = hash(Math.round(f.x), Math.round(f.z), 5) * 6.28; f.n = 0; f.y = null; f.up = 1; f.held = false; FL.push(f); return f;
  }
  function dropFloat(f) { if (f.m.parent) f.m.parent.remove(f.m); const i = FL.indexOf(f); if (i >= 0) FL.splice(i, 1); }
  function match(A) {
    const S = L.state(), day = today();
    for (let i = FL.length - 1; i >= 0; i--) { const f = FL[i]; if (f.isle !== A.id || (f.rec ? S.pots.indexOf(f.rec) < 0 : took(A.id, f.k) === day)) dropFloat(f); }
    for (const r of S.pots) if (r.i === A.id && !FL.some(function (f) { return f.rec === r; })) addFloat({ rec: r, isle: A.id, x: r.x, z: r.z });
    hisSpots(A).forEach(function (p, k) { if (took(A.id, k) !== day && !near(p[0], p[1], 90) && !FL.some(function (f) { return f.his && f.k === k; })) addFloat({ his: true, k: k, isle: A.id, x: p[0], z: p[1] }); });
  }
  /* The line is longer than the water is deep: a float wanders in to a boat
     that lies by it, is pushed aside by one that does not stop, and swings
     back over its pot when she has gone. */
  function ride(dt) {
    const P = CBZ.player.pos, t = (CBZ.now || 0) / 1000, c = B.car, idle = !!hull() && slow();
    for (const f of FL) {
      if (f.held) continue;
      const m = f.m, d = Math.hypot(P.x - f.x, P.z - f.z);
      if (!(m.visible = d < 460)) continue;
      f.n = (f.n + 1) % 6; if (d > 130 && f.n) continue;
      let gx = f.x0 - f.x, gz = f.z0 - f.z, gd = Math.hypot(gx, gz), v = 0.10;
      if (c && c.pos && Math.hypot(c.pos.x - f.x, c.pos.z - f.z) < 9) {
        const H = c.heading || 0, sx = Math.sin(H), cz = Math.cos(H), dx = f.x - c.pos.x, dz = f.z - c.pos.z, lz = dx * sx + dz * cz, lx = dx * cz - dz * sx;
        if (idle && gd < 5 && (Math.abs(lx) > 1.7 || Math.abs(lz) > 2.6)) { gx = -dx; gz = -dz; gd = Math.hypot(gx, gz); v = 0.34; }
        if (Math.abs(lz) < 2.95 && Math.abs(lx) < 1.18) { const k = ((lx < 0 ? -1.18 : 1.18) - lx) * (1 - Math.exp(-9 * dt)); f.x += cz * k; f.z -= sx * k; gd = 0; }
      }
      if (gd > 0.05) { const st = Math.min(gd, v * dt); f.x += gx / gd * st; f.z += gz / gd * st; }
      const lie = 1 - ease(f.up = Math.min(1, f.up + dt * 1.7));                             // (thrown in flat, it stands itself up)
      bob(f, dt); m.rotation.set(0.15 * Math.sin(t * 1.35 + f.ph) + lie * 1.3, f.ph + 0.3 * Math.sin(t * 0.4 + f.ph), 0.13 * Math.sin(t * 1.05 + f.ph * 2));
    }
  }
  function bob(f, dt) { const y = sea(f.x, f.z); f.y = f.y == null ? y : f.y + (y - f.y) * (1 - Math.exp(-7 * dt)); f.m.position.set(f.x, f.y - 0.02, f.z); }

  /* ---- WHAT HAS WALKED INTO IT ---------------------------------------------- */
  function catchOf(r) {
    const rock = depth(r.x, r.z) < 30, soak = Math.max(0, L.days() - r.t);
    return clamp(((r.n | 0) & 7) + Math.floor(soak / 0.09 * (rock ? 1 : 0.55) + 0.5 * hash(Math.round(r.x), Math.round(r.z), 9)), 0, rock ? 4 : 3);
  }

  /* ---- THE BOAT HOOK, AND A LINE THROUGH THE AIR ----------------------------- */
  const HOOK = 2.35, HOOKAT = new THREE.Vector3(0.77, 0.585, -1.95), HOOKLIE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), PI / 2);
  let hookG = null, cordG = null, hook = null;
  // it lies along the inside of her starboard rail when nobody has it
  function hookOn(h) {
    if (hook && hook.parent === h) return;
    if (hook && hook.parent) hook.parent.remove(hook);
    if (!hookG) {
      const claw = G.tint(new THREE.TorusGeometry(0.045, 0.010, 5, 9, PI * 1.25), 0x9aa3aa, 0, 0, 0); claw.rotateZ(-0.6); claw.translate(0.045, HOOK - 0.05, 0);
      hookG = G.merge([G.cyl(0.015, 0.017, HOOK - 0.06, 7, 0xb99663, 0, HOOK / 2 - 0.03, 0), G.cyl(0.019, 0.019, 0.10, 7, 0x9aa3aa, 0, HOOK - 0.07, 0), G.cyl(0.008, 0.011, 0.07, 6, 0x9aa3aa, 0, HOOK - 0.01, 0), claw]);
    }
    hook = new THREE.Mesh(hookG, G.material()); hook.castShadow = true; hook.name = "isle-hook"; hook.userData.dynamic = true; h.add(hook); stowHook(1);
  }
  function stowHook(k) { if (hook) { hook.position.lerp(HOOKAT, k); hook.quaternion.slerp(HOOKLIE, k); } }
  function cord() { if (!cordG) cordG = G.merge([G.cyl(0.0095, 0.0095, 1, 5, 0xcdb98a, 0, -0.5, 0)]); const m = new THREE.Mesh(cordG, G.material()); m.visible = false; m.frustumCulled = false; m.userData.dynamic = true; m.name = "isle-cord"; L.root().add(m); return m; }
  const _s0 = V(), DOWN = new THREE.Vector3(0, -1, 0);
  function span(m, a, b) { const l = a.distanceTo(b); m.visible = l > 0.015; if (!m.visible) return; m.position.copy(a); m.quaternion.setFromUnitVectors(DOWN, _s0.copy(b).sub(a).divideScalar(l)); m.scale.set(1, l, 1); }
  function lose(list) { for (const m of list) if (m && m.parent) m.parent.remove(m); }

  /* ======================================================================
     THE WORK. One job at a time, a generator like everybody else's day: it
     owns your feet (you are held at her rail, and go where she goes) and your
     hands, and puts back whatever it was in the middle of if it is ended.
     ====================================================================== */
  let JOB = null, WET = null;                 // WET: the pot that came up, whose coil and float still lie loose on the deck
  function start(gen) {
    if (JOB) return; JOB = gen; G.pin = true;
    if (CBZ.cityHolster && CBZ.playerArmed) { try { if (CBZ.playerArmed()) CBZ.cityHolster(true); } catch (e) {} }
  }
  function stop() { const j = JOB; JOB = null; G.pin = false; if (j) { try { j.return(); } catch (e) { console.error("[isles pots]", e); } } }
  function broken() {
    const P = CBZ.player; if (!hull() || P.dead || (P.ko || 0) > 0 || P.driving || (P._phys && P._phys.down > 0)) return true;
    if (CBZ.citySwimState) { try { const s = CBZ.citySwimState(); return !!(s && s.swimming); } catch (e) {} }
    return false;
  }
  // your feet: walked to the rail, then hers
  function feet(J, dt) {
    const P = CBZ.player, grp = CBZ.playerChar.group; J.h.updateWorldMatrix(true, false); _r.set(J.s * FEET, DECK, Z0).applyMatrix4(J.h.matrixWorld);
    const dx = _r.x - P.pos.x, dz = _r.z - P.pos.z, d = Math.hypot(dx, dz);
    if (J.on || d < 0.03) { J.on = true; P.pos.x = _r.x; P.pos.y = _r.y; P.pos.z = _r.z; P.vy = 0; } else { const st = Math.min(d, 1.6 * dt); P.pos.x += dx / d * st; P.pos.z += dz / d * st; }
    J.yaw = M.yaw(J.h) + J.s * PI / 2; grp.rotation.y += wrap(J.yaw - grp.rotation.y) * (1 - Math.exp(-11 * dt));
  }
  // secs of it with your feet held; f(share of it done, dt)
  function* beat(J, secs, f) { for (let t = 0; t < secs;) { const dt = yield; t = Math.min(secs, t + dt); feet(J, dt); f(t / secs, dt, t); } }
  function* toRail(J) { for (let t = 0; t < 1.7 && !(J.on && t > 0.25);) { const dt = yield; t += dt; feet(J, dt); } J.on = true; }
  // which way along her his right and his left are when he faces out over side s
  function lay(J, arm) { return -J.s * M.side(CBZ.playerChar, arm); }
  function hand(how, w) { return { p: V(), n: V(), f: V(), w: w || 0, how: how || "plant" }; }
  function hands(J, how, w) { return { on: J.h, bob: 0, lean: 0, yaw: 0, nod: 0.1, rate: 13, l: hand(how, w), r: hand(how, w) }; }
  // his palm on the end of a pot at C (both hands: as he carries it)
  function atEnd(J, e, C, S, z) { e.p.set(C.x, C.y + S.h * 0.42, C.z + z * S.w / 2); e.n.set(0, -0.1, z); e.f.set(J.s, -0.2, 0); }
  // his palm under a coil, or against the inboard face of a pot
  function under(J, e, p, z) { e.p.set(p.x, p.y - 0.006, p.z + z * 0.05); e.n.set(0, -1, 0); e.f.set(J.s, 0, 0); }
  function against(J, e, C, S, z, up) { e.p.set(C.x - J.s * (S.d / 2 + 0.004), C.y + S.h * 0.70 + up, C.z + z * 0.12); e.n.set(-J.s, 0.1, 0); e.f.set(0, 1, 0); }
  function inHull(h, o, out) { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return toHull(h, e[12], e[13], e[14], out); }

  /* ---- OVER SHE GOES --------------------------------------------------------- */
  function* dropIt(it, s) {
    const h = hull(), ch = CBZ.playerChar, ME = G.me(), J = { h: h, s: s, on: false, yaw: 0 }, S = it.spec, cd = [cord(), cord()], twist = M.side(ch, "la");
    let gear = null, gone = false, fl = null;
    try {
      yield* toRail(J); if (G.holding(ME) !== it) return;
      // out of his arms and into her frame, just where it is
      const p0 = inHull(h, it.obj, V()), y0 = wrap(M.yaw(it.obj) - M.yaw(h)), y1 = Math.abs(wrap(PI / 2 - y0)) <= PI / 2 ? PI / 2 : -PI / 2, C = p0.clone(), zl = lay(J, "la"), zr = lay(J, "ra");
      G.letGo(ME); G.rest(it, p0.x, p0.y, p0.z, y0, h); it.hidden = true;
      const H = hands(J, "plant", 1); atEnd(J, H.l, C, S, zl); atEnd(J, H.r, C, S, zr); M.hold(ch, H);
      // onto the rail
      yield* beat(J, 0.55, function (t) {
        const u = ease(t); C.set(mix(p0.x, s * 0.80, u), mix(p0.y, RAILY, u) + 0.07 * Math.sin(PI * u), mix(p0.z, Z0, u)); it.obj.position.copy(C); it.obj.rotation.set(0, y0 + wrap(y1 - y0) * u, 0);
        atEnd(J, H.l, C, S, zl); atEnd(J, H.r, C, S, zr); H.lean = 0.26 * u;
      });
      snd("thud", CBZ.player.pos.x, CBZ.player.pos.z, 0.4);
      // the coil and the float into his left hand: off its lid, or up off the deck where they lie since it came aboard
      if (WET && WET.it === it) { gear = WET.gear; WET = null; } else { gear = it.gear || G.gear(!!(it.q & HIS)); it.gear = null; inHull(h, gear.parent ? gear : it.obj, _p); if (!gear.parent || gear.parent === h) _p.y += S.h; h.add(gear); gear.position.copy(_p); gear.rotation.set(0, 0, 0); }
      const g0 = gear.position.clone(), lh = V().set(s * 0.52, DECK + 0.98, Z0 + zl * 0.30), r0 = V(), l0 = H.l.p.clone();
      yield* beat(J, 0.62, function (t) {
        const u = ease(t / 0.38), k = ease((t - 0.36) / 0.64); gear.position.lerpVectors(g0, lh, k); gear.position.y += 0.10 * Math.sin(PI * k);
        under(J, H.l, gear.position, zl); H.l.p.lerpVectors(l0, H.l.p, u); atEnd(J, H.r, C, S, zr); r0.copy(H.r.p); against(J, H.r, C, S, zr, 0); H.r.p.lerpVectors(r0, H.r.p, k); H.lean = 0.26 - 0.10 * k; H.yaw = 0.10 * u * (1 - k) * twist;
      });
      // the shove: slow, slower, gone
      yield* beat(J, 0.48, function (t) {
        const u = Math.pow(t, 1.9); C.set(s * mix(0.80, 1.22, u), RAILY - 0.10 * u * u, Z0); it.obj.position.copy(C); it.obj.rotation.set(0, y1, 0); it.obj.rotateOnWorldAxis(_a.set(0, 0, 1), -s * 0.80 * u * u);
        against(J, H.r, C, S, zr, 0.16 * u); H.lean = 0.16 + 0.34 * u; H.yaw = 0.26 * u * twist;
      });
      // it is the sea's now
      const o = it.obj, w = V(), q = new THREE.Quaternion(), ent = V(), v = V().set(s, 0, 0).transformDirection(h.matrixWorld).multiplyScalar(1.25), ax = V().set(0, 0, 1).transformDirection(h.matrixWorld);
      o.updateWorldMatrix(true, false); o.matrixWorld.decompose(w, q, _c); L.root().add(o); o.position.copy(w); o.quaternion.copy(q); it.on = null; gone = true; v.y = -0.5;
      const pay = clamp(0.8 + depth(w.x, w.z) * 0.032, 1.0, 2.0); let wet = false, sunk = 0, tick = 0;
      for (let t = 0; t < pay + 0.25 || !wet;) {
        const dt = yield; t += dt; feet(J, dt);
        if (!wet) {
          v.y -= 9.8 * dt; o.position.addScaledVector(v, dt); o.rotateOnWorldAxis(ax, -s * 2.3 * dt);
          if (o.position.y < sea(o.position.x, o.position.z) + 0.02 || t > 1.4) { wet = true; ent.copy(o.position); splash(ent.x, ent.z, 0.75); snd("splash", ent.x, ent.z, 0.8); }
        } else {
          sunk += dt; const k = Math.exp(-3 * dt); v.x *= k; v.z *= k; o.position.x += v.x * dt; o.position.z += v.z * dt; o.position.y -= (0.7 + 0.9 * Math.min(1, sunk)) * dt; if (sunk > 1.5) o.visible = false;
          if ((tick -= dt) < 0) { tick = 0.24; ripple(ent.x, ent.z, 0.22 + 0.14 * Math.random()); if (Math.random() < 0.5) snd("cloth", ent.x, ent.z, 0.25); }
        }
        // the line runs out off his hand, and the coil goes down to its last turns
        const k = clamp((t - 0.1) / pay, 0, 1); gear.coil.scale.set(1 - 0.35 * k, 1 - 0.85 * k, 1 - 0.35 * k); gear.position.copy(lh); if (wet) gear.position.y += 0.012 * Math.sin(t * 34) * (1 - k);
        H.r.w *= Math.exp(-9 * dt); H.lean += (0.10 - H.lean) * (1 - Math.exp(-5 * dt)); H.yaw *= Math.exp(-4 * dt); under(J, H.l, gear.position, zl);
        gear.updateWorldMatrix(true, false); _a.setFromMatrixPosition(gear.matrixWorld); _b.set(s * (RAIL + 0.02), RAILY + 0.02, Z0).applyMatrix4(h.matrixWorld); if (wet) _p.set(ent.x, sea(ent.x, ent.z) - 0.05, ent.z); else _p.copy(o.position); span(cd[0], _a, _b); span(cd[1], _b, _p);
      }
      const rec = { i: L.arena().id, x: +w.x.toFixed(1), z: +w.z.toFixed(1), t: +L.days().toFixed(4), n: (it.q | 0) & 15 }; G.remove(it); L.state().pots.push(rec); L.save("pot");
      // the float last: back, and out past the rail
      const back = V().set(s * 0.20, DECK + 0.86, Z0 + zl * 0.44), out = V().set(s * 0.86, DECK + 1.28, Z0 + zl * 0.18), n0 = H.l.n.clone(), m0 = gear.float; gear.coil.visible = false; cd[0].visible = false;
      yield* beat(J, 0.54, function (t) {
        const u = ease(t / 0.54), k = t < 0.54 ? 0 : Math.pow((t - 0.54) / 0.46, 1.5); gear.position.lerpVectors(lh, back, u).lerp(out, k); m0.position.lerp(_a.set(0, 0.03, 0), 0.3); m0.rotation.set(0, 0, zl * PI / 2, "YXZ");
        H.l.p.copy(gear.position); H.l.p.y += 0.04; H.l.n.set(0, 0.2, zl).lerp(n0, 1 - u); H.l.f.set(s, 0.2, 0); H.lean = 0.02 + 0.30 * k; H.yaw = (0.30 * u - 0.55 * k) * twist;
      });
      m0.updateWorldMatrix(true, false); m0.matrixWorld.decompose(_b, q, _c); fl = addFloat({ rec: rec, isle: rec.i, x: _b.x, z: _b.z }); fl.held = true; fl.x0 = rec.x; fl.z0 = rec.z;
      const m = fl.m; m.position.copy(_b); m.quaternion.copy(q); lose([gear]); gear = null; v.set(s, 0, 0).transformDirection(h.matrixWorld).multiplyScalar(2.5); v.y = 1.3; snd("whoosh", m.position.x, m.position.z, 0.3);
      for (let t = 0; t < 1.3;) {
        const dt = yield; t += dt; feet(J, dt); v.y -= 9.8 * dt; m.position.addScaledVector(v, dt); m.rotateX(4 * dt); H.l.w *= Math.exp(-7 * dt); H.lean *= Math.exp(-5 * dt); H.yaw *= Math.exp(-6 * dt);
        if (m.position.y < sea(m.position.x, m.position.z)) { splash(m.position.x, m.position.z, 0.24); snd("water", m.position.x, m.position.z, 0.5); break; }
      }
      fl.x = m.position.x; fl.z = m.position.z; fl.up = 0; fl.held = false;
      yield* beat(J, 0.22, function (t, dt) { H.l.w *= Math.exp(-9 * dt); H.lean *= Math.exp(-7 * dt); });
    } finally {
      M.hold(ch, null); lose(cd); if (gear) lose([gear]); if (fl) fl.held = false;
      if (!it.gone && gone) G.remove(it);                                                   // (under water already; it is lost)
      else if (!it.gone && G.holding(ME) !== it) { it.hidden = false; it.obj.visible = true; if (it.spec.look) it.spec.look(it); aboard(it); }
    }
  }
  // put away on her deck, or if there is no room for it there, let fall where it is
  function aboard(it) { if (G.aboard && G.aboard(it, true)) return; G.settle(it); G.rest(it, it.x, it.y, it.z, 0, null); it.fall = 0.01; }

  /* ---- UP IT COMES ------------------------------------------------------------- */
  function* haulIt(f) {
    const h = hull(), ch = CBZ.playerChar, ME = G.me(); h.updateWorldMatrix(true, false); toHull(h, f.x, sea(f.x, f.z), f.z, _a);
    const s = _a.x < 0 ? -1 : 1, J = { h: h, s: s, on: false, yaw: 0 }, cd = [cord(), cord(), cord(), cord()], m = f.m, twist = M.side(ch, "la"), zl = lay(J, "la"), zr = lay(J, "ra");
    let gear = null, it = null, done = false; f.held = true; hookOn(h);
    try {
      // the hook up off the side deck and out to the float
      const H = hands(J, "grip", 0), hip = V().set(s * (FEET + 0.24), DECK + 1.0, Z0), tip = V(), dir = V(), fw = V(), k0 = hook.position.clone(), kq = hook.quaternion.clone(); H.rate = 12;
      const pole = function (u) {
        dir.copy(tip).sub(hip); const far = dir.length(); dir.divideScalar(far || 1); _b.copy(tip).addScaledVector(dir, 0.05 - HOOK); hook.position.lerpVectors(k0, _b, u); hook.quaternion.copy(kq).slerp(_q.setFromUnitVectors(UP, dir), u);
        // (a pole's length less the way out to it is how much of it is behind him)
        _b.copy(UP).applyQuaternion(hook.quaternion); const a = clamp(HOOK - 0.05 - far, 0.10, HOOK - 0.9);
        for (const e of [H.l, H.r]) { const z = e === H.l ? zl : zr; e.p.copy(hook.position).addScaledVector(_b, e === H.l ? a + 0.46 : a - 0.04); e.n.set(0, 0.25, z); e.n.addScaledVector(_b, -e.n.dot(_b)).normalize(); e.f.crossVectors(_b, e.n); if (e.f.y < 0) e.f.negate(); e.p.addScaledVector(e.n, 0.018); }
      };
      const where = function () { toHull(h, f.x, f.y + 0.12, f.z, fw); };
      bob(f, 0); M.hold(ch, H);
      for (let t = 0; t < 1.7;) {
        const dt = yield; t += dt; feet(J, dt); bob(f, dt); where(); if (Math.hypot(fw.x, fw.z - Z0) > 4.8) return;
        const k = ease((t - 0.32) / 0.75); tip.set(s * 1.15, 1.35, Z0 + zl * 0.2).lerp(fw, k); tip.y += 0.25 * Math.sin(PI * k); pole(ease(t / 0.42)); H.l.w += (1 - H.l.w) * (1 - Math.exp(-14 * dt)); H.r.w = H.l.w; H.lean = 0.10 + 0.26 * k; if (J.on && k >= 1) break;
      }
      J.on = true; snd("click", f.x, f.z, 0.5); ripple(f.x, f.z, 0.3);
      // and in to her side with it
      const a = fw.clone(); yield* beat(J, Math.max(0.55, Math.hypot(a.x - s * 1.22, a.z - Z0) * 0.42), function (t, dt) {
        const u = ease(t); _p.set(mix(a.x, s * 1.22, u), 0, mix(a.z, Z0, u)).applyMatrix4(h.matrixWorld); f.x = _p.x; f.z = _p.z; bob(f, dt); m.rotation.set(0.3 * Math.sin(PI * u), m.rotation.y, 0); where(); tip.copy(fw); pole(1); H.lean = 0.36 - 0.16 * u; H.yaw = 0.16 * u * twist; if (Math.random() < dt * 6) ripple(f.x, f.z, 0.22);
      });
      // the hook goes down; his left hand has the float, and it comes in over the rail with the first of the line
      gear = G.gear(blue(f)); gear.coil.scale.set(0.65, 0.12, 0.65); gear.float.visible = false; gear.position.set(-s * 0.34, DECK + 0.005, Z0 + zl * 0.06); h.add(gear);
      const lie = V().copy(gear.float.position).add(gear.position), e0 = gear.float.rotation, l0 = H.l.p.clone(), ft = V(); h.add(m);
      yield* beat(J, 0.95, function (t, dt) {
        stowHook(1 - Math.exp(-9 * dt)); const u = ease((t - 0.10) / 0.86), up = ease(u * 2.3), in1 = ease(u * 2 - 0.30), dn = ease((u - 0.52) / 0.48); toHull(h, f.x, sea(f.x, f.z), f.z, _p);
        ft.set(mix(s * 1.22, s * 0.62, in1), mix(_p.y + 0.05, DECK + 1.12, up), Z0 + zl * 0.12 * in1).lerp(lie, dn); m.position.copy(ft); m.rotation.set(e0.x * dn, e0.y * dn, e0.z * ease(u * 1.5), "YXZ");
        H.l.p.copy(ft); H.l.p.y += 0.10 * (1 - dn) + 0.03; H.l.p.lerpVectors(l0, H.l.p, ease(t / 0.22)); H.l.n.set(0, 0.2, zl); H.l.f.set(s, 0, 0); H.r.w *= Math.exp(-8 * dt);
        H.lean = 0.34 * (1 - u) + 0.44 * Math.sin(PI * dn); H.bob = -0.12 * Math.sin(PI * dn); H.yaw *= Math.exp(-5 * dt);
        if (u > 0.3) { _a.copy(ft).applyMatrix4(h.matrixWorld); _b.set(s * (RAIL + 0.02), RAILY + 0.03, Z0).applyMatrix4(h.matrixWorld); span(cd[1], _a, _b); span(cd[0], _b, _p.set(f.x, sea(f.x, f.z) - 0.05, f.z)); }
      });
      h.remove(m); gear.float.visible = true;
      // hand over hand
      const N = Math.round(clamp(1.8 + depth(f.x0, f.z0) * 0.10, 2.5, 5.5) * 2) / 2, K = { rail: V(), out: V(), s: 0, w: 0, yaw: J.yaw, l: V(), r: V() }, en = V(), top = V(), n = f.his ? 2 + (hash(today(), f.k, 23) > 0.45 ? 1 : 0) : catchOf(f.rec); let half = 0, out = false;
      M.hold(ch, null); M.haul(ch, K);
      while (K.s < N) {
        const dt = yield; feet(J, dt); K.yaw = J.yaw; K.w = Math.min(1, K.w + dt * 3.2); K.s = Math.min(N, K.s + dt * 0.86 * (K.s > N - 0.8 ? 0.72 : 1) * (1 + 0.42 * Math.cos(4 * PI * K.s)) * K.w);
        K.rail.set(s * (RAIL + 0.01), RAILY + 0.03, Z0).applyMatrix4(h.matrixWorld); K.out.set(s * 0.80, -0.60, 0).transformDirection(h.matrixWorld); en.set(s * 1.20, 0, Z0).applyMatrix4(h.matrixWorld); const y = en.y = sea(en.x, en.z);
        if (Math.floor(K.s * 2) !== half) { half = Math.floor(K.s * 2); snd("cloth", en.x, en.z, 0.4); ripple(en.x, en.z, 0.26); }
        const c = clamp(K.s / N, 0, 1), p = K.s - (N - 1); gear.coil.scale.set(0.65 + 0.35 * c, 0.12 + 0.88 * c, 0.65 + 0.35 * c); top.copy(en);
        // the last of it: something pale under the surface, and then it is out, streaming
        if (p > 0) {
          if (!it) { it = G.item("pot", { x: en.x, y: y - 2, z: en.z, own: "mine", q: n | (blue(f) ? HIS : 0), bare: true }); it.hidden = true; }
          top.y = mix(y - 2.1, K.rail.y - it.spec.h - 0.06, ease(p)); it.obj.position.copy(top); it.obj.rotation.set(0.10 * Math.sin(K.s * 7), M.yaw(h) + PI / 2, 0.22 * (1 - p) + 0.05 * Math.sin(K.s * 9)); top.y += it.spec.h;
          if (!out && top.y > y) { out = true; splash(en.x, en.z, 0.5); snd("splash", en.x, en.z, 0.6); }
          if (out && Math.random() < dt * 14) ripple(en.x + (Math.random() - 0.5) * 0.4, en.z + (Math.random() - 0.5) * 0.4, 0.14);
        }
        if (K.l.lengthSq() && K.r.lengthSq()) { const lead = K.l.distanceToSquared(K.rail) < K.r.distanceToSquared(K.rail) ? K.l : K.r; gear.updateWorldMatrix(true, false); _p.setFromMatrixPosition(gear.matrixWorld); _p.y += 0.10; span(cd[0], K.rail, top); span(cd[1], K.rail, lead); span(cd[2], lead, lead === K.l ? K.r : K.l); span(cd[3], lead === K.l ? K.r : K.l, _p); }
      }
      if (!it) return;
      // both hands to it, and in onto the rail
      const c0 = inHull(h, it.obj, V()), C = c0.clone(), W = hands(J, "plant", 0), S = it.spec; M.haul(ch, null); lose(cd); G.rest(it, c0.x, c0.y, c0.z, PI / 2, h); it.hidden = true; done = true; M.hold(ch, W);
      const ST = L.state(); if (f.rec) { const i = ST.pots.indexOf(f.rec); if (i >= 0) ST.pots.splice(i, 1); } else { const T = ST.his || (ST.his = {}); (T[f.isle] || (T[f.isle] = [null, null, null]))[f.k] = today(); seenAt(f); }
      dropFloat(f); WET = { it: it, gear: gear, from: null, t: 0 }; gear = null; L.save("pot");
      yield* beat(J, 0.46, function (t, dt) { const u = ease(t); C.set(mix(c0.x, s * 0.88, ease(t * 1.4 - 0.4)), mix(c0.y, RAILY, ease(t * 1.5)) + 0.05 * Math.sin(PI * u), mix(c0.z, Z0, u)); it.obj.position.copy(C); atEnd(J, W.l, C, S, zl); atEnd(J, W.r, C, S, zr); W.l.w = W.r.w = ease(t / 0.4); W.lean = 0.40; W.bob = -0.08 * (1 - u); });
      snd("thud", CBZ.player.pos.x, CBZ.player.pos.z, 0.5); it.hidden = false; M.hold(ch, null);
      if (G.lift(ME, it)) while (G.busy(ME)) feet(J, yield); else aboard(it);
    } finally {
      M.hold(ch, null); M.haul(ch, null); lose(cd); if (gear) lose([gear]); stowHook(1); f.held = false;
      if (it && !it.gone) { if (!done) G.remove(it); else if (it.hidden) { it.hidden = false; aboard(it); } }
      if (FL.indexOf(f) >= 0) { if (m.parent !== L.root()) L.root().add(m); f.up = 0; f.y = null; }          // (let go of: it is in the water again)
    }
  }
  // his pot, and somebody who can see whose it is
  function seenAt(f) {
    const sk = "skipper:" + f.isle; let who = null; L.knows(sk, "light", 1);                    // (he will find one light in any case)
    for (const p of L.persons()) {
      const q = p.ped; if (!q || p.off > 0 || q.dead) continue; const d = Math.hypot(q.pos.x - f.x, q.pos.z - f.z);
      if (d < (q._npcAttached ? 170 : 95) && !(CBZ.wallBetween && CBZ.wallBetween(q.pos.x, q.pos.z, f.x, f.z, q.pos.y + 1.5))) { who = p; if (p.id === sk) break; }
    }
    if (!who) return;
    L.like(sk, -4); L.knows(sk, "light", null); L.debt(sk, 45); L.say(who, "Those are not your pots!", { act: "stop", ear: 180 });
    if (CBZ.cityCrime) { try { CBZ.cityCrime(45, { x: f.x, z: f.z, type: "theft" }); } catch (e) {} }
  }

  /* The coil and the float that came aboard loose go back on the lid when the
     pot is put down on her deck; carried ashore, they go with it. */
  function wetTick(dt) {
    const W = WET; if (!W || JOB) return; const it = W.it, h = hull();
    if (it.gone) { lose([W.gear]); WET = null; return; }
    let on = !h || (!onDeck(h) && !atHelm());
    if (!on && !it.held && it.on === h) {
      if (!W.from) W.from = W.gear.position.clone(); W.t += dt; const u = ease(W.t / 0.42), p = it.obj.position; W.gear.position.set(mix(W.from.x, p.x, u), mix(W.from.y, p.y + it.spec.h, u) + 0.22 * Math.sin(PI * u), mix(W.from.z, p.z, u)); on = u >= 1;
    }
    if (on) { lose([W.gear]); WET = null; it.bare = false; it.spec.look(it); }
  }

  /* ---- WHAT YOUR HANDS ARE OFFERED ------------------------------------------------ */
  // (nobody drops a line where boats come in)
  function harborWater(x, z) { const q = L.quay(L.arena()); return !!q && x > q.x0 - 34 && x < q.x1 + 66 && z > q.z0 - 20 && z < q.z1 + 60; }
  G.spots(function (it, px, pz) {
    if (it.kind !== "pot" || JOB || L.state().pots.length >= MAX) return null; const h = hull(); if (!h || !slow() || !onDeck(h) || harborWater(px, pz) || depth(px, pz) < 5) return null;
    const s = _a.x < 0 ? -1 : 1; return [{ x: s * 0.86, y: RAILY, z: Z0, on: h, label: "Drop it over", reach: 3.4, before: function () { start(dropIt(it, s)); return false; } }];
  });
  const ONE = { x: 0, z: 0, f: null }, _one = [ONE];
  // the nearest float the hook would reach, from the place he works at
  function alongside() {
    const h = hull(); if (JOB || !h || !L.arena() || !slow() || G.holding(G.me())) return null; h.updateWorldMatrix(true, false); ONE.f = null; let bd = 1.55;
    for (const f of FL) { if (f.held || !near(f.x, f.z, 9)) continue; toHull(h, f.x, f.m.position.y, f.z, _b); const d = Math.hypot(Math.max(0, Math.abs(_b.x) - 1.2), Math.max(0, Math.abs(_b.z - Z0) - 0.4)); if (d < bd) { bd = d; ONE.f = f; } }
    if (!ONE.f) return null; ONE.x = ONE.f.x; ONE.z = ONE.f.z; return _one;
  }
  const FIT = CBZ.islandFit;
  if (FIT && FIT.fixtures) {
    const offer = function (id, reach, driving, list, go) {
      FIT.fixtures(id, { prio: 12, look: false, driving: driving, list: list, reach: function () { return reach; }, dot: function () { return -1; }, name: function () { return G.GOODS.pot.name; }, verbs: [{ id: id + "-haul", slot: "e", prio: 22, label: "Haul", onSelect: function (o) { if (o.f && !o.f.held && !JOB && go()) start(haulIt(o.f)); } }] });
    };
    offer("isle-float", 5.4, false, function () { return G.freeHands() && onDeck(hull()) ? alongside() : null; }, function () { return true; });
    // from the wheel: he gets up to do it
    offer("isle-float-helm", 6.4, true, function () { return atHelm() ? alongside() : null; }, function () { return !!(CBZ.boatStandUp && CBZ.boatStandUp(B.car)); });
  }

  CBZ.onUpdate(46.75, function (dt) {
    const A = L.arena();
    if (!A || !L.quay(A)) { if (JOB) stop(); while (FL.length) dropFloat(FL[0]); if (WET) { lose([WET.gear]); WET = null; } isle = null; return; }
    if (CBZ.game.state !== "playing") return; dt = Math.min(dt || 0, 0.1);
    if (isle !== A.id) { if (JOB) stop(); isle = A.id; sync = 0; }
    if (!JOB && (sync -= dt) <= 0) { sync = 0.7; match(A); const h = hull(); if (h && near(B.car.pos.x, B.car.pos.z, 60)) hookOn(h); }
    ride(dt); wetTick(dt);
    if (!JOB) return;
    if (broken()) { stop(); return; }
    let r = null; try { r = JOB.next(dt); } catch (e) { console.error("[isles pots]", e); stop(); return; }
    if (r.done) { JOB = null; G.pin = false; }
  });

  CBZ.islesPots = { HIS: HIS, floats: function () { return FL; }, busy: function () { return !!JOB; }, stop: stop, catchOf: catchOf, depth: depth, his: hisSpots };
})();
