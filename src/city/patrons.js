/* ============================================================
   city/patrons.js — WHO PAYS FOR A CAMPAIGN, AND WHAT HE WANTS FOR IT.

   Owner (2026-12-29): "if someone pays for your campaign they may call and ask to meet and ask favors like lowering
   taxes or special tax for their company, exemptions or regulation relaxing or tariffing foreign car companies for
   their domestic car company".

   YOU RUN, and somebody rings: a man who builds cars, one who sells rifles, one who pours concrete, one who has the
   pumps, or the head of a gang. He comes to you, on foot, with a man of his beside him, and has the money with him.
   You take it or you don't. He asks for nothing. (He says so.)
   YOU HOLD THE CHAIR, and he rings again. Now it is one small thing, and it is always a real one: a tariff on the
   make that competes with his, no taxes for his company, the state's road work, a lower tax, police who look away.
   It is a clause like any other (city/terms.js), so whatever you say yes to is in force that minute and it costs what
   it costs. Haggle with him when he stands before you: say another sum.
   YOU SAY NO: he rings once more, less friendly. After that his money is with the people who want your chair: their
   people get rifles (Frontier: arms.js "opp:<i>"), the papers get a story, and some night they come (rising.js).
   Whom you refused while you ran pays for the other one's posters.
   YOU PAY for somebody: say it to him ("$20,000 for your campaign"). He remembers it to the dollar when you ask for
   something (city/terms.js, what he owes you), and that is all this file has to do with it.
   A COUNTRY YOU HURT with a tariff rings you before it answers.

   Kept: cityWorld.patrons = { L: [{ id, n: name, co, c: country, paid, st, at, no }], run: race seen, next }
   API  CBZ.patrons { list(), tick(dt), ring(def), offer(P, line, clauses, o), owed(country), _start(id) }
   LOAD: after terms.js, firstpeople.js, phone_apps.js. No DOM.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.patrons || !CBZ.terms) return;
  const g = CBZ.game || (CBZ.game = {}), T = CBZ.terms, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, num = function (v) { return isFinite(v) ? +v : 0; };
  const K = function () { return CBZ.cityFirstKit; }, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, clock = function () { return CBZ.worldDay ? CBZ.worldDay() + (CBZ.paceTime ? CBZ.paceTime() % 1 : 0) : 0; };
  const hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, $ = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); }, save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); };
  const book = function () { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure) : g.cityWorld; return w ? w.patrons || (w.patrons = { L: [], next: 0 }) : { L: [], next: 0 }; };
  const wire = function (t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); }, F = function () { return CBZ.frontier && CBZ.frontier.realm ? CBZ.frontier : null; };

  // ================================================================ the five of them
  /* pay: what he brings, times how rich the place is. want(): the clauses, from your side of the table (by "a": you do it), and how he puts it */
  const WHO = {
    volante: { name: "Grant Halloran", g: "m", co: "Volante", role: "Volante Auto Group", pay: 24000, hi: "I build cars here. My competition imports theirs.", ask: function () { return ["Kotori's putting us out of business. If you put a thirty percent tariff on their cars, my workers keep their jobs.", [{ k: "tariff", by: "a", x: "kotori", xt: "brand", pct: 30 }]]; } },
    ironclad: { name: "Dale Strand", g: "m", co: "Ironclad", role: "Ironclad Arms", pay: 18000, hi: "I make rifles. I like a place that takes its security seriously.", ask: function () { return ["Half your army's guns come from my factory. I'd like you to give us a tax break.", [{ k: "exempt", by: "a", x: "ironclad", xt: "company" }]]; } },
    granite: { name: "Ruth Kessler", g: "f", co: "Granite & Sons", role: "Granite & Sons", pay: 16000, hi: "I'm in construction. No offense, but your roads are terrible.", ask: function () { return ["I want the contract to fix your roads. It'll take about ten days, and the government pays for it.", [{ k: "contract", by: "a", x: "granite", xt: "company" }]]; } },
    meridian: { name: "Cole Brandt", g: "m", co: "Meridian", role: "Meridian Fuel", pay: 20000, hi: "I own the gas stations around here. People need me, they just don't like me.", ask: function () { return ["I want you to cut taxes by three points. Voters would love it, and so would I.", [{ k: "tax", by: "a", pct: 3, off: true }]]; } },
    boss: { gang: true, pay: 12000, hi: "I hear you're running for office. I'd like to help.", ask: function (P) { return ["I need your police to leave my people alone for ten days.", [{ k: "spare", by: "a", x: P && P.gid, xt: "gang", days: 10 }]]; } },
  };
  const IDS = ["volante", "granite", "boss", "ironclad", "meridian"];
  const bossOf = function () { const L = (CBZ.cityGangs || []).filter(function (q) { return q && q.id !== "player" && !q.wiped && !q.dead; }); return L.length ? L[Math.floor(hash(day(), L.length, 0x9a1) * L.length)] : null; };
  const rich = function (c) { const f = F(), i = f ? f.realm.index(c) : -1; return f && i >= 0 ? 0.45 + f.realm.income(i) / 26000 : 1.4; };
  const row = function (id) { return book().L.find(function (r) { return r.id === id; }); };

  // ================================================================ on the phone
  function ring(def) { return CBZ.phoneApps && CBZ.phoneApps.ring ? CBZ.phoneApps.ring(def) : null; }
  const partyOf = function (r) { return { key: "d:" + r.id, name: r.n, ped: BODY && BODY.r === r ? BODY.p : null, fund: 400000, company: r.id, gang: null, patron: r }; };
  /* somebody wants something of you, whoever he is: a call; yes and it is done, no and o.no() */
  function offer(P, line, c, o) {
    o = o || {}; const you = T.you(), t = T;
    return ring({ key: "deal:" + P.key + ":" + (o.key || day()), id: o.id || P.key, name: P.name, role: o.role || "", line: line, voicemail: o.voice || "Call me. " + P.name + ".", onMissed: o.miss || null, choices: [
      { id: "yes", label: "Accept", run: function () { const no = t.why(c, you, P); if (no) { if (o.cannot) o.cannot(no); return { ok: false, line: no.who && no.who.you ? no.line : "I can't do that." }; } const d = t.run(c, you, P); if (o.yes) o.yes(d); return { ok: d.ok, line: d.ok ? o.thanks || "I knew I could count on you." : d.line }; } },
      { id: "no", label: "Reject", run: function () { if (o.no) o.no(); return { ok: true, line: o.bye || "Okay. I'm going to remember this." }; } }].concat(o.meet ? [{ id: "meet", label: "Meet me", run: function () { o.meet(); return { ok: true, line: "I'm on my way." }; } }] : []) });
  }

  // ================================================================ in person: he and a man of his, on foot, out of a street you did not look into
  let BODY = null;
  function come(r, what) {
    const k = K(), P = CBZ.player && CBZ.player.pos; if (BODY || !k || !P || !CBZ.cityErrand) return false; const W = WHO[r.w] || WHO.volante; let q = null;
    for (let n = 0; n < 40 && !q; n++) { const a = hash(n, clock() * 7, 0x9a2) * 6.283, d = 24 + hash(n, clock() * 11, 0x9a3) * 46, x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d, y = k.floor(x, z); if (Math.abs(y - (P.y || 0)) > 3 || CBZ.cityWaterAt && CBZ.cityWaterAt(x, z) || safe(function () { return CBZ.cityNav && CBZ.cityNav.indoorLotAt && CBZ.cityNav.indoorLotAt(x, z); })) continue; const s = { x: x, z: z, y: y }; if (k.unseen(s) && !k.wall(s, { x: x + 1, z: z + 1, y: y }, y)) q = s; }
    if (!q) return false; const p = k.person(q, { k: "patron", seed: "patron:" + r.id, name: r.n, gender: W.g || "m", age: 58, outfit: W.gang ? "suit" : "suit", aggr: 0.3, wealth: 0.95 }); if (!p) return false; p.nameKnown = true; p.outfitId = p.outfitId || "suit";
    const man = k.person({ x: q.x + 1.2, z: q.z + 0.8, y: q.y }, { k: "patron-man", seed: "patronman:" + r.id, gender: "m", age: 34, outfit: "suit", aggr: 0.85, wealth: 0.5, hp: 150 }); if (man) { man.armed = true; man.weapon = "Pistol"; man.ammo = 24; }
    if (what === money && CBZ.cashBags && CBZ.cashBags.bring) safe(function () { CBZ.cashBags.bring(p, r.sum, "briefcase"); });
    BODY = { r: r, p: p, man: man, t: 0, what: what, ph: "walk" }; return true;
  }
  function away() { const b = BODY, k = K(); BODY = null; if (!b || !k) return; for (const p of [b.p, b.man]) if (p && !p.dead) safe(function () { k.off(p); }); }
  function walk(dt) {
    const b = BODY; if (!b) return; const k = K(), me = CBZ.player.pos, p = b.p, r = b.r; b.t += dt;
    if (k.gone(p) || p.ko > 0) { r.st = "dead"; r.no = 9; save(); if (b.man && !b.man.dead) { b.man.rage = CBZ.player; b.man.state = "fight"; } BODY = null; return; }
    if (k.upset(p)) { hurt(r, 2); BODY = null; return; } const d = Math.hypot(p.pos.x - me.x, p.pos.z - me.z), m = b.man;
    if (d > 170 || b.t > 150 && b.ph === "walk") { away(); r.at = clock() + 0.4; r.came = 0; return; }
    if (m && !k.gone(m) && !k.upset(m)) { const s = { x: p.pos.x + Math.cos(p.heading || 0) * 1.5, z: p.pos.z - Math.sin(p.heading || 0) * 1.5 }; if (Math.hypot(m.pos.x - s.x, m.pos.z - s.z) > 2.2) k.going(m, s, dt); else k.stand(m, d < 12 ? me : null); }
    if (b.ph === "walk") { if (d > 2.6) { k.going(p, { x: me.x + (p.pos.x - me.x) / d * 1.7, z: me.z + (p.pos.z - me.z) / d * 1.7 }, dt); return; } k.stand(p, me); if (!k.free()) return; b.ph = "talk"; b.t = 0; b.what(b); return; }
    k.stand(p, d < 12 ? me : null); if (b.ph === "done" && b.t > 4.5 || b.ph === "talk" && (b.t > 60 || d > 14)) { if (b.ph === "talk" && b.left) b.left(); away(); }
  }
  // his money, handed over: the case he came with (city/inventory.js). It is the money, so nothing goes into your wallet as well
  function hand(b, n) {
    const B = CBZ.cashBags, C = b.p._bagInHand; if (B && B.give && safe(function () { return B.give(b.p, T.you().ped, C && !C.dead ? C : n, "briefcase"); }, null)) return;
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); else g.cash = num(g.cash) + n; if (CBZ.sfx) CBZ.sfx("coin");
  }

  // ================================================================ while you run
  function start(id) {
    const B = book(), G = id === "boss" ? bossOf() : null, W = WHO[id]; if (id === "boss" && !G) return null; const race = CBZ.running && CBZ.running.now && CBZ.running.now(), c = race ? race.kind === "town" ? race.id : "republic" : T.land.mine(); if (!c) return null;
    const r = { id: id + ":" + c, w: id, n: G ? (G.boss && G.boss.name) || G.leaderName || G.name : W.name, co: G ? G.name : W.co, gid: G ? G.id : null, c: c, paid: 0, sum: Math.round(W.pay * rich(c) / 500) * 500, st: "calls", at: clock(), no: 0 }; if (row(r.id)) return null; B.L.push(r); if (B.L.length > 12) B.L.shift(); save(); return r;
  }
  const intro = function (r) { const W = WHO[r.w]; return (W.gang ? "" : r.n + ", " + W.role + ". ") + W.hi; };
  function callsRunning(r) {
    ring({ key: "patron:" + r.id, id: "patron:" + r.id, name: r.n, role: r.co, line: intro(r) + " I want to donate to your campaign. Where can we meet?", voicemail: "I'd like to donate to your campaign. Call me back.", onMissed: function () { r.at = clock() + 0.6; r.miss = (r.miss | 0) + 1; if (r.miss > 2) r.st = "gone"; },
      choices: [{ id: "come", label: "Accept", run: function () { r.st = "comes"; r.came = 0; r.at = clock(); save(); return { ok: true, line: "Stay where you are, I'll come to you." }; } }, { id: "no", label: "Reject", run: function () { refused(r); return { ok: true, line: "Okay. Then I'll donate to your opponent." }; } }] }); r.st = "rings"; }
  // no thanks: somebody else takes it
  function refused(r) { r.st = "rival"; save(); const n = CBZ.running && CBZ.running.now && CBZ.running.now(); if (n && CBZ.running.boost) CBZ.running.boost(-4, r.co + " is backing your opponent.", "patron:" + r.id); if (n && n.rivalName) wire(r.n + " of " + r.co + " is donating to the campaign of " + n.rivalName + "."); }
  function money(b) {
    const r = b.r, k = K(), Y = CBZ.sayLine; k.say(b.p, "There you are. I've been looking for you. " + $(r.sum) + ". It's for signs, gas, whatever you need."); setTimeout(function () { if (BODY !== b) return; k.say(b.p, "I'm not asking for anything in return. Do you want it?"); b.t = 0;
      choose(b, function () { hand(b, r.sum); r.paid = r.sum; r.st = "paid"; if (CBZ.running && CBZ.running.boost) CBZ.running.boost(5, "I just want to help out.", "patron:" + r.id); save(); k.say(b.p, "Great. Go win this thing. We'll talk after."); done(b); }, function () { refused(r); k.say(b.p, "Wow, an honest politician. Okay, suit yourself."); done(b); }); }, 3800);
  }
  const done = function (b) { b.ph = "done"; b.t = 0; };
  function choose(b, yes, no) { const I = CBZ.interactions; if (!I || !I.then) return; b.left = no; I.then(b.p, [{ id: "patron-yes", label: "Accept", fn: function () { b.left = null; yes(); } }, { id: "patron-no", label: "Reject", fn: function () { b.left = null; no(); } }], { secs: 45, person: true, reach: 7, armed: true }); }

  // ================================================================ in the chair
  function wants(r) { const W = WHO[r.w], a = W.ask(r); return { line: a[0], c: a[1] }; }
  function favour(r) {
    const w = wants(r), first = !r.no; r.st = "asks"; save();
    offer(partyOf(r), (first ? "Congratulations on the win! Remember that donation I gave you? I've got a small favor to ask. " : "I already asked you once, and I gave you " + $(r.paid) + ". So I'm asking again. ") + w.line, w.c, { key: r.id + ":" + r.no, id: "patron:" + r.id, role: r.co, voice: "Hey, it's me. I need to talk to you about something. Call me back.",
      yes: function () { r.st = "even"; r.at = clock() + 9; save(); }, cannot: function () { r.st = "even"; r.at = clock() + 6; save(); }, no: function () { hurt(r, 1); }, miss: function () { r.st = "paid"; r.at = clock() + 0.8; r.miss = (r.miss | 0) + 1; if (r.miss > 2) hurt(r, 1); }, bye: first ? "Okay, think about it. I'll call you again." : "Then I backed the wrong person.",
      meet: function () { r.st = "comes"; r.why = "favour"; r.came = 0; r.at = clock(); } });
  }
  function talk(b) {
    const r = b.r, w = wants(r), k = K(); k.say(b.p, w.line); b.t = 0; b.P = partyOf(r);
    choose(b, function () { const no = T.why(w.c, T.you(), b.P); const d = no ? { ok: false, line: no.line } : T.run(w.c, T.you(), b.P); r.st = "even"; r.at = clock() + 9; save(); k.say(b.p, d.ok ? "Thank you. I knew I could count on you." : "You can't? Then what did I give you all that money for?"); done(b); }, function () { hurt(r, 1); k.say(b.p, "Then I backed the wrong person."); done(b); });
  }
  // he was told no. Once: he asks again. Twice: his money is with those who want you gone
  function hurt(r, n) {
    r.no = num(r.no) + n; if (r.no < 2) { r.st = "paid"; r.at = clock() + 1.6; save(); return; } r.st = "against"; save(); const f = F(), i = f ? f.realm.index(r.c) : -1, rec = CBZ.polity && CBZ.polity.get(r.c); if (rec && rec.approval != null) rec.approval = Math.max(0, rec.approval - 9);
    wire(r.n + " of " + r.co + " says they gave " + (CBZ.cityPlayerName && CBZ.cityPlayerName() || "the new mayor") + "'s campaign " + $(r.paid) + " in cash and have the receipt."); if (f && i > 0 && f.arms) { f.arms.give("opp:" + i, { rifles: 3, ammo: 4 }); r.coup = clock() + 2.5 + hash(i, day(), 0x9a4) * 2; } save();
  }

  // ================================================================ a country that is hurt by what you wrote rings before it answers (city/laws.js)
  function foreign(h, mine) {
    const B = T.country(h), L = CBZ.laws; if (!B || B.you || !L || !L.any(mine)) return false; const list = L.list(mine).filter(function (q) { return q.k === "tariff" && (q.on === h || q.on === "foreign" || L.home(q.on) === h); }); if (!list.length) return false; const q = list[0], rich_ = T.land.money(h), n = Math.max(1000, Math.min(12000, Math.round(rich_ * 0.12 / 500) * 500)), c = [{ k: "tariff", by: "a", x: q.on === "foreign" ? null : q.on, xt: q.on === h ? "country" : "brand", off: true }]; if (rich_ > n * 2) c.push({ k: "money", by: "b", n: n, x: "treasury" });
    return !!offer(B, "I'm calling about your tariff. It's killing our factories. " + (c.length > 1 ? "If you drop it, we'll pay you " + $(n) + " for your treasury." : "You need to drop it, or we'll put one on you too."), c, { key: "tariff:" + h, role: "Leader of " + T.land.name(h), voice: "I'm calling about your new tariff. Call me back.", thanks: "Thank you. I appreciate it.", bye: "Okay. Then expect one from us. Goodbye.", no: function () { L.tariff(h, mine, "country", 25); wire(T.land.name(h) + " hits back with a 25% tariff on everything from " + T.land.name(mine) + "."); } });
  }

  // ================================================================ the clock of it
  let acc = 0; function tick(dt) {
    if (g.mode !== "city" || g.state !== "playing" || !g.cityWorld || CBZ.net && CBZ.net.active && CBZ.net.guest && CBZ.net.guest()) return; walk(dt); if ((acc += dt) < 1) return; acc = 0; const B = book(), now = clock(), k = K(); if (!k || CBZ.player.dead) return;
    const race = CBZ.running && CBZ.running.now ? CBZ.running.now() : null, mine = T.land.mine();
    if (race && !race.sitting) { const id = race.id + ":" + race.kind; if (B.run !== id) { B.run = id; B.next = now + 0.25; B.k = Math.floor(hash(day(), race.id.length, 0x9a5) * IDS.length); B.cnt = 0; } if (now > B.next && num(B.cnt) < 3) { B.cnt = num(B.cnt) + 1; B.next = now + 1.1; for (let n = 0; n < IDS.length; n++) { const r = start(IDS[(B.k + B.cnt + n) % IDS.length]); if (r) break; } } }
    for (const r of B.L) {
      if (r.st === "gone" || r.st === "dead" || r.st === "rival") continue; if (now < r.at) continue; const there = r.c === mine;
      if (r.st === "calls") { if (race) callsRunning(r); else r.st = "gone"; break; }
      if (r.st === "rings") { if (now > r.at + 1.5) { r.st = "calls"; r.at = now + 0.5; } continue; }
      if (r.st === "comes" && !BODY && !(r.came > 14) && k.free() && !safe(function () { return CBZ.cityNav.indoorLotAt(CBZ.player.pos.x, CBZ.player.pos.z); })) { r.came = num(r.came) + 1; if (come(r, r.why === "favour" ? talk : money)) r.why = r.why; break; }
      if (r.st === "paid" && there) { if (!r.won) { r.won = 1; r.at = now + 0.7; } else favour(r); break; }
      if (r.st === "paid" && !race && !there && !r.lost) { r.lost = 1; r.st = "gone"; if (CBZ.phoneNotify) CBZ.phoneNotify({ app: "messages", from: r.n, text: "You lost, so that's my money down the drain. Good luck." }); break; }
      if (r.st === "even" && there) { r.st = "paid"; r.no = 0; r.at = now + 6; break; }
      if (r.st === "against" && r.coup && now > r.coup && there) { r.coup = 0; const f = F(), i = f ? f.realm.index(r.c) : -1; if (f && i > 0 && f.rising && f.rising.rise) safe(function () { f.rising.rise(i, "opp:" + i); }); break; }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.63, tick);
  CBZ.patrons = { list: function () { return book().L; }, tick: tick, ring: ring, offer: offer, foreign: foreign, party: function (id) { const r = row(id); return r ? partyOf(r) : null; }, WHO: WHO, body: function () { return BODY; }, _start: start, _come: come, _favour: favour, reset: function () { away(); } };
})();
