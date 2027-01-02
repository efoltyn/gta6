/* ============================================================
   city/gunmount.js — ONE MOUNT: a heavy gun on anything with a roof or a bed.

   COMBINE (2026-12-22): "GUN MOUNT. One mount: a gun, a gunner, an arc, recoil,
   ammunition, and a shield that can be shot off. The militants' pickups, the
   army's trucks and your own car all use it. Take a militant's truck and it is
   yours, gun and all; the chop shop can move that gun to another car."

   THE GUN IS THE ONE THAT IS DRAWN ALREADY: the DShKM of units/vehicles/
   technical.js (receiver, spade grips, finned barrel, ring sight, the belt out of
   its box, the notched shield), taken off that truck's own rig and shared by
   every mount. Nothing of it is drawn again here; this file adds the post it
   stands on and everything it does.

   THE MOUNT HANGS ON THE CAR'S BODY (userData.carVisual), the part that rolls and
   dives on its springs, so it leans with the car. It is thrown off when the roof
   under it caves in or the car lies on it; on a car burnt out it stays, dead.

   THE GUNNER is a person: a real one, standing at the grips, attached to the
   turret so he turns with it. Shoot him and the gun is silent and he falls off
   the truck; anybody else may take his place. Nobody, no fire.

   WHAT COMES OUT is 12.7x108: ten a second in bursts, a box of fifty and then
   nine seconds of changing it, which is when you move. Each round is flown as a
   ray against walls, ground, cars and people, whoever they are. A gunner walks
   his rounds on to you: the first burst is wide, and it is wide again when you
   have been out of sight. A door does not stop them; an engine block may.

   PUBLIC  CBZ.gunMount = {
     load() -> Promise<bool>               the gun's drawing (technical.js)
     fit(car, { x, y, z, yaw, arc, on, gun, shield, rounds }) -> mount
         x y z  where its foot stands, in the frame of the car's body
         on     "bed" | "roof" (how high the post is)   arc  half of it, radians
         without x y z it finds the place itself (partCtx.bed / the roof)
     of(car) -> mount | null      off(mount, { drop })     list
     man(mount, actor) -> bool    leave(mount, { x, z })
     aim(mount, point, dt) -> how far off the gun still is, radians
     lay(mount, yaw, pitch, dt)   the same from a camera (a player at the grips)
     trigger(mount, on, by)       held: it fires while it can
     state(mount) -> { rounds, belt, reload, heat, gunner, shield }
     GUNS
     template("dshk") -> the drawing (a turret group to clone; null until load())
   }  events: mount.onRound(hit), mount.onOff(why): one function each; whoever sets one calls what was there
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const PI = Math.PI;
  const GUNS = {
    dshk: { unit: "technical", name: "DShK", cal: "12.7", rof: 10, burst: 7, pause: 1.35, belt: 50, change: 9, range: 420, v: 840,
      man: 27, car: 9, kg: 34, mountKg: 150, roundKg: 0.13, slew: 1.8, lift: 1.6, up: 1.1, down: -0.17, voice: "LMG" },
  };
  const FOOT = { wide: 4.2, ride: 0.014, off: 5, found: 0.24, lag: 0.3 };        // a man on foot: m of spread at first, what the ride adds, m the first burst lies off, how long it takes to be walked on, s his hands are behind a man who runs
  const list = [];
  const rng = CBZ.seedStream ? CBZ.seedStream("gunmount") : (function () { let s = 11; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  const gauss = function () { return (rng() + rng() + rng() - 1.5) / 1.5; };
  const V = function () { return new THREE.Vector3(); }, _a = V(), _b = V(), _c = V(), _d = V(), _q = new THREE.Quaternion();
  function wrap(a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || (CBZ.playerActor && CBZ.playerActor()) || CBZ.player; }

  // ---- THE DRAWING -------------------------------------------------------------
  const art = {};
  let loading = null;
  function template(kind) {
    if (art[kind]) return art[kind];
    if (GUNS[kind].make) { const q = GUNS[kind].make(); if (q) q.traverse(function (o) { if (o.isMesh) o.geometry._shared = o.material._shared = true; }); return (art[kind] = q || null); }      // (one that is drawn elsewhere: city/flak.js)
    const M = CBZ.milModels; if (!M || !M.build || (M.has && !M.has(GUNS[kind].unit))) return null;
    let made = null; try { made = M.build(GUNS[kind].unit, {}); } catch (e) { made = null; }
    const t = made && made.rig && made.rig.turret; if (!t) return null;
    // (the figure at the grips is a mesh straight on the turret; the shield and the gun are groups)
    for (let i = t.children.length - 1; i >= 0; i--) if (t.children[i].isMesh) t.remove(t.children[i]);
    if (t.parent) t.parent.remove(t);
    t.position.set(0, 0, 0); t.rotation.set(0, 0, 0);
    t.traverse(function (o) { if (o.isMesh) { o.geometry._shared = true; (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (q) { q._shared = true; }); } });       // (every mount's: a car taken away must not take them)
    return (art[kind] = t);
  }
  function load() {
    if (loading) return loading;
    const M = CBZ.milModels;
    if (!M || !M.load) return Promise.resolve(false);
    return (loading = M.load(["technical"]).then(function () { list.forEach(function (m) { if (!m.turret) draw(m); }); return !!template("dshk"); }, function () { loading = null; return false; }));
  }
  let steel = null;
  function draw(m) {
    const T = template(m.kind); if (!T) return false;
    const t = T.clone(true); m.turret = t; m.gunN = t.getObjectByName("gun"); m.tube = t.getObjectByName("tube"); m.muz = t.getObjectByName("muzzle"); m.box = t.getObjectByName("ammo"); m.shieldN = t.getObjectByName("shield");
    if (m.shieldN) m.shieldN.visible = m.shield > 0;
    t.position.y = m.high; m.root.add(t); if (m.G.bare) { m.root.traverse(function (o) { if (o.isMesh) o.userData.gunMount = true; }); if (m.gunner && !m.you && !m.gunner.dead) grips(m, m.gunner); return true; }
    if (!steel) { steel = new THREE.MeshLambertMaterial({ color: 0x3b3a37 }); steel._shared = true; }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, m.high, 10), steel); post.position.y = m.high / 2; post.castShadow = true; m.root.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.46), steel); foot.position.y = 0.015; m.root.add(foot);
    for (let i = 0; i < 4; i++) { const g = new THREE.Mesh(new THREE.BoxGeometry(0.014, Math.min(0.24, m.high * 0.5), 0.16), steel), a = i * PI / 2 + PI / 4; g.position.set(Math.sin(a) * 0.12, Math.min(0.12, m.high * 0.25) + 0.03, Math.cos(a) * 0.12); g.rotation.y = a; m.root.add(g); }
    m.root.traverse(function (o) { if (o.isMesh) o.userData.gunMount = true; });
    if (m.gunner && !m.you && !m.gunner.dead) grips(m, m.gunner);              // (he stood on the bed waiting for it to be drawn)
    return true;
  }

  // ---- ON AND OFF -----------------------------------------------------------------
  function bodyOf(car) { return (car.group && car.group.userData && car.group.userData.carVisual) || car.group; }
  // where one goes on this car: the bed if it has one, else the roof (playercars.js partCtx; modshop's fallback box)
  function place(car, on) {
    const b = bodyOf(car), P = b && b.userData && b.userData.partCtx, D = car._visualDims || car.dims || {};
    if (P && P.bed && on !== "roof") return { x: 0, y: P.bed.floorY, z: P.bed.z0 + (P.bed.z1 - P.bed.z0) * 0.56, on: "bed" };
    if (on === "bed") return null;
    if (P && P.roofY) return { x: 0, y: P.roofY, z: P.roofZ != null ? P.roofZ : 0, on: "roof" };
    return { x: 0, y: D.height || 1.45, z: 0, on: "roof" };
  }
  function fit(car, o) {
    if (!car || !car.group) return null;
    const had = of(car); if (had) return had;
    o = o || {};
    const kind = GUNS[o.gun] ? o.gun : "dshk", G = GUNS[kind], at = o.y != null ? { x: o.x || 0, y: o.y, z: o.z || 0, on: o.on || "bed" } : place(car, o.on);
    if (!at) return null;
    if (car._gunWreck) { if (car._gunWreck.parent) car._gunWreck.parent.remove(car._gunWreck); car._gunWreck = null; }     // (a new gun takes the burnt one's place)
    const m = { car: car, kind: kind, G: G, host: bodyOf(car), root: new THREE.Group(), on: at.on, high: G.high || (at.on === "roof" ? 0.42 : 1.195), turret: null, yaw: o.yaw || 0, pitch: 0.05, home: o.yaw || 0, arc: o.arc || PI,
      rounds: o.rounds != null ? o.rounds : 300, belt: G.belt, reload: 0, cool: 0, burst: 0, held: false, by: null, heat: 0, kick: 0, track: 0, last: null, lastT: -9, t: 0, gunner: null, shield: o.shield === false ? 0 : 60, shots: 0, hits: 0, dead: false };
    m.auto = o.y == null ? (o.on || "auto") : null;
    m.root.name = "gunmount"; m.root.position.set(at.x, at.y, at.z); m.host.add(m.root);
    m.kg = G.kg + G.mountKg + m.rounds * G.roundKg; car.loadKg = (car.loadKg || 0) + m.kg;
    car._gunMount = m; list.push(m); wrap1();
    if (!draw(m)) load();
    return m;
  }
  function of(car) { return (car && car._gunMount && !car._gunMount.dead && car._gunMount) || null; }
  /* It comes off: with a spanner (the chop shop, { drop: false }) or by force:
     then it lies beside the car, a wreck of a gun nobody can use. */
  function off(m, o) {
    if (!m || m.dead) return null;
    m.dead = true; m.held = false;
    leave(m, o || {});
    const car = m.car, i = list.indexOf(m); if (i >= 0) list.splice(i, 1);
    car.loadKg = Math.max(0, (car.loadKg || 0) - m.kg); if (car._gunMount === m) car._gunMount = null;
    if (o && o.drop && m.root.parent && CBZ.scene) {
      const w = m.root; w.updateMatrixWorld(true); w.getWorldPosition(_a); w.getWorldQuaternion(_q);
      w.parent.remove(w); (CBZ.city && CBZ.city.root ? CBZ.city.root : CBZ.scene).add(w);
      const h = car.heading || 0, y = CBZ.floorAt ? CBZ.floorAt(_a.x + Math.cos(h) * 1.9, _a.z - Math.sin(h) * 1.9, _a.y) : 0;
      w.position.set(_a.x + Math.cos(h) * 1.9, y + 0.2, _a.z - Math.sin(h) * 1.9); w.rotation.set(1.45, h + 0.7, 0.2);
      drops.push({ g: w, t: 90 });
    } else if (o && o.why === "burnt") {                       // burnt out under somebody's eyes: the black gun stays on the wreck
      const b = bodyOf(car); if (b && m.root.parent !== b) b.add(m.root);
      car._gunWreck = m.root;
    } else if (m.root.parent) m.root.parent.remove(m.root);
    if (m.onOff) { try { m.onOff((o && o.why) || "off"); } catch (e) {} }
    return { gun: m.kind, rounds: m.rounds, shield: m.shield };
  }
  const drops = [];

  /* THE SHIELD TAKES IT. A round that strikes the car within the plate's own
     half metre is the plate's: the engine hears almost nothing, and after
     sixty points of it the plate is off and he stands there in his shirt. */
  function wrap1() {
    const f = CBZ.cityDamageCar; if (!f || f._gunMount) return;
    const w = function (car, amount, o) {
      const m = car && car._gunMount;
      if (m && !m.dead && m.shield > 0 && m.shieldN && o && o.point && !o.blast) {
        m.shieldN.getWorldPosition(_c); m.shieldN.getWorldDirection(_d); _c.addScaledVector(_d, 0.33); _c.y += 0.15;
        if (_c.distanceTo(o.point) < 0.52) { m.shield -= amount; if (m.shield <= 0) { m.shield = 0; m.shieldN.visible = false; if (CBZ.sfx) CBZ.sfx("metal_hit", { volume: 0.9 }); } return f.call(this, car, amount * 0.05, Object.assign({}, o, { point: null })); }
      }
      return f.apply(this, arguments);
    };
    for (const k in f) w[k] = f[k]; w._gunMount = true; CBZ.cityDamageCar = w;
  }

  // ---- WHO STANDS AT IT ---------------------------------------------------------------
  const GRIP = { y: -1.18, z: -0.78 };                 // the soles of a man at the grips, from the pivot
  // on a roof he stands in the car, chest out of the hatch; on a bed, on the bed
  function grips(m, a) { const r = m.on === "roof", y = r ? -1.05 : GRIP.y; return CBZ.npcLife.attach(a, m.turret || m.root, { x: 0, y: m.turret ? y : y + m.high, z: r ? -0.62 : GRIP.z, yaw: 0, pose: "stand", state: "idle" }); }
  function man(m, a) {
    if (!m || m.dead || !a || a.dead || (m.gunner && !m.gunner.dead && m.gunner !== a)) return false;
    if (m.gunner && m.gunner.dead) m.gunner = null;
    if (a.isPlayer || a === CBZ.player || a === PA()) { m.gunner = PA(); m.you = true; return true; }
    if (!CBZ.npcLife || !CBZ.npcLife.attach) return false;
    if (!grips(m, a)) return false;
    a.inCar = m.car; a.controlled = true; a._mount = m; m.gunner = a; m.you = false;
    a._holstered = true; a._gunHidden = true;
    if (CBZ.setCharPose && a.char && CBZ.charPoses && CBZ.charPoses.grips) CBZ.setCharPose(a.char, "grips");
    return true;
  }
  function leave(m, o) {
    const a = m && m.gunner; if (!a) return null;
    m.gunner = null; m.held = false; m.track = 0;
    if (m.you) { m.you = false; return a; }
    a._mount = null; a.inCar = null; a._gunHidden = false;
    if (CBZ.setCharPose && a.char && a.char.pose === "grips") CBZ.setCharPose(a.char, "stand");
    if (a._npcAttached) {
      const h = m.car.heading || 0, x = o && o.x != null ? o.x : m.car.pos.x - Math.sin(h) * 1.2 + Math.cos(h) * 1.7, z = o && o.z != null ? o.z : m.car.pos.z - Math.cos(h) * 1.2 - Math.sin(h) * 1.7;
      const q = a.dead ? { state: "dead" } : { state: "walk", x: x, z: z, ground: true };
      if (CBZ.cityUnseat) { try { CBZ.cityUnseat(a, q); } catch (e) {} } else if (CBZ.npcLife.detach) CBZ.npcLife.detach(a, q);
    }
    if (!a.dead) a.controlled = false;
    return a;
  }

  // ---- LAYING IT --------------------------------------------------------------------------
  function pivot(m, out) { return (m.turret || m.root).getWorldPosition(out); }
  // a point in the world -> what the gun must be turned to, in the body's frame
  function want(m, p) {
    pivot(m, _a); _b.set(p.x - _a.x, p.y - _a.y, p.z - _a.z);
    m.host.getWorldQuaternion(_q).invert(); _b.applyQuaternion(_q);
    return { yaw: Math.atan2(_b.x, _b.z), pitch: Math.atan2(_b.y, Math.hypot(_b.x, _b.z)), d: _b.length() };
  }
  function lay(m, yaw, pitch, dt) {
    const G = m.G, off = wrap(yaw - m.home), y = m.home + Math.max(-m.arc, Math.min(m.arc, off)), dy = wrap(y - m.yaw), sy = G.slew * dt;
    m.yaw = wrap(m.yaw + Math.max(-sy, Math.min(sy, dy)));
    // over its own cab a gun in a bed looks down as far as the roof lets it: the muzzle is at 2.2 m, the roof at 1.8, four
    // degrees. (At none at all a pickup that came at you fired over your head at any distance: one round in a hundred)
    const low = m.on === "bed" && Math.abs(m.yaw) < 0.62 ? -0.07 : G.down, p = Math.max(low, Math.min(G.up, m.reload > 0 ? 0.42 : pitch)), sp = G.lift * dt;
    m.pitch += Math.max(-sp, Math.min(sp, p - m.pitch));
    return Math.max(Math.abs(wrap(yaw - m.yaw)), m.reload > 0 ? 1 : Math.abs(pitch - m.pitch));
  }
  function aim(m, p, dt) { const w = want(m, p); return lay(m, w.yaw, w.pitch, dt); }

  // ---- FIRING IT ------------------------------------------------------------------------------
  function trigger(m, on, by) { if (!m || m.dead) return; m.held = !!on && !!m.gunner && !m.gunner.dead; m.by = by || m.gunner; }
  const _hit = { hit: false, t: 0 };
  // the first thing on the line that can be hurt; o: from, d: unit, max: how far the walls let it go
  function victim(m, o, d, max) {
    let best = null, bt = max, what = null;
    const test = function (a, r, y0, y1, k) {
      const px = a.pos.x - o.x, pz = a.pos.z - o.z, L2 = d.x * d.x + d.z * d.z || 1e-6, t = (px * d.x + pz * d.z) / L2;
      if (t < 1.2 || t > bt) return;
      const ex = px - d.x * t, ez = pz - d.z * t; if (ex * ex + ez * ez > r * r) return;
      const y = o.y + d.y * t - (a.pos.y || 0); if (y < y0 || y > y1) return;
      bt = t; best = a; what = k;
    };
    const you = PA(), P = CBZ.player, mine = m.car;
    if (you && P && !P.dead && !m.you) { const v = P.driving && P._vehicle; if (v) { if (v !== mine) test(v, 1.15, 0.1, 1.9, "car"); } else test({ pos: P.pos }, 0.36, 0, P.crouch ? 1.15 : 1.85, "you"); }
    for (const L of [CBZ.cityPeds, CBZ.cityCops]) if (L) for (let i = 0; i < L.length; i++) { const a = L[i]; if (a && !a.dead && a.pos && !a.inCar && !a._npcAttached && a !== m.gunner && a.group && a.group.visible !== false) test(a, 0.36, 0, a.char && (a.char.sitting || a.char.crouch) ? 1.2 : 1.85, "man"); }
    const C = CBZ.cityCars; if (C) for (let i = 0; i < C.length; i++) { const c = C[i]; if (c && c !== mine && c.pos && !c.dead && !(P && P._vehicle === c && P.driving)) test(c, 1.15, 0.1, 1.9, "car"); }
    return best ? { a: best === you ? best : best, t: bt, what: what } : null;
  }
  // the first machine in the air on the line: the same asks a rifle makes (systems/fpsmode.js)
  function aloft(o, d, max) {
    let best = null; const ask = function (f, hurt) { if (!f) return; let r = null; try { r = f(o.x, o.y, o.z, d.x, d.y, d.z, max); } catch (e) {} if (r && (!best || r.dist < best.t)) best = { t: r.dist, hurt: function (n, from) { try { hurt(r, n, from); } catch (e) {} } }; };
    const light = function (r, n, f) { if (r.hitBullet) r.hitBullet(n, f.x, f.z, r.rec); };
    ask(CBZ.cityAircraftRayTest, function (r, n, f) { CBZ.cityAircraftDamage(n, f.x, f.z); }); ask(CBZ.cityCivilAircraftRayTest, function (r, n) { CBZ.cityDamageCivilAircraft(r.rec, n, r, { byPlayer: true }); }); ask(CBZ.cityPoliceAirRayTest, light); ask(CBZ.cityAirTrafficRayTest, light);
    return best;
  }
  function round(m) {
    const G = m.G; if (!m.turret || !m.muz) return;
    m.root.updateWorldMatrix(true, true); m.muz.getWorldPosition(_a); m.muz.getWorldDirection(_b);
    // the group of a gun on a pickup, and how far he has walked it on to the mark
    // (at a man on foot it is metres that count and not degrees: a gun that comes nearer does not find him sooner for it)
    const moving = Math.min(1, Math.abs(m.car.v || 0) / 14), wide = m.foot ? Math.max(0.034, FOOT.wide / Math.max(14, m.far || 0)) : 0.034, s = m.you ? 0.0035 + 0.004 * moving : 0.004 + (m.foot ? FOOT.ride : 0.007) * moving + wide * (1 - m.track);
    _b.x += gauss() * s; _b.y += gauss() * s * 0.7; _b.z += gauss() * s; _b.normalize();
    const o = { x: _a.x, y: _a.y, z: _a.z }, d = { x: _b.x, y: _b.y, z: _b.z };
    let max = G.range, wall = false;
    if (CBZ.rayColliders) { try { if (CBZ.rayColliders(o.x, o.y, o.z, d.x, d.y, d.z, max, _hit)) { max = _hit.t; wall = true; } } catch (e) {} }
    for (let t = 6; t < max; t += 6) { const x = o.x + d.x * t, z = o.z + d.z * t, y = CBZ.floorAt ? CBZ.floorAt(x, z, o.y + d.y * t + 1) : 0; if (o.y + d.y * t < y) { max = t - 2; wall = true; break; } }
    let h = victim(m, o, d, max); const fly = G.air ? aloft(o, d, h ? h.t : max) : null; if (fly) h = null; const T = fly ? fly.t : h ? h.t : max, by = m.by || m.gunner, you = m.you;
    const e = { x: o.x + d.x * T, y: o.y + d.y * T, z: o.z + d.z * T };
    if (CBZ.tracer) { try { CBZ.tracer(o, e, { muzzleScale: 1.35, hit: !!h, shooter: by, weapon: G.voice, tracer: m.shots % 3 === 0 ? true : undefined, mm: 12.7, v: G.v, byPlayer: you, brass: true }); } catch (err) {} }
    if (CBZ.sfx) { const P = CBZ.player && CBZ.player.pos; CBZ.sfx(G.sound || "shoot_lmg", { pitch: G.pitch || 0.76, volume: G.loud || 0.95, dist: P ? Math.hypot(P.x - o.x, P.z - o.z) : 0, force: true }); }
    m.shots++; m.belt--; m.rounds--; m.heat = Math.min(1, m.heat + 0.012); m.kick = 1;
    m.kg -= G.roundKg; m.car.loadKg = Math.max(0, (m.car.loadKg || 0) - G.roundKg);
    // (a shell with a fuse: it goes off where it strikes, or up there when its time is over)
    if (G.air) { if (fly) { m.hits++; fly.hurt(G.air * (0.8 + rng() * 0.4), o); } if (CBZ.flak && (fly || !wall && !h)) CBZ.flak.puff(e.x, e.y, e.z); }
    if (h) {
      m.hits++;
      const imp = { fromX: o.x, fromZ: o.z, dir: d, attacker: by, byPlayer: !!you, force: 7, fling: 3, cause: "shot", cal: "12.7" };
      if (h.what === "man" && CBZ.cityHurtPed) CBZ.cityHurtPed(h.a, G.man * (0.8 + rng() * 0.5) * 2.2, imp);       // (nobody in the street stands up to two of these)
      else if (h.what === "you" && CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(G.man * (0.8 + rng() * 0.4), o.x, o.z, "cut down by the gun on a truck", false, by, false, { shot: true, cal: "12.7" });
      else if (h.what === "car") {
        if (CBZ.cityDamageCar) CBZ.cityDamageCar(h.a, G.car * (0.7 + rng() * 0.6), { point: new THREE.Vector3(e.x, e.y, e.z), normal: { x: -d.x, y: -d.y, z: -d.z }, cal: 2, attacker: by, byPlayer: !!you, cause: "shot" });
        // and through the door, into whoever sits there
        const P = CBZ.player; if (P && P._vehicle === h.a && P.driving && !you && rng() < 0.22 && CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(G.man * 0.55, o.x, o.z, "shot through the door", false, by, false, { shot: true, cal: "12.7" });
      }
    } else if (wall && CBZ.detonate && m.shots % 2 === 0) { try { CBZ.detonate(e.x, e.y, e.z, "kinetic", { byPlayer: !!you, dirx: d.x, dirz: d.z }); } catch (err) {} }
    if (CBZ.brain && CBZ.brain.perception && m.shots % 7 === 1) CBZ.brain.perception.noise(o.x, o.z, 140, "gunshot", by);
    if (m.onRound) { try { m.onRound(h, e); } catch (err) {} }
  }

  // ---- EVERY FRAME ---------------------------------------------------------------------------------
  function gone(m) {
    const c = m.car, cr = c._crash && c._crash.a;
    if (!c.group || !c.group.parent && !c._deferred) return "car";
    if (c._husk || c.dead && c._burnt) return "burnt";
    if (cr && CBZ.crashPhys && CBZ.crashPhys.lying && CBZ.crashPhys.lying(cr) === 2) return "rolled";
    if (m.on === "roof" && c._parts && c._parts.roof > 0.5) return "roof";
    return null;
  }
  function tick(dt) {
    for (let i = drops.length - 1; i >= 0; i--) { const q = drops[i]; q.t -= dt; if (q.t <= 0 && (!CBZ.leave || CBZ.leave.unseen(q.g.position))) { if (q.g.parent) q.g.parent.remove(q.g); drops.splice(i, 1); } }
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i], why = gone(m); m.t += dt;
      // a far car on a phone is a group and a number until you are near (vehicles.js materializeCar): the body it gets then is where the gun belongs
      if (!why && bodyOf(m.car) !== m.host) { m.host = bodyOf(m.car); if (m.auto) { const q = place(m.car, m.auto === "auto" ? null : m.auto); if (q) m.root.position.set(q.x, q.y, q.z); } m.host.add(m.root); }
      if (why) { off(m, { drop: why === "rolled" || why === "roof", why: why }); continue; }
      const a = m.gunner;
      if (a && !m.you && (a.dead || a.ko > 0 || !a._npcAttached)) leave(m);          // he falls where he was hit (npcLife hands the body to the one ragdoll)
      if (m.reload > 0) { m.reload -= dt; if (m.reload <= 0) { m.belt = Math.min(m.G.belt, m.rounds); m.reload = 0; } }
      else if (m.belt <= 0 && m.rounds > 0 && m.gunner) m.reload = m.G.change;
      m.heat = Math.max(0, m.heat - dt * 0.05); m.kick = Math.max(0, m.kick - dt * 14); m.cool -= dt;
      if (m.held && m.gunner && !m.gunner.dead && m.reload <= 0 && m.belt > 0) {
        while (m.cool <= 0 && m.belt > 0) { round(m); m.burst++; m.cool += 1 / m.G.rof; if (!m.you && m.burst >= m.G.burst) { m.burst = 0; m.cool += m.G.pause * (0.8 + rng() * 0.5); break; } }
      } else { m.burst = 0; if (m.cool < 0) m.cool = 0; }
      if (m.turret) { m.turret.rotation.y = m.yaw; if (m.gunN) m.gunN.rotation.x = -m.pitch; if (m.tube) m.tube.position.z = -(m.G.recoil || 0.035) * m.kick; if (m.box) m.box.visible = !(m.reload > m.G.change * 0.35 && m.reload < m.G.change * 0.85); }
    }
  }
  /* A GUNNER'S EYE, for whoever drives a crew (city/militantroad.js, the army):
     keep the gun on somebody and shoot when it is worth a burst. */
  function serve(m, tgt, dt, o) {
    if (!m || !m.gunner || m.gunner.dead || !tgt || tgt.dead || !tgt.pos) { if (m) m.held = false; return false; }
    if (tgt !== m.last || m.t - m.lastT > 3) { m.track = tgt !== m.last ? 0 : Math.max(0, m.track - 0.5); m.leg = null; }
    m.last = tgt; m.lastT = m.t; if (!m.track) m.wide = 0;
    const car = tgt.isPlayer || tgt === PA() ? CBZ.player && CBZ.player.driving && CBZ.player._vehicle : tgt.inCar, p = car ? car.pos : tgt.pos, d = Math.hypot(p.x - m.car.pos.x, p.z - m.car.pos.z), tof = d / m.G.v;
    _d.set(p.x + ((car && car.vx) || 0) * tof, (p.y || 0) + (car ? 0.9 : tgt.crouch || (tgt.char && tgt.char.crouch) || (tgt === PA() && CBZ.player && CBZ.player.crouch) ? 0.6 : 1.15), p.z + ((car && car.vz) || 0) * tof);
    /* A MAN ON FOOT is a small thing: the gun is walked on to him three times slower than on to a car, and if he runs
       the gunner has to guess how far ahead of him to lay it, now too much, now too little. (A pickup that stood
       across killed whoever was in the open at 150 m in three seconds, and running did not help him. Now seven if he
       stands, nine if he gets down, eleven if he runs: time for sixty metres, to a rock or a ditch.) */
    if (!car && dt > 0) {
      const q = m.leg || (m.leg = { x: p.x, z: p.z, vx: 0, vz: 0 }), k = Math.min(1, dt * 4), e = (1.8 * tof + FOOT.lag * Math.max(0, 1 - d / 150)) * Math.sin(m.t * 1.7);        // (and near by, where the shot is there at once, his hands are behind)
      q.vx += (Math.max(-9, Math.min(9, (p.x - q.x) / dt)) - q.vx) * k; q.vz += (Math.max(-9, Math.min(9, (p.z - q.z) / dt)) - q.vz) * k; q.x = p.x; q.z = p.z;
      _d.x += q.vx * e; _d.z += q.vz * e;
      /* THE FIRST BURST TELLS HIM. It goes into the ground short of him and to one side, and is walked on to him: he hears
         it and sees the sand jump before anything can hit him. (On the page a pickup that drove at a man had him dead in
         three seconds, all of it reckoned for a truck that stands still 150 m away.) */
      const b = Math.max(0, 1 - m.track / FOOT.found) * FOOT.off, dx = p.x - m.car.pos.x, dz = p.z - m.car.pos.z, l = Math.hypot(dx, dz) || 1, w = m.wide || (m.wide = rng() < 0.5 ? -1 : 1);
      if (b > 0) { _d.x += (dz / l * w * 0.8 - dx / l * 1.6) * b; _d.z += (-dx / l * w * 0.8 - dz / l * 1.6) * b; _d.y -= 0.9 * Math.min(1, b / 2); }
    }
    m.foot = !car; m.far = d; const miss = aim(m, _d, dt); m.track = Math.min(1, m.track + dt * (o && o.dark ? 0.14 : 0.32) * (car ? 1 : 0.3));
    const clear = !(o && o.hold) && d < (o && o.range || 260) && miss < 0.05;
    m.held = clear && m.reload <= 0; m.by = m.gunner;
    return clear;
  }
  /* YOU AT THE GRIPS. Climb on the bed (it is a floor: physics.js) and take hold;
     the gun looks where you look, your trigger is its trigger, and walking away
     lets go. The trigger comes through the hook a mounted animal has first claim
     on (fpsmode.js fireControl: mouse, keys, gamepad, touch), so your own gun
     stays quiet while you are at this one. */
  let mine = null, stray = 0;
  function near(P) {
    if (!P || !P.pos || P.driving || P.dead || mine) return null; let best = null, bd = 2.6;
    for (let i = 0; i < list.length; i++) { const m = list[i]; if (!m.turret || (m.gunner && !m.gunner.dead) || Math.abs(m.car.v || 0) > 4) continue; m.root.getWorldPosition(_c); const d = Math.hypot(_c.x - P.pos.x, _c.z - P.pos.z); if (d < bd && Math.abs(_c.y - P.pos.y) < 2.2) { bd = d; best = m; } }
    return best;
  }
  function take(m) { if (!m || !man(m, PA())) return false; mine = m; m.at = null; stray = 0; wireTrigger(); return true; }
  function letGo() { const m = mine; if (!m) return; mine = null; if (m.gunner && m.you) leave(m); m.held = false; }
  function wireTrigger() {
    const f = CBZ.cityMountedAnimalAttack; if (f && f._gunMount) return;
    const w = function (down) { if (mine && !mine.dead) { trigger(mine, !!down, PA()); return true; } return f ? f.apply(this, arguments) : false; };
    w._gunMount = true; CBZ.cityMountedAnimalAttack = w;
    if (typeof document !== "undefined" && !wireTrigger.done) { wireTrigger.done = true; document.addEventListener("mousedown", function (e) { if (mine && e.button === 0 && document.pointerLockElement) trigger(mine, true, PA()); }); document.addEventListener("mouseup", function (e) { if (mine && e.button === 0) trigger(mine, false); }); }
  }
  function yours(dt) {
    const m = mine; if (!m) return; const P = CBZ.player;
    if (m.dead || !P || P.dead || P.driving || !m.you || !m.turret) { letGo(); return; }
    m.turret.updateWorldMatrix(true, false); _c.set(0, m.on === "roof" ? -1.05 : GRIP.y, m.on === "roof" ? -0.62 : GRIP.z).applyMatrix4(m.turret.matrixWorld);
    // (the ground you were put on last frame, and how far your own feet have moved you since)
    if (m.at) { const s = Math.hypot(P.pos.x - m.at.x, P.pos.z - m.at.z); stray = s > 0.03 ? stray + dt : Math.max(0, stray - dt * 2); if (stray > 0.35) { letGo(); return; } }
    P.pos.x = _c.x; P.pos.z = _c.z; P.pos.y = _c.y; m.at = { x: _c.x, z: _c.z }; if (P.vy != null) P.vy = 0;
    const cam = CBZ.camera; if (!cam || !cam.getWorldDirection) return;
    cam.getWorldDirection(_d); m.host.getWorldQuaternion(_q).invert(); _d.applyQuaternion(_q); lay(m, Math.atan2(_d.x, _d.z), Math.atan2(_d.y, Math.hypot(_d.x, _d.z)), dt);
  }
  function wireVerb() {
    if (wireVerb.done || !CBZ.interactions || !CBZ.interactions.registerZone) return; wireVerb.done = true;
    const at = function (m) { m.root.getWorldPosition(_c); return { m: m, x: _c.x, z: _c.z, pos: { x: _c.x, y: _c.y + 1, z: _c.z } }; };
    CBZ.interactions.registerZone({ id: "zone-gunmount", thumb: "foot seat armed", look: false, kind: "gun", prio: 60, radius: 3, find: function () { const m = mine || near(CBZ.player); return m ? at(m) : null; },
      options: [{ id: "gunmount-man", slot: "e", prio: 30, label: function () { return mine ? "Let go" : "Man the gun"; }, canShow: function (t) { return !!t; }, onSelect: function (t) { if (mine) letGo(); else take(t.m); } }] });
  }

  if (CBZ.onUpdate) CBZ.onUpdate(38.4, function (dt) { if (list.length) wireVerb(); yours(dt); tick(dt); });      // (after vehicles.js moved the car)

  CBZ.gunMount = { GUNS: GUNS, list: list, load: load, template: template, fit: fit, of: of, off: off, place: place, man: man, leave: leave, aim: aim, lay: lay, want: want, take: take, letGo: letGo, trigger: trigger, serve: serve, pivot: pivot,
    state: function (m) { return m && !m.dead ? { rounds: m.rounds, belt: m.belt, reload: m.reload, heat: m.heat, gunner: m.gunner, shield: m.shield } : null; }, _tick: tick };
})();
