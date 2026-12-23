/* ============================================================
   city/cargun.js — A GUN ON YOUR OWN CAR, AND WHO STANDS AT IT.

   OWNER (chop shop): "modify turrets ... all physical assets logic and see how
   each of these ideas combines".

   WHAT IT WAS. A roof gun that the driver fired by looking: no gunner, no
   ammunition, no weight, a line drawn to the nearest thing in front.

   WHAT IT IS. The gun is city/gunmount.js's, the one the Kites and the army
   have: a 12.7 on a post, a belt of fifty, nine seconds to change it, a shield
   that can be shot off. This file only puts it on a car of yours and says who
   works it:
     ONE OF YOURS   anybody of your crew in the car takes the gun. He answers
                    fire; told to, he opens it; told to hold, he holds
     YOU            stop, and climb up to it from the wheel, or from the ground
     NOBODY         then it is weight on the roof
   What is left in the boxes, and whether the shield is still on, is the car's
   (car.mods.turret): garaged, stolen, stolen back, sold with it.

   It takes a gun off any car on the lift: the Kites' truck you came home in is a
   gun for the next one. High weight tips a car sooner (top(), vehicles.js
   rollOf). A policeman who can see it does not need to be told what it is.

   PUBLIC  CBZ.carGun = { dress(car), of(car), top(car), gunner(car), free(car, on), hud(car) }
   Nothing here without CBZ.gunMount on the page.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game, FULL = 300, _p = new THREE.Vector3(), _hit = { hit: false, t: 0 };
  const GM = () => CBZ.gunMount || null, of = (car) => (GM() && car ? GM().of(car) : null);
  const you = () => (CBZ.city && CBZ.city.playerActor) || CBZ.player, note = (s) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, 1.6); };
  const spec = (t) => (t && typeof t === "object" ? t : { on: "roof", rounds: FULL, shield: true });

  // ---- ON THE CAR -----------------------------------------------------------------
  function hatch(m) {                                                        // where he stands up through the roof
    if (m.on !== "roof" || m._hatch) return; const k = new THREE.Group(), dark = new THREE.Mesh(new THREE.CircleGeometry(0.29, 20), new THREE.MeshBasicMaterial({ color: 0x050506 })), rim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.022, 6, 22), new THREE.MeshLambertMaterial({ color: 0x33373b }));
    dark.rotation.x = rim.rotation.x = -Math.PI / 2; dark.position.y = 0.012; rim.position.y = 0.018; k.add(dark, rim); k.position.set(0, 0, -0.62); k.traverse((o) => { o.userData.gunMount = true; o.userData.engineBay = true; }); m.root.add(k); m._hatch = k;
  }
  function dress(car) {
    const t = car.mods && car.mods.turret; if (!t || !GM() || !car.group) return null; const had = of(car); if (had) return had;
    const s = spec(t), m = GM().fit(car, { on: s.on || "roof", rounds: s.rounds, shield: s.shield !== false }); if (!m) return null;
    if (s.shield === false && m.shieldN) m.shieldN.visible = false; own(car, m); return m;
  }
  // it is part of this car: what it has left is written on the car, and gone with it when it is torn off
  function own(car, m) {
    const M = car.mods || (car.mods = {}); M.turret = { on: m.on, rounds: m.rounds, shield: m.shield > 0 }; m.mine = true; hatch(m);
    const r0 = m.onRound, o0 = m.onOff; m.onRound = function (h, e) { if (M.turret) M.turret.rounds = m.rounds; heard(m); if (r0) r0(h, e); };
    m.onOff = function (why) { if (why !== "taken" && car.mods && car.mods.turret && car._gunMount !== m) { delete car.mods.turret; if (why !== "car" && CBZ.player && CBZ.player._vehicle === car) note("The gun is gone."); } if (o0) o0(why); };
  }
  const top = (car) => { const m = of(car); return m && m.on === "roof" ? m.kg : 0; };
  // your gun speaking in a street is you speaking
  function heard(m) { const now = CBZ.now || 0; if (now - (m._said || -1e9) < 2500) return; m._said = now; if ((m.you || crewman(m.gunner)) && CBZ.cityCrime) CBZ.cityCrime(120, { type: "shots-fired", x: m.car.pos.x, z: m.car.pos.z }); }

  // ---- WHO STANDS AT IT -------------------------------------------------------------
  const crewman = (p) => !!(p && !p.isPlayer && (p.companion || p.recruited));
  function crew(car) { const L = CBZ.cityPeds || []; for (let i = 0; i < L.length; i++) { const p = L[i]; if (p && p.inCar === car && crewman(p) && !p.dead && !(p.ko > 0) && !p.restraint && !p._mount && car.npcDriver !== p) return p; } return null; }
  const gunner = (car) => { const m = of(car); return m && m.gunner && !m.gunner.dead ? m.gunner : null; };
  function free(car, on) { car._gunFree = on == null ? !car._gunFree : !!on; return car._gunFree; }
  /* WHO HE SHOOTS AT: whom you pointed him at; the law, once it is after you and
     has fired or you said so; anybody who is attacking you, and what he drives. */
  function foe(car, m) {
    const P = CBZ.player, PA = you(), A = car.pos, w = g.wanted | 0; let best = null, bd = 170 * 170; const see = (a, p) => { const x = p.x - A.x, z = p.z - A.z, d = x * x + z * z; if (d < bd) { bd = d; best = a; } };
    const sic = m.gunner && m.gunner._sicOn; if (sic && !sic.dead && sic.pos) return sic;
    if (w >= 2) { for (const c of CBZ.cityCops || []) if (c && !c.dead && c.pos && !(c.ko > 0) && !c.surrender) see(c, c.pos); for (const c of CBZ.cityCars || []) if (c && c !== car && !c.dead && c.pos && (c._police || c.police) && c.npcDriver && !c.npcDriver.dead) see(c, c.pos); }
    for (const p of CBZ.cityPeds || []) if (p && !p.dead && p.pos && !crewman(p) && (p.rage === PA || p.rage === P)) see(p, p.inCar ? p.inCar.pos : p.pos);
    for (const c of CBZ.cityCars || []) if (c && c !== car && !c.dead && c.pos && (c.roadRageTarget === PA || c.roadRageTarget === P || c.roadRageTarget === car)) see(c, c.pos);
    return best;
  }
  const FIRE = 9000;                                                          // ms: shot at, he answers for this long
  function work(car, m, dt) {
    if (!m.gunner || m.gunner.dead) { if (Math.abs(car.v || 0) < 12) { const p = crew(car); if (p) GM().man(m, p); } if (!m.gunner) return; }
    if (m.you) return;
    m._look = (m._look || 0) - dt; if (m._look <= 0 || (m._foe && m._foe.dead)) { m._look = 0.4; m._foe = foe(car, m); }
    const hot = car._gunFree || (CBZ.now || 0) - (car._shotT == null ? -1e9 : car._shotT) < FIRE, hold = car._gunFree === false;
    if (m._foe && !hold) GM().serve(m, m._foe, dt, { hold: !hot, range: 150 }); else { GM().serve(m, null, dt); GM().lay(m, m.home, 0.05, dt); }
  }

  // ---- THE LAW SEES A GUN ON A ROOF -------------------------------------------------
  function seen(car, dt) {
    if ((g.wanted | 0) >= 2 || (car._gunSeenT = (car._gunSeenT || 0) - dt) > 0) return; car._gunSeenT = 0.7;
    for (const c of CBZ.cityCops || []) {
      if (!c || c.dead || !c.pos) continue; const dx = car.pos.x - c.pos.x, dz = car.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d > 38) continue;
      _hit.hit = false; if (CBZ.rayColliders && d > 2) { try { CBZ.rayColliders(c.pos.x, (c.pos.y || 0) + 1.6, c.pos.z, dx / d, 0.02, dz / d, d - 1.5, _hit); } catch (e) {} } if (_hit.hit) continue;
      car._gunSeenT = 90; if (CBZ.cityCrime) CBZ.cityCrime(45, { type: "brandishing", x: car.pos.x, z: car.pos.z, instant: true }); if (CBZ.citySay) CBZ.citySay(c, "There's a gun on that car!", "#ffffff", 2.4); return;
    }
  }

  if (CBZ.onUpdate) CBZ.onUpdate(38.3, function (dt) {
    if (g.mode !== "city" || !GM()) return; const L = GM().list; if (!L.length) return;
    for (let i = 0; i < L.length; i++) { const m = L[i]; if (m.mine && m.car.mods && m.car.mods.turret) m.car.mods.turret.shield = m.shield > 0; }
    const P = CBZ.player;
    const car = P && P.driving && P._vehicle, m = car ? of(car) : null; if (!m) return;
    if (!m.mine) own(car, m);                                                  // you drive the Kites' truck: it is your gun now
    work(car, m, dt); seen(car, dt);
  });
  /* YOU, STANDING AT IT, ON A CAR THAT MOVES. The mount sets where you are each
     frame (gunmount.js); while it does, your own legs, the car as a floor and the car
     as a thing that hits people all leave you alone (P._atGun: physics.js,
     vehicles.js runOver, carstrike.js). Hold a direction and you let go. */
  let held = null, away = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(38.45, function (dt) {
    const P = CBZ.player, L = GM() && GM().list; if (!P || (!held && !(L && L.length))) return; let m = null; if (L) for (let i = 0; i < L.length; i++) if (L[i].you && !L[i].dead) m = L[i];
    const PC = CBZ.playerChar, C = PC && PC.group;
    if (!m) { if (held) { const h = held; held = null; if (P._atGun === h.car) { P._atGun = null; if (!P.driving && !P.dead) down(P, h); } if (PC && CBZ.setCharPose && PC.pose === "grips") CBZ.setCharPose(PC, "stand"); } return; }
    held = m; P._atGun = m.car; P.vy = 0; const k = CBZ.keys, go = !!(k && (k.w || k.a || k.s || k.d)); away = go ? away + dt : 0; if (away > 0.45) { away = 0; GM().letGo(); return; }
    if (C) { C.visible = true; C.position.copy(P.pos); C.rotation.y = (m.car.heading || 0) + m.yaw; if (CBZ.setCharPose && CBZ.charPoses && CBZ.charPoses.grips && PC.pose !== "grips") CBZ.setCharPose(PC, "grips"); if (CBZ.animChar) { try { CBZ.animChar(PC, 0, dt); } catch (e) {} } }
  });
  // off it: from a bed you are standing on the bed; from a hatch, beside the car if it stands and on its roof if it does not
  function down(P, m) {
    if (m.on !== "roof") return; const c = m.car, d = c._visualDims || c.dims || {}, h = c.heading || 0, s = (d.width || 1.9) / 2 + 0.6, y0 = c.pos.y || 0;
    if (Math.abs(c.v || 0) < 2) { const x = c.pos.x + Math.cos(h) * s, z = c.pos.z - Math.sin(h) * s; P.pos.set(x, CBZ.floorAt ? +CBZ.floorAt(x, z, y0 + 1) || y0 : y0, z); } else P.pos.y = y0 + (d.height || 1.5) + 0.05; P.grounded = true; P.vy = 0;
  }
  // somebody fired at the car you are in (city/carplates.js passes every round through here too)
  CBZ.carUnderFire = function (car) { if (car) car._shotT = CBZ.now || 0; };
  function hud(car) { const m = of(car); if (!m) return ""; const s = m.gunner && !m.gunner.dead; return !s ? "GUN, nobody at it" : m.reload > 0 ? "GUN, changing belts" : "GUN " + m.belt + " / " + m.rounds + (car._gunFree === false ? ", holding" : ""); }

  function wire() {
    if (wire.done || !CBZ.interactions || !CBZ.interactions.register) return; wire.done = true; const I = CBZ.interactions;
    I.register("vehicle:inside", { id: "car-gun-up", wheel: true, prio: 44, canShow: (car) => { const m = of(car); return !!m && !gunner(car) && Math.abs(car.v || 0) < 3; }, label: "Climb up to the gun", onSelect: (car) => { const m = of(car); if (CBZ.cityExitVehicle) CBZ.cityExitVehicle(); if (m) GM().take(m); } });
    I.register("vehicle:inside", { id: "car-gun-free", wheel: true, prio: 44, canShow: (car) => crewman(gunner(car)), label: (car) => (car._gunFree ? "Hold your fire" : "Open fire"), onSelect: (car) => { free(car, !car._gunFree); } });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.72, function () { if (g.mode === "city" && GM()) wire(); });

  // ---- WHAT THE SHOP DOES WITH IT (city/chopshop.js) -----------------------------------
  const SHOP = CBZ.chopShop, PRICE = 18000, ROUND = 12, SHIELD = 1200;
  const taken = (car) => { const m = of(car); if (!m) return null; if (m.gunner) GM().leave(m); const s = { on: m.on, rounds: m.rounds, shield: m.shield > 0 }; if (car.mods) delete car.mods.turret; GM().off(m, { why: "taken" }); return s; };
  // the thing itself, for his hands: another of the same, standing by itself
  function piece(car) { const t = GM() && GM().template ? GM().template("dshk") : null, o = new THREE.Group(); if (!t) return null; const c = t.clone(true); c.position.y = 0.42; o.add(c); return o; }
  const bareTop = (c) => { const v = c && c.group && c.group.userData.carVisual, x = v && v.userData.partCtx; return !!(x && x.open); };          // (a Lido has no roof to bolt it to)
  if (SHOP) for (const on of ["roof", "bed"]) SHOP.fits({
    id: "gun-" + on, name: on === "roof" ? "gun" : "gun", place: on === "roof" ? "side" : "rear", at: on === "roof" ? "roof" : "rear", low: true, sec: 22, kg: 220, how: "cut", labour: 900,
    when: (c) => !!GM() && (on === "bed" ? !!GM().place(c, "bed") : !GM().place(c, "bed") && !bareTop(c)),                     // a pickup's goes on its bed, a car's on its roof
    rows: function (c) {
      const m = of(c); if (!m) return [{ label: "A 12.7 on the " + on, price: PRICE }]; const R = [];
      if (m.rounds < FULL - 20) R.push({ label: "Fill the belts, " + (FULL - Math.round(m.rounds)), price: Math.round((FULL - m.rounds) * ROUND), run: () => { m.rounds = FULL; if (!m.belt) m.belt = m.G.belt; own(c, m); if (CBZ.sfx) CBZ.sfx("reload"); } });
      if (!(m.shield > 0)) R.push({ label: "A new gun shield", price: SHIELD, run: () => { m.shield = 60; if (m.shieldN) m.shieldN.visible = true; own(c, m); } }); return R;
    },
    put: function (c) { (c.mods || (c.mods = {})).turret = { on: on, rounds: FULL, shield: true }; dress(c); }, piece: piece, has: (c) => !!of(c), off: taken,
    back: function (c, s) { (c.mods || (c.mods = {})).turret = { on: on, rounds: s.rounds, shield: s.shield }; dress(c); }, worth: (c) => { const m = of(c); return m ? PRICE * 0.5 + m.rounds * ROUND * 0.4 : 0; },
  });

  CBZ.carGun = { dress: dress, of: of, top: top, gunner: gunner, free: free, foe: foe, hud: hud, work: work };
})();
