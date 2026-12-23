/* ============================================================
   city/militantdeeds.js — WHAT A CAMP HAS, AND WHAT CAN BE DONE TO IT.

   COMBINE: "see how making things realer makes other things matter more". A camp
   is worth going to because of what is in it, and each thing is there for a
   reason somebody in it has:

     the money    every toll they took, yours too, is in the headman's tent.
                  It grows with every day you leave them alone
     the arms     twelve rifles under the sheet, a magazine with each
     the fuel     two thousand litres in drums. Take a can; or put a round or a
                  match to it. It takes the men near it, the trucks, the nets and
                  the tents along, and is seen from the town
     the mast     cut its wire and it comes down: no camp hears another until
                  they have put it up again (two days)
     the cage     sometimes somebody is in it: a driver they took off the road,
                  a real person with a family that is being asked for money. Let
                  him out and get him to people, and that family thanks you. Do
                  nothing and in three days they have paid, and the money is in
                  the tent

   ANYBODY MAY DO IT. A bomb does not ask who sent it: the President's strike (the
   war room picks any point on the map), the army's guns, a tanker you drove in.
   What falls on a camp is felt by it, whether you are there to see it or not.
   A camp with nobody left is reported, and stays empty for four days; then men
   come from another camp, if there is another.

   THEY DO NOT ALL LIKE EACH OTHER. On some days two of the camps want the same
   road, and their trucks shoot at each other when they meet (militantroad.js
   asks CBZ.militantDeeds.feud).

   PUBLIC  CBZ.militantDeeds = { blast(x, z, o), burn(c, by), fell(c), take(c, what),
     free(c), feud(a, b), captive(c), state(c) }
           and its part of the city's record: `kites` in worldstate.js's ledger
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const K = CBZ.militants, MC = CBZ.militantCamp;
  if (!K || !MC) return;
  const S = K._t.S, g = CBZ.game;
  const rng = CBZ.seedStream ? CBZ.seedStream("kites:deeds") : Math.sin;
  function day() { return CBZ.dayCount ? +CBZ.dayCount() || 0 : 0; }
  function hash(a, b) { let n = Math.imul(a * 7919 + b * 104729 + 13, 2654435761) >>> 0; n ^= n >>> 15; return ((Math.imul(n, 2246822519) >>> 0) % 1009) / 1009; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  function you() { return CBZ.player && CBZ.player.pos; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function event(w, d) { K.log.push(Object.assign({ what: w, t: S.t }, d || {})); if (K.log.length > 80) K.log.shift(); }
  function heard(c, why) { if (!c.dead && !c.up && c.men.some(function (m) { return m.ped && !m.ped.dead; })) K.raise(c, null, why || "noise"); }
  function each(fn) { for (let i = 0; i < S.camps.length; i++) fn(S.camps[i], i); }
  function goods(c) { if (!c.goods) { c.goods = { fuel: 1800, hp: 4, burnt: false, burntDay: 0, rifles: 12, mastDay: -9, day: day() }; c.purse = (c.purse || 0) + 400 + Math.round(hash(Math.round(c.x), 3) * 900); } return c.goods; }

  // ---- THE FUEL --------------------------------------------------------------------
  function burn(c, by, wait) {
    const q = goods(c), p = c.place; if (q.burnt || q.fuse) return false;
    q.fuse = wait != null ? wait : 0.05; q.by = by || null;
    const f = p ? p.fuel : { x: c.x, z: c.z, y: 0 };
    if (CBZ.volfx && CBZ.volfx.fire && q.fuse > 1) { try { CBZ.volfx.fire(f.x, f.y + 0.5, f.z, { r: 0.9, h: 2.2, life: q.fuse }); } catch (e) {} }
    event("fuse", { camp: c.id, s: q.fuse }); return true;
  }
  function boom(c) {
    const q = goods(c), p = c.place, f = p ? p.fuel : { x: c.x, y: 0, z: c.z }, mine = q.by === PA(); q.burnt = true; q.fuel = 0; q.burntDay = day(); q.fuse = 0;
    event("fuel", { camp: c.id, by: mine ? "you" : "other" });
    if (p) p.fuel.full = false;
    if (CBZ.fuelHazards && CBZ.fuelHazards.detonateFuelMassive && you() && dist(you(), c) < 1400) CBZ.fuelHazards.detonateFuelMassive(f.x, f.y + 1.2, f.z, { scale: 1.15, byPlayer: mine, cause: "the camp's fuel went up" });
    else hurt(c, f.x, f.z, 15, q.by);
    scorch(c);
  }
  // what it looks like afterwards: the drums gone to black hoops, the nets and the near tents burnt, a fire that lasts
  function scorch(c, cold) {
    const p = c.place; if (!p || !p.canvas || p.scorched) return; p.scorched = true;
    const f = p.fuel, black = function (m, r, all) { const A = m.geometry.attributes, P = A.position, C = A.color; for (let i = 0; i < P.count; i += 3) { const d = Math.hypot(P.getX(i) - f.x, P.getZ(i) - f.z); if (d > r) continue; const k = Math.max(0.12, d / r * (all ? 0.55 : 0.9)); for (let j = i; j < i + 3; j++) { const l = (C.getX(j) + C.getY(j) + C.getZ(j)) / 3; C.setXYZ(j, l * k * 0.9, l * k * 0.82, l * k * 0.74); if (all && d < r * 0.62 && ((i / 3) * 7) % 5 < 3) P.setY(j, p.y - 0.5); } } C.needsUpdate = true; P.needsUpdate = true; };
    black(p.canvas, 14, true); black(p.mesh, 11, false);
    if (!cold && CBZ.volfx && CBZ.volfx.fire) { try { CBZ.volfx.fire(f.x, p.y + 0.2, f.z, { r: 2.2, h: 5.5, life: 70 }); CBZ.volfx.fire(f.x - 4, p.y + 0.2, f.z + 2, { r: 1.2, h: 3, life: 45 }); } catch (e) {} }
  }

  // ---- THE MAST -----------------------------------------------------------------------
  const falling = [];
  function fell(c, by) {
    const p = c.place, q = goods(c); if (p && p.mast.up === false) return false; q.mastDay = day(); q.mast = false;
    if (!p) return true;
    p.mast.up = false; event("mast", { camp: c.id }); falling.push({ m: p.mast.mesh, t: 0, w: 0.05, dir: Math.atan2(p.x - p.mast.x, p.z - p.mast.z) + 2.4, c: c });
    if (CBZ.sfx) CBZ.sfx("metal_hit", { volume: 0.8 }); return true;
  }
  function fall(dt) {
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i]; if (!f.m) { falling.splice(i, 1); continue; }
      f.w += dt * 1.5 * Math.sin(Math.max(0.04, f.t)); f.t = Math.min(1.53, f.t + f.w * dt);                 // (a pole that tips: slow, then very fast)
      f.m.quaternion.setFromAxisAngle(new THREE.Vector3(Math.cos(f.dir), 0, -Math.sin(f.dir)), f.t).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.c.place.mast.face));
      if (f.t >= 1.53) { falling.splice(i, 1); if (CBZ.sfx) CBZ.sfx("crash", { volume: 0.7 }); if (CBZ.shake && you() && dist(you(), f.c) < 60) CBZ.shake(0.25); heard(f.c, "mast"); }
    }
  }

  // ---- WHAT FALLS ON IT -------------------------------------------------------------------
  /* Men who are not standing there as people are numbers with a place: whoever's
     place is inside the radius is dead. */
  function hurt(c, x, z, r, by) {
    const p = c.place, q = goods(c); let n = 0;
    c.men.forEach(function (m) {
      if (!m.alive || m.ped || m.away) return; const st = p ? K._t.station(c, K._t.want(m)) : c, d = p ? Math.hypot(st.x - x, st.z - z) : 4 + rng() * 18; if (d < r) { m.alive = false; n++; }
    });
    const G = c.group; if (G && G.state === "home" && !G.real) G.trucks.forEach(function (t) { if (!t.alive) return; const b = p ? p.bays[t.i % p.bays.length] : c; if (Math.hypot(b.x - x, b.z - z) < r) { t.alive = false; t.men = 0; } });
    if (n) event("killed", { camp: c.id, n: n });
    if (by && c.group) c.grudge = Math.min(4, (c.grudge || 0) + n * 0.4);
    if (!c.men.some(function (m) { return m.alive; }) && !c.dead) gone(c, by);
    return n;
  }
  function blast(x, z, o) {
    o = o || {}; const R = (o.radius || 6) * Math.max(1, Math.sqrt(o.power || 1)), by = o.byPlayer ? PA() : o.attacker || null;
    each(function (c) {
      const d = Math.hypot(x - c.x, z - c.z); if (d > 60 + R) return;
      const p = c.place, q = goods(c); hurt(c, x, z, R * 1.15, by);
      if (p) { if (!q.burnt && !q.fuse && Math.hypot(p.fuel.x - x, p.fuel.z - z) < R + 1.5) burn(c, by, 0.25 + rng() * 0.4); if (p.mast.up && Math.hypot(p.mast.x - x, p.mast.z - z) < R + 1) fell(c, by); if (q.rifles && Math.hypot(p.stash.x - x, p.stash.z - z) < R) { q.rifles = 0; event("arms", { camp: c.id }); } }
      else if (d < R) burn(c, by, 0.3);
      if (!c.dead && !c.up) K.raise(c, by === PA() && you() && dist(you(), c) < 130 && known(c) ? by : null, "blast", { x: x, z: z });
    });
  }
  /* A BANG TELLS THEM THAT IT BANGED, NOT WHO IT WAS. They knew you by name for a keg that went off behind a dune while you lay behind
     another one: now one of those who are awake has to have you before his eyes. (So a fuse on the one side is a way in on the other) */
  function known(c) { const a = PA(); return c.men.some(function (m) { const p = m.ped; return p && !p.dead && !p.asleep && !!K.sees(p, a, { range: 75 }); }); }
  // the world is told, once: the paper, the Bureau's file, the men on the other hills
  function gone(c, by) {
    if (!c.dead) { c.dead = true; c.up = false; c.foe = null; c.deadT = S.t; c.deadDay = day(); event("cleared", { camp: c.id }); }
    if (c.told) return; c.told = true;
    if (CBZ.cityEvent) { try { CBZ.cityEvent("counterterror", { x: c.x, z: c.z, place: "a camp in the Saltlands", byPlayer: by === PA() }); } catch (e) {} }
    if (by === PA() && CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(25);
  }

  // ---- WHO IS IN THE CAGE --------------------------------------------------------------------
  const HELP = ["Hey! Over here. Quiet!", "Please. There's a lock on it. Hurry.", "They want money from my wife. Get me out."];
  /* `who`: a man with a name (src/frontier/desert_road.js) { opts, job, help: [...], after(ped), free(ped) }. Nobody buys him out, and
     who breaks his lock has him along in that story's way, not in follow()'s. */
  function hold(c, who) {                                                  // somebody they took off the road
    const q = goods(c); if (c.dead) return null; if (q.captive && who && !q.captive.who && !q.captive.free) { if (q.captive.post) q.captive.post.lost = true; q.captive = null; }
    if (q.captive) return null; q.captive = { who: who || null, day: day(), id: Math.round(c.x) + ":" + day(), ped: null, said: 0, t: 0 };
    event("taken", { camp: c.id }); if (c.place) cage(c); return q.captive;
  }
  function cage(c) {
    const q = goods(c), h = q.captive, p = c.place; if (!h || !p || h.post || !CBZ.cityStaffPost) return;
    CBZ.cityStaffVenue("kites:cage:" + c.id, { stations: 1, note: "somebody they took off the road" });
    h.post = CBZ.cityStaffPost({ venue: "kites:cage:" + c.id, id: "kites:cage:" + h.id, x: p.cage.x, z: p.cage.z, face: p.cage.face, job: h.who && h.who.job || "motorist", archetype: "resident", near: 200, far: 320,
      opts: h.who && h.who.opts ? Object.assign(h.who.opts, { pin: false, armed: false }) : { pin: false, kind: "civilian", armed: false, wealth: 0.35 + hash(h.day, 5) * 0.5, aggr: 0.05 },
      alive: function () { return q.captive === h && !h.free; },
      after: function (ped) { h.ped = ped; ped._kiteHeld = true; if (h.who && h.who.after) h.who.after(ped); if (!h.free) stay(ped, p.cage.x, p.cage.z, p.cage.face); },
      release: function (ped) { if (ped && ped._post && CBZ.cityPostRelease) CBZ.cityPostRelease(ped, "released"); if (!h.free) h.ped = null; return !!h.free; } });
  }
  function stay(ped, x, z, face, r) { if (CBZ.cityPostStand) CBZ.cityPostStand(ped, { x: x, z: z, face: face, kind: "guard", radius: r || 0.7, relaxed: true, senses: 1, tag: "kites:held", threat: function () { return null; } }); }
  function free(c) {
    const q = goods(c), h = q.captive; if (!h || h.free || !h.ped || h.ped.dead) return false;
    h.free = true; h.from = { x: c.x, z: c.z }; h.ped._kiteHeld = false; if (CBZ.sfx) CBZ.sfx("metal_hit", { volume: 0.5 });
    if (h.who) { q.captive = null; if (h.ped._post && CBZ.cityPostRelease) CBZ.cityPostRelease(h.ped, "freed"); event("freed", { camp: c.id }); h.who.free(h.ped, c); return true; }
    if (CBZ.speech) CBZ.speech.say(h.ped, "I'm right behind you. Go!", { force: true, ear: 40 }); event("freed", { camp: c.id }); return true;
  }
  // he keeps behind you, gets into your car when you do, and gets out where there are people
  function follow(c, h, dt) {
    const p = h.ped, P = you(); if (!p) { goods(c).captive = null; return; }
    if (p.dead) { event("captivedead", { camp: c.id }); goods(c).captive = null; return; }
    const car = CBZ.player.driving && CBZ.player._vehicle, d = dist(p.pos, P); h.t -= dt;
    if (p.inCar) {
      if (!car || p.inCar !== car) { out(p); return; }
      const away = dist(P, h.from), T = CBZ.desertGas || CBZ.frontier && CBZ.frontier.desertGas, town = T && Math.hypot(P.x - T.x, P.z - T.z) < 130 || away > 1500;
      if (town && Math.abs(car.v || 0) < 3) { out(p); thank(c, h, p); }
      return;
    }
    if (h.t > 0) return; h.t = 0.8;
    if (car && d < 6 && Math.abs(car.v || 0) < 3 && CBZ.carOccupancySeat) { if (p._post && CBZ.cityPostRelease) CBZ.cityPostRelease(p, "ride"); p.controlled = true; p.inCar = car; if (CBZ.carOccupancySeat(car, "shotgun", p, { armed: false, spawned: false })) return; p.inCar = null; p.controlled = false; }
    if (d > 190) { event("leftbehind", { camp: c.id }); if (p._post) CBZ.cityPostRelease(p, "alone"); if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(p, { tag: "kites" }); goods(c).captive = null; return; }
    const a = Math.atan2(p.pos.x - P.x, p.pos.z - P.z); stay(p, P.x + Math.sin(a) * 2.2, P.z + Math.cos(a) * 2.2, a + Math.PI, 1.0);
    if (dist(p.pos, h.from) > 1400) thank(c, h, p);
  }
  function out(p) { const car = p.inCar; if (p._occSeat) { p._occSeat.ped = null; p._occSeat.gone = true; p._occSeat = null; p._occCar = null; } const h = car ? car.heading : 0, x = car ? car.pos.x - Math.cos(h) * 1.9 : p.pos.x, z = car ? car.pos.z + Math.sin(h) * 1.9 : p.pos.z; if (p._npcAttached && CBZ.cityUnseat) CBZ.cityUnseat(p, { state: "walk", x: x, z: z, ground: true }); p.inCar = null; p.controlled = false; }
  function thank(c, h, p) {
    const r = CBZ.cityRansomFor ? CBZ.cityRansomFor(p) : null, n = Math.max(250, Math.min(20000, Math.round((r && r.amount || 900) * 0.4 / 10) * 10));
    if (CBZ.speech) CBZ.speech.say(p, "This is far enough. My people will want to thank you.", { force: true, ear: 40, secs: 3.8 });
    if (CBZ.city) { CBZ.city.addCash(n); if (CBZ.city.addRespect) CBZ.city.addRespect(12); } if (CBZ.sfx) CBZ.sfx("coin");
    if (p._post) CBZ.cityPostRelease(p, "home"); if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(p, { tag: "kites" }); event("thanked", { camp: c.id, n: n }); goods(c).captive = null;
  }

  // ---- WHAT YOU CAN PUT YOUR HAND ON --------------------------------------------------------------
  function take(c, what) {
    const q = goods(c);
    if (what === "money") { const n = Math.round(c.purse || 0); if (n < 1) return false; c.purse = 0; CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); c.grudge = Math.min(4, (c.grudge || 0) + 1); event("stole", { camp: c.id, n: n }); return n; }
    if (what === "rifle") { if (q.rifles < 1) return false; q.rifles--; const own = CBZ.cityGunIdOf && CBZ.weaponInventory && CBZ.weaponInventory.indexOf(CBZ.cityGunIdOf("AK-47")) >= 0; if (!own && CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("AK-47"); else if (CBZ.cityEcon && CBZ.cityEcon.add) CBZ.cityEcon.add("AK-47", 1); if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(30); event("rifle", { camp: c.id, left: q.rifles }); return true; }
    if (what === "can") { if (q.fuel < 20 || q.burnt) return false; q.fuel -= 20; if (CBZ.cityEcon && CBZ.cityEcon.add) CBZ.cityEcon.add("Gas Can", 1); event("can", { camp: c.id }); return true; }
    return false;
  }
  function nearestThing() {
    const P = you(); if (!P || g.mode !== "city" || CBZ.player.driving) return null;
    let best = null, bd = 2.7;
    each(function (c) {
      const p = c.place; if (!p || Math.hypot(P.x - c.x, P.z - c.z) > 34) return; const q = goods(c), at = function (k, o, on) { if (!on) return; const d = Math.hypot(P.x - o.x, P.z - o.z); if (d < bd) { bd = d; best = { c: c, k: k, pos: new THREE.Vector3(o.x, p.y + 1, o.z), x: o.x, z: o.z }; } };
      at("money", p.w(0.9, -14.2), (c.purse || 0) >= 1); at("stash", p.posts.stash, q.rifles > 0); at("fuel", p.fuel, !q.burnt && !q.fuse); at("mast", p.mast, p.mast.up); at("cage", { x: p.cage.x, z: p.cage.z }, q.captive && !q.captive.free && q.captive.ped);
    });
    return best;
  }
  /* THE LOCK. Broken with whatever lies about it rings through the camp, and they are all on their feet. With an iron bar the door comes off its
     hinges and nobody turns over. */
  const bar = function () { return !!(CBZ.cityEcon && CBZ.cityEcon.count && CBZ.cityEcon.count("Crowbar") > 0); };
  function lockWord() { return bar() ? "Lever the door out" : "Break the lock"; }
  function unlock(c) { const quiet = bar(); if (!free(c)) return false; if (!quiet) heard(c, "lock"); return true; }
  // (by the thumb too: on a phone nothing in a camp could be touched but by hitting the thing itself with a finger)
  function thumb() {
    if (!S.camps.length || CBZ.player && (CBZ.player._fighting || 0) > 0) return null; const t = nearestThing(); if (!t) return null; const c = t.c, one = function (id, label, fn) { return { id: id, label: label, fn: fn }; };
    const set = t.k === "money" ? [one("kites-money", "Take $" + Math.round(c.purse || 0), function () { take(c, "money"); })] : t.k === "stash" ? [one("kites-rifle", "Take a rifle", function () { take(c, "rifle"); })]
      : t.k === "fuel" ? [one("kites-can", "Fill a can", function () { take(c, "can"); }), one("kites-burn", "Light the fuel", function () { burn(c, PA(), 6); })] : t.k === "mast" ? [one("kites-mast", "Cut the wire", function () { fell(c, PA()); })]
      : t.k === "cage" ? [one("kites-cage", lockWord(), function () { unlock(c); })] : null;
    return set && { name: { money: "The headman's tent", stash: "Rifles", fuel: "Fuel", mast: "The mast", cage: "A tin cage" }[t.k], set: set };
  }
  (CBZ.dockWords = CBZ.dockWords || []).push(thumb);
  function wire() {
    if (!CBZ.interactions || !CBZ.interactions.registerZone || wire.done) return; wire.done = true;
    const only = function (k) { return function (t) { return !!t && t.k === k; }; };
    CBZ.interactions.registerZone({ id: "zone-kites", kind: "camp", prio: 40, radius: 2.7, find: nearestThing, options: [
      { id: "kites-money", slot: "e", prio: 20, label: function (t) { return "Take $" + Math.round(t && t.c.purse || 0); }, canShow: only("money"), onSelect: function (t) { take(t.c, "money"); } },
      { id: "kites-rifle", slot: "e", prio: 20, label: "Take a rifle", canShow: only("stash"), onSelect: function (t) { take(t.c, "rifle"); } },
      { id: "kites-burn", slot: "e", prio: 22, label: "Light the fuel", canShow: only("fuel"), onSelect: function (t) { burn(t.c, PA(), 6); if (CBZ.sfx) CBZ.sfx("whoosh"); } },
      { id: "kites-can", slot: "j", prio: 12, label: "Fill a can", canShow: only("fuel"), onSelect: function (t) { take(t.c, "can"); } },
      { id: "kites-mast", slot: "e", prio: 20, label: "Cut the wire", canShow: only("mast"), onSelect: function (t) { fell(t.c, PA()); } },
      { id: "kites-cage", slot: "e", prio: 30, label: lockWord, canShow: only("cage"), onSelect: function (t) { unlock(t.c); } },
    ] });
  }

  // ---- THE WORLD'S BUSES --------------------------------------------------------------------------------
  // an explosion anywhere, a round into the drums (the wraps fuel_hazards.js puts on the same two names)
  function hook() {
    const f = CBZ.cityExplosion; if (f && !f._kites) { const w = function (x, z, o) { const r = f.apply(this, arguments); try { blast(+x, +z, o); } catch (e) {} return r; }; Object.assign(w, f); w._kites = true; CBZ.cityExplosion = w; }
    const b = CBZ.bulletImpact; if (b && !b._kites) { const w = function (pos) { const r = b.apply(this, arguments); try { if (pos) shot(pos, arguments[2]); } catch (e) {} return r; }; Object.assign(w, b); w._kites = true; CBZ.bulletImpact = w; }
  }
  function shot(pos, o) {
    each(function (c) { const p = c.place, q = p && goods(c); if (!p || q.burnt || q.fuse || Math.abs(pos.x - p.fuel.x) > 1.5 || Math.abs(pos.z - p.fuel.z) > 1.5 || pos.y - p.y > 1.2) return; q.hp--; if (q.hp <= 0) burn(c, you() && dist(you(), c) < 200 ? PA() : null, 1.6); });
  }

  // ---- DAYS ------------------------------------------------------------------------------------------------
  /* Do two camps want the same road today? One day in three a pair does. */
  function feud(a, b) { if (!a || !b || a === b || S.camps.length < 2) return false; const d = day(); if (hash(d, 31) > 0.34) return false; const n = S.camps.length, i = Math.floor(hash(d, 37) * n), j = (i + 1 + Math.floor(hash(d, 41) * (n - 1))) % n, A = S.camps[i].id, B = S.camps[j].id; return a === A && b === B || a === B && b === A; }
  function daily(c, i, d) {
    const q = goods(c); if (q.day === d) return; const n = Math.min(7, d - q.day); q.day = d;
    if (c.dead) {                                                            // four days empty, then men from another hill
      if (d - (c.deadDay || 0) >= 4 && S.camps.some(function (o) { return o !== c && !o.dead; }) && !(you() && dist(you(), c) < 400)) { c.dead = false; c.told = false; c.grudge = 0; c.men.forEach(function (m) { m.alive = true; m.ped = null; m.away = false; if (m.post) m.post.lost = false; }); if (c.group) { c.group.over = 0; c.group.trucks.forEach(function (t) { t.alive = true; t.men = 3; t.gone = t.taken = false; t.car = null; }); } Object.assign(q, { fuel: 900, hp: 4, burnt: false, rifles: 6 }); if (c.place) { c.place.dead = false; c.place.fire.lit = true; MC.lights(c.place); } event("back", { camp: c.id }); }
      return;
    }
    c.purse = (c.purse || 0) + n * (180 + Math.round(hash(d, i + 3) * 320));
    if (q.burnt && d - q.burntDay >= 3) { q.burnt = false; q.fuel = 900; q.hp = 4; if (c.place) c.place.fuel.full = true; }
    if (!c.place && q.mast === false && d - q.mastDay >= 2) q.mast = true;
    if (c.place && c.place.mast.up === false && d - q.mastDay >= 2 && !(you() && dist(you(), c) < 300)) { q.mast = true; c.place.mast.up = true; const m = c.place.mast.mesh; m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.place.mast.face); }
    if (q.captive && !q.captive.who && !q.captive.free && d - q.captive.day >= 3) { c.purse += 1200 + Math.round(hash(d, i) * 5200); event("ransom", { camp: c.id }); if (q.captive.post) q.captive.post.lost = true; q.captive = null; }
    else if (!q.captive && hash(d, i + 11) < 0.4) hold(c);
    c.men.forEach(function (m) { if (!m.alive && !m.ped && hash(d, m.i + i * 20) < 0.3 && !(you() && dist(you(), c) < 400)) { m.alive = true; if (m.post) m.post.lost = false; } });        // new men, a few a day
    c.grudge = Math.max(0, (c.grudge || 0) - 0.25);
  }
  // ---- STILL SO TOMORROW ------------------------------------------------------------------------------------
  /* The city's own record (worldstate.js: the ledger the garages and the banks are
     in) keeps under `kites` what was done to them: who is dead, whose truck is
     gone, what is left in the tent, whom they are looking for. The days in it are
     AGES, not dates: the sky's calendar begins at nought with every page, and a
     camp that has been empty for two days must be empty for two more, not for
     thirty. Another ledger under us (a new life, another character) and they are
     as that one says, which for a new one is: nothing has happened yet. */
  const REC = { w: null, last: "", t: 0 };
  function since(v) { return v == null || v < -50 ? null : Math.max(0, Math.min(99, day() - v)); }
  function record() {
    const o = { v: 1, pass: Math.round(Math.max(0, (S.pass || 0) - S.t) / 10) * 10, c: {} };
    each(function (c) {
      const q = goods(c), h = q.captive && !q.captive.free ? q.captive : null, G = c.group;
      o.c[c.id] = { m: c.men.map(function (m) { return m.alive || m.away ? 1 : 0; }).join(""), d: c.dead ? since(c.deadDay) : null, gr: Math.round((c.grudge || 0) * 100) / 100, gd: since(c.gDay), $: Math.round(c.purse || 0), rf: q.rifles, fu: Math.round(q.fuel),
        b: q.burnt ? since(q.burntDay) : null, ma: q.mast === false ? since(q.mastDay) : null, h: h ? [since(h.day), h.id] : null, g: G ? CBZ.militantRoad.record(G) : c.rec && c.rec.g || null };
    });
    return o;
  }
  function restore(k) {
    const d = day(); S.pass = S.t + (k && k.pass || 0);
    each(function (c) {
      const r = k && k.c && k.c[c.id] || null; if (c.up) K.standDown(c); if (c.goods && c.goods.captive && c.goods.captive.post) c.goods.captive.post.lost = true;
      c.goods = null; c.purse = 0; const q = goods(c); c.rec = r; c.pass = S.pass; c.warn = 0; c.wary = 0; c.dressed = null; if (r) q.first = true;
      c.men.forEach(function (m, i) { m.away = false; m.alive = r && r.m ? r.m[i] !== "0" : true; if (m.post) m.post.lost = !m.alive; });
      c.dead = !!(r && r.d != null); c.told = c.dead; c.deadDay = d - (r && r.d || 0); c.deadT = S.t - 1e4; c.grudge = r ? r.gr || 0 : 0; c.gDay = r && r.gd != null ? d - r.gd : null;
      if (r) { c.purse = r.$ || 0; q.rifles = r.rf; q.fuel = r.fu; q.burnt = r.b != null; q.burntDay = d - (r.b || 0); if (r.ma != null) { q.mast = false; q.mastDay = d - r.ma; } if (r.h) q.captive = { day: d - r.h[0], id: r.h[1], ped: null, said: 0, t: 0 }; }
      if (c.group && CBZ.militantRoad) CBZ.militantRoad.restore(c.group, r && r.g);
    });
  }
  // a camp that is built after the fact looks it (a phone builds it when you come near; a new life finds it whole)
  function dress(c) {
    const p = c.place, q = goods(c), key = [c.dead, q.burnt, q.mast === false].join(); if (!p || c.dressed === key && p.dressed) return; c.dressed = key; p.dressed = true;
    if (c.dead && !p.dead && S.t - c.deadT > 90 || !c.dead && p.dead) { p.dead = c.dead; p.fire.lit = !c.dead; MC.lights(p); }
    if (q.burnt && !p.scorched) { p.fuel.full = false; scorch(c, true); }
    if (q.mast === false && p.mast.up !== false) { p.mast.up = false; const a = Math.atan2(p.x - p.mast.x, p.z - p.mast.z) + 2.4; p.mast.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), 1.53).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.mast.face)); }
    else if (q.mast !== false && p.mast.up === false && !falling.length) { p.mast.up = true; p.mast.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.mast.face); }
  }
  function keep(dt) {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; if (!w) return;
    if (REC.w !== w || REC.camp !== S.camps[0]) { REC.w = w; REC.camp = S.camps[0]; restore(w.kites); REC.last = JSON.stringify(record()); return; }
    if ((REC.t += dt) < 3) return; REC.t = 0; const o = record(), s = JSON.stringify(o); if (s === REC.last) return;
    REC.last = s; w.kites = o; if (CBZ.cityWorldMarkDirty) { try { CBZ.cityWorldMarkDirty(); } catch (e) {} }
  }

  let acc = 0;
  function tick(dt) {
    if (!CBZ.CONFIG.MILITANTS || !g || g.mode !== "city" || !S.camps.length) return;
    fall(dt); acc += dt; if (acc < 0.25) return; const s = acc; acc = 0; hook(); wire(); keep(s);
    const d = day(), P = you();
    each(function (c, i) {
      const q = goods(c); daily(c, i, d); dress(c);
      if (q.fuse > 0 && (q.fuse -= s) <= 0) boom(c);
      if (c.dead && !c.told) gone(c, c.group && c.grudge > 0 ? PA() : null);
      const h = q.captive; if (!h) { if (q.first == null) { q.first = true; if (hash(Math.round(c.z), 17) < 0.6) hold(c); } return; }
      if (c.place && !h.post) cage(c);
      if (h.free) follow(c, h, s);
      else if (h.ped && P && !c.up && dist(P, h.ped.pos) < 11 && !CBZ.player.driving && (h.t -= s) <= 0 && h.said < (h.who && h.who.help || HELP).length && CBZ.speech) { CBZ.speech.say(h.ped, (h.who && h.who.help || HELP)[h.said++], { ear: 14, force: true, secs: 3.2 }); h.t = 5; }
    });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(41.96, tick);

  CBZ.militantDeeds = { blast: blast, burn: burn, fell: fell, take: take, free: free, unlock: unlock, hold: hold, feud: feud, captive: function (c) { return goods(c).captive || null; }, goods: goods,
    state: function (c) { const q = goods(c); return { id: c.id, dead: c.dead, men: c.men.filter(function (m) { return m.alive; }).length, money: Math.round(c.purse || 0), rifles: q.rifles, fuel: q.burnt ? 0 : q.fuel, mast: !(c.place && c.place.mast.up === false), captive: !!q.captive, grudge: c.grudge || 0 }; }, _t: { tick: tick, daily: daily, hurt: hurt, near: nearestThing, record: record, restore: restore, keep: keep, REC: REC } };
})();
