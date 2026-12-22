/* ============================================================
   city/statevisit.js — SOMEBODY WHO RULES A COUNTRY COMES TO YOUR HOUSE.

   You ring him and he can say no (city/phone_apps.js; what he thinks of you is city/headsofstate.js and the two
   countries, city/relations.js). If he says yes he names the evening, and that evening he comes:
     his cars      a police car, a black car in front, the car with HIS flags on it, a black car behind, up the road,
                   through your gate and round your court to the steps. Your own column makes room.
     the guard     stands on the steps and beside them before he is there.
     you           at the foot of the steps. He gets out, he waits for you, he holds out his hand. Whoever is not there
                   is not there: he remembers it.
     the talk      in your office, like every visitor (city/president_office.js): two demands, and what you answer.
     and out       to his cars, and away.
   What you answered shows the next day.

   State is plain data in the world's ledger (cityWorldEnsure().stateVisit = { plan, done, next }), saved with it. The
   evening itself is not saved: a world closed in the middle of it opens on the next one, and he says another day.
   COST: a look twice a second while nothing is on; the cars and the men only while they are there.
   PUBLIC  CBZ.stateVisit = { invite(cid), canAsk(cid), plan(), cars(), person(cid), takeBack(ped, v), guest(), sendHome(), state(),
             now(cid), stop() }. What goes wrong on such an evening: city/statetrouble.js.
   LOAD    after city/headsofstate.js, city/motorcade.js, city/president_office.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.stateVisit) return;
  const THREE = window.THREE, g = CBZ.game || (CBZ.game = {});
  const FORM = [{ role: "police", off: 24 }, { role: "lead", off: 12 }, { role: "state", off: 0 }, { role: "follow", off: -12 }];
  const ARM = 1.25, HOUR = 19, WAIT = 50, NEAR = 2.7;            // o'clock; s he waits for you at the steps; m: a hand's length and a step
  const V = { phase: null, t: 0, cid: null, cars: [], crew: [], P: null, s: 0, v: 0, gate: 0, stop: 0, end: 0, ped: null, partner: null, guard: [], visit: null, hold: 0, tries: 0, shake: null, fin: null, told: {}, met: false, stands: false };
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function HS() { return CBZ.headsOfState || null; }
  function K() { return CBZ.motorcade && CBZ.motorcade.kit && CBZ.motorcade.kit.court ? CBZ.motorcade.kit : null; }
  function seat() { const h = CBZ.presidency && CBZ.presidency.seat ? safe(function () { return CBZ.presidency.seat(); }, null) : null; return h && h.id ? h : null; }
  function playing() { return !!(g && g.mode === "city" && g.state === "playing"); }
  function book() { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g, b = w.stateVisit || (w.stateVisit = {}); b.done = b.done || []; b.next = b.next || []; return b; }
  function now() { return CBZ.dayTime ? +CBZ.dayTime() : 0; }
  function day() { return CBZ.dayCount ? CBZ.dayCount() | 0 : CBZ.worldDay ? CBZ.worldDay() | 0 : 0; }      // (the sun, not the pace clock: "the next morning" is a morning)
  function hour() { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; }
  function secs(d) { return d * (CBZ.dayCycleSeconds ? +CBZ.dayCycleSeconds() || 2880 : 2880); }
  function hyp(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function rel(cid) { const h = seat(); return h && CBZ.relations && CBZ.relations.get ? safe(function () { return +CBZ.relations.get(h.id, cid); }, 0) : 0; }
  function atWar(cid) { const W = CBZ.warroom; return !!(W && W.enemy && safe(function () { return W.enemy(); }, null) === cid); }
  function news(t, sub) { const O = CBZ.presidentOffice; if (O && O.news) safe(function () { O.news(t, { kind: "breaking", cat: "WORLD", sub: sub || "" }); }); }
  function tell(t) { if (CBZ.cityPhoneNotify) safe(function () { CBZ.cityPhoneNotify({ app: "messages", from: "Chief of Staff", text: t }); }); }
  function speak(p, line, s9) { if (p && !p.dead && line && CBZ.citySay) safe(function () { CBZ.citySay(p, line, "#e8e2cf", { secs: s9 || Math.min(5, 1.8 + line.length * 0.05), force: true }); }); }
  function unseen(x, z, y) { return !CBZ.leave || !CBZ.leave.unseen || safe(function () { return CBZ.leave.unseen({ x: x, y: y || 0, z: z }); }, false); }
  function floorY(x, z) { return CBZ.floorAt ? +CBZ.floorAt(x, z) || 0 : 0; }
  function unpost(p) { if (p && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); }

  // ---- whether he comes --------------------------------------------------------------------------------------------
  function mood(cid) { const H = HS(); return rel(cid) + (H ? H.mem(cid).like || 0 : 0) * 0.6; }
  function canAsk(cid) { return !!(seat() && !(CBZ.presGame && CBZ.presGame.on) && HS() && HS().of(cid) && !book().plan && !V.phase && !atWar(cid)); }
  function at(h) { let d = (h - hour()) / 24; if (d < 1.4 / 24) d += 1; return now() + d; }      // (never sooner than an hour and a half)
  function invite(cid) {
    const H = HS(), b = book(); if (!canAsk(cid)) return { ok: false, why: b.plan || V.phase ? "One guest at a time." : "The line is dead." };
    const m = H.mem(cid); if (mood(cid) < -45 || (m.visited != null && day() - m.visited < 2)) return { ok: false, why: H.say(cid, "refuse") };
    const t = at(HOUR), today = t - now() < (24 - hour()) / 24; b.plan = { cid: cid, t: t, sid: H.of(cid).sid, asked: day() }; return { ok: true, line: H.say(cid, "accept") + (today ? " Tonight at seven." : " Tomorrow at seven.") };
  }
  // who he is to the office's own books (city/president_meet.js)
  function person(cid) { const H = HS() && HS().of(cid); return H ? { id: "state:" + cid, kind: "state", name: H.name, title: H.title, gender: H.gender, sid: H.sid, org: cid, notable: 0.95, from: "town", role: null } : null; }

  // ---- the guard ----------------------------------------------------------------------------------------------------
  function small() { return !!CBZ.isMobileDevice || CBZ.deviceClass === "phone"; }
  function places() { const k = K(), d = k && k.door(), L = []; if (d) [-1, 1].forEach(function (s) { [[4.2, -2.7], [2.7, -5.2], [2.7, -6.9], [5.7, -2.7], [2.7, -8.6]].slice(0, small() ? 4 : 5).forEach(function (q) { L.push({ x: d.x + s * q[0], z: d.z + q[1], s: s }); }); }); return L; }
  /* They are there before he is, put there while nobody looks. If you stand at the steps from the first minute, nobody can
     be put there: they come out of the front door, one after the other, and take their places. */
  function inside() { const s = CBZ.presidency && CBZ.presidency.site ? safe(function () { return CBZ.presidency.site(); }, null) : null; return (s && s.security && s.security.safe) || null; }
  function postGuard() {
    if (!CBZ.cityPostNpc) return; const L = places(), O = CBZ.presidentOffice, hall = V.t > 15 ? inside() : null; let out = false; for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (V.guard[i]) continue; const y = floorY(q.x, q.z), face = q.s > 0 ? -Math.PI / 2 : Math.PI / 2, here = unseen(q.x, q.z, y), door = !here && !out && hall && O && O.walkHouse && unseen(hall.x, hall.z, 0.14); if (!here && !door) continue; const a = here ? q : hall;
      const p = safe(function () { return CBZ.cityPostNpc(a.x, a.z, { archetype: "military", kind: "security", job: "honour guard", armed: false, aggr: 0.2, hp: 140, face: here ? face : 0, floorY: here ? (y > 0.2 ? y : undefined) : 0.14, allowVisibleSpawn: true, src: "statevisit:guard" }); }, null); if (!p) continue;
      p.controlled = true; p._iOnly = true; p._stateStaff = true; p.organization = "state"; V.guard[i] = p; const take = function () { p.staffPost = { x: q.x, z: q.z, face: face }; if (p.group) p.group.rotation.y = face; p._gh = true; };
      if (here) take(); else { out = true; O.walkHouse(p, { x: q.x, y: y, z: q.z }, { tag: "statevisit", done: take }); }
    }
  }
  // the salute: from the car's coming round the court until he is in at the door, and again when he goes
  function saluteStep(dt) {
    const c = stateCar(), d = K() && K().door(), who = V.phase === "coming" || V.phase === "going" ? c : V.phase === "greet" || V.phase === "toCar" ? V.ped : null, on = !!(who && who.pos && d && hyp(who.pos, d) < 26); V.sal = Math.max(0, Math.min(1, (V.sal || 0) + (on ? dt : -dt) / 0.4)); const k = V.sal * V.sal * (3 - 2 * V.sal); if (!CBZ.saluteArm) return;
    for (let i = 0; i < V.guard.length; i++) { const p = V.guard[i], ch = p && p.char; if (ch && (k > 0 || ch._saluting)) CBZ.saluteArm(ch, p._gh && !p.dead && !(p.ko > 0) ? k : 0); }      // (entities/salute.js)
  }
  // it is over: gone where nobody looks; and before your eyes they march in at the door they came out of, one after the other
  function dropGuard(hard) {
    let left = 0; const O = CBZ.presidentOffice, hall = inside(); for (let i = 0; i < V.guard.length; i++) {
      const p = V.guard[i]; if (!p) continue; if (p.dead) { V.guard[i] = null; continue; } if (hard || unseen(p.pos.x, p.pos.z, p.pos.y)) { if (p._ghIn && O && O.walkCancel) O.walkCancel(p); unpost(p); V.guard[i] = null; continue; }
      if (!p._ghIn && hall && O && O.walkHouse && (V.ghT = (V.ghT || 0) - 1) <= 0) { V.ghT = 2; p._ghIn = true; p._gh = false; p.staffPost = null; O.walkHouse(p, { x: hall.x, y: 0.14, z: hall.z }, { tag: "statevisit", done: function (ok) { if (ok) p._ghDone = true; else p._ghIn = false; } }); } if (p._ghDone) { unpost(p); V.guard[i] = null; continue; } left++;
    } if (!left) { V.guard = []; V.ghT = 0; } return !left;
  }

  // ---- his cars -----------------------------------------------------------------------------------------------------
  // a stretch of road some three hundred metres from the gate that nobody looks at
  function farRoad(k) {
    const A = CBZ.city && CBZ.city.arena, G = k.gateOut(4), R = (A && A.roads) || []; let best = null, bs = 1e9; if (!G) return null;
    for (let i = 0; i < R.length; i++) { const r = R[i]; if (!r || !(r.len > 40)) continue; for (let a = -r.len / 2 + 14; a < r.len / 2 - 14; a += 45) { const q = { x: r.vertical ? r.x : r.x + a, z: r.vertical ? r.z + a : r.z }, d = hyp(q, G), s = Math.abs(d - 330); if (d < 110 || d > 560 || s >= bs || !unseen(q.x, q.z)) continue; bs = s; best = q; } }
    return best;
  }
  /* ONE PATH FOR THE WHOLE EVENING: up the road, in at the gate, round the ring past the steps, and out again. Two places
     on it where they stop. */
  function makeWay(k) {
    const from = farRoad(k), G = k.gateOut(1), ar = k.court("arr"), de = k.court("dep"); if (!from || !G || !ar || !de) return null; const r = k.roadRoute(from, G), out = k.roadRoute(G, from); if (!r || !r.pts || r.pts.length < 2) return null;
    const pts = r.pts.slice(), rad = r.radii.slice(); ar.pts.forEach(function (p) { pts.push(p); rad.push(8); }); de.pts.slice(7).forEach(function (p) { pts.push(p); rad.push(8); }); for (let i = 1; i < out.pts.length; i++) { pts.push(out.pts[i]); rad.push(out.radii[i] || 6); } rad[0] = 0; rad[rad.length - 1] = 0;
    const P = k.path(pts, rad), d = k.door(), g0 = k.projectS(P, G.x, G.z, 0, P.len * 0.75), sD = k.projectS(P, d.x, d.z, g0 + 20); return { P: P, gate: g0, stop: sD, end: P.len - 30, from: from };
  }
  function seatMan(k, c, slot, o) { const p = safe(function () { return CBZ.cityPostNpc(c.pos.x + 2, c.pos.z + 2, Object.assign({ archetype: "security", job: "close protection", armed: true, weapon: "Pistol", aggr: 0.4, hp: 130, allowVisibleSpawn: true, src: "statevisit:crew" }, o)); }, null); if (!p) return null; p._iOnly = true; p.controlled = true; p._stateStaff = true;      // (expected tonight: an armed man beside a state car was "Gun! Show me your hands!" to your own detail, all the way up the drive)
    if (!k.seatIn(p, c, slot)) { unpost(p); return null; } if (slot === "driver") c.npcDriver = p; return p; }
  function bring(k) {
    const W = makeWay(k), H = HS(); if (!W) return false; V.P = W.P; V.from = W.from; V.shutT = 0; V.crowd = null; V.gate = W.gate; V.stop = W.stop; V.end = W.end; V.s = 14; V.v = 8; V.cars = []; V.crew = [];
    for (let i = 0; i < FORM.length; i++) { const f = FORM[i], q = k.pathAt(V.P, V.s + f.off), c = k.spawnCar(f.role === "state" ? "guest" : f.role, q.x, q.z, q.h); if (!c) continue; c.parked = false; V.cars.push({ c: c, role: f.role, off: f.off }); k.poseCar(c, q, V.v); const d = seatMan(k, c, "driver", f.role === "police" ? { job: "police officer" } : { job: "chauffeur", armed: false }); if (d) V.crew.push(d); }
    const S = stateCar(); if (!S) { gone(true); return false; }
    // his flags, not yours; and nothing goes through the glass
    if (CBZ.flags && CBZ.flags.car) safe(function () { const D = S.dims || (S.group.userData && S.group.userData.vehicleDims) || {}, w = D.width || 2, l = D.length || 4.9, h = D.height || 1.45; for (let s = -1; s <= 1; s += 2) CBZ.flags.car(S.group, { id: V.cid, x: s * w * 0.4, y: h * 0.55, z: l * 0.41 }); });
    if (CBZ.bulletproofCar) CBZ.bulletproofCar(S, true); S.engineHp = 420; S.armor = 0.35;
    V.ped = H.body(V.cid, { x: S.pos.x + 2, z: S.pos.z }, 0); V.partner = H.partnerBody(V.cid, { x: S.pos.x + 3, z: S.pos.z }, 0);
    [V.ped, V.partner].forEach(function (p) { if (p) p._presGuest = true; });      // (one of yours for this evening: his button says "Shake hands", and not Tackle, Shove and Punch under it, city/interactions.js)
    if (!V.ped || !k.seatIn(V.ped, S, "rearR")) { gone(true); return false; } if (V.partner && !k.seatIn(V.partner, S, "rearL")) { unpost(V.partner); V.partner = null; } return true;
  }
  function stateCar() { const q = V.cars.filter(function (c) { return c.role === "state"; })[0]; return q ? q.c : null; }
  function gateOpen() { const G = CBZ.protection && CBZ.protection._presidential ? safe(function () { return CBZ.protection._presidential().gate; }, null) : null; return !G || !!G.open; }
  /* PEOPLE IN THE ROAD (city/motorcade.js throughCrowd, the same rule): a crowd that only shouts makes way for a car at a
     walk; an angry one stands where it is, and then the column stands too. A minute and a half of that, and he has seen
     enough: they turn round in the road. */
  const ANGRY = /^(angry|furious)$/;
  function crowdCap(dt) {
    const M = CBZ.mob, c = V.cars[0] && V.cars[0].c; if (!M || !M.ahead || !c) return 99; const see = function (q, len, half) { return M.ahead(q.pos.x, q.pos.z, Math.sin(q.heading), Math.cos(q.heading), len, half); };
    if ((V.crowdT = (V.crowdT || 0) - dt) <= 0) { V.crowdT = 0.2; V.crowd = safe(function () { return see(c, 9 + V.v * 1.6, 1.5); }, null); V.beside = false; for (let i = 0; i < V.cars.length && !V.crowd && !V.beside; i++) V.beside = !!safe(function () { return see(V.cars[i].c, i ? 7 : 12 + V.v * 1.6, 4); }, null); }
    const q = V.crowd, hot = q && ANGRY.test(q.mood); if (!q) { V.shutT = 0; return V.beside ? 3.2 : 99; } if (!hot) return 1.5; if (q.d > 4.5) return Math.max(0.6, Math.sqrt(2 * 2.4 * (q.d - 4)));
    if (V.phase === "coming" && (V.shutT += dt) > 90) turnRound("They stand in the road, and nobody makes them move"); else if (V.shutT > 8 && !V.told.shut) { V.told.shut = 1; tell("They have closed the road in front of " + V.head.display + ", sir. He won't sit there for ever."); } return 0;
  }
  // he does not come in: the column turns where it is and goes back the way it came
  function turnRound(why) {
    const k = K(), H = HS(), h = V.head; if (!k || !h || V.phase !== "coming" || V.s > V.gate - 24) return false; const T = safe(function () { return k.turned(V.P, V.s, -12, 24, V.from); }, null); if (!T) return false;
    V.P = T.P; V.s = T.s; V.end = T.P.len - 30; V.phase = "back"; V.t = 0; V.how = "turned"; H.feel(V.cid, -14, "turned"); const R = seat(); if (R && CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(R.id, V.cid, "insult", 10); }); news(h.name + " turns round at the President's gate", why || h.country); return true;
  }
  /* SEND HIM HOME: what the crowd at the gate wants of you (city/president_public.js). Before he is through the gate it can
     be done; once he is in your house it cannot. */
  function sendHome() {
    const h = V.head, H = HS(); if (!h) return false; if (V.phase === "ready") { const cid = V.cid, R = seat(); H.feel(cid, -18, "turned"); if (R && CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(R.id, cid, "insult", 14); }); news("The President sends his guest home", h.full + " was on the way from the airport"); dropGuard(); const G = V.guard; end("sent"); V.guard = G; return true; }
    return V.phase === "coming" ? turnRound("The President sent him home. The people at the gate had asked for it".replace("him", h.gender === "f" ? "her" : "him")) : V.phase === "back" || V.phase === "going";
  }
  // one step along the path to `to`; true when it stands there
  function drive(k, dt, to) {
    const lead = V.s + 24, P0 = CBZ.player; let stop = to; const g0 = V.phase === "going" ? V.gate2 : V.phase === "back" ? 0 : V.gate; if (g0 && lead < g0 + 2 && !gateOpen()) stop = Math.min(stop, g0 - 24 - 9);
    // you in the way: they do not drive over the President
    for (let a = 4; a <= 16 && P0 && P0.pos; a += 4) { const q = k.pathAt(V.P, Math.min(V.P.len, lead + 2 + a)); if (hyp(q, P0.pos) < 3.2) { stop = Math.min(stop, V.s); break; } }
    const left = stop - V.s, cc = V.phase === "back" ? 99 : crowdCap(dt), want = left <= 0.05 ? 0 : Math.min(cc, k.capAt(V.P, Math.min(V.P.len, lead)), k.capAt(V.P, V.s), 14, Math.sqrt(2 * 2.4 * left)); V.v += Math.max(-5 * dt, Math.min(2.4 * dt, want - V.v)); if (V.v < 0.05 && left < 0.3) V.v = 0; V.v = Math.max(0, V.v); V.s = Math.max(V.s, Math.min(V.s + V.v * dt, Math.max(V.s, stop)));
    for (let i = 0; i < V.cars.length; i++) { const q = V.cars[i]; if (k.carLive(q.c)) k.poseCar(q.c, k.pathAt(V.P, Math.max(0, Math.min(V.P.len, V.s + q.off))), V.v); }
    if ((V.look = (V.look || 0) - dt) <= 0) { V.look = 0.25; const C = CBZ.cityCars || [], q = k.pathAt(V.P, Math.min(V.P.len, lead + 14)); for (let i = 0; i < C.length; i++) { const c = C[i]; if (c && c.pos && c.ai && !c.player && !c._motorcade && hyp(c.pos, q) < 17) c.pullover = Math.max(c.pullover || 0, 2); } }
    return V.v === 0 && to - V.s < 0.6;
  }
  function gone(hard) {
    const k = K(); let left = 0; V.cars = V.cars.filter(function (q) { if (!k || !k.carLive(q.c)) return false; if (!hard && !unseen(q.c.pos.x, q.c.pos.z)) { left++; return true; } V.crew.concat([V.ped, V.partner]).forEach(function (p) { if (p && !p.dead && p.inCar === q.c) { k.unseat(p, q.c.pos.x, q.c.pos.z); unpost(p); p._off9 = true; } }); k.removeCar(q.c); return false; });
    if (hard) [V.ped, V.partner].forEach(function (p) { if (p && !p.dead && !p._off9) unpost(p); }); return !left;
  }

  // ---- the hand -----------------------------------------------------------------------------------------------------
  /* TWO HANDS AND ONE PLACE. Both arms go to the point half way between the two of them (entities/character.js
     charArmTo.plant): palm to palm, fingers past each other, three times up and down, and let go. */
  const _m = THREE ? new THREE.Vector3() : null, _n = THREE ? new THREE.Vector3() : null, _f = THREE ? new THREE.Vector3() : null;
  function hand(ch, p, q, k, y) { const CA = CBZ.charArmTo; if (!CA || !CA.plant || !ch || !_m) return; const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; _f.set(dx / l, 0.12, dz / l); _n.set(-dz / l, 0, dx / l); _m.set((p.x + q.x) / 2, y, (p.z + q.z) / 2); safe(function () { CA.plant(ch, _m, "r", _n, _f, k, "grip"); }); }
  function letGo(ch) { const CA = CBZ.charArmTo; if (CA && CA.plantRelease && ch) safe(function () { CA.plantRelease(ch, "r"); }); }
  function shakeStep(dt) {
    const S = V.shake, p = V.ped, P0 = CBZ.player; if (!S || !p || !P0) return; const you = CBZ.playerChar, d = hyp(p.pos, P0.pos);
    /* HE STEPS UP TO YOU FIRST. Two arms meet at a metre and a quarter and less; the button is there from three metres, and
       from there each of them held out his hand to nobody. Then you look at each other. */
    if (S.near == null) { S.w = (S.w || 0) + dt; if (d > ARM && S.w < 4 && !p.dead) { if ((S.go = (S.go || 0) - dt) <= 0) { S.go = 0.5; const q = { x: P0.pos.x + (p.pos.x - P0.pos.x) / d * 1.08, z: P0.pos.z + (p.pos.z - P0.pos.z) / d * 1.08 }; walk(p, q, [q]); } return; } S.near = d <= ARM + 0.15; const O = CBZ.presidentOffice; if (O && O.walkCancel) O.walkCancel(p); speak(p, S.line); }
    if (!S.near) { V.shake = null; if (!p.dead) shaken(); return; }      // (you walked off, or something stands between: then it is a greeting)
    const f = Math.atan2(P0.pos.x - p.pos.x, P0.pos.z - p.pos.z); if (p.group) p.group.rotation.y = f; if (you && you.group && !((P0.speed || 0) > 0.3)) { let a = f + Math.PI - you.group.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a)); you.group.rotation.y += a * Math.min(1, dt * 9); }
    if (d > ARM + 0.4) S.t = Math.max(S.t, S.T - 0.3); S.t += dt; const k = Math.min(1, S.t / 0.45, Math.max(0, (S.T - S.t) / 0.4)), y = ((p.pos.y || 0) + (P0.pos.y || 0)) / 2 + 1.02 + (S.t > 0.45 && S.t < S.T - 0.4 ? Math.sin((S.t - 0.45) * 11) * 0.045 : 0);
    if (S.t < S.T && !p.dead) { hand(p.char || p.ch, p.pos, P0.pos, k, y); hand(you, P0.pos, p.pos, k, y); return; } letGo(p.char || p.ch); letGo(you); V.shake = null; if (!p.dead) shaken();
  }
  function offerHand() {
    const p = V.ped; if (V.wired === p || !CBZ.interactions || !CBZ.interactions.registerFor) return; V.wired = p;
    CBZ.interactions.registerFor(p, { id: "sv-shake", offer: true, slot: "e", prio: 70, campaignSafe: true, forceYes: true, label: "Shake hands", canShow: function () { return V.phase === "greet" && !V.shake && V.fin == null && !V.hold9 && !p.dead && hyp(p.pos, CBZ.player.pos) < NEAR + 0.6; }, onSelect: function () { shake(); } });
  }
  function shake() { if (V.phase !== "greet" || V.shake || V.fin != null || !V.ped || V.ped.dead) return false; V.met = true; const H = HS(), m = H.mem(V.cid); V.shake = { t: 0, T: 2.5, near: null, line: H.say(V.cid, m.met ? "greetAgain" : "greet") }; return true; }
  function shaken() {
    const H = HS(), h = H.of(V.cid), m = H.mem(V.cid); m.met = (m.met || 0) + 1; H.feel(V.cid, 6, "shook"); if (V.partner && !V.partner.dead) speak(V.ped, H.say(V.cid, "partner")); if (h) news("The President receives " + h.name + " of " + h.country, "A handshake on the steps"); V.fin = 2.4;
  }

  // ---- in, and out again ---------------------------------------------------------------------------------------------
  function walk(p, to, pts, done) { const O = CBZ.presidentOffice; if (!O || !O.walkHouse) { if (done) done(false); return; } O.walkHouse(p, { x: to.x, y: to.y || 0, z: to.z, pts: pts ? pts.map(function (q) { return { x: q.x, y: 0, z: q.z }; }) : undefined }, { fixed: !!pts, tag: "statevisit", done: done || function () {} }); }
  function alight(k, p, c, slot, done) { let ok = false; if (p.inCar === c && CBZ.boardingAlight) ok = safe(function () { return CBZ.boardingAlight(p, c, slot, { onDone: done, onAbort: done }); }, false); if (!ok) { const q = k.carPoint(c, slot === "rearR" ? 1.9 : -1.9, -0.9); if (p.inCar === c) k.unseat(p, q.x, q.z); done(); } }
  function clearRide(p) { p.inCar = null; p._mcCar = null; p._mcSlot = null; }
  // round the tail of the car, from its far side to the side of the house, or back
  function tail(k, c) { const L = function (r, f) { return k.carPoint(c, r, f); }; return [L(-2, -1.2), L(-1.9, -4.1), L(1.9, -4.1)]; }
  function outOfCar(k) {
    const c = stateCar(), d = k.door(), p = V.ped, q = V.partner, spot = { x: d.x, z: d.z - 2.7 }; V.stands = false; V.spot = spot;
    let once = false; alight(k, p, c, "rearR", function () { if (once) return; once = true; clearRide(p); walk(p, spot, [spot], function () { V.stands = true; if (p.group) p.group.rotation.y = Math.PI; }); });
    if (q) { const s = { x: d.x + 1.6, z: d.z - 2.6 }; let two = false; alight(k, q, c, "rearL", function () { if (two) return; two = true; clearRide(q); walk(q, s, tail(k, c).concat([s]), function () { if (q.group) q.group.rotation.y = Math.PI; }); }); }
    offerHand();
  }
  function goIn() {
    const O = CBZ.presidentOffice, v = V.visit = { id: "state:" + V.cid, t: now(), state: "due", sub: null, state9: true, met: !!V.met, head: V.head }; V.phase = "inside"; V.t = 0; if (!CBZ.presidentMeet || !O || !O.receive || !O.receive(v, V.ped)) { V.visit = null; leave("way"); }
  }
  // the office gives him back: he goes to his car
  function takeBack(p, v) { if (!V.phase || p !== V.ped || p.dead) return false; V.visit = null; leave(v && v.over); return true; }
  function leave(how) {
    const k = K(), c = stateCar(); V.phase = "toCar"; V.t = 0; V.how = how || "done"; if (!k || !c || !k.carLive(c)) { V.phase = "off"; return; }
    const get = function (p, slot) { return function () { if (!p.dead && k.carLive(c) && k.seatIn(p, c, slot)) p._in9 = true; }; }, p = V.ped, q = V.partner; if (p && !p.dead) { p._in9 = false; const s = k.carPoint(c, 1.9, -0.9); walk(p, s, hyp(p.pos, c.pos) < 14 ? [s] : null, get(p, "rearR")); }
    if (q && !q.dead) { q._in9 = false; const s = k.carPoint(c, -1.9, -0.9); walk(q, s, tail(k, c).reverse().concat([s]), get(q, "rearL")); }
  }
  function end(why) {
    const b = book(), m = V.cid && HS() ? HS().mem(V.cid) : null; if (V.cid && V.P) { if (m) m.visited = day(); b.done.push({ cid: V.cid, day: day(), how: why || V.how || "done", met: !!V.met }); if (b.done.length > 12) b.done.shift(); }
    b.plan = null; if (CBZ.motorcade && CBZ.motorcade.yieldCourt) CBZ.motorcade.yieldCourt(false); V.phase = V.cid = V.head = V.P = V.ped = V.partner = V.visit = V.wired = V.shake = V.fin = V.how = null; V.met = V.stands = V.hold9 = false; if (CBZ.stateTrouble) CBZ.stateTrouble.over(); V.cars = []; V.crew = []; V.told = {}; V.hold = V.tries = 0;
  }

  // ---- the evening ---------------------------------------------------------------------------------------------------
  function shut() { const O = CBZ.presidentOffice; return !!(O && O.shut && safe(function () { return O.shut(); }, null)); }
  function look(s) {                                                  // twice a second
    const b = book(), p = b.plan, k = K(); if (!V.phase) {
      if (V.guard.length) dropGuard();                              // (left standing when the evening was called off in front of your eyes)
      if (!p || !k) return; const H = HS() && HS().of(p.cid), left = secs(p.t - now()); if (!H || H.sid !== p.sid || atWar(p.cid) || !seat()) { b.plan = null; return; }      // (somebody else sits in his chair now, or it is war, or you are not President)
      if (left < -240) { b.plan = null; tell(H.display + " says another day, sir."); return; } if (left < 150) { V.phase = "ready"; V.t = 0; V.cid = p.cid; V.head = H; V.told = {}; if (CBZ.stateTrouble) CBZ.stateTrouble.begin(V); } return;
    }
    const H = HS(), h = V.cid && H.of(V.cid); if (CBZ.stateTrouble) CBZ.stateTrouble.look(V, s);
    if (V.phase === "ready") {
      if (!h || !p || !seat()) { dropGuard(true); end("off"); return; } const left = secs(p.t - now()), free = CBZ.motorcade.yieldCourt(true); postGuard();
      if (!V.told.soon) { V.told.soon = 1; tell(h.display + " of " + h.country + " is on the way from the airport, sir. You are expected at the foot of the steps."); }
      if (left > 0) return; if (shut() || !free) { V.hold += s; if (V.hold > 150) { news(h.country + ": the visit is called off", "The President's house was shut"); H.feel(V.cid, -8, "shut"); dropGuard(true); end("shut"); } return; }
      V.hold = 0; if (bring(k)) { V.phase = "coming"; V.t = 0; } else if (++V.tries > 60) { tell(h.display + " has turned back at the airport, sir. There was no way through to us."); const G = V.guard; dropGuard(); end("road"); V.guard = G.filter(Boolean); } return;
    }
    if (V.ped && V.ped.dead && V.phase !== "off") { V.phase = "off"; V.t = 0; V.how = "killed"; if (CBZ.stateTalk) CBZ.stateTalk.died(V.cid, V.head); return; }
    if (V.phase === "coming" && !V.told.gate && V.s > V.gate - 60) { V.told.gate = 1; tell(h.display + " is at the gate, sir."); }
    if (V.phase === "greet" && V.stands && !V.shake && V.fin == null && !V.hold9) {
      const P0 = CBZ.player, d = P0 && P0.pos ? hyp(P0.pos, V.ped.pos) : 99; if (V.ped.group && d < 30) V.ped.group.rotation.y = Math.atan2(P0.pos.x - V.ped.pos.x, P0.pos.z - V.ped.pos.z);
      if (V.t > WAIT) { speak(V.ped, H.say(V.cid, "alone")); H.feel(V.cid, -12, "alone"); V.fin = 3; news(h.full + " arrives, and nobody is at the door", h.country); }
    }
    // taken away in your office, or gone out of the window: his people drive home without him
    if (V.phase === "inside" && V.visit && V.visit.over) { V.lostT = (V.lostT || 0) + s; const held = V.ped && CBZ.custody && CBZ.custody.holds && safe(function () { return CBZ.custody.holds(V.ped); }, false); if (held || /^(detained|hunted|gone)$/.test(V.visit.over)) { const o = V.visit.over; if (V.crew.indexOf(V.ped) < 0) V.ped = null; V.visit = null; leave(o); } else if (V.lostT > 45) takeBack(V.ped, V.visit); } else V.lostT = 0;
    if (V.phase === "toCar") {
      const O = CBZ.presidentOffice, c = stateCar(), ok = function (q) { return !q || q.dead || q._in9; }; if (V.t > 150) [[V.ped, "rearR"], [V.partner, "rearL"]].forEach(function (q) { const m = q[0]; if (ok(m)) return; if (O && O.walkCancel) O.walkCancel(m); if (c && unseen(m.pos.x, m.pos.z, m.pos.y) && k.seatIn(m, c, q[1])) m._in9 = true; else { if (O && O.leaveHouse) O.leaveHouse(m, "statevisit"); m._in9 = true; } });
      if (ok(V.ped) && ok(V.partner)) { V.phase = "going"; V.t = 0; const G = k.gateOut(1); V.gate2 = k.projectS(V.P, G.x, G.z, V.stop + 20); }
    }
    if (V.phase === "going" && V.s > V.gate2) dropGuard();
    if (V.phase === "off" || ((V.phase === "going" || V.phase === "back") && V.s >= V.end - 1)) { dropGuard(); if (gone(false)) end(); else if (V.t > 300) { gone(true); end(); } }      // (the guard goes in by itself, and nobody waits for it)
  }
  let acc = 0;
  if (CBZ.onUpdate) {
    CBZ.onUpdate(36.64, function (dt) {                               // (after your own column, before the car loop seats the cars on the ground: city/motorcade.js)
      if (!playing()) return; dt = Math.min(0.1, dt || 0); if (V.phase) V.t += dt; acc += dt; if (acc >= 0.5) { const s = acc; acc = 0; look(s); }
      const k = K(); if (!V.phase || !k) return;
      if (V.phase === "coming") { if (drive(k, dt, V.stop)) { V.phase = "greet"; V.t = 0; V.fin = null; outOfCar(k); } }
      else if (V.phase === "going" || V.phase === "back") drive(k, dt, V.end);
      else if (V.phase === "greet" && V.fin != null && !V.hold9 && (V.fin -= dt) <= 0) { V.fin = null; goIn(); }
    });
    CBZ.onUpdate(91.3, function (dt) { if (V.shake) shakeStep(dt || 0); if (V.guard.length) saluteStep(dt || 0); });      // (after everybody's arms have been posed)
  }

  CBZ.stateVisit = {
    sendHome: sendHome, guest: function () { return V.phase && V.phase !== "off" && V.phase !== "back" ? V.head : null; },      // (for the crowd at the gate)
    invite: invite, canAsk: canAsk, mood: mood, plan: function () { return book().plan || null; }, person: person, takeBack: takeBack, shake: shake,
    cars: function () { return V.cars.length ? V.cars.map(function (q) { return q.c; }) : null; }, ped: function () { return V.ped; }, partner: function () { return V.partner; }, spot: function () { const k = K(), d = k && k.door(); return d ? { x: d.x, z: d.z - 4.2 } : null; },
    state: function () { return { phase: V.phase, cid: V.cid, t: +V.t.toFixed(1), s: Math.round(V.s), gate: Math.round(V.gate || 0), stop: Math.round(V.stop || 0), v: +V.v.toFixed(1), cars: V.cars.length, guard: V.guard.filter(Boolean).length, stands: !!V.stands, met: !!V.met, hand: V.shake ? +(V.shake.t || 0).toFixed(2) : null, how: V.how || null }; },
    // for a film, and for whoever cannot wait until seven
    now: function (cid, s) { const b = book(), H = HS(), L = H.list(); cid = cid || (L[0] || {}).cid; if (!cid || !H.of(cid) || V.phase) return false; b.plan = { cid: cid, t: now() + (s == null ? 40 : s) / (secs(1) || 2880), sid: H.of(cid).sid, asked: day() }; return true; },
    _in: { leave: leave, walk: walk, speak: speak, news: news, tell: tell, unseen: unseen, hyp: hyp, door: function () { const k = K(); return k ? k.door() : null; }, hall: inside, book: book, safe: safe, unpost: unpost, shut: shut },
    stop: function () { if (!V.phase) { book().plan = null; return; } dropGuard(true); gone(true); end("off"); }, _V: V,
  };
})();
