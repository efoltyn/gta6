/* ============================================================
   city/workoff.js: THE DEBTOR WORKS IT OFF. (Gang City)

   Read as the Debtor: forty-eight thousand dollars, and a man who comes for a hundred
   and fifty of it a day. That is three hundred and twenty days, so the number meant
   nothing and nobody in it wanted anything he could do. But he is not the only one who
   owes these people.

     SAL MOROZ      the collector (city/firstpeople.js) has a name now. The first evening
                    he writes: somebody owes us, go and ask nicely, I take it off yours.
                    He stands by the motel till one, and there it is brought to him
     THE NAMES      a woman who has counted it twice, a man who says "Or what?", and after
                    them others, each by a shop door: they pay, they beg, or they hit
     THE THIRD      is the man who gave him forty dollars when he had a shirt on his back.
                    Take his nine hundred, tell him to run, or pay it for him
     THE STREET     round that corner knows which. It says so across the counter, and it
                    gives him work, or none
     THE ENVELOPE   is in his coat till Sal has it. Killed on the way, it is gone and he
                    owes that too. "He had nothing" is believed once
     THE END        he is square, or he carries the list himself and keeps a third

   While he works for them nobody comes to him for the hundred and fifty.
   Saved with the life (w.work). Four looks a second, and only near those doors.

   API  CBZ.workoff
     working()       they leave him alone                 (city/firstpeople.js owed)
     vic(p)          what can be said to the errand man   (city/firstpeople.js)
     feel(lot)       -1 | 0 | 1: what this shop thinks    (city/careers.js)
     state()         for tools
   Flag: CONFIG.WORKOFF (?cfg_WORKOFF=0)
   LOAD: after city/firstpeople.js (its people)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.workoff) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.WORKOFF == null) CFG.WORKOFF = true;
  const day = K.day, hour = K.hour, money = K.money, hyp = K.hyp, P = function () { return CBZ.player; }, A = function () { return CBZ.city && CBZ.city.arena; }, H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const FROM = 17.5, TILL = 25.5, VIC = 900, VOWES = 2000, SHARE = 3;            // hours of the evening; what he has, what he owes; a third of it, for whoever carries the list
  const SAL = "Sal Moroz";
  const post = function (text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: SAL, text: text, priority: 2 }); }, 0); };
  const pin = function (lot, label) { const w = lot && K.doorway(lot), F = CBZ.fullMap; if (w && F && F.setWaypoint) K.safe(function () { F.setWaypoint(w.out.x, w.out.z, label); }, 0); };
  // (the evening goes on past midnight: the sun's day turns at six)
  const late = function () { const h = hour(); return h < 6 ? h + 24 : h; }, evening = function () { const h = late(); return h >= FROM && h < TILL; };

  /* { k: names he has had, day: this evening's, n: how many of them tonight, cur: { i, who, name, g, age, lot, owes, has, ask, done, how }, has: in his coat, from: whose,
       lies, last: the last evening he brought something, vic: "took" | "warned" | "paid", at: his corner, list: 1 he carries it himself, end } */
  function book() { const w = K.ledger(); return CFG.WORKOFF !== false && w && w.originPlayed && w.origin === "debtor" && !K.away() ? w.work || (w.work = { k: 0, day: -1, n: 0 }) : null; }
  const owes = function () { return (g.cityDebt || 0) > 0; };
  const V = function () { const B = book(); return K.first(B && B.vname || "") || "Vic"; }, v_ = function (l) { return l.replace(/\{v\}/g, V()); };                 // (his name is whatever name he was given: firstpeople.js)

  /* ---- WHERE */
  const SHOPS = /^(food|pharmacy|clothing|hardware|electronics|jewelry|barber|gas|guns|pawn|eyewear|shoes|gym)$/;
  const nameOf = function (l) { return String(l && l.building && l.building.name || "").trim(); };
  function motel() { const l = CBZ.cityFindMotelLot ? K.safe(CBZ.cityFindMotelLot, null) : null; return l && K.doorway(l) ? l : null; }
  function lotBy(k) { const a = A(); return k && ((a && a.lots) || []).filter(function (l) { return l && Math.round(l.cx) === k[0] && Math.round(l.cz) === k[1]; })[0] || null; }
  function shops(q, r0, r1) { const a = A(); return ((a && a.lots) || []).filter(function (l) { if (!l || l.demolished || !l.building || !l.building.door || !nameOf(l) || !SHOPS.test(l.kind || "")) return false; const d = Math.hypot(l.cx - q.cx, l.cz - q.cz); return d >= r0 && d <= r1 && !!K.beside(l); }); }

  /* THEY SHUT NOW (city/shopnight.js), and Sal's evening goes on till one: whose shop is open late is asked first, he is
     told till when, and an hour after that nobody stands before a dark window any more. */
  const till = function (l) { const q = l && CBZ.shopHours ? CBZ.shopHours(l.kind, nameOf(l), l) : null; return !q ? 99 : q[1] < q[0] ? q[1] + 24 : q[1]; };
  const shuts = function (l) { const t = till(l); return t > 24 ? "" : " They shut at " + (t === 12 ? "noon" : t === 24 ? "midnight" : K.num(t > 12 ? t - 12 : t)) + "."; };

  /* ---- WHO. The first two are who they are; the third is Vic, if he has ever carried anything for him; after that, whoever it is */
  const FIRST = [{ name: "Lucia Fonte", g: "f", age: 62, wears: "blouse", how: "counts", owes: 4000, has: 3000 }, { name: "Dino Rask", g: "m", age: 38, wears: "leather", how: "hits", owes: 5000, has: 3500 }];
  function man() { const w = K.ledger(), m = w && w.first && w.first.man; return m && m.all > 0 && m.name && !(m.dead >= day() - 1) ? m : null; }
  function next(B) {
    const M0 = motel(); if (!M0) return null; const i = B.k; let c = null;
    if (i >= 2 && !B.vic && man()) c = { i: i, who: "vic", name: man().name, g: "m", owes: VOWES, has: VIC };
    else {
      let L = shops(M0, 70, 430); const longest = L.reduce(function (a, l) { return Math.max(a, till(l)); }, 0); L = L.filter(function (l) { return till(l) >= Math.min(22, longest); }); const used = B.used || (B.used = []); if (!L.length) return null; const f = L.filter(function (l) { return used.indexOf(Math.round(l.cx) + "," + Math.round(l.cz)) < 0; }), Q = f.length ? f : L, l = Q[Math.floor(H(i, 3, 0x711) * Q.length) % Q.length];
      used.push(Math.round(l.cx) + "," + Math.round(l.cz)); if (used.length > 8) used.shift(); c = Object.assign({ i: i, lot: [Math.round(l.cx), Math.round(l.cz)] }, FIRST[i] || other(i));
    }
    B.k = i + 1; B.cur = c; if (c.who === "vic") B.vname = c.name; K.save(); return c;
  }
  function other(i) {
    const sex = H(i, 1, 0x712) < 0.4 ? "f" : "m", r = H(i, 2, 0x712), how = r < 0.4 ? "counts" : r < 0.7 || sex === "f" ? "begs" : "hits", o = 2000 + 500 * Math.floor(H(i, 4, 0x712) * 7);
    const nm = CBZ.cityMintName && CBZ.seedStream ? K.safe(function () { return CBZ.cityMintName(CBZ.seedStream("owes:" + i), sex); }, "") : ""; return { name: nm || (sex === "f" ? "Anna Weiss" : "Peter Hahn"), g: sex, age: 28 + Math.floor(H(i, 5, 0x712) * 40), wears: sex === "f" ? "blouse" : how === "hits" ? "leather" : "denim_jacket", how: how, owes: o, has: Math.round(o * (how === "begs" ? 0.5 : 0.7) / 100) * 100 };
  }
  // the message, and the map has it
  function told(B, c, again) {
    const f = K.first(c.name), at = c.who === "vic" ? null : lotBy(c.lot);
    if (c.who === "vic") { const m = man(); post(c.name + " owes us two thousand. He's on his corner."); if (m && CBZ.fullMap && CBZ.fullMap.setWaypoint) K.safe(function () { CBZ.fullMap.setWaypoint(m.x, m.z, f); }, 0); return; }
    if (B.k === 1 && !again) post(c.name + ", at " + nameOf(at) + ", owes us " + money(c.owes) + ". Bring it to me at the motel and I'll take it off what you owe." + shuts(at));
    else post((B.list ? "" : "Tonight: ") + c.name + ", " + nameOf(at) + ". " + money(c.owes) + "." + shuts(at)); pin(at, c.name);
  }

  /* ---- WHAT HE HAS IN HIS COAT */
  function gets(B, n, how) { const c = B.cur; if (!c) return; B.has = n; B.from = c.name; c.done = 1; c.did = how; if (CBZ.sfx) CBZ.sfx("pickup"); K.save(); pin(motel(), "Sal"); }
  function nothing(B, how) { const c = B.cur; if (!c) return; c.done = 1; c.did = how; K.save(); pin(motel(), "Sal"); }
  function hands(B) {                                                      // Sal counts it
    const c = B.cur, n = B.has, worth = c && c.who === "vic" ? VOWES : n, own = B.list ? Math.floor(n / SHARE) : 0, was = B.vic === "took" && c && c.who === "vic"; B.has = 0; B.cur = null; B.last = day(); let L = [];
    if (B.list) { CBZ.city.addCash(own); L = [money(n) + ". You get a third."]; }
    else { g.cityDebt = Math.max(0, (g.cityDebt || 0) - worth); L = c && c.who === "vic" ? [v_("Nine hundred, from {v}? Fine. I'll count it as two thousand."), was ? "He never borrowed money until his sister moved in." : v_("{v} actually paid? I didn't see that coming.")] : [money(n) + ". " + (n >= 4500 ? "What the hell did you do to him?" : n >= 3000 ? "Good." : "Is that it?") + " I'll take that off what you owe."]; }
    if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (!B.list && !owes()) { B.square = 1; L.push("And that's it. You don't owe me anything anymore."); } else if (!B.list) L.push(left() + " to go." + (again(B) ? " You've still got one more night." : ""));
    K.save(); return L;
  }
  const left = function () { const d = Math.round(g.cityDebt || 0); return d >= 1000 && d < 100000 && d % 1000 === 0 ? K.num(d / 1000).replace(/^./, function (c) { return c.toUpperCase(); }) + " thousand" : money(d); };
  const again = function (B) { return !B.cur && !B.square && B.n < 3 && late() < 24 && (owes() || B.list); };

  function owesDef(par) {
    const c = function () { const B = book(), q = B && B.cur; return q && q.who !== "vic" && q.i % 2 === par ? q : null; }; let last = null; const L = function () { return c() || last || FIRST[0]; };
    return { get name() { return L().name; }, get g() { return L().g; }, get age() { return L().age; }, get wears() { return L().wears; }, get tough() { return L().how === "hits" ? 1 : 0; }, near: 95,
      here: function () { const q = c(); if (q) last = q; return !!q && !q.done && evening() && late() < till(lotBy(q.lot)) + 1; }, at: function () { const l = lotBy(L().lot); return l ? K.beside(l) : null; },
      says: function () { const q = L(); return q.how === "counts" ? [q.i ? "I know why you're here. Can we talk outside, please?" : "I was wondering who they'd send."] : q.how === "hits" ? [q.i === 1 ? "He's sending kids now?" : "I told the last guy, and now I'm telling you."] : ["No, please. Not tonight."]; },
      down: function () { const B = book(), q = c(); if (B && q && !q.done) gets(B, q.owes, "hard"); },
      ask: function (  ) {
        const B = book(), q = c(), m = CO.men["owes" + par]; if (!B || !q || q.done || !m) return []; const all = money(q.owes), some = money(q.has);
        if (!m.asked) return [["Demand " + all, q.how === "counts" ? "I have " + some + ". I counted it twice." : q.how === "hits" ? "Or what?" : some + " is my rent. It's all I've got.", function (x) { x.asked = 1; }]];
        if (q.how === "hits") return [["Fight", "Then you're not leaving here in one piece.", function (x) { setTimeout(function () { if (!K.gone(x.p)) K.fights(x.p, false); }, 1100); }], ["Threaten", H(q.i, 6, 0x713) < 0.7 ? "I've dealt with worse than you. Here, take it. " + some + "." : "Go ahead. Good night.", function () { if (H(q.i, 6, 0x713) < 0.7) gets(B, q.has, "soft"); else nothing(B, "no"); }], ["Leave", "Clever boy.", function () { nothing(B, "no"); }]];
        return [["Take " + some, q.how === "counts" ? "Tell them it's the last money I have. They won't listen." : "What am I supposed to tell my family?", function () { gets(B, q.has, "soft"); }], ["Demand all", q.how === "counts" ? "Take my ring, then. That should cover it. Now go away." : "Take the ring! Just take it. God forgive you.", function () { gets(B, q.owes, "hard"); if (CBZ.city.addRespect) CBZ.city.addRespect(-3); }], ["Let go", q.how === "counts" ? "They're going to ask you what happened, you know." : "Why are you doing this? ... Thank you. Thank you.", function () { nothing(B, "let"); }]];
      } };
  }
  const CO = K.company({
    sal: { name: SAL, g: "m", age: 44, wears: "leather", tough: 1, known: true, near: 95,
      here: function () { const B = book(); return !!B && evening() && B.day === day() && !!(B.cur || B.has || B.square === 1 || CO.men.sal && again(B)); }, at: function () { const l = motel(); return l ? K.beside(l) : null; },
      says: function () { const B = book(), c = B.cur; if (B.has) return ["So how'd it go with " + (K.first(B.from) || "he") + "?"]; if (B.square === 1) return ["You know, you were pretty good at this."]; if (c && c.done) return c.who === "vic" ? [v_("{v} isn't on his corner. He's never missed a night.")] : ["You didn't bring me anything."]; if (c) return ["You haven't gone there yet, have you?"]; return ["You've still got one more night. Do you want another name?"]; },
      ask: function () {
        const B = book(), c = B && B.cur; if (!B) return [];
        if (B.has) return [["Hand it over", "", function () { return hands(B); }], ["Keep it", "", function (m) { const n = B.has; B.has = 0; B.cur = null; B.last = day(); B.lies = (B.lies | 0) + 1; CBZ.city.addCash(n); K.save(); if (B.lies < 2) return ["Nothing. From " + (K.first(B.from) || "him") + ". Hm."]; setTimeout(function () { if (!K.gone(m.p)) K.fights(m.p, true); }, 2600); B.n = 9; return ["That's twice you've come back with nothing.", "I talked to both of them. They told me what you did."]; }]];
        if (B.square === 1) return [["Take the list", ["You keep a third of what you bring in. I'll text you the names."], function () { B.square = 2; B.list = 1; B.n = 9; K.save(); }], ["Quit", "Then we never met. Take care of yourself.", function () { B.square = 2; B.end = "free"; K.save(); }]];
        if (c && c.done) return [["Report", c.who === "vic" ? "No, of course you didn't. Then his two thousand's on you now." : c.did === "let" ? "Funny. I'll go see " + (c.g === "f" ? "her" : "him") + " tomorrow." : "Then I'll go myself.", function () { if (c.who === "vic") { g.cityDebt = (g.cityDebt || 0) + VOWES; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); } B.cur = null; B.last = day(); K.save(); }]];
        if (c) return [["Ask again", K.first(c.name) + (c.who === "vic" ? ". He's the guy who sells packages on the corner." : ", at " + nameOf(lotBy(c.lot)) + "."), function () { told(B, c, true); }]];
        return again(B) ? [["Accept", "", function () { B.n++; const q = next(B); if (!q) return ["There's nobody tonight. Go home."]; told(B, q, true); return q.who === "vic" ? ["There's one more. He owes two thousand. He's nobody, just a guy who sells packages.", v_("His name's {v}. You'll find him on his corner.")] : [q.name + ". " + money(q.owes) + ". It's not far."]; }], ["Reject", "Okay. I'll text you tomorrow.", function () { B.n = 9; K.save(); }]] : [];
      } },
    owes0: owesDef(0), owes1: owesDef(1),
  });

  /* ---- THE THIRD NAME. He gave him forty dollars, sixty, ninety. (The body and the corner are firstpeople.js's) */
  function vic(p) {
    const B = book(), c = B && B.cur; if (!c || c.who !== "vic" || c.done || !evening() || !p) return null; const say = function (l, t) { K.say(p, l, t); }, w = K.ledger(), m = w.first.man;
    const set = [], go = function (how) { B.vic = how; B.at = { x: m.x, z: m.z }; B.since = day(); m[how] = 1; };
    const leaves = function () { m.dead = day(); m.who = (m.who | 0) + 1; K.save(); m.was = c.name; setTimeout(function () { p._leaves = true; K.off(p); }, 6500); };
    if (!c.st) return [{ id: "vic-sent", label: "Demand money", fn: function () { c.st = 1; say("You? They sent you? ... How much do they want?", 4); K.save(); } }];
    if (c.st === 1) return [{ id: "vic-two", label: "Demand $2,000", fn: function () { c.st = 2; say("I have nine hundred. It's for my sister's bus ticket and her first month's rent.", 4.5); K.save(); } }];
    set.push({ id: "vic-take", label: "Take $900", fn: function () { go("took"); gets(B, VIC, "vic"); say("I gave you forty dollars when you had nothing.", 5); leaves(); } });
    set.push({ id: "vic-run", label: "Let him go", fn: function () { go("warned"); nothing(B, "let"); B.letter = day() + 2; say("You know they'll make you pay for this. ... I won't forget it.", 5); leaves(); } });
    if ((g.cash || 0) >= VIC) set.push({ id: "vic-pay", label: "Pay for him " + money(VIC), fn: function () { if (!CBZ.city.spend(VIC)) return; go("paid"); gets(B, VIC, "vic"); say("You're sleeping in a motel. How can you afford this? ... Everything I've got is yours.", 5); K.save(); } });
    return set;
  }

  /* ---- THE STREET REMEMBERS. Whoever has a shop within sight of that corner knew him */
  const SAID = { took: ["{v} used to feed half this street. Where is he now?", "I know what you did to {v}. Buy what you need and go.", "{v} had a sister, you know."], warned: ["{v}'s doing okay. He wrote to my wife.", "Somebody told {v} to get out of town. I'm glad they did.", "{v} says hi. He wouldn't tell me who it was for."], paid: ["You paid what {v} owed? You don't even have your own place!", "{v} told me what you did. He tells everybody.", "You need work? Ask me first. I owe you for {v}."] };
  const FOR = 8;                                                          // days
  function feel(lot) { const B = book(); if (!B || !B.vic || !lot || day() - B.since > FOR || Math.hypot(lot.cx - B.at.x, lot.cz - B.at.z) > 140) return 0; return B.vic === "took" ? -1 : 1; }
  let heardT = 0; const HEARD = new Map();
  function street(d) {
    const B = book(), p = P(); if (!B.vic || (heardT -= d) > 0) return; heardT = 1; if (!K.free() || hyp(B.at, p.pos) > 170) return; const a = A();
    for (const l of (a && a.lots) || []) { const v = l && l.building && l.building.vendor; if (!v || v.dead || !v.pos || v.rage || v.surrender || hyp(v.pos, p.pos) > 4.2 || !K.level(v) || !feel(l)) continue; const k = Math.round(l.cx) + "," + Math.round(l.cz); if (HEARD.get(k) === day()) return; HEARD.set(k, day()); const L = SAID[B.vic]; K.say(v, v_(L[Math.floor(H(l.cx, l.cz, 0x714) * L.length) % L.length]), 3.6); return; }
  }

  /* ---- THE EVENING, AND THE MORNING AFTER */
  function strike(kept) { const w = K.ledger(), F = w.first || (w.first = {}), o = F.owed || (F.owed = { k: "shark", day: -1, n: 1, strikes: 0, sent: 0 }); o.n = Math.max(1, o.n); o.day = day() - 1; if (kept) { o.kept = kept; o.strikes = 2; } }
  function turns(B) {
    // the envelope went with him
    if (P().dead) { if (B.has) { B.lost = B.has; B.has = 0; B.cur = null; if (!B.list) g.cityDebt = (g.cityDebt || 0) + B.lost; K.save(); } return; }
    if (B.lost) { post("I heard what happened. The " + money(B.lost) + " still belongs to me, so I'm adding it to what you owe."); B.lost = 0; K.save(); return; }
    if (B.letter && day() >= B.letter && hour() >= 9) { B.letter = 0; g.cityBank = (g.cityBank || 0) + 300; if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: (B.vname || "Vic"), text: "I'm okay. I got a job delivering bread for a bakery here. I put three hundred in your account. It's not much, but thank you.", priority: 2 }); }, 0); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); K.save(); }
    // a new sun over what was not brought
    if (B.day >= 0 && B.day !== day() && (B.has || B.cur)) { if (B.has) { const n = B.has; B.has = 0; CBZ.city.addCash(n); strike(n); post("You've got my money. Where are you?"); } else if (B.cur && !B.cur.done && B.last != null) post("You never went, and I'm not happy about it."); if (B.cur && B.cur.who === "vic") B.k--; B.cur = null; K.save(); }
    if (!owes() && !B.list && !B.has && B.square == null && !B.cur) return;                     // (he paid it by himself: nobody writes)
    if (B.end || B.day === day() || late() < FROM + H(day(), 1, 0x715) * 0.8 || late() > 22.5 || !K.free() || B.square === 1) return;
    B.day = day(); B.n = 1; const c = next(B); if (c) told(B, c);
  }

  let acc = 0, WAS = null, lived = 0;
  CBZ.onUpdate(46.72, function (dt) {
    if (CFG.WORKOFF === false || g.mode !== "city" || K.away()) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; lived = 0; HEARD.clear(); CO.clear(); } if (g.state !== "playing" || !w || w.origin !== "debtor") return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; if (!P() || !P().pos || !CBZ.cityErrand || lived < 6) return; const B = book(); if (!B) return; turns(B); if (P().dead) return; CO.tick(d); street(d);
  });
  CBZ.workoff = { working: function () { const B = book(); return !!(B && owes() && !(K.ledger().first && K.ledger().first.owed && K.ledger().first.owed.kept) && (B.cur && B.k > 1 || B.has || B.last != null && B.last >= day() - 1)); }, vic: vic, coat: function () { const B = book(); return !!(B && (B.has || B.cur && !B.cur.done)); }, feel: feel, vname: V,
    state: function () { const B = book(); return B ? { k: B.k, n: B.n, day: B.day, cur: B.cur && { name: B.cur.name, who: B.cur.who || "", done: !!B.cur.done }, has: B.has | 0, vic: B.vic || "", debt: g.cityDebt, list: !!B.list, end: B.end || "", there: Object.keys(CO.men) } : null; } };
})();
