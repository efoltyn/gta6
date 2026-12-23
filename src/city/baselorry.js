/* ============================================================
   city/baselorry.js — THE SUPPLY LORRY OF FORT BRANDT.

   A base that nothing ever leaves is a model of one. Three times a day a lorry
   backs out of the supply yard, goes down to the gate, shows its papers, drives
   off along Brandt Road and is gone; two and a half hours later it comes back,
   loaded, and is unloaded where it stood.

     07:30 out, 10:00 back     13:45 out, 16:00 back     20:00 out, 22:30 back
     (the last one comes home in the dark, through a gate with one lamp on it)

   IT IS A CAR LIKE ANY OTHER (CBZ.cityRegisterVehicle, body "truck"), with a
   man of the garrison at the wheel (the last man of the ranks, city/baseday.js).
   So everything the city knows about cars holds: he can be shot at the wheel or
   pulled out of the cab, it can be driven away, wrecked, stood behind. Its back
   is a bed (systems/physics.js: the same one a pickup has), under canvas: climb
   over the tailgate and nobody at the gate sees you, unless they have reason to
   look (CBZ.fortLorry.search).

   ON RAILS, like the President's column (city/motorcade.js's path and pose):
   the way is made of the base's own plan; it stops for the barrier, for a
   minute's papers, and for whoever stands in front of it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const TRIPS = [[7.5, 10], [13.75, 16], [20, 22.5]];
  const V_IN = 7, V_OUT = 14, V_BACK = 2.2, HALF = 3.5, FAR_X = 900;           // m/s inside, on the road, in reverse; half its length; how far down the road (base-local x)
  const BED = { z0: -3.42, z1: 0.97, floorY: 1.55, halfX: 1.2 };

  /* THE WAY, base-local, off the plan. back: out of the stand tail first and up into
     the north road; out: down it, along the gate road's right-hand side, through the
     way out; home: in under the canopy, up the north road, nose first into the stand. */
  function ways(P) {
    const s = standOf(P), nx = (P.roads.north.x0 + P.roads.north.x1) / 2, E = P.gates[0].x;
    return {
      back: { pts: [[s.x, s.z], [nx + 16, s.z], [nx - 3.5, s.z - 4], [nx - 3.5, s.z - 20]], r: [0, 0, 11, 0] },
      out: { pts: [[nx - 3.5, s.z - 20], [nx - 3.5, 5.4], [E - 46, 5.4], [E - 26, 7.2], [E + 24, 7.2], [E + 100, 2.7], [FAR_X, 2.7]], r: [0, 11, 20, 20, 30, 30, 0], stop: E - 13 },
      home: { pts: [[FAR_X, -2.7], [E + 100, -2.7], [E + 26, -8.4], [E - 36, -8.4], [E - 58, -4.2], [nx + 3.5, -4.2], [nx + 3.5, s.z], [s.x, s.z]], r: [0, 30, 30, 20, 20, 11, 11, 0], stop: E + 6 },
    };
  }
  function standOf(P) { for (let i = 0; i < P.stands.length; i++) if (P.stands[i].rank === "supply") return P.stands[i]; return null; }
  // what it is doing by the clock: { trip, away } ; away: it should be out
  function due(h) { for (let i = 0; i < TRIPS.length; i++) if (h >= TRIPS[i][0] && h < TRIPS[i][1]) return i; return -1; }
  /* HOW FAST NOW. d: { cap, left (m to the end), stop (m to the papers, null: shown), block (m to whoever is in the way) } */
  function wish(d, v) { let w = Math.min(d.cap, Math.sqrt(2 * 1.6 * Math.max(0, d.left))); if (d.stop != null) w = Math.min(w, Math.sqrt(2 * 1.6 * Math.max(0, d.stop - 0.4))); if (d.block < 60) w = Math.min(w, Math.sqrt(2 * 3.2 * Math.max(0, d.block - 2.5))); return w; }

  const L = { car: null, man: null, state: "none", s: 0, v: 0, P: null, paths: null, papers: 0, blockT: 0, block: 1e9, base: null, lostAt: -1, day: -1, checkT: 0, gone: false };
  function base() { return CBZ._militaryBase || null; }
  function hidden(x, z) { return CBZ.npcMintSafe ? CBZ.npcMintSafe(x, z, 30) : true; }
  function kit() { return CBZ.motorcade && CBZ.motorcade.kit || null; }

  function build(B) {
    const S = B.plan && standOf(B.plan), c = S && make(B.center.x + S.x, B.center.z + S.z, S.yaw, 77); if (!c) return null;
    c._lorry = true; if (CBZ.fortStores) CBZ.fortStores.lorry(c, []); return c;
  }
  // one of them, standing at (x, z) with nobody in it (also the one that takes men to the front: city/warlorry.js)
  function make(x, z, yaw, seed) {
    const M = CBZ.milModels, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root; if (!M || !M.has("truck") || !root || !CBZ.cityRegisterVehicle) return null;
    const made = M.truck({ seed: seed }); if (!made || !made.group) return null; const g = made.group;
    g.position.set(x, 0, z); g.rotation.y = yaw; g.userData.dynamic = true; g.userData.milName = "Army Lorry"; root.add(g);
    const dims = { width: 2.44, length: 6.93, height: 3.1, wheelbase: 4.17 }, cab = { cabW: 2.1, zR: 1.46, zF: 3.3, beltY: 2.08, roofY: 2.86, floorY: 1.42 };
    const SL = CBZ.carSeats ? CBZ.carSeats.layout(cab, "cab2") : null, D = SL && SL.drive, one = SL && SL.seats[0];
    if (D) g.userData.cabinInfo = { dressed: true, baseY: 2.08, peakY: 0.78, cx: 2.38, w: 2.1, beltY: 2.08, roofY: 2.86, floorY: D.floorY, zRear: 1.46, zFront: 3.3, zRoofRear: D.zTR, rows: 1, kind: SL.kind, cushionY: D.cushionY, seatX: D.seatX, seatZ: D.seatZ, rearSeatZ: null,
      wheel: { x: D.wheelX, y: D.wheelY, z: D.wheelZ, r: D.wheelR, rake: 0.42 }, eye: { x: one.eye.x, y: one.eye.y, z: one.eye.z }, doorX: 1.17, windowTopY: 2.8, seatLayout: { kind: SL.kind, rows: SL.rows, seats: SL.seats, doors: SL.doors } };
    const c = CBZ.cityRegisterVehicle(g, { body: "truck", style: "armylorry", heading: yaw, persist: true, color: 0x4a5238, dims: dims, model: { name: "Army Lorry", value: 78000, rarity: 0.3, body: "truck", s: 1 } });
    if (!c) { root.remove(g); return null; }
    c.ai = false; c.parked = true; c.stolen = false; c._propParked = true; c._arenaRoot = root; c._papers = false; c.name = "Army Lorry"; c._unit = made.veh; shape(c, false); return c;
  }
  /* ITS SHAPE FOR FEET AND HANDS (systems/physics.js carProfile): a cab, and behind it a
     bed. Over the tailgate you can climb; through the canvas at its sides you cannot. */
  function shape(c, tail) {
    const d = c.dims, w = d.width, l = d.length, h = d.height, wall = tail ? 2.1 : 3.05; let p = c._surfProf;
    if (!p || !p._lorry) p = c._surfProf = { _lorry: true, _ctx: null, _kind: "truck", hw: w / 2, hl: l / 2, zN: l / 2, zT: -l / 2, zCowl: 3.36, zRoofF: 3.3, zRoofR: 1.42, zDeck: 1.3, yNose: 2.1, yCowl: 2.1, yRoof: 2.95, yDeck: 2.1, yTail: 2.1, roofHw: 1.15, bed: { z0: BED.z0, z1: BED.z1, floorY: BED.floorY, halfX: BED.halfX, wallY: wall }, bike: false, kind: "truck" };
    p._d = d; p._w = w; p._l = l; p._h = h; p.H = h; if (p.bed.wallY !== wall) { p.bed.wallY = wall; if (c._solids) c._solids._P = null; }
  }
  function local(c, x, z) { const h = c.heading || 0, dx = x - c.pos.x, dz = z - c.pos.z; return { x: dx * Math.cos(h) - dz * Math.sin(h), z: dx * Math.sin(h) + dz * Math.cos(h) }; }
  // is he in the back of it, on the bed and under the canvas?
  function inBack(p) { const c = L.car; if (!c || !p || !c.pos || c.dead) return false; const q = local(c, p.x, p.z), y = (p.y || 0) - (c.pos.y || 0); return Math.abs(q.x) < 1.25 && q.z > BED.z0 - 0.1 && q.z < BED.z1 + 0.1 && y > 1.2 && y < 2.6; }
  /* CAN SOMEBODY AT (x, z) SEE HIM IN THERE: only over the tailgate, from close behind */
  function hides(p, x, z) { if (!inBack(p)) return false; const q = local(L.car, x, z); return !(q.z < BED.z0 && q.z > BED.z0 - 11 && Math.abs(q.x) < 1 + (BED.z0 - q.z) * 0.45); }

  // ---- the driver ---------------------------------------------------------
  function pick() { const A = CBZ.cityMilitaryPersonnel || []; let b = null; for (let i = 0; i < A.length; i++) { const t = A[i]; if (t && t._squad && t._squad.beat == null && !t.dead && !t.rage && !(t.ko > 0) && !t._hmStaff && (!b || t._squad.i > b._squad.i)) b = t; } return b; }
  function door(c) { const h = c.heading || 0; return { x: c.pos.x + Math.cos(h) * 1.95 + Math.sin(h) * 2.3, z: c.pos.z - Math.sin(h) * 1.95 + Math.cos(h) * 2.3 }; }
  function seat() {
    const c = L.car, t = L.man, K = kit(); if (!c || !t || !K || !K.seatIn) return false; if (CBZ.baseDay) CBZ.baseDay.release(t);
    if (!K.seatIn(t, c, "driver")) return false; c.npcDriver = t; c.parked = false; c._propParked = false; return true;
  }
  function out(t) { const c = L.car, K = kit(); if (!t) return; if (c && c.npcDriver === t) { c.npcDriver = null; if (K && K.unseat && !t.dead) { const d = door(c); try { K.unseat(t, d.x, d.z); } catch (e) {} } } t.controlled = false; if (t._squad) { t._squad.drive = false; t._squad.phase = null; } if (L.man === t) L.man = null; }
  // the man himself (city/baseday.js hands him over): to the cab
  function man(t, U, dt) {
    if (L.man !== t || L.state !== "board" || !L.car) { if (L.man !== t) U.drive = false; return L.man === t; }
    const d = door(L.car), e = Math.hypot(d.x - t.pos.x, d.z - t.pos.z); L.boardT += dt;
    if (e < 1.3 || (L.boardT > 25 && hidden(t.pos.x, t.pos.z) && hidden(d.x, d.z)) || L.boardT > 90) { if (seat()) go("back"); else { out(t); L.state = "parked"; L.skip = true; } return true; }
    t.moveOrder = null; if (t.target && t.target.set && (t.target.x !== d.x || t.target.z !== d.z)) { t.target.set(d.x, 0, d.z); t.path = null; } t.state = "walk"; t.pause = 0; return true;
  }

  function go(leg) {
    const R = CBZ.roadGraph, B = L.base, W = L.paths || (L.paths = ways(B.plan)), w = W[leg]; if (!w.path) { w.path = R.path(w.pts.map(function (q) { return { x: B.center.x + q[0], z: B.center.z + q[1] }; }), w.r, null); w.cap = w.path.caps(leg === "back" ? V_BACK : V_OUT, 1.3, 1.6, 1); if (w.stop != null) w.stopS = R.projectS(w.path, B.center.x + w.stop, B.center.z + (leg === "out" ? 7.2 : -8.4)); }
    if (leg === "home" && CBZ.fortStores && !(L.car._load && L.car._load.length)) CBZ.fortStores.lorry(L.car, CBZ.fortStores.LOAD);      // (it comes home with what they need: city/basestores.js)
    L.state = leg; L.P = w; L.s = 0; L.v = 0; L.papers = 0; L.blockT = 0; L.car._papers = false; if (L.car) L.car.parked = false;
  }
  function inside(x) { return x < L.base.maxX + 10; }
  // whoever stands in its way: metres to the nearest, along the way it is going
  function ahead(c, back, his, aboard) {
    const h = c.heading + (back ? Math.PI : 0), sx = Math.sin(h), sz = Math.cos(h), t = his || L.man; let b = 1e9;
    const see = function (x, z, r) { const dx = x - c.pos.x, dz = z - c.pos.z, f = dx * sx + dz * sz, o = Math.abs(dx * sz - dz * sx); if (f > 0 && f < 34 && o < 1.5 + r) b = Math.min(b, Math.max(0, f - HALF - r)); };
    const P = CBZ.player; if (P && P.pos && !P.dead && !aboard && !inBack(P.pos)) see(P.pos.x, P.pos.z, P.driving ? 2.2 : 0.4);
    const N = CBZ.cityPeds || []; for (let i = 0; i < N.length; i++) { const p = N[i]; if (p && p !== t && !p.dead && !p._parked && !p.inCar && p.pos && Math.abs(p.pos.x - c.pos.x) < 36 && Math.abs(p.pos.z - c.pos.z) < 36) see(p.pos.x, p.pos.z, 0.4); }
    const C = CBZ.cityCars || []; for (let i = 0; i < C.length; i++) { const q = C[i]; if (q && q !== c && q.pos && !q._gone && Math.abs(q.pos.x - c.pos.x) < 36 && Math.abs(q.pos.z - c.pos.z) < 36) see(q.pos.x, q.pos.z, 2); }
    // the army's own columns (city/army.js; down the middle of the gate road): it waits at the side until they are past
    const A = CBZ.army, F = A && A.forces ? A.forces() : null;
    // (the one to the front goes the same way as they do: it only keeps off the hull before it)
    if (his) { for (let i = 0; F && i < F.length; i++) { if (F[i].gone || !F[i].rf || !A.realm || !A.realm.units) continue; const U = A.realm.units(F[i].rf); for (let j = 0; j < U.length; j++) if (U[j].vehicle && !U[j].dead && U[j].pos) see(U[j].pos.x, U[j].pos.z, 2.6); } return b; }
    for (let i = 0; F && i < F.length; i++) { let s = null; try { s = A.status(F[i]); } catch (e) {} if (s && s.vehicles > 0 && Math.hypot(s.x - c.pos.x, s.z - c.pos.z) < 55 && ((s.x - c.pos.x) * sx + (s.z - c.pos.z) * sz > -12)) b = 0; }
    return b;
  }
  function horn(c) { const P = CBZ.player, d = P && P.pos ? Math.hypot(P.pos.x - c.pos.x, P.pos.z - c.pos.z) : 1e9; if (d < 90 && CBZ.sfx) { try { CBZ.sfx("horn", { dist: d }); } catch (e) {} } }
  function look(c, v, turn, dt) { const u = c._unit; if (!u) return; u.ds.v = v; u.ds.w = turn; u.ds.steer = v ? Math.max(-0.6, Math.min(0.6, Math.atan(turn * 4.17 / v))) : 0; u.h = u.yaw = u.heading = c.heading; if (CBZ.cityAnimateUnit) CBZ.cityAnimateUnit(u, dt, 0); }

  function drive(dt) {
    const c = L.car, w = L.P, R = CBZ.roadGraph, back = L.state === "back", K = kit(); if (!K) return; const P = w.path;
    // papers: it stops at the barrier, the man reads, then the arm goes up (island_military.js)
    let stop = null; if (w.stopS != null && !(L.papers > 5)) { const d = w.stopS - L.s; if (d > -1) stop = d; if (d < 1 && L.v < 0.4) { L.papers += dt; if (L.papers > 5) { c._papers = true; search(); } } }
    if ((L.lookT = (L.lookT || 0) - dt) <= 0) { L.lookT = 0.2; L.block = ahead(c, back); }
    // the arm itself is in the way until it is up
    if (c._papers && L.papers <= 5) c._papers = false; const arm = w.stopS != null && L.papers > 5 && L.s < w.stopS + 14 && !armUp(L.state) ? Math.max(0, w.stopS + 2 - L.s) : 1e9;
    const cap = Math.min(R.capAt(P, L.s, w.cap), inside(c.pos.x) ? back ? V_BACK : V_IN : V_OUT), to = wish({ cap: cap, left: P.len - L.s, stop: stop, block: Math.min(L.block, arm + 2.5) }, L.v);
    L.v = to > L.v ? Math.min(to, L.v + 1.5 * dt) : Math.max(to, L.v - 4.5 * dt); if (L.block < 6 && L.v < 0.3) { L.blockT += dt; if (L.blockT > 2.5) { L.blockT = -4; horn(c); } L.stuck = (L.stuck || 0) + dt; if (L.stuck > 40 && unseenAt(P, L.s) && unseenAt(P, L.s + 14)) { L.stuck = 0; L.s = Math.min(P.len, L.s + 14); L.block = 1e9; } } else { L.blockT = 0; if (L.v > 1) L.stuck = 0; }      // (a wreck in the lane, and nobody looking: he has found a way round it)
    L.s = Math.min(P.len, L.s + L.v * dt);
    // the front axle leads and the rear one follows it: that is how a long car turns
    const a = R.pathAt(P, Math.min(P.len, L.s + 2.05)), b = R.pathAt(P, Math.max(0, L.s - 2.05)), m = R.pathAt(P, L.s); let h = Math.hypot(a.x - b.x, a.z - b.z) > 0.5 ? Math.atan2(a.x - b.x, a.z - b.z) : m.h; if (back) h += Math.PI;
    let dh = h - c.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; K.poseCar(c, { x: m.x, z: m.z, h: h }, back ? -L.v : L.v); look(c, back ? -L.v : L.v, dt > 0 ? dh / dt : 0, dt);
    if (L.s >= P.len - 0.3) { if (back) go("out"); else if (L.state === "out") L.state = "leave"; else if (L.state === "home") arrive(); }
  }
  function unseenAt(P, s) { const q = CBZ.roadGraph.pathAt(P, Math.min(P.len, s)); return hidden(q.x, q.z); }
  function armUp(leg) { const S = CBZ.fortGate && CBZ.fortGate.state ? CBZ.fortGate.state() : null; if (!S) return true; for (let i = 0; i < S.length; i++) if (S[i].gate === "east" && S[i].lane === (leg === "out" ? "out" : "in")) return !!S[i].broken || S[i].up > 0.8; return true; }
  /* ARE THEY GOING TO LOOK IN THE BACK? Only if they have reason to: somebody has been
     seen, or the base has stood to. Then the man at the gate goes round and lifts the canvas. */
  function search() { const S = CBZ.cityBaseStanding ? CBZ.cityBaseStanding() : null, P = CBZ.player; if (!P || !P.pos || !inBack(P.pos) || !S || !(S.level >= 1 || CBZ.cityBaseStandTo && CBZ.cityBaseStandTo.on && CBZ.cityBaseStandTo.on())) return false; if (CBZ.cityBaseBlow) { try { CBZ.cityBaseBlow(null, "There's a man in the back of this lorry!", 4); } catch (e) {} } return true; }
  function arrive() { const c = L.car, t = L.man; L.state = "parked"; L.v = 0; c.v = 0; c.parked = true; c._propParked = true; c._papers = false; look(c, 0, 0, 0.05); out(t); L.loaded = true; }

  function away(on) {                              // gone down the road: neither it nor he is anywhere
    const c = L.car, t = L.man; c.group.visible = !on; c._gone = on; if (t) { if (on) { const K = kit(); if (K && K.unseat) { try { K.unseat(t, c.pos.x, c.pos.z); } catch (e) {} } c.npcDriver = null; t._parked = true; t.controlled = true; t.group.visible = false; } else { t._parked = false; t.controlled = false; t.group.visible = true; seat(); } }
    const C = CBZ.cityCars, i = C ? C.indexOf(c) : -1; if (on && i >= 0) C.splice(i, 1); else if (!on && C && i < 0) C.push(c);
  }
  // it is somebody else's now, or a wreck: it goes its own way, and the base gets another one tomorrow
  function lose() { const t = L.man; L.lostDay = CBZ.dayCount ? CBZ.dayCount() : 0; L.car._lorry = false; if (t) { if (t.inCar === L.car && !t.dead) out(t); else { if (t._squad) { t._squad.drive = false; t._squad.phase = null; } L.man = null; } } L.old = L.car; L.car = null; L.state = "none"; L.lost = true; }
  function drop() { const K = kit(), c = L.car; if (L.man) { L.man._parked = false; if (L.man._squad) L.man._squad.drive = false; } if (c && !c.player) { const i = CBZ.cityCars ? CBZ.cityCars.indexOf(c) : -1; if (i >= 0) CBZ.cityCars.splice(i, 1); if (c.group && c.group.parent) c.group.parent.remove(c.group); } L.car = L.man = L.P = L.paths = null; L.state = "none"; L.lost = false; }

  function tick(dt) {
    const g = CBZ.game, B = base(); if (!g || g.mode !== "city") return; if (L.base !== B) { if (L.base) drop(); L.base = B; } if (!B || !B.plan) return;
    const c = L.car, h = CBZ.cityHour ? CBZ.cityHour() : 12, trip = due(h);
    if (!c) {
      if ((L.checkT -= dt) > 0) return; L.checkT = 1; const F = CBZ.fortBrandtFleet; if (!F || F.state() !== "ready" || !CBZ.roadGraph || !kit()) return; const S = standOf(B.plan), x = B.center.x + S.x, z = B.center.z + S.z;
      if (L.lost) { if ((CBZ.dayCount ? CBZ.dayCount() : 0) === L.lostDay || !hidden(x, z)) return; L.lost = false; }
      L.car = build(B); if (!L.car) return; L.state = "parked"; if (trip >= 0) { L.trip = trip; L.man = pick(); if (L.man && !hidden(L.man.pos.x, L.man.pos.z)) L.man = null; if (L.man) { L.man._squad.drive = true; L.trip = trip; away(true); L.state = "away"; } } return;
    }
    const P = CBZ.player; if (c.dead || c.player || c.stolen || !c.group || (!c.group.parent)) { if (L.state !== "away") { lose(); return; } }
    if (L.state !== "away" && P && P.pos && Math.abs(P.pos.x - c.pos.x) < 12 && Math.abs(P.pos.z - c.pos.z) < 12) shape(c, local(c, P.pos.x, P.pos.z).z < BED.z0 + 0.2 || inBack(P.pos)); else if (c._surfProf) shape(c, false);
    if (L.man && (L.man.dead || L.state !== "board" && L.state !== "away" && c.npcDriver !== L.man)) { const t = L.man; if (t._squad) { t._squad.drive = false; t._squad.phase = null; } L.man = null; c.v = 0; c.npcDriver = null; L.state = "stray"; }
    if (L.state === "stray") return;              // its driver is dead or out of it: it stands where it stopped, for whoever wants it
    if (L.state === "parked") {
      // unloaded in working hours, a crate at a time; what comes in the evening stands on it all night
      if (c._load && c._load.length && CBZ.baseDay && /^work/.test(CBZ.baseDay.phase()) && (L.unT = (L.unT || 0) - dt) <= 0) { L.unT = 7; c._load.pop(); CBZ.fortStores.lorry(c); }
      if (CBZ.fortStores && CBZ.fortStores.fuel() === 0) return;            // (nothing to drive on)
      if (trip < 0) L.skip = false; else if (!L.skip && L.trip !== trip) { L.trip = trip; if (CBZ.cityGarrisonAlert || CBZ.cityBaseStandTo && CBZ.cityBaseStandTo.on && CBZ.cityBaseStandTo.on()) return; L.man = pick(); if (L.man) { L.man._squad.drive = true; L.state = "board"; L.boardT = 0; } } if (trip < 0) L.trip = -1; return; }
    if (L.state === "board") return;
    if (L.state === "leave") { K0(); if (hidden(c.pos.x, c.pos.z)) { away(true); L.state = "away"; } return; }
    if (L.state === "away") { if (trip >= 0) return; const q = L.paths || (L.paths = ways(B.plan)), x = B.center.x + q.home.pts[0][0], z = B.center.z + q.home.pts[0][1]; if (!hidden(x, z)) return; if (!L.man || L.man.dead) L.man = pick(); if (!L.man) return; L.man._squad.drive = true; go("home"); c.pos.x = x; c.pos.z = z; c.heading = -Math.PI / 2; away(false); L.loaded = true; return; }
    drive(dt);
  }
  // put it on its way at once, `before` metres short of its papers (a film, a page script)
  function stage(leg, before) {
    const c = L.car; if (!c || !L.base) return false; if (!L.man || L.man.dead) L.man = pick(); if (!L.man) return false; L.man._squad.drive = true; if (L.man._squad.beat != null) return false;
    go(leg); L.s = Math.max(0, (L.P.stopS || 0) - (before == null ? 30 : before)); const q = CBZ.roadGraph.pathAt(L.P.path, L.s); c.pos.x = q.x; c.pos.z = q.z; c.heading = q.h; if (c._gone) away(false); else if (L.man.inCar !== c) seat(); kit().poseCar(c, { x: q.x, z: q.z, h: q.h }, 0); return true;
  }
  function K0() { const c = L.car, K = kit(); L.v = 0; if (K) K.poseCar(c, { x: c.pos.x, z: c.pos.z, h: c.heading }, 0); }
  if (CBZ.onUpdate) CBZ.onUpdate(36.64, tick);     // (after the traffic, with the President's column: city/motorcade.js)

  CBZ.fortLorry = { rules: { ways: ways, due: due, wish: wish, TRIPS: TRIPS }, man: man, stage: stage, hides: hides, inBack: inBack, make: make, shape: shape, ahead: ahead, look: look, horn: horn, local: local, BED: BED, car: function () { return L.car; },
    state: function () { return { state: L.state, s: L.s, of: L.P && L.P.path ? L.P.path.len : 0, v: L.v, man: L.man ? L.man.name || true : null, papers: L.papers, block: L.block, x: L.car ? L.car.pos.x : null, z: L.car ? L.car.pos.z : null }; } };
})();
