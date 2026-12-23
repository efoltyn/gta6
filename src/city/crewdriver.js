/* ============================================================
   city/crewdriver.js — ONE OF YOURS AT THE WHEEL, AND HE TAKES ORDERS.

   Coordinator, on the gun (city/cargun.js): "the driver who takes orders ('drive
   there', 'keep going', 'ram him') so that you can stand at the gun: that is what
   makes it a game".

   The man is the crew's own (city/boarding.js seats him: followerOrder "drive"),
   and the driving is the city's one route driver (vehicles.js stepRouteDrive).
   This file only keeps what he was last told and turns it into where to go:

     KEEP GOING   down the road, and when you are chased, away from it. He picks
                  the next stretch before he is at the end of this one
     DRIVE THERE  where you are looking: the nearest road to it, then as close as
                  a car gets. He stops there
     RAM THAT ONE the car in your sights: flat out, and to where it will be. Once
                  it is wrecked, or he has had three goes at it, he keeps going
     STOP         he brakes and waits for the next word

   You give the order from the gun, with both hands on it (I J K L), or from the
   seat beside him. Shoot him and the car rolls on with nobody.

   PUBLIC  CBZ.crewDriver = { swap(car) you up to the gun, him to the wheel
     order(car, "go" | "there" | "ram" | "stop", what), of(car), aimed(range) }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game, D = [], GM = () => CBZ.gunMount || null, _d = new THREE.Vector3(), note = (s) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, 1.6); };
  const of = (car) => D.find((k) => k.car === car) || null, name = (p) => (p && (p.name || "").split(" ")[0]) || "He";
  const crewman = (p) => !!(p && !p.isPlayer && (p.companion || p.recruited) && !p.dead && !(p.ko > 0) && !p.restraint);
  function crewIn(car) { const m = GM() && GM().of(car), L = CBZ.cityPeds || []; for (let i = 0; i < L.length; i++) { const p = L[i]; if (crewman(p) && p.inCar === car && !p._mount) return p; } return m && crewman(m.gunner) ? m.gunner : null; }
  const say = (p, s) => { if (CBZ.citySay && p) CBZ.citySay(p, s, "#ffffff", 1.8); };

  // ---- WHERE ---------------------------------------------------------------------
  const onRoad = (x, z) => !!(CBZ.roadSegmentAt && CBZ.roadSegmentAt(x, z, 1.5) && (!CBZ.roadPointOpen || CBZ.roadPointOpen(x, z)));
  function near(x, z, max) { if (onRoad(x, z)) return { x: x, z: z }; for (let r = 6; r <= max; r += 6) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; if (onRoad(px, pz)) return { x: px, z: pz }; } return null; }
  /* The next stretch: a quarter of a kilometre on, by road if there is one, the
     way the car points, or straight away from whoever is behind it. */
  function ahead(car) {
    const F = CBZ.carGun && GM() && GM().of(car) ? CBZ.carGun.foe(car, GM().of(car)) : null, p = F && (F.inCar ? F.inCar.pos : F.pos), dx = p ? car.pos.x - p.x : 0, dz = p ? car.pos.z - p.z : 0, chased = p && Math.hypot(dx, dz) < 130, h0 = car.heading || 0;
    // (never a turn on the spot: away is worth most in front of the nose)
    const away = chased ? Math.atan2(dx, dz) : h0; let tries = 0, best = null;
    const L = []; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, w = Math.cos(a - h0) * 1.0 + (chased ? Math.cos(a - away) * 1.2 : 0); L.push([w, a]); } L.sort((a, b) => b[0] - a[0]);
    for (const r of [260, 190, 130]) for (const q of L) { if (q[0] < -0.4) break; const at = near(car.pos.x + Math.sin(q[1]) * r, car.pos.z + Math.cos(q[1]) * r, 24); if (!at) continue; if (++tries > 6) break; const len = CBZ.cityRouteLength ? CBZ.cityRouteLength(car, at.x, at.z) : r; if (len != null && len < r * 2.4) { best = at; break; } if (best) break; }
    const a = L[0][1]; return best || { x: car.pos.x + Math.sin(a) * 160, z: car.pos.z + Math.cos(a) * 160 };
  }
  // what your eyes are on: a car or a man near the middle of the picture, else the ground
  function aimed(range) {
    const cam = CBZ.camera; if (!cam || !cam.getWorldDirection) return null; cam.getWorldDirection(_d); const o = cam.position, me = CBZ.player && CBZ.player._gunCar; let best = null, bs = 0.985; const ask = (a, p, y) => { const x = p.x - o.x, q = (p.y || 0) + y - o.y, z = p.z - o.z, d = Math.hypot(x, q, z); if (d < 4 || d > range) return; const c = (x * _d.x + q * _d.y + z * _d.z) / d + Math.min(0.006, 2 / d / d); if (c > bs) { bs = c; best = a; } };
    for (const c of CBZ.cityCars || []) if (c && c !== me && !c.dead && c.pos && !of(c)) ask(c, c.pos, 0.8); const car = best; if (!car) for (const p of (CBZ.cityPeds || []).concat(CBZ.cityCops || [])) if (p && !p.dead && p.pos && !p.inCar && !crewman(p)) ask(p, p.pos, 1.1);
    let x = o.x, y = o.y, z = o.z, hit = null; for (let t = 4; t < range; t += 3) { x = o.x + _d.x * t; y = o.y + _d.y * t; z = o.z + _d.z * t; const f = CBZ.floorAt ? +CBZ.floorAt(x, z, y + 1) || 0 : 0; if (y <= f) { hit = { x: x, z: z }; break; } } if (!hit && _d.y > -0.2) { const L = Math.hypot(_d.x, _d.z) || 1; hit = { x: o.x + _d.x / L * range * 0.8, z: o.z + _d.z / L * range * 0.8 }; }
    return { who: best, at: hit };
  }

  // ---- THE ORDER --------------------------------------------------------------------
  const TOP = { go: 22, there: 17, ram: 27, stop: 8 };
  function route(K, x, z, o) {
    const car = K.car, ped = K.ped, dest = { x: x, z: z, name: K.order === "there" ? "where you pointed" : K.order === "stop" ? "the roadside" : "the road out" };
    if (!ped._cbzDriving || car.npcDriver !== ped) { if (!CBZ.followerOrder || !CBZ.followerOrder(ped, "drive", { veh: car, to: dest })) return false; }
    /* (boarding.js parks a car the moment it is 6.5 m from where it was sent, at
       whatever speed: a ram would stop dead before the other car, and a stop would be
       a freeze. The far end of its errand is out of reach until he stands: below.) */
    K.dest = dest; if (ped._cbzDriving) ped._cbzDriving.dest = { x: x + 1e5, z: z + 1e5, name: dest.name }; car._cbzDrive = dest; car.baseV = Math.max(car.baseV || 0, TOP[K.order]); K.gx = x; K.gz = z;
    if (car.npcDriver === ped && CBZ.cityRouteDrive) { CBZ.cityRouteDrive(car, Object.assign({ mode: "goto", goalX: x, goalZ: z, topV: TOP[K.order], offRoadTopV: 13, stopDist: K.order === "go" ? 0 : 4, allowOffRoad: true, dirty: true, ram: false, target: null }, o || {})); }
    return true;
  }
  function send(K) {
    const car = K.car, v = Math.abs(car.v || 0), h = car.heading || 0;
    if (K.order === "ram") { const T = K.target, C = T && (T.inCar || (T.group && T.model ? T : null)), pos = () => (C || T).pos; return route(K, pos().x, pos().z, { mode: "pursuit", ram: true, stopDist: 0, target: { get pos() { return pos(); }, get dead() { return !!(C ? C.dead || C._husk : T.dead); }, inCar: C } }); }
    if (K.order === "stop") { const s = 4 + v * v / 8; return route(K, car.pos.x + Math.sin(h) * s, car.pos.z + Math.cos(h) * s, { stopDist: 3 }); }
    if (K.order === "there") { const q = near(K.at.x, K.at.z, 9) || K.at; return route(K, q.x, q.z); }
    const q = ahead(car); return route(K, q.x, q.z);
  }
  function order(car, what, o) {
    const K = of(car); if (!K || !crewman(K.ped)) return false;
    if (what === "ram") { const T = o || (aimed(130) || {}).who; if (!T) { say(K.ped, "Which one?"); return false; } K.target = T; K.goes = 0; K.hitT = 0; }
    if (what === "there") { const q = o || (aimed(240) || {}).at; if (!q) { say(K.ped, "Where?"); return false; } K.at = q; }
    K.order = what; K.t = 0; const ok = send(K); if (ok) say(K.ped, what === "ram" ? "Hold on to something!" : what === "there" ? "There it is." : what === "stop" ? "Stopping." : "Going."); return ok;
  }
  // you up, him down: the car has to stand for it
  function swap(car) {
    const m = GM() && GM().of(car), p = crewIn(car); if (!m || !p || Math.abs(car.v || 0) > 3) return false; if (m.gunner === p) GM().leave(m);
    if (CBZ.player && CBZ.player.driving && CBZ.player._vehicle === car && CBZ.cityExitVehicle) CBZ.cityExitVehicle(); let K = of(car); if (!K) D.push(K = { car: car, ped: p, order: "go", t: 0 }); K.ped = p; K.order = "go"; K.wait = 0;
    GM().take(m); if (CBZ.player) CBZ.player._gunCar = car; send(K); return true;
  }

  if (CBZ.onUpdate) CBZ.onUpdate(36.55, function (dt) {
    if (!D.length) return;
    for (let i = D.length - 1; i >= 0; i--) {
      const K = D[i], car = K.car, p = K.ped, P = CBZ.player; K.t += dt;
      if (!car || car.dead || !car.group || !car.group.parent || !crewman(p) || (P && P.driving && P._vehicle === car && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(car)))) { D.splice(i, 1); if (P && P._gunCar === car) P._gunCar = null; continue; }
      if (car.npcDriver !== p) { K.t = 0; continue; }                          // (still on his way round to the wheel)
      if (!K.under) { K.under = true; send(K); continue; }
      const rd = car._routeDrive, left = Math.hypot((K.gx || 0) - car.pos.x, (K.gz || 0) - car.pos.z);
      if (K.order === "go" && (left < 70 || !rd || rd.arrived || K.t > 22)) { K.t = 0; send(K); }
      else if (K.order === "ram") {
        const T = K.target, C = T.inCar || (T.group && T.model ? T : null), X = car._crash, hit = !!(X && X.T > 0); K.hitT = Math.max(0, (K.hitT || 0) - dt); if (hit && K.hitT <= 0) K.goes++; if (hit) K.hitT = 1.2;
        // the rocket, if there is one: straight at him, and not from right behind
        if (CBZ.carRocket && CBZ.carRocket.kg(car) > 0) { const dx = (K.gx = (C || T).pos.x) - car.pos.x, dz = (K.gz = (C || T).pos.z) - car.pos.z, off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - (car.heading || 0)), Math.cos(Math.atan2(dx, dz) - (car.heading || 0)))), d = Math.hypot(dx, dz), light = d > 9 && d < 95 && off < (CBZ.carRocket.burning(car) ? 0.22 : 0.1); car._crewCar = true; CBZ.carRocket.on(car, light); if (rd) rd.topV = light ? 46 : TOP.ram; }
        const done = C ? C.dead || C._husk || (C._crash && (C._crash.a || (C.engineHp != null && C.engineHp <= 0))) : T.dead;
        if (done || K.goes >= 3 || K.t > 40) { if (done) say(p, "That's him done."); K.order = "go"; K.t = 0; if (CBZ.carRocket) CBZ.carRocket.on(car, false); send(K); } else if (!rd || !rd.ram) send(K);
      } else if ((K.order === "stop" || K.order === "there") && K.t > 0.5 && Math.abs(car.v || 0) < 0.3 && (left < 12 || K.order === "stop" || (rd && rd.arrived)) && p._cbzDriving && K.dest) { p._cbzDriving.dest = { x: car.pos.x, z: car.pos.z, name: K.dest.name }; K.dest = null; }
    }
  });

  // ---- HOW YOU SAY IT ------------------------------------------------------------------
  const mine = () => { const L = GM() && GM().list; if (!L) return null; for (const m of L) if (m.you && !m.dead) return m; return null; };
  function wire() {
    const I = CBZ.interactions; if (wire.done || !I || !I.registerZone) return; wire.done = true; const at = {}, has = (t) => !!(t && of(t.m.car));
    I.registerZone({ id: "zone-gun-driver", thumb: "foot seat armed", look: false, kind: "gundriver", prio: 70, radius: 5, find: function () { const m = mine(); if (!m || !of(m.car)) return null; at.m = m; at.pos = CBZ.player.pos; return at; }, options: [
      { id: "gundriver-off", slot: "e", prio: 40, canShow: has, label: "Let go", onSelect: () => GM().letGo() },
      { id: "gundriver-go", thumb: (t) => (of(t.m.car) || {}).order !== "go", slot: "i", prio: 40, canShow: has, label: "Keep going", onSelect: (t) => order(t.m.car, "go") },
      { id: "gundriver-there", thumb: false, slot: "j", prio: 40, canShow: has, label: "Drive there", onSelect: (t) => order(t.m.car, "there") },
      { id: "gundriver-ram", thumb: false, slot: "k", prio: 40, bad: true, canShow: has, label: "Ram that one", onSelect: (t) => order(t.m.car, "ram") },
      { id: "gundriver-stop", thumb: (t) => (of(t.m.car) || {}).order !== "stop", slot: "l", prio: 40, canShow: has, label: "Stop", onSelect: (t) => order(t.m.car, "stop") }] });
    if (I.describe) I.describe("gundriver", (t) => ({ label: name(of(t.m.car) && of(t.m.car).ped) + " at the wheel", note: "" }));
    I.register("vehicle:inside", { id: "car-gun-swap", wheel: true, prio: 45, canShow: (car) => !!(GM() && GM().of(car)) && Math.abs(car.v || 0) < 3 && !!crewIn(car), label: (car) => name(crewIn(car)) + " drives, you take the gun", onSelect: (car) => { if (!swap(car)) note("Not now."); } });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.73, function () { if (g.mode === "city" && GM()) wire(); });

  CBZ.crewDriver = { swap: swap, order: order, of: of, aimed: aimed, ahead: ahead, cars: D };
})();
