/* ============================================================
   city/flak.js — THE GUNS ROUND A BASE, AND THE SKY OVER THEM.

   Old twin guns on a turning mount in a ring of sandbags, two men to each. The sky
   over a base is a drum: so far out, so high. Whoever is unwelcome in it (an army
   machine that is not his, four stars and up, his country at war with this one) gets
   the guns; an airliner on its timetable, or you in your own, does not.

   IT IS A CLOCK AND DICE, nothing is worked out about where you will be. While you are
   in the drum a number fills, 0 to 1 (`fill`); low down, fast or turning it fills
   slowly, with fewer guns more slowly, and outside it runs out in a few seconds. By
   that number black bursts appear round you, at first far off and ragged, then nearer
   and more often (`burst`); a near one takes some of the hull (CBZ.airCraftDamage).
   The guns are the picture of it: they turn about your way, flash and send light up.

   AGAINST IT  fly round the red ring on the map, stay low, or take the guns out: a gun
   that is wrecked, or has nobody left at it, takes its share with it. Their men are the
   battery's (city/battery.js): they run to the guns when it starts, and until they are
   there nothing fires.

   YOU AT ONE  the mount is city/gunmount.js's, so it is any other gun you take hold of:
   it looks where you look, your trigger is its trigger.

     if (CBZ.fortBattery && CBZ.fortBattery.ring) ELSEWHERE.push(CBZ.fortBattery.ring);
  CBZ.flak = { raise(o) (a generator) o: { id, nation, root, host, at: [[x, z]],
                          saved(i), save(i, on) }        guns in local metres
                  crew(id, i, [man, man]), seat(id, i, n) -> { x, z, yaw } local
                          crewed(i) (whose men are no persons of the city: is somebody at it?), angry() }
                  drop(id), hot(id), duty(man), zones(), rules, audit() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const T = function () { return window.THREE; }, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const RADIUS = 760, CEILING = 950, HOLD = 9, MAN_T = 15, SOUND = 343, TRACERS = 32;
  let seed = 90917; const rnd = function () { seed = (Math.imul(seed, 48271) >>> 0) % 2147483647; return seed / 2147483647; };

  // ---- THE RULE, plain numbers -------------------------------------------------------------------------------
  // how much the number changes in a second. s: { inside, share 0..1 of the guns, up (m over the ground), v (m/s), turn (rad/s) }
  function fill(s) {
    if (!s.inside || !(s.share > 0)) return -1 / 7; const low = clamp((s.up - 35) / 130, 0, 1), fast = 1 / (1 + Math.max(0, s.v - 25) / 130), turn = 1 - 0.65 * clamp(Math.abs(s.turn) / 0.7, 0, 1);
    return low <= 0 ? -1 / 14 : s.share * (0.12 + 0.88 * low) * fast * turn / 9;
  }
  // the next burst: after how long, how far from you, and what it costs. r1, r2: dice
  function burst(level, share, r1, r2) { const R = 95 - 70 * level, d = R * (0.45 + 0.75 * r1); return { wait: (1.5 - 1.15 * level) * (0.7 + 0.6 * r2) / Math.max(0.3, share), d: d, hurt: d < 19 ? (1 - d / 24) * 15 : 0 }; }
  const rules = { fill: fill, burst: burst, RADIUS: RADIUS, CEILING: CEILING };

  // ---- THE GUN ------------------------------------------------------------------------------------------------
  const G = { name: "Flak gun", rof: 5, burst: 9, pause: 1, belt: 40, change: 5, range: 1100, v: 820, man: 60, car: 30, kg: 0, mountKg: 0, roundKg: 0, slew: 1.1, lift: 0.9, up: 1.42, down: -0.06, voice: "LMG", bare: true, sound: "tank_cannon", pitch: 1.75, loud: 0.6, high: 1.18, recoil: 0.16, air: 26, make: gun };
  function gun() {
    const K = CBZ.fortBattery && CBZ.fortBattery.kit; if (!K) return null; const t = new (T().Group)(), g = new (T().Group)(), tube = new (T().Group)(), muz = new (T().Object3D)(), k = K.k, cyl = K.cyl, B = new K.Fuse(), o = k("olive"), od = k("oliveD"), st = k("steel"), d = k("dark");
    // what turns: the round floor, two cheeks, the wheels to crank, a plate either side of the barrels
    B.add(cyl(0.62, 0.7, 0.12, 20), od, 0, -0.66, 0); B.add(cyl(0.2, 0.3, 0.5, 14), o, 0, -0.4, 0);
    [-1, 1].forEach(function (s) { B.box(o, s * 0.34, -0.08, 0, 0.06, 0.62, 0.5); B.add(cyl(0.11, 0.11, 0.05, 12), st, s * 0.385, 0, 0, 0, 0, Math.PI / 2); B.box(o, s * 0.74, 0.06, 0.52, 0.72, 0.95, 0.035, -s * 0.18, -0.12); B.box(d, s * 0.62, 0.3, 0.5, 0.26, 0.05, 0.06, -s * 0.18, -0.12); B.add(new (T().TorusGeometry)(0.13, 0.014, 5, 14), st, s * 0.5, -0.1, -0.3, 0, 0.3); K.rod(B, st, [s * 0.36, -0.12, -0.05], [s * 0.5, -0.1, -0.3], 0.022); });
    B.box(d, 0.62, -0.62, -0.62, 0.34, 0.05, 0.32); K.rod(B, st, [0.4, -0.6, -0.2], [0.62, -0.64, -0.6], 0.05); B.fuse(t, "flak:mount");
    // what rises and kicks: two breeches with the clips in them, two long barrels in their springs, the ring to look through
    const C = new K.Fuse();
    [-1, 1].forEach(function (s) { const x = s * 0.16; C.box(d, x, 0, -0.12, 0.17, 0.24, 0.72); C.add(cyl(0.062, 0.062, 0.62, 12), st, x, 0, 0.52, 0, Math.PI / 2); for (let i = 0; i < 7; i++) C.add(cyl(0.07, 0.07, 0.028, 10), d, x, 0, 0.28 + i * 0.085, 0, Math.PI / 2); C.add(cyl(0.03, 0.042, 1.7, 12), st, x, 0, 1.6, 0, Math.PI / 2); C.add(cyl(0.062, 0.036, 0.24, 12), d, x, 0, 2.52, 0, Math.PI / 2); for (let i = 0; i < 4; i++) C.add(cyl(0.026, 0.026, 0.3, 8), k("yellow"), x, 0.23, -0.3 + i * 0.075); C.box(st, x, 0.16, -0.19, 0.09, 0.1, 0.36); });
    C.box(o, 0, -0.02, 0, 0.56, 0.12, 0.3); C.add(new (T().TorusGeometry)(0.13, 0.009, 5, 18), d, -0.4, 0.34, 0.3); C.box(d, -0.4, 0.34, 0.3, 0.25, 0.008, 0.008); C.box(d, -0.4, 0.34, 0.3, 0.008, 0.25, 0.008); K.rod(C, st, [-0.3, 0.0, 0.25], [-0.4, 0.22, 0.3], 0.02);
    C.fuse(tube, "flak:barrels"); g.name = "gun"; tube.name = "tube"; muz.name = "muzzle"; muz.position.set(0.16, 0, 2.68); tube.add(muz); g.add(tube); t.add(g); return t;
  }

  // ---- THE PLACES ---------------------------------------------------------------------------------------------
  const ZONES = {}, S = { level: 0, lx: 0, ly: 0, lz: 0, v: 0, turn: 0, h: null, near: 0, n: 0, bang: 0, craft: null };
  const ELSEWHERE = [], LATER = [];                                   // sounds on their way: { t, f }
  /* o.at: the guns; each gets a ring of bags, a cross of steel to stand on, boxes of
     rounds, and a mount of gunmount.js's on a body that never moves */
  function* raise(o) {
    const K = CBZ.fortBattery && CBZ.fortBattery.kit, GM = CBZ.gunMount; if (!K || !GM || !GM.fit || !o.at.length) return; GM.GUNS.flak = G; const old = ZONES[o.id]; if (old) old.guns.forEach(clear);
    const mid = o.host.toWorld(o.x || 0, o.z || 0), y0 = o.y || 0, Z = ZONES[o.id] = { parts: [], id: o.id, nation: o.nation, x: mid.x, z: mid.z, r: o.r || RADIUS, top: o.top || CEILING, y: y0, hot: 0, since: 0, share: 0, busy: false, guns: [], o: o }, B = new K.Fuse(), L = [];
    o.at.forEach(function (p) {
      // (open on the side the men come from: p[2], the angle from +x toward +z)
      const gap = p[2] == null ? 2.3 : p[2]; for (let i = 0; i < 23; i++) { const a = gap + 0.45 + (i + 0.5) / 23 * (Math.PI * 2 - 0.9), x = p[0] + Math.cos(a) * 2.7, z = p[1] + Math.sin(a) * 2.7; for (let h = 0; h < 5; h++) { const b = a + (h & 1 ? 0.11 : 0); L.push([p[0] + Math.cos(b) * 2.7, y0 + 0.1 + h * 0.185, p[1] + Math.sin(b) * 2.7, Math.atan2(-Math.cos(a), -Math.sin(a))]); } if (i % 2 === 0) { const s = o.host.solid(x, z, 0.9, 0.9, 0, 0.9, "sand"); if (s) s.mat = "sand"; } }
      [0, Math.PI / 2].forEach(function (a) { B.box(K.k("steel"), p[0], y0 + 0.08, p[1], 0.22, 0.14, 3.4, a + Math.PI / 4); }); for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; B.add(K.cyl(0.22, 0.26, 0.08), K.k("dark"), p[0] + Math.sin(a) * 1.62, y0 + 0.05, p[1] + Math.cos(a) * 1.62); } B.add(K.cyl(0.42, 0.5, 0.36, 18), K.k("oliveD"), p[0], y0 + 0.32, p[1]);
      for (let i = 0; i < 5; i++) { const a = -2.2 + i * 0.36; B.box(K.k(i % 2 ? "olive" : 0x6b6a45), p[0] + Math.cos(a) * 2.1, y0 + 0.16, p[1] + Math.sin(a) * 2.1, 0.6, 0.32, 0.34, -a + Math.PI / 2); } for (let i = 0; i < 9; i++) B.add(K.cyl(0.03, 0.03, 0.26, 7), K.k("yellow"), p[0] + 1.1 + (i * 37 % 10) * 0.07, y0 + 0.03, p[1] + 0.2 + (i * 53 % 10) * 0.09, i * 1.3, Math.PI / 2);
    });
    yield "flak:ground"; Z.parts.push(B.fuse(o.root, "flak-ground")); const im = new (T().InstancedMesh)(K.bagGeo(), K.k("sand"), L.length), d = new (T().Object3D)(); L.forEach(function (q, i) { d.position.set(q[0], q[1], q[2]); d.rotation.y = q[3]; d.updateMatrix(); im.setMatrixAt(i, d.matrix); }); im.instanceMatrix.needsUpdate = true; im.name = "flak-bags"; im.castShadow = im.receiveShadow = true; o.root.add(im); Z.parts.push(im); yield "flak:bags";
    const F = CBZ.fuelTanks || (CBZ.fuelTanks = []); for (let i = F.length - 1; i >= 0; i--) if (F[i]._flak === o.id) F.splice(i, 1);
    for (let i = 0; i < o.at.length; i++) {
      const p = o.at[i], w = o.host.toWorld(p[0], p[1]), g = new (T().Group)(); g.name = "flak-gun"; g.position.set(p[0], y0, p[1]); g.userData.dynamic = true; o.root.add(g);
      const car = { group: g, pos: new (T().Vector3)(w.x, y0, w.z), heading: 0, v: 0, dims: { width: 1.2, length: 1.2 }, _fixture: "flak", mods: null }, q = { i: i, Z: Z, car: car, m: null, wreck: null, men: [], dead: false, on: false, busy: 0, t: rnd() * 2, side: 1, wob: rnd() * 6 };
      q.tank = { _flak: o.id, kind: "gun", x: w.x, y: y0, z: w.z, r: 1.0, h: 1.9, hp: 150, scale: 0.45, leak: false, destroyed: false, blow: function () { if (o.save) o.save(i, true); down(q, true); } }; F.push(q.tank); Z.guns.push(q); down(q, !!(o.saved && o.saved(i))); yield "flak:gun";
    }
  }
  // a base nobody is near: its guns go with everything that is theirs
  function drop(id) { const Z = ZONES[id]; if (!Z) return; Z.guns.forEach(function (q) { clear(q); if (q.wreck) q.wreck.geometry.dispose(); if (q.car.group.parent) q.car.group.parent.remove(q.car.group); }); Z.parts.forEach(function (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); if (m.isInstancedMesh && m.dispose) m.dispose(); }); const F = CBZ.fuelTanks || []; for (let i = F.length - 1; i >= 0; i--) if (F[i]._flak === id) F.splice(i, 1); delete ZONES[id]; }
  function clear(q) { if (q.m && !q.m.dead && CBZ.gunMount) CBZ.gunMount.off(q.m, { why: "gone" }); q.m = null; }
  // it stands, or a black heap of it does
  function down(q, on) {
    const GM = CBZ.gunMount, K = CBZ.fortBattery.kit; q.dead = !!on; q.tank.destroyed = !!on; q.tank.detonateQueued = false;
    if (!on) { q.tank.hp = 150; if (q.wreck) q.wreck.visible = false; if (!q.m || q.m.dead) { q.m = GM.fit(q.car, { x: 0, y: 0, z: 0, on: "bed", gun: "flak", shield: false, rounds: 600 }); if (q.m) { q.m.pitch = 0.5; q.m.yaw = q.i * 1.7; q.m.onRound = yours; } } return; }
    clear(q); if (!q.wreck) { const B = new K.Fuse(), a = CBZ.cmat(0x1b1a18), r = CBZ.cmat(0x3d271c); B.add(K.cyl(0.55, 0.7, 0.3, 14), a, 0, 0.5, 0, 0, 0.1); B.box(a, 0.3, 0.85, 0.2, 0.7, 0.3, 0.9, 0.5, 0.35, 0.3); K.rod(B, a, [0.2, 0.9, 0.4], [1.3, 0.25, 2.1], 0.07); K.rod(B, r, [-0.1, 0.8, 0.3], [-1.0, 0.5, 1.9], 0.07); B.box(r, -0.8, 0.4, -0.5, 0.7, 0.03, 0.9, 1.1, 0.5, 0.4); B.box(a, 0.9, 0.2, -0.8, 0.6, 0.04, 0.5, 0.3, 0.2, 0.1); q.wreck = B.fuse(q.car.group, "flak-wreck"); } q.wreck.visible = true;
  }
  // you fired it: that is heard, and it is a crime like any other shot
  let said = -1e9; function yours() { const n = CBZ.now || 0, P = CBZ.player; if (n - said < 2500 || !P || !P.pos) return; said = n; if (CBZ.cityCrime) { try { CBZ.cityCrime(120, { type: "shots-fired", x: P.pos.x, z: P.pos.z }); } catch (e) {} } }

  // ---- THE MEN ------------------------------------------------------------------------------------------------
  const well = function (p) { return !!p && !p.dead && !(p.ko > 0) && p.state !== "surrender"; };
  function crew(id, i, men) { const Z = ZONES[id], q = Z && Z.guns[i]; if (q) { q.men = men; men.forEach(function (p) { if (p) p._flakGun = q; }); } }
  // local place of the n-th man at gun i: the first behind it, the other at the boxes
  function seat(id, i, n) { const Z = ZONES[id], q = Z && Z.guns[i]; if (!q || q.dead) return null; const p = Z.o.at[i], a = q.m ? q.m.yaw : 0; return n === 0 ? { x: p[0] - Math.sin(a) * 0.95, z: p[1] - Math.cos(a) * 0.95, yaw: a } : { x: p[0] - 1.3, z: p[1] - 0.6, yaw: Math.PI / 2 }; }
  function duty(t) { return !!(t && t._flakGun && !t._flakGun.dead && t._flakGun.Z.hot > 0); }
  function serve(Z) {                                 // who is at which gun. Returns the share that fires, 0..1
    let n = 0; const Y = CBZ.player && CBZ.player.pos, GM = CBZ.gunMount;
    for (let i = 0; i < Z.guns.length; i++) {
      const q = Z.guns[i], m = q.m; q.on = false; if (q.dead || !m || m.dead || m.you) continue; if (Z.o.crewed && !q.men.length) { if (Z.hot > 0 && Z.since > 5 && Z.o.crewed(i)) { q.on = true; n++; } continue; } let man = m.gunner && well(m.gunner) ? m.gunner : null;
      if (Z.hot <= 0) { if (man) GM.leave(m, { x: q.car.pos.x - Math.sin(m.yaw) * 1.1, z: q.car.pos.z - Math.cos(m.yaw) * 1.1 }); continue; }
      for (let k = 0; k < q.men.length && !man; k++) { const p = q.men[k]; if (!well(p) || p._npcAttached || p.inCar || p._propBed || p._propSeat) continue; if (Math.hypot(p.pos.x - q.car.pos.x, p.pos.z - q.car.pos.z) < 1.7 && GM.man(m, p)) man = p; }
      // (from so far off that nobody can see a man, they are there when they have had the time to run)
      if (man || (q.men.some(well) && Z.since > MAN_T && Y && Math.hypot(Y.x - q.car.pos.x, Y.z - q.car.pos.z) > 260)) { q.on = true; n++; }
    }
    return Z.guns.length ? n / Z.guns.length : 0;
  }

  // ---- WHO IS UNWELCOME -----------------------------------------------------------------------------------------
  function unwelcome(craft, nation, o) {
    if (!craft || craft.destroyed || !nation) return false;
    const W = CBZ.warroom, us = W?.nation?.() || CBZ.factions?.militaryCountry?.() || CBZ.warVolunteer?.country?.();
    if (o?.angry?.()) return true;
    if (us && us !== nation && (W?.enemy?.() === nation || CBZ.polwar?.activeWarFor?.(us)?.sides?.includes(nation))) return true;
    if (us === nation && CBZ.presGame?.on) return false;
    const wanted = CBZ.jurisdiction?.wanted?.(nation) ?? CBZ.game?.wanted ?? 0;
    if (wanted >= 4) return true;
    return !!(craft.hot && !craft.civilian && craft.sourceRec && (craft.sourceRec.nation || "republic") === nation);
  }

  // Contact belongs to one battery and one aircraft. Its crew can stay
  // mobilized after losing sight without passing a lock to the next town.
  function track(q, c, dt) {
    if (q.plane !== c) {
      q.plane = c;
      q.notice = q.level = 0;
      q.wait = 1;
    }
    q.contact = q.engaged = false;
    const height = c ? c.pos.y - q.y : 0;
    const inRange = c && !c.onGround && height > 0 && height < q.top &&
      Math.hypot(c.pos.x - q.x, c.pos.z - q.z) < q.r && live(q) &&
      q.guns.some(gun => !gun.dead) && unwelcome(c, q.nation, q.o);
    const delay = c?.flightProfile === "spirit" ? 4 : 1.4;
    q.notice = clamp(q.notice + (inRange ? dt / delay : -dt / 2), 0, 1);
    if (inRange && q.notice >= 0.45) {
      q.hot = HOLD;
      q.since += dt;
      q.contact = true;
      return q.notice >= 1;
    }
    if (q.hot > 0 && (q.hot -= dt) <= 0) q.since = 0;
    return false;
  }

  // ---- WHAT ONE SEES AND HEARS ----------------------------------------------------------------------------------
  const ear = function (x, y, z) { const c = CBZ.camera && CBZ.camera.position; return c ? Math.hypot(c.x - x, c.y - y, c.z - z) : 1e9; };
  function sound(name, x, y, z, vol, pitch) { const d = ear(x, y, z); if (!CBZ.sfx || d > 2600 || LATER.length >= 40) return; LATER.push({ t: d / SOUND, f: function () { try { CBZ.sfx(name, { dist: Math.min(150, d * 0.32), volume: vol / (1 + d / 900), pitch: pitch, ghost: true, force: true }); } catch (e) {} } }); }
  // a shell goes off: a flash, a hard black knot, and the smear of it that the wind takes along
  function puff(x, y, z) {
    const M = CBZ.munitions; if (M) { for (let i = 0; i < 2; i++) M.fire(x, y, z, (rnd() - 0.5) * 14, (rnd() - 0.5) * 14, (rnd() - 0.5) * 14, 1.6, 5.5, 0.13 + i * 0.05, 1, 1, 0.74, 0.4);
      for (let i = 0; i < 5; i++) { const a = rnd() * 6.283, u = rnd() * 2 - 1, s = 7 + rnd() * 9, w = Math.sqrt(1 - u * u), c = 0.07 + rnd() * 0.06; M.smoke(x, y, z, Math.cos(a) * w * s, u * s, Math.sin(a) * w * s, 1.5, 5 + rnd() * 3, 6 + rnd() * 4, 0.82, c, c, c * 1.05, { drag: 3.4, rise: 0.05, fadeIn: 0.02 }); } }
    sound("explosion", x, y, z, 0.62, 1.55 + rnd() * 0.3);
  }
  let TR = null; const TL = [];
  function streaks() {
    const root = CBZ.scene; if (!root || !T()) return null; if (!TR) { TR = new (T().InstancedMesh)(new (T().BoxGeometry)(0.16, 0.16, 1), new (T().MeshBasicMaterial)({ color: 0xffb56a, transparent: true, opacity: 0.9, blending: T().AdditiveBlending, depthWrite: false, fog: false }), TRACERS); TR.name = "flak-tracers"; TR.frustumCulled = false; TR.userData.dynamic = true; TR.count = 0; TR.visible = false; TR.raycast = function () {}; }
    if (TR.parent !== root) root.add(TR); return TR;
  }
  const _a = {}, V = function (n) { return _a[n] || (_a[n] = new (T().Vector3)()); };
  let _m = null, _q = null;
  function shoot(q) {                                 // one barrel: flash, a wisp, a light that goes up the way it points
    const m = q.m; if (!m || !m.muz) return; q.side = -q.side; m.muz.position.x = 0.16 * q.side; m.muz.updateWorldMatrix(true, false); const p = m.muz.getWorldPosition(V("p")), d = m.muz.getWorldDirection(V("d")), M = CBZ.munitions, far = ear(p.x, p.y, p.z); m.kick = 1;
    if (M && far < 1500) { M.fire(p.x, p.y, p.z, d.x * 9, d.y * 9, d.z * 9, 0.5, 1.7, 0.07, 1, 1, 0.78, 0.42); if (far < 500) M.smoke(p.x, p.y, p.z, d.x * 6, d.y * 6, d.z * 6, 0.4, 2.4, 1.6, 0.3, 0.72, 0.7, 0.68, { drag: 2, rise: 0.3 }); }
    if (TL.length < TRACERS) TL.push({ x: p.x, y: p.y, z: p.z, dx: d.x + (rnd() - 0.5) * 0.03, dy: d.y + (rnd() - 0.5) * 0.03, dz: d.z + (rnd() - 0.5) * 0.03, t: 0, v: 620 });
    if (S.bang > 0) return; S.bang = 0.12; sound("tank_cannon", p.x, p.y, p.z, 0.4, 1.7 + 0.12 * (q.i % 3));      // (four guns are one din, not twenty voices)
  }
  function streakStep(dt) {
    if (!TL.length) { if (TR && TR.visible) { TR.visible = false; TR.count = 0; } return; } const R = streaks(); if (!R) { TL.length = 0; return; } if (!_m) { _m = new (T().Matrix4)(); _q = new (T().Quaternion)(); }
    for (let i = TL.length - 1; i >= 0; i--) { const s = TL[i]; s.t += dt; if (s.t > 1.7) { TL.splice(i, 1); continue; } s.v *= 1 - 0.28 * dt; s.x += s.dx * s.v * dt; s.y += s.dy * s.v * dt; s.z += s.dz * s.v * dt; s.dy -= 0.012 * dt; }
    let n = 0; for (let i = 0; i < TL.length; i++) { const s = TL[i], w = (1 + ear(s.x, s.y, s.z) / 260) * (1 - Math.max(0, s.t - 1.1) / 0.6); _q.setFromUnitVectors(V("f").set(0, 0, 1), V("g").set(s.dx, s.dy, s.dz).normalize()); _m.compose(V("h").set(s.x, s.y, s.z), _q, V("s").set(w, w, 9)); R.setMatrixAt(n++, _m); }
    R.count = n; R.visible = n > 0; R.instanceMatrix.needsUpdate = true;
  }

  // ---- THE FRAME --------------------------------------------------------------------------------------------------
  const live = function (Z) { for (let p = Z.o.root; p; p = p.parent) if (p === CBZ.scene || p.isScene) return true; return !CBZ.scene; };
  function sky(dt) {                                  // you, up there: the number, the bursts
    const P = CBZ.player, c = P && P._aircraft && P._aircraft.pos && !P.dead ? P._aircraft : null; if (c !== S.craft) { S.craft = c; S.v = S.turn = 0; S.h = null; if (c) { S.lx = c.pos.x; S.ly = c.pos.y; S.lz = c.pos.z; } }
    let Z = null; if (c) {
      const vx = (c.pos.x - S.lx) / dt, vy = (c.pos.y - S.ly) / dt, vz = (c.pos.z - S.lz) / dt, k = Math.min(1, dt * 3), h = Math.atan2(vx, vz); S.lx = c.pos.x; S.ly = c.pos.y; S.lz = c.pos.z; S.v += (Math.hypot(vx, vy, vz) - S.v) * k;
      if (S.h != null && S.v > 4) { let w = h - S.h; while (w > Math.PI) w -= 2 * Math.PI; while (w < -Math.PI) w += 2 * Math.PI; S.turn += (w / dt - S.turn) * k; } else S.turn = 0; S.h = h;
    }
    const up = c ? c.pos.y - (CBZ.floorAt ? +CBZ.floorAt(c.pos.x, c.pos.z, c.pos.y) || 0 : 0) : 0;
    S.level = 0;
    for (const id in ZONES) {
      const q = ZONES[id];
      const inside = track(q, c, dt);
      if (!inside && !q.level) continue;
      q.level = clamp(q.level + fill({ inside, share: q.share, up, v: S.v, turn: S.turn }) * dt, 0, 1);
      q.engaged = inside && q.share > 0 && q.level >= 0.03 && up >= 35;
      if (!q.engaged) { q.wait = Math.max(q.wait, 0.6); continue; }
      if (!Z || q.level > S.level) { Z = q; S.level = q.level; }
    }
    if (!Z || (Z.wait -= dt) > 0) return;
    const share = Z.share;
    const b = burst(S.level, share, rnd(), rnd()), a = rnd() * 6.283, u = rnd() * 1.5 - 0.75, w = Math.sqrt(1 - u * u), x = c.pos.x + Math.cos(a) * w * b.d, y = Math.max(c.pos.y - up + 25, c.pos.y + u * b.d), z = c.pos.z + Math.sin(a) * w * b.d; Z.wait = b.wait; S.n++; puff(x, y, z);
    if (b.hurt > 0 && CBZ.airCraftDamage) { S.near++; CBZ.airCraftDamage(c, b.hurt, x, z); } else if (b.d < 45 && CBZ.shake) { try { CBZ.shake(0.05); } catch (e) {} }
  }
  function guns(Z, dt) {
    const c = Z.engaged && S.craft; for (let i = 0; i < Z.guns.length; i++) {
      const q = Z.guns[i], m = q.m; if (!m || m.dead || m.you || !m.turret) continue; if (!q.on || !c) { if (Math.abs(m.pitch - 0.5) > 0.01) CBZ.gunMount.lay(m, m.yaw, 0.5, dt * 0.5); continue; }
      // about that way, never quite: it is only to be looked at
      const x = c.pos.x - q.car.pos.x, y = c.pos.y - q.car.pos.y - 1.2, z = c.pos.z - q.car.pos.z, t = q.wob + (Z.since + i) * 0.9; CBZ.gunMount.lay(m, Math.atan2(x, z) + 0.07 * Math.sin(t), Math.atan2(y, Math.hypot(x, z)) + 0.05 * Math.sin(t * 1.4), dt);
      if ((q.t -= dt) > 0) continue; q.busy = q.busy > 0 ? q.busy - 1 : 5 + (rnd() * 5 | 0); q.t = q.busy > 0 ? 0.17 : 0.9 + rnd() * 1.3; shoot(q);
    }
  }
  function tick(dt) {
    const g = CBZ.game; if (!(dt > 0)) return; S.bang -= dt; for (let i = LATER.length - 1; i >= 0; i--) if ((LATER[i].t -= dt) <= 0) LATER.splice(i, 1)[0].f(); streakStep(dt); if (!g || g.mode !== "city") return; let any = false; for (const id in ZONES) any = !!id; if (!any) return;
    sky(dt); for (const id in ZONES) { const Z = ZONES[id]; if (Z.hot > 0 || Z.busy) { Z.share = serve(Z); Z.busy = Z.hot > 0 || Z.guns.some(function (q) { return q.m && !q.m.you && (q.m.gunner || Math.abs(q.m.pitch - 0.5) > 0.01); }); guns(Z, dt); } else Z.share = 0; }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.42, tick);
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "flak-tracers", order: 74, upload: false, ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.scene && T()); }, make: function () { const R = streaks(); return R ? [new (T().InstancedMesh)(R.geometry, R.material, 1)] : []; } });
  CBZ.flak = { raise: raise, drop: drop, crew: crew, seat: seat, duty: duty, rules: rules, unwelcome: unwelcome, puff: puff,
    hot: function (id) { const Z = ZONES[id]; return !!(Z && Z.hot > 0); },
    // The chart distinguishes a known site from a live contact.
    zones: function () { const L = [], known = {}; for (const id in ZONES) { const Z = ZONES[id], n = Z.guns.filter(function (q) { return !q.dead; }).length; if (live(Z)) { if (n) L.push({ id: id, x: Z.x, z: Z.z, r: Z.r, contact: !!Z.contact, engaged: !!Z.engaged, share: n / Z.guns.length }); known[id] = true; } } ELSEWHERE.forEach(function (f) { let M = null; try { M = f(); } catch (e) {} (M || []).forEach(function (q) { if (!known[q.id] && q.share > 0) L.push(q); }); }); return L; },
    // whoever has guns that are not standing yet says where they are: a function that gives [{ id, x, z, r, share }]
    elsewhere: ELSEWHERE, RADIUS: RADIUS,
    mend: function (id, i) { const Z = ZONES[id], q = Z && Z.guns[i]; if (q && q.dead) { if (Z.o.save) Z.o.save(i, false); down(q, false); } },
    audit: function () { const o = {}; for (const id in ZONES) { const Z = ZONES[id]; o[id] = { hot: +Z.hot.toFixed(1), share: Z.share, guns: Z.guns.map(function (q) { return q.dead ? "wreck" : q.m && q.m.you ? "you" : q.m && q.m.gunner ? "manned" : q.on ? "firing" : "empty"; }) }; } return { level: +S.level.toFixed(2), bursts: S.n, near: S.near, zones: o, tracers: TL.length }; } };
})();
