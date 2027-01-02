/* ============================================================
   city/taxi.js — A CAB: he puts his arm up, it pulls in to the kerb, he gets in behind, says where to, is driven there by
   the rules of the road, pays, and gets out on the pavement. In Gang City and in Frontier.

   NOTHING HERE DRIVES, SEATS OR BUILDS ANYTHING ITSELF. The cab is the catalogue's own Metro Cab out of the ordinary
   traffic; it is driven by the route driver (city/vehicles.js, `_routeDrive`: lights, whoever is in front, people on the road),
   he gets in through city/boarding.js and sits by city/passengerseat.js, the man at the wheel is the one who was in it.
   What is here: which cab sees him, where it can stop, how softly, what it costs, and what is said.

   THE LAMP ON THE ROOF says whether it is free: it burns while nobody sits behind (city/carparts.js addTaxiSign has the two faces).

     CBZ.taxi.mine()                the cab he has to do with now, or null        .state()  { phase, dest, price }
     CBZ.taxi.hail()                the arm goes up                               .free(car)
     CBZ.taxi.to(x, z, label)       where to (while he sits in it)                .places()  two or three near by
     CBZ.taxi.call()                rung for (the phone)                          .sleep()
     CBZ.taxi.stopHere()   .pay()                                                 .fare(metres)

   In Frontier the streets are not roads to the city's planner (they bend: frontier/law.js streetWay), so the line is laid here
   out of the town's own streets, the highways between towns and the kerb of an airport.
   LOAD: after vehicles.js, assistant.js (cityKerbSpot), passengerseat.js, boarding.js; Frontier's part looks F up when it runs.
============================================================ */
(function () {
  "use strict";
  const C = window.CBZ; if (!C || !C.onUpdate || C.taxi) return;
  const g = C.game || (C.game = {}), hyp = Math.hypot, phone = C.deviceClass === "phone" || !!C.isMobileDevice;
  const T = C.taxi = {}, F = function () { return C.frontier && C.frontier.places ? C.frontier : null; }, H = function (a, b, s) { return C.hash01 ? C.hash01(a, b, s) : 0.5; };
  const P = function () { return C.player; }, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, wrap = function (a) { return Math.atan2(Math.sin(a), Math.cos(a)); };
  const safe = function (fn, d) { try { const v = fn(); return v === undefined ? d : v; } catch (e) { return d; } };
  const SEES = phone ? 80 : 95;          // how far off a driver sees an arm
  const SOFT = 1.7, GO = 2.3;            // he brakes and pulls away as one who has somebody in the back (m/s2)
  const PAST = 2.4;                      // a line ends this far beyond where he stands (the driver of it stops short of an end)
  const GAP = 0.28;                      // between his tyres and the kerb
  let S = null, clock = 0;

  // ---------------------------------------------------------------- what a cab is, and whether it is free
  const isCab = function (c) { return !!(c && c.model && c.model.livery === "taxi"); };
  const fine = function (c) { return isCab(c) && !c.dead && !c.player && !c._husk && c.pos && (C.cityCars || []).indexOf(c) >= 0; };
  const driverOf = function (c) {
    if (!c) return null; if (c.npcDriver && !c.npcDriver.dead) return c.npcDriver;
    const L = C.carOccupantsReal ? safe(function () { return C.carOccupantsReal(c, "driver"); }, []) : []; return L && L[0] && !L[0].dead ? L[0] : null;
  };
  const driven = function (c) { return !!(C.carNpcDriven && C.carNpcDriven(c)); };
  function free(c) {
    if (!fine(c) || !driven(c) || c._cabNo > clock || c.stolen || c.owned || c.abandoned || c.reckless || c.pullover || c.wreckT > 0 || c.roadRageTarget || (c._crash && c._crash.on) || (S && S.car === c && S.lit === false)) return false;
    const O = C.carSeats && C.carSeats.of && C.carSeats.of(c) ? C.carSeats.list(c) : null;
    if (O) for (let i = 0; i < O.length; i++) { const id = O[i].seatId || O[i].id; if (id && id !== "driver" && (O[i].occ || O[i].occupant || O[i].kind)) return false; }
    if (c.occ && c.occ.seats) for (let i = 0; i < c.occ.seats.length; i++) { const s = c.occ.seats[i]; if (s.slot !== "driver" && !s.gone) return false; }
    return true;
  }
  // the lamp, and the two small amber ones on either flank (carparts.js hangs both on the body)
  function look(c) {
    const v = c.group && c.group.userData && c.group.userData.carVisual || c.group; if (!v || !v.children || !v.children.length) return null;
    if (c._cabLook && c._cabLook.of === v && c._cabLook.n === v.children.length) return c._cabLook;
    const L = { of: v, n: v.children.length, lamp: null, l: null, r: null };
    v.traverse(function (o) { if (o.name === "cab_lamp") L.lamp = o; else if (o.name === "cab_blink_l") L.l = o; else if (o.name === "cab_blink_r") L.r = o; });
    return c._cabLook = L;
  }
  function lamp(c, on) { c._cabDark = !on; const L = look(c), M = C.cabLamp; if (L && L.lamp && M) { const m = on ? M.on : M.off; if (L.lamp.material !== m) L.lamp.material = m; } }
  function blink(c, side) { const L = look(c); if (!L) return; const on = side && (clock % 0.76) < 0.4; if (L.l) L.l.visible = !!(on && side > 0); if (L.r) L.r.visible = !!(on && side < 0); if (on !== c._cabTick) { c._cabTick = on; if (on && S && S.car === c && S.aboard && C.sfx) C.sfx("click", { volume: 0.12 }); } }

  // ---------------------------------------------------------------- money
  // four dollars when he gets in, and a dollar for every two hundred metres (a street is a third longer than a straight line)
  T.fare = function (m) { return 4 + Math.max(1, Math.round(m / 200)); };
  const far = function (x, z) { const c = S && S.car ? S.car.pos : P().pos; return hyp(c.x - x, c.z - z) * 1.3; };
  const spend = function (n) { if ((g.cash || 0) < n) return false; if (C.city && C.city.spend) return C.city.spend(n) !== false; g.cash -= n; return true; };

  // ---------------------------------------------------------------- where he can stop
  const standing = function (x, z, me) { const L = C.cityCars || []; for (let i = 0; i < L.length; i++) { const c = L[i]; if (c && c !== me && !c.dead && c.pos && Math.abs(c.pos.x - x) < 6 && Math.abs(c.pos.z - z) < 6 && Math.abs(c.v || 0) < 0.8 && hyp(c.pos.x - x, c.pos.z - z) < 5.6) return true; } return false; };
  const blocked = function (x, z, me) { return C.cityVehicleBlockedAt ? !!safe(function () { return C.cityVehicleBlockedAt(x, z, 1.0, me); }, false) : false; };
  function kerb(x, z, c, ahead) {
    const f = F(); if (f) return streetKerb(f, x, z, c, ahead);
    if (!C.cityKerbSpot) return null; const L = safe(function () { return C.cityKerbSpot(x, z, { ignore: c, reach: ahead ? 60 : 170, all: true }); }, null); if (!L || !L.length) return null;
    if (ahead) { const h = c.heading || 0, fx = Math.sin(h), fz = Math.cos(h); return L.find(function (s) { const a = (s.x - c.pos.x) * fx + (s.z - c.pos.z) * fz, b = Math.abs((s.x - c.pos.x) * fz - (s.z - c.pos.z) * fx); return a > 14 && a < 80 && b < 12 && Math.cos(s.heading - h) > 0.8; }) || null; }
    // the one that is cheapest to come to: his road there, and the walk from it
    let best = null, bs = 1e18; for (let i = 0; i < L.length && i < 3; i++) { if (L[i].score > L[0].score + 45) break; const len = c && C.cityRouteLength ? safe(function () { return C.cityRouteLength(c, L[i].x, L[i].z); }, null) : null, s = (len == null ? 900 + hyp(L[i].x - c.pos.x, L[i].z - c.pos.z) * 3 : len) + L[i].score * 4; if (s < bs) { bs = s; best = L[i]; best.len = len; } }
    return best;
  }

  // ================================================================ FRONTIER'S STREETS
  const right = function (u) { return [-u[1], u[0]]; };
  const townNear = function (f, x, z, r) { let b = -1, bd = r || 900; for (let i = 0; i < f.places.length; i++) { const d = hyp(f.places[i][1] - x, f.places[i][2] - z); if (d < bd && f.layoutOf && f.layoutOf(i)) { bd = d; b = i; } } return b; };
  // the nearest street or highway: the point on its middle, the way it runs, half its width
  function onto(f, x, z, max) {
    let b = null, bd = max || 90; const seg = function (ax, az, bx, bz, half, hw) { const dx = bx - ax, dz = bz - az, l = hyp(dx, dz); if (l < 1) return; const t = clamp(((x - ax) * dx + (z - az) * dz) / (l * l), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.max(0, hyp(px - x, pz - z) - half); if (d < bd) { bd = d; b = { x: px, z: pz, u: [dx / l, dz / l], half: half, hw: hw, d: d }; } };
    const t = townNear(f, x, z); if (t >= 0) { const L = f.layoutOf(t).lanes; for (let i = 0; i < L.length; i++) for (let k = 1; k < L[i].pts.length; k++) seg(L[i].pts[k - 1][0], L[i].pts[k - 1][1], L[i].pts[k][0], L[i].pts[k][1], L[i].half || 3.4, false); }
    const W = f.roadLegs ? f.roadLegs() : f.routes; for (let i = 0; i < W.length; i++) { const r = W[i]; seg(r[0], r[1], r[2], r[3], 11, true); }
    if (b) b.town = t; return b;
  }
  const latOf = function (q) { return q.hw ? 8.9 : Math.max(1.2, q.half - 0.95 - GAP); };
  // the airport's kerb, in the field's own metres: along it to the west, the pavement on his right
  const field = function (f, x, z) { const a = f.airportAt && f.airportAt(x, z, 6); if (!a) return null; const q = a.q, c = Math.cos(q.yaw), s = Math.sin(q.yaw), short = !!q.short, W = function (lx, lz) { return { x: q.x + lx * c + lz * s, z: q.z - lx * s + lz * c }; }; return { a: a, W: W, link: q.link, k: short ? 182.4 : 260.2, aisle: short ? 202 : 283.4, gate: short ? 214 : 318, mid: short ? -180 : 0, loop: !short && q.link < 30, h: Math.atan2(-c, s) }; };
  function streetKerb(f, x, z, c, ahead) {
    const A = !ahead && field(f, x, z);
    if (A) { for (let k = 0; k < 6; k++) { const lx = (A.loop ? A.mid + 4 : A.link - 12) + (A.loop ? k * 7 : -k * 7), p = A.W(lx, A.k); if (!standing(p.x, p.z, c)) return { x: p.x, z: p.z, heading: A.h, field: A, lx: lx }; } return null; }
    const h = c && c.heading || 0, fx = Math.sin(h), fz = Math.cos(h); if (ahead) { x = c.pos.x + fx * 30; z = c.pos.z + fz * 30; }
    const q = onto(f, x, z, ahead ? 14 : 130); if (!q) return null; const side = right(q.u), my = (x - q.x) * side[0] + (z - q.z) * side[1] >= 0 ? 1 : -1;
    for (const s of ahead ? [fx * q.u[0] + fz * q.u[1] >= 0 ? 1 : -1] : [my, -my]) for (const k of ahead ? [0, 7, 14, -7, 21] : [0, 6, -6, 12, -12, 20, -20, 30, -30]) {
      const u = [q.u[0] * s, q.u[1] * s], r = right(u), px = q.x + u[0] * k + r[0] * latOf(q), pz = q.z + u[1] * k + r[1] * latOf(q), w = onto(f, px, pz, 6); if (!w || Math.abs(w.u[0] * u[1] - w.u[1] * u[0]) > 0.2 || standing(px, pz, c) || blocked(px, pz, c) || blocked(px - u[0] * 6, pz - u[1] * 6, c)) continue;
      return { x: px, z: pz, heading: Math.atan2(u[0], u[1]), u: u, lat: latOf(q), hw: q.hw, town: q.town };
    }
    return null;
  }
  // from where he stands to there, as points on the right-hand side of the road
  function wayTo(f, ax, az, spot) {
    const out = [], add = function (L) { for (const p of L || []) { const l = out[out.length - 1]; if (!l || hyp(p.x - l.x, p.z - l.z) > 2.2) out.push({ x: p.x, z: p.z }); } }, from = field(f, ax, az), to = spot.field || null; let sx = ax, sz = az, ex = spot.x, ez = spot.z;
    add([{ x: ax, z: az }]);
    if (from && !(to && to.a === from.a)) { add([from.W(from.link + 5, from.k + 0.6), from.W(from.link - 3, from.aisle - 6), from.W(from.link - 3, from.gate)]); const e = from.W(from.link - 3, from.gate); sx = e.x; sz = e.z; }
    const gate = to && !(from && from.a === to.a) ? to.W(to.link + 3, to.gate) : null; if (gate) { ex = gate.x; ez = gate.z; }
    if (!(from && to && from.a === to.a)) {
      const a = townNear(f, sx, sz), b = townNear(f, ex, ez), at = function (i) { return f.places[i]; };
      if (a >= 0 && (a === b || hyp(at(a)[1] - ex, at(a)[2] - ez) < 860)) add((f.streetWay(a, sx, sz, ex, ez) || []).slice(1));
      else if (b >= 0 && hyp(at(b)[1] - sx, at(b)[2] - sz) < 860) add((f.streetWay(b, sx, sz, ex, ez) || []).slice(1));
      else {
        const hw = f.byHighway && f.byHighway({ x: sx, z: sz }, { x: ex, z: ez }); if (!hw || hw.length < 2) return null;
        const L = [], s = [0]; for (let i = 1; i < hw.length; i++) { const d = hyp(hw[i].x - hw[i - 1].x, hw[i].z - hw[i - 1].z), n = Math.max(1, Math.round(d / 40)); for (let k = i === 1 ? 0 : 1; k <= n; k++) L.push({ x: hw[i - 1].x + (hw[i].x - hw[i - 1].x) * k / n, z: hw[i - 1].z + (hw[i].z - hw[i - 1].z) * k / n }); }
        let i0 = 0, i1 = L.length - 1; if (a >= 0) while (i0 < L.length - 2 && hyp(L[i0 + 1].x - at(a)[1], L[i0 + 1].z - at(a)[2]) < 640) i0++; if (b >= 0) while (i1 > i0 + 1 && hyp(L[i1 - 1].x - at(b)[1], L[i1 - 1].z - at(b)[2]) < 640) i1--;
        if (a >= 0) add((f.streetWay(a, sx, sz, L[i0].x, L[i0].z) || []).slice(1)); const M = L.slice(i0, i1 + 1).filter(function (p, i, q) { return !i || i === q.length - 1 || Math.abs((q[i + 1].x - p.x) * (p.z - q[i - 1].z) - (q[i + 1].z - p.z) * (p.x - q[i - 1].x)) > 1; });
        if (M.length > 1) add(f.laneOf ? f.laneOf(M, 3.4) : M); if (b >= 0) add((f.streetWay(b, L[i1].x, L[i1].z, ex, ez) || []).slice(1));
      }
    }
    if (to) {
      const lz = to.k, L = to.loop ? [to.W(to.link + 3, to.aisle + 8), to.W(to.link + 10, to.aisle), to.W(144, to.aisle), to.W(152.6, to.aisle - 9), to.W(152.6, lz + 8), to.W(144, lz + 1)] : [to.W(to.link + 3, to.aisle), to.W(to.link + 2, lz + 7), to.W(to.link - 4, lz)];
      if (gate) { const K = tidy(out); out.length = 0; add(K); add(L); } const e = to.W(spot.lx - PAST, lz); add([to.W(spot.lx + 9, lz)]); add([e]); return out.length > 1 ? out : null;
    }
    // (what runs on past the place, or to its middle, is taken off; then over to the edge in good time and straight along it)
    const u = spot.u, r = right(u); if (out.length > 1) { const l = out[out.length - 1], k = Math.max(0, out.length - 4), m = out[k]; if ((l.x - m.x) * u[0] + (l.z - m.z) * u[1] < -4) { u[0] = -u[0]; u[1] = -u[1]; const nx = spot.x - r[0] * 2 * spot.lat, nz = spot.z - r[1] * 2 * spot.lat; spot.x = nx; spot.z = nz; spot.heading = Math.atan2(u[0], u[1]); } }
    const rr = right(u), al = function (p) { return (p.x - spot.x) * u[0] + (p.z - spot.z) * u[1]; }, lane = spot.hw ? 3.4 : Math.min(1.5, spot.lat), run = spot.hw ? 34 : 20;
    while (out.length > 1) { const p = out[out.length - 1]; if (hyp(p.x - spot.x, p.z - spot.z) < 60 && al(p) > -run - 6) out.pop(); else break; }
    if (al(out[0]) < -run - 8) add([{ x: spot.x - rr[0] * (spot.lat - lane) - u[0] * run, z: spot.z - rr[1] * (spot.lat - lane) - u[1] * run }]); add([{ x: spot.x - u[0] * 8, z: spot.z - u[1] * 8 }]); add([{ x: spot.x + u[0] * PAST, z: spot.z + u[1] * PAST }]);
    return tidy(out, 3);
  }
  // no hooks in it: where two pieces meet, or a street runs into another, a point may lie a little behind the last one
  function tidy(W, hold) {
    const L = W.slice(), t = function (Q, k) { const a = Q[k - 1], q = Q[k], b = Q[k + 1]; if (!a || !b) return 0; return Math.abs(Math.atan2((q.x - a.x) * (b.z - q.z) - (q.z - a.z) * (b.x - q.x), (q.x - a.x) * (b.x - q.x) + (q.z - a.z) * (b.z - q.z))); }, sum = function (Q, k) { let s = 0; for (let i = k - 3; i <= k + 3; i++) { const v = t(Q, i); s += v * v; } return s; };
    for (let n = 0; n < 40; n++) { let did = false;
      // (a corner given as two points, one on each street's lane: it is where the two lanes cross)
      for (let k = 1; k < L.length - 2 - (hold || 0); k++) { const a = L[k - 1], b = L[k], c = L[k + 1], d = L[k + 2]; if (hyp(c.x - b.x, c.z - b.z) > 13 || t(L, k) + t(L, k + 1) < 1.2) continue; const ux = b.x - a.x, uz = b.z - a.z, vx = d.x - c.x, vz = d.z - c.z, q = ux * vz - uz * vx, lu = hyp(ux, uz), lv = hyp(vx, vz); if (Math.abs(q) < 0.45 * lu * lv) continue; const e = ((c.x - a.x) * vz - (c.z - a.z) * vx) / q, X = { x: a.x + ux * e, z: a.z + uz * e }; if (e < 0.1 || (d.x - X.x) * vx + (d.z - X.z) * vz < 0 || hyp(X.x - b.x, X.z - b.z) > 13 || hyp(X.x - c.x, X.z - c.z) > 13) continue; const Q = L.slice(0, k).concat([X], L.slice(k + 2)); if (t(Q, k) > 2) continue; L.splice(k, 2, X); did = true; break; }
      if (did) continue;
      for (let k = 1; k < L.length - 1; k++) { const v = t(L, k); if (v < 1) continue; const a = hyp(L[k].x - L[k - 1].x, L[k].z - L[k - 1].z), b = hyp(L[k + 1].x - L[k].x, L[k + 1].z - L[k].z); if (v < 1.9 && Math.min(a, b) > 11) continue; let best = sum(L, k) - 0.05, bi = -1; for (const j of [k - 1, k, k + 1]) { if (j < 1 || j > L.length - 1 - (hold || 1)) continue; const pa = L[j - 1], pb = L[j + 1], dx = pb.x - pa.x, dz = pb.z - pa.z, u = clamp(((L[j].x - pa.x) * dx + (L[j].z - pa.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (hyp(pa.x + dx * u - L[j].x, pa.z + dz * u - L[j].z) > (v > 1.9 ? 11 : 4.5)) continue; const Q = L.slice(0, j).concat(L.slice(j + 1)), s = sum(Q, k); if (s < best) { best = s; bi = j; } } if (bi > 0) { L.splice(bi, 1); did = true; break; } } if (!did) break; }
    return L;
  }
  const bends = function (W) { return W.map(function (q, k) { const a = W[k - 1], b = W[k + 1]; if (!a || !b) return 0; const t = Math.abs(Math.atan2((q.x - a.x) * (b.z - q.z) - (q.z - a.z) * (b.x - q.x), (q.x - a.x) * (b.x - q.x) + (q.z - a.z) * (b.z - q.z))); return t > 0.6 ? 7.5 : 14; }); };

  // ================================================================ THE DRIVE
  // how fast at each metre of the line: the bend, the kind of street, and gently down to where he stops
  function ease(path, top, f) {
    const cap = path.caps(top, 3, 2.4, 1), n = path.n, end = path.len - PAST; let s0 = 0, v0 = 17; for (let i = 0; i < n; i++) { if (f) { const x = path.x[i], z = path.z[i]; if (i === 0 || path.s[i] - s0 > 7) { s0 = path.s[i]; const hw = f.roadGap(x, z) < 9; v0 = hw ? townNear(f, x, z, 170) >= 0 ? 11 : 17 : 8.5; } cap[i] = Math.min(cap[i], v0); } cap[i] = Math.min(cap[i], Math.sqrt(2 * SOFT * Math.max(0, end - path.s[i])) + 0.32); }
    if (f) for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] * cap[i + 1] + 2 * 2.2 * (path.s[i + 1] - path.s[i])));
    return cap;
  }
  function lay(c, path, top, f) {
    const RG = C.roadGraph, e = path.n - 1; c.road = null; c._routeDrive = null;
    const rd = C.cityRouteDrive(c, { mode: "goto", goalX: path.x[e], goalZ: path.z[e], topV: top, offRoadTopV: top, heed: true, pull: GO, brakeA: 7, stopDist: 0, allowOffRoad: true, dirty: false, s: 0, route: { P: path, capC: ease(path, top, f), kind: "road", calm: true, cab: true, tx: path.x[e], tz: path.z[e], at: C.now || 0, ver: 0 } });
    if (rd) { rd.s = RG.projectS(path, c.pos.x, c.pos.z, 0, Math.min(path.len, 30)); rd.dirty = false; } return rd;
  }
  function awake(c) { if (C.cityDispatchCar) safe(function () { C.cityDispatchCar(c); }); c.ai = true; c.abandoned = false; c._propParked = false; c.pullover = 0; c._parkX = c._parkZ = c._parkH = null; if (C.carSetBrake) C.carSetBrake(c, false); }
  // -> true when there is a way
  function send(s, spot) {
    const c = s.car, f = F(); if (!spot || !C.cityRouteDrive || !C.roadGraph) return false; awake(c); s.spot = spot; s.kerbed = false; s.still = 0; s.slant = s.turned = false;
    if (f) { const W = wayTo(f, c.pos.x, c.pos.z, spot); if (!W || W.length < 2) return false; const p = safe(function () { return C.roadGraph.path(W, bends(W), null); }, null); if (!p || !(p.len > 3)) return false; s.kerbed = true; s.len = p.len; return !!lay(c, p, 17, f); }
    c._routeDrive = null; const rd = C.cityRouteDrive(c, { mode: "goto", goalX: spot.x, goalZ: spot.z, topV: 13, offRoadTopV: 5.5, allowOffRoad: true, stopDist: 0, dirty: true, heed: true, pull: GO, brakeA: 7 }); s.len = spot.len || 0; return !!rd;
  }
  // Gang City: the planner brings him along his lane; the last stretch is his own, over to the kerb and straight along it
  function kerbIn(s) {
    const c = s.car, rd = c._routeDrive, RG = C.roadGraph, sp = s.spot; if (!rd || !rd.route || !RG) return;
    if (!rd.route.cab && rd.route.P) {
      // (he comes down the other side of the street: then he stops on that one, and does not finish across it)
      let q = rd.route.P; if (!s.turned && sp && q.len > 30 && Math.cos(RG.pathAt(q, q.len - 14).h - sp.heading) < 0.3) { s.turned = true; const h = RG.pathAt(q, q.len - 14).h, L = safe(function () { return C.cityKerbSpot(sp.x, sp.z, { ignore: c, reach: 60, all: true }); }, null) || [], k = L.filter(function (o) { return Math.cos(o.heading - h) > 0.8 && hyp(o.x - sp.x, o.z - sp.z) < 60; })[0]; if (k) { s.spot = k; rd.goalX = k.x; rd.goalZ = k.z; rd.route = null; rd.dirty = true; return; } }
      // (out of the kerb at a slant, as one does, and not square across the lane)
      const s0 = rd.s || 0; if (Math.abs(c.v || 0) < 3 && q.len - s0 > 45 && !s.slant) { s.slant = true; const e = RG.pathAt(q, s0 + 17), h = c.heading || 0, eh = e.h, ex = e.x, ez = e.z; if (Math.cos(eh - h) > 0.8 && (ex - c.pos.x) * Math.sin(h) + (ez - c.pos.z) * Math.cos(h) > 9) { const L = [{ x: c.pos.x, z: c.pos.z }, { x: c.pos.x + Math.sin(h) * 5, z: c.pos.z + Math.cos(h) * 5 }]; for (let d = s0 + 17; d < q.len; d += 4) { const o = RG.pathAt(q, d); L.push({ x: o.x, z: o.z }); } const o = RG.pathAt(q, q.len); L.push({ x: o.x, z: o.z }); const n = safe(function () { return RG.path(L, L.map(function (p, i) { return i === 1 || i === 2 ? 9 : 0; }), null); }, null); if (n && n.len > 20) { rd.route.P = q = n; rd.s = 0; rd.laid = true; } } }
      rd.route.cab = true; rd.route.calm = true; rd.route.capC = ease(q, rd.topV, null); if (!s.len) s.len = q.len;
    }
    if (s.kerbed || !sp) return; const fx = Math.sin(sp.heading), fz = Math.cos(sp.heading), al = (c.pos.x - sp.x) * fx + (c.pos.z - sp.z) * fz; if (al > -15 || al < -42) return; const cx = Math.sin(c.heading || 0), cz = Math.cos(c.heading || 0); if (cx * fx + cz * fz < 0.9 || Math.abs((c.pos.x - sp.x) * fz - (c.pos.z - sp.z) * fx) > 9) return;
    const lead = clamp((-al - 9) * 0.3, 2, 7), p = safe(function () { return RG.path([{ x: c.pos.x, z: c.pos.z }, { x: c.pos.x + cx * lead, z: c.pos.z + cz * lead }, { x: sp.x - fx * 8, z: sp.z - fz * 8 }, { x: sp.x + fx * PAST, z: sp.z + fz * PAST }], [0, 8, 9, 0], null); }, null);
    if (!p || !(p.len > 6)) return; s.kerbed = true; rd.route = { P: p, capC: ease(p, 11, null), kind: "road", calm: true, cab: true, tx: sp.x, tz: sp.z, at: C.now || 0, ver: 0 }; rd.goalX = sp.x; rd.goalZ = sp.z; rd.s = 0; rd.laid = true; rd.dirty = false; rd.passLat = 0; rd.passT = 0;
  }
  // -> true when he stands where he was to stand (or cannot get any nearer)
  function there(s, dt) {
    const c = s.car, rd = c._routeDrive, v = Math.abs(c.v || 0), d = hyp(c.pos.x - s.spot.x, c.pos.z - s.spot.z); kerbIn(s); s.still = v < 0.35 ? s.still + dt : 0;
    if (!rd) return v < 0.4; if ((d < 3.4 || rd.arrived && d < 14) && s.still > 0.12) return true; return d < 24 && s.still > 7;
  }
  function stand(c) { c._routeDrive = null; c.road = null; c.v = 0; c.vx = 0; c.vz = 0; if (C.carSetBrake) C.carSetBrake(c, true); }
  // which way his lamps go: out of the kerb, into it, and before he turns
  function signal(s) {
    const c = s.car, rd = c._routeDrive, RG = C.roadGraph, path = rd && rd.route && rd.route.P; if (!path) return 0; if (s.moved < 14) return s.out ? 1 : 0; const rem = path.len - (rd.s || 0); if (s.kerbed && rem < 36) return -1;
    const h = RG.pathAt(path, Math.min(path.len, rd.s + 24)).h, a = wrap(h - (c.heading || 0)); return a > 0.55 ? 1 : a < -0.55 ? -1 : 0;
  }

  // ================================================================ WHAT IS SAID
  const say = function (t, s) { const p = S && driverOf(S.car); if (p && C.citySay) { S.talk = 2.6; return C.citySay(p, t, null, { secs: s || 2.8, ear: 26 }); } return false; };
  const pick = function (L, k) { return L[Math.floor(H(Math.round(clock), k, 0x7a1) * L.length) % L.length]; };

  // ---------------------------------------------------------------- places: his own door, the airport, whatever else has a name near by
  let PL = null, plAt = -99;
  function all() {
    if (PL && clock - plAt < 20) return PL; plAt = clock; const o = [], f = F(), add = function (x, z, label, w) { if (isFinite(x) && isFinite(z) && label) o.push({ x: x, z: z, label: String(label), w: w || 0 }); };
    if (f) { for (const a of f.airports || []) { const A = field(f, a.rect.minX / 2 + a.rect.maxX / 2, a.rect.minZ / 2 + a.rect.maxZ / 2), p = A && A.W(A.mid, A.k); if (p) add(p.x, p.z, "Airport", 1); } const D = safe(function () { return f.destinations(); }, []) || []; for (const d of D) if (/town|motel|home|landmark/.test(d.kind || "")) add(d.x, d.z, d.label, d.kind === "home" ? 3 : d.kind === "town" ? 0.5 : 0); }
    else {
      for (const a of C.airports || []) { const p = a.toWorld(0, a.kerbZ); add(p.x, p.z, a.name.replace(/ (International|Regional)? ?Airport$/, "") + " Airport", 1); }
      const Lt = C.city && C.city.arena && C.city.arena.lots || [], best = {}, me = P().pos, ME = safe(function () { return C.cityZillow && C.cityZillow.ownedLots ? C.cityZillow.ownedLots() : null; }, null) || [];
      for (const l of Lt) { const b = l && l.building; if (!b || l.demolished || !b.door || !b.name) continue; const mine = ME.indexOf(l) >= 0, k = mine ? "home" + b.name : b.kind; if (!mine && !/hospital|casino|police|bank|hotel|motel|club|mall|stadium|government|capitol|carlot|gunstore|clinic/.test(k || "")) continue; const d = hyp(b.door.x - me.x, b.door.z - me.z); if (d < 190) continue; if (!best[k] || d < best[k].d) best[k] = { d: d, x: b.door.x, z: b.door.z, n: mine ? "Home" : b.name, w: mine ? 3 : /hospital|casino|police/.test(k) ? 0.6 : 0 }; }
      for (const k in best) add(best[k].x, best[k].z, best[k].n, best[k].w);
      const pc = C.cityPrecinct && safe(C.cityPrecinct, null); if (pc && isFinite(pc.x)) add(pc.x, pc.z, "Police", 0.4);
    }
    return PL = o;
  }
  T.places = function () {
    const me = (S && S.car || P()).pos, L = all().map(function (p) { const d = hyp(p.x - me.x, p.z - me.z); return { p: p, d: d, s: p.w * 700 - d }; }).filter(function (q) { return q.d > 170 && q.d < 4200; }).sort(function (a, b) { return b.s - a.s; }), o = [], W = C.fullMap && C.fullMap.waypoint ? safe(function () { return C.fullMap.waypoint("city"); }, null) : null;
    if (W && hyp(W.x - me.x, W.z - me.z) > 90) o.push({ x: W.x, z: W.z, label: W.label && !/^waypoint/i.test(W.label) ? W.label : "My mark" });
    for (const q of L) { if (o.length >= 2) break; if (!o.some(function (r) { return r.label === q.p.label || hyp(r.x - q.p.x, r.z - q.p.z) < 120; })) o.push(q.p); }
    return o.map(function (p) { return { x: p.x, z: p.z, label: p.label, price: T.fare(hyp(p.x - me.x, p.z - me.z) * 1.3) }; });
  };

  // ================================================================ BEFORE HE GETS IN
  // the road he stands beside
  function byRoad() { const p = P().pos, f = F(); if (f) { if (field(f, p.x, p.z)) return true; const q = onto(f, p.x, p.z, 7); return !!q; } return !!(C.roadSegmentAt && C.roadSegmentAt(p.x, p.z, 9)); }
  function nearest(r, pred) { const L = C.cityCars || [], p = P().pos; let b = null, bd = r; for (let i = 0; i < L.length; i++) { const c = L[i]; if (!isCab(c) || !c.pos) continue; const d = hyp(c.pos.x - p.x, c.pos.z - p.z); if (d < bd && Math.abs((c.pos.y || 0) - (p.y || 0)) < 4 && pred(c, d)) { bd = d; b = c; } } return b; }
  const onFoot = function () { const p = P(); return !!(p && !p.dead && !p.driving && !p._aircraft && !p._doorArc && g.state === "playing" && g.mode === "city" && !p.sitting && !p._sit && !C.cityMenuOpen); };
  const gun = function () { return !!(C.cityHasGun && C.cityHasGun()); };
  let CANDS = null, candAt = -1;
  function comes() {                                                                              // the cab that would see him now (looked for four times a second)
    if (clock - candAt < 0.25) return CANDS; candAt = clock; CANDS = null; if (!onFoot() || (S && S.phase !== "owe") || gun() || (g.wanted | 0) > 1) return null; const p = P().pos; if (p.y > 40 || !byRoad()) return null;
    return CANDS = nearest(SEES, function (c, d) { return d > 5 && free(c) && !c.turning; });
  }
  T.hail = function () {
    const c = comes() || nearest(SEES, function (q) { return free(q); }); if (!c || S && S.phase !== "owe") return false; arm = 2.6; const p = P().pos;
    const s = begin(c), spot = kerb(p.x, p.z, c);
    if (!spot || hyp(spot.x - p.x, spot.z - p.z) > 45 || !send(s, spot)) { if (C.city && C.city.note) C.city.note("I can't stop here.", 1.8); return false; }
    if (S) letGo(true); S = s; take(c); return true;
  };
  // rung for: one that is about comes, or one from round the corner
  T.call = function () {
    const p = P().pos, f = F(), no = function () { return false; }; if (S && S.phase !== "owe" || !onFoot()) return false; let c = nearest(320, function (q) { return free(q); });
    if (!c && f) { const t = townNear(f, p.x, p.z, 620), N = t >= 0 ? f.streetNodes(t) : []; for (let k = 0; k < 40 && !c && N.length; k++) { const e = N[Math.floor(H(Math.round(clock), k, 0x3c5) * N.length)], d = hyp(e[0] - p.x, e[1] - p.z); if (d < 110 || d > 380 || !unseen(e[0], e[1]) || standing(e[0], e[1])) continue; const W = f.streetWay(t, e[0], e[1], p.x, p.z); if (W && W.length > 4) c = make(W[1].x, W[1].z, Math.atan2(W[2].x - W[1].x, W[2].z - W[1].z)); } }
    else if (!c && C.roadPick) { const q = safe(function () { return C.roadPick({ near: { x: p.x, z: p.z }, minDist: 110, maxDist: 260, unseen: true, spacing: 9, tries: 30 }); }, null); if (q) { c = make(q.x, q.z, q.heading); if (c && C.roadPlace) C.roadPlace(c, q); } }
    if (!c) return no(); const spot = kerb(p.x, p.z, c), s = begin(c); if (!spot || hyp(spot.x - p.x, spot.z - p.z) > 140 || !send(s, spot)) { if (OWN.every(function (o) { return o.car !== c; })) c._persist = false; return no(); } if (S) letGo(true); S = s; take(c); s.rung = true; s.at = { x: spot.x, z: spot.z }; return true;
  };
  const begin = function (c) { const p = P().pos; return { car: c, phase: "come", t: 0, moved: 0, out: false, lit: true, aboard: false, price: 0, paid: false, run: 0, at: { x: p.x, z: p.z }, was: { persist: c._persist, baseV: c.baseV } }; };
  const take = function (c) { c._persist = true; c._cab = S; c.onStopAsked = stopAsked; };
  // a long way, and nobody is after him: he shuts his eyes and is nearly there (frontier/coach.js has the dark for it)
  const rest = function () { const f = F(), rd = S && S.car._routeDrive, p = rd && rd.route && rd.route.P; return !!(f && f.coach && f.coach.veil && S.phase === "ride" && S.t > 3 && p && p.len - (rd.s || 0) > 700 && (g.wanted | 0) < 1); };
  T.sleep = function () {
    if (!S || !S.aboard || S.asleep || !rest()) return false; const s = S; s.asleep = true;
    C.frontier.coach.veil(function () { s.asleep = false; if (S !== s || !s.aboard) return; const c = s.car, rd = c._routeDrive, p = rd && rd.route && rd.route.P; if (!p) return; const to = Math.max(rd.s || 0, p.len - 230), q = C.roadGraph.pathAt(p, to), y = C.cityGroundHeightAt ? safe(function () { return C.cityGroundHeightAt(q.x, q.z); }, 0) || 0 : 0; if (C.advanceClock) C.advanceClock((to - rd.s) / 14 / 120 / 24); s.run += to - rd.s; rd.s = to; c.pos.x = q.x; c.pos.z = q.z; c.pos.y = y; c.heading = q.h; c.v = 7; c.vx = Math.sin(q.h) * 7; c.vz = Math.cos(q.h) * 7; if (c.group) { c.group.position.set(q.x, y, q.z); c.group.rotation.set(0, q.h, 0); } P().pos.x = q.x; P().pos.z = q.z; say("Hey, wake up. We're almost there.", 3.5); }, 1500); return true;
  };
  function enter(c) {                                                                             // by the back door on the pavement's side, or the one he stands at
    const p = P().pos, h = c.heading || 0, left = (p.x - c.pos.x) * Math.cos(h) - (p.z - c.pos.z) * Math.sin(h) > 0.4, seat = left ? "rearL" : "rearR", o = C.carSeats && C.carSeats.occupant(c, seat); if (S && S.car === c) { S.lit = true; }
    return !!(C.cityEnterVehicle && C.cityEnterVehicle(c, { seat: o ? left ? "rearR" : "rearL" : seat }));
  }
  T.enter = function () { const c = atDoor(); return c ? enter(c) : false; };
  function atDoor() { if (!onFoot() || gun()) return null; const p = P().pos; return nearest(5, function (c) { if (Math.abs(c.v || 0) > 0.6 || !free(c)) return false; const h = c.heading || 0, x = (p.x - c.pos.x) * Math.cos(h) - (p.z - c.pos.z) * Math.sin(h), z = (p.x - c.pos.x) * Math.sin(h) + (p.z - c.pos.z) * Math.cos(h); return Math.abs(x) < 3.3 && z > -3 && z < 1.6; }); }

  // ================================================================ IN IT
  T.mine = function () { return S ? S.car : null; };
  T.free = free;
  T.state = function () { return S ? { phase: S.phase, dest: S.dest || null, price: S.price, paid: S.paid, aboard: S.aboard, meter: meter(), still: S.still } : null; };
  const meter = function () { return S ? S.dest ? Math.min(S.price, Math.max(4, Math.round(4 + (S.price - 4) * clamp(S.run / Math.max(60, S.len || 1), 0, 1)))) : 4 : 0; };
  T.meter = meter;
  T.to = function (x, z, label) {
    if (!S || !S.aboard || S.paid && S.phase !== "in") return false; const price = T.fare(far(x, z)); if ((g.cash || 0) < price) { say("That'd be $" + price + ", and you don't have it.", 3); return false; }
    const spot = kerb(x, z, S.car); S.dest = { x: x, z: z, label: label || "" }; S.price = price; S.paid = false; S.run = 0; S.moved = 0; S.out = true; S.len = 0;
    if (!spot || !send(S, spot)) { S.dest = null; S.price = 0; say("I can't drive there.", 3); return false; }
    stand2(); S.phase = "off"; S.t = 0; say(label ? pick([label + ". Right.", label + ". Fine.", "Sure thing. " + label + "."], 3) : pick(["Right.", "Okay. Tell me when we're close."], 4), 2.4); return true;
  };
  // (the line is laid; he looks over his shoulder first)
  function stand2() { const rd = S.car._routeDrive; S.held = rd; S.car._routeDrive = null; S.car.v = 0; }
  T.map = function () {
    const M = C.fullMap; if (!M || !M.pick || !S || !S.aboard) return false;
    return !!M.pick({ title: "WHERE TO", confirm: "Go", tone: "go", ask: "Where to?", rings: [], labelAt: function (x, z) { let b = null, bd = 130; for (const p of all()) { const d = hyp(p.x - x, p.z - z); if (d < bd) { bd = d; b = p; } } return (b ? b.label + "  " : "") + "$" + T.fare(far(x, z)); }, onPick: function (x, z) { let b = null, bd = 130; for (const p of all()) { const d = hyp(p.x - x, p.z - z); if (d < bd) { bd = d; b = p; } } T.to(b ? b.x : x, b ? b.z : z, b ? b.label : ""); } });
  };
  function stopAsked() { T.stopHere(); }
  T.stopHere = function () {
    if (!S || !S.aboard || !/ride|off/.test(S.phase)) return false; if (S.phase === "off") { S.held = null; S.price = 4; S.phase = "there"; S.t = 0; return true; }
    const c = S.car, spot = kerb(c.pos.x + Math.sin(c.heading) * 34, c.pos.z + Math.cos(c.heading) * 34, c, true); S.early = true; const m = meter(); if (spot && send(S, spot)) { S.price = m; S.len = 1; S.phase = "last"; say("Here? Okay.", 2); } else { S.price = m; S.phase = "last"; S.spot = { x: c.pos.x + Math.sin(c.heading) * 12, z: c.pos.z + Math.cos(c.heading) * 12 }; if (c._routeDrive && c._routeDrive.route) { const r = c._routeDrive, q = r.route.P, e = Math.min(q.len, r.s + Math.max(9, c.v * c.v / (2 * 2.6))); for (let i = 0; i < q.n; i++) r.route.capC[i] = Math.min(r.route.capC[i], q.s[i] >= e ? 0 : Math.sqrt(2 * 2.6 * (e - q.s[i])) + 0.2); } S.hard = true; }
    return true;
  };
  T.pay = function () {
    if (!S || S.paid || !(S.price > 0)) return false; const n = Math.min(S.price, Math.floor(g.cash || 0)); if (n > 0 && !spend(n)) return false; S.paid = true; if (C.sfx) C.sfx("coin"); if (S.phase === "owe") calm(); 
    say(n < S.price ? n > 0 ? "That's not enough. Get out." : "You don't have any money? Get out of my cab!" : pick(["Thanks. Have a good one.", "Thank you! Take care.", "Thanks, I appreciate it."], 5), 2.6); S.t = 0; return true;
  };

  // ---------------------------------------------------------------- he gets out and has not paid
  function owed() {
    const c = S.car, d = driverOf(c); S.phase = "owe"; S.t = 0; S.lit = false; S.man = d; stand(c); c._cabNo = clock + 400;      /* (this one does not take him again today) */ if (!d) { letGo(); return; }
    if (gun()) { say("Keep it! Keep the money!", 2); S.kind = "flee"; return; }
    say("Hey! You owe me $" + S.price + "!", 3); if (C.sfxAt) C.sfxAt("horn", c.pos.x, c.pos.z, {}); const r = H(Math.round(c.pos.x), Math.round(c.pos.z), 0x5e1); S.kind = r < 0.45 ? "comes" : r < 0.8 ? "police" : "curses";
  }
  function calm() { const d = S && S.man; if (d) { d.rage = null; d.mem = null; if (d.state === "fight") d.state = "walk"; d.fear = 0; } S.kind = "paid"; S.t = 0; }
  function oweStep(dt) {
    const c = S.car, d = S.man, p = P().pos; if (!d || d.dead || d.ko > 0) { letGo(); return; }
    if (S.kind === "flee") { if (S.t > 0.4) { c.reckless = true; letGo(); } return; }
    if (S.kind === "paid") { back(dt); return; }
    if (S.t > 1.1 && !S.down && S.kind !== "curses") { S.down = true; if (C.carOccupantStepOut) safe(function () { C.carOccupantStepOut(c, d, { state: "idle", stumble: false }); }); c.ai = true; d._occReturn = c; }
    if (S.kind === "comes" && S.down && S.t > 2.6 && !S.hit) { d.controlled = true; const L = hyp(p.x - d.pos.x, p.z - d.pos.z); if (L > 45 || S.t > 22) { S.kind = "paid"; S.t = 0; if (L < 60) say("I know what you look like!", 2.6); return; } if (S.t > 6.5 && L < 12) { S.hit = true; d.moveOrder = null; d.controlled = false; d.mem = C.city && C.city.playerActor || P(); d.rage = d.mem; d.state = "fight"; d.alarmed = 8; if (C.city) say("You're not going anywhere until you pay me!", 2.6); } else d.moveOrder = { x: p.x, z: p.z, speed: 3.4, stop: 1.4 }; if (S.t > 4 && !S.again) { S.again = true; say("My money!", 2); } }
    if (S.kind === "comes" && S.hit && (S.t > 40 || hyp(p.x - d.pos.x, p.z - d.pos.z) > 50)) { calm(); return; }
    if (S.kind === "police" && S.t > 3.4 && !S.told) { S.told = true; say("Police! This guy didn't pay me!", 3); if (C.cityCrime) C.cityCrime(14, { type: "theft", x: d.pos.x, z: d.pos.z, victim: d }); }
    if (S.kind === "police" && S.t > 9) { S.kind = "paid"; S.t = 0; } if (S.kind === "curses" && S.t > 4.5) letGo();
  }
  // he goes back to his cab, gets in and drives off
  function back(dt) {
    const c = S.car, d = S.man; if (!S.down) { if (S.t > 1.2) letGo(); return; } if (S.t > 40 || !fine(c)) { letGo(); return; }
    if (d._cbzSeat && d._cbzSeat.veh === c || d._occCar === c && d.inCar === c) { c.npcDriver = d; d.inCar = c; if (S.sat == null) S.sat = S.t; if (S.t - S.sat > 0.8) letGo(); return; } if (S.going) return; d.controlled = true; const h = c.heading || 0, x = c.pos.x + Math.cos(h) * 1.9 + Math.sin(h) * 0.3, z = c.pos.z - Math.sin(h) * 1.9 + Math.cos(h) * 0.3; d.moveOrder = { x: x, z: z, speed: 1.7, stop: 0.5 };
    if (hyp(d.pos.x - x, d.pos.z - z) < 1.6) { S.going = true; d.moveOrder = null; const sit = function () { if (S && S.man === d && C.carOccupancySeat) safe(function () { C.carOccupancySeat(c, "driver", d, {}); }); }; if (!(C.boardingBoard && C.boardingBoard(d, c, "driver", sit))) sit(); }
  }

  // ================================================================ AND AFTER: back into the traffic
  function letGo(quiet) {
    const s = S; S = null; if (!s) return; const c = s.car; c._cab = null; if (c.onStopAsked === stopAsked) c.onStopAsked = null; if (!fine(c)) return; blink(c, 0); if (!s.was.persist) c._persist = false; if (!driven(c)) { c._routeDrive = null; return; } awake(c);
    if (F() && !(c.road && c.road.district)) { c._persist = true; cruise(c); return; } if (C.cityClearRouteDrive) safe(function () { C.cityClearRouteDrive(c, true); });
  }

  // ---------------------------------------------------------------- once a frame
  function step(dt) {
    const p = P(), c = S.car; S.t += dt; if (!fine(c) || !S.phase) { S.car && blink(c, 0); S = null; return; } const aboard = p.driving && p._vehicle === c, v = Math.abs(c.v || 0); if (v > 0.2) { S.moved += v * dt; S.run += v * dt; }
    if (S.phase === "owe") { oweStep(dt); return; }
    if (!driven(c)) { if (S.aboard || S.t > 1) { letGo(true); } return; }
    if (aboard && !S.aboard) { S.aboard = true; S.lit = false; S.phase = "in"; S.t = 0; S.price = 0; S.paid = false; S.dest = null; stand(c); S.ask = 0; }
    if (S.aboard && !aboard) { S.aboard = false; if (S.paid || !(S.price > 0)) { S.phase = "gone"; S.t = 0; S.lit = false; } else owed(); return; }
    blink(c, signal(S));
    if (S.phase === "come") {
      if (there(S, dt)) { stand(c); S.phase = "wait"; S.t = 0; return; }
      const d = hyp(p.pos.x - S.at.x, p.pos.z - S.at.z); if (d > (S.rung ? 150 : 26) && S.t > 2) { S.at = { x: p.pos.x, z: p.pos.z }; const k = (S.moves = (S.moves || 0) + 1) < 4 && kerb(p.pos.x, p.pos.z, c); if (!k || hyp(k.x - p.pos.x, k.z - p.pos.z) > 45 || !send(S, k)) { letGo(); return; } }
      if (S.t > (S.rung ? 150 : 75) || gun() || p.dead) letGo(); return;
    }
    if (S.phase === "wait") { const d = hyp(p.pos.x - c.pos.x, p.pos.z - c.pos.z); if (p._doorArc || C.moves && C.moves.busy && C.moves.busy(p)) { S.t = Math.min(S.t, 20); return; } if (d > (S.rung ? 150 : 22) || S.t > (S.rung ? 90 : 28) || gun() || p.dead) { if (d < 30 && S.t > 28) say("Well then.", 1.6); S.out = true; letGo(); } return; }
    if (S.phase === "in") { if (S.ask === 0 && S.t > 1.3) { S.ask = 1; say(pick(["Where to?", "Hi. Where are you going?", "Where to?"], 1), 3); } if (S.ask === 1 && S.t > 22) { S.ask = 2; say("I need an address, man.", 3.5); } return; }
    if (S.phase === "off") { c.v = 0; if (S.t > 1.5 && S.held) { awake(c); c._routeDrive = S.held; S.held = null; S.phase = "ride"; S.t = 0; S.run = 0; S.moved = 0; S.still = 0; } return; }
    if (S.phase === "ride" || S.phase === "last") {
      if (gun() && !S.scared && S.t > 1) { S.scared = true; say("Okay! Okay! I'm driving!", 3); }
      const rd = c._routeDrive; if (!rd) { if (v < 0.4 && !send(S, S.spot && S.kerbed ? S.spot : kerb(S.dest.x, S.dest.z, c))) { S.phase = "there"; S.t = 0; } return; }
      if (S.hard ? v < 0.3 : there(S, dt)) { stand(c); S.hard = false; S.phase = "there"; S.t = 0; S.lit = false; return; }
      // (stuck for good: he says so, and that is as far as it goes)
      if (S.still > 40 && !S.stuck) { S.stuck = true; say("We're not going anywhere in this. Sorry. You might as well walk.", 3.5); S.price = meter(); stand(c); S.phase = "there"; S.t = 0; } return;
    }
    if (S.phase === "there") { if (!S.asked && S.t > 0.7) { S.asked = true; if (!S.paid) say(S.dest && S.dest.label && !S.early ? "Here we are. $" + S.price + "." : "That's $" + S.price + ".", 3.5); } return; }
    if (S.phase === "gone" && S.t > 1.7 && hyp(p.pos.x - c.pos.x, p.pos.z - c.pos.z) > 1.7) letGo();
  }

  // ---------------------------------------------------------------- his head: the mirror, over his shoulder, to whoever stands at the kerb; and the arm at the kerb
  let arm = 0, armW = 0;
  C.onUpdate(49.4, function (dt) {
    if (S) { const d = driverOf(S.car), ch = d && d.char, N = ch && ch.neck; if (N && !(S.phase === "owe" && S.down)) {
      S.talk = Math.max(0, (S.talk || 0) - dt); S.eye = (S.eye || 0) + dt; let y = 0, x = 0; const mir = S.aboard && (S.talk > 0 || (S.eye % 6.3) < 0.9);
      if (S.phase === "wait" || S.phase === "come" && hyp(S.car.pos.x - P().pos.x, S.car.pos.z - P().pos.z) < 26) { const h = S.car.heading || 0, a = wrap(Math.atan2(P().pos.x - S.car.pos.x, P().pos.z - S.car.pos.z) - h); y = clamp(a, -1.05, 1.05); }
      else if (S.phase === "in" && S.t < 5 || S.phase === "there" && !S.paid && S.talk > 0) { y = -0.95; x = 0.05; } else if (S.phase === "off") y = 0.95; else if (mir) { y = -0.5; x = -0.16; } else if (S.phase === "ride") y = 0.05 * Math.sin(S.eye * 0.7);
      S.ny = (S.ny || 0) + (y - (S.ny || 0)) * Math.min(1, dt * 7); S.nx = (S.nx || 0) + (x - (S.nx || 0)) * Math.min(1, dt * 7); N.rotation.y = S.ny; N.rotation.x = S.nx; } }
    if (arm > 0) arm -= dt; const up = arm > 0 && P() && !P().driving && !P().dead && !P()._doorArc, k = Math.min(1, dt * 7); armW += ((up ? 1 : 0) - armW) * k; if (armW < 0.01) { armW = 0; return; } const ch = C.playerChar, R = ch && ch.parts && ch.parts.ra; if (!R) return;
    const sw = Math.sin(clock * 5) * 0.07; R.rotation.x += (-2.72 - R.rotation.x) * armW; R.rotation.z += (-0.16 + sw - R.rotation.z) * armW; if (R.userData && R.userData.lower) { const e = R.userData.lower; e.rotation.x += (-0.22 - e.rotation.x) * armW; }
  });

  // ================================================================ THE CABS OF FRONTIER'S STREETS, AND THOSE THAT WAIT AT AN AIRPORT
  const OWN = [];                                                                                 // { car, town }
  function cruise(c) { const f = F(); if (!f) return; const t = townNear(f, c.pos.x, c.pos.z), N = t >= 0 && f.streetNodes(t); let o = OWN.find(function (q) { return q.car === c; }); if (!o) { o = { car: c, n: Math.round(c.pos.x) & 255 }; OWN.push(o); } o.town = t; o.rank = false; o.still = 0; if (!N || !N.length) return;
    for (let k = 0; k < 5; k++) { const e = N[Math.floor(H(o.n++, t, 0x3c1) * N.length)]; if (hyp(e[0] - c.pos.x, e[1] - c.pos.z) < 90 || hyp(e[0] - f.places[t][1], e[1] - f.places[t][2]) > 420) continue; const W = f.streetWay(t, c.pos.x, c.pos.z, e[0], e[1]); if (!W || W.length < 4) continue; awake(c); const p = safe(function () { return C.roadGraph.path(W, bends(W), null); }, null); if (p && p.len > 40) { lay(c, p, 12, f); return; } } }
  const unseen = function (x, z) { return !C.leave || !C.leave.unseen || C.leave.unseen({ x: x, y: 1, z: z }); };
  function make(x, z, h) {
    const m = C.cityEcon && C.cityEcon.carByName && C.cityEcon.carByName("Metro Cab"); if (!m || m.livery !== "taxi" || !C.cityMakeCar) return null; const c = safe(function () { return C.cityMakeCar(x, z, h, false, m, 0.15); }, null); if (!c || !c.pos) return null;
    if ("y" in c.pos) c.pos.y = C.cityGroundHeightAt ? safe(function () { return C.cityGroundHeightAt(x, z); }, 0) || 0 : 0; c.heading = h; if (c.group) { c.group.position.set(x, c.pos.y, z); c.group.rotation.y = h; } c.v = 0; c.baseV = 10; c.reckless = false; c._persist = true; if (c.occ) c.occ.seats.forEach(function (s) { if (s.slot !== "driver") { s.gone = true; if (s.blob) s.blob.visible = false; if (C.carSeats) C.carSeats.release(c, s.slot); } }); return c;
  }
  const drop = function (o) { const i = OWN.indexOf(o); if (i >= 0) OWN.splice(i, 1); if (fine(o.car) && !(S && S.car === o.car) && !(P()._vehicle === o.car)) { if (C.carOccupancyClear) safe(function () { C.carOccupancyClear(o.car); }); if (C.cityScrapCar) C.cityScrapCar(o.car); } };
  /* ---- SOMEBODY ELSE'S CAB: it brings a traveller to the airport he is at, stops at the kerb, he pays and gets out by the
     pavement's door, and the cab waits in the rank or drives on. One at a time, and only one that he does not see begin. */
  let B = null, bringAt = 14;
  function bring(dt) {
    const A = C.airportLife && C.airportLife.at && C.airportLife.at(), p = P().pos; if (!B) {
      if (!A || (bringAt -= dt) > 0 || !C.cityPostNpc || !C.carOccupancySeat || (g.wanted | 0) > 1) return; bringAt = 6; const f = F(); let from = null, spot = null;
      if (f) { const a = (f.airports || []).find(function (q) { return q.id === A.id; }), D = a && field(f, a.rect.minX / 2 + a.rect.maxX / 2, a.rect.minZ / 2 + a.rect.maxZ / 2), k = D && D.W(D.mid, D.k); if (!D || hyp(k.x - p.x, k.z - p.z) > 130) return; spot = streetKerb(f, k.x, k.z, null); for (const far of [110, 160, 220]) { const q = D.W(D.link + 3.4, D.gate + far), o = onto(f, q.x, q.z, 8); if (o && unseen(q.x, q.z) && !standing(q.x, q.z)) { const e = D.W(D.link + 3.4, D.gate); from = { x: q.x, z: q.z, h: Math.atan2(e.x - q.x, e.z - q.z) }; break; } } }
      else { const k = A.toWorld(0, A.kerbZ); if (hyp(k.x - p.x, k.z - p.z) > 130 || !C.cityKerbSpot || !C.roadPick) return; const q = safe(function () { return C.roadPick({ near: { x: k.x, z: k.z }, minDist: 110, maxDist: 280, unseen: true, spacing: 9, tries: 24 }); }, null); if (q && q.road.district !== "highway") from = { x: q.x, z: q.z, h: q.heading }; spot = safe(function () { return C.cityKerbSpot(k.x, k.z, { reach: 45 }); }, null); if (spot && hyp(spot.x - k.x, spot.z - k.z) > 70) spot = null; }
      if (!from || !spot) return; const c = make(from.x, from.z, from.h); if (!c) return; B = { car: c, ap: A, spot: spot, t: 0, ph: "seat" }; bringAt = 30 + H(Math.round(clock), 3, 0x3c9) * 35; return;
    }
    const c = B.car; B.t += dt; if (!fine(c) || !driven(c) && B.t > 3) { if (fine(c)) c._persist = false; B = null; return; }
    if (B.ph === "seat") { if (!c._occFrame && B.t < 6) return; if (c._occFrame) { const m = C.cityPostNpc(c.pos.x, c.pos.z, { src: "airport", kind: "civilian", archetype: H(Math.round(c.pos.x), 1, 0x3ca) < 0.4 ? "professional" : "tourist", aggr: 0.06, wealth: 0.6, controlled: true, allowVisibleSpawn: true }); if (m && C.carOccupancySeat(c, "rearR", m, { armed: false })) B.man = m; else if (m && C.cityUnpostNpc) C.cityUnpostNpc(m); } if (!send(B, B.spot)) { drop({ car: c }); B = null; return; } B.moved = 40; B.ph = "comes"; B.t = 0; return; }
    if (B.ph === "comes") { const v = Math.abs(c.v || 0); blink(c, signal(B)); if (there(B, dt)) { stand(c); B.ph = "pays"; B.t = 0; } else if (B.t > 110 || v < 0.3 && B.still > 30) { onward(c); B = null; } return; }
    if (B.ph === "pays") { if (B.t < 2.6) return; if (B.man && !B.man.dead && C.carOccupantStepOut) safe(function () { C.carOccupantStepOut(c, B.man, { state: "idle", stumble: false }); }); B.ph = "out"; B.t = 0; return; }
    if (B.ph === "out") { const m = B.man; if (m && !m.dead && (m._cbzArc || m.inCar === c || m._npcAttached) && B.t < 6) return; if (m && !m.dead && !m.rage && m.state !== "flee" && !(C.airportLife.adopt && C.airportLife.adopt(B.ap, m)) && C.leave && C.leave.go) C.leave.go(m, { tag: "airport" }); if (B.t < 2) { B.man = null; B.ph = "goes"; return; } onward(c); B = null; return; }
    if (B.ph === "goes" && B.t > 3.5) { onward(c); B = null; }
  }
  // it stays as the next one to be taken, or, with enough of them there, drives off
  function onward(c) { if (OWN.filter(function (o) { return o.rank; }).length < (phone ? 1 : 2) && hyp(c.pos.x - (B ? B.spot.x : 1e9), c.pos.z - (B ? B.spot.z : 1e9)) < 5) { stand(c); OWN.push({ car: c, rank: true, n: 0, still: 0 }); return; } awake(c); if (F()) cruise(c); else { c._persist = false; if (C.cityClearRouteDrive) safe(function () { C.cityClearRouteDrive(c, true); }); } }
  let world = null;
  function fleet(dt) {
    const A = C.city && C.city.arena, p = P() && P().pos; if (!A || !p || !C.cityCars) return; if (A !== world) { if (world) { OWN.length = 0; S = null; B = null; } world = A; PL = null; }
    for (let i = OWN.length - 1; i >= 0; i--) { const o = OWN[i], c = o.car; if (!fine(c) || c.stolen || c.owned || P()._vehicle === c && !(S && S.car === c)) { OWN.splice(i, 1); continue; } if (S && S.car === c) { o.rank = false; continue; } if (!driven(c)) { if (o.t0 == null) o.t0 = clock; if (clock - o.t0 > 6) { c._persist = false; OWN.splice(i, 1); } continue; } o.t0 = null;
      const d = hyp(c.pos.x - p.x, c.pos.z - p.z); if (d > 430 && unseen(c.pos.x, c.pos.z)) { drop(o); continue; } if (o.rank) continue; if (Math.abs(c.v || 0) < 0.3) o.still += dt; else o.still = 0; if (!c._routeDrive || c._routeDrive.arrived || o.still > 12) { if (F()) cruise(c); else { OWN.splice(i, 1); c._persist = false; if (C.cityClearRouteDrive) C.cityClearRouteDrive(c, true); } } }
    // two (one on a phone) wait at the airport he comes to; one or two drive about the town he is in
    const f = F(); let near = null; if (f) { const a = f.airportAt && f.airportAt(p.x, p.z, 260); if (a) near = field(f, a.rect.minX / 2 + a.rect.maxX / 2, a.rect.minZ / 2 + a.rect.maxZ / 2); }
    if (near && OWN.filter(function (o) { return o.rank; }).length < (phone ? 1 : 2)) { const n = OWN.filter(function (o) { return o.rank; }).length, lx = (near.loop ? near.mid + 13 : near.link - 5) - (near.loop ? -1 : 1) * n * 7.2, q = near.W(lx, near.k), d = hyp(q.x - p.x, q.z - p.z); if (d > 25 && (d > 130 || unseen(q.x, q.z)) && !standing(q.x, q.z)) { const c = make(q.x, q.z, near.h); if (c) { OWN.push({ car: c, rank: true, n: n, still: 0 }); stand(c); } } return; }
    if (!f && C.airports) for (const a of C.airports) { const q0 = a.toWorld(0, a.kerbZ); if (hyp(q0.x - p.x, q0.z - p.z) > 330 || OWN.filter(function (o) { return o.rank; }).length >= (phone ? 1 : 2)) continue; const s = safe(function () { return C.cityKerbSpot(q0.x, q0.z, { reach: 40, unseen: true, min: 25 }); }, null); if (s && hyp(s.x - q0.x, s.z - q0.z) < 60) { const c = make(s.x, s.z, s.heading); if (c) { OWN.push({ car: c, rank: true, n: 0, still: 0 }); stand(c); } } return; }
    if (f) { const t = townNear(f, p.x, p.z, 420); if (t < 0 || OWN.filter(function (o) { return !o.rank; }).length >= (phone ? 1 : 2)) return; const N = f.streetNodes(t); if (!N.length) return; for (let k = 0; k < 8; k++) { const e = N[Math.floor(H(Math.round(clock), k, 0x3c2) * N.length)], d = hyp(e[0] - p.x, e[1] - p.z); if (d < 110 || d > 330 || d < 220 && !unseen(e[0], e[1]) || standing(e[0], e[1])) continue; const W = f.streetWay(t, e[0], e[1], f.places[t][1], f.places[t][2]); if (!W || W.length < 4) continue; const c = make(W[1].x, W[1].z, Math.atan2(W[2].x - W[1].x, W[2].z - W[1].z)); if (c) { OWN.push({ car: c, n: k * 31 + t, town: t, still: 0 }); cruise(c); } return; } return; }
    // Gang City's traffic has its own; when none has come by for a while one is put on a road out of sight
    if (C.cityCars.some(function (c) { return isCab(c) && !c.dead && c.ai && hyp(c.pos.x - p.x, c.pos.z - p.z) < 300; })) dry = 0; else if ((dry += dt) > 9 && C.roadPick && C.roadPlace && A.roads && A.roads.length) { dry = 0; const q = safe(function () { return C.roadPick({ near: { x: p.x, z: p.z }, minDist: 120, maxDist: 260, unseen: true, spacing: 9, tries: 24 }); }, null); if (q && q.road.district !== "highway") { const c = make(q.x, q.z, q.heading); if (c) { C.roadPlace(c, q); c._persist = false; c.v = 5; } } }
  }
  let dry = 0, acc = 0, lampAcc = 0;
  C.onUpdate(36.62, function (dt) {
    dt = Math.min(dt || 0, 0.1); clock += dt; if (g.mode !== "city" || !P() || g.state !== "playing") return;
    // he has got into one that stood there (at the lights, in the rank): it is his. (Not when his own people have laid him on the back
    // seat of it: city/rescue.js. The cab drove off for the fare, over the man who was walking round to the wheel)
    const rj = C.cityRescue && C.cityRescue.job ? C.cityRescue.job() : null;
    if (!S && !(rj && rj.car === P()._vehicle) && P().driving && P()._vehicle && isCab(P()._vehicle) && C.cityPaxNpcRide && C.cityPaxNpcRide(P()._vehicle)) { const c = P()._vehicle; S = { car: c, phase: "wait", t: 0, moved: 0, out: true, lit: false, aboard: false, price: 0, paid: false, run: 0, at: { x: 0, z: 0 }, was: { persist: c._persist, baseV: c.baseV } }; c._persist = true; c._cab = S; c.onStopAsked = stopAsked; }
    if (S) step(dt); try { bring(dt); } catch (e) { if (!bring.e) { bring.e = true; console.error("[taxi] bring", e); } B = null; } if ((acc += dt) > 1.1) { fleet(acc); acc = 0; }
    if ((lampAcc += dt) > 0.4) { const gone = lampAcc; lampAcc = 0; const L = C.cityCars || [], q = C.camera && C.camera.position; for (let i = 0; i < L.length; i++) { const c = L[i]; if (!isCab(c) || c.dead || c._deferred || !q || hyp(c.pos.x - q.x, c.pos.z - q.z) > 130) continue; lamp(c, free(c)); if (!S || S.car !== c) { if (c._cabTick) blink(c, 0); } meterFace(c, gone); } }
  });

  /* THE METER ON THE DASHBOARD, of every cab near enough to read: nought and FREE while nobody has it, and once it
     is taken what the road since then comes to, at the same price a kilometre he is charged (T.fare). */
  const FACES = [], READ = 15;
  function meterFace(c, dt) {
    const his = S && S.car === c, own = !his && !!P().driving && P()._vehicle === c, on = his || own || driven(c), idle = his ? !S.aboard && S.phase !== "ride" : own || free(c); c._fareM = idle ? 0 : (c._fareM || 0) + Math.abs(c.v || 0) * dt;
    const q = C.camera && C.camera.position, near = !!q && !!window.THREE && !!C.carDash && hyp(c.pos.x - q.x, c.pos.z - q.z) < READ; let f = FACES.find(function (o) { return o.car === c; });
    if (!near) { if (f) { if (f.m.parent) f.m.parent.remove(f.m); f.car = null; } return; } const v = c.group && c.group.userData && c.group.userData.carVisual || c.group, m = C.carSeats && C.carSeats.of(c), I = m && m.ci; if (!v || !I) return;
    if (!f) f = FACES.find(function (o) { return !o.car || o.car.dead || !o.m.parent; }) || (FACES.length < 4 ? newFace() : null); if (!f) return;
    if (f.car !== c || f.m.parent !== v) { f.car = c; f.is = null; f.m.position.set(0, I.dashTopY + 0.052, I.dashFaceZ - 0.0015); v.add(f.m); }
    const say = (!on ? "off" : idle ? "free" : "$" + (his ? meter() : T.fare(c._fareM))); if (say === f.is) return; f.is = say; const x = f.x; x.fillStyle = "#0a0504"; x.fillRect(0, 0, 160, 60); if (!on) { f.t.needsUpdate = true; return; }
    C.carDash.seg(x, idle ? "0.00" : say.slice(1) + ".00", 150, 9, 34, "#ff4a30", "rgba(255,74,48,.05)"); x.font = "700 11px Arial, sans-serif"; x.textBaseline = "middle"; x.textAlign = "left";
    x.fillStyle = idle ? "#3fe07a" : "#1c2a20"; x.fillText("FREE", 10, 52); x.fillStyle = idle ? "#2c1a12" : "#ffb030"; x.fillText("HIRED", 48, 52); f.t.needsUpdate = true;
  }
  function newFace() {
    const TH = window.THREE, cv = document.createElement("canvas"); cv.width = 160; cv.height = 60; const t = new TH.CanvasTexture(cv); if (TH.SRGBColorSpace) t.colorSpace = TH.SRGBColorSpace;
    const m = new TH.Mesh(new TH.PlaneGeometry(0.158, 0.0593), new TH.MeshBasicMaterial({ map: t })); m.name = "cab_meter"; m.rotation.y = Math.PI; m.userData.noSeal = true; const f = { car: null, m: m, t: t, x: cv.getContext("2d"), is: null }; FACES.push(f); return f;
  }

  // ================================================================ THE WORDS
  const keep = function (s) { const V = C.cityVerbWord; if (V && V.keep) V.keep(s); return s; };
  function words() {
    if (g.mode !== "city" || !P() || P().dead) return null;
    if (S && S.aboard) {
      if (S.phase === "in" && S.t > 0.6) { const o = T.places().map(function (p, i) { return { id: "cab-to" + i, label: keep(p.label + " $" + p.price), fn: function () { T.to(p.x, p.z, p.label); } }; }); if (C.fullMap && C.fullMap.pick) o.push({ id: "cab-map", label: keep("Open map"), fn: T.map }); return o.length ? { name: "Where to?", set: o } : null; }
      if (S.phase === "ride" || S.phase === "off") return { name: "", set: [{ id: "cab-stop", label: keep("Stop here"), fn: T.stopHere }].concat(rest() ? [{ id: "cab-sleep", label: keep("Sleep"), fn: T.sleep }] : []) };
      if (S.phase === "there" && !S.paid) return { name: "", set: [{ id: "cab-pay", label: keep("Pay $" + S.price), fn: T.pay }] }; return null;
    }
    if (S && S.phase === "owe") { const p = P().pos; if (S.paid || !S.man || S.kind === "flee" || S.kind === "paid" || S.hit || hyp(p.x - S.man.pos.x, p.z - S.man.pos.z) > 7) return null; return { name: "", set: [{ id: "cab-pay", label: keep("Pay $" + S.price), fn: T.pay }] }; }
    if (atDoor()) return { name: "Taxi", set: [{ id: "cab-in", label: keep("Get in"), fn: T.enter }] };
    if ((!S || S.phase === "owe") && !company() && !busy() && comes()) return { name: "", set: [{ id: "cab-hail", label: keep("Hail taxi"), fn: T.hail }] };
    return null;
  }
  T.words = words;
  // (somebody stands before him: what he can say to that one comes first)
  function company() { const L = C.cityPeds || [], p = P().pos; for (let i = 0; i < L.length; i++) { const q = L[i]; if (q && !q.dead && q.pos && Math.abs(q.pos.x - p.x) < 2.2 && Math.abs(q.pos.z - p.z) < 2.2) return true; } return false; }
  // (nor over a thing he looks at: a door, a pump)
  function busy() { const I = C.interactions, q = I && I.current ? I.current() : null; return !!(q && !(q.target && q.target.w)); }
  let W0 = null, wAt = -1; const lately = function () { if (clock - wAt > 0.15 || clock < wAt) { wAt = clock; W0 = words(); } return W0; };
  const dockIn = function () { return S && S.aboard ? lately() : null; }, dockOut = function () { return S && S.aboard ? null : lately(); }; dockIn.seated = dockIn.armed = true; (C.dockWords = C.dockWords || []).unshift(dockIn); C.dockWords.push(dockOut);
  function wire() {
    const I = C.interactions; if (wire.on || !I || !I.registerFixtures) return; wire.on = true; const at = function () { const c = atDoor(), p = P().pos; if (c) { const h = c.heading || 0; const s = (p.x - c.pos.x) * Math.cos(h) - (p.z - c.pos.z) * Math.sin(h) > 0 ? 1 : -1; return { x: c.pos.x + Math.cos(h) * s - Math.sin(h) * 0.7, y: (c.pos.y || 0) + 1.1, z: c.pos.z - Math.sin(h) * s - Math.cos(h) * 0.7 }; } const y = C.cam ? C.cam.yaw : 0; return { x: p.x - Math.sin(y) * 1.4, y: (p.y || 0) + 1.1, z: p.z - Math.cos(y) * 1.4 }; };
    I.registerFixtures({ id: "taxi", kind: "taxi", prio: 11, list: function () { if (P() && P().driving) return null; const w = lately(); if (!w) return null; const q = at(); q.w = w; return [q]; }, reach: function () { return 4; }, dot: function () { return -1; }, name: function (r) { return r.w.name || "Taxi"; }, verbs: [{ id: "taxi-word", slot: "e", prio: 11, label: function (r) { return r.w.set[0].label; }, onSelect: function (r) { r.w.set[0].fn(); } }] });
    if (typeof addEventListener === "function") addEventListener("keydown", function (e) { if (e.repeat || C.cityMenuOpen || !S || !S.aboard) return; const k = (e.key || "").toLowerCase(), i = k === "e" ? 0 : k === "q" ? 1 : k === "t" ? 2 : -1, w = i >= 0 ? words() : null; if (w && w.set[i]) { e.preventDefault(); w.set[i].fn(); } });
  }
  C.onUpdate(39.2, wire);
  T._f = { wayTo: wayTo, kerb: kerb, onto: onto, field: field, bends: bends, ease: ease, all: all, own: OWN };
})();
