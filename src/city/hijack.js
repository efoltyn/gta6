/* ============================================================
   city/hijack.js — AN AIRLINER TAKEN. Eli, 2026-12-24: "board and can hijack".

   A weapon in the hand, in the cabin of a flight (systems/airline.js), and it is his. Hands go up, the crew tells the ground,
   the police are after him. At a stand the aeroplane stays where it is; in the air it flies on. In the cockpit the pilot
   flies where he is told, or gives up his seat. Two fighters come up beside it and stay there: they do not shoot at people
   in their seats. (Who flies it himself with nobody at gunpoint has the air force after him as before: city/aircraft.js.)
   Where it lands, the police stand round it before it does; the door opens, and everybody else runs.
   If both pilots are dead nobody flies it.

     CBZ.hijack.now()   { line, goal, t, phase } or null
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;
  const g = CBZ.game, hyp = Math.hypot, H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const BLADE = /knife|machete|axe|bat|crowbar|hammer|sword|katana|shank|pipe|cleaver/i;
  let J = null, raise = 0, wired = false;
  const safe = function (f) { try { return f(); } catch (e) { return null; } };
  const note = function (m, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(m, s || 3.5); };
  function say(p, t, s) { if (!(p && !p.dead && CBZ.citySay && safe(function () { return CBZ.citySay(p, t, null, s || 3); }))) note(t, s); }
  function armed() { return !!(CBZ.cityHasGun && CBZ.cityHasGun()) || !!(g.cityMeleeWeapon && BLADE.test(g.cityMeleeWeapon)); }
  function line() { const A = CBZ.airline, L = A ? A.lines() : []; for (const q of L) if (q.rec && q.on && CBZ.cityCabinAboard && CBZ.cityCabinAboard(q.rec)) return q; return null; }
  function seats(rec) { const c = rec.group && rec.group.userData.cabin; return c && c.seats || []; }
  function pilots(rec) { return seats(rec).filter(function (s) { return s.cockpit && s.occupant && s.occupant !== CBZ.player; }).map(function (s) { return s.occupant; }); }
  function pilot(rec) { return pilots(rec).find(function (p) { return !p.dead && !(p.ko > 0); }) || null; }
  function people(rec) { return seats(rec).filter(function (s) { return !s.cockpit && s.occupant && s.occupant !== CBZ.player && !s.occupant.dead; }).map(function (s) { return s.occupant; }); }
  function flying(L) { return L.pose.ph === CBZ.airline.PH.air; }
  const town = function (a) { return a.city || a.name; };

  function start(L) {
    const A = CBZ.airline, P = CBZ.player; J = { L: L, rec: L.rec, t: 0, goal: null, police: false, cops: [], cars: [], wait: [], esc: null, dead: 0, had: pilots(L.rec).length > 0, out: false };
    if (CBZ.airlineTicket && CBZ.airlineTicket.line === L) A.cancel();
    A.hold(L);
    CBZ.airMarshalAlert?.(P.pos);
    if (CBZ.cityCrime) safe(function () { CBZ.cityCrime(120, { type: "aircraft-hijacking", x: P.pos.x, z: P.pos.z, instant: true }); }); if (CBZ.cityForceStars) safe(function () { CBZ.cityForceStars(4); });
    if (CBZ.news && CBZ.news.push) safe(function () { CBZ.news.push("Airliner hijacked", { kind: "breaking", rank: 2, cat: "CRIME", look: "police", key: "hijack:" + L.id, hold: 300, sub: flying(L) ? "The plane's already in the air with its passengers" : "Passengers held at the gate" }); });
    const Q = people(L.rec), crew = seats(L.rec).find(function (s) { return s.pose === "stand" && s.occupant && !s.occupant.dead; }); if (crew) say(crew.occupant, "Please, just do what he says.", 3); else if (Q[0]) say(Q[0], "Oh my God.", 2.4);
    if (CBZ.airWantJet) CBZ.airWantJet();
  }
  // hands up while the weapon is out and he can see them; a head down, once it is put away
  function hands() { const on = armed(), deck = J.at && J.at.deck; for (const p of people(J.rec)) if (p.char) p.char.handsUp = !p._airMarshal && on && !deck && H(p.pos ? seats(J.rec).length : 1, (p.name || "").length * 3.7, 0xa1) < 0.8; const q = pilot(J.rec); if (q && q.char && flying(J.L)) q.char.handsUp = false; }

  function challenge(dt) {
    if (!J.at || J.t < 0.45) return;
    if (!J.guard) {
      if ((J.search = (J.search || 0) - dt) > 0) return;
      J.search = 0.5;
      J.guard = seats(J.rec).find(s => s.occupant?._airMarshal)?.occupant;
    }
    const p = J.guard, target = CBZ.city.playerActor;
    if (!p || !target?.pos || !p._npcAttached || p.group?.parent !== J.rec.group || p.dead || p.ko > 0 || p.restraint || p.hostage) return;
    if (!J.warned) {
      if (!CBZ.airMarshalRespond?.(p)) return;
      J.warned = true;
      say(p, "Hands up! Get away from the cockpit!", 2);
      p.attackCD = 1.5;
    }
    p.attackCD = Math.max(0, (p.attackCD || 0) - dt);
    // A seated officer cannot shoot through the flight deck bulkhead or
    // pursue a passenger who has left this cabin. The normal attack checks
    // the muzzle, line of sight and bystanders before firing.
    if (J.at.deck || p.attackCD || !p.armed || p.ammo <= 0 || CBZ.cityHandsUp?.()) return;
    if (!CBZ.clearLineOfFire?.(p.pos.x, p.pos.y + 1.2, p.pos.z, target.pos.x, target.pos.y + 1.4, target.pos.z)) return;
    CBZ.cityNpcAttack?.(p, target, dt);
  }

  /* ---- THE PILOT ---- */
  const fix = { x: 0, z: 0, p: null };
  function spot() { const w = fix.p && fix.p.pos || CBZ.cityCabinFlightDeck(J.rec); if (w) { fix.x = w.x; fix.z = w.z; } }
  function goals() {
    const L = J.L, p = L.pose, f = L.own ? L.own.film : L.legs[p.leg].film, now = J.goal || f.to;
    return CBZ.airports.filter(function (a) { return a.gates.length && a !== now && !(p.ph === CBZ.airline.PH.stand && a === f.from); }).sort(function (a, b) { return hyp(a.x - p.x, a.z - p.z) - hyp(b.x - p.x, b.z - p.z); }).concat(!J.goal && p.ph === CBZ.airline.PH.stand ? [f.to] : []).filter(function (a, i, o) { return o.indexOf(a) === i; }).slice(0, 2);
  }
  function told(a) {
    const r = CBZ.airline.divert(J.L, a), q = pilot(J.rec); if (!r) { say(q, "I can't get down there from here.", 3); return; }
    if (r === "down") { say(q, "We're on the ground. This is as far as we go.", 3); return; } J.goal = a; J.police = false; if (r === "go" && CBZ.cityDeplaneStop) CBZ.cityDeplaneStop(J.rec);
    say(q, r === "turn" ? town(a) + ". Okay. Just don't hurt anybody." : r === "up" ? "I will once we're in the air. " + town(a) + "." : "All right. " + town(a) + ". Shut the door.", 3.4);
  }
  // his seat: the same aeroplane, at the same height and speed, in your hands
  function take() {
    const L = J.L, rec = J.rec, p = L.pose, air = p.y > 3; let c = null;
    if (air) c = safe(function () { return CBZ.cityAirborneStart(rec, { here: true, x: p.x, z: p.z, alt: p.y, heading: p.h + Math.PI / 2, pitch: p.p, speed: Math.max(62, p.v) }); });
    else if (CBZ.citySpawnFlyableFromProp) c = safe(function () { return CBZ.citySpawnFlyableFromProp(rec); });
    if (!c) { note("Somebody's in that seat.", 2); return; } rec.taken = true; if (CBZ.cityForceStars) safe(function () { CBZ.cityForceStars(5); }); end();
  }
  function force(rec) {
    const L = rec && rec._line;
    if (!L || !L.on || L.rec !== rec || rec.taken || rec.destroyed || CBZ.player.dead) return false;
    if (J) return J.rec === rec;
    start(L);
    return true;
  }
  function deck() {
    if (CBZ.player._propSeat) return null;
    const L = line();
    if (!L || J && J.L !== L || L.pose.ph > CBZ.airline.PH.air) return null;
    const rec = L.rec, c = rec.group.userData.cabin, at = CBZ.cityCabinPlace(rec);
    return at && at.x >= c.walk.wall - 0.9 && Math.abs(at.z) < 1.15 ? rec : null;
  }
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerFixtures) return; wired = true; const V = CBZ.cityVerbWord, word = function (s) { return V && V.keep ? V.keep(s) : s; };
    // After a search the player may have no weapon. Deliberately seize
    // the cockpit, then give the pilot orders or take the controls.
    const target = { x: 0, z: 0 };
    I.registerFixtures({ id: "seize_cockpit", kind: "seize_cockpit", prio: 14, thumb: true, near: 4,
      list() {
        if (J) return null;
        const rec = deck(), w = rec && CBZ.cityCabinFlightDeck(rec);
        if (!w) return null;
        target.x = w.x; target.z = w.z; target.rec = rec;
        return [target];
      },
      reach: () => 5, dot: () => -1, name: () => "Cockpit",
      verbs: [{ id: "cockpit-force", slot: "j", bad: true, thumb: true, label: () => word("Hijack"),
        canShow: () => !J, onSelect: t => { if (deck() === t.rec) force(t.rec); } }] });
    const can = function () { return J && deck() === J.rec; };
    I.registerFixtures({ id: "hijack_pilot", kind: "hijack_pilot", prio: 14, thumb: true, near: 4,
      list: function () { if (!can() || !J.at || J.at.x < J.wall - 1.4 || J.L.pose.ph > CBZ.airline.PH.air) return null; const w = CBZ.cityCabinFlightDeck(J.rec); fix.p = pilot(J.rec); if (!fix.p && !w) return null; spot(); fix.to = fix.p ? goals() : []; return [fix]; },
      reach: function () { return 6; }, dot: function () { return -1; }, name: function (t) { return t.p ? "Pilot" : ""; },
      verbs: [0, 1].map(function (i) { return { id: "hijack-to" + i, slot: ["e", "i"][i], prio: 5 - i, thumb: true, label: function (t) { return t.to[i] ? word("To " + town(t.to[i])) : ""; }, canShow: function (t) { return !!t.to[i]; }, onSelect: function (t) { if (can() && t.to[i]) told(t.to[i]); } }; })
        .concat([{ id: "hijack-take", slot: "j", prio: 2, bad: true, thumb: true, label: function () { return word("Take over"); }, canShow: function () { return true; }, onSelect: () => { if (can()) take(); } }]) });
  }

  /* ---- THE FIGHTERS: two, from behind, and then beside the wing ---- */
  // They fly on the aeroplane's own course. When they are done with it (it goes down, you took it, it is over) they bank
  // away from the line they were on and climb out of sight, whatever becomes of the aeroplane.
  const AWAY = [];
  function escort(dt) {
    const p = J.L.pose, up = flying(J.L) && p.y > 140; let E = J.esc;
    if (!E) {
      const M = CBZ.milModels; if (!up || J.t < 35 || !M || !M.has || !M.has("jet")) return;
      E = J.esc = { jets: [], x: p.x, y: p.y, z: p.z, h: p.h, p: p.p, b: p.b, vx: 0, vy: 0, vz: 0, t: 0 };
      for (const s of [-1, 1]) { const m = safe(function () { return M.jet({}); }); if (!m || !m.group) continue; const G = m.group; G.userData.dynamic = true; G.rotation.order = "YXZ"; CBZ.city.arena.root.add(G); if (m.rig && m.rig.pose) safe(function () { m.rig.pose({ gear: 0 }); }); E.jets.push({ g: G, s: s, back: 2600, out: 700, up: 120, v: 0, k: 0 }); }
      fly(E, 0); return;
    }
    if (!up) { breakOff(); return; }
    if (!E.jets.length || !(dt > 0)) return;
    const q = 1 - Math.exp(-dt * 2);
    E.vx += ((p.x - E.x) / dt - E.vx) * q; E.vy += ((p.y - E.y) / dt - E.vy) * q; E.vz += ((p.z - E.z) / dt - E.vz) * q;
    E.x = p.x; E.y = p.y; E.z = p.z; E.h = p.h; E.p = p.p; E.b = p.b;
    if (J.t > 75 && !J.told) { J.told = true; say(pilot(J.rec), "There are two fighter jets out there, and they want us to land.", 3.4); }
    const k = 1 - Math.exp(-dt * 0.11);
    for (const e of E.jets) { e.back += (-6 - e.back) * k; e.out += (46 - e.out) * k; e.up += (3 - e.up) * k; }
    fly(E, dt);
  }
  function fly(E, dt) {
    const fx = Math.cos(E.h), fz = -Math.sin(E.h); E.t += dt;
    for (const e of E.jets) {
      e.g.position.set(E.x - fx * e.back - fz * e.s * e.out, E.y + e.up + Math.sin(E.t * 0.7 + e.s) * 1.2, E.z - fz * e.back + fx * e.s * e.out);
      e.g.rotation.set(-E.p - 0.3 * e.k, E.h + Math.PI / 2, -E.b - e.s * 0.9 * e.k);
    }
  }
  function breakOff() { const E = J.esc; if (E && E.jets.length) AWAY.push(E); J.esc = { jets: [] }; }
  function leaving(dt) {
    for (let i = AWAY.length - 1; i >= 0; i--) {
      const E = AWAY[i], hold = Math.exp(-dt * 0.5); let far = 0;
      E.x += E.vx * dt; E.y += E.vy * dt; E.z += E.vz * dt; E.vy *= hold; E.p *= hold; E.b *= hold;
      for (const e of E.jets) { e.k += (1 - e.k) * (1 - Math.exp(-dt * 1.4)); e.v = Math.min(260, e.v + 40 * dt); e.out += e.v * e.k * dt; e.up += e.v * 0.45 * e.k * dt; e.back -= e.v * 0.6 * e.k * dt; far = Math.max(far, e.out); }
      fly(E, dt);
      if (far > 3200 && (far > 15000 || !CBZ.unseen || E.jets.every(function (e) { return CBZ.unseen(e.g); }))) { clear(E); AWAY.splice(i, 1); }
    }
  }
  function clear(E) { for (const e of E.jets) if (e.g.parent) e.g.parent.remove(e.g); E.jets.length = 0; }

  /* ---- WHERE IT COMES DOWN ---- */
  function police() {
    const L = J.L, f = L.own && !L.own.hold ? L.own.film : L.legs[L.pose.leg].film, ap = f.to, a = f.a, n = (f.n - 1) * 8, hx = L.own ? a[n] : f.gt.x, hz = L.own ? a[n + 2] : f.gt.z; J.police = true; if (ap.group && !ap.group.parent) return;
    // (nobody comes into being in sight: each car and man stands there once his own spot is unseen; J.cars/J.cops only count them)
    const H = J; unwait(); const later = function (at, make) { if (CBZ.unseen) H.wait.push(CBZ.unseen(at, make)); else make(); };
    for (let i = 0; i < 3; i++) { const b = i * 2.1 + 0.6, x = hx + Math.cos(b) * 40, z = hz + Math.sin(b) * 40; later({ x: x, z: z, r: 2.6, h: 1.8 }, function () { const C2 = CBZ.frontier && CBZ.frontier.lawCar; let c = C2 ? safe(function () { return C2({ x: x, z: z, face: Math.atan2(hx - x, hz - z) + 1.2 }); }) : null; if (!c && CBZ.cityAddParkedCar) c = safe(function () { const q = CBZ.cityAddParkedCar(x, z, b, { model: CBZ.cityCruiserModel ? CBZ.cityCruiserModel() : null }); if (q && CBZ.cityMarkCruiser) CBZ.cityMarkCruiser(q); return q; }); if (c) H.cars.push(c); }); }
    for (let i = 0; i < 6; i++) { const b = i * 1.05, x = hx + Math.cos(b) * 34, z = hz + Math.sin(b) * 34; later({ x: x, z: z, r: 3, h: 1.8 }, function () { const c = safe(function () { return CBZ.citySpawnCop(x, z, i % 2 === 0); }); if (c) H.cops.push(c); }); }
  }
  function unwait() { if (J) { for (const w of J.wait) w.off(); J.wait.length = 0; } }

  function end() { if (!J) return; unwait(); for (const p of people(J.rec)) if (p.char) p.char.handsUp = false; if (J.esc) breakOff(); J = null; raise = 0; }

  CBZ.onUpdate(43, function (dt) {                         // (after systems/airline.js has put it where it is)
    if (!g || g.mode !== "city" || !CBZ.airline) { if (J) end(); while (AWAY.length) clear(AWAY.pop()); return; } wire(); if (AWAY.length) leaving(dt);
    const P = CBZ.player, L = line();
    if (!J) { if (L && !P.dead && armed() && !P._propSeat) { if ((raise += dt) > 0.7) start(L); } else raise = 0; return; }
    J.t += dt; const rec = J.rec, L0 = J.L;
    if (L0.rec !== rec || rec.destroyed || rec.taken || P.dead) { end(); return; }
    const c = rec.group.userData.cabin; J.wall = c && c.walk ? c.walk.wall : 0; J.at = L === L0 && CBZ.cityCabinPlace ? CBZ.cityCabinPlace(rec) : null; hands(); challenge(dt); escort(dt); if (J.at) spot();
    const PH = CBZ.airline.PH, p = L0.pose;
    // both of them dead or down, and it flies: a while on its own, then not
    if (J.had && p.ph === PH.air && !pilot(rec)) { J.dead += dt; if (J.dead > 1 && !J.warn) { J.warn = true; note("Nobody's flying the plane!", 3); } if (J.dead > 16) { CBZ.airline.drop(L0); end(); return; } } else { J.dead = 0; J.warn = false; }
    const f = L0.own ? L0.own.film : L0.legs[p.leg].film; if (!J.police && p.ph === PH.air && f.dur - p.t < f.dur - f.on + 22) police();
    // the door opens: whoever is not him runs
    const down = p.ph === PH.halt && p.t > 5 || p.ph === PH.stand && p.t > 5 && J.t > 6; if (down && !J.out) { J.out = true; if (CBZ.cityDeplane) CBZ.cityDeplane(rec, { limit: 40 }); if (p.ph === PH.halt && L) say(pilot(rec), "Okay, we're on the ground.", 3); } if (!down) J.out = false;
    if (!L && (J.gap = (J.gap || 0) + dt) > 20) { if (hyp(P.pos.x - p.x, P.pos.z - p.z) > 120 || p.ph === PH.halt) end(); } else if (L) J.gap = 0;
  });
  // the ground knows all the while where he is
  if (CBZ.cityWantedEyes) CBZ.cityWantedEyes(function () { return !!J; });
  CBZ.hijack = { force, now: function () { return J ? { line: J.L.id, goal: J.goal ? J.goal.id : null, t: Math.round(J.t), phase: J.L.pose.ph, people: people(J.rec).length, pilots: pilots(J.rec).filter(function (p) { return !p.dead; }).length, escort: J.esc ? J.esc.jets.length : 0, cops: J.cops.length } : null; }, end: end };
})();
