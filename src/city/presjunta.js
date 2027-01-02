/* ============================================================
   city/presjunta.js — THE ARMY COMES FOR THE PRESIDENT.

   OWNER: "storm in and search and kill the president or capture". A coup was a
   die thrown on a certain day (city/dissent.js) and a headline; the platoon
   stood on the lawn when it was all over. When he is at home it happens now,
   and what happens decides it:

     THE ROAD    two army lorries come up the access road, on the lane the
                 President's own cars come home on (city/motorcade.js).
     THE GATE    officers who are his shout, and the lorry goes through the bar.
                 Officers who are not lift it.
     THE COURT   they stop short of the fountain. The men are under the canvas,
                 where nobody sees them; they climb out over the tailgate, one at
                 a time, real people of this city.
     THE HOUSE   from there on it is the storm that a crowd makes
                 (city/president_storm.js crowd, with these men in place of the
                 mob's): the same doors, the same rooms, the same search, the
                 same hands on him. Only they carry rifles and break a door faster.
     HIS OWN     the less the Secret Service is his, the more of it is theirs, and
                 those know where he is.

   HOW IT ENDS is how that ends: held or dead, the General has the country; beaten
   back, the coup has failed; gone (over the wall, by helicopter, into a shelter)
   or never found, and the army is split and the country with it.

   THEY ARE NOT MEN OF THE STATE any more: organization "junta" and _presStorm from
   the first moment, or nobody in the house would fire at them, nor they at anybody
   (peds.js cityStateMan, ownhouse.js, protection.js friendly).

   PUBLIC  CBZ.presJunta = { can(), start(o), on(), state(), stop() }
             o: { general: {name, sid}, done(kind, how) } kind: success|partial|failure
   LOAD    after city/president_storm.js and city/motorcade.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.presJunta) return;
  const J = { on: false }, HALF = 3.5, GAP = 13, V_ROAD = 15, V_YARD = 8.5, FROM = 230;
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function site() { const s = CBZ.presidency && CBZ.presidency.site ? safe(CBZ.presidency.site, null) : null; return s && s.rect && s.gate && s.security && s.security.doors ? s : null; }
  function phone() { return CBZ.deviceClass === "phone"; }
  function inst(k) { const P = CBZ.politics; return P && P.instLoyalty ? +safe(function () { return P.instLoyalty(k); }, 85) : 85; }
  function him() { const c = CBZ.presidency && CBZ.presidency.current ? safe(CBZ.presidency.current, null) : null, P = CBZ.player; return c && c.kind === "player" && P && P.pos && !P.dead ? P : null; }
  function atHome() { const s = site(), P = him(), R = s && s.rect; return !!(R && P && P.pos.x > R.minX && P.pos.x < R.maxX && P.pos.z > R.minZ && P.pos.z < R.maxZ); }
  function can() { const S = CBZ.presStorm; return !!(!J.on && !(CBZ.presRun && CBZ.presRun.on()) && atHome() && S && S.crowd && !(S.active && S.active()) && CBZ.roadGraph && CBZ.motorcade && CBZ.motorcade.kit && CBZ.cityPostNpc && CBZ.game && CBZ.game.state === "playing"); }
  function news(t) { const O = CBZ.presidentOffice; if (O && O.news) safe(function () { O.news(t, { kind: "breaking", cat: "NATION" }); }); else if (CBZ.cityFeed) CBZ.cityFeed(t); }
  function say(p, t, s) { if (p && !p.dead && CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say(p, t, { force: true, secs: s || 2.6 }); }); else if (p && CBZ.citySay) CBZ.citySay(p, t, null, s || 2.6); }
  function radio(t) { if (CBZ.speech && CBZ.speech.phone) safe(function () { CBZ.speech.phone(t, { secs: 3.4 }); }); }

  // ---- the lorries, on the way the President's column comes home on ---------------------------------------
  function way(s, from_) {
    const G = CBZ.roadGraph, K = CBZ.motorcade.kit, gx = s.gate.x, gz = s.gate.z, L = s.layout, stop = Math.max(s.cz + 57, (L && isFinite(L.barrierZ) ? L.barrierZ : s.cz + 40) + 9), B = CBZ._militaryBase, from = B && (B.gate || B.center) || { x: gx, z: gz + 900 };
    let road = null; const R = safe(function () { return K.roadRoute(from, { x: gx - 2.5, z: gz + 6 }); }, null);
    if (R && R.pts && R.pts.length > 1) { const P = safe(function () { return G.path(R.pts, R.radii); }, null), e = P && G.pathAt(P, P.len); if (P && P.len > 60 && Math.hypot(e.x - gx, e.z - gz) < 40) { road = []; for (let q = Math.max(0, P.len - (from_ || FROM)); q < P.len - 6; q += 12) { const a = G.pathAt(P, q); road.push({ x: a.x, z: a.z }); } } }
    if (!road) { road = []; for (let q = 180; q > 10; q -= 30) road.push({ x: gx - 2.5, z: gz + q }); }
    const pts = road.concat([{ x: gx - 2.5, z: gz + 0.5 }, { x: gx - 2.5, z: gz - 8 }, { x: gx - 2.5, z: stop }]), P = G.path(pts, pts.map(function (_, i) { return i && i < pts.length - 1 ? 7 : 0; }));
    return { P: P, gate: G.projectS(P, gx - 2.5, gz), len: P.len };
  }
  /* THE LORRY'S MODEL is on the page only near the fort (city/unitmodels.js loads a unit when somebody wants one): the
     first coup in the real page never came, for want of a lorry. It is sent for the day the coup is planned
     (dissent.js), again when they set out, and if it never arrives they come on foot. */
  function prepare() { const M = CBZ.milModels; if (M && M.load && M.has && !M.has("truck")) safe(function () { const q = M.load(["truck"]); if (q && q.then) q.then(function () {}, function () {}); }); }
  function haveLorry() { const M = CBZ.milModels; return !!(M && M.has && M.has("truck")); }
  function lorry(q) {
    const M = CBZ.milModels, A = CBZ.city && CBZ.city.arena; if (!A || !A.root || !CBZ.cityRegisterVehicle) return null;
    const made = M && M.has && M.has("truck") ? safe(function () { return M.truck({ seed: 60 + (J.cars ? J.cars.length : 0) }); }, null) : null, g = made && made.group; if (!g) return null;
    g.position.set(q.x, 0, q.z); g.rotation.y = q.h; g.userData.dynamic = true; g.userData.milName = "Army Lorry"; if (g.userData.cabSeat) g.userData.cabinInfo = g.userData.cabSeat; A.root.add(g);
    const c = CBZ.cityRegisterVehicle(g, { body: "truck", style: "armylorry", heading: q.h, persist: true, color: 0x4a5238, dims: { width: 2.44, length: 6.93, height: 3.1, wheelbase: 4.17 }, model: { name: "Army Lorry", value: 78000, rarity: 0 } });
    if (!c) { A.root.remove(g); return null; }
    c.ai = false; c.parked = false; c.stolen = false; c._arenaRoot = A.root; c.name = "Army Lorry"; c._junta = true; c._unit = made.veh; return c;
  }
  function soldier(x, z, o) {
    const p = safe(function () { return CBZ.cityPostNpc(x, z, Object.assign({ aggr: 0.95, wealth: 0.4, src: "junta", job: "soldier", archetype: "soldier", armed: true, weapon: "Rifle", gender: "m", hp: 130, allowVisibleSpawn: true }, o)); }, null); if (!p) return null;
    p.organization = "junta"; p._presStorm = true; p._iOnly = true; p._campaignTarget = true; p.ammo = Math.max(p.ammo || 0, 120); if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(p); }); return p;
  }
  function tail(c, d) { const h = c.heading || 0; return { x: c.pos.x - Math.sin(h) * d, z: c.pos.z - Math.cos(h) * d }; }

  /* THE GATE. Who stands there decides whether it is opened or gone through; the arm is up after it either way. */
  function atGate() {
    if (J.gated) return; J.gated = true; const s = J.site, Pr = CBZ.protection, mine = J.ss >= 40, D = s.security.doors, doors = ["mansion", "wing"].filter(function (n) { return D[n]; }).map(function (n) { return { x: D[n].x, z: D[n].z, ox: -D[n].nx, oz: -D[n].nz, share: n === "mansion" ? 0.6 : 0.4 }; });
    const posts = Pr && Pr._presidential ? safe(function () { return Pr._presidential().posts; }, []) : [], at = posts.filter(function (u) { return u.role === "gate" && u.ped && !u.ped.dead; }).map(function (u) { return u.ped; });
    if (Pr && Pr.setGateOverrun) safe(function () { Pr.setGateOverrun(true); });
    if (mine) {
      if (at[0]) say(at[0], "Stop! Stop the truck!", 2); if (CBZ.sfxAt) safe(function () { CBZ.sfxAt("collapse", s.gate.x, s.gate.z, { vol: 0.7 }); });
      if (Pr && Pr.fallBack && doors.length) safe(function () { Pr.fallBack(doors); });
      if (Pr && Pr.alarm) safe(function () { Pr.alarm(s.gate.x, s.gate.z, "breach: army trucks are through the gate"); });
      radio("Two army trucks just went through the gate, sir. They're not ours."); news("Army trucks break through the gate of the White House.");
    } else { if (at[0]) say(at[0], "Let them through.", 2.2); radio("The gate just let two army trucks in, sir. Nobody asked me."); news("Army trucks roll into the grounds of the White House."); }
    J.log.push(Math.round(J.t) + "s gate " + (mine ? "rammed" : "opened"));
  }

  /* THE GENERAL SAYS IT ONCE, over the telephone: out with his hands empty, and nobody dies. */
  function ask() {
    const UI = CBZ.campaignUI, run = J.run; J.asked = true; J.askT = 0; if (!UI || !UI.say) return;
    const pr = safe(function () { return UI.say(J.general.name, "Mr. President. The army is at your door. Come out and nobody has to die for you.", [{ id: "no", label: "Refuse", dir: "left" }, { id: "out", label: "Surrender", dir: "right" }], { phone: true, cinematic: true, timeout: 9, silent: { as: "no" } }); }, null);
    if (pr && pr.then) pr.then(function (c) { const id = c && typeof c === "object" ? c.id : c; if (J.run !== run || !J.on || J.phase === "over" || id !== "out") return; J.log.push(Math.round(J.t) + "s he gives himself up"); J.gives = true; if (J.phase === "house" && CBZ.presStorm.giveUp) CBZ.presStorm.giveUp(); });
  }
  function storm() {
    const s = J.site, S = CBZ.presStorm, n = s.gate.z > s.cz ? 1 : -1; J.phase = "house";
    const ok = S.crowd({ army: true, source: take, gate: { x: s.gate.x, z: s.gate.z, ox: 0, oz: n }, what: "the coup", blood: 0, anger: 1, line: "It's over, sir. The army has the country now.", ended: ended });
    if (!ok) { finish("failure", "never got in"); return; }
    // his own, as far as they were ever his
    const k = Math.max(0, Math.min(0.5, (62 - J.ss) / 80)); J.turned = S.turnCoats ? S.turnCoats(k) : 0; if (J.turned) J.log.push(J.turned + " of his guard are theirs");
    J.log.push(Math.round(J.t) + "s into the house"); if (J.gives && S.giveUp) S.giveUp();
  }
  // the next of them who stand ready in the court; no band of two while the lorries still have men in them
  function take(n) { J.pool = J.pool.filter(function (p) { return p && !p.dead && !(p.ko > 0); }); if (J.left > 0 && J.pool.length < Math.min(n, 3)) return []; return J.pool.splice(0, n); }
  function ended(how) { finish(how === "killed" || how === "ousted" ? "success" : how === "driven" ? "failure" : "partial", how); }
  function finish(kind, how) {
    if (J.phase === "over") return; J.phase = "over"; J.kind = kind; J.how = how; J.overT = 0; J.log.push(Math.round(J.t) + "s over: " + kind + " (" + how + ")");
    const Pr = CBZ.protection; if (Pr && Pr.setGateOverrun && kind !== "success") safe(function () { Pr.setGateOverrun(false); if (Pr.fallBack) Pr.fallBack(null); });
    J.tellT = how === "killed" ? 3 : 0; if (!J.tellT) report();
  }
  // whoever asked is told. (Shot dead: when his death has been through the books and somebody sits in the chair, presidency.js)
  function report() { const f = J.done; J.done = null; if (f) { try { f(J.kind, J.how); } catch (e) { console.error("[junta]", e); } } }

  function start(o) {
    if (!can()) return false; const s = site(), W = way(s); if (!W || !W.P) return false; o = o || {};
    Object.assign(J, { on: true, run: (J.run | 0) + 1, phase: "call", each: o.each || (phone() ? 8 : 12), site: s, W: W, t: 0, v: V_ROAD, cars: [], men: [], pool: [], left: 0, general: o.general || { name: "The General" }, done: o.done || null, gated: false, asked: false, gives: false, askT: 0, how: null, kind: null, turned: 0, log: [], overT: 0, ss: inst("ss"), told: false });
    prepare(); J.lookT = 0; J.ways = {}; if (haveLorry() && outOfSight()) setOut(); return true;
  }
  /* THE LORRIES COME INTO THE WORLD WHERE NOBODY SEES IT: on the usual stretch of road, or if he is watching that,
     further back towards the fort. Watching both, they wait till he looks away. */
  function outOfSight() {
    if (!CBZ.unseen) return true;
    for (const from of [FROM, FROM * 2.5, FROM * 4]) {
      const W = J.ways[from] || (J.ways[from] = from === FROM ? J.W : way(J.site, from)); if (!W || !W.P) continue;
      if ([0, GAP].every(function (s) { const q = CBZ.roadGraph.pathAt(W.P, s); return CBZ.unseen({ x: q.x, z: q.z, r: 3.5, h: 3.1, waited: J.t }); })) { J.W = W; return true; }
    }
    return false;
  }
  function setOut() {
    const W = J.W, each = J.each; J.phase = "road"; J.s = GAP;
    for (let i = 0; i < 2; i++) {
      const q = CBZ.roadGraph.pathAt(W.P, GAP * (1 - i)), c = lorry(q); if (!c) continue; const d = soldier(q.x, q.z);
      if (d) { if (safe(function () { return CBZ.motorcade.kit.seatIn(d, c, "driver"); }, false)) c.npcDriver = d; J.men.push(d); }
      J.cars.push({ car: c, off: -GAP * i, driver: d, men: each, t: 0.4 + i * 0.3 }); J.left += each;
    }
    if (!J.cars.length) onFoot();
  }
  function onFoot() {
    const s = J.site, n = s.gate.z > s.cz ? 1 : -1; J.log.push("on foot"); for (let i = 0; i < 2; i++) { J.cars.push({ car: { pos: { x: s.gate.x + (i ? 5 : -5), y: 0, z: s.gate.z + n * 26 }, heading: n > 0 ? Math.PI : 0 }, walk: true, off: 0, driver: null, men: J.each, t: 0.4 + i * 0.3 }); J.left += J.each; }
    J.s = J.W.len; J.phase = "court"; atGate();
  }
  function wreck(c) { return !c || c.dead || c._husk || c.engineHp != null && c.engineHp <= 0; }
  function drive(dt) {
    const P = J.W.P, end = J.W.len - HALF, cap = J.s > J.W.gate - 26 ? V_YARD : V_ROAD, want = Math.min(cap, Math.sqrt(2 * 2.4 * Math.max(0, end - J.s))); J.v = want > J.v ? Math.min(want, J.v + 2.2 * dt) : Math.max(want, J.v - 5 * dt); J.s = Math.min(end, J.s + J.v * dt);
    let alive = 0; for (const q of J.cars) { if (wreck(q.car)) continue; alive++; const a = CBZ.roadGraph.pathAt(P, Math.max(0, J.s + q.off)); safe(function () { CBZ.motorcade.kit.poseCar(q.car, { x: a.x, z: a.z, h: a.h }, J.v); }); }
    if (J.s + 2 >= J.W.gate) atGate();
    if (!alive || J.s >= end - 0.4) { J.phase = "court"; for (const q of J.cars) if (!wreck(q.car)) { q.car.v = 0; q.car.vx = q.car.vz = 0; } J.log.push(Math.round(J.t) + "s they stop"); }
  }
  function unload(dt) {
    for (const q of J.cars) {
      const c = q.car; if (!(q.men > 0) || !c || !c.pos || (q.t -= dt) > 0) continue;
      q.t = 0.55; q.men--; J.left--; const a = tail(c, HALF + 0.7 + (q.men % 2) * 0.5), h = c.heading || 0, sx = Math.cos(h), sz = -Math.sin(h), p = soldier(a.x + sx * (q.men % 3 - 1) * 0.6, a.z + sz * (q.men % 3 - 1) * 0.6, { weapon: q.men % 4 ? "Rifle" : "SMG" });
      if (!p) continue; J.men.push(p); J.pool.push(p); p.controlled = true; p.staffPost = null; p.path = null; p.state = "walk"; const n = (q.men % 2 ? 1 : -1) * (3 + q.men % 5); if (p.target && p.target.set) p.target.set(a.x + sx * n, 0, a.z + sz * n);
      if (!J.told) { J.told = true; say(p, "Out! Out! Move!", 2); }
    }
    if (J.phase !== "court") return;
    if (!J.asked && (J.pool.length >= 5 || !J.left)) ask(); else if (J.asked && (J.askT += dt) > 3) storm();
  }
  function tick(dt) {
    if (!J.on) return; const g = CBZ.game; if (!g || g.mode !== "city") { stop(); return; } if (g.state !== "playing") return; dt = Math.min(0.1, dt || 0); J.t += dt;
    if (J.phase === "over") { J.overT += dt; if (J.done && (J.overT > J.tellT || !him() && !(CBZ.player && CBZ.player.dead))) report(); if (J.overT > 75) stop(); return; }
    if (J.phase !== "house" && !him()) { finish(CBZ.player && CBZ.player.dead ? "success" : "partial", "before they came"); return; }
    if (J.phase !== "house" && CBZ.presStorm.ready) CBZ.presStorm.ready();          // (the ways through the house, one a second, while they are on the road)
    if (J.phase === "call") { if (haveLorry()) { if (J.t >= J.lookT) { J.lookT = J.t + 0.5; if (outOfSight()) setOut(); } } else if (J.t > 8) onFoot(); return; }
    if (J.phase === "road") drive(dt); else unload(dt);
  }
  // whoever is left goes when nobody looks; the lorries stay where they were left, like any car
  function stop() {
    if (J.on && J.done) { if (J.phase !== "over") { J.kind = "partial"; J.how = "left"; } report(); }
    for (const p of J.men || []) if (p && !p.dead) { p._stormer = false; p.rage = null; if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(p, { tag: "junta" }); }); }
    for (const q of J.cars || []) if (q.car && !q.walk) { q.car.persist = false; q.car.parked = true; } J.on = false; J.men = []; J.cars = []; J.pool = [];
  }
  if (CBZ.onUpdate) CBZ.onUpdate(39.29, tick);
  // they are through the gate, or have been and hold it: the day's business and its pay wait
  function inside() { return J.on && J.gated && J.phase !== "over"; }
  // (the President's own come in the same lorries, on his side: city/presrun.js)
  const kit = { lorry: lorry, soldier: soldier, tail: tail, half: HALF, ready: haveLorry, prepare: prepare };
  CBZ.presJunta = { kit: kit, inside: inside, can: can, prepare: prepare, start: start, on: function () { return J.on && J.phase !== "over"; }, stop: stop, step: tick, _J: J,
    state: function () { return J.on ? { phase: J.phase, t: Math.round(J.t), to: Math.round(J.W.len - J.s), out: J.men.length, standing: J.men.filter(function (p) { return p && !p.dead && !(p.ko > 0); }).length, aboard: J.left, turned: J.turned, kind: J.kind, how: J.how, log: J.log.slice() } : null; } };
})();
