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
     THE COURT   they stop short of the fountain. The men ride on the benches
                 under the canvas; the tailgate goes down, they get up and jump
                 off the edge of the bed, one at a time, real people of this city.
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
  // (key: whoever asks again on his next beat, city/occupy.js cityPostBeat. Null then: he is being made)
  function soldier(x, z, o, key) {
    const p = safe(function () { const w = Object.assign({ aggr: 0.95, wealth: 0.4, src: "junta", job: "soldier", archetype: "soldier", armed: true, weapon: "Rifle", gender: "m", hp: 130, allowVisibleSpawn: true }, o); return key ? CBZ.cityPostBeat(key, x, z, w) : CBZ.cityPostNpc(x, z, w); }, null); if (!p) return null;
    p.organization = "junta"; p._presStorm = true; p._iOnly = true; p._campaignTarget = true; p.ammo = Math.max(p.ammo || 0, 120); if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(p); }); return p;
  }

  /* ---- THE MEN IN THE BACK ---------------------------------------------------------------------------------
     q = { car, men (still to be made), bench: on the benches, hop: on their way down }. Each is made on his bench while nobody
     can see in over the tailgate, one at a time, from the headboard back; when the lorry stands the last gets up first.
     Also city/presrun.js's lorries. */
  const BED = { y: 1.55, end: -3.42 }, HOP = 0.9;                  // the lorry's own metres; m/s up as he jumps off
  function inCar(c, x, z) { const h = c.heading || 0; return { x: c.pos.x + x * Math.cos(h) + z * Math.sin(h), z: c.pos.z - x * Math.sin(h) + z * Math.cos(h) }; }
  // does an eye at (x, z) look in as far as somebody `lz` down the bed
  function looksIn(c, x, z, lz) {
    const h = c.heading || 0, dx = x - c.pos.x, dz = z - c.pos.z, d = BED.end - (dx * Math.sin(h) + dz * Math.cos(h));
    return d > 0 && Math.abs(dx * Math.cos(h) - dz * Math.sin(h)) < 1.3 + d * 2.4 / Math.max(0.3, lz - BED.end);
  }
  function seenIn(c, lz) {
    const E = CBZ.camera && CBZ.camera.position, w = inCar(c, 0, lz);
    if (E && looksIn(c, E.x, E.z, lz) && !(CBZ.unseen && CBZ.unseen({ x: w.x, y: (c.pos.y || 0) + BED.y, z: w.z, r: 1.2, h: 1.5 }))) return true;
    return !!(CBZ.netSees && CBZ.netSees(w.x, w.z, 0, null, null, function (x, y, z) { return !looksIn(c, x, z, lz); }));
  }
  function aboard(q) { return q.walk ? q.men : q.men + (q.bench ? q.bench.length : 0) + (q.hop ? q.hop.length : 0); }
  function sitIn(q, make) {
    const c = q.car, NL = CBZ.npcLife; let i = 0; while (q.bench.some(function (s) { return s.i === i; })) i++;
    const x = i % 2 ? -1 : 1, z = 0.49 - 0.52 * (i >> 1); if (seenIn(c, z)) return false;
    const w = inCar(c, x, z), p = make(w.x, w.z, q.key, q.men); if (!p) return false;
    if (!NL || !NL.attach(p, c.group, { x: x, y: BED.y, z: z, yaw: x > 0 ? -Math.PI / 2 : Math.PI / 2, pose: "sit", state: "sit", cushionH: 0.45, floorBelow: 0 })) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p); return false; }
    p.inCar = c; p.controlled = true; p.staffPost = null; q.bench.push({ p: p, i: i, x: x, z: z }); return true;
  }
  // o: { make(x, z, key) a man, down(p) he stands on the ground, out: the lorry stands }
  function bedStep(q, dt, o) {
    const c = q.car, A = CBZ.city && CBZ.city.arena; if (!c || !c.pos || !c.group) return;
    if (!q.bench) { q.bench = []; q.hop = []; q.key = "lorry " + (c.id || "") + Math.round(c.pos.x) + ":" + Math.round(c.pos.z); q.beat = 0; q.gate = 0; q.wait = 0; }
    if (q.men > 0 && !wreck(c) && (q.beat -= dt) <= 0) { q.beat = 0.12; if (sitIn(q, o.make)) { q.men--; q.wait = 0; } }
    else if (wreck(c)) q.men = 0;
    // he stands behind it and looks in, and it is empty: then that was all of them
    if (q.men > 0 && o.out && !q.bench.length && !q.hop.length && !CBZ.cityPostBeat.making(q.key) && (q.wait += dt) > 4) q.men = 0;
    q.bench = q.bench.filter(function (s) { return !s.p.dead && !!s.p._npcAttached; });
    if (o.out && aboard(q)) { q.gate += dt; if (c._unit) c._unit.dismounted = true; }
    if (o.out && q.gate > 0.9 && q.bench.length && (q.t -= dt) <= 0) {
      q.t = 0.55; const s = q.bench.pop(), p = s.p; if (CBZ.rigEase) safe(function () { CBZ.rigEase(p.char, p.group); });
      CBZ.npcLife.detach(p, { parent: A && A.root, state: "walk" }); p.inCar = null; p._boardOwn = true; p.controlled = true; s.t = 0; s.air = -1; q.hop.push(s);
    }
    q.hop = q.hop.filter(function (s) {
      const p = s.p, ch = p.char, end = function () { p._boardOwn = false; if (ch) ch.airPose = null; return false; };
      if (p.dead || p.ko > 0 || !p.group || !p.group.parent) return end();
      s.t += dt; let y = (c.group.position.y || 0) + BED.y, speed = 1.9;
      if (s.air < 0) {
        const X = (s.x > 0 ? 1 : -1) * 0.42; s.x += Math.max(-1.6 * dt, Math.min(1.6 * dt, X - s.x)); if (s.t > 0.35) s.z -= 1.9 * dt;
        if (s.z <= BED.end + 0.06) { s.air = 0; }
      } else {
        s.air += dt; s.z -= 1.7 * dt; y += HOP * s.air - 4.9 * s.air * s.air; const v = HOP - 9.8 * s.air; speed = 1.2;
        if (ch) { const a = ch.airPose || (ch.airPose = {}); a.t = s.air; a.rise = Math.max(0, v / HOP); a.fall = Math.max(0, Math.min(1, -v / 4)); }
      }
      const w = inCar(c, s.x, s.z), g = CBZ.floorAt ? +CBZ.floorAt(w.x, w.z, (c.pos.y || 0) + 1) || 0 : 0, landed = s.air > 0.1 && y <= g;
      p.pos.set(w.x, landed ? g : y, w.z); if (p.group.position !== p.pos) p.group.position.copy(p.pos); if (CBZ.bodyTeleported) CBZ.bodyTeleported(p);
      const h = (c.heading || 0) + Math.PI; let dh = h - p.group.rotation.y; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; p.group.rotation.y += Math.max(-6 * dt, Math.min(6 * dt, dh));
      if (ch && CBZ.animChar) safe(function () { CBZ.animChar(ch, speed, dt); });
      if (!landed) return true;
      end(); if (CBZ.charArmLanding) CBZ.charArmLanding(ch, 5.2, 1.7); if (CBZ.moves && CBZ.moves.reset) safe(function () { CBZ.moves.reset(CBZ.moves.motor(p), p.pos); }); o.down(p); return false;
    });
  }
  // the scene is over and they are still in there
  function bedEmpty(q) { for (const s of (q.bench || []).concat(q.hop || [])) { const p = s.p; if (p.dead) continue; p._boardOwn = false; if (p._npcAttached && !seenIn(q.car, s.z)) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p); } else if (p._npcAttached && CBZ.cityUnseat) { const w = inCar(q.car, 0, BED.end - 1); CBZ.cityUnseat(p, { x: w.x, z: w.z, state: "walk" }); p.inCar = null; } } q.bench = []; q.hop = []; q.men = 0; }
  // (its wheels turn and its tailgate falls: city/baselorry.js)
  function look(c, v, dt) { const F = CBZ.fortLorry; if (!F || !F.look || !c._unit || !(dt > 0)) return; const h = c.heading || 0; let d = h - (c._lookH == null ? h : c._lookH); c._lookH = h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; F.look(c, v, d / dt, dt); }
  function wreck(c) { return !c || c.dead || c._husk || c.engineHp != null && c.engineHp <= 0; }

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
  function take(n) { J.pool = J.pool.filter(function (p) { return p && !p.dead && !(p.ko > 0); }); if (left() > 0 && J.pool.length < Math.min(n, 3)) return []; return J.pool.splice(0, n); }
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
    Object.assign(J, { on: true, run: (J.run | 0) + 1, phase: "call", each: o.each || (phone() ? 8 : 12), site: s, W: W, t: 0, v: V_ROAD, cars: [], men: [], pool: [], general: o.general || { name: "The General" }, done: o.done || null, gated: false, asked: false, gives: false, askT: 0, how: null, kind: null, turned: 0, log: [], overT: 0, ss: inst("ss"), told: false });
    prepare(); J.lookT = 0; J.ways = {}; return true;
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
  // (the two drivers are made while it is looked for; then lorry and man in one step)
  const wheel = function (i) { return "junta driver " + i; };
  function manned() { const W = J.W, q = CBZ.roadGraph.pathAt(W.P, 0), o = { aggr: 0.95, wealth: 0.4, src: "junta", job: "soldier", archetype: "soldier", armed: true, weapon: "Rifle", gender: "m", hp: 130, allowVisibleSpawn: true }, A = CBZ.cityPostBeat.ahead; return A(wheel(0), q.x, q.z, o) && A(wheel(1), q.x, q.z, o); }
  function setOut() {
    const W = J.W; J.phase = "road"; J.s = GAP;
    for (let i = 0; i < 2; i++) {
      const q = CBZ.roadGraph.pathAt(W.P, GAP * (1 - i)), c = lorry(q); if (!c) continue; const d = soldier(q.x, q.z, null, wheel(i));
      if (d) { if (safe(function () { return CBZ.motorcade.kit.seatIn(d, c, "driver"); }, false)) c.npcDriver = d; J.men.push(d); }
      J.cars.push({ car: c, off: -GAP * i, driver: d, men: J.each, t: 0.4 + i * 0.3 });
    }
    if (!J.cars.length) onFoot();
  }
  const recruit = function (x, z, key, n) { const p = soldier(x, z, { weapon: n % 4 ? "Rifle" : "SMG" }, key); if (p) J.men.push(p); return p; };
  function left() { let n = 0; for (const q of J.cars) n += aboard(q); return n; }

  /* NO LORRY TO BE HAD, or he looks down the whole road: they come on foot, one after the other out of some place he does not see,
     at a run to the gate and through it. */
  function onFoot() { J.log.push("on foot"); J.cars = [{ car: null, walk: true, men: J.each * 2, t: 0 }]; J.foot = []; J.phase = "foot"; J.footT = 0; }
  function corner() {
    const P = CBZ.player && CBZ.player.pos, W = J.W, g = J.site.gate, n = g.z > J.site.cz ? 1 : -1, N = CBZ.navGrid, ok = function (x, z) { return (!CBZ.npcMintSafe || CBZ.npcMintSafe(x, z)) && !(N && N.inWindow(x, z) && !N.standable(x, z)); };
    for (let s = W.gate - 30; s > 0; s -= 12) { const q = CBZ.roadGraph.pathAt(W.P, s); if (ok(q.x, q.z)) return { x: q.x, z: q.z }; }
    for (let i = 0; i < 24; i++) { const a = -1.4 + 2.8 * (i % 8) / 7, r = 50 + 35 * (i >> 3), x = g.x + Math.sin(a) * r, z = g.z + n * Math.cos(a) * r; if (ok(x, z)) return { x: x, z: z }; }
    // (he looks at all of it: from farther down the road, and at last from so far down that a man is a point there)
    if (J.footT < 8 || !P) return null; const F = J.ways[FROM * 2.5] || (J.ways[FROM * 2.5] = way(J.site, FROM * 2.5)); if (!F || !F.P) return null;
    for (let s = Math.max(0, F.len - W.len); s >= 0; s -= 24) { const q = CBZ.roadGraph.pathAt(F.P, s); if (ok(q.x, q.z)) return { x: q.x, z: q.z }; }
    if (J.footT < 40) return null; const q = CBZ.roadGraph.pathAt(F.P, 0); return { x: q.x, z: q.z };
  }
  function walkIn(dt) {
    const q = J.cars[0], g = J.site.gate, n = g.z > J.site.cz ? 1 : -1, C = CBZ.roadGraph.pathAt(J.W.P, J.W.len); J.footT += dt;
    if (q.men > 0 && (q.t -= dt) <= 0) {
      const at = corner(), p = at && recruit(at.x, at.z, "junta foot", q.men); q.t = at ? 0.1 : 0.6;
      if (p) { q.men--; q.t = 0.5; const k = q.men % 5 - 2, to = { x: C.x + k * 1.6, z: C.z + (q.men % 3) * 1.5 * n }; p.controlled = true; p.staffPost = null; p._boardRun = true; p.path = [{ x: g.x - 2.5, z: g.z + 4 * n }, { x: g.x - 2.5, z: g.z - 8 * n }, to]; p.finalGoal = to; p.state = "walk"; p.pause = 0; if (p.target && p.target.set) p.target.set(p.path[0].x, 0, p.path[0].z); J.foot.push({ p: p, to: to, t: 0 }); }
    }
    J.foot = J.foot.filter(function (f) { const p = f.p; if (p.dead || p.ko > 0) return false; f.t += dt; if ((g.z + 14 * n - p.pos.z) * n > 0) atGate(); if (Math.hypot(p.pos.x - f.to.x, p.pos.z - f.to.z) > 3.5 && f.t < 60) return true; p._boardRun = false; J.pool.push(p); if (!J.told) { J.told = true; say(p, "Out! Out! Move!", 2); } return false; });
    if (J.phase === "foot" && (J.pool.length >= 5 || q.men <= 0 && !J.foot.length)) { atGate(); J.s = J.W.len; J.phase = "court"; for (const f of J.foot) J.pool.push(f.p); J.foot = []; }
  }
  function drive(dt) {
    const P = J.W.P, end = J.W.len - HALF, cap = J.s > J.W.gate - 26 ? V_YARD : V_ROAD, want = Math.min(cap, Math.sqrt(2 * 2.4 * Math.max(0, end - J.s))); J.v = want > J.v ? Math.min(want, J.v + 2.2 * dt) : Math.max(want, J.v - 5 * dt); J.s = Math.min(end, J.s + J.v * dt);
    let alive = 0; for (const q of J.cars) { if (wreck(q.car)) continue; alive++; const a = CBZ.roadGraph.pathAt(P, Math.max(0, J.s + q.off)); safe(function () { CBZ.motorcade.kit.poseCar(q.car, { x: a.x, z: a.z, h: a.h }, J.v); }); look(q.car, J.v, dt); }
    if (J.s + 2 >= J.W.gate) atGate();
    if (!alive || J.s >= end - 0.4) { J.phase = "court"; for (const q of J.cars) if (!wreck(q.car)) { q.car.v = 0; q.car.vx = q.car.vz = 0; } J.log.push(Math.round(J.t) + "s they stop"); }
  }
  function down(p) {
    const c = J.cars.find(function (q) { return !q.walk && !wreck(q.car) && Math.hypot(q.car.pos.x - p.pos.x, q.car.pos.z - p.pos.z) < 8; }), h = c ? c.car.heading || 0 : 0, k = J.pool.length, n = (k % 2 ? 1 : -1) * (3 + k % 5); J.pool.push(p);
    p.controlled = true; p.staffPost = null; p.path = null; p.state = "walk"; if (p.target && p.target.set) p.target.set(p.pos.x + Math.cos(h) * n - Math.sin(h) * 1.5, 0, p.pos.z - Math.sin(h) * n - Math.cos(h) * 1.5);
    if (!J.told) { J.told = true; say(p, "Out! Out! Move!", 2); }
  }
  function unload(dt) {
    for (const q of J.cars) if (q.walk) { if (q.men > 0 && J.phase !== "over") walkIn(dt); } else { bedStep(q, dt, { make: recruit, down: down, out: true }); if (!wreck(q.car)) look(q.car, 0, dt); }
    if (J.phase !== "court") return;
    if (!J.asked && (J.pool.length >= 5 || !left())) ask(); else if (J.asked && (J.askT += dt) > 3) storm();
  }
  function tick(dt) {
    if (!J.on) return; const g = CBZ.game; if (!g || g.mode !== "city") { stop(); return; } if (g.state !== "playing") return; dt = Math.min(0.1, dt || 0); J.t += dt;
    if (J.phase === "over") { J.overT += dt; for (const q of J.cars) if (!q.walk) bedStep(q, dt, { make: recruit, down: down, out: true }); if (J.done && (J.overT > J.tellT || !him() && !(CBZ.player && CBZ.player.dead))) report(); if (J.overT > 75) stop(); return; }
    if (J.phase !== "house" && !him()) { finish(CBZ.player && CBZ.player.dead ? "success" : "partial", "before they came"); return; }
    if (J.phase !== "house" && CBZ.presStorm.ready) CBZ.presStorm.ready();          // (the ways through the house, one a second, while they are on the road)
    if (J.phase === "call") { if (haveLorry()) { if (J.t >= J.lookT) { J.lookT = J.t + 0.2; if (outOfSight()) { if (manned()) setOut(); } else if (J.t > 25) onFoot(); } } else if (J.t > 8) onFoot(); return; }
    if (J.phase === "road") { drive(dt); for (const q of J.cars) bedStep(q, dt, { make: recruit, down: down, out: false }); } else if (J.phase === "foot") walkIn(dt); else unload(dt);
  }
  // whoever is left goes when nobody looks; the lorries stay where they were left, like any car
  function stop() {
    if (J.on && J.done) { if (J.phase !== "over") { J.kind = "partial"; J.how = "left"; } report(); }
    for (const q of J.cars || []) if (!q.walk && q.bench) bedEmpty(q);
    for (const p of J.men || []) if (p && !p.dead) { p._stormer = false; p.rage = null; if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(p, { tag: "junta" }); }); }
    for (const q of J.cars || []) if (q.car && !q.walk) { q.car.persist = false; q.car.parked = true; } J.on = false; J.men = []; J.cars = []; J.pool = [];
  }
  if (CBZ.onUpdate) CBZ.onUpdate(39.29, tick);
  // they are through the gate, or have been and hold it: the day's business and its pay wait
  function inside() { return J.on && J.gated && J.phase !== "over"; }
  // (the President's own come in the same lorries, on his side: city/presrun.js)
  const kit = { lorry: lorry, soldier: soldier, bed: bedStep, empty: bedEmpty, look: look, aboard: aboard, ready: haveLorry, prepare: prepare };
  CBZ.presJunta = { kit: kit, inside: inside, can: can, prepare: prepare, start: start, on: function () { return J.on && J.phase !== "over"; }, stop: stop, step: tick, _J: J,
    state: function () { return J.on ? { phase: J.phase, t: Math.round(J.t), to: Math.round(J.W.len - J.s), out: J.men.length, standing: J.men.filter(function (p) { return p && !p.dead && !(p.ko > 0); }).length, aboard: left(), turned: J.turned, kind: J.kind, how: J.how, log: J.log.slice() } : null; } };
})();
