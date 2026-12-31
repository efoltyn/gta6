/* ============================================================
   city/generals.js — EVERY ARMY HAS ONE PERSON AT THE TOP OF IT, AND THAT PERSON HAS AN OPINION.

   Owner (2026-12-29): "if you take your gang to White House and kill everyone and declare a coup the military might
   support you or they might send missiles tanks and planes to kill you ... the president's relationship and yours
   with the generals and military matters".

   Whether soldiers came was a die with a country's name on it. Now somebody decides: one general to a country, with a
   name, a desk at the barracks (Frontier: the office of the town's base) and a phone.
     WHAT HE THINKS OF HIS RULER is the number that brings a palace down (city/insiders.js facts: pay, how the ruler is liked,
     lost wars) and what he has seen himself: soldiers ordered to shoot at a crowd, a friend shot.
     WHAT HE THINKS OF YOU is his own: money you brought, wars between you, what the country says about you.
   HE IS SPOKEN TO like anybody (city/terms.js): "Stand with me and I give you $20,000", "Take the house". Whoever has his word finds
   the barracks on his side that night. Whoever asks a loyal one has told the ruler.
   DEAD, he gives no orders: for three days nobody sends an aeroplane, and the next one was his deputy and remembers.

   Kept: cityWorld.generals = { c: { i: { n: [name, "m"|"f"], k: how many there were, m: his mood, y: you, w: whose, wd, met, lame, told } } }
   API  CBZ.generals { of(i), loyal(i), bias(i), regard(i), sway(i, loyal), shaken(i, n, why), gift(i, $), win(i, who), ours(i, who),
                       refused(i), rise(i, who), turns(i), lame(i), dies(i, by), party(i), body(i), mint(i, q), price(i), day() }
   LOAD: after city/takeover.js, city/insiders.js, city/patrons.js, city/terms.js. No DOM.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.generals || !CBZ.onUpdate || !CBZ.takeover) return;
  const g = CBZ.game || {}, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[generals]", e); return d; } };
  const F = function () { return CBZ.frontier && CBZ.frontier.realm ? CBZ.frontier : null; }, Q = function () { const f = F(); return f && f.realm; }, TK = CBZ.takeover, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); }, me = function () { return CBZ.player && CBZ.player.pos; }, save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); };
  const book = function () { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure) : g.cityWorld; return w ? w.generals || (w.generals = { c: {} }) : { c: {} }; }, row = function (i) { const b = book(); return b.c[i] || (b.c[i] = { n: null, k: 0, m: 0, y: 0 }); };
  const cid = function (i) { if (Q()) return Q().id(i); const p = CBZ.polity && CBZ.polity.list ? (CBZ.polity.list("country") || []).find(function (r) { return r && r.office; }) : null; return p ? p.id : "republic"; }, name = function (i) { return Q() ? Q().short(i) : "the Republic"; };
  const yours = function (i) { if (i > 0) return !!(Q() && Q().yours(i) && Q().row(i).over == null); const c = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null; return !!(c && c.kind === "player"); };
  const mil = function (i) { return CBZ.polwar && CBZ.polwar.militaryOf ? safe(function () { return CBZ.polwar.militaryOf(cid(i)); }, null) : null; }, wire = function (t) { if (CBZ.worldIsMine && !CBZ.worldIsMine()) return; if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); };
  const guest = function () { return !!(CBZ.worldIsMine && !CBZ.worldIsMine()); };
  // who I am on the paper that everybody reads (net/netnation.js)
  const self = function () { const N = CBZ.net, K = CBZ.netNation; return N && N.active && N.guest && N.guest() && K ? "net:" + K.tag(N.id) : "player"; };

  // ================================================================ who it is
  function cab() { const P = CBZ.presidency, c = P && P.cabinet ? safe(function () { return P.cabinet().general; }, null) : null; return c && c.name && !c.dead && !c.vacant ? c : null; }
  function of(i) {
    const r = row(i), c = i ? null : cab(); if (c) return { i: i, name: c.name, g: c.gender || "m", sid: c.sid };
    if (!r.n) { const w = H(i, r.k, 0x9e1) < 0.3 ? "f" : "m", rng = CBZ.seedStream ? CBZ.seedStream("general:" + i + ":" + r.k) : function () { return H(i, r.k, 0x9e2); }; r.n = [CBZ.cityMintName ? safe(function () { return CBZ.cityMintName(rng, w); }, "") || "Ada Voss" : "Ada Voss", w]; }
    return { i: i, name: r.n[0], g: r.n[1], sid: "gen_" + i + "_" + r.k };
  }
  const he = function (i) { return of(i).g === "f" ? "she" : "he"; }, last = function (i) { return of(i).name.split(" ").pop(); };

  // ================================================================ what is thought, and of whom
  // (added to the number of insiders.js. In your own chair what is thought of you is what is thought of the ruler)
  const bias = function (i) { const r = row(i); return clamp(r.m + (yours(i) ? r.y * 0.3 : 0), -60, 60); };
  const loyal = function (i) { const N = CBZ.insiders; return N && N.facts ? clamp(safe(function () { return N.facts(i).army; }, 55), 0, 100) : clamp(55 + bias(i), 0, 100); };
  function regard(i) {
    const r = row(i), f = F(); let v = r.y; if (yours(i)) v = v * 0.5 + (loyal(i) - 50) * 1.4; else { if (f && f.chair) v += safe(function () { return f.chair.regard(i); }, 0) * 0.3; const L = CBZ.terms && CBZ.terms.land, m = L && L.mine && L.mine(); if (m && L.foe(m) === cid(i)) v -= 45; } if (ours(i)) v += 25; return Math.round(clamp(v, -100, 100));
  }
  const price = function (i) { const m = mil(i); return Math.round(Math.max(24, Math.min(400, m && m.soldiers || 30)) * 90 / 500) * 500; };
  const lame = function (i) { const r = row(i); return !!(r.lame && day() < r.lame); };
  // how much of the army that decides about somebody new in the chair is him: -45..45 (takeover.js mind). `was`: how he stood to the old one
  function sway(i, was) { if (ours(i)) return 60; return clamp(row(i).y * 0.4 - ((was == null ? 55 : was) - 50) * 0.55 + (lame(i) ? 18 : 0), -45, 45); }
  function shaken(i, n, why) { const r = row(i); r.m = clamp(r.m + n, -60, 40); if (yours(i) && n <= -8 && why && !guest()) { r.why = why; if (CBZ.phoneNotify && (r.said == null || day() - r.said >= 2)) { r.said = day(); CBZ.phoneNotify({ app: "messages", from: "General " + last(i), text: H(i, day(), 0x9e3) < 0.5 ? "I joined up to fight enemy soldiers. Those weren't soldiers." : "Two of my officers just quit over this, and I don't blame them.", priority: 2 }); } } save(); }
  function gift(i, n) { const r = row(i); r.y = clamp(r.y + 55 * (1 - Math.exp(-Math.max(0, n) / (price(i) * 1.6))), -100, 90); r.met = 1; save(); return r.y; }

  // ================================================================ whose he is
  const ours = function (i, who) { const r = row(i); return !!r.w && r.w === (who || self()) && day() - (r.wd || 0) <= 25; };
  function win(i, who) { const r = row(i); r.w = who || self(); r.wd = day(); r.met = 1; r.y = Math.max(r.y, 35); save(); return true; }
  // he was asked, and did not want it. One who likes his ruler does not keep it to himself
  function refused(i) {
    const r = row(i); r.met = 1; if (yours(i) || r.asked != null && day() - r.asked < 3) return false; r.asked = day(); r.y = clamp(r.y - 6, -100, 100); const l = loyal(i); if (l < 52 || H(i, day(), 0x9e4) > (l - 40) / 60) { save(); return false; }
    r.y = clamp(r.y - 14, -100, 100); const f = F(); if (f && f.favor && i) safe(function () { f.favor(i, -14, "Everybody knows he tried to bribe the army.", "gen" + day()); }); if (f && f.rulerDead && f.rulerDead.warn && i) safe(function () { f.rulerDead.warn(i); }); if (f && f.realm && i) f.realm.worn(i, "base", -0.04);
    setTimeout(function () { wire("Someone tried to bribe General " + last(i) + " of " + name(i) + ", who turned it down and reported it."); }, 45000); save(); return true;
  }
  /* HE GOES. For whoever has his word; for nobody: then for himself. With you there it is lorries and men (frontier/rising.js) */
  function rise(i, who) {
    const r = row(i), to = who || (r.w && day() - r.wd <= 25 ? r.w : null); if (yours(i) && (!to || to === self())) return { ok: false, line: "We've already got the house. You're in charge." }; const E = CBZ.exile;
    if (!E || !E.siege) return TK.coup(i, { by: "army" }); const ok = E.siege(i, "army", { to: to, quick: true }); if (!ok) return { ok: false, line: "Not tonight. There's already someone else attacking that house." };
    if (r.w === to) r.wd = day(); save(); return { ok: true, line: H(i, day(), 0x9e5) < 0.5 ? "Give me ten minutes. We're on our way. Stay clear of the windows." : "We're on our way. My soldiers have been ready for this for days." };
  }
  // he has had enough of whoever sits there: tomorrow he is at the desk (insiders.js brings him)
  function turns(i) { const N = CBZ.insiders; if (!N || !N.row) return false; const r = row(i), l = loyal(i); if (l > 18) r.m = clamp(r.m - (l - 18), -60, 60); const q = N.row(i); q.k = "general"; q.due = day(); q.rest = null; q.order = q.order || null; save(); return true; }
  function dies(i, by) {
    const r = row(i), o = of(i); if (r.dead === o.sid) return; r.dead = o.sid; const c = i ? null : cab(); if (c && CBZ.presidency.cabinetRecord) { const q = safe(function () { return CBZ.presidency.cabinetRecord("general"); }); if (q && !q.dead) { q.dead = true; if (CBZ.presidency.emit) safe(function () { CBZ.presidency.emit("cabinet-death", { role: "general", name: o.name }); }); } }
    r.k++; r.n = null; r.w = null; r.lame = day() + 3; r.m = clamp(r.m - (yours(i) ? 12 : 0), -60, 60); r.y = clamp(by === "you" ? -45 : r.y * 0.4, -100, 100); r.met = 0; const f = F(); if (by === "you" && i && f && f.favor) safe(function () { f.favor(i, -18, "He shot the General! Right in front of everyone at the base!", "gen" + day()); });
    wire("General " + o.name + " of " + name(i) + " has been shot dead. General " + last(i) + " takes over an army without orders."); save();
  }

  // ================================================================ in the flesh: at the desk in the barracks
  let B = null, acc = 0;
  function mint(i, q, o) {
    if (!CBZ.cityPostNpc) return null; const w = of(i), p = safe(function () { return CBZ.cityPostNpc(q.x, q.z, Object.assign({ src: "general", kind: "civilian", job: "General", archetype: "executive", outfit: "service_dress", name: w.name, gender: w.g, aggr: 0.6, wealth: 0.8, armed: true, weapon: "Pistol", hp: 150, behavior: "defensive" }, o || {})); }, null); if (!p) return null;
    p.name = w.name; p.job = "General"; p._general = i; p._genSid = w.sid; p.organization = "army:" + cid(i); if (Q()) p._land = i; if (p.group && q.face != null) p.group.rotation.y = q.face; p.nameKnown = !!row(i).met; return p;
  }
  const gone = function (p) { return !p || p.dead || CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0 && !p._dormant; };
  const body = function (i) { return B && B.i === i && !gone(B.p) ? B.p : null; };
  // the office of a base that has one (frontier/base_shapes.js part 8); where there is none he stands before the flag, inside the gate
  function desk(i) { const f = F(), b = f && f.bases && f.bases[i]; if (!b || !b.at || !b.size) return null; const q = b.size > 1 ? b.at(44.4, 36.3) : b.at(24, 20), t = b.size > 1 ? b.at(45.4, 37.7) : b.at(28, -10); return { x: q.x, z: q.z, face: Math.atan2(t.x - q.x, t.z - q.z), b: b }; }
  function people() {
    const p = me(), f = F(); if (!p || !f || !f.bases) return; if (B) {
      const d = B.p && B.p.pos ? Math.hypot(B.p.pos.x - p.x, B.p.pos.z - p.z) : 1e9; if (B.p && B.p.dead) { dies(B.i, B.p._presByPlayer ? "you" : ""); B = null; return; }
      if (gone(B.p)) { B = null; return; } if (B.p.restraint && B.p.restraint.state === "in_vehicle") { dies(B.i, ""); B = null; return; } if (d < 6 && !row(B.i).met) { row(B.i).met = 1; B.p.nameKnown = true; save(); } if (d > 330 && !B.p.rage && !B.p.restraint && (!CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen(B.p.pos))) { const q = B.p; B = null; if (CBZ.cityDespawnPed) safe(function () { CBZ.cityDespawnPed(q); }); else if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(q); }); } return;
    }
    for (let i = 0; i < f.realm.N; i++) {
      const b = f.bases[i]; if (!b || !b.gate || Math.abs(b.gate.x - p.x) > 260 || Math.abs(b.gate.z - p.z) > 260) continue; const q = desk(i); if (!q || row(i).dead === of(i).sid || q.b.hurt && q.b.hurt[1] && q.b.hurt[1].indexOf && q.b.hurt[1].indexOf(8) >= 0) continue; if (Math.hypot(q.x - p.x, q.z - p.z) < 26 && CBZ.leave && CBZ.leave.unseen && !CBZ.leave.unseen({ x: q.x, y: 1.2, z: q.z })) continue;
      const m = mint(i, q); if (!m) return; if (CBZ.cityPostStand) safe(function () { CBZ.cityPostStand(m, { x: q.x, z: q.z, face: q.face, kind: "watch", relaxed: true, minStars: 9, leash: 30, radius: 0.4, tag: "general" }); }); B = { i: i, p: m }; return;
    }
  }

  // ================================================================ on the phone, once you have met
  function party(i) { const o = of(i), P = { key: "gen:" + i, name: "General " + last(i), ped: body(i), general: i, fund: 4000 }; return P; }
  const known = function (i) { return !!(row(i).met || yours(i)); };
  (CBZ.phoneBook = CBZ.phoneBook || []).push({
    contacts: function () { const L = [], n = Q() ? Q().N : 1; for (let i = 0; i < n; i++) if ((book().c[i] || yours(i)) && known(i) && !lame(i)) L.push({ id: "gen:" + i, name: "General " + last(i), role: "Army of " + name(i), kind: "leader" }); return L; },
    script: function (s) { const q = /^gen:(\d+)$/.exec(s); if (!q) return null; const i = +q[1], v = regard(i), l = loyal(i); return { line: ours(i) ? "I'm alone. You can talk." : yours(i) ? l < 35 ? "What is it? I'm busy." : l > 70 ? "Yes, sir. What do you need?" : "Yes?" : v < -30 ? "How did you get this number? Don't call here again." : l < 35 ? "Hang on, let me step outside. Okay, go ahead." : "Who is this? How'd you get this number?", choices: [] }; },
  });
  // the ruler hears it from him before it comes to anything: he rings and says what it is
  function rings(i) {
    const r = row(i), O = CBZ.patrons; if (!O || !O.offer || guest() || lame(i)) return; const l = loyal(i); if (l >= 38 || r.told != null && day() - r.told < 6) return; r.told = day(); const m = mil(i), low = m && m.readiness != null && m.readiness < 0.5, sum = Math.max(1000, Math.round(price(i) * (low ? 1 : 0.6) / 500) * 500); save();
    O.offer(party(i), (r.why ? "My soldiers are still upset about what you had them do. " : low ? "My soldiers don't even have decent boots. " : "My soldiers are losing respect for you, and honestly I get it. ") + "$" + sum.toLocaleString("en-US") + " from the treasury would help a lot. Can you get it to us this week?", [{ k: "money", by: "a", n: sum, x: "treasury" }], { key: "gen:" + i + ":" + day(), id: "gen:" + i, role: "Army of " + name(i), voice: "It's about my soldiers. Call me back when you can.", thanks: "Thank you. I'll make sure they know it came from you.", bye: "Okay. But don't say I didn't warn you.",
      yes: function () { paid(i, sum); }, no: function () { shaken(i, -9); }, cannot: function () { shaken(i, -4); }, miss: function () { r.told = day() - 5; } });
  }
  // pay for the barracks: better kept, and he knows whose money it was
  function paid(i, n) { const r = row(i); gift(i, n); r.m = clamp(r.m + 18, -60, 40); r.why = null; if (Q() && Q().worn) safe(function () { Q().worn(i, "base", -0.12); }); const m = mil(i); if (m) m.readiness = Math.min(1, (m.readiness == null ? 0.5 : m.readiness) + 0.12); save(); }

  function morning() { if (guest()) return; const b = book(), d = day(); if (b.day === d) return; b.day = d; for (const k in b.c) { const r = b.c[k]; r.m *= 0.9; r.y *= 0.975; if (Math.abs(r.m) < 0.5) r.m = 0; if (r.w && d - r.wd > 25) r.w = null; if (r.lame && d >= r.lame) r.lame = null; } const n = Q() ? Q().N : 1; for (let i = 0; i < n; i++) if (yours(i)) rings(i); save(); }
  if (CBZ.onNewDay) CBZ.onNewDay(function () { safe(morning); });
  CBZ.onUpdate(48.44, function (dt) { if ((acc += dt || 0) < 0.7) return; acc = 0; if (g.mode !== "city" || g.state && g.state !== "playing" || !CBZ.city || guest()) return; safe(people); });
  CBZ.generals = { of: of, loyal: loyal, bias: bias, regard: regard, sway: sway, shaken: shaken, gift: gift, paid: paid, win: win, ours: ours, self: self, refused: refused, rise: rise, turns: turns, lame: lame, dies: dies, party: party, body: body, mint: mint, price: price, day: morning, row: row, he: he, last: last, rings: rings };
})();
