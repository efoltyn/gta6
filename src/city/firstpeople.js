/* ============================================================
   city/firstpeople.js: WHO SPEAKS TO A NEW MAN. (Gang City)

   Read as somebody who has never played: the Debtor owed 48,000 dollars to
   nobody, and nothing in the game could lower the number. The Marked had a
   price on his head and not one man looked at him (city/origins.js set a field
   only the radar reads). The Hustler, the Tenant, the Barfly and the broken
   Executive stood in a street and nobody said a word. Now somebody comes:

     THE COLLECTOR   for whoever owes: once a day, on foot, to where you are.
                     He asks, you give him something or you do not. The first
                     visit is a word, whatever you answer; the second time he
                     throws you down, after the third he does not ask. Dead, he is missed, and
                     the next one adds what he cost. Paid, it is over
     THE SLATE       the Barfly owes the bar: he pays the man behind it
     THE ERRAND      a man by a shop door near where you begin has forty dollars
                     for whoever carries something to another door and comes
                     back. The first time he crosses the street to say so. Sixty, ninety, then tomorrow. For whoever is broke
     THE EVENING     the first time it gets dark and he has no bed, somebody who
                     knows him writes where there is one (Marla, his crew, the
                     man with the errands), and the map has it
     THE HUNTERS     a price on you: somebody in the street looks twice, says it,
                     and only then goes for his gun. One at a time, two at most.
                     After twelve of them whoever paid calls it off

   All of it is saved with the life (w.first). Four looks a second, at most one
   collector, one errand man and two hunters.

   API  CBZ.cityFirst
     hunt(n, open)   a price: n men, or (open) everybody   (city/origins.js)
     bar(lot)        he owes this bar                       (city/origins.js)
     state()         for tools
   Flag: CONFIG.FIRST_PEOPLE (?cfg_FIRST_PEOPLE=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || CBZ.cityFirst) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.FIRST_PEOPLE == null) CFG.FIRST_PEOPLE = true;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }, hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const P = function () { return CBZ.player; }, PA = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }, E = function () { return CBZ.cityErrand; };
  const day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; };
  const up1 = function (c) { return c.toUpperCase(); };
  const money = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); }, first = function (n) { return String(n || "").split(" ")[0]; };
  const curtain = function () { return !!(CBZ.camIntroActive && CBZ.camIntroActive()); };                   // the opening's camera: what is put down now was always there
  const indoors = function (x, z) { const N = CBZ.cityNav; return N && N.indoorLotAt ? safe(function () { return N.indoorLotAt(x, z); }, null) : null; };
  const floor = function (x, z) { return CBZ.floorAt ? +safe(function () { return CBZ.floorAt(x, z); }, 0) || 0 : 0; };
  const inLane = function (q) { return (CBZ.cityCars || []).some(function (c) { return c && c.pos && !c.dead && hyp(c.pos, q) < 4; }); };
  const wall = function (a, b, y) { return !!(CBZ.wallBetween && CBZ.wallBetween(a.x, a.z, b.x, b.z, (y || 0) + 1.4)); };
  const unseen = function (q) { return curtain() || !CBZ.leave || CBZ.leave.unseen({ x: q.x, y: q.y || 0, z: q.z }); };
  // a place where somebody may stand from now on: nobody sees it, or it is further off than people are drawn
  const offstage = function (q) { const B = CBZ.pedDrawBand && CBZ.pedDrawBand(); return !!B && hyp(q, P().pos) > B.post + 6 || unseen(q); };

  function ledger() { return CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; }
  function book() { const w = ledger(); return w && w.originPlayed ? w.first || (w.first = {}) : null; }
  function save() { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit, 0); }
  function say(p, line, secs) { if (p && !p.dead && CBZ.speech && CBZ.speech.say) safe(function () { return CBZ.speech.say(p, line, { secs: secs || Math.max(2.2, 1 + line.length * 0.05), ear: 24, force: true }); }, 0); }
  function voice(line) { if (CBZ.speech && CBZ.speech.phone) safe(function () { return CBZ.speech.phone(line, { secs: Math.max(2.6, 1.2 + line.length * 0.05) }); }, 0); }
  // he can be spoken to: on his feet, outside of everything that has a hold of him
  // (somebody else is speaking to him, or on his way: peds.js cityEar)
  const hears = function (p) { const e = CBZ.cityEar && CBZ.cityEar.who(); return !e || e === p; };
  function free() { const p = P(); return !!(p && p.pos && !p.dead && !p.driving && !p._aircraft && !p._cityArrested && !g.busted && !(g.wanted > 0) && !(p.ko > 0) && !((p._fighting || 0) > 0) && !(CBZ.cityNoTime && CBZ.cityNoTime()) && !CBZ.cityMenuOpen && !(CBZ.campaignUI && CBZ.campaignUI.cinematic && CBZ.campaignUI.cinematic())); }
  const level = function (p) { return Math.abs((p.pos.y || 0) - (P().pos.y || 0)) < 2.5; };                // (he is in the street, not eleven floors over it)
  const outside = function () { const p = P(); return !indoors(p.pos.x, p.pos.z) && Math.abs((p.pos.y || 0) - floor(p.pos.x, p.pos.z)) < 1.6; };

  /* ---- a body of ours */
  const SOON = {};
  function person(q, o) {
    if (!CBZ.cityPostNpc || !E()) return null; const rng = CBZ.seedStream ? CBZ.seedStream("first:" + o.seed) : Math.random;
    const nm = o.name || (CBZ.cityMintName ? safe(function () { return CBZ.cityMintName(rng, "m"); }, "") : "") || "Vic Moretti";
    const opts = { src: "first:" + o.k, job: "resident", archetype: "resident", kind: "civilian", gender: o.gender || "m", age: o.age, name: nm, outfit: o.outfit, aggr: o.aggr == null ? 0.3 : o.aggr, wealth: o.wealth || 0.4, hp: o.hp, floorY: o.floorY, rng: rng }, H = !o.now && CBZ.cityPostAhead && (SOON[o.seed] || (SOON[o.seed] = {}));
    // (made a piece at a time: whoever asked asks again in a moment, null till then)
    if (H && !safe(function () { return CBZ.cityPostAhead(H, q.x, q.z, opts); }, true)) return null; delete SOON[o.seed];
    const p = safe(function () { return H && H.J ? CBZ.cityPostSoon(H, q.x, q.z, opts) : CBZ.cityPostNpc(q.x, q.z, opts); }, null);
    if (p) { p._first = o.k; p._stands = true; E().hold(p); } return p;      // (_stands: he is seen from far off as well, city/far_people.js)
  }
  const gone = function (p) { return !p || p.dead || p.collected || (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0); };
  const upset = function (p) { return p.rage || p.surrender || p.state === "fight" || E().flees(p) || p.ko > 0 || p.restraint || p.hostage; };
  function off(p) { if (!p || p.dead) return; E().free(p); if (CBZ.leave && CBZ.leave.go && !p.rage) safe(function () { return CBZ.leave.go(p, { tag: "first" }); }, 0); }
  function stand(p, q) { E().stand(p); if (q && CBZ.cityPedFaceTo) safe(function () { CBZ.cityPedFaceTo(p, q.x, q.z, 1); }, 0); }
  function fights(p, gun) {
    E().free(p); p.controlled = false; if (gun && !p.armed) { p.armed = true; p.weapon = "Pistol"; p.ammo = 12; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(p); }, 0); }
    p.rage = PA(); p.state = "fight"; p.pause = 0; p.aggr = Math.max(p.aggr || 0, 0.95);
  }
  /* WHOEVER WAITS SOMEWHERE COMES OUT OF A DOOR OR ROUND A CORNER when his place is in view (owner's look, r65). He used to
     wait for a moment in which nobody saw the place; a man who drives up a street looks at it all the way from two hundred
     metres, and found nobody there. q: where he will stand, w: the door beside it (doorway), b: the house it is in */
  function bring(q, w, b, o) {
    q.y = floor(q.x, q.z); if (unseen(q)) return person(q, o); if (!w) return null; const T = [];
    T.push({ x: w.inside.x, z: w.inside.z, door: 1 }); const tx = -w.nz, tz = w.nx, W = b ? (Math.abs(w.nx) > 0.5 ? b.d : b.w) || 14 : 14, cx = b ? b.ox != null ? b.ox : w.door.x : w.door.x, cz = b ? b.oz != null ? b.oz : w.door.z : w.door.z, c = (cx - w.door.x) * tx + (cz - w.door.z) * tz;
    for (const s of [1, -1]) { const m = c + s * (W / 2 + 1.4); T.push({ x: w.door.x + tx * m + w.nx * 3.5, z: w.door.z + tz * m + w.nz * 3.5 }); }
    for (const s of T) { s.y = floor(s.x, s.z); if (!s.door && (indoors(s.x, s.z) || CBZ.cityWaterAt && CBZ.cityWaterAt(s.x, s.z)) || hyp(s, P().pos) < 2.5 || !unseen(s)) continue; const p = person(s, o); if (p && s.door) p._via = { x: w.out.x, z: w.out.z, t: 0 }; return p; }
    return null;
  }
  // through the door first, then to his place. true while he is on his way
  function going(p, q, dt) {
    const v = p._via; if (v) { if (!v.t) E().through(p, v, 1.5); v.t += dt; if (hyp(p.pos, v) < 0.7 || v.t > 6) { p._via = null; p.moveOrder = null; } return true; }
    if (hyp(p.pos, q) < 0.9) return false; if ((p._goT = (p._goT || 0) - dt) <= 0) { p._goT = 0.8; E().go(p, q.x, q.z); } return true;
  }
  // beside a street door, not before it: { q, w }
  function beside(lot) {
    const w = doorway(lot); if (!w) return null; const y = floor(w.out.x, w.out.z);
    for (const s of [1.9, -1.9, 2.8, -2.8]) { const q = { x: w.door.x - w.nx * 1.3 - w.nz * s, z: w.door.z - w.nz * 1.3 + w.nx * s, y: y }; if (Math.abs(floor(q.x, q.z) - y) < 0.5 && !wall(q, w.out, y)) return { q: q, w: w, b: lot.building }; }
    return { q: { x: w.out.x - w.nz * 1.2, z: w.out.z + w.nx * 1.2, y: y }, w: w, b: lot.building };
  }
  /* PEOPLE WHO STAND SOMEWHERE AND HAVE SOMETHING TO SAY (city/race_season.js, city/comeback.js). `defs`: id -> { name, g, age, wears, known,
       tough, near (m, 95), here(): is he there now, at(): { q, w, b } or { q, way: [points he comes along] } or { q, floorY } (upstairs) or null, says(): [line, line],
       ask(): [[label, his answer or "", what it does]] (each once while you stand there; what it does may give lines of its own),
       down(p): he lies on the ground or is dead }
     One of them speaks at a time, whoever is nearest. */
  function company(defs) {
    const MEN = {}; let T = null, lookT = 0;
    // (home, or anybody still in sight: he walks off; only an unseen one is simply struck off)
    const out = function (m, home) { if (home || !unseen(m.p.pos)) off(m.p); else if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(m.p); }, 0); delete MEN[m.id]; if (T === m) T = null; };
    function put(id, D) {
      const a = D.at(); if (!a) return; const o = { k: id, seed: id + ":" + D.name, name: D.name, gender: D.g, age: D.age, outfit: D.wears, aggr: D.tough ? 0.8 : 0.2, wealth: D.wealth || 0.5, hp: D.tough ? 140 : 100, floorY: a.floorY }; let p = null;
      a.q.y = a.q.y == null ? floor(a.q.x, a.q.z) : a.q.y; if (a.w) p = bring(a.q, a.w, a.b, o); else if (unseen(a.q)) p = person(a.q, o); else if (a.way && unseen(a.way[0]) && hyp(a.way[0], P().pos) > 3) { p = person(a.way[0], o); if (p) p._via = { x: a.way[1].x, z: a.way[1].z, t: 0 }; }
      if (!p) return; p.nameKnown = !!D.known; keys(p); MEN[id] = { id: id, D: D, p: p, q: a.q, ph: "wait", t: 0, more: [], used: {} }; if (D.came) D.came(p);
    }
    const lines = function (m, L) { if (!L || !L.length) return; say(m.p, L[0]); m.more = L.slice(1).filter(Boolean); m.t = 0; };
    function man(m, dt) {
      const p = m.p, me = P(), D = hyp(p.pos, me.pos); m.t += dt;
      if (gone(p) || p.ko > 0) { if (!m.fell && (p.dead || p.ko > 0)) { m.fell = true; if (m.D.down) m.D.down(p); } if (gone(p)) { delete MEN[m.id]; if (T === m) T = null; } return; }
      if (upset(p)) { if (T === m) T = null; return; } if (!m.D.here()) { if (T !== m || m.t > 3 && !m.more.length) out(m, true); else if (m.more.length && m.t > 3) { say(p, m.more.shift()); m.t = 0; } return; }
      if (going(p, m.q, dt)) return; stand(p, D < 12 ? me.pos : null); if (m.more.length && m.t > 3.2) { say(p, m.more.shift()); m.t = 0; }
      if (m.ph === "wait" && D < 5.5 && hears(p) && (!T || D < hyp(T.p.pos, me.pos) - 0.7) && free() && level(p) && !curtain() && !wall(p.pos, me.pos, p.pos.y)) { m.ph = "ask"; if (T) T.ph = "said"; T = m; lines(m, m.D.says()); }
      if (m.ph === "ask" && D > 7) { m.ph = "said"; m.t = 0; if (T === m) T = null; } if (m.ph === "said" && (m.t > 20 || D > 12)) { m.ph = "wait"; m.used = {}; }
    }
    TALKS.push({ who: function () { return T && T.ph === "ask" && free() && hyp(T.p.pos, P().pos) < 4.5 ? T.p : null; }, name: function () { return T.D.name; }, set: function () {
      const m = T; return m.D.ask().filter(function (r) { return !m.used[r[0]]; }).slice(0, 3).map(function (r, i) { return { id: "say-" + m.id + "-" + i, label: r[0], fn: function () { m.used[r[0]] = 1; const L = r[2] ? r[2](m) : null; lines(m, Array.isArray(L) ? L : r[1] ? [].concat(r[1]) : []); } }; });
    } });
    return { men: MEN, talking: function () { return T ? T.id : ""; }, clear: function () { for (const id in MEN) out(MEN[id]); }, tick: function (dt) {
      for (const id in MEN) { const m = MEN[id]; if (hyp(m.q, P().pos) > (m.D.near || 95) + 45 && (m.askT = (m.askT || 0) - dt) <= 0) { m.askT = 0.4; if (unseen(m.p.pos)) { out(m); continue; } } man(m, dt); }      // (far off he stands there until nobody sees him)
      if ((lookT -= dt) > 0) return; lookT = 0.5;
      for (const id in defs) { const D = defs[id]; if (MEN[id] || !D.here()) continue; const a = D.at(); if (a && hyp(a.q, P().pos) < (D.near || 95)) { put(id, D); break; } } } };
  }
  // a place round q nobody is looking at (or, behind the curtain, one in front of him)
  function spot(q, r0, r1, salt) {
    for (let i = 0; i < 16; i++) { const a = i * 2.399 + salt, r = r0 + (r1 - r0) * ((i * 0.37 + salt) % 1), s = { x: q.x + Math.cos(a) * r, z: q.z + Math.sin(a) * r }; s.y = floor(s.x, s.z);
      if (indoors(s.x, s.z) || inLane(s) || Math.abs(s.y - (q.y || 0)) > 1.2 || !unseen(s) || CBZ.cityWaterAt && CBZ.cityWaterAt(s.x, s.z) || curtain() && wall(s, q, q.y)) continue; return s; }
    return null;
  }

  /* ---- WHAT YOU SAY TO THEM: the same words under the thumb (city/interactions.js dockWords) and on the keys */
  const TALKS = [];                                                       // { who(): the man, name(), set(): [{ id, label, fn }] }
  function keys(p) {
    const I = CBZ.interactions; if (!I || !I.registerFor || p._firstRows) return; p._firstRows = true;
    ["e", "i", "j", "k"].forEach(function (slot, i) { const at = function () { const t = TALKS.filter(function (q) { return q.who() === p; })[0], L = t ? t.set() : []; T1 = t; return L[i] || null; }; let T1 = null;
      I.registerFor(p, { id: "first-" + i, slot: slot, prio: 64 - i, campaignSafe: true, label: function () { const r = at(); return r ? r.label : ""; }, canShow: function () { return !!at(); }, onSelect: function () { const r = at(); if (r) { HOLD = { t: T1, p: p, at: clock() }; r.fn(); } } }); });
  }
  /* WHOSE BUTTONS THEY ARE, when two of them stand before him. Who has been answered keeps them till he is through (HOLD);
     who only has an offer to make (`low`) waits for whoever has something to settle; else the nearest. */
  let HOLD = null; const clock = function () { return CBZ.now != null ? CBZ.now / 1000 : LIVED; };          // (his own clock stands still in a world without his people)
  function speaker(not) {
    let best = null, bd = 1e9; const H = HOLD && clock() - HOLD.at < 25 ? HOLD : null;
    for (const t of TALKS) { if (t === not) continue; const p = t.who(); if (!p || gone(p) || upset(p) || !hears(p) && hyp(CBZ.cityEar.who().pos, P().pos) < 5.5) continue; const d = hyp(p.pos, P().pos) + (H && H.t === t && H.p === p ? -60 : 0) + (t.low && t.low() ? 30 : 0); if (d < bd && t.set().length) { bd = d; best = t; } }
    return best;
  }
  (CBZ.dockWords = CBZ.dockWords || []).push(function () { const t = speaker(null); if (t && CBZ.cityEar && hears(t.who())) CBZ.cityEar.take(t.who(), 1.5); return t ? { name: t.name(), set: t.set().map(function (r) { return Object.assign({}, r, { fn: function () { HOLD = { t: t, p: t.who(), at: clock() }; r.fn(); } }); }) } : null; });

  /* ================================================================
     THE COLLECTOR
     ================================================================ */
  const DUE = { shark: 150, broker: 2500 }, COST = 5000, HOURS = [9, 21];
  let C = null;                                                           // { p, ph, t, go, said, sum }
  function owed() {
    const B = book(); if (!B || !((g.cityDebt || 0) > 0)) return null; if (B.bar) return null;
    const w = ledger(); if (CBZ.comeback && CBZ.comeback.working() || CBZ.workoff && CBZ.workoff.working()) return null;                // (he is worth more to them on his feet: city/comeback.js, city/workoff.js)
    return B.owed || (B.owed = { k: w.origin === "exec" ? "broker" : "shark", day: w.origin === "exec" ? day() : -1, n: 0, strikes: 0, sent: 0 });
  }
  const due = function (o) { return Math.min(g.cityDebt || 0, o.kept || DUE[o.k] || 150); };
  const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const num = function (n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : ""); };
  function sumWord() { const d = Math.round(g.cityDebt || 0); return d === 250000 ? "a quarter of a million" : d >= 1000 && d < 100000 && d % 1000 === 0 ? num(d / 1000) + " thousand" : money(d); }
  function opening(o) {
    if (o.kept) return ["You kept something that was ours.", money(due(o)) + ". Now."];
    if (o.lost) return ["The last one didn't come home. That's five thousand more.", "So. What have you got for me?"];
    if (o.k === "broker") return ["Apex Brokerage. You owe us " + sumWord() + ", sir.", "We take it in parts. " + money(due(o)) + " today."];
    if (!o.n) return ["You owe " + sumWord() + ". You're three weeks late.", "What have you got for me today?"];
    return o.strikes ? ["You said tomorrow. It's tomorrow.", "What have you got?"] : ["Me again. " + sumWord().replace(/^./, up1) + " to go.", "What have you got for me today?"];
  }
  function comes(o) {
    const p0 = P(), q = spot({ x: p0.pos.x, y: p0.pos.y || 0, z: p0.pos.z }, curtain() ? 12 : 24, curtain() ? 16 : 46, hash(day(), o.sent, 0x611) * 6); if (!q) return;
    const p = person(q, { k: "collector", seed: "collector:" + (ledger().origin || "") + ":" + o.sent, outfit: o.k === "broker" ? "suit" : "collector", name: o.k === "shark" && !o.sent ? "Sal Moroz" : undefined, aggr: 0.7, hp: 160, wealth: 0.6 }); if (!p) return;
    p.nameKnown = false; keys(p); C = { p: p, ph: "come", t: 0, go: 0, said: 0 };
  }
  function hold(ph) { C.ph = ph; C.t = 0; }
  function answered(line, then) { say(C.p, line); hold("said"); C.then = then || null; }
  function pay(n) {
    const o = owed(), p = C && C.p; if (!o || !p || C.ph !== "ask") return; n = Math.min(n, g.cash || 0, g.cityDebt || 0); if (!(n > 0) || !(CBZ.city && CBZ.city.spend && CBZ.city.spend(n))) return;
    g.cityDebt = Math.max(0, (g.cityDebt || 0) - n); p.cash = (p.cash | 0) + n; if (CBZ.sfx) safe(function () { CBZ.sfx("coin"); }, 0); const full = n >= (o.kept || DUE[o.k]); o.n++; o.lost = 0; if (full) o.kept = 0;
    if (!(g.cityDebt > 0)) { if (CBZ.city.addRespect) CBZ.city.addRespect(10); answered(o.k === "broker" ? "That settles it. Good day, sir." : "Then we're square. You never saw me."); const B = book(); B.owed = null; }
    else if (full) { o.strikes = 0; answered("Good. " + sumWord().replace(/^./, up1) + " to go. Same tomorrow."); } else answered("That's not " + money(due(o)) + ". It'll do for today.");
    save();
  }
  function wont(no) {
    const o = owed(), p = C && C.p; if (!o || !p || C.ph !== "ask") return; const once = !o.n; o.n++; o.lost = 0; o.strikes = once ? 1 : no ? Math.max(1, o.strikes) + 1 : o.strikes + 1; save();      // (the first time he comes, it is a word, whatever you say: a life saved before he existed has never met him)
    if (o.k === "broker") {                                                // (he does not raise his hand: it comes out of the account)
      const b = Math.min(g.cityBank || 0, g.cityDebt || 0, DUE.broker * o.strikes); if (b > 0) { g.cityBank -= b; g.cityDebt = Math.max(0, g.cityDebt - b); answered("Then it comes out of your account. Good day."); save(); return; }
      g.cityDebt = Math.round(g.cityDebt * 1.01); answered("It grows while we talk, sir. Until tomorrow."); return;
    }
    if (o.strikes <= 1) { answered(once && no ? "Think about it. " + money(due(o)) + " tomorrow." : money(due(o)) + " tomorrow. I'll find you. I always do."); return; }
    if (o.strikes === 2) { answered(no ? "No?" : "You said that yesterday.", thrown); return; }
    answered("I'm done asking.", function () { const q = C.p; C = null; o.day = day(); fights(q, true); watch(q, o); });
  }
  function thrown() {
    const p = C.p, me = P(), V = CBZ.verbs, dx = me.pos.x - p.pos.x, dz = me.pos.z - p.pos.z, L = Math.hypot(dx, dz) || 1; let S = null;
    if (V && V.start) S = safe(function () { return V.start("grab", p, PA(), { holdFor: 0.5, then: "throw", dir: { x: dx / L, z: dz / L } }); }, null);
    if (!S) { const h = me._phys = me._phys || {}; h.air = true; h.down = 0; h.vx = dx / L * 5; h.vz = dz / L * 5; h.vy = 3; h.spin = 2; }
    hold("after");
  }
  TALKS.push({ who: function () { return C && C.ph === "ask" && hyp(C.p.pos, P().pos) < 4.5 ? C.p : null; }, name: function () { return ""; }, set: function () {
    const o = owed(), L = []; if (!o || !C || C.ph !== "ask") return L; const c = Math.floor(g.cash || 0), n = Math.min(c, due(o));
    if (n > 0) L.push({ id: "owed-pay", label: "Give " + money(n), fn: function () { pay(n); } }); if (c > n && g.cityDebt > n) { const all = Math.min(c, g.cityDebt); L.push({ id: "owed-all", label: "Give " + money(all), fn: function () { pay(all); } }); }
    L.push({ id: "owed-later", label: "Tomorrow", fn: function () { wont(false); } }, { id: "owed-no", label: "No", fn: function () { wont(true); } }); return L;
  } });
  function collector(dt) {
    const o = owed();
    if (!C) {
      if (!o || !free() || !outside() || onIt()) return; const d = day(), h = hour();
      if (o.day >= d || (o.n || o.sent) && (h < HOURS[0] + hash(d, 3, 0x612) * 6 || h > HOURS[1])) return; if (!o.n && !o.sent && !curtain() && LIVED < 6) return;      // (the first time he stands there already, or he comes when the street is yours)
      comes(o); return;
    }
    const p = C.p, me = P(), D = me && me.pos ? hyp(p.pos, me.pos) : 99; C.t += dt;
    if (gone(p)) { if (o && p && p.dead) { o.lost = 1; o.sent++; o.strikes = 0; o.day = day() + 1; g.cityDebt += COST; save(); } C = null; return; }
    if (upset(p)) { if (o) { o.day = day(); if (p.rage) o.strikes = Math.max(o.strikes, 2); } if (p.rage || p.state === "fight") { if (o && o.k !== "broker") fights(p, true); C = null; watch(p, o); } else if (C.t > 40) C = null; return; }
    if (!o && C.ph !== "said") { off(p); C = null; return; }
    if (C.ph === "come") {
      if (!free() || D > 90 || C.t > 70) { if (D > 40) { off(p); C = null; } return; }
      if (curtain()) { stand(p, me.pos); C.t = 0; return; }
      if (D < 2.4) { stand(p, me.pos); C.L = opening(o); say(p, C.L[0]); hold("ask0"); return; } if ((C.go -= dt) <= 0) { C.go = 0.6; E().go(p, me.pos.x, me.pos.z); } return;
    }
    stand(p, me.pos);
    if (C.ph === "ask0") { if (C.t > 3) { say(p, C.L[1]); hold("ask"); } return; }
    if (C.ph === "ask") {
      if (D > 8) { if (!C.called) { C.called = true; say(p, "Don't walk away from me."); C.t = 0; } if (D > 14 || C.t > 6) { wont(false); if (C) { o.day = day(); save(); } } else if ((C.go -= dt) <= 0) { C.go = 0.6; E().go(p, me.pos.x, me.pos.z); } return; }
      if (C.t > 25) wont(false); return;
    }
    if (C.ph === "said" && C.t > 2.2) { if (C.then) { const f = C.then; C.then = null; f(); return; } if (o) { o.day = day(); save(); } off(p); C = null; return; }
    if (C.ph === "after" && C.t > 2.4) { say(p, "That one was free. Tomorrow."); o.day = day(); save(); C.ph = "said"; C.t = 0.2; }
  }
  // the one he is fighting with: if he does not come home, somebody asks for him
  let FOE = null; function watch(p, o) { FOE = o ? { p: p } : null; }
  function foe() { if (!FOE) return; const p = FOE.p; if (p.dead) { const o = owed(); if (o) { o.lost = 1; o.sent++; o.strikes = 0; o.day = day() + 1; g.cityDebt += COST; save(); } FOE = null; } else if (gone(p) || !p.rage) FOE = null; }

  /* ---- THE SLATE: the Barfly pays the man behind the bar */
  let barMan = null, barT = 0, barNext = null;
  function slate(dt) {
    // (he had paid three hundred and fifty dollars, was told he could drink here again, and that was the end of the Barfly's story. A man behind a bar knows who needs somebody: city/careers.js)
    if (barNext && LIVED > barNext.at) { const n = barNext; barNext = null; if (!gone(n.p) && hyp(n.p.pos, P().pos) < 9) say(n.p, "People who pay what they owe are rare. Ask me about work some time.", 4.2); }
    const B = book(); if (!B || !B.bar || !((g.cityDebt || 0) > 0)) { barMan = null; return; } if ((barT -= dt) > 0) return; barT = 1.5; barMan = null; const me = P(); if (!me || !me.pos || hyp(me.pos, B.bar) > 40) return;
    const A = CBZ.city && CBZ.city.arena, lot = ((A && A.lots) || []).filter(function (l) { return l && Math.abs(l.cx - B.bar.x) < 1 && Math.abs(l.cz - B.bar.z) < 1; })[0], v = lot && lot.building && lot.building.vendor; if (v && !v.dead && v.pos) { barMan = v; keys(v); }
  }
  TALKS.push({ who: function () { return barMan && (g.cityDebt || 0) > 0 && free() && hyp(barMan.pos, P().pos) < 3.6 ? barMan : null; }, name: function () { return first(barMan && barMan.name); }, set: function () {
    const n = Math.min(Math.floor(g.cash || 0), g.cityDebt || 0), D = CBZ.doorman ? CBZ.doorman.words(barMan) : []; if (!(n > 0)) return D; return D.concat([{ id: "slate", label: "Pay the slate, " + money(n), fn: function () {
      if (!CBZ.city.spend(n)) return; g.cityDebt = Math.max(0, g.cityDebt - n); if (CBZ.sfx) safe(function () { CBZ.sfx("coin"); }, 0); if (g.cityDebt > 0) say(barMan, money(g.cityDebt) + " still on it."); else { const B = book(); B.bar = null; if (CBZ.city.addRespect) CBZ.city.addRespect(5); say(barMan, "Then you can drink here again."); barNext = { p: barMan, at: LIVED + 3.4 }; } save(); } }]);
  } });

  /* ================================================================
     THE ERRAND
     ================================================================ */
  const PAYS = [40, 60, 90], POOR = 300, WHOM = { hustler: 1, debtor: 1, tenant: 1, barfly: 1, exec: 1, random: 1 };
  const M = { p: null, live: null, hailed: -1, t: 0, quiet: 0, over: 0, stay: false };
  const nameOf = function (l) { return String(l && l.building && l.building.name || "").trim(); };
  const shop = function (l) { return !!(l && !l.demolished && l.building && l.building.door && nameOf(l) && l.kind && !/^(tower|home|house|hideout|park|arena|raceway|casino|federal|cityhall)$/.test(l.kind)); };
  function doorway(l) { return E() && E().wayIn ? safe(function () { return E().wayIn(l); }, null) : null; }
  function place() {                                                      // by a shop door near where his street begins
    const me = P().pos, l0 = indoors(me.x, me.z), d0 = l0 ? doorway(l0) : null, at = d0 ? d0.out : { x: me.x, z: me.z }, A = CBZ.city && CBZ.city.arena; let best = null, bd = 1e9;
    for (const l of (A && A.lots) || []) { if (!shop(l) || l === l0) continue; const r = Math.hypot(l.cx - at.x, l.cz - at.z); if (r > 110 || r >= bd + 20) continue; const w = doorway(l); if (!w) continue; const q = hyp(w.out, at); if (q < 13 || q >= bd) continue;
      for (const s of [2.6, -2.6]) { const c = { x: w.out.x - w.nz * s, z: w.out.z + w.nx * s }; if (indoors(c.x, c.z) || wall(c, w.out, floor(c.x, c.z))) continue; bd = q; best = c; best.l = [Math.round(l.cx), Math.round(l.cz)]; break; } }
    return best;
  }
  function errand() {
    const B = book(), w = ledger(); if (!B || away() || !(WHOM[w.origin] || B.man) || CBZ.comeback && CBZ.comeback.working()) return null;
    if (!B.man) { if ((g.cash || 0) >= POOR) return null; const q = place(); if (!q) return null; B.man = { x: Math.round(q.x * 10) / 10, z: Math.round(q.z * 10) / 10, l: q.l, day: day(), n: 0, all: 0 }; save(); }
    if (B.man.day !== day()) { B.man.day = day(); B.man.n = 0; } return B.man;
  }
  const onIt = function () { return !!(M.live && M.live.alive && M.live.alive()); };
  function whereTo(m) {
    const A = CBZ.city && CBZ.city.arena, L = ((A && A.lots) || []).filter(function (l) { if (!shop(l)) return false; const r = Math.hypot(l.cx - m.x, l.cz - m.z); return r > 70 && r < 210; }); if (!L.length) return null;
    for (let i = 0; i < 6; i++) { const l = L[Math.floor(hash(m.day + i, m.all + 1, 0x621) * L.length) % L.length], w = doorway(l); if (w) return { x: w.out.x, z: w.out.z, name: nameOf(l) }; } return null;
  }
  /* THE THING ITSELF: a paper parcel on a string. He holds it, you carry it, it stands on the step */
  let BOX = null, HELD = null;                                            // the mesh; whose hand it is in
  function parcel() { return BOX || (BOX = CBZ.carry ? CBZ.carry.model("parcel", { loop: 1 }) : null); }
  function carry(ch) { if (HELD === ch) return; const C = CBZ.carry; if (!parcel()) return; if (HELD) C.drop(HELD, BOX, { leave: true }); HELD = null; if (!ch) { if (BOX.parent) BOX.parent.remove(BOX); return; } if (C(ch, BOX, { keep: true })) HELD = ch; }
  function putDown(q) { if (!BOX) return; const A = CBZ.city && CBZ.city.arena; carry(null); if (A && A.root) CBZ.carry.put(BOX, A.root, q.x, floor(q.x, q.z), q.z, 0.4); }
  function hands() { if (!onIt() || M.live.stageId() !== "there" || !parcel() || CBZ.carry.giving(BOX)) return; const ch = CBZ.playerChar; if (HELD && HELD !== ch) carry(null); HELD = CBZ.carry.player(BOX) ? ch : null; }
  // (he paid what the man owed: every parcel is worth twenty more to him, city/workoff.js)
  const pays = function (m) { return PAYS[Math.min(m.n, PAYS.length - 1)] + (m.paid ? 20 : 0); }, spoken = function (n) { return n < 100 ? num(n) : n === 110 ? "a hundred and ten" : String(n); };
  /* WHAT HE KNOWS BESIDE HIS OWN PARCELS. Any counter pays a man who carries: that is for whoever needs a room tonight. A
     hustler he tells about the other kind, by name, and it is on the map: a pawnbroker, a chop shop or a bar has work that is
     not a birthday present (city/careers.js SHADY; the club has a rope before its door, so it comes last) */
  function lastWord(m) {
    const w = ledger(), A = CBZ.city && CBZ.city.arena; let b = null, bd = 520; if (w && w.origin === "hustler") for (const l of (A && A.lots) || []) { if (!shop(l) || !/^(pawn|chop|bar)$/.test(l.kind) || !doorway(l)) continue; const d = Math.hypot(l.cx - m.x, l.cz - m.z) + (l.kind === "bar" ? 220 : 0); if (d < bd) { bd = d; b = l; } }
    // (city/shopnight.js: they shut, and a man sent to a dark window thinks he has been lied to)
    if (!b) return "That's all I have today. Any shop will pay you to carry something. " + (hour() > 19 || hour() < 7 ? "Ask them in the morning." : "Ask them.");
    const q = doorway(b), F = CBZ.fullMap; if (q && F && F.setWaypoint) safe(function () { F.setWaypoint(q.out.x, q.out.z, nameOf(b)); }, 0);
    return "That's all I have today. The man at " + nameOf(b) + " pays better. Ask him about work." + opens(b);
  }
  // when he is there again, if he is not there now
  function opens(l) { const q = CBZ.shopHours ? CBZ.shopHours(l.kind, nameOf(l), l) : null, h = hour(); if (!q || (q[0] < q[1] ? h >= q[0] && h < q[1] - 0.4 : h >= q[0] || h < q[1] - 0.4)) return ""; return " He opens at " + num(Math.ceil(q[0])) + "."; }
  function take() {
    const m = errand(), to = M.to; if (!m || !to || !CBZ.mission || !CBZ.mission.start || onIt()) return; if (CBZ.mission.busy && CBZ.mission.busy()) { say(M.p, "You've got something on already. Come back after."); return; }
    const n = pays(m), who = first(M.p.name);
    M.live = CBZ.mission.start({ id: "errand", title: "For " + who, giver: who, announce: false, reward: n, stages: [
      { id: "there", text: "To the door of " + to.name, goal: "reach", at: { x: to.x, z: to.z }, label: to.name, radius: 3.4, onDone: function () { putDown(to); if (CBZ.sfx) safe(function () { CBZ.sfx("pickup"); }, 0); } },
      { id: "back", text: "Back to " + who, goal: "reach", at: { x: m.x, z: m.z }, label: who, radius: 4.5, onDone: function () { m.n++; m.all++; M.to = null; M.quiet = LIVED + 8; save(); say(M.p, m.n >= PAYS.length ? lastWord(m) : "That was quick. " + spoken(n).replace(/^./, function (c) { return c.toUpperCase(); }) + "."); } }] });
    say(M.p, "Leave it at the door. Then come back to me."); M.age = 0; const me = CBZ.playerChar || null;
    if (me && HELD && HELD === M.p.char) CBZ.carry.give(M.p, CBZ.player, BOX, { keep: true, onTaken: function (H) { HELD = H ? me : null; } }); else carry(me);
  }
  const ERRAND = { low: function () { return !(CBZ.workoff && CBZ.workoff.vic(M.p)); }, who: function () { return M.p && !onIt() && free() && level(M.p) && hyp(M.p.pos, P().pos) < 5 ? M.p : null; }, name: function () { return M.p ? first(M.p.name) : ""; }, set: function () {
    const X = CBZ.workoff && CBZ.workoff.vic(M.p); if (X) return X;                                 // (somebody has sent him to this man: city/workoff.js)
    const m = errand(), Y = m && CBZ.packet ? CBZ.packet.words(M.p, m) : null, more = Y ? Y.set : []; if (Y && Y.only) return more;      // (ten packets: city/packet.js)
    if (!m || !M.p || onIt() || m.n >= PAYS.length || !M.to || jobbed()) return more;
    return [{ id: "errand-yes", label: "Accept", fn: take }, { id: "errand-no", label: "Reject", fn: function () { M.to = null; M.quiet = LIVED + 900; say(M.p, "Then somebody else.", 2); } }];
  } };
  TALKS.push(ERRAND);
  // (another man's money in his coat, or somebody standing before him who wants an answer: this one keeps his forty dollars to himself)
  // (nor to a man who does something for somebody else already: he offered it to one who stood guard at a door, and would have said no to his yes)
  const jobbed = function () { return !!(CBZ.mission && CBZ.mission.busy && CBZ.mission.busy()) || !!(CBZ.wants && CBZ.wants.at()); };
  const busy = function () { return jobbed() || !!(CBZ.workoff && CBZ.workoff.coat && CBZ.workoff.coat()) || !hears(M.p) || !!speaker(ERRAND); };
  // a parcel that does not come: after twelve minutes he has sent somebody else, and there is no more of it today
  const LATE = 720;
  function late(m, dt) {
    if (!onIt() || M.live.stageId() !== "there" || (M.age = (M.age || 0) + dt) < LATE) return; M.live.retire("too late"); M.to = null; carry(null); m.n = PAYS.length; save();
    if (M.p && !gone(M.p) && CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: first(M.p.name), text: "Keep the parcel. I sent somebody else.", priority: 2 }); }, 0);
  }
  function errandMan(dt) {
    const m = errand(), me = P(); if (m) late(m, dt); if (!m && M.p && !onIt()) { if (!gone(M.p)) off(M.p); if (HELD) carry(null); M.p = null; } if (!m || !me || !me.pos) return; const D = hyp(m, me.pos);
    if (!M.p) { if (D > 95 || D < 9 && !curtain() || m.dead >= day() - 1 || (M.t -= dt) > 0) return; M.t = 1; const lot = m.l ? ((CBZ.city.arena && CBZ.city.arena.lots) || []).filter(function (l) { return l && Math.round(l.cx) === m.l[0] && Math.round(l.cz) === m.l[1]; })[0] : null, p = bring(m, lot && doorway(lot), lot && lot.building, { k: "errand", seed: "errand:" + (ledger().origin || "") + ":" + (m.who | 0), outfit: "puffer", aggr: 0.2 }); if (!p) return; M.p = p; m.name = p.name; keys(p); if (!onIt() && m.n < PAYS.length && p.char) carry(p.char); return; }
    const p = M.p; if (gone(p)) { if (p.dead) { m.dead = day(); m.who = (m.who | 0) + 1; save(); if (onIt()) M.live.retire("he is dead"); if (HELD) carry(null); } M.p = null; return; }
    if (p._leaves) { if (HELD) carry(null); M.p = null; return; }                                    // (he has packed up and gone: city/workoff.js)
    if (upset(p)) return; if (D > 140 && CBZ.cityUnpostNpc) { safe(function () { CBZ.cityUnpostNpc(p); }, 0); M.p = null; return; }
    const d = hyp(p.pos, me.pos);
    /* THE FIRST TIME HE COMES OVER. He stood by the next shop's door and spoke to whoever came within twelve metres of
       him: the Hustler, with sixty dollars in the middle of the street, never knew there was somebody (r65, fifty seconds). */
    if (!m.met && !m.all && !onIt() && !p._via && LIVED > 3 && D < 70 && M.over < 60 && !curtain() && free() && outside() && level(p) && !busy()) {
      M.over += dt; if (CBZ.cityEar) CBZ.cityEar.take(p, 2); if (d > 3.4) { if ((M.t -= dt) <= 0) { M.t = 0.6; E().go(p, me.pos.x, me.pos.z); } return; } M.stay = true;
    }
    if (!(M.stay && d < 9)) { M.stay = false; if (going(p, m, dt)) return; }
    stand(p, d < 14 ? me.pos : null); if (!onIt() && m.n < PAYS.length && p.char && HELD !== p.char && LIVED > M.quiet) carry(p.char);      // (the next one)
    const big = CBZ.packet ? CBZ.packet.hail(m, p) : "";
    if (d < 12 && level(p) && LIVED > M.quiet && free() && !curtain() && M.hailed !== day() * 10 + m.n && !onIt() && (m.n < PAYS.length && (M.to || (M.to = whereTo(m))) || big) && !busy() && !wall(p.pos, me.pos, p.pos.y)) {
      M.hailed = day() * 10 + m.n; m.met = 1; M.stay = true; save();
      if (big) say(p, big, 4);
      else if (m.took && m.who && !m.knows) { m.knows = 1; M.hailed = -1; M.quiet = LIVED + 5; say(p, "You're him. The one who came for " + first(m.was || "the last man") + ". I stand here now.", 4); }
      else say(p, (m.all ? "Another one, to " : "Take this to ") + M.to.name + ". " + money(pays(m)) + ".", 4);
      // (the gold watch the crash left on his wrist: half of what it cost is a room and a car, and nobody told him)
      const w = !m.all && g.cityInv && g.cityInv["Gold Watch"] > 0 && CBZ.cityEcon && CBZ.cityEcon.sellPrice ? CBZ.cityEcon.sellPrice("Gold Watch", "pawn") : 0; M.next = w >= 1000 ? { at: LIVED + 4.2, line: "The pawnbroker would give you " + num(Math.min(99, Math.round(w / 1000))) + " thousand for that watch." + (function () { const A = CBZ.city && CBZ.city.arena, l = ((A && A.lots) || []).filter(function (e) { return e && e.kind === "pawn" && e.building; })[0]; return l ? opens(l) : ""; })() } : null;
    }
    if (M.next && LIVED > M.next.at) { const l = M.next.line; M.next = null; if (d < 16) say(p, l, 4); }
  }

  /* ================================================================
     THE EVENING. It is dark nineteen minutes after a life begins, a man is
     tired out after half an hour, and whoever sleeps on a bench is robbed.
     Not one word of it had been said to anybody.
     ================================================================ */
  let evT = 0;
  function evening(dt) {
    const B = book(), w = ledger(), h = hour(); if (!B || B.bed || (evT -= dt) > 0) return; evT = 3; if (h < 19 || h > 23.5 || !free()) return;
    if (/^(contract|tenant|president|captain)$/.test(w.origin) || g.cityHome || g.cityRentedHome || CBZ.cityLodgingRoom && safe(CBZ.cityLodgingRoom, null)) { B.bed = 1; save(); return; }
    const who = { pilot: "Marla", racer: "Dale", wick: "Ines" }[w.origin] || (B.man && B.man.all && B.man.name ? first(B.man.name) : ""), lot = CBZ.cityFindMotelLot ? safe(CBZ.cityFindMotelLot, null) : null, q = lot && lot.kind === "motel" ? doorway(lot) : null; if (!who || !q || !CBZ.phoneNotify) return;
    B.bed = 1; save(); safe(function () { CBZ.phoneNotify({ app: "messages", from: who, text: "Got a bed for tonight? " + nameOf(lot) + " has a room from thirty dollars. Don't sleep outside.", priority: 2 }); }, 0);
    const F = CBZ.fullMap; if (F && F.setWaypoint && !(F.waypoint && safe(function () { return F.waypoint(); }, null))) safe(function () { F.setWaypoint(q.out.x, q.out.z, nameOf(lot)); }, 0);
  }

  /* ================================================================
     THE HUNTERS
     ================================================================ */
  const ENOUGH = 12, SEEN = ["That's him.", "Hey. That's the face.", "It's him. It's really him.", "Quarter of a million dollars."];
  const H = { list: [], next: 26, told: 0, wait: false, tok: 0 };
  /* WHERE A COACH RUNS THEY COME BY COACH (src/frontier/coach.js brings). One stands at the stop and sees who gets out: a man
     with no bag, who looks at everybody once. He has to find him first, and that is time to be somewhere else. */
  function byCoach(Q, me) {
    const F = CBZ.frontier, B = F && F.coach; if (!B || !B.brings || H.wait || !F.places) return; let i = -1, bd = 900; F.places.forEach(function (q, k) { const d = Math.hypot(q[1] - me.pos.x, q[2] - me.pos.z); if (d < bd) { bd = d; i = k; } }); if (i < 0) return;
    const tok = H.tok, mine = function () { const b = book(); return tok === H.tok && b && b.price; };
    H.wait = !!safe(function () { return B.brings(i, function () { return mine() ? person({ x: me.pos.x + 60, y: 0, z: me.pos.z + 60 }, { k: "hunter", now: true, seed: "hunter:" + day() + ":" + Q.k, outfit: "leather", aggr: 0.9, hp: 130 }) : null; },
      function (p) { if (tok === H.tok) H.wait = false; if (!p) return; if (!mine() || H.list.length >= 3) { off(p); return; } E().hold(p); H.list.push({ p: p, ph: "come", t: 0 }); }); }, false);
  }
  // (late: it is off, and this one has not heard: city/payback.js)
  function hunt(n, open, late) { const w = ledger(); if (!w || !(n > 0)) return; const F = w.first || (w.first = {}); F.price = { open: open ? 1 : 0, left: open ? ENOUGH : n, k: 0, late: late ? 1 : 0 }; H.next = 26; H.told = 0; H.list.length = 0; }
  function spots(me) {
    let best = null, bd = 1e9; for (const p of CBZ.cityPeds || []) { if (!p || !E().fit(p) || p._first || p._campaignTarget || p.culled || Math.abs((p.pos.y || 0) - (me.pos.y || 0)) > 2) continue; const d = hyp(p.pos, me.pos); if (d < 8 || d > 34 || d >= bd || wall(p.pos, me.pos, p.pos.y)) continue; bd = d; best = p; } return best;
  }
  function hunters(dt) {
    const B = book(), Q = B && B.price, me = P(); if (!Q || !me || !me.pos) return;
    if (H.told < 1 && !curtain() && LIVED > 4.5) { H.told = 1; voice(Q.late ? "Somebody hasn't heard that it's off. Look out." : Q.k ? "It's still on. Keep your head down." : Q.open ? "There's a quarter of a million on your head. Everybody has your picture." : "They sent " + Q.left + " men for you. They know your face."); if (CBZ.phoneNotify && !Q.k && !Q.late) safe(function () { CBZ.phoneNotify({ app: "messages", from: "Ines", text: Q.open ? "Don't stay where you are. Trust nobody who looks at you twice. When it has cost him enough men he'll call it off." : "Trust nobody who looks at you twice.", priority: 2 }); }, 0); }
    for (let i = H.list.length - 1; i >= 0; i--) { const h = H.list[i], p = h.p; h.t += dt;
      if (p.dead || gone(p)) { if (p.dead) { Q.k++; Q.left--; save(); if (Q.left <= 0) { B.price = null; g.cityBounty = 0; if (Q.late) { save(); H.list.length = 0; return; } if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(40); save(); voice("He paid for men and got funerals. He's called it off."); H.list.length = 0; if (CBZ.payback) CBZ.payback.off(); return; } } H.list.splice(i, 1); continue; }
      if (h.ph === "come") {
        if (upset(p)) { H.list.splice(i, 1); continue; } const d = hyp(p.pos, me.pos);
        if (d < 15 && level(p) && !me._aircraft && !wall(p.pos, me.pos, p.pos.y)) { h.ph = "look"; h.t = 0; stand(p, me.pos); say(p, SEEN[Math.floor(hash(p.pos.x, p.pos.z, 0x633) * 3)], 2.2); continue; }
        if (h.t > 240 || d > 420) { off(p); H.list.splice(i, 1); continue; }                              // (he asks about for four minutes, and goes)
        if ((h.go = (h.go || 0) - dt) <= 0) { h.go = 1.6; E().go(p, me.pos.x, me.pos.z); } continue;
      }
      if (h.ph === "look") { stand(p, me.pos); if (upset(p)) { H.list.splice(i, 1); continue; } if (h.t > 2) { h.ph = "fight"; h.t = 0; fights(p, hash(p.pos.x, p.pos.z, 0x631) < 0.6); } continue; }
      if (!p.rage && h.t > 6 || h.t > 90) { H.list.splice(i, 1); } }
    if (me.dead) { H.next = 40; return; } if ((H.next -= dt) > 0 || H.list.length >= (Q.open ? 2 : 1) || H.list.length >= Q.left || me._aircraft || g.busted || CBZ.cityMenuOpen) return;
    byCoach(Q, me);
    const p = spots(me); H.next = p ? (Q.open ? 28 : 45) + hash(Q.k, day(), 0x632) * 30 : 2.5; if (!p) return; E().hold(p); stand(p, me.pos); say(p, SEEN[Math.floor(hash(p.pos.x, p.pos.z, 0x633) * (Q.open ? 4 : 3))], 2.2); H.list.push({ p: p, ph: "look", t: 0 });
  }

  /* ---- four looks a second */
  /* IN ANOTHER WORLD THEY HAVE NO BUSINESS, except in the lives that are lived there as they are here (src/frontier/nation.js
     F.lives: the Debtor in Cape Harbor, the Marked man at Lantern Key, the Hustler in Juniper) */
  const away = function () { const F = CBZ.frontier; if (!F) return false; const w = ledger(); return !(F.lives && w && F.lives[w.origin] != null); };
  CBZ.cityFirstKit = { away: away, person: person, spot: spot, bring: bring, beside: beside, company: company, fights: fights, parcel: carry, putDown: putDown, going: going, stand: stand, off: off, keys: keys, TALKS: TALKS, doorway: doorway, say: say, gone: gone, upset: upset, free: free, level: level, outside: outside, curtain: curtain, unseen: unseen, offstage: offstage, floor: floor, wall: wall, hyp: hyp, money: money, num: num, first: first, ledger: ledger, save: save, safe: safe, day: day, hour: hour };      // (city/landlady.js)
  let acc = 0, WAS = null, LIVED = 0;
  function reset() { for (const p of [C && C.p, M.p]) if (p && !p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }, 0); C = null; FOE = null; barMan = null; barNext = null; HOLD = null; M.p = null; M.live = null; M.to = null; M.hailed = -1; M.over = 0; M.stay = false; M.t = 0; H.list.length = 0; H.told = 0; H.next = 26; H.wait = false; H.tok++; LIVED = 0; M.quiet = 0; if (BOX) carry(null); }
  CBZ.onUpdate(46.6, function (dt) {
    if (CFG.FIRST_PEOPLE === false || g.mode !== "city" || away()) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; reset(); } if (g.state !== "playing" || !w) return;
    acc += dt; if (acc < 0.25) return; const d = acc; acc = 0; LIVED += d; if (!P() || !P().pos || !E()) return;
    if (P().dead) { if (C) { const o = owed(); if (o) { o.day = day(); o.strikes = Math.min(1, o.strikes); } off(C.p); C = null; } hunters(d); return; }
    collector(d); foe(); slate(d); errandMan(d); hands(); evening(d); hunters(d);
  });
  CBZ.cityFirst = {
    hunt: hunt, bar: function (lot) { const w = ledger(); if (w && lot) (w.first || (w.first = {})).bar = { x: lot.cx, z: lot.cz }; },
    state: function () { const B = book() || {}; return { owed: B.owed || null, bar: B.bar || null, man: B.man || null, price: B.price || null, collector: C ? C.ph : "", errand: onIt() ? M.live.stageId() : M.p ? "waits" : "", hunters: H.list.length }; },
  };
})();
