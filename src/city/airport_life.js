/* ============================================================
   city/airport_life.js — THE PEOPLE OF AN AIRPORT, AND WHO IS LET THROUGH IT.

   Eli, 2026-12-24: "airports should be realer: you walk through security, they search for guns, and then buy pass and
   board, and they should be busy."

   THE TRAVELLERS. Everybody in the hall has a flight on the board (systems/airline.js). He comes in by the kerb with his
   case, stands in a line for a desk or a machine, stands in the line for security, puts the case on the belt, walks
   through the arch, sits down in the lounge; when his gate boards he walks out to the aeroplane, up its stair, and flies.
   Those who came on it get off, wait for a bag and go out to the road. Bodies are ordinary people on the city's own legs
   (moveOrder), twenty-six on a phone, forty-eight elsewhere, only while one is near; the cases are one draw. A shot, a fight, an
   alarm, and they are nobody's but their own again and run. Where the gates are upstairs (Halloran) they climb the stair to
   the search, board through the bridge, and come down to their cases by the other stair.

   YOU. At the arch the machine knows a gun, a knife, a bat. Then: hand it over (it comes back when you leave the closed
   side, here or where you land), slip the guard something, turn round, or walk on, and he draws. At the gate one needs
   the pass for the flight that boards there. With a gun in your hand nobody asks for a pass, and everybody comes.
   There are other ways past all of it: doors for the staff, a fence, a car.

     CBZ.airportLife.stats()     CBZ.airportLife.held() what they keep for you     .raise(ap) the alarm
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;
  const g = CBZ.game, hyp = Math.hypot, H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const MOST = CBZ.deviceClass === "phone" ? 26 : CBZ.isMobileDevice ? 36 : 48, NEAR = 170, OFF = CBZ.deviceClass === "phone" ? 5 : 9;
  const say = function (p, t, s) { if (p && !p.dead && CBZ.citySay) { try { return CBZ.citySay(p, t, null, s || 3) !== false; } catch (e) {} } return false; };
  const note = function (m, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(m, s || 3); };
  const snd = function (n, x, z) { try { if (x != null && CBZ.sfxAt) CBZ.sfxAt(n, x, z, {}); else if (CBZ.sfx) CBZ.sfx(n); } catch (e) {} };
  const T = function () { return CBZ.airline ? CBZ.airline.now() : null; };
  const unseen = function (x, z) { return !CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen({ x: x, y: 0, z: z }); };

  /* ==============================================================
     THE BUILDING AS WAYS, in the field's own metres (city/airport_kit.js P.terminalPlan)
     ============================================================== */
  function ways(ap) {
    if (ap._ways) return ap._ways;
    const p = ap.plan, s = p.sec, arch = s.lanes.map(function (x) { return x + 0.96; }), CX = (p.x0 + p.x1) / 2;
    const W = { p: p, ent: (ap.spec.terminal.entrances || [CX - p.W * 0.3, CX, CX + p.W * 0.3]), arch: arch, line: s.zLine, y: p.two ? s.y : 0 };
    W.gates = p.two ? ap.gates.map(function (q) { return q.stand && q.stand.bridge ? q.stand.bridge.doorX : null; }) : ap.spec.terminal.gateDoors.slice(0, ap.gates.length);
    {
      // desks with somebody behind them (the first is where you buy), then the machines
      W.desks = []; p.islands.forEach(function (q, i) { for (const e of [-1, 1]) if (i || e > 0) W.desks.push({ x: q.x + e * 3.1, z: q.z0 + 8.5, out: q.x + e * 3.9, top: q.z1 + 1.2, agent: "ck" + i + (e > 0 ? "e" : "w"), line: [] }); });
      for (let i = 0; i < 4; i++) W.desks.push({ x: p.hall.kioskX + (i - 1.5) * 0.95, z: p.zb + 6.35, out: p.hall.kioskX + (i - 1.5) * 0.95, top: p.zb + 7.4, kiosk: true, line: [] });
      W.q0 = s.lanes[0] - 1.4; W.q1 = s.lanes[s.lanes.length - 1] + 1.4; W.qz = s.zLine + 5.7; W.qa = s.zLine + 4.5; W.queue = []; W.lanes = arch.map(function () { return 0; });
      W.in = p.lounge.x0 + 1.2; W.aisles = [p.z0 + 7.1, p.z0 + 11.6]; W.cz = p.z0 + 3.2; W.al = p.two ? [W.cz].concat(W.aisles) : W.aisles; W.kerb = p.two ? 2.3 : 5.5;
      const c = p.carousels[p.carousels.length - 1], q = p.arr.portals[p.arr.portals.length - 1]; W.bag = { x: c.x, z: c.z + c.w / 2 + 1.1, x0: c.x - c.l / 2 }; W.back = { x: p.arr.door, z: p.z0 }; W.exit = (q[0] + q[1]) / 2;
      if (p.two) { const u = p.stair, d = p.arr.stair; W.up = [[u.x + 0.6, u.zTop + u.n * u.going + 0.9, 0.08], [u.x + 0.6, u.zTop + u.n * u.going, 0.08], [u.x + 0.6, u.zTop, W.y], [u.x + 0.6, u.zTop - 1.5]]; W.down = [[d.x, d.zTop - 0.5, W.y], [d.x, d.zTop, W.y], [d.x, d.zTop + d.n * d.going, 0.08], [d.x + 1.2, W.bag.z - 1.6]]; W.inW = s.x0 - 2.2; W.inE = s.x1 + 2.2; W.well = d.x; }
    }
    return ap._ways = W;
  }
  // THE GATE FLOOR in ways: the column one walks from aisle to aisle in, for whoever is at x; and from one place on the first aisle to another
  // (upstairs the search stands in the middle, and round it one goes by the glass)
  function col(W, x) { return !W.p.two ? W.in : x < W.p.core.x0 ? W.inW : x > W.well ? W.well + 5 : W.inE; }
  function aisle(W, z) { let b = W.al[0]; for (const a of W.al) if (Math.abs(a - z) < Math.abs(b - z)) b = a; return b; }      // (whoever sits with his back to the others has the one by the glass)
  function side(W, x) { return x < W.p.core.x0 + 13 ? W.inW : W.inE; }
  function across(W, a, b) { if (!W.p.two || side(W, a) === side(W, b)) return []; const p = side(W, a), q = side(W, b); return [[p, W.aisles[0]], [p, W.cz], [q, W.cz], [q, W.aisles[0]]]; }
  // the bridge at this gate, if an aeroplane is at the end of it: from the door in the glass to the hull
  function bridge(ap, G) { const b = (ap.bridges || []).find(function (q) { return q.gate === G; }); return b && b.docked && b.jb && !(G.occupant && G.occupant._underway) ? b : null; }
  function tunnel(W, b) { const c = b.jb.cab; return [[b.ax, W.p.z0 + 0.6, W.y], [b.ax, b.az, b.ya], [c.x + 3.3, c.z, c.y], [c.x + 0.5, c.z, c.y]]; }

  /* ==============================================================
     THE TRAVELLERS
     ============================================================== */
  const L = []; let AP = null, made = 0, wait = 0, still = 0;
  const E = function () { return CBZ.cityErrand; };
  function wp(ap, lx, lz) { return ap.toWorld(lx, lz); }
  // how high he is: on the way to a point that says so he rises or goes down to it evenly
  function high(t) { const p = t.p; if (!t.ap.plan.two || p._propSeat) return; p._occupyY = t.y || 0; p.pos.y = t.y || 0; }
  function climbs(t) {
    const q = t.way[t.i]; if (!q || q[2] == null) return; const w = wp(t.ap, q[0], q[1]), d = hyp(w.x - t.p.pos.x, w.z - t.p.pos.z);
    if (t.leg !== q) { t.leg = q; t.ly = t.y || 0; t.ld = Math.max(0.3, d); } t.y = q[2] + (t.ly - q[2]) * Math.min(1, Math.max(0, d - 0.3) / t.ld);
  }
  function route(t, pts, then) { t.way = pts; t.i = 0; t.leg = null; t.then = then; t.near = 1e9; t.slow = 0; }
  function stop(t, face) { const p = t.p; p.moveOrder = null; p.state = "idle"; p.speed = 0; if (face != null) t.face = face; }
  // one step along his way -> true when he is there
  function walk(t, dt) {
    const p = t.p, q = t.way[t.i]; if (!q) return true;
    const w = wp(t.ap, q[0], q[1]), d = hyp(w.x - p.pos.x, w.z - p.pos.z), last = t.i === t.way.length - 1;
    climbs(t);
    if (d < t.near - 0.15) { t.near = d; t.slow = 0; } else t.slow += dt;
    if (d < (last ? 0.35 : 0.45) || t.slow > 5) { if (q[2] != null) t.y = q[2]; t.i++; t.near = 1e9; t.slow = 0; if (t.i >= t.way.length) { stop(t); return true; } return false; }
    p.state = "walk"; p.controlled = true; p._keepThrough = true; const o = p.moveOrder && p.moveOrder._air ? p.moveOrder : (p.moveOrder = { _air: true }); o.x = w.x; o.z = w.z; o.speed = t.v; o.stop = last ? 0.2 : 0.3; o.leg = !last; o.t = CBZ.now || 1;
    // (his hand on the door: city/buildings.js)
    if (t.ap.doors) for (const r of t.ap.doors) if (Math.abs(r.wx - p.pos.x) + Math.abs(r.wz - p.pos.z) < 3.4) r._errand = (CBZ.now || 0) + 900;
    return false;
  }
  function turn(t, lh) { const p = t.p, w = lh + t.ap.yaw; if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, p.pos.x + Math.sin(w) * 4, p.pos.z + Math.cos(w) * 4, 0.4); else if (p.group) p.group.rotation.y = w; }

  function body(ap, lx, lz, y) {
    const w = wp(ap, lx, lz), k = ++made, p = CBZ.cityPostNpc && CBZ.cityPostNpc(w.x, w.z, { archetype: H(k, ap.x, 0x61) < 0.35 ? "professional" : "tourist", aggr: 0.06, wealth: 0.4 + H(k, ap.z, 0x62) * 0.4, src: "airport", controlled: true, floorY: y || 0 });
    if (!p) return null; p.job = "traveller"; p._airportPlaced = 1; p._navOk = true;
    const t = { p: p, ap: ap, k: k, v: 1.15 + H(k, 3, 0x63) * 0.4, bag: H(k, 5, 0x64) < 0.8 ? { c: Math.floor(H(k, 7, 0x65) * 6), at: 0 } : null, st: "", w: 0, own: true, y: y || 0 }; L.push(t); high(t); return t;
  }
  function drop(t, free) {
    const i = L.indexOf(t); if (i >= 0) L.splice(i, 1); leaveLines(t); const p = t.p; if (free && t.bag && t.bag.on) CBZ.carry.spill(p.char, null, t.bag.obj); else if (free && t.bag && t.bag.down) CBZ.carry.leave(t.bag.obj, 90); else away(t); if (t.seat) { if (p._propSeat && CBZ.propStand) CBZ.propStand(p); t.seat = null; }
    if (p.dead) return; p.moveOrder = null; p._keepThrough = false; if (t.y > 0.2 || p._occupyY) p._floorReal = true;      // (his own again up there: he runs on the floor that is there)
    if (free) { if (E()) E().free(p); else p.controlled = false; p._occupySrc = null; } else if (t.own) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p); } else if (CBZ.npcLife && CBZ.npcLife.release) { CBZ.npcLife.release(p); if (E()) E().free(p); }
  }
  function leaveLines(t) { const W = t.ap._ways; if (!W || !W.desks) return; for (const d of W.desks) { const i = d.line.indexOf(t); if (i >= 0) d.line.splice(i, 1); } const i = W.queue.indexOf(t); if (i >= 0) W.queue.splice(i, 1); if (t.lane != null && W.lanes[t.lane] === t) W.lanes[t.lane] = 0; t.lane = null; }
  // which flight he is on: one that has people to come, and time for them
  function flight(ap, soon) { const now = T(), D = CBZ.airline.departures(ap).filter(function (d) { return d.state !== "Cancelled" && d.shut - now > (soon ? 60 : 150) && d.shut - now < 1500 && on(d) < Math.ceil(MOST / 3); }); if (!D.length) return null; return D[0]; }
  function none() { return T() == null || !CBZ.airline.lines().length; }
  function on(d) { let n = 0; for (const t of L) if (t.dep && t.dep.line === d.line && t.dep.leg === d.leg) n++; return n; }

  // ---- in by the kerb
  function comes(ap) {
    const W = ways(ap), d = flight(ap); if (!d) return null; const k = made + 1, x = W.ent[Math.floor(H(k, 1, 0x71) * W.ent.length)], s = H(k, 2, 0x72) < 0.5 ? -1 : 1, lx = x + s * (9 + H(k, 3, 0x73) * 16), lz = W.p.z1 + W.kerb, w = wp(ap, lx, lz);
    if (!unseen(w.x, w.z)) { if (++still > 40) still = 0; else return null; } still = 0;
    const t = body(ap, lx, lz); if (!t) return null; t.dep = d; route(t, [[x + (H(k, 4, 0x74) - 0.5) * 2, W.p.z1 + 2.4], [x + (H(k, 4, 0x74) - 0.5) * 2, W.p.z1 - 3]], "desk"); t.st = "walk"; return t;
  }
  /* ---- AND WHO IS NOT FLYING YET: reads the board, drinks something, sits in the hall, waits for somebody. Then he goes to a
     desk like the others, or home. */
  function spot(ap, k) {
    const W = ways(ap), p = W.p, h = p.hall, O = [], put = function (x, z, f) { const c = Math.abs((x - p.x0 - 12) % 24); if (Math.min(c, 24 - c) < 1.1 && Math.abs(z - p.treeZ) < 4.6) return; if (!L.some(function (t) { return t.loaf && Math.abs(t.loaf.x - x) < 0.7 && Math.abs(t.loaf.z - z) < 0.7; })) O.push({ x: x, z: z, f: f }); };
    for (const b of h.boards) for (const s of [1, -1]) for (let i = 0; i < 4; i++) put(b + (i - 1.5) * 1.05, h.boardZ + s * (2.5 + (i % 2) * 0.9), s > 0 ? Math.PI : 0);
    for (let i = 0; i < 4; i++) put(h.cafeX - 1.5, p.zb + 6.3 + i * 0.95, Math.PI); for (const s of [-1, 1]) put(h.cafeX + s * 1.6, p.zb + 10.6, s < 0 ? 0.6 : -0.6);
    for (let i = 0; i < 3; i++) put(h.hireX - 2.4 + i * 2.4, p.zb + 3.4, Math.PI); for (const q of p.arr.portals) for (let i = 0; i < 4; i++) put(q[0] - 1.5 - i * 1.1, p.zb + 7.5 + (i % 2) * 0.8, 2.4);
    for (const x of W.ent) for (const s of [-1, 1]) put(x + s * 3.4, p.z1 - 2.2, s > 0 ? -2.2 : 2.2);
    return O.length ? O[Math.floor(H(k, O.length, 0x92) * O.length)] : null;
  }
  function loafs(ap, at) {
    const W = ways(ap), k = made + 1, q = spot(ap, k); if (!q) return null; let lx = q.x, lz = q.z;
    if (!at) { const x = W.ent[Math.floor(H(k, 1, 0x71) * W.ent.length)], s = H(k, 2, 0x72) < 0.5 ? -1 : 1; lx = x + s * (9 + H(k, 3, 0x73) * 16); lz = W.p.z1 + W.kerb; const w = wp(ap, lx, lz); if (!unseen(w.x, w.z)) return null; const t = body(ap, lx, lz); if (!t) return null; t.loaf = q; route(t, [[x, W.p.z1 + 2.4], [x, W.p.z1 - 3], [x, W.p.zb + 18.4], [q.x, W.p.zb + 18.4], [q.x, q.z]], "loaf"); t.st = "walk"; return t; }
    const w = wp(ap, lx, lz); if (!unseen(w.x, w.z)) return null; const t = body(ap, lx, lz); if (!t) return null; t.loaf = q; t.st = "loaf"; t.w = 8 + H(k, 4, 0x93) * 70; return t;
  }
  // ---- already here when you come: at a desk, in the line, in a chair
  function here(ap) {
    const W = ways(ap), k = made + 1, r = H(k, 6, 0x75); let lx, lz, st, y = 0;
    const seat = r < 0.62 ? chair(ap, k) : null, d = flight(ap, !!seat); if (!d && !(seat && none())) return null;      // (a day without a flight: they sit and wait all the same)
    if (seat) { const l = ap.toLocal(seat.x, seat.z); lx = l.lx; lz = l.lz; y = W.y; st = "seat"; } else if (r < 0.8) { lx = W.q1 - 0.95 * W.queue.length; lz = W.qa; y = W.y; st = "queue"; } else { const q = W.desks[k % W.desks.length]; if (q.line.length) return null; lx = q.x; lz = q.z; st = "desk"; }
    const w = wp(ap, lx, lz); if (!unseen(w.x, w.z)) return null; const t = body(ap, lx, lz, y); if (!t) return null; t.dep = d;
    if (st === "seat") { t.seat = seat; t.st = "sit"; if (CBZ.propSit && !CBZ.propSit(t.p, seat, { instant: true })) t.st = "stand"; } else if (st === "queue") { W.queue.push(t); t.st = "queue"; } else { const q = W.desks[k % W.desks.length]; q.line.push(t); t.desk = q; t.st = "line"; }
    return t;
  }
  function chair(ap, k) { const S = ap.waitSeats || [], W = ways(ap), n = S.length; if (!n) return null; for (let i = 0; i < 12; i++) { const q = S[Math.floor(H(k, i, 0x81) * n)]; if (!q || q.occupant || L.some(function (t) { return t.seat === q; })) continue; const l = ap.toLocal(q.x, q.z); if (l.lz < W.p.zb - 1 && l.lx < W.p.lounge.x1 && (!W.p.two || q.y > 2)) return q; } return null; }
  function toChair(t) {
    const W = ways(t.ap), q = chair(t.ap, t.k + made), from = t.g ? t.g[0] : t.out != null ? t.out : W.in, a = t.g ? [[from, W.aisles[0]]] : [[from, W.cz]]; t.g = null;
    if (!q) { const x = W.p.two ? from - (from < W.p.core.x0 ? 3 + H(t.k, 9, 0x82) * 18 : -3 - H(t.k, 9, 0x82) * 18) : W.in + 3 + H(t.k, 9, 0x82) * 30; route(t, a.concat([[W.p.two ? from : W.in, W.aisles[0]], [x, W.aisles[0]]]), "stand"); return; }
    t.seat = q; const l = t.ap.toLocal(q.x, q.z), f = q.face - t.ap.yaw, fz = l.lz + Math.cos(f) * 0.75, ai = aisle(W, fz); const c = col(W, l.lx); route(t, a.concat(across(W, from, l.lx), c !== side(W, l.lx) && W.p.two ? [[side(W, l.lx), W.aisles[0]]] : [], [[c, W.aisles[0]], [c, ai], [l.lx, ai], [l.lx, fz]]), "sit");
  }
  // ---- what comes next, when he is where he was going
  function next(t) {
    const W = ways(t.ap), n = t.then; t.then = null; t.w = 0;
    if (n === "desk") { let b = null; for (const d of W.desks) { const c = d.line.length * (d.kiosk ? 1.6 : 1) + H(t.k, d.x, 0x83); if (d.line.length < (d.kiosk ? 1 : 4) && (!b || c < b.c)) b = { d: d, c: c }; } if (!b) { t.st = "hang"; t.w = 6; return; } b.d.line.push(t); t.desk = b.d; const kx = W.p.hall.kioskX + 5.8; route(t, b.d.kiosk ? [[kx, W.p.zb + 17.5], [kx, b.d.top + 5], [kx, b.d.top + 0.8]] : [[b.d.x, b.d.top + 2 + b.d.line.length]], "line"); t.st = "walk"; }
    else if (n === "loaf") { t.st = "loaf"; t.w = 25 + H(t.k, 4, 0x93) * 70; }
    else if (n === "line") t.st = "line";
    else if (n === "toqueue") { if (W.up && !(t.y > 2)) { route(t, W.up, "toqueue"); t.st = "walk"; return; } W.queue.push(t); route(t, [[W.q0 + 0.1, W.qz + 3.4], [W.q0 + 0.1, W.qz]], "queue"); t.st = "walk"; }
    else if (n === "queue") t.st = "queue";
    else if (n === "arch") { t.st = "arch"; t.w = 1.1; if (t.bag) t.bag.belt = 0.001; }
    else if (n === "through") { if (W.lanes[t.lane] === t) W.lanes[t.lane] = 0; t.lane = null; const x = W.arch[W.arch.length - 1]; const west = W.p.two && t.dep && W.gates[t.ap.gates.indexOf(t.dep.gate)] < W.p.core.x0; t.out = W.p.two ? (west ? W.inW : W.inE) : W.in; route(t, W.p.two ? [[t.x, W.line - 5.6], [t.x, W.cz], [t.out, W.cz]] : [[t.x, W.line - 5.4], [Math.max(t.x, x), W.line - 7], [W.p.sec.x1 - 1.6, W.p.z0 + 3.2]], "lounge"); t.st = "walk"; }
    else if (n === "lounge") { toChair(t); t.st = "walk"; }
    else if (n === "sit") { t.st = "sit"; if (!t.seat || t.seat.occupant && t.seat.occupant !== t.p || !CBZ.propSit || !CBZ.propSit(t.p, t.seat)) { t.seat = null; t.st = "stand"; } }
    else if (n === "stand") t.st = "stand";
    else if (n === "gate") t.st = "gate";
    else if (n === "foot") t.st = "foot";
    else if (n === "bags") { t.st = "bags"; t.w = 3 + H(t.k, 2, 0x84) * 12; }
    else if (n === "gone") t.st = "gone";
  }
  // A LINE MOVES UP ONE AFTER ANOTHER: whoever stands behind sees the one before him go, and then goes himself
  function lag(t, i, dt) { if (t.idx !== i) { if (t.idx != null && i < t.idx) t.lag = 0.35 + 0.28 * Math.min(i, 9) + H(t.k, i, 0xa1) * 0.7; t.idx = i; } if (t.lag > 0) { t.lag -= dt; return true; } return false; }
  function step(t, dt) {
    const p = t.p, W = ways(t.ap), now = T(); t.w -= dt; high(t); if (t.bag && t.bag.belt) { t.bag.belt += dt * 0.42; if (t.bag.belt > 1) t.bag.belt = 0; }
    if (t.st === "walk") { if (walk(t, dt)) next(t); return; }
    if (t.st === "loaf") {
      turn(t, t.loaf.f); if (t.w > 0) return; const q = t.loaf, up = [[q.x, W.p.zb + 18.4]]; t.loaf = null; const d = H(t.k, 6, 0x94) < 0.7 && L.filter(function (q) { return q.dep; }).length < MOST * 0.7 ? flight(t.ap) : null;      // (not everybody goes and sits by a gate: the hall has its people too)
     
      if (d) { t.dep = d; route(t, up, "desk"); } else { const x = W.ent[t.k % W.ent.length]; route(t, up.concat([[x, W.p.zb + 18.4], [x, W.p.z1 + 3], [x + (t.k % 2 ? 1 : -1) * 12, W.p.z1 + W.kerb]]), "gone"); } t.st = "walk"; return;
    }
    if (t.st === "hang") { if (t.w < 0) { t.then = "desk"; next(t); } return; }
    if (t.st === "line") {
      // up to the desk as those before him leave it
      const d = t.desk, i = d.line.indexOf(t), z = i ? d.top + 0.2 + i * 0.95 : d.z, l = t.ap.toLocal(p.pos.x, p.pos.z);
      if (Math.abs(l.lz - z) > 0.4 || Math.abs(l.lx - d.x) > 0.5) { if (lag(t, i, dt)) return; if (!t.way || t.way.z !== z) { route(t, [[d.x, z]], null); t.way.z = z; } walk(t, dt); return; }
      if (p.moveOrder) stop(t); if (i) { turn(t, Math.PI); t.w = 0; return; } turn(t, d.kiosk ? Math.PI : d.x < d.out ? -Math.PI / 2 : Math.PI / 2);
      if (!t.served) { t.served = true; t.w = t.w0 = 6 + H(t.k, 8, 0x85) * 9; return; } if (t.w > 0) return;
      d.line.shift(); t.desk = null; const zz = W.p.zb + 16.2, kx = W.p.hall.kioskX + 5.8; route(t, (d.kiosk ? [[d.out, d.top + 0.8], [kx, d.top + 0.8]] : [[d.out, d.top + 0.6], [d.out + 2, zz], [W.p.core.x0 - 6.5, zz]]).concat(W.up ? (d.kiosk ? [] : [[W.up[0][0], zz]]).concat([[W.up[0][0], W.up[0][1] + 3.6]]) : [ [W.q0 - 1 - H(t.k, 4, 0x86) * 2, W.qz + 5]]), "toqueue"); t.st = "walk"; return;
    }
    if (t.st === "queue") {
      const i = W.queue.indexOf(t), x = Math.max(W.q0, W.q1 - 0.95 * i), z = W.qa, l = t.ap.toLocal(p.pos.x, p.pos.z);
      if (i < 0) { W.queue.push(t); return; } if (Math.abs(l.lx - x) > 0.45 || Math.abs(l.lz - z) > 0.6) { if (lag(t, i, dt)) return; if (!t.way || t.way.z !== x) { route(t, [[x, z]], null); t.way.z = x; } walk(t, dt); return; }
      if (p.moveOrder) stop(t); turn(t, i ? Math.PI / 2 : Math.PI); if (i || t.w > 0 || S.alarm && S.ap === t.ap && S.push) return;
      // the lane you stand in is left to you
      let k = -1; const y = CBZ.player.pos, q = t.ap.toLocal(y.x, y.z); for (let j = 0; j < W.lanes.length; j++) if (!W.lanes[j] && !(q.lz < W.qa && q.lz > W.line - 3 && Math.abs(q.lx - W.arch[j]) < 1.6)) { k = j; break; } if (k < 0) return;
      W.queue.shift(); W.lanes[k] = t; t.lane = k; t.x = W.arch[k]; route(t, [[W.q1 + 0.1, W.line + 4.45], [t.x, W.line + 4.45], [t.x, W.line + 3.1]], "arch"); t.st = "walk"; return;
    }
    if (t.st === "arch") { turn(t, Math.PI); if (t.w < 0) { route(t, [[t.x, W.line + 0.9], [t.x, W.line - 1.4], [t.x, W.line - 4.2]], "through"); t.st = "walk"; } return; }
    if (t.st === "sit" || t.st === "stand") {
      const d = t.dep; if (!d || now < d.board + H(t.k, 1, 0x87) * 45) return; if (now > d.shut - 25) { t.dep = flight(t.ap, true); return; }
      const G = W.gates[t.ap.gates.indexOf(d.gate)]; if (G == null) { t.dep = null; return; } const l = t.ap.toLocal(p.pos.x, p.pos.z), ai = aisle(W, l.lz);
      if (t.seat) { if (CBZ.propStand) CBZ.propStand(p); t.seat = null; t.w = 1.4; t.st = "rise"; t.g = [G, ai, l.lx]; return; } t.g = [G, ai, l.lx]; t.st = "rise"; return;
    }
    if (t.st === "rise") { if (t.w > 0) return; p.controlled = true; const q = t.g, far = q[1] !== W.aisles[0], c = col(W, q[2]); route(t, (far ? [[q[2], q[1]], [c, q[1]], [c, W.aisles[0]]] : [[q[2], q[1]]]).concat(across(W, q[2], q[0]), [[q[0], W.aisles[0]], [q[0], W.p.z0 + 1.5]]), "gate"); t.st = "walk"; return; }
    if (t.st === "gate") {
      const s = CBZ.airline.standing(t.ap).find(function (q) { return q.gate === t.dep.gate && q.line === t.dep.line; }), b = W.p.two && bridge(t.ap, t.dep.gate), f = s && s.rec && s.left > (W.p.two ? 34 : 20) && CBZ.cityStairFoot && CBZ.cityStairFoot(s.rec, 0);
      if (f && W.p.two && !b) return;                    // (it is just being put to the door)
      if (!f) { t.dep = flight(t.ap, true); toChair(t); t.st = "walk"; return; } if (CBZ.cityDeplaning && CBZ.cityDeplaning(s.rec)) return;
      if (b) { route(t, tunnel(W, b), "foot"); t.st = "walk"; t.rec = s.rec; t.br = b; return; }
      const l = t.ap.toLocal(f.x, f.z); route(t, [[t.g[0], W.p.z0 - 2.5], [t.g[0], W.p.z0 - 8], [l.lx + 1.4, l.lz + 11], [l.lx + 0.6, l.lz + 0.4]], "foot"); t.st = "walk"; t.rec = s.rec; return;
    }
    if (t.st === "foot") {
      if (t.rec && !t.rec._underway && CBZ.cityEmplane && CBZ.cityEmplane(t.rec, p)) { away(t); const i = L.indexOf(t); if (i >= 0) L.splice(i, 1); return; }
      if (t.br) { const b = t.br; t.br = null; route(t, tunnel(W, b).reverse().slice(1).concat([[b.ax, W.p.z0 + 2, W.y]]), "lounge"); t.g = [b.ax]; t.dep = flight(t.ap, true); t.st = "walk"; return; }
      const l = t.ap.toLocal(p.pos.x, p.pos.z); route(t, [[l.lx + 2, W.p.z0 - 8], [W.gates[1], W.p.z0 - 4], [W.gates[1], W.p.z0 + 2]], "lounge"); t.g = [W.gates[1]]; t.dep = flight(t.ap, true); t.st = "walk"; return;
    }
    if (t.st === "bags") { turn(t, Math.PI); if (t.w > 0) return; if (!t.bag) t.bag = { c: t.k % 6, at: 0 }; const x = W.ent[W.ent.length - 1], z = W.p.z1; route(t, [[W.exit, W.bag.z + 1.2], [W.exit, W.p.zb + 2.6], [W.exit - 7.8, W.p.zb + 4.5], [W.exit - 7.8, W.p.zb + 14], [x + 7, z - 7], [x, z - 2.5], [x, z + 3], [x + (t.k % 2 ? 1 : -1) * (8 + t.k % 9), z + W.kerb]], "gone"); t.st = "walk"; return; }
    if (t.st === "gone") { if (unseen(p.pos.x, p.pos.z)) drop(t); else if (CBZ.leave && CBZ.leave.go) { const i = L.indexOf(t); if (i >= 0) L.splice(i, 1); p.moveOrder = null; if (E()) E().free(p); CBZ.leave.go(p, { tag: "airport" }); } }
  }
  /* ---- WHAT THEY DO WITH THEIR HANDS AND EYES while they stand and sit. By turns, everybody in his own time: one reads his phone,
     one rings somebody, one looks up at the board, one folds his arms, one sleeps in his chair. At a desk the passport goes over
     and the pass comes back; the clerk types between. At the arch the guard waves the next one on. Only near the eye. */
  const limbs = function (p) { const P = p.char && p.char.parts; return P && P.ra && P.la ? P : null; };
  const toward = function (o, k, x, z) { if (x != null) o.rotation.x += (x - o.rotation.x) * k; if (z != null) o.rotation.z += (z - o.rotation.z) * k; };
  function reach(p, k, up, el, left) { const P = limbs(p), A = P && (left ? P.la : P.ra); if (!A || k < 0.01) return; toward(A, k, up, left ? 0.08 : -0.08); const e = A.userData && A.userData.lower; if (e) toward(e, k, el); }
  function head(t, dt, x, y) { const N = t.p.char && t.p.char.neck; if (!N) return; const k = Math.min(1, dt * 4); t.nx = (t.nx || 0) + (x - (t.nx || 0)) * k; t.ny = (t.ny || 0) + (y - (t.ny || 0)) * k; N.rotation.x = t.nx; N.rotation.y = t.ny; }
  function pose(t, v) { if (t.pose === v) return; if (CBZ.setCharPose && t.p.char && !t.p.char.sitting && (v || t.pose)) CBZ.setCharPose(t.p.char, v || "stand"); t.pose = v; }
  const pulse = function (a, b, x) { return x <= a || x >= b ? 0 : Math.min(1, (x - a) / 0.35, (b - x) / 0.35); };
  let clock = 0;
  function manners(dt) {
    const cam = CBZ.camera && CBZ.camera.position; if (!AP || !cam || !L.length) return; clock += dt; const W = ways(AP), far = CBZ.deviceClass === "phone" ? 26 : 45; let waved = false;
    for (const t of L) {
      const p = t.p; if (!p.char || p.dead || !p.group || !p.group.visible || hyp(p.pos.x - cam.x, p.pos.z - cam.z) > far) { if (t.pose) pose(t, null); continue; } const st = t.st, sits = !!p._propSeat;
      if (p.moveOrder || !/^(loaf|line|queue|stand|sit|bags|gate|arch)$/.test(st) || CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p)) { pose(t, null); t.nx = t.ny = 0; continue; }
      if (st === "line" && t.desk && t.desk.line[0] === t && t.served) {
        const D = t.desk, on = (t.w0 || 8) - t.w, give = pulse(0.3, 2.1, on), take = pulse((t.w0 || 8) - 1.9, (t.w0 || 8) - 0.1, on), q = D.kiosk ? null : (D.man && !D.man.dead && D.manT > clock ? D.man : (D.manT = clock + 3, D.man = agent(t.ap, D.x < D.out ? D.x - 1.6 : D.x + 1.6, D.z))); pose(t, null);
        if (D.kiosk) { reach(p, 0.9, -1.05 + 0.1 * Math.sin(clock * 5 + t.k), -0.5); head(t, dt, 0.3, 0); continue; }
        reach(p, Math.max(give, take), -1.15, -0.3); head(t, dt, give || take ? 0.2 : 0.02, 0);
        if (q && q.char && !q.rage && !q._propSeat) { const g2 = pulse(1.1, 2.9, on), t2 = pulse((t.w0 || 8) - 2.4, (t.w0 || 8) - 0.5, on), w = Math.max(g2, t2); if (w > 0) reach(q, w, -1.15, -0.3); else { const s = Math.sin(clock * 11 + t.k) * 0.05; reach(q, 0.9, -0.62 + s, -0.95 - s); reach(q, 0.9, -0.62 - s, -0.95 + s, true); } const N = q.char.neck; if (N) { D.nk = (D.nk || 0) + ((w > 0 ? 0 : 0.32) - (D.nk || 0)) * Math.min(1, dt * 5); N.rotation.x = D.nk; } }
        continue;
      }
      if (st === "arch") {
        pose(t, null); reach(p, pulse(0, 1, 1.1 - t.w), -0.95, -0.4); head(t, dt, 0.2, 0); if (!waved && t.w < 0.8) { const q = guardNear(p.pos.x, p.pos.z, 6); if (q && q.char && !q.rage) { waved = true; reach(q, 0.9, -1.3, -0.7 - 0.55 * Math.max(0, Math.sin(clock * 6))); } } continue;
      }
      if (st === "gate") { pose(t, null); reach(p, 0.8, -0.7, -1.1); head(t, dt, 0.25, 0); continue; }
      const len = 8 + t.k % 6, turnNo = Math.floor(clock / len + t.k * 0.37), r = H(t.k, turnNo, 0xa2), at = (clock / len + t.k * 0.37) % 1; let x = 0, y = 0.35 * (H(t.k, Math.floor(clock * 0.45 + t.k), 0xa3) - 0.5), v = null, hold = 0;
      if (sits && t.k % 5 === 0) { x = 0.52; y = t.k % 2 ? 0.22 : -0.22; }                             // (he sleeps: a head on its own chest, till his gate is called)
      else if (r < 0.4) { hold = 1; x = 0.06; y = 0; }
      else if (r < 0.52 && !sits) { v = "phone"; y *= 0.5; }
      else if (r < 0.66 && !sits) v = "foldarms";
      else if (r < 0.86 && st !== "sit") { x = -0.24; y = 0.25 * Math.sin(at * 6.3); }
      pose(t, v); if (hold && CBZ.carry) CBZ.carry.phone(p.char, "read");
      if (v !== "phone") head(t, dt, x, y);
    }
  }
  CBZ.onUpdate(49.3, function (dt) { if (!g || g.mode !== "city" || g.state !== "playing") return; try { manners(Math.min(dt || 0, 0.1)); } catch (e) { if (!manners.e) { manners.e = true; console.error("[airport life] manners", e); } } });
  // somebody a cab has put down at the kerb (city/taxi.js): from there he is a traveller like the others
  function adopt(ap, p) {
    if (!ap || ap !== AP || !p || p.dead || L.length >= MOST + 16) return false; const W = ways(ap), l = ap.toLocal(p.pos.x, p.pos.z), k = ++made; let x = W.ent[0]; for (const e of W.ent) if (Math.abs(e - l.lx) < Math.abs(x - l.lx)) x = e;
    p.job = "traveller"; p._airportPlaced = 1; p._navOk = true; p.controlled = true; const t = { p: p, ap: ap, k: k, v: 1.15 + H(k, 3, 0x63) * 0.4, bag: { c: Math.floor(H(k, 7, 0x65) * 6), at: 0 }, st: "walk", w: 0, own: true, y: 0, dep: flight(ap) }; L.push(t); route(t, [[l.lx, W.p.z1 + 3.4], [x, W.p.z1 + 2.4], [x, W.p.z1 - 3]], "desk"); return true;
  }

  // ---- those who came on it: let off by the door (city/island_airport.js), and from the last step on they are ours
  function landed(ap) {
    for (const s of CBZ.airline.standing(ap)) {
      if (!s.rec || s.since < 7 || s.since > 45 || s.line._offT > T() - 60 || !CBZ.cityDeplane) continue; s.line._offT = T(); CBZ.cityDeplane(s.rec, { limit: OFF });
    }
    for (const p of CBZ.cityPeds) {
      if (!p._deplaned) continue; const r = p._deplaned; p._deplaned = null; if (p.dead || p.rage || p.state === "flee" || !r._line || hyp(p.pos.x - ap.x, p.pos.z - ap.z) > 600) { if (!p.dead && p._occupyY > 2) { p.controlled = false; p._floorReal = true; } continue; }
      const W = ways(ap), l = ap.toLocal(p.pos.x, p.pos.z), k = ++made, t = { p: p, ap: ap, k: k, v: 1.2 + H(k, 3, 0x63) * 0.35, bag: H(k, 5, 0x64) < 0.45 ? { c: Math.floor(H(k, 7, 0x65) * 6), at: 0 } : null, st: "walk", w: 0, own: !!p._aircraftCabinSpawned }; L.push(t); p.controlled = true; p._navOk = true; p._airportPlaced = 1;
      if (W.p.two) { t.y = p.pos.y || 0; p._floorReal = false; }
      const b = W.p.two && t.y > 2 ? (ap.bridges || []).find(function (q) { return q.gate.occupant === r || q.docked && Math.abs(q.jb.cab.x - l.lx) < 6; }) : null, bx = Math.min(W.exit - 1, W.bag.x0 + 2 + H(k, 1, 0x88) * 6); const bags = [[W.bag.x0 - 1.7, W.bag.z - 2], [W.bag.x0 - 1.2, W.bag.z + 0.2], [bx, W.bag.z]];
      if (b) { route(t, tunnel(W, b).reverse().slice(1).concat([[b.ax, W.p.z0 + 1.6, W.y], [b.ax, W.aisles[0]]], across(W, b.ax, W.well), [[W.well, W.aisles[0]]], W.down, bags), "bags"); continue; }
      if (W.p.two) { const i = L.indexOf(t); if (i >= 0) L.splice(i, 1); if (E()) E().free(p); else p.controlled = false; continue; }      // (off by a stair, out on the apron: he finds his own way)
      route(t, [[l.lx + 1.4, l.lz + 11], [W.back.x, W.back.z - 5], [W.back.x, W.back.z + 1.8], [W.bag.x0 - 1.7, W.bag.z - 2], [W.bag.x0 - 1.2, W.bag.z + 0.2], [bx, W.bag.z]], "bags");
    }
  }

  /* ---- THEIR CASES. Near the eye each has his own in his left hand (entities/carry.js): behind him on its wheels as he walks,
     upright beside him with his hand on it as he stands, before his chair as he sits. Further off, and on the belt at the
     arch, the same case, one draw for all of them. */
  let cases = null; const COL = [0x23272e, 0x1f3355, 0x5a1f24, 0x3d4a34, 0x6f7378, 0x7a5a34], SMALL = CBZ.deviceClass === "phone", BY = SMALL ? 17 : 32, OWN = SMALL ? 6 : 18; let own = 0;
  function inHand(t, near) {
    const b = t.bag, p = t.p, C = CBZ.carry, ch = p.char, has = !!(b.obj && C && C.who(b.obj) === ch);
    if (b.on && !has) { t.bag = null; return true; }                                               // (it was knocked out of his hand, or he let go of it: there it lies)
    if (!near || !C || !ch) { away(t); return false; }
    if (!b.obj && !(b.obj = C.model("suitcase", { up: 1, hex: COL[b.c], lod: SMALL ? 0.5 : 1 }))) return false;
    if (p._propSeat) {
      if (!b.down) { const h = p.group.rotation.y, s = Math.sin(h), c = Math.cos(h); b.on = false; b.down = true; C.put(b.obj, CBZ.city.arena.root, p.pos.x + s * 0.5 + c * 0.33, p.pos.y || 0, p.pos.z + c * 0.5 - s * 0.33, h - Math.PI / 2); } return true;
    }
    if (!has) { if (C.busy(ch, "l") || !C(ch, b.obj, { how: "pull", side: "l", now: !b.down })) return false; b.on = true; b.down = false; } return true;
  }
  function away(t) { const b = t.bag, C = CBZ.carry; if (!b || !b.obj) return; if (b.on) C.drop(t.p.char, b.obj, { leave: true }); b.on = b.down = false; if (b.obj.parent) b.obj.parent.remove(b.obj); }
  function bags(ap) {
    const TH = window.THREE; if (!TH) return; const n = L.length; if (!cases) {
      if (!n) return; const q = CBZ.itemAssetBaked && CBZ.itemAssetBaked(null, null, null, { kind: "suitcase", up: 1, hex: 0xffffff, lod: 0.35 }); if (!q) return;
      const m = new TH.InstancedMesh(q.geometry, q.material, MOST + 24); m.name = "airport cases"; m.frustumCulled = false; m.castShadow = !SMALL; m.userData.dynamic = true; m.raycast = CBZ.noRay; cases = { m: m, o: new TH.Object3D(), c: new TH.Color() }; cases.o.rotation.order = "YXZ";
    }
    const root = CBZ.city.arena.root, cam = CBZ.camera && CBZ.camera.position; if (cases.m.parent !== root) root.add(cases.m); let k = 0; const o = cases.o, had = own; own = 0;
    for (const t of L) {
      const b = t.bag, p = t.p; if (!b || p.dead || !p.group || !p.group.visible || k >= MOST + 24) continue; const h = p.group.rotation.y, s = Math.sin(h), c = Math.cos(h), y = p.pos.y || 0, mine = b.on || b.down;
      if (inHand(t, !b.belt && cam && own < OWN && (mine || had < OWN) && hyp(p.pos.x - cam.x, p.pos.z - cam.z) < BY + (mine ? 3 : 0))) { own++; continue; }
      if (b.belt && t.x != null) { const W = ways(t.ap), w = wp(t.ap, t.x - 2.11, W.line + 3.9 - b.belt * 7.8); o.position.set(w.x, W.y + 0.9, w.z); o.rotation.set(0, t.ap.yaw + Math.PI / 2, Math.PI / 2); b.at = 1; }
      else { const go = p.moveOrder ? 1 : 0; b.at += (go - b.at) * 0.12; const back = 0.08 + 0.55 * b.at; o.position.set(p.pos.x - s * back + c * 0.34, y + 0.05 * b.at, p.pos.z - c * back - s * 0.34); o.rotation.set(0, h + Math.PI / 2, 0.62 * b.at); }
      o.updateMatrix(); cases.m.setMatrixAt(k, o.matrix); cases.m.setColorAt(k, cases.c.setHex(COL[b.c]).convertSRGBToLinear()); k++;
    }
    cases.m.count = k; cases.m.visible = k > 0; if (k) { cases.m.instanceMatrix.needsUpdate = true; if (cases.m.instanceColor) cases.m.instanceColor.needsUpdate = true; }
  }

  /* ==============================================================
     THE GUARDS (city/citystaff.js posts: there when one is near)
     ============================================================== */
  // The airport and base posts use ordinary clothes and a concealed pistol.
  // Their real assignment stays available to the simulation, off the badge.
  function plain(p) {
    p._airMarshal = true;
    p.job = "US air marshal";
    p.armed = false;
    CBZ.citySetCover?.(p, { role: "Traveller", org: "agency", seeTier: 9 });
    CBZ.syncActorWeapon?.(p);
    return p;
  }
  function respond(p) {
    if (!p || p.dead || p.ko > 0 || p.restraint || p.hostage) return false;
    if (!p.armed) {
      p.staffPost = null; p._keepFree = true;
      p.weapon = "Pistol"; p.armed = true; p.ammo = 15;
      CBZ.syncActorWeapon?.(p);
    }
    p.rage = CBZ.city.playerActor; p.state = "fight";
    return true;
  }
  function watchPost(venue, id, w, face, y) {
    return CBZ.cityStaffPost?.({ venue, id, x: w.x, z: w.z, face, archetype: "professional",
      opts: { job: "traveller", armed: false, aggr: 0.12, floorY: y || 0, seed: id },
      after: plain });
  }
  CBZ.airMarshalBase = function (rec) {
    if (rec.civilian || rec.owned || !rec.hot || !CBZ.cityStaffPosts) return;
    const pos = rec.pos, h = rec.heading || 0;
    for (const q of CBZ.cityStaffPosts()) if (q.venue === "airfield-watch" && hyp(q.x - pos.x, q.z - pos.z) < 300) return;
    const reach = (rec.footW || 12) * 0.5 + 2;
    const w = { x: pos.x + Math.cos(h) * reach, z: pos.z - Math.sin(h) * reach };
    watchPost("airfield-watch", "apron-" + Math.round(w.x) + "-" + Math.round(w.z), w, h - Math.PI / 2, pos.y);
  };
  CBZ.airMarshalAlert = function (pos) {
    for (const q of CBZ.cityStaffPosts?.() || []) {
      const p = q.ped;
      if (p?._airMarshal && hyp(pos.x - p.pos.x, pos.z - p.pos.z) < 80 && Math.abs(pos.y - p.pos.y) < 10 && respond(p)) {
        say(p, "Step away from the aircraft!", 2);
      }
    }
  };
  CBZ.airMarshalPlain = plain;
  CBZ.airMarshalRespond = respond;
  function guards(ap) {
    if (ap._guards || !CBZ.cityStaffPost) return; const W = ways(ap), s = W.p.sec; ap._guards = [];
    const post = function (id, lx, lz, face, job, arm) { const w = wp(ap, lx, lz); ap._guards.push(CBZ.cityStaffPost({ venue: "airport:" + ap.id, id: ap.id + ":" + id, job: job, archetype: "laborer", x: w.x, z: w.z, face: face + ap.yaw, opts: Object.assign({ outfit: 0x1d2a3d, armed: !!arm, weapon: arm ? "Pistol" : null, aggr: arm ? 0.5 : 0.15 }, W.y > 0.2 ? { floorY: W.y } : {}), after: function (p) { p.job = job; p._airportPlaced = 1; p._airGuard = !!arm; } })); };
    const gx = W.gates.find(x => x != null);
    if (gx != null) ap._guards.push(watchPost("airport:" + ap.id, ap.id + ":watch",
      wp(ap, gx - 2.3, W.p.z0 + 3.8), ap.yaw + 1.1, W.y));
    s.lanes.forEach(function (x, i) { if (i % 2) post("scan" + i, x - 2.65, s.zLine - 0.75, Math.PI / 2, "screener", false); });
    post("arch", W.arch[1] + 1.05, s.zLine - 1.15, 0, "security guard", true); post("line", s.x1 - 1.3, s.zLine - 4.4, -0.5, "security guard", true); if (!W.p.two) post("hall", s.x0 - 1.2, W.p.zb + 11.5, 0.3, "security guard", true);
  }
  function guardNear(x, z, r) { let b = null, bd = r; for (const q of AP && AP._guards || []) { const p = q && q.ped; if (!p || p.dead || p.ko > 0 || !p._airGuard) continue; const d = hyp(p.pos.x - x, p.pos.z - z); if (d < bd) { bd = d; b = p; } } return b; }
  function agent(ap, lx, lz) { const w = wp(ap, lx, lz); let b = null, bd = 9; if (CBZ.cityStaffPosts) for (const q of CBZ.cityStaffPosts()) { const p = q.ped; if (!p || p.dead || q.venue !== "airport:" + ap.id) continue; const d = hyp(p.pos.x - w.x, p.pos.z - w.z); if (d < bd) { bd = d; b = p; } } return b; }

  /* ==============================================================
     YOU, AT THE ARCH AND AT THE GATE
     ============================================================== */
  const S = { ap: null, alarm: false, pass: false, said: 0, push: 0, raised: 0, lz: null, lx: 0, drawn: 0, out: 0 };
  // Weapons can be on the wheel, in the melee slot or loose in the city
  // inventory. Preserve both the actual item counts and their wheel entries.
  function arms() {
    const guns = (CBZ.weaponInventory || []).slice(), m = g.cityMeleeWeapon || g.cityMeleeStowed;
    const items = {}, E = CBZ.cityEcon;
    let n = guns.length + (m ? 1 : 0);
    for (const id of Object.keys(g.cityInv || {})) {
      const kind = E?.ITEMS[id]?.tag, count = E?.count(id);
      if ((kind === "weapon" || kind === "throwable" || E?.ITEMS[id]?.carBomb) && count > 0) { items[id] = count; n += count; }
    }
    return { guns, blade: m || null, items, n };
  }
  function box() { const w = g.cityWorld; return w ? w.airHeld || null : null; }
  function commit() {
    g.cityGrenades = CBZ.cityEcon?.count("Grenade") || 0;
    g.cityC4 = CBZ.cityEcon?.count("C4 Charge") || 0;
    if (CBZ.cityWorldCommit) try { CBZ.cityWorldCommit(); } catch (e) {}
    CBZ.cityHudDirty?.();
  }
  function hand() {
    if (!S.alarm || !AP) return;
    const a = arms(), w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g.cityWorld;
    if (!a.n || !w) return;
    const b = w.airHeld || (w.airHeld = { guns: [], blade: null });
    b.items ||= {};
    for (const id of a.guns) if (CBZ.lockWeapon?.(id)) b.guns.push(id);
    if (a.blade) { b.blade = a.blade; g.cityMeleeWeapon = g.cityMeleeStowed = null; }
    for (const [id, count] of Object.entries(a.items)) {
      if (CBZ.cityEcon.take(id, count)) b.items[id] = (b.items[id] || 0) + count;
    }
    if (/^(grenade|c4|mine|smoke)/.test(CBZ.heldItem?.current())) CBZ.heldItem.clear();
    g.cityHolstered = true;
    S.pass = !arms().n;
    S.alarm = !S.pass; S.push = 0; snd("pickup");
    say(guardNear(CBZ.player.pos.x, CBZ.player.pos.z, 9), "Collect your things as you leave arrivals.", 3);
    commit();
  }
  function back() {
    const b = box(); if (!b) return;
    g.cityWorld.airHeld = null;
    for (const id of b.guns) CBZ.unlockWeapon?.(id, { select: false });
    if (b.blade && !g.cityMeleeWeapon && !g.cityMeleeStowed) g.cityMeleeStowed = b.blade;
    else if (b.blade) CBZ.cityEcon?.add(b.blade, 1);
    for (const [id, n] of Object.entries(b.items || {})) CBZ.cityEcon?.add(id, n);
    snd("pickup"); note("Checked belongings returned.", 2.6); commit();
  }
  function bribe() {
    const c = cost(), p = guardNear(CBZ.player.pos.x, CBZ.player.pos.z, 9); if (!p || !CBZ.city.spend) return; const no = H(p.pos.x + (CBZ.dayCount ? CBZ.dayCount() : 0) * 7, p.pos.z, 0x91) > 0.62;
    if (no) { S.refused = true; say(p, "Put that away. Hand it over, or walk.", 3.4); return; } if (!CBZ.city.spend(c)) return; S.bribed = true; S.pass = true; S.alarm = false; S.push = 0; snd("coin"); say(p, "The machine does that. Go on.", 3);
  }
  function cost() { return 250 + 250 * arms().n; }
  // the alarm: he draws, everybody runs, the police are told
  function raise(ap) {
    if (S.raised > 0) { S.raised = 60; return; } S.raised = 60; S.alarm = false; const P = CBZ.player; snd("shopalarm", P.pos.x, P.pos.z);
    if (CBZ.cityCrime) try { CBZ.cityCrime(90, { type: "airport-breach", x: P.pos.x, z: P.pos.z, instant: true }); } catch (e) {} if (CBZ.cityForceStars) try { CBZ.cityForceStars(3); } catch (e) {}
    for (const q of ap._guards || []) { const p = q && q.ped; if (p?._airMarshal) { respond(p); continue; } if (!p || p.dead || !p._airGuard) continue; p.staffPost = null; p._keepFree = true; p.armed = true; p.rage = CBZ.city.playerActor; p.state = "fight"; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p); } say(guardNear(P.pos.x, P.pos.z, 30), "Stop right there!", 2.6); scatter(P);
  }
  function scatter(by) { for (const t of L.slice()) drop(t, true); if (CBZ.cityPanic) try { CBZ.cityPanic(CBZ.player.pos.x, CBZ.player.pos.z, 4, by); } catch (e) {} wait = 45; }
  function stopAt(lz) { const P = CBZ.player, l = AP.toLocal(P.pos.x, P.pos.z), w = AP.toWorld(l.lx, lz); P.pos.x = w.x; P.pos.z = w.z; if (CBZ.playerChar && CBZ.playerChar.group) { CBZ.playerChar.group.position.x = w.x; CBZ.playerChar.group.position.z = w.z; } return lz; }
  function you(ap, dt) {
    const P = CBZ.player, W = ways(ap), p = W.p, l = ap.toLocal(P.pos.x, P.pos.z), up = p.two ? (P.pos.y || 0) > p.mezzY - 0.6 : true, was = S.ap === ap ? S.lz : null, gun = !!(CBZ.cityHasGun && CBZ.cityHasGun()); S.ap = ap; S.said -= dt; if (S.raised > 0) S.raised -= dt;
    if (P.dead || P.driving || P._aircraft || CBZ.cityCabinAboard && CBZ.cityCabinAboard()) { S.lz = null; S.alarm = false; return; }
    const inside = l.lx > p.x0 && l.lx < p.x1 && l.lz > p.z0 - 0.6 && l.lz < p.z1, sec = up && l.lx > p.sec.x0 && l.lx < p.sec.x1; let z = l.lz;
    // a gun in the hand, in there
    if (inside && gun && !S.raised) { S.drawn += dt; const q = guardNear(P.pos.x, P.pos.z, 24); if (q && S.drawn > 0.5 && S.said < 0) { S.said = 4; say(q, "Put it down!", 2.4); } if (q && S.drawn > 2.6) raise(ap); } else S.drawn = Math.max(0, S.drawn - dt);
    // The X-ray machine sees the inventory even when the gun is holstered.
    // The arch is a staffed choke point. Running through draws a response.
    if (sec && was != null && !(S.raised > 0)) {
      const D = z - W.line;
      if (D > 3 || D < -3) {
        S.alarm = false; S.push = 0; S.scan = 0;
        if (D > 4) { S.pass = false; S.refused = false; S.bribed = false; S.cleared = null; }
      }
      if (was - W.line > 0.3 && D <= 0.35) {
        const ticket = CBZ.airlineTicket;
        const lane = W.arch.findIndex(x => Math.abs(x - l.lx) < 0.8);
        const guard = guardNear(P.pos.x, P.pos.z, 12);
        S.lane = lane;
        if (!ticket || ticket.from !== ap || lane < 0) {
          if (S.said <= 0) { note(lane < 0 ? "Walk through an open arch." : "Buy a ticket at check-in first.", 2.5); S.said = 2.5; }
          S.push += dt;
        } else if (W.lanes[lane] && (S.queueT = (S.queueT || 0) + dt) < 2.5) {
          if (S.said <= 0) { note("Lane in use. Wait or choose another arch.", 2); S.said = 2; }
        } else if (!S.bribed && arms().n) {
          if (!S.alarm) {
            S.alarm = true; S.push = 0; snd("blip"); setTimeout(() => snd("blip"), 180);
            say(guard, "Stop. Hand over your weapons.", 3);
            note("Weapons detected. Check them here or step back.", 3);
          }
          S.push += dt;
        } else {
          S.alarm = false;
          S.scan = (S.scan || 0) + dt;
          if (S.scan >= 0.65 && S.cleared !== ticket) {
            const r = CBZ.airTravelCheck?.(ticket, "security");
            if (r?.ok === false) {
              if (S.said <= 0) { note(r.msg || "Security clearance denied.", 3); S.said = 3; }
              S.scan = 0;
              if (r.alert) raise(ap);
            } else {
              S.cleared = ticket; S.pass = true; S.push = 0;
              snd("blip"); CBZ.airlinePin?.(ticket, "gate");
              note(ticket.flight + " · Gate " + ticket.gate.stand.num + " · Boarding " + CBZ.airline.clock(ticket.board), 4);
            }
          }
        }
        if (S.push > 1.5) { S.push = 0; raise(ap); }
        else if (!S.cleared || S.cleared !== ticket || S.alarm || lane < 0) z = stopAt(W.line + 0.42);
      } else if (S.alarm) S.push = Math.max(0, S.push - dt);
    }
    // the gates: this flight, now, with the pass
    if (up && was != null && !(S.raised > 0) && !gun) for (let i = 0; i < W.gates.length; i++) {
      const x = W.gates[i]; if (x == null || Math.abs(l.lx - x) > 1.5 || !(was > p.z0 + 0.9 && z <= p.z0 + 1.0)) continue; const t = CBZ.airlineTicket, G = ap.gates[i], now = T(), mine = t && t.from.id === ap.id && t.gate.id === G.id, q = agent(ap, x + 4, p.z0 + 1.3);
      if (mine && now >= t.board && now < t.shut) {
        if (S.cleared !== t || !S.bribed && arms().n) {
          z = stopAt(p.z0 + 1.15);
          if (S.said <= 0) { S.said = 2; note("Go through security first.", 2); CBZ.airlinePin?.(t); }
          if ((S.gatePush = (S.gatePush || 0) + dt) > 1.5) raise(ap);
          break;
        }
        if (t.gateStamp !== G.id) {
          const r = CBZ.airTravelCheck?.(t, "gate");
          if (r?.ok === false) {
            z = stopAt(p.z0 + 1.15);
            if (S.said <= 0) { S.said = 2; note(r.msg || "Boarding denied.", 3); }
            if (r.alert) raise(ap);
            break;
          }
          t.gateStamp = G.id;
          snd("blip"); CBZ.airlinePin?.(t, true);
          say(q, "Walk up to the front door to board.", 3);
        }
        break;
      }
      z = stopAt(p.z0 + 1.1); if (S.said < 0) { S.said = 5; say(q, !t || t.from.id !== ap.id ? "Your pass, please." : !mine ? "That is gate " + t.gate.stand.num + "." : now >= t.shut ? "It is closed. I am sorry." : "We board at " + CBZ.airline.clock(t.board) + ".", 3) || note(!t ? "A ticket is sold at the desk in the hall." : "Gate " + t.gate.stand.num + ", " + CBZ.airline.clock(t.board) + ".", 3); }
    }
    // in by the way out: the doors from the apron are no way to it. And who comes out of there has his things back
    if (!p.two && was != null && !gun && Math.abs(l.lx - W.back.x) < 1.6 && was > p.z0 + 0.7 && z <= p.z0 + 0.8) z = stopAt(p.z0 + 0.9);
    if (box() && l.lz > p.zb + 1 && l.lz < p.z1 + 40 && (!sec || z - W.line > 3)) back();
    if (z > p.z0 + 2) S.gatePush = 0;
    if (z > W.line + 1) S.queueT = 0;
    S.lz = z; S.lx = l.lx;
  }

  // the two words at the arch, on the guard
  let wired = false; const fix = { x: 0, z: 0, p: null };
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerFixtures) return; wired = true;
    I.registerFixtures({ id: "airport_arch", kind: "airport_arch", prio: 12, thumb: "armed", near: 7,
      list: function () { if (!S.alarm || !AP) return null; const P = CBZ.player.pos, q = guardNear(P.x, P.z, 9);
        const w = wp(AP, ways(AP).arch[S.lane], ways(AP).line); fix.p = q; fix.x = w.x; fix.z = w.z; return [fix]; },
      reach: function () { return 9; }, dot: function () { return -1; }, name: function () { return ""; },
      verbs: [
        { id: "arch-hand", slot: "e", prio: 3, thumb: true, label: function () { const V = CBZ.cityVerbWord; return V && V.keep ? V.keep("Hand over") : "Hand over"; }, canShow: function () { return S.alarm; }, onSelect: hand },
        { id: "arch-bribe", slot: "i", prio: 2, thumb: true, label: function () { return "Bribe $" + cost(); }, canShow: function () { return S.alarm && fix.p && !S.refused && (g.cash || 0) >= cost(); }, onSelect: bribe },
      ] });
  }

  // The status strips sit on the passenger-facing side of the actual
  // detectors and gate frames. A single draw is shared across the terminal.
  function lamps(ap) {
    const T3 = window.THREE, W = ways(ap), p = W.p;
    if (!T3 || !ap.group?.parent) return;
    let r = ap._signals;
    if (!r || !r.mesh.parent) {
      const mesh = new T3.InstancedMesh(new T3.BoxGeometry(1,1,1),
        new T3.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), W.arch.length + W.gates.length);
      mesh.name = "Boarding lanes"; mesh.userData.dynamic = true; mesh.count = 0;
      const o = new T3.Object3D();
      function add(x,z,y,w) {
        const at = wp(ap,x,z);
        o.position.set(at.x,y,at.z); o.rotation.y = ap.yaw;
        o.scale.set(w,.095,.06); o.updateMatrix();
        mesh.setMatrixAt(mesh.count++,o.matrix);
      }
      for (const x of W.arch) add(x, W.line + .35, W.y + 2.18,.76);
      for (const x of W.gates) if (x != null) add(x, p.z0 + .27, W.y + 2.56,2.14);
      CBZ.city.arena.root.add(mesh);
      r = ap._signals = { mesh, colors: [], rgb: new T3.Color() };
    }
    r.mesh.visible = true;
    let k = 0;
    function light(rgb) {
      if (r.colors[k] !== rgb) {
        r.mesh.setColorAt(k, r.rgb.setHex(rgb));
        r.mesh.instanceColor.needsUpdate = true;
        r.colors[k] = rgb;
      }
      k++;
    }
    const red = 0xff493a, green = 0x56ff93, amber = 0xffb724;
    for (let i=0;i<W.arch.length;i++) {
      const here = i === S.lane;
      light(S.raised > 0 || here && S.alarm ? red : W.lanes[i] || here && S.scan && !S.cleared ? amber : green);
    }
    for (let i=0;i<W.gates.length;i++) if (W.gates[i] != null) {
      const gate = ap.gates[i], t = CBZ.airlineTicket;
      const open = gate.occupant?._line?.door;
      light(S.raised > 0 ? red : t?.gate === gate ? (T() < t.board ? amber : T() >= t.shut ? red : green) : open ? 0x7cd4ff : 0x324153);
    }
  }

  // ---------------------------------------------------------------- every frame
  let acc = 0;
  function calm(p) { return !p.dead && !(p.ko > 0) && !p.rage && !p.surrender && !p.restraint && !p.hostage && p.state !== "flee" && !(p.alarmed > 1); }
  CBZ.onUpdate(34.2, function (dt) {                      // (after city/peds.js has moved everybody)
    if (!g || g.mode !== "city" || g.state !== "playing" || !CBZ.airports || !CBZ.airline || !CBZ.city || !CBZ.city.arena) return;
    const P = CBZ.player; if (!P || !P.pos) return; wire();
    let ap = null, bd = AP ? NEAR + 60 : NEAR; for (const a of CBZ.airports) { if (!a.plan || !a.terminal || !a.group || !a.group.parent) continue; const c = a.toWorld((a.plan.x0 + a.plan.x1) / 2, (a.plan.z0 + a.plan.z1) / 2), d = hyp(c.x - P.pos.x, c.z - P.pos.z); if (d < bd) { bd = d; ap = a; } }
    if (ap !== AP) { if (AP?._signals) AP._signals.mesh.visible = false; for (const t of L.slice()) if (t.ap !== ap) { if (unseen(t.p.pos.x, t.p.pos.z) || !(CBZ.leave && CBZ.leave.go)) drop(t); else { drop(t, true); if (t.own) CBZ.leave.go(t.p, { tag: "airport" }); else if (CBZ.npcLife && CBZ.npcLife.release) CBZ.npcLife.release(t.p); } }      // (in sight: who was made for the hall walks away, who came from the street is of the street again)
      AP = ap; S.lz = null; S.alarm = S.pass = S.bribed = S.refused = false;
      S.cleared = null; S.lane = -1; S.raised = S.push = S.queueT = S.scan = S.gatePush = S.said = 0; wait = 0; }
    if (!ap) {
      // (what they keep is never lost: whoever is far from every airport, and not in the air, has it again)
      if ((acc += dt) > 3) { acc = 0; if (box() && !(CBZ.cityCabinAboard && CBZ.cityCabinAboard()) && !P._aircraft && (P.pos.y || 0) < 60 && !CBZ.airports.some(function (a) { return hyp(a.x - P.pos.x, a.z - P.pos.z) < 700; })) back(); } if (cases && cases.m.visible) bags(null); return;
    }
    guards(ap); you(ap, dt); lamps(ap); if (!ap.busy && !ap.waitSeats) return;
    // somebody shoots, or is shot at: they are people again
    for (let i = L.length - 1; i >= 0; i--) { const t = L[i], p = t.p; if (p.dead) { drop(t, true); continue; } if (p.culled || !p.group || !p.group.parent) { drop(t, true); continue; } if (!calm(p)) { drop(t, true); if (p.alarmed > 1 || p.state === "flee") wait = Math.max(wait, 20); continue; } try { step(t, dt); } catch (e) { console.error("[airport life]", t.st, e); drop(t, true); } }
    if ((acc += dt) > 0.35) {
      acc = 0; if (wait > 0) wait -= 0.35; else { landed(ap); const full = L.filter(function (t) { return t.dep || t.loaf; }).length, idle = L.filter(function (t) { return t.loaf; }).length, hall = ap.toLocal(P.pos.x, P.pos.z).lz > ap.plan.zb;
        // (where you are there are more of them: in the hall by day, in the lounge behind the arches)
        if (idle < MOST * (hall ? 0.4 : 0.2) && full < MOST) loafs(ap, !(ap._filled && ap._fresh > (CBZ.now || 0) - 240000)) || loafs(ap, true);
        if (full < MOST) { if (full < MOST * 0.6 && !(ap._fresh > (CBZ.now || 0) - 240000 && ap._filled)) { if (!here(ap) && full > 3) { ap._filled = true; ap._fresh = CBZ.now || 0; } } else { ap._filled = true; ap._fresh = CBZ.now || 0; if (full - idle < MOST * 0.7) comes(ap); } } }
    }
    bags(ap);
  });

  CBZ.airportLife = { raise: raise, adopt: adopt, at: function () { return AP; }, held: box, giveBack: back, state: S,
    stats: function () { const by = {}; for (const t of L) by[t.st === "walk" ? "to " + t.then : t.st] = (by[t.st === "walk" ? "to " + t.then : t.st] || 0) + 1; return { at: AP ? AP.id : null, people: L.length, doing: by, guards: AP && AP._guards ? AP._guards.filter(function (q) { return q && q.ped; }).length : 0, alarm: S.alarm, raised: S.raised > 0, held: box() }; } };
})();
