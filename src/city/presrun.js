/* ============================================================
   city/presrun.js — A PRESIDENT ON THE RUN.

   The army has his house and has not got him (city/presjunta.js "partial"; city/prestunnel.js is one way it comes to
   that). He is still President. Civil war (city/civilwar.js) gives the General Fort Brandt and what went with him, and
   the front (city/frontline.js) goes on by itself. What this file adds is that it depends on him.

   THEY ARE WAITING TO SEE WHETHER HE IS ALIVE. Four battalions and the air wing have not said which side they are on.
   Nobody fights with them: they stand in their barracks. Every day on which nobody has heard him, one of them goes over
   to the General.
   HE HAS TO BE HEARD. Not by telephone: at the Capitol or in front of City Hall, where people and a camera can see that
   he stands there. It is the address the game has (city/address.js), with what a man says on such a day among the things
   he can say. When it is over each of them decides: by how the country thinks of him (approval), by what the army
   thinks of him, by what he has just said. Whoever comes over is on his side at the next battle; and a few of them
   come to him, there and then, and stay with him.
   ONE FRIEND. A country that likes him rings him up, or he rings (city/phone_apps.js, the leaders). He may ask for one
   thing: money and arms, or a way over the border.

   HOW IT ENDS. His troops win the war (or it ends with a line across the map) and he walks back up the steps of his own
   house. Or he crosses the border of the one who promised him a way, stays there, and is no longer President. Or they
   find him first: shot, or with his hands up.

   State is plain data in the world's ledger (cityWorldEnsure().presRun), so it is saved with it.
   COST: nothing while he is not on the run; then a look every half second.
   PUBLIC  CBZ.presRun = { on, start(o), near(), words(), ask(cid), heard(), state(), stop(why), step(dt) }
   LOAD    after city/address.js, city/dissent.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.presRun) return;
  const g = CBZ.game || (CBZ.game = {}), PLACE_R = 16, FRIEND = 15;
  const NAMES = ["First Battalion", "Second Battalion", "Third Battalion", "Fourth Battalion", "Air Wing"];
  const X = { look: 0, said: [], live: false, want: false, home: false, wired: false, at: null, after: null };           // of this session only
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function clamp(a, b, v) { return v < a ? a : v > b ? b : v; }
  function P() { return CBZ.player; }
  function book() { return CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g; }
  function R() { const r = book().presRun; return r && r.on ? r : null; }
  function day() { return CBZ.worldDay ? CBZ.worldDay() | 0 : 0; }
  function seat() { const h = CBZ.gov && CBZ.gov.holds ? safe(function () { return CBZ.gov.holds(); }, null) : null; return h && h.kind === "country" ? h : null; }
  function rec(id) { return CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; }
  function nameOf(id) { const r = rec(id); return (r && r.name) || id; }
  function mil(id) { return CBZ.polwar && CBZ.polwar.militaryOf ? CBZ.polwar.militaryOf(id) : null; }
  function news(t, o) { const O = CBZ.presidentOffice; if (O && O.news) safe(function () { O.news(t, Object.assign({ kind: "breaking", cat: "NATION" }, o || {})); }); else if (CBZ.cityFeed) CBZ.cityFeed(t); }
  function radio(t) { if (CBZ.speech && CBZ.speech.phone) safe(function () { CBZ.speech.phone(t, { secs: 3.8 }); }); }
  function count(n) { return n < 1000 ? String(n) : (n / 1000).toFixed(1).replace(/\.0$/, "") + " thousand"; }
  function h01(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; }
  function list(L) { return L.length < 2 ? L.join("") : L.slice(0, -1).join(", ") + " and " + L[L.length - 1]; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  // o: { general: {name}, rebelId }
  function start(o) {
    const h = seat(), m = h && mil(h.id); if (R() || !h || !m || !o || !o.rebelId) return false;
    // half of what is left to him has not made up its mind
    const s = Math.round(m.soldiers * 0.5), p = Math.round((m.planes || 0) * 0.5), U = NAMES.map(function (n, i) { return { name: n, men: i < 4 ? Math.round(s * [0.3, 0.27, 0.23, 0.2][i]) : 0, planes: i < 4 ? 0 : p, side: null }; }).filter(function (u) { return u.men > 0 || u.planes > 0; });
    U.forEach(function (u) { m.soldiers -= u.men; m.planes -= u.planes; });
    book().presRun = { on: true, day0: day(), lastDay: day(), seat: h.id, rebels: o.rebelId, general: (o.general && o.general.name) || "the General", units: U, heard: null, asked: null, border: null, told: {}, t: 0 };
    X.said = []; X.want = false; X.live = false; X.after = null; warm(); return true;
  }
  // the war's engine and the trucks they come in are files that load when somebody asks: now, and not when he has spoken
  function warm() { const A = CBZ.army; if (!A || X.warm) return; X.warm = true; for (const f of [function () { return A.load && A.load(); }, function () { return A.loadUnits && A.loadUnits(["hmmwv", "jltv"]); }, function () { return CBZ.presJunta && CBZ.presJunta.kit && CBZ.presJunta.kit.prepare(); }]) safe(function () { const q = f(); if (q && q.then) q.then(function () {}, function () { X.warm = false; }); }); }
  function waiting(r) { return r.units.filter(function (u) { return !u.side; }); }
  function goes(r, u, side) {                                        // "his" | "theirs" | "home"
    u.side = side; const m = side === "his" ? mil(r.seat) : side === "theirs" ? mil(r.rebels) : null; if (m) { m.soldiers += u.men; m.planes = (m.planes || 0) + u.planes; }
  }

  // ---- where he can be heard ---------------------------------------------------------------------------------
  function places() { return CBZ.address && CBZ.address.places ? (safe(function () { return CBZ.address.places(); }, []) || []).filter(function (p) { return (p.id === "capitol" || p.id === "cityhall") && p.at; }) : []; }
  function near() { const p = P(); if (!p || !p.pos || p.driving || p._aircraft) return null; const L = places(); for (let i = 0; i < L.length; i++) if (dist(L[i].at, p.pos) < PLACE_R) return L[i]; return null; }
  // what a man says on such a day (city/address.js puts them before everything else)
  function words() {
    const r = R(); if (!r || r.heard) return []; const G = r.general, L = [
      { verb: "alive", kind: "promise", tid: "alive", label: "Prove alive", line: "They told you I was dead. I'm standing right here, and I'm still your President.", w: 40, heat: 6, headline: "The President is alive and speaks at " + ((near() || {}).name || "the Capitol") },
      { verb: "oath", kind: "praise", tid: "army", institution: "army", label: "To the soldiers", line: "To every soldier listening: you swore an oath to this country, not to a general. Keep it.", w: 39, heat: 5, headline: "President calls on the army to stay loyal" },
      { verb: "traitor", kind: "promise", tid: "trial", label: "Name the traitor", line: G + " is a traitor, and he's going to stand trial. So will everyone who helps him.", w: 38, heat: 6, headline: "The President calls " + G + " a traitor" },
      { verb: "mercy", kind: "promise", tid: "mercy", label: "Let them come home", line: "Any soldier who stops fighting today can go home tonight. No charges, no questions asked.", w: 37, heat: 4, headline: "President offers amnesty to soldiers who surrender" }];
    return L.map(function (s) { return Object.assign({ pleases: "all", target: { kind: s.kind === "praise" ? "institution" : "promise", id: s.tid, name: s.tid === "army" ? "the army" : s.label } }, s); });
  }
  function begin() { const p = near(); if (!R() || !p || !CBZ.address) return false; const r = CBZ.address.begin({ set: "street", reason: "alive" }); X.live = !!(r && r.ok); X.at = p; X.said = []; return X.live; }
  function onAddress(e) {
    const r = R(); if (!r || !e) return; if (e.phase === "start") { X.live = true; X.at = near(); return; } if (e.phase !== "end" || !X.live) return; X.live = false; if (!e.said || !e.said.length || (P() && P().dead)) return;
    X.said = e.said.map(function (q) { return q.verb; }); heard();
  }
  /* EACH OF THEM DECIDES. `share` is how much of an undecided army a President like this one can expect; every unit has
     its own mark on that scale, always the same one in this war. */
  function share(r) {
    const c = rec(r.seat), ap = c && c.approval != null ? +c.approval : 50, army = CBZ.politics && CBZ.politics.instLoyalty ? CBZ.politics.instLoyalty("army") : 60, late = Math.min(0.2, (day() - r.day0) * 0.05); let v = 0.08 + ap * 0.0052 + army * 0.0026 - late;
    if (X.said.indexOf("alive") >= 0) v += 0.05; if (X.said.indexOf("oath") >= 0) v += 0.07; if (X.said.indexOf("traitor") >= 0) v += ap >= 50 ? 0.06 : -0.03; if (X.said.indexOf("martial") >= 0) v -= 0.08; return clamp(0.08, 0.97, v);
  }
  function heard() {
    const r = R(); if (!r || r.heard) return null; const v = share(r), L = waiting(r), his = [], theirs = []; r.heard = { day: day(), at: X.at ? X.at.name : null, share: +v.toFixed(2) };
    L.forEach(function (u, i) { const mark = 0.25 + 0.15 * i + (h01(u.name + r.rebels + r.day0) - 0.5) * 0.2; if (v > mark) { goes(r, u, "his"); his.push(u); } else if (v > mark - 0.12) goes(r, u, "home"); else { goes(r, u, "theirs"); theirs.push(u); } });
    // and those who followed the General and would rather not have
    let back = 0; if (X.said.indexOf("mercy") >= 0) { const m = mil(r.rebels); if (m) { back = Math.round(m.soldiers * (0.05 + v * 0.12)); m.soldiers -= back; } }
    const n = his.reduce(function (a, u) { return a + u.men; }, 0), nm = function (Q) { return list(Q.map(function (u) { return "the " + u.name; })); };
    news(n ? count(n) + " soldiers come out in support of the President" : his.length ? "The " + his[0].name + " comes out in support of the President" : "Army stays in its barracks after the President's speech", { sub: theirs.length ? "But " + nm(theirs) + (theirs.length > 1 ? " go" : " goes") + " over to " + r.general : back ? count(back) + " of " + r.general + "'s men walk home" : "" });
    X.after = [{ t: 4, f: function () { radio(his.length ? nm(his).replace(/^t/, "T") + (his.length > 1 ? " are" : " is") + " with you, sir. Everybody heard the speech." : "Nobody's moving, sir. They heard you, but they're not coming."); } }];
    if (his.length) X.after.push({ t: 11, f: function () { radio("Some of them are on their way to you now, sir. Stay where you are."); } }, { t: 14, f: function () { X.want = true; } });
    else if (r.border == null) X.after.push({ t: 11, f: function () { radio("Then we need help from another country, sir. Or you need to get across the border."); } });
    r.his = his.length; return { his: his.map(function (u) { return u.name; }), theirs: theirs.map(function (u) { return u.name; }), share: r.heard.share, back: back };
  }

  /* A FEW OF THEM COME TO HIM: two lorries on the road that leads to him, a dozen men who climb out over the tailgate and
     stay round him. They are people of this city like his agents (the war's own soldiers walk in formation at a parade's
     pace, and stood seventeen metres off: the real engine, own.mjs). Into his car go as many as it has seats; the others
     mount up again and go home. */
  const E = { on: false, cars: [], men: [], P: null, s: 0, v: 0, end: 0, t: 0 }, V = 15, SPACE = 13;
  function escort() {
    const r = R(), p = P(), K = CBZ.motorcade && CBZ.motorcade.kit, J = CBZ.presJunta && CBZ.presJunta.kit, G = CBZ.roadGraph; if (!r || !p || !p.pos || !J || !K || !G || E.on) return; let from = null, bd = 1e9; const rs = (CBZ.city && CBZ.city.arena && CBZ.city.arena.roads) || [];
    for (let i = 0; i < rs.length; i++) { const q = rs[i]; if (!q || !isFinite(q.x)) continue; const half = Math.max(0, (q.len || 0) / 2 - 10); for (let s = -half; s <= half; s += 45) { const at = { x: q.x + (q.vertical ? 2 : s), z: q.z + (q.vertical ? s : 2) }, d = dist(at, p.pos); if (d < 170 || d > 460) continue; const w = Math.abs(d - 240) + (CBZ.unseen && !CBZ.unseen({ x: at.x, z: at.z, r: 3.5, h: 3.1 }) ? 300 : 0); if (w < bd) { bd = w; from = at; } } }
    if (!from) return false; const way = safe(function () { return K.roadRoute(from, { x: p.pos.x, z: p.pos.z }); }, null); if (!way || !way.pts || way.pts.length < 2) return false; const path = safe(function () { return G.path(way.pts, way.radii && way.radii.length === way.pts.length ? way.radii : way.pts.map(function () { return 6; })); }, null); if (!path || !(path.len > 40)) return false;
    // they stop on the road, where it comes nearest to him, and not on the lawn
    let end = path.len, best = 1e9; for (let s = 30; s <= path.len; s += 3) { const a = G.pathAt(path, s), d = Math.hypot(a.x - p.pos.x, a.z - p.pos.z) + (CBZ.roadSegmentAt && !CBZ.roadSegmentAt(a.x, a.z, 1) ? 400 : 0); if (d < best) { best = d; end = s; } }
    const n = CBZ.deviceClass === "phone" || CBZ.isMobileDevice ? 4 : 6; Object.assign(E, { on: true, cars: [], men: [], P: path, s: SPACE + 8, v: 8, end: Math.max(SPACE + 12, end - 2), t: 0, out: false });
    for (let i = 0; i < 2; i++) { const a = G.pathAt(path, Math.max(0, E.s - i * SPACE)), c = J.lorry({ x: a.x, z: a.z, h: a.h }); if (!c) continue; c._junta = false; const m = own(J, a.x, a.z); if (m && K.seatIn && safe(function () { return K.seatIn(m, c, "driver"); }, false)) c.npcDriver = m;        /* (a car with a driver does not go to sleep: a phone hides one that stands a hundred and fifteen metres off, vehicles.js sleepable) */ E.cars.push({ car: c, off: -i * SPACE, driver: m, men: n, t: 0.6 + i * 0.35 }); }
    if (!E.cars.length) { E.on = false; return false; } return true;
  }
  // the men on the benches, and down over the tailgate when it stands (city/presjunta.js)
  function beds(J, dt) { for (const q of E.cars) J.bed(q, dt, { out: E.out, make: function (x, z, key, n) { return own(J, x, z, { weapon: n % 4 ? "Rifle" : "SMG" }, key); }, down: function (m) { E.men.push({ p: m, i: E.men.length, seen: 0 }); } }); }
  function own(J, x, z, o, key) { const m = J.soldier(x, z, Object.assign({ src: "presrun" }, o || {}), key); if (!m) return null; m.organization = "military"; m._presStorm = false; m._campaignTarget = false; m._hisOwn = true; m._order = { kind: "own" }; return m; }
  function lorryDown(q) { return !q.car || q.car.dead || q.car._husk || (q.car.engineHp != null && q.car.engineHp <= 0); }
  function escortStep(dt) {
    const p = P(), K = CBZ.motorcade.kit, J = CBZ.presJunta.kit, G = CBZ.roadGraph; E.t += dt; const r = R();
    if (!E.out) {
      const want = Math.min(V, Math.sqrt(2 * 2.6 * Math.max(0, E.end - E.s))); E.v = want > E.v ? Math.min(want, E.v + 2.4 * dt) : Math.max(want, E.v - 5 * dt); E.s = Math.min(E.end, E.s + E.v * dt); let live = 0;
      for (const q of E.cars) { if (lorryDown(q)) continue; live++; const a = G.pathAt(E.P, Math.max(0, E.s + q.off)); safe(function () { K.poseCar(q.car, { x: a.x, z: a.z, h: a.h }, E.v); }); J.look(q.car, E.v, dt); }
      beds(J, dt);
      if (!live) { escortOff(); return; } if (E.s < E.end - 0.4) return; E.out = true; E.t = 0; for (const q of E.cars) if (!lorryDown(q)) { q.car.v = 0; q.car.vx = q.car.vz = 0; }
    }
    beds(J, dt); for (const q of E.cars) if (!lorryDown(q)) J.look(q.car, 0, dt);
    if (r && !r.told.arrived && E.men.length > 2) { r.told.arrived = 1; const m = E.men[0].p; if (CBZ.citySay && !m.dead) safe(function () { CBZ.citySay(m, "Mr. President! First Battalion's with you, sir.", "#f2e6c8", 3.2); }); }
    // who is after him?
    if ((E.lookT = (E.lookT || 0) - dt) <= 0) { E.lookT = 0.4; E.foe = null; const A = (CBZ.city && CBZ.city.playerActor) || p, L = CBZ.cityPeds || []; let b = 45; for (let i = 0; i < L.length; i++) { const q = L[i]; if (!q || q.dead || q.ko > 0 || !q.pos || q._hisOwn || !(q._presStorm || q.rage === A || q.rage === p || (q.rage && q.rage._hisOwn))) continue; const d = dist(q.pos, p.pos); if (d < b) { b = d; E.foe = q; } } }
    const ang = p.vx || p.vz ? (E.a = Math.atan2(p.vx, p.vz)) : E.a || 0, B = CBZ.boarding, car = p.driving && p._vehicle; let left = 0;
    for (let i = E.men.length - 1; i >= 0; i--) {
      const e = E.men[i], q = e.p; if (!q || q.dead || !q.pos) { E.men.splice(i, 1); continue; } if (q.ko > 0) continue; left++; const d = dist(q.pos, p.pos);
      if (B && B.seatOf && B.seatOf(q)) { if (!car && (e.t = (e.t || 0) - dt) < 0 && B.alight) { e.t = 2; safe(function () { B.alight(q); }); } continue; } if (q._cbzArc) continue;
      if (car && B && B.board && d < 40) { if ((e.t = (e.t || 0) - dt) < 0 && e.i < 3) { e.t = 1.6; q._order = null; q.moveOrder = null; safe(function () { B.board(q, car, { role: "guard", run: true }); }); } if (e.i < 3) continue; }
      q._order = q._order || { kind: "own" }; if (E.foe) { if (q.rage !== E.foe) { q.controlled = false; q.moveOrder = null; q.rage = E.foe; q.state = "fight"; } continue; } if (q.rage) { q.rage = null; if (q.state === "fight") q.state = "walk"; }
      if (d > 130 && (!CBZ.leave || !CBZ.leave.unseen || safe(function () { return CBZ.leave.unseen(q.pos); }, true))) { q._order = null; if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(q, { tag: "own" }); }); E.men.splice(i, 1); continue; }
      // two rings of them: four close, the others further out, each at his own place
      const ring = e.i < 4 ? 3.4 : 6.6, a = ang + (e.i < 4 ? e.i * Math.PI / 2 + 0.78 : (e.i - 4) * Math.PI / 4 + 0.39), x = p.pos.x + Math.sin(a) * ring, z = p.pos.z + Math.cos(a) * ring, dd = Math.hypot(x - q.pos.x, z - q.pos.z);
      q.controlled = true; q.staffPost = null; q.path = null; q.pause = 0; if (q.state !== "fight") q.state = "walk"; q.moveOrder = { x: x, z: z, speed: dd > 9 ? 5.2 : dd > 2.5 ? 3.2 : dd > 0.7 ? 1.7 : 0, stop: 0.4, face: dd > 0.7 ? null : a, strafe: false, vffX: 0, vffZ: 0, leg: false, t: CBZ.now || 0 }; if (q.target && q.target.set) q.target.set(x, 0, z);
    }
    if (E.t > 12 && !left && !E.cars.some(function (q) { return J.aboard(q) > 0; })) escortOff();
  }
  function escortOff() { E.on = false; for (const q of E.cars) CBZ.presJunta.kit.empty(q); for (const q of E.cars) if (q.car && q.car.npcDriver === q.driver) q.car.npcDriver = null; for (const q of E.cars) if (q.driver && !q.driver.dead) { const K = CBZ.motorcade && CBZ.motorcade.kit; if (K && K.unseat) safe(function () { const h = q.car.heading || 0; K.unseat(q.driver, q.car.pos.x + Math.cos(h) * 2.2, q.car.pos.z - Math.sin(h) * 2.2); }); E.men.push({ p: q.driver, i: 99 }); } for (const e of E.men) { const q = e.p; if (!q || q.dead) continue; q._order = null; q.moveOrder = null; q.controlled = false; if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(q, { tag: "own" }); }); } E.men = []; for (const q of E.cars) if (q.car) { q.car.persist = false; q.car.parked = true; q.car.abandoned = true; } E.cars = []; }

  // ---- one friend ---------------------------------------------------------------------------------------------
  function rel(a, b) { return CBZ.relations && CBZ.relations.get ? safe(function () { return +CBZ.relations.get(a, b); }, 0) : 0; }
  /* HE IS THE MAN WHO CAME TO DINNER (city/headsofstate.js: the same page in the ledger, the same name and face). Who gave
     you his word in your office keeps it; who stood alone on your steps has not forgotten that either. */
  function head(cid) { const H = CBZ.headsOfState; return H ? safe(function () { return { m: H.mem(cid), h: H.of(cid) }; }, null) : null; }
  function word(cid) { const q = head(cid); return q && q.h ? (q.m.promise != null ? 30 : 0) + (q.m.like || 0) * 0.3 : 0; }
  function friend() { const r = R(); if (!r || !CBZ.polity || !CBZ.polity.list) return null; const L = CBZ.polity.list("country").filter(function (c) { return c.id !== r.seat && c.id !== r.rebels && !/_rebels_/.test(c.id); }).map(function (c) { return { id: c.id, v: rel(r.seat, c.id) + word(c.id) }; }).sort(function (a, b) { return b.v - a.v; }); return L[0] && L[0].v >= FRIEND ? L[0].id : null; }
  // the leader's side of the call: { line, choices } for city/phone_apps.js, or null (an ordinary call)
  function ask(cid) {
    const r = R(); if (!r) return null; const v = rel(r.seat, cid) + word(cid), q = head(cid), m = (q && q.m) || {};
    if (r.asked) return { line: r.asked.id === cid ? (r.asked.what === "arms" ? "The help I promised is on its way. Good luck." : "The offer still stands. You can come here.") : "You already asked somebody else for help. I'm staying out of it.", choices: [] };
    if (v < FRIEND) return { line: v <= -40 ? r.general + " called me before you did, and I told him good luck." : m.said && m.said.alone != null && !m.met ? "I came to see you once and you didn't even come to the door. Good luck." : "I'm sorry, but we have to deal with whoever controls the capital.", choices: [] };
    return { line: m.promise != null ? "You're alive! Thank God. I gave you my word, and I meant it. I can only do one thing without people noticing. What do you need?" : m.met ? "You're alive! Thank God. I can do one thing for you before anyone notices. What do you need?" : "You're alive! I can do one thing for you before anyone notices. What do you need?", choices: [
      { id: "arms", label: "Get weapons", run: function () { return arms(cid); } }, { id: "way", label: "Cross border", run: function () { return way(cid); } }, { id: "later", label: "Wait", run: function () { return { ok: true, line: "Okay, but don't wait too long." }; } }] };
  }
  function arms(cid) {
    const r = R(), a = rec(cid), b = r && rec(r.seat), m = r && mil(r.seat); if (!r || r.asked || !a || !b) return { ok: false, why: "The line went dead." }; const pay = Math.min(a.treasury || 0, Math.round(clamp(4000, 90000, (a.treasury || 0) * 0.12)));
    a.treasury = (a.treasury || 0) - pay; b.treasury = (b.treasury || 0) + pay; if (m) { m.missiles = (m.missiles || 0) + 6; m.readiness = clamp(0, 1, (m.readiness || 0.5) + 0.2); } r.asked = { id: cid, what: "arms", paid: pay }; if (CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(r.seat, cid, "aid", 12); });
    news(nameOf(cid) + " sends the President money and arms", { cat: "WORLD" }); return { ok: true, line: "The planes leave tonight. We're sending rockets, rifles, and money to pay your troops." };
  }
  function way(cid) {
    const r = R(); if (!r || r.asked) return { ok: false, why: "The line went dead." }; r.asked = { id: cid, what: "border" }; r.border = cid; return { ok: true, line: "My border guards know what you look like. Get to us and you'll be safe." };
  }

  // ---- they look for him ---------------------------------------------------------------------------------------
  /* The army's own hunt (city/armyhunt.js) from the gate of his own house, two trucks at a time, until battalions of his
     stand between him and them. They begin where he was last seen: at the lock-up, if somebody came out of the ground
     behind him, else at the house, and that is a lot of streets. */
  function hunted() { const r = R(); if (!r || r.won || X.abroad || (r.heard && r.his > 0) || r.t < 22 || (CBZ.presTunnel && CBZ.presTunnel.inside()) || !X.gate) return null; Q.side = r.rebels; Q.from = X.gate; return Q; }
  const Q = { side: null, from: null };
  function gate() {
    const s = CBZ.presidency && CBZ.presidency.site ? safe(CBZ.presidency.site, null) : null, p = P(), lk = g.cityLastKnown; X.gate = s && s.gate ? { x: s.gate.x, z: s.gate.z } : null; if (!X.gate || !p) return;
    // (nobody has seen where he went; somebody has seen which way: halfway there, no further than two hundred and fifty metres from the gate)
    if (!lk || !(CBZ.now - (lk.t || 0) < 20000)) { const dx = p.pos.x - X.gate.x, dz = p.pos.z - X.gate.z, l = Math.hypot(dx, dz) || 1, d = Math.min(250, Math.max(70, l * 0.5)); g.cityLastKnown = { x: X.gate.x + dx / l * d, z: X.gate.z + dz / l * d, t: CBZ.now }; }
    if (CBZ.wayOut && CBZ.wayOut.describe) safe(CBZ.wayOut.describe);                                       // (what he looked like when he went)
  }
  /* EVERYBODY KNOWS HIS FACE. On foot among people by day somebody has rung them within a quarter of a minute; in a car,
     in other clothes, in the dark or where nobody is, not. */
  function tip(r, p, dt) {
    if ((X.tipT = (X.tipT || 0) - dt) > 0) return; if (p.driving || p._vehicle || p._aircraft || !hunted()) { X.face = 0; return; } const L = CBZ.cityPeds || [], B = CBZ.brain && CBZ.brain.perception, R0 = CBZ.wayOut ? safe(function () { return CBZ.wayOut.range(18, "police"); }, 18) : 18; let n = 0, who = null;
    for (let i = 0; i < L.length && n < 3; i++) { const q = L[i]; if (!q || q.dead || !q.pos || q.ko > 0 || q.asleep || q._presStorm || q.armyUnit || q._order || q._presStaff || q._protUnit) continue; if (Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) > R0) continue; if (B && B.sees && !safe(function () { return B.sees(q, p, { range: R0, eyeY: 1.5, targetY: 1.3 }); }, false)) continue; n++; who = q; }
    X.face = Math.max(0, (X.face || 0) + (n ? dt * Math.min(2, 0.7 + n * 0.3) : -dt * 0.7)); if (X.face < 13) return; X.face = 0; X.tipT = 50; g.cityLastKnown = { x: p.pos.x, z: p.pos.z, t: CBZ.now }; if (who && CBZ.citySay) safe(function () { CBZ.citySay(who, "That's him. That's the President!", "#f2e6c8", 2.4); });
    if (!r.told.tip) { r.told.tip = 1; X.after = (X.after || []).concat([{ t: 3, f: function () { radio("Somebody tipped them off, sir. They know where you are. You need to move."); } }]); }
  }

  // ---- how it ends -----------------------------------------------------------------------------------------------
  function days(r) { const d = Math.max(0, day() - r.day0); return d < 1 ? "hours after they took his house" : d === 1 ? "a day after they took his house" : d + " days after the army forced him out"; }
  function after(r) { if (CBZ.civilwar && CBZ.civilwar.settle) safe(function () { CBZ.civilwar.settle(r.seat); }); }
  // 1. the war is over, and he is still President: the house is his
  function won(r, p) {
    if (!r.won) {
      if (!CBZ.civilwar || !CBZ.civilwar.fractureOf || CBZ.civilwar.fractureOf(r.seat)) return; const c = rec(r.rebels); r.won = c && c.kind === "country" ? "line" : "all"; r.t = Math.max(r.t, 25);
      news(r.won === "all" ? r.general + "'s soldiers lay down their arms" : "The fighting's over. " + r.general + " still controls part of the country", { sub: "The White House is empty" }); X.after = (X.after || []).concat([{ t: 3, f: function () { radio(r.won === "all" ? "It's over, sir. They surrendered. The White House is empty, so you can go home." : "It's over, sir. He keeps the fort, and you get everything else. You can go back to the White House."); } }]);
    }
    const s = CBZ.presidency && CBZ.presidency.site ? safe(CBZ.presidency.site, null) : null, D = s && s.security && s.security.doors && s.security.doors.mansion; if (!s) return;
    if (X.home && CBZ.dissent && CBZ.dissent.leaveSeat && (!CBZ.leave || !CBZ.leave.unseen || safe(function () { return CBZ.leave.unseen({ x: s.cx, y: 0, z: s.cz }); }, true) || Math.hypot(s.cx - p.pos.x, s.cz - p.pos.z) > 200)) { CBZ.dissent.leaveSeat(); X.home = false; }
    // his people have heard it too: they stand at the gate when he comes
    if (!r.told.crowd && s.gate && dist(s.gate, p.pos) < 420 && CBZ.address && CBZ.address.rally) { r.told.crowd = 1; safe(function () { CBZ.address.rally("mansion", { own: true }); }); }
    if (D && !p.driving && dist(D, p.pos) < 5.5 && (p.pos.y || 0) < 4) homeAgain(r);
  }
  function homeAgain(r) {
    const c = rec(r.seat); r.ending = "home"; if (CBZ.approvalSet && c) safe(function () { CBZ.approvalSet(c, clamp(0, 100, (c.approval || 50) + 10)); }); if (CBZ.politics && CBZ.politics.instFloor) safe(function () { CBZ.politics.instFloor("army", 85); });
    news("The President has returned to the White House"); card("MORNING EDITION", "THE PRESIDENT IS HOME", r.won === "all" ? r.general + "'s war is over" : "The country is still divided", "He walked back into the White House, " + days(r) + "." + (r.heard ? " He gave a speech at " + (r.heard.at || "the Capitol") + ", and people showed up to support him." : "")); stop("home");
  }
  function card(eyebrow, title, sub, body) { if (CBZ.campaignUI && CBZ.campaignUI.takeover) setTimeout(function () { safe(function () { CBZ.campaignUI.takeover({ eyebrow: eyebrow, title: title, sub: sub, body: body }); }); }, 1800); }
  // 2. over the border. He is asked: whoever drives across a line by mistake has not given up his country
  function border(r, p) {
    const at = CBZ.countryAt ? safe(function () { return CBZ.countryAt(p.pos.x, p.pos.z); }, null) : null; if (!at) return; const was = X.abroad; X.abroad = at !== r.seat && at !== r.rebels;
    if (!X.abroad) { X.asked = false; return; } if (!was && at !== r.border) { radio("You made it across the border, sir. They can't follow you here, but nobody here is expecting you either."); return; }
    if (at !== r.border || X.asked || r.won || !CBZ.campaignUI || !CBZ.campaignUI.say) return; X.asked = true; const A = CBZ.phoneApps, L = A && A.contacts ? (safe(function () { return A.contacts(); }, []) || []).filter(function (k) { return k.id === "leader:" + at; })[0] : null;
    let q = null; try { q = CBZ.campaignUI.say(L ? L.name : nameOf(at), "You're safe. They won't follow you here. But if you stay, you can't go back to being President. What do you want to do?", [{ id: "stay", label: "Stay", dir: "left" }, { id: "back", label: "Go back", dir: "right" }], { phone: true }); } catch (e) { q = null; }
    if (q && q.then) q.then(function (c) { const k = c && typeof c === "object" ? c.id : c; if (k === "stay" && R() === r && X.abroad) exile(r, at); else if (k === "back") radio("Okay. Good luck, Mr. President."); });
  }
  function exile(r, at) {
    r.ending = "exile"; const G = r.general; putOut("fled over the border", "THE PRESIDENT IS GONE", "He crossed into " + nameOf(at) + ", " + days(r) + ", and he isn't coming back. " + G + " is now in charge."); news("The President is in " + nameOf(at) + ". " + G + " holds the country", { cat: "WORLD" }); after(r); stop("exile");
  }
  function putOut(how, title, line) { const Pz = CBZ.presidency; if (Pz && Pz.oust) safe(function () { Pz.oust({ how: how, title: title, line: line }); }); if (CBZ.presGame && CBZ.presGame.end) safe(function () { CBZ.presGame.end("coup"); }); }
  // 3. they find him first. With his hands up (city/wayout.js), he is theirs; shot, presidency.js writes the paper
  function taken(by) {
    const r = R(); if (!r) return false; r.ending = "taken"; if (by && !by.dead && CBZ.citySay && by.group) safe(function () { CBZ.citySay(by, "Get on your knees, Mr. President.", "#f2e6c8", 2.6); });
    putOut("taken by the army", "THE PRESIDENT IS TAKEN", "He surrendered to soldiers from his own army, " + days(r) + ". " + r.general + " is now in charge."); after(r); stop("taken"); if (CBZ.armyHunt && CBZ.armyHunt.home) safe(function () { CBZ.armyHunt.home(); });
    // (whose prison it is now is the General's business)
    setTimeout(function () { if (CBZ.cityBust && !(CBZ.player && CBZ.player.dead) && !g.busted) safe(function () { CBZ.cityBust({ peaceful: true, _noTake: true }); }); }, 1500); return true;
  }
  function died() { const r = R(); if (r) r.ending = "found"; }        // (the paper is being written this moment, and asks: step() closes the book)

  // ---- the days -------------------------------------------------------------------------------------------------
  function newDay(r) {
    if (r.heard) return; const L = waiting(r); if (!L.length) return; const u = L[L.length - 1]; goes(r, u, "theirs"); news("The " + u.name + " goes over to " + r.general, { sub: "The President is still missing" }); if (waiting(r).length) radio("The " + u.name + " switched sides, sir. They think you're dead. You need to let people see you.");
  }
  /* THEY HOLD HIS HOUSE: soldiers on the drive, there when he is near enough to see them (city/dissent.js has always
     put them there after a coup). */
  function house(r, p) {
    const s = CBZ.presidency && CBZ.presidency.site ? safe(CBZ.presidency.site, null) : null, D = CBZ.dissent; if (!s || !D || !D.holdSeat) return; const d = Math.hypot(s.cx - p.pos.x, s.cz - p.pos.z);
    // (they form up a hundred and eighty metres before his door: not while he looks at that lawn, or from so far that it is a dot)
    if (!X.home && d > 250 && d < 520 && (d > 430 || !CBZ.leave || !CBZ.leave.unseen || safe(function () { return CBZ.leave.unseen({ x: s.cx, y: 0, z: s.cz + 180 }); }, true)) && !(CBZ.presStorm && CBZ.presStorm.crowdOn && CBZ.presStorm.crowdOn())) { D.holdSeat(rec(r.seat), r.rebels); X.home = true; } else if (X.home && d > 620) { D.leaveSeat(); X.home = false; }
  }
  function verbs() {
    if (X.wired) return; const I = CBZ.interactions; if (!I || !I.registerZone || !CBZ.presidency || !CBZ.presidency.on) return; X.wired = true; CBZ.presidency.on("address", onAddress); CBZ.presidency.on("assassinated", function (e) { if (e && e.victim && e.victim.kind === "player") died(); });
    I.registerZone({ id: "presrun-speak", kind: "presrun", radius: PLACE_R, prio: 28, thumb: "armed", driving: false, find: function () { const r = R(); if (!r || r.heard || X.live) return null; return near() ? { x: P().pos.x, y: (P().pos.y || 0) + 1.2, z: P().pos.z } : null; },
      options: [{ id: "presrun-speak-e", slot: "e", prio: 40, campaignSafe: true, canShow: function () { return true; }, label: "Give speech", onSelect: begin }] });
  }
  function tell(r, k, at, line) { if (r.told[k] || r.t < at) return; r.told[k] = 1; const s = typeof line === "function" ? line() : line; if (s) radio(s); }
  function stop(why) { const r = R(); if (!r) return; r.on = false; r.over = why || "over"; X.after = null; X.abroad = X.asked = false; waiting(r).forEach(function (u) { goes(r, u, "his"); });       // (whoever still stood in barracks is the country's army again, whosever it is now)
    X.want = false; if (E.on) escortOff(); if (X.home) { X.home = false; if (CBZ.dissent && CBZ.dissent.leaveSeat) CBZ.dissent.leaveSeat(); } }

  function step(dt) {
    const r = R(); if (!r || g.mode !== "city" || g.state !== "playing") return; dt = Math.min(0.1, dt || 0); verbs(); if (!X.warm) warm(); const p = P(); if (!p || !p.pos) return;
    const below = !!(CBZ.presTunnel && CBZ.presTunnel.inside()); if (!below) r.t += dt;                    // (nobody tells him anything down there)
    if (X.after) for (let i = X.after.length - 1; i >= 0; i--) if ((X.after[i].t -= dt) <= 0) { const f = X.after[i].f; X.after.splice(i, 1); f(); }
    // (their lorry is a file too: they set out when it is there)
    if (X.want && !E.on && CBZ.presJunta && CBZ.presJunta.kit) { if (!CBZ.presJunta.kit.ready()) CBZ.presJunta.kit.prepare(); else if ((X.tryT = (X.tryT || 0) - dt) <= 0) { X.tryT = 3; if (escort()) X.want = false; } }
    if (E.on) escortStep(dt);
    if ((X.look -= dt) > 0) return; X.look = 0.5; if (r.ending === "found") { after(r); stop("found"); return; } const h = seat(); if (!h || h.id !== r.seat) { stop("no longer President"); return; } if (p.dead) return;
    if (day() !== r.lastDay) { r.lastDay = day(); newDay(r); }
    if (!below) { won(r, p); if (!r.on) return; border(r, p); if (!r.on) return; }
    if (!X.gate || X.of !== r) { X.of = r; X.gate = null; gate(); }
    if (!r.won) house(r, p); if (below || r.won || X.abroad) return;
    tip(r, p, 0.5); if (hunted()) tell(r, "hunt", 24, "They've got trucks out looking for you, sir. Stay off the main roads.");
    if (!r.heard) {
      tell(r, "wait", 6, function () { return waiting(r).length ? "Half the army hasn't picked a side yet, sir. They're waiting to find out if you're alive." : null; });
      tell(r, "where", 13, "Get to the Capitol or City Hall, sir. You need to speak where people can see you.");
      if (near()) tell(r, "here", 0, "This is it, sir. There's a camera here. Tell them.");
    }
    if (!r.asked && r.t > 38 && !r.told.ring) { r.told.ring = 1; const c = friend(), A = CBZ.phoneApps, q = c && ask(c), L = c && A && A.contacts ? (safe(function () { return A.contacts(); }, []) || []).filter(function (k) { return k.id === "leader:" + c; })[0] : null; if (q && A && A.ring) A.ring({ key: "presrun:" + c, id: "leader:" + c, name: L ? L.name : nameOf(c), role: nameOf(c), line: q.line, choices: q.choices, voicemail: "Is it true you're alive? Call me back." }); }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(39.33, step);
  CBZ.presRun = { hunted: hunted, taken: taken, on: function () { return !!R(); }, start: start, near: near, words: words, begin: begin, heard: heard, ask: ask, friend: friend, stop: stop, step: step, share: function () { const r = R(); return r ? share(r) : null; }, _X: X, _R: R, _E: E,
    state: function () { const r = R() || book().presRun; return r ? { on: !!r.on, over: r.over || null, won: r.won || null, ending: r.ending || null, t: Math.round(r.t), heard: r.heard, units: r.units.map(function (u) { return u.name + ": " + (u.side || "waiting"); }), asked: r.asked, soldiers: [mil(r.seat) && mil(r.seat).soldiers, mil(r.rebels) && mil(r.rebels).soldiers], escort: E.on ? { out: E.out, men: E.men.length, m: E.out ? null : Math.round(E.end - E.s) } : !!X.want, hunted: !!hunted(), at: (near() || {}).id || null } : null; } };
})();
