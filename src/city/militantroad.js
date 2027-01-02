/* ============================================================
   city/militantroad.js — THE KITES ON THE ROAD: pickups with a gun on the bed.

   Owner (2026-12-22): "driving in sand biome is boring because there aren't
   random pickup trucks with terrorists or camps of terrorists etc etc make it
   crazy and way way smarter".

   ONE GROUP TO A CAMP, two or three pickups, and it has a day:
     patrol       out of the gate, down its own ruts, along the highway and back.
                  Once in the morning, once after dark with its lights on
     checkpoint   ten to four: the trucks stand nose in from both shoulders with
                  one lane left between them, a man in the road, a gun on you
     home         in the bays under the nets
   Traffic that comes to the checkpoint is stopped and pays. So do you.

   THE BARGAIN, and it is always the same one: stop when he raises his hand, pay
   what he asks, and you have twenty minutes of the whole desert (every camp
   honours it). Do not pay and they take it. Do not stop and they come after you.

   THE CHASE. The first truck drives at you; the second does not, it drives to
   where you will be. The gunner walks his rounds on. They see you as anybody
   does (militants.js sees(): the dark, the dunes, your dust, your lights); when
   nobody has seen you for a while they go to where you were last seen, look, and
   go home. So: a crest between you, no lights, no speed on the sand.

   THE RADIO. A chase is called out. If the camp's mast still stands the other
   groups hear it: one of them drives to the road ahead of you and stops it.

   THEY REMEMBER. Men killed and trucks taken are a grudge of that camp's. One
   night soon after, its group leaves the road and comes to where you are.

   A CREW IS PEOPLE. A driver, a man beside him, a man in the back, one at the
   gun; each a real person in a real seat of the city's own pickup (Bison
   Rampart), so the truck opens, crashes and burns like any car. Shoot the gunner
   and the gun is silent; shoot the driver and it rolls to a stop until the next
   man has the wheel. When nobody is left it is yours, gun and all.

   COST. A group nobody is near is a number on its route. Its trucks are real, each
   with its driver, before you could make them out (the haze), the men round them
   where people are drawn; at most two groups at a time; a phone's have two trucks.

   PUBLIC  CBZ.militantRoad = { groups, state(g), hostile(g, foe, why), pay(),
     gunFor(camp, man), log via CBZ.militants.on(), _t }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const K = CBZ.militants, MC = CBZ.militantCamp;
  if (!K || !MC) return;
  const PI = Math.PI, GR = [], T0 = K._t.S, along = K._t.along;
  const rng = CBZ.seedStream ? CBZ.seedStream("kites:road") : Math.sin;
  const phone = function () { return !!CBZ.isMobileDevice; };
  // the men are there from NEAR on, farther off than a person is ever drawn; the trucks from REACH on, where the haze still has them
  const NEAR = function () { const B = CBZ.pedDrawBand && CBZ.pedDrawBand(); return Math.max(330, B ? Math.max(B.vis, B.far) + 60 : 0); }, REACH = function () { return Math.max(NEAR(), Math.min(1100, CBZ.sight ? CBZ.sight().reach : 0)); }, SEEN = 150;
  function pick(a) { return a[Math.min(a.length - 1, (rng() * a.length) | 0)]; }
  function wrap(a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  function you() { return CBZ.player && CBZ.player.pos; }
  function arena() { return CBZ.city && CBZ.city.arena; }
  function say(p, t, o) { if (p && !p.dead && CBZ.speech) CBZ.speech.say(p, t, Object.assign({ ear: 70, force: true }, o || {})); }
  function event(w, d) { const e = Object.assign({ what: w, t: T0.t }, d || {}); K.log.push(e); if (K.log.length > 80) K.log.shift(); return e; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function unseen(x, z) { return !CBZ.leave || CBZ.leave.unseen({ x: x, y: MC.ground(x, z), z: z }); }

  // the trucks themselves (unseen() is the rule for people: past two hundred metres nobody draws them, a truck is drawn much farther)
  function blind(x, z) { return !CBZ.unseen || CBZ.unseen({ x: x, y: MC.ground(x, z), z: z, r: 2.9, h: 2.4 }); }
  function hidden(g) { return g.trucks.every(function (t) { const c = t.car; return (!c || blind(c.pos.x, c.pos.z)) && t.crew.every(function (p) { return p.dead || p._npcAttached || unseen(p.pos.x, p.pos.z); }); }); }

  // is he one of ours (this group's camp, or a camp it has no quarrel with today)
  function ours(g, a) { return !!a && a.organization === K.ORG && !(a._kite && a._kite !== g.id && CBZ.militantDeeds && CBZ.militantDeeds.feud(g.id, a._kite)); }

  // ---- THE GROUPS ----------------------------------------------------------------
  function lengthOf(L) { let n = 0; for (let i = 0; i + 1 < L.length; i++) n += dist(L[i], L[i + 1]); return n; }
  // where a camp's checkpoint stands: a straight bit of road a little way from its tracks, toward the traffic
  function blockOf(c) {
    const F = CBZ.frontier && CBZ.frontier.reserved, R = K.roads();
    let L = null, s = 0;
    if (F) { let b = null; F.forEach(function (q) { if (q.kind === "checkpoint" && (!b || dist(q, c) < dist(b, c))) b = q; }); if (b) { let h = 0, x = b.x, bd = 30; R.forEach(function (l) { for (let i = 0; i + 1 < l.length; i++) { const e = dist(l[i], b); if (e < bd) { bd = e; h = Math.atan2(l[i + 1].x - l[i].x, l[i + 1].z - l[i].z); x = Math.abs(l[i + 1].x - l[i].x) < 1 ? l[i].x : b.x; } } }); return { x: x, z: b.z, h: h }; } }
    const G = CBZ.desertGas; if (!G || !c.road) return null;
    L = K.roadPath(c.road, G); if (!L || lengthOf(L) < 260) return null;
    let best = null, bs = 1e9;
    for (s = 150; s < Math.min(520, lengthOf(L) - 90); s += 15) { const a = along(L, s - 40, 0), b = along(L, s, 0), d = along(L, s + 40, 0), bend = Math.abs(wrap(a.face - b.face)) + Math.abs(wrap(d.face - b.face)), k = bend * 60 + s * 0.02; if (k < bs) { bs = k; best = b; } }
    return best ? { x: best.x, z: best.z, h: best.face } : null;
  }
  // out of the gate, along the road and back again
  function routeOf(g) {
    if (g.route) return g.route;
    if (g.routeJ) { const J = g.routeJ; g.routeJ = null; J.finish(); if (g.route) return g.route; }
    const it = routeSteps(g); let q; do q = it.next(); while (!q.done); return q.value;
  }
  // there, or being found meanwhile (it takes the whole of a step: they stay where they are for that second)
  function routeSoon(g) {
    if (g.route || !CBZ.inPieces || CBZ.cardUp || CBZ.game.state !== "playing" || g.routeJ && g.routeJ.done) return true;
    if (!g.routeJ) g.routeJ = CBZ.inPieces(routeSteps(g), { name: "a patrol's way", later: 1 });
    return false;
  }
  function* routeSteps(g) {
    const c = g.c, T = yield* MC.trackSteps(c.site), out = T.slice(), R = [];
    let far = null, fd = 0;
    T0.camps.forEach(function (o) { if (o === c || !o.road) return; const p = K.roadPath(c.road || c, o.road); if (p) { const L = lengthOf(p); if (L > fd) { fd = L; far = p; } } });
    yield;
    const road = far || (CBZ.desertGas && K.roadPath(c.road || c, CBZ.desertGas)) || [];
    const n = Math.min(1500, lengthOf(road) - 20); for (let s = 0; s < n; s += 24) R.push(along(road, s, 0));
    g.roadA = lengthOf(T); const all = out.concat(R); g.turn = lengthOf(all);
    g.route = all.concat(all.slice(0, -1).reverse()); g.len = lengthOf(g.route); g.roadB = g.len - g.roadA;
    return g.route;
  }
  function group(c, k) {
    const n = phone() ? 2 : k === 0 ? 3 : 2, g = { id: c.id, c: c, k: k, state: "home", s: 0, x: c.x, z: c.z, h: 0, real: false, foe: null, seenT: -1e9, sx: 0, sz: 0, t: 0, trucks: [], route: null, block: blockOf(c), toll: null, radio: 0, raidDay: -9 };
    for (let i = 0; i < n; i++) g.trucks.push({ i: i, g: g, alive: true, men: phone() ? 3 : 4, rounds: 300, shield: true, car: null, crew: [], mount: null, s: 0, out: false, paint: [0xb7a27c, 0xd6d1c2, 0x7b745a, 0x9b8f78][(k * 2 + i) % 4] });
    return g;
  }
  function start() { GR.length = 0; T0.camps.forEach(function (c, k) { const g = group(c, k); c.group = g; GR.push(g); if (c.rec && c.rec.g) restore(g, c.rec.g); }); }
  // what the city's record keeps of a group (militantdeeds.js writes it): days as ages
  function record(g) { const d = CBZ.dayCount ? +CBZ.dayCount() || 0 : 0; return { t: g.trucks.map(function (t) { return t.alive ? [t.men, t.mount && !t.mount.dead ? t.mount.rounds : t.rounds, (t.mount && !t.mount.dead ? t.mount.shield > 0 : t.shield) ? 1 : 0] : 0; }), l: g.lostDay == null ? 0 : Math.max(0, d - g.lostDay), r: Math.min(9, Math.max(0, d - g.raidDay)) }; }
  function restore(g, r) {
    const d = CBZ.dayCount ? +CBZ.dayCount() || 0 : 0, full = phone() ? 3 : 4; if (g.real) fold(g); g.foe = null; g.toll = null; g.over = 0; g.state = "home"; g.s = 0;
    g.trucks.forEach(function (t, i) { const q = r && r.t ? r.t[i] : undefined; t.gone = t.taken = false; t.car = null; t.eng = 100; if (q === undefined) { t.alive = true; t.men = full; t.rounds = 300; t.shield = true; } else if (!q) { t.alive = false; t.men = 0; } else { t.alive = true; t.men = Math.min(full, q[0]); t.rounds = q[1]; t.shield = !!q[2]; } });
    g.lostDay = d - (r && r.l || 0); g.raidDay = d - (r && r.r != null ? r.r : 9);
  }
  function alive(g) { return g.trucks.some(function (t) { return t.alive && t.men > 0; }); }
  function plan(g) {
    const h = ((CBZ.cityHour ? CBZ.cityHour() : 12) - g.k * 0.7 + 24) % 24;
    if (h >= 7 && h < 9.5) return "patrol"; if (h >= 10 && h < 16 && g.block) return "block"; if (h >= 20 && h < 23.5) return "patrol"; return "home";
  }

  // ---- A PLACE FOR EACH TRUCK, whatever the group is doing ---------------------------
  function slot(g, i) {
    if (g.state === "block" || g.state === "cut") {
      const b = g.state === "cut" && g.cut || g.block, u = { x: Math.sin(b.h), z: Math.cos(b.h) }, r = { x: u.z, z: -u.x };
      const q = [[3.4, 0, 1.05], [-3.7, 9.5, PI + 1.05], [9.5, 15, 0.4]][i % 3];
      return { x: b.x + r.x * q[0] + u.x * q[1], z: b.z + r.z * q[0] + u.z * q[1], h: b.h + q[2] };
    }
    if (g.state === "home" && g.c.place) { const b = g.c.place.bays[i % g.c.place.bays.length]; return { x: b.x, z: b.z, h: b.face }; }
    if (g.state === "patrol") { const L = routeOf(g), p = along(L, Math.max(0, g.s - i * 17), 0); return { x: p.x, z: p.z, h: p.face }; }
    return { x: g.x - Math.sin(g.h) * i * 14, z: g.z - Math.cos(g.h) * i * 14, h: g.h };
  }

  /* WHERE A TRUCK COMES INTO THE WORLD: at its own place, while nobody sees that (in the haze, behind you, behind a wall).
     Else on the road, as near to it as can be had unseen, and it drives the rest. Null: nowhere just now. */
  function spot(g, t) {
    const cut = g.state === "cut" && g.cut, q = slot(g, t.i);
    if (!(cut && !g.real && dist(g, cut) > 40) && blind(q.x, q.z) && (g.state === "home" || !g.trucks.some(function (o) { return o.car && dist(o.car.pos, q) < 6; }))) { q.there = true; return q; }
    const P = you(), was = t.at; if (was && was.by === g.state && dist(was, P) > 130 && blind(was.x, was.z)) return was;
    t.at = null; if (g.state === "home" || T0.t < (g.askT || 0)) return null; g.askT = T0.t + 0.6;
    const ok = function (x, z) { return Math.hypot(x - P.x, z - P.z) > 130 && !(CBZ.cityCars || []).some(function (c) { return c && !c.dead && c.pos && Math.hypot(c.pos.x - x, c.pos.z - z) < 11; }) && blind(x, z); };
    if (g.state === "patrol") {
      const L = routeOf(g), a = g.trucks.find(function (o) { return o !== t && o.car; }), s0 = a ? a.s - 17 : g.s;
      for (let k = 1; k < 28; k++) for (let w = -1; w < (a ? 0 : 2); w += 2) { const s = s0 + w * k * 40; if (s < 0 || s > g.len) continue; const p = along(L, s, 0); if (ok(p.x, p.z)) return (t.at = { x: p.x, z: p.z, h: p.face, s: s, by: g.state }); }
      return null;
    }
    const at = g.state === "block" ? g.block : g, to = cut || (g.state === "block" ? g.block : g.state === "back" ? g.next === "block" && g.block || g.c : { x: g.sx, z: g.sz }), C = [];
    K.roads().forEach(function (L) { for (let i = 0; i + 1 < L.length; i++) { const d = dist(L[i], at); if (d < 1200) C.push({ d: d, L: L, i: i }); } });
    C.sort(function (u, v) { return u.d - v.d; });
    for (let k = 0; k < C.length && k < 90; k++) { const p = C[k].L[C[k].i], n = C[k].L[C[k].i + 1]; if (!ok(p.x, p.z)) continue; const h = Math.atan2(n.x - p.x, n.z - p.z); return (t.at = { x: p.x, z: p.z, h: (to.x - p.x) * Math.sin(h) + (to.z - p.z) * Math.cos(h) < 0 ? h + PI : h, by: g.state }); }
    return null;
  }

  // ---- REAL: a car, a crew, a gun -------------------------------------------------------
  const SEAT = ["driver", "gun", "shotgun", "rearR"];
  // who sits in it when it comes: its driver, and everybody if it comes where people are drawn
  function aboardAt(g, t, q) { return g.state === "home" ? [] : SEAT.slice(0, dist(you(), q) < NEAR() + 30 ? Math.min(t.men, SEAT.length) : 1); }
  // (its men, and the look of the car, are made ahead a piece at a time: whole, a pickup with its crew was a tenth of a second and more)
  function ready(g, t, role, q) { const M = t.H || (t.H = {}); return !arena() || !CBZ.cityPostAhead || CBZ.cityPostAhead(M[role] || (M[role] = {}), q.x, q.z, who(g, t, role)); }
  function ahead(g, t, q, roles) {
    const E = CBZ.cityEcon, base = E && E.carByName && E.carByName("Bison Rampart"); if (!base || !arena()) return true;
    if (CBZ.cityCarLookReady && !CBZ.cityCarLookReady(Object.assign({}, base, { color: t.paint }))) return false;
    return roles.every(function (r) { return ready(g, t, r, q); });
  }
  const who = (g, t, role) => ({ src: "kites:road", parent: arena().root, rng: rng, kind: "civilian", archetype: "militant", job: role === "driver" ? "militant driver" : role === "gun" ? "militant gunner" : "militant", gender: "m", aggr: 0.68, armed: true, weapon: role === "driver" ? "Pistol" : CBZ.frontier && CBZ.frontier.arms && CBZ.frontier.arms.gunOf("kites", role.length + t.i) === "LMG" ? "LMG" : "AK-47", controlled: true, hp: 130, wealth: 0.2, allowVisibleSpawn: true });
  function person(g, t, role, x, z) {
    if (!CBZ.cityPostNpc || !arena()) return null;
    const H = t.H && t.H[role]; if (H) delete t.H[role]; if (H && H.J) H.J.finish();
    const p = H && H.J ? CBZ.cityPostSoon(H, x, z, who(g, t, role)) : CBZ.cityPostNpc(x, z, who(g, t, role));
    if (!p) return null;
    p.organization = K.ORG; p._cellRank = "runner"; p._kite = g.id; p.ammo = 240; p._role = role; p._hp = p.hp; p._goalCD = 1e9; p._reach = 85;
    return p;
  }
  function whenBuilt(car, fn) { (car._dress = car._dress || []).push(fn); if (car._deferred) (car._afterBuild = car._afterBuild || []).push(fn); else fn(car); }
  function mint(g, t, q, roles) {
    const E = CBZ.cityEcon; if (!CBZ.cityMakeCar || !E || !E.carByName) return false;
    const base = E.carByName("Bison Rampart"); if (!base) return false;
    const car = CBZ.cityMakeCar(q.x, q.z, q.h, false, Object.assign({}, base, { color: t.paint }), 0.95, t.paint); if (!car) return false;
    car._military = true; car._kites = g.id; car.road = null; car.ai = true; car.stolen = false; car.owned = false; car.v = g.state === "home" || q.there && g.state !== "patrol" ? 0 : 8;
    car.pos.y = MC.ground(q.x, q.z);
    if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(car);
    t.car = car; t.s = q.s != null ? q.s : Math.max(0, g.s - t.i * 17); t.crew.length = 0; t.at = null; t.out = t.parked = t.set = false;
    t.rest = g.state === "home" ? 0 : Math.min(t.men, SEAT.length) - roles.length;
    /* A PHONE MAKES A CAR WITHOUT A BODY past sixty metres, and builds one for a car that stands only when you are 60 m
       from it, 24 m when ten others are built, and never on a slow frame (vehicles.js pumpPhoneDeferred). So a checkpoint
       was two men on an empty road and the pickups came out of the air before your windscreen, with nobody at the wheel:
       the crew is given its seats here, and a car without a cabin has none. These two have their bodies from the start. */
    if (car._deferred && CBZ.cityMaterializeCar) { try { CBZ.cityMaterializeCar(car); } catch (e) {} }
    whenBuilt(car, function (c) { const v = (c.group.userData && c.group.userData.carVisual) || c.group, P = v.userData && v.userData.partCtx, d = (c.group.userData && c.group.userData.vehicleDims) || c.dims || {}; if (P && P.bed && MC.dressTruck) MC.dressTruck(v, P.bed, d.width || 2.03); });
    /* THE GUN GOES ON WHEN THERE IS A BED TO PUT IT ON. A car's body is built after the car (vehicles.js _deferred), and
       until then nobody knows where its bed is: every pickup whose body came a moment late drove without its gun for
       good (page, r43/pickup: two trucks, no mount). */
    t.mount = null; whenBuilt(car, function (c) {
      if (t.car !== c || t.mount || c._yours || !CBZ.gunMount) return;
      t.mount = CBZ.gunMount.fit(c, { on: "bed", rounds: t.rounds, shield: t.shield }); if (!t.mount || g.state === "home") return;
      const p = t.crew.find(function (q) { return !q.dead && q._npcAttached && q._role === "rearR"; }) || t.crew.find(function (q) { return !q.dead && q._npcAttached && q._role === "shotgun"; }); if (p) { dismount(t, p); aboard(t, p, "gun"); }
    });
    roles.forEach(function (r) { aboard(t, person(g, t, r, q.x, q.z), r); });
    if (g.state === "home") park(t, q); else if (q.there && (g.state === "block" || g.state === "cut")) settle(g, t, q);
    return true;
  }
  // one truck of the group a beat, or one man of a crew, while one or the other is missing
  function raise_(g) {
    const t = g.trucks.find(function (q) { return q.alive && q.men > 0 && !q.car; }); if (!t) return;
    if (!g.real && g.state !== "home") {
      const P = you(), out = GR.filter(function (o) { return o.real && o.state !== "home"; });
      if (out.length >= 2) { out.sort(function (a, b) { return dist(P, b) - dist(P, a); }); if (out[0].foe || dist(P, out[0]) < dist(P, g) + 60 || dist(P, out[0]) < NEAR() + 100 || !hidden(out[0])) return; fold(out[0]); }
    }
    const q = spot(g, t); if (!q) return; const roles = aboardAt(g, t, q);
    if (ahead(g, t, q, roles) && mint(g, t, q, roles)) { g.real = true; if (!t.i || q.s != null && !g.trucks.some(function (o) { return o !== t && o.car; })) g.s = t.s; }
  }
  function crews(g) {
    if (g.state === "home") return; const P = you(), n = NEAR();
    g.trucks.forEach(function (t) {
      const c = t.car; if (!c || t.gone || c.dead) return; const d = dist(P, c.pos);
      if (d > n + 120 && !g.foe) { t.crew.slice().forEach(function (p) { if (p._role !== "driver" && !p.dead) { letGo(t, p); t.crew.splice(t.crew.indexOf(p), 1); t.rest++; if (g.men && g.men[t.i] === p) g.men[t.i] = null; } }); return; }
      if (d > n || !(t.rest > 0) || d < n - 60 && !unseen(c.pos.x, c.pos.z)) return;
      const role = SEAT.find(function (r) { return r !== "driver" && !t.crew.some(function (p) { return p._role === r; }); }); if (!role || !ready(g, t, role, c.pos)) return;
      const p = person(g, t, role, c.pos.x, c.pos.z); t.rest--; if (p && aboard(t, p, role) && t.set && (p._role === "shotgun" || p._role === "rearR")) atBlock(g, t, p, true);
    });
  }
  function letGo(t, p) {
    if (!CBZ.cityUnpostNpc) return; if (t.mount && t.mount.gunner === p) CBZ.gunMount.leave(t.mount);
    if (p._occSeat) { p._occSeat.ped = null; p._occSeat.gone = true; p._occSeat = null; }
    if (p._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(p, { state: "walk" }); } catch (e) {} }
    if (p._post) CBZ.cityPostRelease(p, "far"); p.inCar = null; CBZ.cityUnpostNpc(p);
  }
  function aboard(t, p, role) {
    if (!p) return false;
    const car = t.car;
    if (role === "gun" && !(t.mount && !t.mount.dead && (!t.mount.gunner || t.mount.gunner.dead || t.mount.gunner === p))) role = t.crew.some(function (q) { return q !== p && !q.dead && q._role === "shotgun"; }) ? "rearR" : "shotgun";       // (no gun left, or somebody at it: he sits)
    p._role = role; if (t.crew.indexOf(p) < 0) t.crew.push(p);
    if (p._post && CBZ.cityPostRelease) CBZ.cityPostRelease(p, "aboard");
    p.rage = null; p.controlled = true; p.inCar = car; p.guard = null; p._holdAt = p._stand = null;
    if (role === "gun") { if (!(t.mount && CBZ.gunMount.man(t.mount, p))) return false; }
    else {
      let ok = false; try { ok = CBZ.carOccupancySeat && CBZ.carOccupancySeat(car, role, p, { armed: true, spawned: false }); } catch (e) { ok = false; }
      if (!ok && p.group) p.group.visible = false;                     // (no cabin yet, a far car on a phone: he rides unseen until it is built)
      if (role === "driver") { car.npcDriver = p; car.driver = { aggr: 0.95 }; car.ai = true; car.abandoned = false; }
    }
    return true;
  }
  // out of his seat, on his feet beside his own door
  function dismount(t, p, side) {
    const car = t.car, h = car.heading || 0, s = side || (p._role === "driver" ? 1 : -1);
    if (p._role === "gun" && t.mount && t.mount.gunner === p) CBZ.gunMount.leave(t.mount);
    if (p._occSeat) { p._occSeat.ped = null; p._occSeat.gone = true; p._occSeat = null; p._occCar = null; }
    const x = car.pos.x + Math.cos(h) * 1.9 * s, z = car.pos.z - Math.sin(h) * 1.9 * s;
    if (p._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(p, { state: p.dead ? "dead" : "walk", x: x, z: z, ground: true }); } catch (e) {} }
    else if (p.pos && p.pos.set && !p.dead) p.pos.set(x, MC.ground(x, z), z);
    p.inCar = null; if (car.npcDriver === p) car.npcDriver = null;
    if (!p.dead) { p.controlled = false; if (p.group) p.group.visible = true; p._holstered = false; p._gunHidden = false; }
  }
  function stand(g, p, x, z, face, o) {
    if (!CBZ.cityPostStand) return;
    K.hold(p, x, z);
    CBZ.cityPostStand(p, Object.assign({ x: x, z: z, face: face, kind: "guard", radius: 0.9, leash: 26, senses: 1, returnT: 5, relaxed: false, tag: "kites:road:" + g.id, job: p.job,
      threat: function () { const f = g.foe; return f && !f.dead && f.pos && T0.t - g.seenT < 5 && dist(f.pos, p.pos) < 110 ? f : null; } }, o || {}));
  }
  function park(t, q) { const c = t.car; if (q && g0(t) === "home" && Math.cos(q.h - c.heading) < 0) q = { x: q.x, z: q.z, h: q.h + PI };       // (nose in or nose out, as he came; never spun round)
    if (CBZ.cityClearRouteDrive) CBZ.cityClearRouteDrive(c, false); c.v = 0; c.vx = c.vz = 0; c.ai = false; c.road = null; if (q) { c.pos.x = q.x; c.pos.z = q.z; c.heading = q.h; if (c.group) c.group.rotation.y = q.h; } t.parked = true; }
  function g0(t) { return t.g.state === "back" ? "home" : ""; }
  function fold(g) {                                                    // back to numbers
    g.trucks.forEach(function (t) {
      const c = t.car; if (!c) return;
      if (t.mount && !t.mount.dead) { t.rounds = t.mount.rounds; t.shield = t.mount.shield > 0; CBZ.gunMount.off(t.mount); } t.mount = null;
      t.crew.forEach(function (p) { if (!p.dead) letGo(t, p); });
      t.crew.length = 0;
      if (!c.player && !c._yours) { if (c.group && c.group.parent) c.group.parent.remove(c.group); const i = CBZ.cityCars ? CBZ.cityCars.indexOf(c) : -1; if (i >= 0) CBZ.cityCars.splice(i, 1); c.dead = true; c.ai = false; c.npcDriver = null; }
      t.car = null;
    });
    dropProps(g);
    backInCamp(g); g.board = null; g.real = false; g.toll = null; unset(g);
  }
  // ---- THE CHECKPOINT ---------------------------------------------------------------------
  function blockAt(g) { return g.state === "cut" && g.cut || g.block; }
  function unset(g) { g.set = false; g.men = null; g.trucks.forEach(function (t) { t.set = false; t.inT = 0; }); }
  // a truck stands where it belongs (`q`: nobody sees it, it is put there to a hair) and two of its men get down
  function settle(g, t, q) {
    park(t, q || null); t.set = true;
    t.crew.slice().forEach(function (p) { if (!p.dead && (p._role === "shotgun" || p._role === "rearR")) atBlock(g, t, p, !!q); });
    if (t.mount) t.mount.home = 0;
    props(g, blockAt(g)); g.set = true;
  }
  function atBlock(g, t, p, now) {
    const b = blockAt(g), u = { x: Math.sin(b.h), z: Math.cos(b.h) }, r = { x: u.z, z: -u.x }, s = t.i ? -1 : 1, k = t.crew.some(function (q) { return q !== p && !q.dead && q._stand; }) ? 1 : 0;
    if (p._npcAttached) dismount(t, p, k ? 1 : -1);
    const x = b.x + r.x * (k ? 5.6 * s : 0.6 * s) + u.x * (t.i ? 13 : -5), z = b.z + r.z * (k ? 5.6 * s : 0.6 * s) + u.z * (t.i ? 13 : -5);
    p._stand = { x: x, z: z, face: b.h + (t.i ? 0 : PI) }; if (now && p.pos.set) p.pos.set(x, MC.ground(x, z), z);
    stand(g, p, x, z, p._stand.face); if (!k) (g.men = g.men || [])[t.i] = p;
  }
  function props(g, b) {
    const u = { x: Math.sin(b.h), z: Math.cos(b.h) }, r = { x: u.z, z: -u.x };
    if (!g.props && MC.drum && window.THREE) {                              // drums and tyres where the lane narrows
      const THREE = window.THREE, m = MC.mats(), G = new THREE.Group(); G.name = "kites-block";
      [[1.2, -9, 0], [-1.6, 20, 1], [5.2, -7, 1], [-5.6, 18, 0]].forEach(function (q, i) { const o = new THREE.Mesh(q[2] ? MC.tyres() : MC.drum(i ? 0x7a3a2b : 0x4c5a52), m.solid), x = b.x + r.x * q[0] + u.x * q[1], z = b.z + r.z * q[0] + u.z * q[1]; o.position.set(x, MC.ground(x, z), z); o.rotation.y = i * 1.3; o.castShadow = true; G.add(o); });
      // (the trucks may drive up while you watch: each drum is set out only where nobody sees it come)
      (CBZ.city.root || CBZ.scene).add(G); g.props = G;
      G.userData.jobs = G.children.slice().map(function (o) { G.remove(o); return CBZ.unseen(o, function () { G.add(o); }); });
    }
  }
  // the drums go as they came: one by one, where nobody looks
  function dropProps(g) {
    const G = g.props; if (!G) return; g.props = null;
    const gone = function () { if (!G.children.length && G.parent) G.parent.remove(G); };
    (G.userData.jobs || []).forEach(function (j) { j.off(); });
    gone();
    G.children.slice().forEach(function (o) { CBZ.unseen(o, function () { G.remove(o); gone(); }); });
  }
  function flagger(g) { const M = g.men || []; for (let i = 0; i < M.length; i++) if (M[i] && !M[i].dead) return M[i]; for (const t of g.trucks) for (const p of t.crew) if (!p.dead && !p._npcAttached) return p; return null; }
  function ask() { const c = (CBZ.game && CBZ.game.cash) || 0; return Math.max(100, Math.min(3000, Math.round(c * 0.18 / 10) * 10)); }
  function wirePay(g, man) {
    if (!man || man._tollWired || !CBZ.interactions || !CBZ.interactions.registerFor) return; man._tollWired = true;
    CBZ.interactions.registerFor(man, { id: "kites-toll", slot: "e", prio: 120, forceYes: true, campaignSafe: true,
      label: function () { return "Pay $" + (g.toll ? g.toll.ask : 0); },
      canShow: function () { return !!(g.toll && g.toll.stage && !g.foe && !man.dead && (CBZ.game.cash || 0) > 0); }, onSelect: function () { pay(g); } });
  }
  function pay(g) {
    g = g || GR.find(function (q) { return q.toll && q.toll.stage; }); if (!g || !g.toll || g.foe) return false;
    const n = Math.min(g.toll.ask, CBZ.game.cash || 0), short = n < g.toll.ask; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(-n);
    if (CBZ.sfx) CBZ.sfx("coin");
    g.c.purse = (g.c.purse || 0) + n; T0.pass = T0.t + 1200; T0.camps.forEach(function (c) { c.pass = T0.pass; c.warn = 0; });
    say(flagger(g), short ? "That's all you have? Go on, get out of here." : pick(["Good. Nobody will bother you today.", "Smart man. Drive.", "Go. Tell them it's safe."]));
    event("paid", { group: g.id, n: n }); g.toll = null; g.done = T0.t; return true;
  }
  function rob(g) {
    const n = Math.round((CBZ.game.cash || 0) * 0.85); if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(-n); g.c.purse = (g.c.purse || 0) + n;
    if (CBZ.sfx) CBZ.sfx("coin"); say(flagger(g), n > 40 ? "We'll take all of it, then." : "Nothing? Then walk home and tell them."); event("robbed", { group: g.id, n: n });
    T0.pass = T0.t + 300; T0.camps.forEach(function (c) { c.pass = T0.pass; }); g.toll = null; g.done = T0.t;
    // and what is in the back of it: half a dozen crates, carried over by hand, set down behind their block. There they stand (src/frontier/roadmen.js)
    const F = CBZ.frontier, car = CBZ.player.driving && CBZ.player._vehicle, two = (g.men || []).filter(function (p) { return p && !p.dead; }).slice(0, 2), b = blockAt(g);
    if (F && F.carryOff && car && b && two.length && CBZ.loads.inCar(car).length) { const r = b.h != null ? { x: Math.cos(b.h), z: -Math.sin(b.h) } : { x: 1, z: 0 }, at = two.map(function (p) { return p._post ? { x: p._post.x, z: p._post.z } : null; });
      say(two[0], "And the crates. Out with them."); F.carryOff(two, car, { x: b.x + r.x * 7.5, z: b.z + r.z * 7.5 }, 6, function () { two.forEach(function (p, i) { const q = p._stand || at[i]; if (p._post && q) { p._post.x = q.x; p._post.z = q.z; } }); }); }
  }
  function tollStep(g, dt) {
    const P = you(), b = blockAt(g), d = dist(P, b), car = CBZ.player.driving && CBZ.player._vehicle, v = car ? Math.abs(car.v || 0) : 0, man = flagger(g);
    if (!man) return;
    if (K.member?.()) { g.toll = null; return; }
    if (T0.t < (T0.pass || 0)) { if (d < 45 && !g.waved) { g.waved = true; say(man, pick(["Go on.", "He's paid. Let him through."])); } if (d > 90) g.waved = false; return; }
    if (d > 130) { g.toll = null; return; }
    const saw = K.sees(man, PA(), { range: 120, wide: true }) || g.trucks.some(function (t) { return t.mount && t.mount.gunner && K.sees(t.mount.gunner, PA(), { range: 110, wide: true }); });
    if (saw) { g.seenT = T0.t; g.sx = P.x; g.sz = P.z; }
    if (!g.toll) { if (saw && d < 100 && T0.t - (g.done || -99) > 60) { g.toll = { stage: 0, t: 0, near: d, ask: ask() }; say(man, pick(["Stop! Stop the car!", "You! Stop here!"])); event("halt", { group: g.id, d: Math.round(d) }); wirePay(g, man); } return; }
    const q = g.toll; q.t += dt; q.near = Math.min(q.near, d);
    if (q.stage === 0) {
      if (d < 34 && v < 2.2) { q.stage = 1; q.t = 0; say(man, "The road is ours. " + q.ask + " dollars."); event("toll", { group: g.id, ask: q.ask }); }
      else if (q.near < 24 && d > q.near + 9 || q.near < 40 && d > 62 && v > 8) hostile(g, PA(), "ran");                // through, or turned on his heel under their noses
      else if (q.near > 40 && d > 105) { event("turned", { group: g.id }); g.toll = null; g.done = T0.t; }                     // saw it in time and went back: that is allowed
      return;
    }
    // he comes to your window
    if (man._post && P) { const h = car ? car.heading : CBZ.player.heading || 0, x = P.x + Math.cos(h) * (car ? 1.9 : 1.4), z = P.z - Math.sin(h) * (car ? 1.9 : 1.4); man._post.x = x; man._post.z = z; const f = Math.atan2(P.x - x, P.z - z); man._post.fx = Math.sin(f); man._post.fz = Math.cos(f); }
    if (d > 60 && v > 6) { hostile(g, PA(), "ran"); return; }
    if (q.t > 13 && q.stage === 1) { q.stage = 2; say(man, pick(["The money. Now.", "I'm not asking again."])); }
    if (q.t > 24) { if (dist(man.pos, P) < 9) rob(g); else hostile(g, PA(), "refused"); if (man._stand) { man._post && (man._post.x = man._stand.x, man._post.z = man._stand.z); } }
  }
  /* everybody else on that road is stopped too: he waits, a man walks over, he
     pays and goes. (Their lights and engines are the city's own traffic.) */
  function robTraffic(g, dt) {
    const b = blockAt(g), C = CBZ.cityCars; if (!C) return;
    for (let i = 0; i < C.length; i++) {
      const c = C[i]; if (!c || c.player || c.dead || c._kites || c._kitePaid > T0.t || !(c.ai || c.npcDriver) || !c.pos) continue;
      const d = dist(c.pos, b); if (d > 30) continue;
      if (c._patrolCar || c._emergency || c._cruiser) { if (d < 30 && !g.foe) { const cop = (CBZ.cityCops || []).find(function (p) { return p && !p.dead && p.pos && dist(p.pos, c.pos) < 12; }); if (cop) hostile(g, cop, "police"); } continue; }
      if (!c._kiteT) { c._kiteT = T0.t + 8 + rng() * 5; g.held = c; }
      if (T0.t > c._kiteT) { c._kitePaid = T0.t + 90; c._kiteT = 0; g.c.purse = (g.c.purse || 0) + 40 + ((rng() * 90) | 0); if (g.held === c) g.held = null; event("traffic", { group: g.id });
        // one in six has nothing, or too good a coat: he goes to the cage, his car stays where it is
        if (rng() < 0.16 && CBZ.militantDeeds && !CBZ.militantDeeds.captive(g.c) && c.npcDriver && !c.npcDriver.dead && you() && dist(you(), c.pos) > 60 && unseen(c.pos.x, c.pos.z)) { const p = c.npcDriver; if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(c); c.npcDriver = null; c.ai = false; c.abandoned = true; c.v = 0; if (CBZ.cityUnpostNpc && p._occupySrc) CBZ.cityUnpostNpc(p); CBZ.militantDeeds.hold(g.c); } }
    }
  }
  function holdTraffic() { for (const g of GR) if (g.real && g.held) { const c = g.held; if (c.dead || c.player || !c._kiteT) { g.held = null; continue; } c.v = 0; c.vx = c.vz = 0; } }

  // ---- THE CHASE -------------------------------------------------------------------------------
  function hostile(g, foe, why) {
    if (!foe) return; const fresh = !g.foe;
    g.foe = foe; g.seenT = T0.t; if (foe.pos) { g.sx = foe.pos.x; g.sz = foe.pos.z; }
    if (!fresh) return;
    g.toll = null; if (foe === PA()) { T0.pass = 0; T0.camps.forEach(function (c) { c.pass = 0; }); }
    g.was = g.state; g.state = "hunt"; g.t = 0; event("hunt", { group: g.id, why: why, foe: foe === PA() ? "you" : foe.name || foe.kind || "?" });
    say(flagger(g) || (g.trucks[0].crew || [])[0], pick(why === "ran" ? ["After him!", "He's running! Go, go!"] : ["Shoot him!", "He's got a gun! Fire!"]));
    if (g.real) g.trucks.forEach(function (t) { t.parked = false; if (t.car && t.crew.some(function (p) { return p._role === "driver" && !p.dead; })) t.car.ai = true; });
    call(g);
  }
  // the radio: the others hear it if this camp's mast stands and theirs does
  function up(c) { return !(c.goods && c.goods.mast === false) && !(c.place && c.place.mast && c.place.mast.up === false) && !c.dead; }
  function call(g) {
    if (!up(g.c) || g.foe !== PA()) return;
    const P = you(); if (!P) return;
    GR.forEach(function (o) {
      if (o === g || o.foe || !alive(o) || !up(o.c) || (o.state !== "patrol" && o.state !== "home" && o.state !== "block")) return;
      const d = Math.hypot(o.x - P.x, o.z - P.z); if (d > 3600) return;
      const car = CBZ.player.driving && CBZ.player._vehicle, h = car ? Math.atan2(car.vx || Math.sin(car.heading), car.vz || Math.cos(car.heading)) : 0;
      let best = null, bs = -1e9;                                                  // the road 500 to 1100 m on, the way you are going
      K.roads().forEach(function (L) { const n = lengthOf(L); for (let s = 0; s < n; s += 40) { const q = along(L, s, 0), e = Math.hypot(q.x - P.x, q.z - P.z); if (e < 500 || e > 1100) continue; const k = Math.cos(wrap(Math.atan2(q.x - P.x, q.z - P.z) - h)) * 500 - Math.hypot(q.x - o.x, q.z - o.z) * 0.25; if (k > bs) { bs = k; best = q; } } });
      if (!best) return;
      // (trucks you can see are not whisked up the road: they come after you instead. In camp nobody sits in them: launch() sees to that)
      if (o.real) { if (Math.hypot(o.x - P.x, o.z - P.z) < 260 || !hidden(o)) { if (o.state !== "home") hostile(o, g.foe, "called"); return; } fold(o); }
      o.cut = { x: best.x, z: best.z, h: best.face }; o.state = "cut"; unset(o); o.t = 0; event("radio", { from: g.id, to: o.id, d: Math.round(d) });
    });
  }
  function drive(t, q, v, vs, o) {
    const c = t.car; if (!c || !CBZ.cityRouteDrive || !c.npcDriver || c.npcDriver.dead) return; c.ai = true; t.parked = false;
    CBZ.cityRouteDrive(c, Object.assign({ mode: "goto", goalX: q.x, goalZ: q.z, topV: v, offRoadTopV: vs, allowOffRoad: true, passThrough: true, stopDist: 0 }, o || {}));
  }
  // The driver goes straight for a target within 22 m, so a point 19.5 m off his bumper, that goes with him, steers the truck.
  function lead(t, ux, uz, v) {
    const c = t.car, l = Math.hypot(ux, uz) || 1, r = c._routeDrive;
    const a = t.aim && t.aim.car === c ? t.aim : (t.aim = { car: c, ux: 0, uz: 0, pos: { get x() { return c.pos.x + a.ux; }, get z() { return c.pos.z + a.uz; } } });
    a.ux = ux / l * 19.5; a.uz = uz / l * 19.5;
    if (!r || r.target !== a) drive(t, a.pos, v, v, { mode: "pursuit", target: a }); else r.topV = r.offRoadTopV = v;
  }
  function huntStep(g, dt) {
    const f = g.foe; g.t += dt;
    if (!f || f.dead || f !== PA() && f.ko > 0) { event("won", { group: g.id }); calm(g); return; }
    let saw = false;
    g.eye = ((g.eye || 0) + 1) % 8;
    for (const t of g.trucks) { const p = t.crew[(g.eye + t.i) % Math.max(1, t.crew.length)]; if (p && !p.dead && K.sees(p, f, { range: 120, wide: true })) { saw = true; break; } }
    if (saw) { g.seenT = T0.t; g.sx = f.pos.x; g.sz = f.pos.z; g.hush = false; }
    const lost = T0.t - g.seenT, car = f === PA() && CBZ.player.driving && CBZ.player._vehicle || f.inCar;
    if (lost > 24 && g.state === "hunt") { g.state = "seek"; g.t = 0; event("lost", { group: g.id }); }
    if (g.state === "seek" && saw) { g.state = "hunt"; event("found", { group: g.id }); }
    if (g.state === "seek" && g.t > 38 || lost > 75 || Math.hypot(f.pos.x - g.x, f.pos.z - g.z) > 900) { event("gaveup", { group: g.id }); calm(g); return; }
    g.still = !car || Math.hypot(car.vx || 0, car.vz || 0) < 2 ? (g.still || (car ? 0 : 1.3)) + dt : 0;                       // on foot, or stopped with the engine running
    g.trucks.forEach(function (t) {
      const c = t.car; if (!c || t.gone || leaving(t, g)) return; const d = Math.hypot(f.pos.x - c.pos.x, f.pos.z - c.pos.z), out = t.crew.filter(function (p) { return !p.dead && !p._npcAttached; });
      if (g.state === "seek") { const a = g.t * 0.22 + t.i * 2.1; drive(t, { x: g.sx + Math.sin(a) * 46, z: g.sz + Math.cos(a) * 46 }, 13, 10); return; }
      // on foot or stopped: they do not run over you, they stop at forty metres and get out; the gun stays manned
      if (g.still > 1.2 && d < 46 + Math.abs(c.v || 0) * 0.7 && saw) { if (!t.parked) { if (Math.abs(c.v || 0) > 1) { lead(t, Math.sin(c.heading), Math.cos(c.heading), 0.01); return; } park(t); t.crew.slice().forEach(function (p, k) { if (!p.dead && p._npcAttached && (p._role === "shotgun" || p._role === "rearR")) { dismount(t, p); const s = k & 1 ? 1 : -1, h = c.heading; stand(g, p, c.pos.x + Math.cos(h) * 2.6 * s - Math.sin(h) * 2, c.pos.z - Math.sin(h) * 2.6 * s - Math.cos(h) * 2, Math.atan2(f.pos.x - c.pos.x, f.pos.z - c.pos.z)); } }); } return; }
      const vv = car ? Math.hypot(car.vx || 0, car.vz || 0) : 0; if (out.length && (d > 70 || vv > 5) && !boarded(g, t) && t.bT < 9) return;       // you drive off: everybody in first, nine seconds at most
      const h = c.heading, dx = f.pos.x - c.pos.x, dz = f.pos.z - c.pos.z;
      const same = vv > 3 && (car.vx * Math.sin(h) + car.vz * Math.cos(h)) / vv > (t.turn ? 0.95 : 0.2);                                       // (in front of you and going your way is not the wrong way)
      t.turn = d > 14 && !same && (dx * Math.sin(h) + dz * Math.cos(h)) / d < (t.turn ? 0.95 : 0.2);
      if (t.turn) { lead(t, dx / d, dz / d, 9); return; }              // turned the wrong way: round on the spot, there is sand enough
      const sand = saw && d < 190 && CBZ.roadSegmentAt && !CBZ.roadSegmentAt(f.pos.x, f.pos.z, 6);                            // out on the open sand there is no road to look for: straight at you
      if (t.i % 2 === 1 && vv > 3) {                                                                                      // the second goes past you, and on the brakes in front of you
        const ux = car.vx / vv, uz = car.vz / vv, ahead = -(dx * ux + dz * uz), side = -(dx * uz - dz * ux);
        if (d < 48 && Math.sin(h) * ux + Math.cos(h) * uz > 0.7) {
          if (ahead < -7 && Math.abs(side) > 1.5) t.side = side > 0 ? 1 : -1; else if (!t.side) t.side = 1;
          t.past = ahead > (t.past ? 5 : 15); const want = t.past ? 0 : t.side * 4.4, k = Math.max(-2, Math.min(2, want - side)) / 19.5;
          lead(t, ux + uz * k, uz - ux * k, t.past ? (Math.abs(side) < 1.6 ? Math.max(2, vv * 0.55) : vv + 2) : Math.max(12, vv + 9)); return;
        }
        if (sand) { const k = vv * Math.min(4, d / 24); lead(t, dx + ux * k, dz + uz * k, 25); return; }
        if ((t.cutT = (t.cutT || 0) - dt) <= 0) { t.cutT = 1.4; const k = vv * Math.min(5, d / 24); drive(t, { x: f.pos.x + ux * k, z: f.pos.z + uz * k }, 33, 25); }       // to where you will be
        return;
      }
      if (sand && d > 26) { lead(t, dx, dz, 22); return; }
      if (!c._routeDrive || c._routeDrive.mode !== "pursuit" || c._routeDrive.target !== f) drive(t, f.pos, 29, 22, { mode: "pursuit", target: f, passThrough: false });
    });
  }
  function calm(g) { g.foe = null; g.state = "back"; g.t = 0; unset(g); g.trucks.forEach(function (t) { t.cutT = 0; if (t.mount) CBZ.gunMount.trigger(t.mount, false); }); }

  // ---- WHAT HAPPENS TO A CREW --------------------------------------------------------------------
  function book(g) {
    g.trucks.forEach(function (t) {
      const c = t.car; if (!t.alive) return;
      if (!g.real || !c) return;
      if (c.player || c._yours) { if (!t.taken) { t.taken = true; c._yours = true; g.c.grudge = Math.min(4, (g.c.grudge || 0) + 2); event("truck", { group: g.id }); } t.alive = false; t.mount = null; t.car = null; return; }
      for (let i = t.crew.length - 1; i >= 0; i--) {
        const p = t.crew[i];
        if (p.rage && p.rage._kite === g.id) { p.rage = null; if (p.state === "fight") p.state = "walk"; } if (p.mem && p.mem._kite === g.id) p.mem = null;
        if (p.dead || p.culled) {
          t.crew.splice(i, 1); t.men = Math.max(0, t.men - 1); if (p._npcAttached) dismount(t, p); if (c.npcDriver === p) c.npcDriver = null;
          const P = you(), by = p.mem && p.mem.pos ? p.mem : null, mine = by === PA() || !by && P && dist(P, p.pos) < 220 && CBZ.cityHasGun && CBZ.cityHasGun();
          if (mine) g.c.grudge = Math.min(4, (g.c.grudge || 0) + 0.5); if (!g.foe && (by || mine)) hostile(g, by || PA(), "shot"); event("man", { group: g.id, role: p._role });
        } else if (p.hp < p._hp - 0.5) { p._hp = p.hp; const k = p.rage || p.mem; if (!g.foe && k && k.pos && !ours(g, k)) hostile(g, k, "shot"); }
      }
      if (c.engineHp != null && c.engineHp < (t.eng == null ? 100 : t.eng) - 4 && !g.foe && you() && dist(you(), c.pos) < 150) hostile(g, PA(), "shot"); t.eng = c.engineHp == null ? 100 : c.engineHp;
      // (whoever was given a seat before the car had one, or lost it with the body: in he goes)
      if (!c._deferred && !c._shed) for (const p of t.crew) if (p.inCar === c && !p.dead && !p._npcAttached && p._role !== "gun") { let ok = false; try { ok = CBZ.carOccupancySeat && CBZ.carOccupancySeat(c, p._role, p, { armed: true, spawned: false }); } catch (e) { ok = false; } if (ok && p.group) p.group.visible = true; }
      const riders = t.crew.filter(function (p) { return p._npcAttached; }), driver = t.crew.find(function (p) { return p._role === "driver"; });
      // the wheel: the next man slides over (six seconds with nobody at it)
      if (!driver && riders.length && !c.dead) { t.noDrive = (t.noDrive || 0) + 0.2; if (t.noDrive > 6) { const n = riders.find(function (p) { return p._role !== "gun"; }); if (n) { if (n._occSeat) { n._occSeat.ped = null; n._occSeat.gone = true; n._occSeat = null; } aboard(t, n, "driver"); t.noDrive = 0; } } } else t.noDrive = 0;
      // the gun: somebody from the back climbs to it
      if (t.mount && !t.mount.dead && !t.mount.gunner && g.foe) { t.noGun = (t.noGun || 0) + 0.2; if (t.noGun > 5) { const n = t.crew.find(function (p) { return p._role === "rearR"; }) || t.crew.find(function (p) { return p._role === "shotgun" && p._npcAttached; }); if (n && (n._npcAttached || dist(n.pos, c.pos) < 5)) { if (n._npcAttached) dismount(t, n); aboard(t, n, "gun"); } t.noGun = 0; } } else t.noGun = 0;
      // burning, dead or on its roof: everybody out, and they fight where they stand
      const wreck = c.dead || c._husk || c._onFire || c.engineHp != null && c.engineHp <= 0 || c._crash && c._crash.a && Math.abs(wrap(c._crash.a)) > 0.9;
      if (wreck && !t.gone) { t.gone = true; t.crew.slice().forEach(function (p, k) { if (p._npcAttached) dismount(t, p, k & 1 ? 1 : -1); if (!p.dead) stand(g, p, c.pos.x + (k & 1 ? 5 : -5), c.pos.z + (k < 2 ? 5 : -5), 0); }); event("wreck", { group: g.id }); }
      if (!t.crew.length) {                                                  // nobody left: it stands there with its key in it, and it is whoever's
        if (g.state !== "home") { t.alive = false; c.npcDriver = null; c.ai = false; c.abandoned = true; c.owned = true; c._yours = true; c._military = false; c.v *= 0.5; t.car = null; if (c._routeDrive && CBZ.cityClearRouteDrive) CBZ.cityClearRouteDrive(c, false); event("empty", { group: g.id }); }
      }
    });
    if (!alive(g) && !g.over) { g.over = T0.t; g.state = "home"; event("groupdead", { group: g.id }); }
  }
  // a camp sends new men and another truck after three days, while it has anybody
  function refill(g) {
    const d = CBZ.dayCount ? +CBZ.dayCount() || 0 : 0; if (g.lostDay == null) g.lostDay = d; const short = g.trucks.some(function (t) { return !t.alive || t.men < (phone() ? 3 : 4); });
    if (!short) { g.lostDay = d; return; }
    if (d - g.lostDay >= 3 && !g.real && !g.c.dead) { g.lostDay = d; g.over = 0; g.trucks.forEach(function (t) { t.alive = true; t.men = phone() ? 3 : 4; t.rounds = 300; t.shield = true; t.gone = t.taken = false; t.eng = 100; }); }
  }
  /* IN CAMP, WHEN IT IS UP: the drivers run to the trucks under the nets and man
     the guns there (militants.js alarm() asks). */
  function gunFor(c, m) {
    const g = c.group; if (!g || !g.real || g.state !== "home" || !/^driver/.test(m.row[0])) return null;
    const t = g.trucks[/friend/.test(m.row[0]) ? 1 : 0]; if (!t || !t.car || !t.mount || t.mount.dead || t.mount.gunner) return null;
    const h = t.car.heading; return { t: t, x: t.car.pos.x - Math.sin(h) * 3.4, z: t.car.pos.z - Math.cos(h) * 3.4, face: h };
  }

  /* AND WHEN YOU DRIVE OFF they come after you: the men nearest the trucks run
     to them, a driver and a gunner each before anybody else, and what they leave
     is a camp with four men fewer in it. They are its men till they are back. */
  function launch(g, dt) {
    const c = g.c, P = you();
    if (!g.board) {
      if (!c.up || c.foe !== PA() || T0.t - c.upT < 2.5 || !(CBZ.player.driving && dist(P, c) > 34 || dist(P, c) > 95)) return false;
      const jobs = []; g.trucks.forEach(function (t) { if (t.car && t.alive && !t.gone) { if (!(t.mount && t.mount.gunner)) jobs.push([t, "gun"]); jobs.push([t, "driver"]); } });
      const free = c.men.filter(function (m) { return m.alive && !m.away && m.ped && !m.ped.dead && !(m.gun && m.gun.on) && !/^(gate|look)/.test(m.at || ""); });
      g.board = []; g.bt = 0;
      jobs.sort(function (a, b) { return (a[0].i - b[0].i) || (a[1] === "driver" ? -1 : 1); }).forEach(function (j) { if (g.board.length >= Math.ceil(free.length * 0.6)) return; let b = null, bd = 1e9; free.forEach(function (m) { const d = dist(m.ped.pos, j[0].car.pos); if (!m._b && d < bd) { bd = d; b = m; } }); if (b) { b._b = true; g.board.push({ m: b, t: j[0], role: j[1] }); } });
      free.forEach(function (m) { m._b = false; });
      if (!g.board.some(function (q) { return q.role === "driver"; })) { g.board = null; return false; }
      event("board", { group: g.id, n: g.board.length });
    }
    g.bt += dt; let left = 0;
    g.board.forEach(function (q) {
      const p = q.m.ped || q.p; if (q.in || !p || p.dead) return; q.p = p;
      const car = q.t.car, h = car.heading, x = car.pos.x + (q.role === "gun" ? -Math.sin(h) * 3.3 : Math.cos(h) * 1.8), z = car.pos.z + (q.role === "gun" ? -Math.cos(h) * 3.3 : -Math.sin(h) * 1.8);
      if (Math.hypot(p.pos.x - x, p.pos.z - z) < 1.7) { q.m.away = true; q.m.gun = null; q.in = true; aboard(q.t, p, q.role); return; }
      left++; if (!q.sent || !p._post) { q.sent = true; stand(g, p, x, z, h, { radius: 0.8, threat: null }); K.hurry(p, 14); }
    });
    if (left && g.bt < 16) return true;
    // (a gunner who was at his gun already goes too)
    g.trucks.forEach(function (t) { const a = t.mount && t.mount.gunner; if (a && t.crew.indexOf(a) < 0) { const m = c.men.find(function (q) { return q.ped === a; }); if (m) { m.away = true; m.gun = null; } a._role = "gun"; t.crew.push(a); } t.exit = 0; });
    g.board = null; hostile(g, PA(), "camp"); return true;
  }
  function backInCamp(g) { g.c.men.forEach(function (m) { if (m.away) { m.away = false; m.ped = null; } }); }
  // out of the bay and through the gate before anything else
  function leaving(t, g) {
    if (t.exit == null) return false; const w = MC.frameOf(g.c.site), q = w.w(0, t.exit ? 33 : 21.5), c = t.car.pos;
    if (Math.hypot(q.x - c.x, q.z - c.z) < 6) { if (t.exit++) { t.exit = null; return false; } }
    drive(t, q, 9, 9); return true;
  }

  /* EVERYBODY IN. Those on foot walk to their own door and get in; true once they
     all are. A man held up for half a minute is fetched when nobody looks. */
  function boarded(g, t) {
    const c = t.car, out = t.crew.filter(function (p) { return !p.dead && !p._npcAttached; }); if (!out.length) { t.bT = 0; return true; }
    t.bT = (t.bT || 0) + 0.2;
    out.forEach(function (p) {
      const s = p._role === "driver" ? 1 : -1, x = c.pos.x + Math.cos(c.heading) * 1.9 * s, z = c.pos.z - Math.sin(c.heading) * 1.9 * s;
      if (dist(p.pos, c.pos) < 3.4 || t.bT > 30 && unseen(p.pos.x, p.pos.z)) { aboard(t, p, p._role === "gun" || p._role === "driver" ? p._role : t.crew.some(function (q) { return q !== p && q._role === "shotgun" && q._npcAttached; }) ? "rearR" : "shotgun"); return; }
      if (!p._post || Math.hypot(p._post.x - x, p._post.z - z) > 1.5) { stand(g, p, x, z, c.heading, { radius: 0.9 }); K.hurry(p, 8); }
    });
    return false;
  }

  // ---- A GROUP, five times a second -------------------------------------------------------------------
  function walkAlong(L, t, n) { const c = t.car.pos; let s = t.s, d = Math.hypot(along(L, s, 0).x - c.x, along(L, s, 0).z - c.z); for (let k = 0; k < 14; k++) { const q = along(L, s + 4, 0), e = Math.hypot(q.x - c.x, q.z - c.z); if (e > d) break; d = e; s += 4; } t.s = Math.min(n, s); return t.s; }
  function step(g, dt) {
    const P = you(); if (!P) return;
    refill(g); book(g);
    if (!alive(g)) { if (g.real && dist(P, g) > FAR()) fold(g); return; }
    const c = g.c; if (c.dead && !g.foe) g.state = "patrol";                       // (no home left: they live on the road)
    if (!g.foe && g.state !== "cut" && g.state !== "back" && g.state !== "raid") {
      let w = plan(g); if (w === "home" && c.dead) w = "patrol";
      if (w === "patrol" && w !== g.state && !routeSoon(g)) w = g.state;
      if (w !== g.state) {
        // out there and near you: everybody back into the trucks first, then on to the next thing
        // (in camp the trucks stand without a crew: they leave it while nobody sees them, and are met on the road)
        if (g.real && g.state !== "home") { g.state = "back"; g.next = w; unset(g); g.toll = null; }
        else if (!g.real || dist(P, g) > 200 && hidden(g)) { if (g.real) fold(g); g.state = w; unset(g); if (w === "patrol") { g.s = 0; routeOf(g); g.trucks.forEach(function (t) { t.s = 0; }); } }
      }
      raid(g, P);
    }
    // where it is
    if (g.real) { const t = g.trucks.find(function (q) { return q.car; }); if (t) { g.x = t.car.pos.x; g.z = t.car.pos.z; g.h = t.car.heading; } }
    else if (g.state === "patrol") { routeOf(g); g.s += dt * (g.s < g.roadA || g.s > g.roadB ? 8 : 14.5); if (g.s > g.len) g.s = 0; const q = along(g.route, g.s, 0); g.x = q.x; g.z = q.z; g.h = q.face; }
    else if (g.state === "block") { g.x = g.block.x; g.z = g.block.z; g.h = g.block.h; }
    else if (g.state === "home") { g.x = c.x; g.z = c.z; }
    else { const q = g.state === "cut" ? g.cut : g.state === "back" ? (g.next === "block" && g.block || c) : { x: g.sx, z: g.sz }, d = Math.hypot(q.x - g.x, q.z - g.z), v = g.state === "back" ? 13 : 19; if (d > 6) { g.h = Math.atan2(q.x - g.x, q.z - g.z); g.x += Math.sin(g.h) * Math.min(d, v * dt); g.z += Math.cos(g.h) * Math.min(d, v * dt); } else if (g.state === "back") { g.state = g.next || "home"; g.next = null; } else if (g.state === "cut" && (g.t += dt) > 150) { g.state = "back"; } else if (g.state === "raid" || g.state === "hunt" || g.state === "seek") { if ((g.t += dt) > 60) calm(g); } }
    const d = dist(P, g), R = REACH();
    if (g.real && d > R + 120 && g.trucks.every(function (t) { return !t.car || dist(P, t.car.pos) > R + 80; }) && hidden(g)) { fold(g); return; }
    if (d < R && !(g.state === "home" && !c.place)) raise_(g);
    if (!g.real) return;
    crews(g);
    // on foot they are seen from as far as they see you (a phone draws nobody past fifty metres who is not marked: peds.js)
    for (const t of g.trucks) for (const p of t.crew) if (!p.dead && !p._npcAttached && p.pos) p._farDraw = dist(P, p.pos) < SEEN;

    // called ahead by the radio they wait for you dark (carlamps.js `lightsOff`), and light up when they come
    g.trucks.forEach(function (t) { if (t.car) t.car.lightsOff = g.state === "cut"; });
    if (g.foe) { huntStep(g, dt); return; }
    if (g.state === "raid") { g.sx = P.x; g.sz = P.z; if (d > 320) { g.trucks.forEach(function (t) { drive(t, P, 24, 15); }); return; } hostile(g, PA(), "grudge"); return; }
    if (g.state === "home") { launch(g, dt); return; }
    if (g.state === "patrol") {
      const L = routeOf(g);
      g.trucks.forEach(function (t) {
        if (!t.car || t.gone || leaving(t, g)) return; const s = walkAlong(L, t, g.len), sand = s < g.roadA - 8 || s > g.roadB + 8, ahead = t.i ? g.trucks[t.i - 1] : null, gap = ahead && ahead.car ? ahead.s - s : 17;
        const to = along(L, Math.min(g.len, s + (sand ? 26 : 90)), 0); drive(t, to, Math.max(5, 14.5 + (gap - 17) * 0.25), Math.max(4, 9.5 + (gap - 17) * 0.2));
        if (!t.i) g.s = s; if (t.mount) CBZ.gunMount.lay(t.mount, Math.sin(T0.t * 0.35 + t.i * 2) * 1.3, 0.04, dt);         // (he looks about over the sights)
        if (!t.i && s > g.len - 12) { g.state = "back"; g.next = "home"; }
      });
      watch(g, P); return;
    }
    if (g.props && g.state !== "block" && g.state !== "cut") dropProps(g);
    if (g.state === "back" && g.next === "patrol") {
      if (g.trucks.filter(function (t) { return !t.car || t.gone || boarded(g, t); }).length < g.trucks.length) return;
      const L = routeOf(g); g.trucks.forEach(function (t) { if (!t.car) return; let b = 0, bd = 1e9; for (let s = 0; s < g.len; s += 10) { const q = along(L, s, 0), d = Math.hypot(q.x - t.car.pos.x, q.z - t.car.pos.z); if (d < bd) { bd = d; b = s; } } t.s = b; }); g.s = g.trucks.find(function (t) { return t.car; }).s; g.state = "patrol"; g.next = null; g.men = null; return;
    }
    if (g.state === "back") {
      const to = g.next === "block" && g.block ? g.block : c, home = to === c, D = Math.hypot(to.x - g.x, to.z - g.z);
      g.trucks.forEach(function (t) {
        if (!t.car || t.gone) return; if (!boarded(g, t)) return;
        if (home) { const L = MC.track(c.site), n = lengthOf(L), e = L[L.length - 1], onT = Math.hypot(e.x - t.car.pos.x, e.z - t.car.pos.z) < 40 || t.home; if (!onT && D > 60) { drive(t, e, 14, 11); return; } if (!t.home) { t.home = true; t.hs = n; } let s = t.hs; const q0 = t.car.pos; for (let k = 0; k < 14; k++) { const a = along(L, s, 0), b = along(L, Math.max(0, s - 4), 0); if (Math.hypot(b.x - q0.x, b.z - q0.z) <= Math.hypot(a.x - q0.x, a.z - q0.z)) s = Math.max(0, s - 4); else break; } t.hs = s; if (s > 6) drive(t, along(L, Math.max(0, s - 22), 0), 10, 9); else { const b = slot({ state: "home", c: c }, t.i); drive(t, b, 5, 5, { passThrough: false }); if (Math.hypot(b.x - q0.x, b.z - q0.z) < 3.5) { park(t, b); t.in = true; } } }
        else drive(t, slot({ state: "block", block: g.block, c: c }, t.i), 14, 10, { passThrough: false });
      });
      if (home ? g.trucks.every(function (t) { return !t.car || t.gone || t.in; }) : D < 14) { g.state = home ? "home" : "block"; g.next = null; unset(g); if (home) backInCamp(g); g.trucks.forEach(function (t) { t.home = t.in = false; if (home && t.car) t.crew.slice().forEach(function (p) { dismount(t, p); if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(p, { tag: "kites", remove: function (q) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(q); } }); t.crew.splice(t.crew.indexOf(p), 1); }); }); }
      return;
    }
    if (g.state === "block" || g.state === "cut") {
      // (who stands already stands; the rest drive up, and after two minutes stop where they are)
      g.trucks.forEach(function (t) { if (!t.car || t.gone || t.set) return; const q = slot(g, t.i), e = dist(q, t.car.pos); t.inT = (t.inT || 0) + dt; if (e > 5 && !(t.inT > 120 && e < 40)) drive(t, q, e > 90 ? 21 : 14, 10, { passThrough: false }); else { t.inT = 0; settle(g, t); } });
      if (g.state === "cut") { const f = PA(); if (Math.hypot(P.x - g.x, P.z - g.z) < 110) { hostile(g, f, "cut"); return; } }
      else if (g.set) { tollStep(g, dt); if (!g.foe) robTraffic(g, dt); watch(g, P); }
    }
  }
  // they are not blind to a man with a gun out, or to the law
  function watch(g, P) {
    if ((g.wT = (g.wT || 0) - 0.2) > 0) return; g.wT = 1; if (dist(P, g) > NEAR()) return;
    const L = CBZ.cityCops; if (L) for (let i = 0; i < L.length; i++) { const a = L[i]; if (a && !a.dead && !(a.ko > 0) && a.pos && Math.hypot(a.pos.x - g.x, a.pos.z - g.z) < 70) { hostile(g, a, "police"); return; } }
    for (let i = 0; i < GR.length; i++) { const o = GR[i]; if (o !== g && o.real && CBZ.militantDeeds && CBZ.militantDeeds.feud(g.id, o.id) && Math.hypot(o.x - g.x, o.z - g.z) < 95) { const t = o.trucks.find(function (q) { return q.car && q.crew.some(function (p) { return !p.dead; }); }), p = t && t.crew.find(function (q) { return !q.dead; }); if (p) { event("feud", { a: g.id, b: o.id }); hostile(g, p, "feud"); return; } } }
    if (g.state === "patrol" && !K.member?.() && T0.t > (T0.pass || 0) && dist(P, g) < 34 && !CBZ.player.driving && CBZ.cityHasGun && CBZ.cityHasGun()) { const p = g.trucks[0].crew[0]; if (p && K.sees(p, PA(), { range: 60, wide: true })) hostile(g, PA(), "armed"); }
  }
  /* THE GRUDGE. After dark, a night or more after what you did, while you are
     in their desert: the group leaves its road and comes to you. */
  function raid(g, P) {
    const c = g.c; if (!(c.grudge >= 1) || g.real || g.state === "raid") return;
    const h = CBZ.cityHour ? CBZ.cityHour() : 12, d = CBZ.dayCount ? +CBZ.dayCount() || 0 : 0; if (c.gDay == null) c.gDay = d;
    if (!(h > 20.5 || h < 3) || d === g.raidDay || h > 20.5 && d === c.gDay && c.grudge < 2) return;
    if (Math.hypot(P.x - c.x, P.z - c.z) > 3200 || CBZ.player._aircraft) return;
    g.raidDay = d; c.gDay = null; c.grudge = Math.max(0, c.grudge - 2); g.state = "raid"; g.t = 0; g.sx = P.x; g.sz = P.z; g.x = c.road ? c.road.x : c.x; g.z = c.road ? c.road.z : c.z; event("raid", { group: g.id });
  }

  // ---- THE TICKS ---------------------------------------------------------------------------------------
  let acc = 0;
  function tick(dt) {
    if (!CBZ.CONFIG.MILITANTS || !CBZ.game || CBZ.game.mode !== "city" || !T0.camps.length) return;
    if (GR.length !== T0.camps.length || GR[0].c !== T0.camps[0]) start();
    // the guns are laid every frame, or they jerk
    for (let i = 0; i < GR.length; i++) { const g = GR[i]; if (!g.real || !CBZ.gunMount) continue; const c = g.c, f = g.foe || (g.state === "home" && c.up ? c.foe : null), toll = !f && g.toll; for (const t of g.trucks) { const m = t.mount; if (!m || m.dead || !m.gunner || m.you) continue; if (f) CBZ.gunMount.serve(m, f, dt, { dark: (CBZ.nightAmount || 0) > 0.5, hold: T0.t - (g.foe ? g.seenT : c.seenT) > 3.5, range: 240 }); else if (toll && you()) { CBZ.gunMount.aim(m, { x: you().x, y: you().y + 1, z: you().z }, dt); m.held = false; } else m.held = false; } }
    holdTraffic();
    acc += dt; if (acc < 0.2) return; const s = acc; acc = 0;
    const P = you(); if (!P) return;
    if (CBZ.gunMount && GR.some(function (g) { return dist(P, g) < 900; })) CBZ.gunMount.load();                  // the gun's drawing, before anybody needs it
    for (let i = 0; i < GR.length; i++) step(GR[i], s);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(41.97, tick);

  CBZ.militantRoad = { groups: GR, hostile: hostile, pay: pay, gunFor: gunFor, fold: fold, record: record, restore: restore, state: function (g) { return { id: g.id, state: g.state, real: g.real, x: Math.round(g.x), z: Math.round(g.z), men: g.trucks.reduce(function (n, t) { return n + (t.alive ? t.men : 0); }, 0), trucks: g.trucks.filter(function (t) { return t.alive; }).length, foe: !!g.foe, grudge: g.c.grudge || 0 }; },
    _t: { near: NEAR, step: step, tick: tick, slot: slot, plan: plan, routeOf: routeOf, blockOf: blockOf, start: start, raise: raise_, spot: spot, tollStep: tollStep, huntStep: huntStep, call: call } };
})();
