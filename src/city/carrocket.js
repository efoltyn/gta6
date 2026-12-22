/* ============================================================
   city/carrocket.js — A ROCKET ON THE TAIL OF A CAR.

   OWNER (chop shop): "rocket booster etc etc etc all physical assets logic and
   see how each of these ideas combines".

   WHAT IT WAS. A button: twenty-two metres a second in six tenths, back again two
   and a half seconds later, for nothing, whatever the car weighed, and the flame
   touched nobody.

   WHAT IT IS. Two bells where the rear bumper was, a tank over them, and what
   follows (crashphys.js 7c, ROCKET and push):
     FUEL     26 kilos, ten seconds of it. The shop fills it
     WEIGHT   the same push moves a plated car less; the tank and the bells weigh
              too, less as they burn
     THE NOSE it blows back and up, so it presses the tail down: the front wheels
              have less to steer and brake with, and a light car stands up on its
              hind wheels. A ram or plates on the nose hold it down
     THE FIRE six metres of it. Whoever stands behind the car is burnt and thrown,
              what follows it is burnt, petrol on the road goes up
     THE TAIL is where it is: rammed from behind, or shot, one bell goes out and it
              pushes the car round; then it is off, and if there was fuel in it
              the car is on fire

   Held: Shift. On a screen without keys: Light the rocket, in the car's verbs.
   A driver of yours told to ram uses it (city/crewdriver.js).

   car.mods.booster = { fuel: 0..1, hp: 0..1 } (an old save's `true` is a full one)
   PUBLIC  CBZ.carRocket = { on(car, held), kg(car), fill(car), good(car), burning(car),
                             bent(car, face, depth), hit(car, dmg), hud(car), weigh(car), FULL }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.crashPhys || !CBZ.crashPhys.ROCKET) return;
  const CP = CBZ.crashPhys, R = CP.ROCKET, g = CBZ.game, list = [], V3 = THREE.Vector3, _a = new V3(), _b = new V3(), _q = new THREE.Quaternion(), _o = {}, D2 = {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sfx = (n, o) => { if (CBZ.sfx) { try { CBZ.sfx(n, o); } catch (e) {} } };
  const state = (car) => { const m = car && car.mods; if (!m || !m.booster) return null; if (m.booster === true) m.booster = { fuel: 1, hp: 1 }; return m.booster; };
  const run = (car) => car._rocket || (car._rocket = { thr: 0, held: false, t: 0, burnT: 0, sndT: 0 });
  const kg = (car) => { const s = state(car); return s ? s.fuel * R.full : 0; };
  const dims = (c) => c._visualDims || c.dims || {};

  function weigh(car) { const s = state(car), w = s ? R.dry + s.fuel * R.full : 0; car.loadKg = Math.max(0, (car.loadKg || 0) - (car._rocketKg || 0) + w); car._rocketKg = w; }
  function on(car, held) { const s = state(car); if (!s) return false; const r = run(car); r.held = !!held && s.fuel > 0 && s.hp > 0; if (list.indexOf(car) < 0) list.push(car); return r.held; }
  function fill(car) { const s = state(car); if (s) { s.fuel = 1; weigh(car); } }
  const good = (car) => { const s = state(car); return s ? 0.25 + 0.75 * s.hp : 0; }, burning = (car) => !!(car && car._rocket && car._rocket.thr > 0.1);

  // ---- WHAT STANDS BEHIND IT ---------------------------------------------------------
  // the flame: six metres, opening as it goes, back and up a little from the nozzle
  function scorch(car, thr) {
    const h = car.heading || 0, s = Math.sin(h), c = Math.cos(h), L = (dims(car).length || 4.6) / 2 + 0.45, x0 = car.pos.x - s * L, z0 = car.pos.z - c * L, reach = 6.2 * thr, mine = !!car.player || !!car._crewCar, me = CBZ.city && CBZ.city.playerActor;
    const inIt = (p, r) => { const dx = p.x - x0, dz = p.z - z0, a = -(dx * s + dz * c), b = Math.abs(dx * c - dz * s); return a > -0.3 && a < reach + r && b < 0.5 + a * 0.22 + r ? clamp(1 - a / (reach + r + 0.5), 0.15, 1) : 0; };
    const man = (p) => { if (!p || p.dead || !p.pos || p.inCar || p.isPlayer) return; const k = inIt(p.pos, 0.35); if (!k) return; if (CBZ.cityHurtPed) CBZ.cityHurtPed(p, 5 + 17 * k, { fromX: x0, fromZ: z0, attacker: mine ? me : null, byPlayer: mine, cause: "burned", force: 3 + 6 * k, fling: k > 0.55 ? 4 : 0, dir: { x: -s, y: 0.35, z: -c } }); };
    for (const p of CBZ.cityPeds || []) man(p); for (const p of CBZ.cityCops || []) man(p);
    const P = CBZ.player; if (P && !P.driving && !P.dead && P._atGun !== car && P.pos && CBZ.cityHurtPlayer) { const k = inIt(P.pos, 0.35); if (k) CBZ.cityHurtPlayer(4 + 14 * k, x0, z0, "burned behind a rocket", false, null, false, { kind: "blast" }); }
    for (const q of CBZ.cityCars || []) { if (!q || q === car || q.dead || !q.pos) continue; const k = inIt(q.pos, 1.6); if (!k) continue; if (CBZ.cityDamageCar) CBZ.cityDamageCar(q, 1.2 + 2.6 * k, { fire: true, byPlayer: mine }); q._scorch = (q._scorch || 0) + 0.16 * k; if (q._scorch > 1 && !q._onFire && CBZ.cityCarIgnite) { q._scorch = 0; CBZ.cityCarIgnite(q, mine); } }
    if (CBZ.fuelHazards && CBZ.fuelHazards.igniteAt) for (const a of [1.5, 4]) CBZ.fuelHazards.igniteAt(x0 - s * a, z0 - c * a, 1.0, { byPlayer: mine });
  }

  // ---- IT GOES -----------------------------------------------------------------------------
  function step(car, dt) {
    const s = state(car), r = run(car), fx = car._modFx && car._modFx.booster, F = fx && fx.userData.flames; if (!s) { r.thr = 0; car._lift = car._liftUp = 0; return false; }
    if (s.fuel <= 0 || s.hp <= 0 || car._husk) r.held = false; if (r.wild > 0) { r.wild -= dt; r.held = s.fuel > 0; }
    r.thr += clamp((r.held ? 1 : 0) - r.thr, -dt / 0.18, dt / 0.28);                        // it comes up in a quarter of a second
    r.t += dt; const thr = r.thr, one = s.hp < 0.5 ? 0.55 : 1;                               // (a bell knocked shut: half of it, and from one side)
    if (thr > 0.02) {
      const d = dims(car), m = CBZ.carKg ? CBZ.carKg(car) : 1500, h = car.heading || 0; D2.wb = d.wheelbase || (d.length || 4.6) * 0.6; D2.tail = Math.max(0.5, (d.length || 4.6) / 2 - D2.wb / 2 + 0.3); D2.h = 0.55; D2.y = 0.45; CP.push(m, thr * one, D2, _o);
      const dv = _o.a * dt; car.v = (car.v || 0) + dv; car.vx = (car.vx || 0) + Math.sin(h) * dv; car.vz = (car.vz || 0) + Math.cos(h) * dv;
      if (one < 1) { car.heading = h + (car._rocketSide || 1) * 0.55 * thr * dt; car._yawRate = (car._yawRate || 0) + (car._rocketSide || 1) * 1.1 * thr * dt; }
      s.fuel = Math.max(0, s.fuel - R.flow * thr * one * dt / R.full); weigh(car);
      car._lift = _o.lift; const up = clamp(0.035 * _o.lift + Math.max(0, _o.lift - 0.68) * 0.55, 0, 0.30);      // (it squats on its rear springs, and past two thirds of the front axle it stands up)
      car._liftUp = (car._liftUp || 0) + (up - (car._liftUp || 0)) * Math.min(1, dt * 3.2);
      r.burnT -= dt; if (r.burnT <= 0 && thr > 0.3) { r.burnT = 0.1; scorch(car, thr); }
      r.sndT -= dt; if (r.sndT <= 0) { r.sndT = 0.34; sfx("fire", { volume: 0.7 * thr, pitch: 0.55 }); sfx("whoosh", { volume: 0.5 * thr, pitch: 0.6 }); if (CBZ.brain && CBZ.brain.noise) CBZ.brain.noise(car.pos.x, car.pos.z, 110, "rocket", car.player && CBZ.city ? CBZ.city.playerActor : null); if (car.player && CBZ.shake) CBZ.shake(0.09 * thr); }
      if (s.fuel <= 0) { r.held = false; sfx("steam", { volume: 0.4 }); }
    } else { car._lift = 0; car._liftUp = Math.max(0, (car._liftUp || 0) - dt * 0.7); }
    if (F) for (let i = 0; i < F.length; i++) { const dead = one < 1 && (i === 0) === ((car._rocketSide || 1) > 0), p = dead ? 0 : thr; if (!(CBZ.setRocketPlume && CBZ.setRocketPlume(F[i], p, r.t, 1.05 + 0.5 * p, 0.8))) F[i].visible = p > 0.05; }
    return thr > 0.001 || r.held || car._liftUp > 0;
  }

  // ---- AND IT BREAKS ---------------------------------------------------------------------------
  function hurt(car, k) {
    const s = state(car); if (!s || s.hp <= 0) return; const was = s.hp; s.hp = Math.max(0, s.hp - k);
    if (was >= 0.5 && s.hp < 0.5) { car._rocketSide = ((car.pos.x * 7.3 + car.pos.z * 3.1 + s.fuel * 97) % 2 + 2) % 2 < 1 ? 1 : -1; sfx("armor_hit", { volume: 0.7, pitch: 0.7 }); if (s.fuel > 0.05 && burning(car)) run(car).wild = 1.6; }
    if (s.hp > 0) return;
    // off, in one piece, on to the road; what was in the tank runs and burns
    const fx = car._modFx && car._modFx.booster, fuel = s.fuel; if (fx && fx.parent && CBZ.debris && CBZ.debris.adopt) { try { for (const f of fx.userData.flames || []) f.visible = false; fx.updateWorldMatrix(true, true); const h = car.heading || 0; CBZ.debris.adopt(fx, { whole: "all", kind: "metal", owner: "wreck", velocity: new V3((car.vx || 0) * 0.6 - Math.sin(h) * 2, 2.2, (car.vz || 0) * 0.6 - Math.cos(h) * 2), angular: new V3(3, 0.8, 1) }); } catch (e) {} }
    delete car.mods.booster; if (car._modFx) car._modFx.booster = null; car._lift = 0; weigh(car); if (CBZ.cityApplyCarModsRebuild) CBZ.cityApplyCarModsRebuild(car);
    if (fuel > 0.12) { const h = car.heading || 0, L = (dims(car).length || 4.6) / 2, x = car.pos.x - Math.sin(h) * (L + 0.5), z = car.pos.z - Math.cos(h) * (L + 0.5); if (CBZ.fuelHazards && CBZ.fuelHazards.spawnOilPuddle) CBZ.fuelHazards.spawnOilPuddle(x, z, { y: car.pos.y, radius: 0.8 + fuel, car: car, ignite: true }); if (CBZ.cityCarIgnite) CBZ.cityCarIgnite(car, false); }
  }
  // folding is what it hangs on: a hand's depth knocks a bell shut, three times that takes it off
  function bent(car, face, depth) { if (face === "rear" && depth > 0.05) hurt(car, depth / 0.36); }
  function hit(car, dmg) { hurt(car, dmg / R.hp); }
  let wrapped = false;
  function wrap() {
    const dc = CBZ.cityDamageCar; if (typeof dc !== "function") return; wrapped = true;
    const f = function (car, amount, o) {
      if (car && car.mods && car.mods.booster && o && !car.dead) {
        if (o.blast && amount > 40) hurt(car, amount / 160);
        else if (o.point && !o.bite && !o.crash) { const h = car.heading || 0, dx = o.point.x - car.pos.x, dz = o.point.z - car.pos.z, z = dx * Math.sin(h) + dz * Math.cos(h), y = (o.point.y || 0) - (car.pos.y || 0); if (z < -(dims(car).length || 4.6) / 2 + 0.12 && y > 0.2 && y < 1.15) { hit(car, amount); return dc.call(this, car, amount * 0.15, Object.assign({}, o, { point: null })); } }
      }
      return dc.apply(this, arguments);
    };
    for (const k in dc) f[k] = dc[k]; CBZ.cityDamageCar = f;
  }

  // ---- WHO LIGHTS IT -----------------------------------------------------------------------------
  let key = false, latch = false, was = false;
  const mine = () => { const P = CBZ.player, c = P && P.driving && P._vehicle; return c && state(c) && !P.dead && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(c)) ? c : null; };
  if (typeof addEventListener === "function") {
    addEventListener("keydown", function (e) { if (e.key === "Shift" && !e.repeat && !CBZ.cityMenuOpen) key = true; });
    addEventListener("keyup", function (e) { if (e.key === "Shift") key = false; }); addEventListener("blur", function () { key = false; });
  }
  // (before the car's own controller, order 11: the push is part of that step)
  if (CBZ.onUpdate) CBZ.onUpdate(10.9, function (dt) {
    if (g.mode !== "city" || g.state !== "playing") return; if (!wrapped) wrap(); const c = mine();
    if (c) { if (latch && kg(c) <= 0) latch = false; const want = key || latch; if (want || was) on(c, want); was = want; } else latch = was = false;          // (only what you do yourself: a driver of yours has his own hand on it)
    for (let i = list.length - 1; i >= 0; i--) { const car = list[i]; if (!car.group || car._scrapped || !step(car, dt)) { car._lift = 0; list.splice(i, 1); } }
  });
  function wire() {
    const I = CBZ.interactions; if (wire.done || !I || !I.register) return; wire.done = true;
    I.register("vehicle:inside", { id: "car-rocket", wheel: true, prio: 43, canShow: (car) => { const s = state(car); return !!s && s.fuel > 0 && s.hp > 0; }, label: () => (latch ? "Shut the rocket off" : "Light the rocket"), onSelect: () => { latch = !latch; } });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.74, function () { if (g.mode === "city") wire(); });
  function hud(car) { const s = state(car); if (!s) return ""; return s.hp <= 0 ? "" : s.fuel <= 0 ? "ROCKET, empty" : "ROCKET " + Math.ceil(s.fuel * R.full) + " kg" + (s.hp < 0.5 ? ", one side" : ""); }

  CBZ.carRocket = { on: on, kg: kg, fill: fill, good: good, burning: burning, bent: bent, hit: hit, hud: hud, weigh: weigh, state: state, step: step, scorch: scorch, FULL: R.full };
})();
