/* ============================================================
   city/frontvisit.js — THE PRESIDENT GOES TO THE FRONT.

   A war is a line on a map until somebody goes and looks. He says so at the map
   table ("Fly there") or on the phone, and an army Black Hawk comes to the pad
   nearest him: the one that comes for anybody who owns one (city/assistant.js
   sendHeli, playeraircraft.js airFerry), out of Fort Brandt. He gets in as he
   gets into any helicopter; its own crew flies it (CBZ.airFlyTo).

   WHERE IT COMES DOWN  behind our own line, 230 m and more up our own road from
                        where our men stand (city/frontline.js placeOf), off the
                        road, on flat dry ground with nothing near it. If the
                        line moves while he is in the air the pilot turns for it.
   WHO IS THERE         a captain. He walks up, salutes and says what there is to
                        say: how many are left, what stands across the road and
                        how far, what is coming up behind. Every number is the
                        war's own. He takes an order as the General does.
   THE WAY BACK         the helicopter waits. Get in and it takes him home; then
                        it goes back to the fort.

   Cost: a look four times a second while a visit is on, nothing otherwise.
   PUBLIC: CBZ.frontVisit = { call(), can(), state(), site(war), report() }
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ;
  if (!CBZ || CBZ.frontVisit) return;
  const BEHIND = 230, WAIT = 330, NEAR_PAD = 900;       // m behind our own men, s, m
  let V = null, T = 0, acc = 0;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function FL() { return CBZ.frontline || null; }
  function me() { return CBZ.warroom && CBZ.warroom.nation ? CBZ.warroom.nation() : null; }
  function war() { const id = me(), W = CBZ.polwar; return id && W && W.activeWarFor ? W.activeWarFor(id) : null; }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function floor(x, z) { return CBZ.floorAt ? +safe(function () { return CBZ.floorAt(x, z, 80); }, 0) || 0 : 0; }
  function radio(line) { if (CBZ.speech && CBZ.speech.phone) safe(function () { CBZ.speech.phone(line, { secs: 3.4 }); }); }
  function flying() { const P = CBZ.player; return P && P._aircraft || null; }
  // (an airframe that cannot turn its own rotor flies as a stand-in with no record of its own: then it is the one he got into on the pad)
  function aboard() { const c = flying(); if (!c || !V || !V.rec) return null; if (c.sourceRec !== V.rec && c !== V.craft && !(V.phase === "stand" && V.pad && d2(c.pos, V.pad) < 14)) return null; V.craft = c; return c; }

  // ---- a place to come down: flat, dry, open, off the road -----------------------------------
  const _q = [];
  function open(x, z) {
    const y = floor(x, z); let lo = y, hi = y;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, px = x + Math.sin(a) * 9, pz = z + Math.cos(a) * 9, h = floor(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h); if (CBZ.cityWaterAt && safe(function () { return CBZ.cityWaterAt(px, pz); }, false)) return false; }
    if (hi - lo > 2.2) return false;
    if (CBZ.roadSegmentAt && CBZ.roadSegmentAt(x, z, 10)) return false;
    if (CBZ.queryCollidersNear) { _q.length = 0; const a = safe(function () { return CBZ.queryCollidersNear(x, z, 11, _q); }, _q); for (let i = 0; i < a.length; i++) if (a[i].y1 == null || a[i].y1 > y + 0.5) return false; }
    return !(CBZ.airspace && CBZ.airspace.topNear && safe(function () { return CBZ.airspace.topNear(x, z, 12); }, 0) > hi + 4);
  }
  function site(w, of, holds) {
    const F = FL(), id = of || me(); if (!F || !F.placeOf || !w) return null;
    // our men stand at their start line, or in their holes nearer the front (frontline.js)
    const s0 = F.status(), from = ((holds == null ? s0.holds : holds) === false ? F.ATTACK_BACK : F.HOLD_BACK) + BEHIND; let road = null;
    for (let back = from; back <= from + 480; back += 60) {
      const p = F.placeOf(w, id, back), h = Math.atan2(p.face.x - p.x, p.face.z - p.z); road = road || p;
      for (const s of [42, -42, 70, -70, 105, -105]) { const x = p.x + Math.cos(h) * s, z = p.z - Math.sin(h) * s; if (open(x, z)) return { x: x, z: z, y: floor(x, z), h: h, side: s }; }
    }
    // (woods and rock on both sides: on the road itself; nobody drives it today)
    return road ? { x: road.x, z: road.z, y: floor(road.x, road.z), h: Math.atan2(road.face.x - road.x, road.face.z - road.z), side: 0 } : null;
  }

  // ---- the call --------------------------------------------------------------------------------
  function can() {
    const w = war(); if (!w || w.ended) return { ok: false, why: "We are not at war, sir." };
    if (V && V.phase !== "over") return { ok: false, why: V.phase === "stand" ? "It's on the pad, sir. They're waiting for you." : "It's on its way, sir." };
    if (!CBZ.cityAssistant || !CBZ.cityAssistant.sendHeli || !CBZ.airFlyTo) return { ok: false, why: "There is nothing that can fly you, sir." };
    const P = you(), L = P && CBZ.cityHelipads ? CBZ.cityHelipads() : []; if (!L.some(function (p) { return d2(p, P) < NEAR_PAD; })) return { ok: false, why: "There is no pad near you, sir." };
    return { ok: true, war: w };
  }
  function call() {
    const gt = can(); if (!gt.ok) return gt;
    const B = CBZ.worldPlan && CBZ.worldPlan.brandt, src = B ? { x: B.gateX - 240, z: B.z } : null;
    /* THE ONE ON THE LAWN. A helicopter already stands on the pad he would use (the
       head of state's own): nothing has to come, its crew takes him. It is lent to
       him for the trip and stands there again afterwards. */
    const P = you(), pad = CBZ.cityHelipads().slice().sort(function (a, b) { return d2(a, P) - d2(b, P); })[0], own = (CBZ.cityMilitaryVehicles || []).find(function (r) { return r && r.kind === "heli" && !r.destroyed && !r.taken && !r._ferry && r.pos && d2(r.pos, pad) < (pad.r || 10) + 4; });
    if (own) {
      V = { phase: "stand", t: T, war: gt.war, rec: own, lent: { owned: own.owned, hot: own.hot, reboard: own.reboard }, pad: { x: own.pos.x, z: own.pos.z }, lz: null, pilot: null, man: null, told: 0, said: null };
      own.owned = true; own.hot = false; own.reboard = true; own._crewFlies = true;
      return { ok: true, line: "She's standing on the pad, sir. Get in, and they take you behind our line." };
    }
    const v = { phase: "call", t: T, war: gt.war, rec: null, pad: null, lz: null, pilot: null, man: null, told: 0, said: null };
    const r = CBZ.cityAssistant.sendHeli({ unitId: "uh60_black_hawk", name: "Black Hawk", src: src, from: "The General" }, function (craft, rec) { v.rec = rec; if (rec) rec._crewFlies = true; v.phase = "stand"; v.t = T; if (rec && rec.pos) v.pad = { x: rec.pos.x, z: rec.pos.z }; });
    if (!r.ok) return r;
    V = v;
    return { ok: true, line: "A Black Hawk is coming to the pad, sir. Get in, and they take you behind our line." };
  }

  // ---- in the air -------------------------------------------------------------------------------
  function takeOff(home) {
    const to = home ? V.pad : site(V.war); if (!to) { radio("There's nowhere to put her down up there, sir."); return; }
    V.home = !!home; V.lz = to; V.phase = "air"; V.t = T;
    V.pilot = CBZ.airFlyTo({ to: { x: to.x, z: to.z }, onLanded: function () { down(); }, onFail: function () { if (V) { V.phase = V.home ? "over" : "ground"; V.pilot = null; } } });
    if (!V.pilot) { V.phase = home ? "ground" : "stand"; return; }
    const c = flying(), secs = c ? d2(c.pos, to) / 38 + 12 : 60;
    radio(home ? "Taking you home, sir." : secs < 95 ? "A minute, sir. We come in low behind our own people." : Math.round(secs / 60) + " minutes, sir. We come in low behind our own people.");
  }
  function down() {
    V.pilot = null; V.t = T;
    if (V.home) { V.phase = "leave"; radio("Home, sir."); } else { V.phase = "ground"; if (V.rec && V.rec.pos) V.at = { x: V.rec.pos.x, z: V.rec.pos.z }; radio("We wait here for you, sir."); }
  }
  function inAir() {
    const c = flying(); if (!c || !V.pilot || V.home) return;
    const d = d2(c.pos, V.lz);
    if (d < 750 && !V.man) meet();
    if ((V.lookT = (V.lookT || 0) - 0.25) > 0) return; V.lookT = 4;
    // the line has moved: turn for it (never once he is coming down)
    if (d > 900 && !V.war.ended) { const n = site(V.war); if (n && d2(n, V.lz) > 260 && V.pilot.to(n.x, n.z)) { V.lz = n; radio("They've moved, sir. So do we."); if (V.man) { send(V.man); V.man = null; } } }
  }

  // ---- the captain -------------------------------------------------------------------------------
  function meet() {
    const A = CBZ.city && CBZ.city.arena, L = V.lz; if (!CBZ.cityPostNpc || !A) return;
    // toward our own men, outside the blades
    const x = L.x + Math.sin(L.h) * 17 - Math.cos(L.h) * Math.sign(L.side || 1) * 4, z = L.z + Math.cos(L.h) * 17 + Math.sin(L.h) * Math.sign(L.side || 1) * 4;
    const p = CBZ.cityPostNpc(x, z, { src: "front:captain", parent: A.root, job: "soldier", archetype: "military", kind: "security", armed: true, weapon: "Rifle", aggr: 0.3, hp: 170, gender: "m", face: Math.atan2(L.x - x, L.z - z) });
    if (!p) return;
    p.milRank = "captain"; p.organization = "military"; p._front = true; V.man = p; stand(p, x, z, Math.atan2(L.x - x, L.z - z));
    wire(p);
  }
  function stand(p, x, z, face) { if (CBZ.cityPostStand) CBZ.cityPostStand(p, { x: x, z: z, face: face, kind: "detail", radius: 0.7, relaxed: true, tag: "front", job: "soldier" }); else p._post = { x: x, z: z, fx: Math.sin(face), fz: Math.cos(face) }; }
  function send(p) { if (CBZ.cityPostRelease) safe(function () { CBZ.cityPostRelease(p, "front"); }); if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); }
  // he takes the orders the General takes
  function wire(p) {
    const I = CBZ.interactions; if (!I || !I.registerFor) return;
    [["attack", "Attack"], ["hold", "Hold"], ["withdraw", "Withdraw"]].forEach(function (q, i) {
      I.registerFor(p, { id: "front-" + q[0], slot: "ijk"[i], prio: 40 - i, campaignSafe: true, label: q[1],
        canShow: function () { const s = FL().status(); return !p.dead && !!war() && s.order !== q[0] && !(q[0] === "attack" && s.holds === false); },
        onSelect: function () { const w = war(); if (!w) return; const r = FL().order(w.id, me(), q[0]); speak(p, r.ok ? r.line : r.why); } });
    });
    I.registerFor(p, { id: "front-report", offer: true, slot: "l", prio: 36, campaignSafe: true, label: "Report", canShow: function () { return !p.dead; }, onSelect: function () { V && (V.lines = report(), V.lineT = 0); } });
  }
  function speak(p, line) { if (p && !p.dead && CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say(p, line, { force: true, secs: Math.max(2.4, line.length * 0.062) }); }); }
  function metres(m) { const k = Math.round(m / 100) / 10; return m < 950 ? Math.max(50, Math.round(m / 50) * 50) + " metres" : k === 1 ? "a kilometre" : k + " kilometres"; }
  /* WHAT HE SAYS: only what is so (frontline.js status) */
  function report() {
    const s = FL().status(), at = V && V.man && V.man.pos || you(), id = me(), out = [], w = V ? V.war : war();
    if (w && w.ended) return [w.winner === id ? "It's over, sir. They've laid down their arms." : "It's over, sir. We've been told to stop."];
    const of = function (mine) { return s.columns.filter(function (c) { return c.mine === mine && c.men > 0; }); }, sum = function (L, k) { return L.reduce(function (n, c) { return n + c[k]; }, 0); };
    const ours = of(true), here = ours.filter(function (c) { return !c.moving; }), road = ours.filter(function (c) { return c.moving; }), them = of(false), men = sum(here.length ? here : ours, "men"), veh = sum(here.length ? here : ours, "vehicles");
    const had = s.battle && s.battle.had ? s.battle.had.red : 0, fell = s.battle && s.battle.fell ? s.battle.fell.red : 0;
    if (!ours.length) return ["You're early, sir. The column isn't up yet."];
    if (s.phase === "fight") out.push("They're on us now, sir. " + men + (had > men ? " of " + had : "") + " still standing.");
    else if (s.phase === "rest" && s.battles) { const L = w.log.filter(function (l) { return l.kind === "battle"; }), l = L[L.length - 1]; out.push(l && l.winner === id ? "We have the field, sir. It cost us " + (fell || "nobody") + (fell ? "." : ".") : l && l.winner ? "They threw us back, sir. " + (fell ? fell + " dead." : "We got everybody out.") : "Nobody gave an inch, sir. " + men + " of us left."); }
    else if (here.length) out.push(men + " men and " + veh + " vehicles, sir. " + (s.holds ? "We're digging in." : "We go across when the rest are up."));
    else out.push("They're still on the road behind you, sir. " + men + " men.");
    let bd = Infinity; them.forEach(function (c) { bd = Math.min(bd, d2(c, at)); });
    const tm = sum(them, "men"); if (tm) out.push("He has " + tm + " men. The nearest are " + metres(bd) + " down that road."); else out.push("Nothing of his on that road, sir. Not yet.");
    if (road.length && here.length) out.push(sum(road, "men") + " more are coming up behind you.");
    else if (tm > men * 1.4) out.push("If nothing comes up that road we can't hold this, sir.");
    else if (fell > 6) out.push("I've got letters to write tonight, sir.");
    return out;
  }
  function captain() {
    const p = V.man, P = you(); if (!p || p.dead || !P || flying()) return;
    const d = d2(P, p.pos);
    if (d < 34 && d > 2.6 && (V.walkT = (V.walkT || 0) - 0.25) <= 0 && !V.near) { V.walkT = 0.8; const l = d || 1; stand(p, P.x + (p.pos.x - P.x) / l * 2.1, P.z + (p.pos.z - P.z) / l * 2.1, Math.atan2(P.x - p.pos.x, P.z - p.pos.z)); }
    if (d < 3.4 && !V.near) { V.near = true; V.nearT = T; V.salute = 1.7; stand(p, p.pos.x, p.pos.z, Math.atan2(P.x - p.pos.x, P.z - p.pos.z)); const s = FL().status(), key = s.phase + ":" + s.battles + ":" + (V.war.ended ? 1 : 0); if (V.said !== key) { V.said = key; V.lines = report(); V.lineT = 1.2; } }
    if (d > 16) V.near = false;
    if (V.lines && V.lines.length && (V.lineT -= 0.25) <= 0) { const l = V.lines.shift(); speak(p, l); V.told++; V.lineT = Math.max(2.6, l.length * 0.066); }
  }
  // the salute: the right arm up and across, the hand at the brim, while he looks at you (after the pose)
  // ...and he looks at you while you stand before him (his post turned him the way he had come)
  if (CBZ.onAlways) CBZ.onAlways(61.4, function (dt) { if (!V || !V.man || V.man.dead) return; const P = you(); if (V.near && P && V.man.group && d2(P, V.man.pos) < 9) { V.man.group.rotation.y = Math.atan2(P.x - V.man.pos.x, P.z - V.man.pos.z); } const p = V.man, ch = p.char; if (!ch || !CBZ.saluteArm || !(V.salute > 0 || ch._saluting)) return; V.salute = Math.max(0, (V.salute || 0) - dt); CBZ.saluteArm(ch, Math.min(1, V.salute / 0.3)); });

  // ---- it goes ------------------------------------------------------------------------------------
  function leave() {
    const r = V.rec; if (flying()) return;
    if (r) r._crewFlies = false;
    if (V.lent) { r.owned = V.lent.owned; r.hot = V.lent.hot; r.reboard = V.lent.reboard; if (V.man) { send(V.man); V.man = null; } V.phase = "over"; V = null; return; }
    if (r && !r.destroyed && r.pos && CBZ.airFerry && !r._ferry && !r.taken) {
      if (you() && d2(you(), r.pos) < 9 && T - V.t < 40) return;                        // (not over his head)
      const B = CBZ.worldPlan && CBZ.worldPlan.brandt, to = B ? { x: B.gateX - 240, z: B.z } : { x: r.pos.x + 3000, z: r.pos.z };
      const h = safe(function () { return CBZ.airFerry({ rec: r, to: to, onLanded: function () { r.owned = false; if (CBZ.airStowProp) safe(function () { CBZ.airStowProp(r); }); } }); }, null); r.owned = false;
      if (!h && CBZ.airStowProp && (!you() || d2(you(), r.pos) > 300)) safe(function () { CBZ.airStowProp(r); });
    }
    if (V.man) { send(V.man); V.man = null; }
    V.phase = "over"; V = null;
  }
  function look() {
    if (!V) return;
    if (V.rec && V.rec.destroyed && !flying()) { if (V.man && you() && d2(you(), V.man.pos) > 400) { send(V.man); V.man = null; } if (!V.lost) { V.lost = true; V.phase = V.phase === "ground" ? "ground" : "over"; } if (V.phase === "over") V = null; return; }
    if (V.phase === "call") { if (T - V.t > 240) V = null; return; }
    if (V.phase === "stand") { if (aboard()) { if ((V.inT = (V.inT || 0) + 0.25) > 1) { V.inT = 0; takeOff(false); } } else { V.inT = 0; if (T - V.t > WAIT) { V.phase = "leave"; } } return; }
    if (V.phase === "air") { inAir(); return; }
    if (V.phase === "ground") { captain(); if (aboard() && !V.pilot) { if ((V.inT = (V.inT || 0) + 0.25) > 1) { V.inT = 0; if (V.pad) takeOff(true); } } else V.inT = 0; return; }
    if (V.phase === "leave") leave();
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.43, function (dt) { T += dt; acc += dt; if (acc < 0.25) return; acc = 0; if (!CBZ.game || CBZ.game.mode !== "city") { V = null; return; } look(); });

  CBZ.frontVisit = { call: call, can: can, site: site, report: report,
    state: function () { return V ? { phase: V.phase, home: !!V.home, lz: V.lz, rec: V.rec, man: V.man, told: V.told, pad: V.pad } : { phase: null }; }, _open: open };
})();
