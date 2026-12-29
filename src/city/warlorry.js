/* ============================================================
   city/warlorry.js: THE LORRY TO THE FRONT.

   While men are signed up by the town hall door (city/warvolunteer.js) an army
   lorry stands at the kerb near the table, its canvas off, a soldier at the wheel
   and eight men on the benches. Whoever has signed gets on at the tail and sits
   down with them. It leaves when he sits.

   It drives the war's own road, in its lane, as the fort's lorry does (the same
   machine, the same man's foot on the brake: city/baselorry.js): it waits for
   whoever is in front of it, blows its horn, and pushes a car that is left
   standing in the way aside. It sets him down where the sergeant stands, and goes
   on to the men at the line.

   ON THE BENCH he is a passenger: he looks where he likes, and gets off when he
   likes (the driver stops for it). Out of town he may close his eyes: the road is
   behind him when he opens them. What the others say is so: a shop one of them
   shut to come (city/warcalled.js), how many are coming (city/frontline.js).

   Cost: one lorry and one man while you are near the table or on it; its men are
   one drawing. Nothing without a war.
   PUBLIC: CBZ.warLorry = { waits(), rides(), state(), step(dt), on(), off(), doze() }
   LOAD: after city/baselorry.js, city/warvolunteer.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ;
  if (!CBZ || CBZ.warLorry) return;
  const TOWN = 13.5, OPEN = 25, MEN = 8, SEAT = { x: -1.0, z: -2.1 }, TAIL = -4.6, NEAR = 170;       // m/s; his place on the bench, where one stands behind it (lorry's own metres)
  const L = { car: null, man: null, state: "none", P: null, caps: null, stopS: 0, s: 0, v: 0, t: 0, cap: TOWN, block: 1e9, stuck: 0, lookT: 0, tryT: 0, rides: false, off: false, seat: null, lines: [], war: null };
  const zone = { x: 0, z: 0, pos: null, kind: "warlorry" };

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function VO() { return CBZ.warVolunteer || null; }
  function FL() { return CBZ.fortLorry && CBZ.fortLorry.make ? CBZ.fortLorry : null; }
  function kit() { return CBZ.motorcade && CBZ.motorcade.kit || null; }
  function hidden(x, z, r) { const P = you(); return !P || Math.hypot(P.x - x, P.z - z) > r && (!CBZ.npcMintSafe || safe(function () { return CBZ.npcMintSafe(x, z, r); }, true)); }
  // the lorry's own metres in the world, and back
  function out(lx, lz) { const c = L.car, h = c.heading || 0; return { x: c.pos.x + lx * Math.cos(h) + lz * Math.sin(h), z: c.pos.z - lx * Math.sin(h) + lz * Math.cos(h) }; }

  // ---- where it stands, and its way ------------------------------------------------------------------
  const _q = [];
  function clear(x, z) {
    const y = CBZ.floorAt ? +safe(function () { return CBZ.floorAt(x, z, 80); }, 0) || 0 : 0; _q.length = 0;
    const a = CBZ.queryCollidersNear ? safe(function () { return CBZ.queryCollidersNear(x, z, 3.4, _q); }, _q) : _q; for (let i = 0; i < a.length; i++) if (a[i].y1 == null || a[i].y1 > y + 0.5) return false;
    const C = CBZ.cityCars || []; for (let i = 0; i < C.length; i++) if (C[i] && C[i].pos && !C[i]._gone && Math.hypot(C[i].pos.x - x, C[i].pos.z - z) < 6.5) return false; return true;
  }
  function way(desk, w) {
    const R = CBZ.roadGraph, A = CBZ.city && CBZ.city.arena, S = VO().stops(w); if (!R || !A || !A.roads || !S || !S.stop || !S.end) return null;
    const G = R.of(A.roads), q = R.snap(G, desk.x, desk.z); if (!q || q.d > 70) return null;
    const W = R.plan({ roads: A.roads }, { x: q.x, z: q.z }, { x: S.end.x, z: S.end.z }), p = W && W.ok && W.pts; if (!p || p.length < 2 || W.kind !== "road") return null;
    const l = Math.hypot(p[1].x - p[0].x, p[1].z - p[0].z) || 1, fx = (p[1].x - p[0].x) / l, fz = (p[1].z - p[0].z) / l, r = G.segs[q.si].r, side = Math.max(0, (r.w || 12) / 2 - 1.5 - Math.hypot(p[0].x - q.x, p[0].z - q.z));
    // at the kerb on the driver's right, a little down the street from the door
    for (let s = 6; s < Math.min(54, l - 20); s += 6) {
      const x = p[0].x + fx * s - fz * side, z = p[0].z + fz * s + fx * side; if (!clear(x, z) || !hidden(x, z, 26)) continue;
      const pts = [{ x: x, z: z }, { x: x + fx * 4, z: z + fz * 4 }, { x: p[0].x + fx * (s + 17), z: p[0].z + fz * (s + 17) }].concat(p.slice(1)), P = R.path(pts, [0, 9, 9].concat(W.radii.slice(1)), null);
      return { x: x, z: z, h: Math.atan2(fx, fz), P: P, caps: P.caps(OPEN, 1.5, 1.6, 1), stopS: Math.min(P.len - 0.4, R.projectS(P, S.stop.x, S.stop.z)) };
    }
    return null;
  }
  function bring(w) {
    const V = VO(), d = V.state().table, P = you(), M = CBZ.milModels, F = FL(), K = kit(); if (!d || !P || !F || !K || !M || !M.has || Math.hypot(d.x - P.x, d.z - P.z) > NEAR) return;
    if (!M.has("truck")) { if (!L.asked && M.load) { L.asked = true; safe(function () { const q = M.load(["truck"]); if (q && q.then) q.then(function () {}, function () { L.asked = false; }); }); } return; }
    const W = way(d, w); if (!W) return; const c = F.make(W.x, W.z, W.h, 31); if (!c) return;
    // the canvas off, men on the benches
    c.group.traverse(function (o) { if (o.name === "cover") o.visible = false; if (o.name === "troops") o.count = MEN; }); F.shape(c, true);
    L.car = c; L.P = W.P; L.caps = W.caps; L.stopS = W.stopS; L.s = 0; L.v = 0; L.t = 0; L.war = w.id; L.state = "wait"; L.rides = L.off = L.dozed = false; L.stuck = 0; L.lines = []; L.folT = 5;
    const p = CBZ.cityPostNpc ? safe(function () { return CBZ.cityPostNpc(W.x, W.z, { src: "war:driver", job: "soldier", archetype: "military", kind: "security", armed: true, weapon: "Rifle", gender: "m", hp: 140, allowVisibleSpawn: true }); }, null) : null;
    if (p) { p.organization = "military"; p._campaignTarget = true; L.man = p; if (K.seatIn(p, c, "driver")) { c.npcDriver = p; c.parked = false; c._propParked = false; } }
  }
  function drop() {
    const c = L.car, p = L.man; if (L.rides) letGo(); L.car = L.man = null; L.state = "none"; L.rides = false;
    if (p && !p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); });
    if (c && !c.player) { const i = CBZ.cityCars ? CBZ.cityCars.indexOf(c) : -1; if (i >= 0) CBZ.cityCars.splice(i, 1); if (c.group && c.group.parent) c.group.parent.remove(c.group); }
  }

  /* THE LINE MOVES WHILE THEY DRIVE. The stop is on the war's road, and that is the road they are on: further along it,
     nearer, or past the end of what was planned (then the way is taken up again from where they will be in a moment). */
  function follow(w) {
    const S = w && VO().stops(w), R = CBZ.roadGraph, A = CBZ.city && CBZ.city.arena, P = L.P; if (!S || !S.stop || !S.end || !P) return; const s1 = R.projectS(P, S.stop.x, S.stop.z), q = R.pathAt(P, s1);
    if (Math.hypot(q.x - S.stop.x, q.z - S.stop.z) < 26) { L.stopS = Math.min(P.len - 0.4, Math.max(L.s + 14, s1)); return; }
    const a = R.pathAt(P, Math.min(P.len, L.s + 45)), W = R.plan({ roads: A.roads }, { x: a.x, z: a.z }, { x: S.end.x, z: S.end.z }), p = W && W.ok && W.kind === "road" ? W.pts : null, h = a.h; if (!p || p.length < 2) return;
    const W0 = R.path(p, W.radii, null), h0 = R.pathAt(W0, Math.min(W0.len, 10)).h; if (Math.cos(h0 - h) < -0.3) { L.stopS = Math.min(P.len - 0.4, L.s + 14); return; }      // (it lies behind them: here, then)
    let k = 0; while (k < p.length - 1 && Math.hypot(p[k].x - a.x, p[k].z - a.z) < 8) k++;
    const s0 = Math.max(0, L.s - 5), old = R.pathSlice(P, s0, Math.min(P.len, L.s + 45)).pts, N = R.path(old.concat(p.slice(k)), old.map(function (q, i) { return i === old.length - 1 ? 12 : 0; }).concat(W.radii.slice(k)), null); L.P = N; L.caps = N.caps(OPEN, 1.5, 1.6, 1); L.s -= s0; L.stopS = Math.min(N.len - 0.4, Math.max(14, R.projectS(N, S.stop.x, S.stop.z)));
  }
  // he shuts his eyes: the road is behind them when he opens them again
  function doze() {
    if (!L.rides || L.off || !far()) return; L.dozed = true; const f = function () { if (L.rides && far()) { L.s = L.stopS - 330; L.v = 14; L.stuck = 0; L.lines = []; drive(0.03); hold(); } }; if (CBZ.hmFade) CBZ.hmFade(f, 900); else f();
  }
  function far() { return L.state === "run" && L.s > 260 && L.stopS - L.s > 900; }

  // ---- on the bench ------------------------------------------------------------------------------------
  function place() { const c = L.car, q = out(SEAT.x, SEAT.z), y = (c.group ? c.group.position.y : c.pos.y || 0) + FL().BED.floorY; return { x: q.x, y: y, z: q.z, face: (c.heading || 0) + Math.PI / 2 }; }
  function on() {
    const P = CBZ.player, q = L.car && L.state === "wait" ? place() : null; if (!q || !P || P.dead || P.driving || !CBZ.propSit) return false;
    L.seat = { kind: "bench", x: q.x, y: q.y, z: q.z, face: q.face, cushionH: 0.45, floorBelow: 0 }; P.pos.x = q.x; P.pos.y = q.y; P.pos.z = q.z; if (CBZ.bodyTeleported) safe(function () { CBZ.bodyTeleported(P); });
    if (!CBZ.propSit(P, L.seat, { instant: true })) return false; L.rides = true; L.off = false; L.t = 0; L.state = "go"; talk(); return true;
  }
  function hold() {
    const P = CBZ.player, q = place(), s = L.seat; if (!s) return; s.x = q.x; s.y = q.y; s.z = q.z; s.face = q.face;
    if (P._propSeat !== s) { L.off = true; if (!(FL().local(L.car, P.pos.x, P.pos.z).z > -3.6)) { L.rides = false; L.seat = null; return; } if (L.v < 0.5) letGo(); return; }      // (he stood up: the driver stops for him)
    P.vy = 0; if (CBZ.moves && CBZ.moves.seatMoved) CBZ.moves.seatMoved(P, q.x, q.y, q.z, q.face);
  }
  // down at the tail, on the road
  function letGo() {
    const P = CBZ.player, q = L.car ? out(0, TAIL) : null; L.rides = false; L.off = false; if (P._propSeat === L.seat && L.seat && CBZ.propStand) CBZ.propStand(P, { instant: true }); L.seat = null; if (!q || P.dead) return;
    P.pos.x = q.x; P.pos.z = q.z; P.pos.y = CBZ.floorAt ? +safe(function () { return CBZ.floorAt(q.x, q.z, L.car.group ? L.car.group.position.y + 2 : 80); }, 0) || 0 : 0; P.vy = 0; if (CBZ.bodyTeleported) safe(function () { CBZ.bodyTeleported(P); });
  }

  // ---- what they say (only what is so) -------------------------------------------------------------------
  function talk() {
    const V = VO().state(), C = CBZ.warCalled && CBZ.warCalled.state ? safe(function () { return CBZ.warCalled.state(); }, null) : null, his = C && C.called ? C.called.find(function (q) { return q.state === "front" && q.gone; }) : null, S = CBZ.frontline ? safe(function () { return CBZ.frontline.status(); }, null) : null;
    const n = S && S.columns ? S.columns.reduce(function (a, c) { return a + (c.mine ? 0 : c.men); }, 0) : 0;
    L.lines = [[6, V.fought > 0 ? "You again. Good." : "First time up there?", 5]]; if (his) L.lines.push([17, "I shut " + his.shop + " to come here. My mother has the key.", 3]); if (n > 0) L.lines.push([34, "There's " + n + " of them on that road, the driver says.", 6]); L.last = false;
  }
  function voice(i, s) { const q = out(i % 2 ? -1 : 1, 0.49 - (i >> 1) * 0.52), y = (L.car.group ? L.car.group.position.y : 0) + 2.9; if (CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say({ x: q.x, y: y, z: q.z }, s, { force: true, secs: Math.max(2.6, s.length * 0.066), ear: 20, headY: 0 }); }); }
  function chat() {
    if (L.lines.length && L.t > L.lines[0][0]) { const l = L.lines.shift(); voice(l[2], l[1]); }
    if (!L.last && L.stopS - L.s < 260 && !L.lines.length) { L.last = true; voice(1, "Head down when you get off. Look for the sergeant."); }
  }

  // ---- driving ------------------------------------------------------------------------------------------
  function someone(c) { const h = c.heading || 0, sx = Math.sin(h), sz = Math.cos(h), N = CBZ.cityPeds || [], P = you(), hit = function (p) { const dx = p.x - c.pos.x, dz = p.z - c.pos.z, f = dx * sx + dz * sz; return f > 0 && f < 9 && Math.abs(dx * sz - dz * sx) < 2; }; if (P && !L.rides && hit(P)) return true; for (let i = 0; i < N.length; i++) if (N[i] && N[i] !== L.man && !N[i].dead && !N[i].inCar && !N[i]._parked && N[i].pos && hit(N[i].pos)) return true; return false; }
  function drive(dt) {
    const c = L.car, F = FL(), K = kit(), R = CBZ.roadGraph, P = L.P; if (!F || !K || !R) return;
    if ((L.lookT -= dt) <= 0) { L.lookT = 0.2; L.block = F.ahead(c, false, L.man, L.rides); const r = CBZ.roadSegmentAt ? safe(function () { return CBZ.roadSegmentAt(c.pos.x, c.pos.z, 4); }, null) : null; L.cap = r && r.district === "highway" ? OPEN : TOWN; }
    // something left standing in the lane: the horn, and after a while he pushes it out of the way (never a person)
    if (L.block < 7 && L.v < 0.4 && !L.off) { const was = L.stuck; L.stuck += dt; if (was < 2.5 && L.stuck >= 2.5) F.horn(c); } else if (L.block > 9) L.stuck = 0;
    const push = L.stuck > 6 && !someone(c), end = L.off ? L.s + L.v * L.v / 6 : L.rides ? L.stopS : P.len;
    const to = F.rules.wish({ cap: push ? 2.6 : Math.min(R.capAt(P, L.s, L.caps), L.cap), left: Math.max(0, end - L.s), stop: null, block: push ? 1e9 : L.block }, L.v);
    L.v = to > L.v ? Math.min(to, L.v + 1.6 * dt) : Math.max(to, L.v - 4.5 * dt); L.s = Math.min(P.len, L.s + L.v * dt); if (push && CBZ.overrun) { const H = L.hull || (L.hull = { kg: 9000, W: 2.5, L: 7, w: 0, tracked: false, own: false, ride: null }); H.pos = c.pos; H.heading = c.heading; H.v = L.v; H.self = c; CBZ.overrun.step(H, dt); L.v = Math.max(0, H.v); }
    const a = R.pathAt(P, Math.min(P.len, L.s + 2.05)), b = R.pathAt(P, Math.max(0, L.s - 2.05)), m = R.pathAt(P, L.s), h = Math.hypot(a.x - b.x, a.z - b.z) > 0.5 ? Math.atan2(a.x - b.x, a.z - b.z) : m.h; let dh = h - (c.heading || 0); while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    K.poseCar(c, { x: m.x, z: m.z, h: h }, L.v); F.look(c, L.v, dt > 0 ? dh / dt : 0, dt);
  }
  function arrived() {
    if (L.rides && L.off && L.v < 0.4) { letGo(); L.wait = 6; }
    if (L.rides && L.s >= L.stopS - 1.2 && L.v < 0.6) { letGo(); L.wait = 5; if (L.man && !L.man.dead && CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say(L.man, "This is yours. The sergeant is over there. We go on.", { force: true, secs: 3.6, ear: 30 }); }); }
  }

  // ---- the look --------------------------------------------------------------------------------------------
  function wire() {
    const I = CBZ.interactions; if (wire.done || !I || !I.registerZone) return; wire.done = true;
    const token = function (x, z) { if (!L.car) return null; if (L.rides) { zone.x = x; zone.z = z; return zone; } if (L.state !== "wait" || !VO().state().stage) return null; const q = out(0, TAIL + 0.6); zone.x = q.x; zone.z = q.z; return Math.hypot(q.x - x, q.z - z) < 3.6 ? zone : null; };
    I.registerZone({ id: "war-lorry", thumb: "foot seat armed", look: false, kind: "warlorry", prio: 60, radius: 4, find: token, options: [
      { id: "war-lorry-on", slot: "e", label: "Get on", canShow: function () { return !L.rides; }, onSelect: on },
      { id: "war-lorry-off", slot: "e", label: "Get off", canShow: function () { return L.rides && !L.off; }, onSelect: function () { L.off = true; } },
      { id: "war-lorry-doze", offer: true, slot: "j", label: "Sleep", canShow: function () { return L.rides && !L.off && !L.dozed && far(); }, onSelect: doze }] });
  }
  function step(dt) {
    if (!CBZ.game || CBZ.game.mode !== "city") { if (L.car) drop(); return; } const V = VO(), w = V && V.war ? V.war() : null, P = you(); if (!P) return; wire();
    if (!L.car) { if (w && (L.tryT -= dt) <= 0) { L.tryT = 1; bring(w); } return; }
    const c = L.car, d = Math.hypot(P.x - c.pos.x, P.z - c.pos.z); L.t += dt;
    if (c.player || c.stolen || c.dead || !c.group || !c.group.parent) { if (L.rides) letGo(); L.car = L.man = null; L.state = "none"; L.tryT = 90; return; }      // (it is somebody else's now, or a wreck: it stays where it is)
    if (L.rides && CBZ.player.dead) { L.rides = false; L.seat = null; if (CBZ.propSeatRelease) safe(function () { CBZ.propSeatRelease(CBZ.player); }); }
    if (L.man && (L.man.dead || c.npcDriver !== L.man)) { if (L.rides) letGo(); L.v = 0; c.v = 0; if (d > 160 && hidden(c.pos.x, c.pos.z, 90)) drop(); return; }      // (no driver: it stands)
    if (L.state === "wait") { if (!w || d > NEAR + 60 || V.state().stage === "line") { if (hidden(c.pos.x, c.pos.z, 40)) drop(); } return; }
    if (L.rides && L.state === "run" && (L.folT = (L.folT || 0) - dt) <= 0) { L.folT = 5; follow(w); }
    if (L.state === "go") { if (L.t < 3) { hold(); return; } L.state = "run"; }
    if ((L.wait = (L.wait || 0) - dt) > 0) return; drive(dt); if (L.rides) { hold(); if (L.rides) chat(); } arrived();
    if (!L.rides && d > 130 && hidden(c.pos.x, c.pos.z, 90)) { drop(); L.tryT = 20; }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(36.66, step);      // (with the fort's lorry; the bench holds him at 41.5: entities/moves_posture.js)

  CBZ.warLorry = { step: step, on: on, off: function () { if (L.rides) L.off = true; }, doze: doze, waits: function () { return !!L.car && L.state === "wait"; }, rides: function () { return L.rides; },
    state: function () { return { state: L.state, rides: L.rides, s: Math.round(L.s), of: L.P ? Math.round(L.P.len) : 0, stop: Math.round(L.stopS), v: L.v, block: L.block, stuck: L.stuck, car: L.car, man: L.man }; } };
})();
