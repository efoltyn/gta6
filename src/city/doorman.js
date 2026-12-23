/* ============================================================
   city/doorman.js: THE BARFLY'S DOOR. (Gang City)

   Read as the Barfly: he is thrown out of a bar in the first second of his life, owes it
   three hundred and fifty dollars, pays, is told that he can drink there again, and that
   was the end of him. The door he flew out of needs a man.

     THE NEXT DAY   the doorman has quit. The one behind the bar writes: nobody knows that
                    door better than you do. Nine till one
     THE DOOR       he stands before it, and they come one after the other: who belongs
                    there, who has had enough, who is too young, who pays to be let in, who
                    keeps his hand in his coat. He says who goes in. The one who has had
                    enough he may put out the way he was put out himself
     WHO COMES BACK the one with the coat, if he was sent away: the last of the night, and
                    his hand is not in his coat any more
     HIMSELF        the last on the first night is a man nobody lets in
     THE COUNTER    pays for the night, less for every wrong one. While there is a slate it
                    comes off that
     THE THIRD      the old doorman wants his door

   Saved with the life (w.door). Four looks a second, and only at that door.
   API  CBZ.doorman { state(), lot(), words(v), rope(lot) }
   Flag: CONFIG.DOORMAN (?cfg_DOORMAN=0)
   LOAD: after city/firstpeople.js (its people)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.doorman) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.DOORMAN == null) CFG.DOORMAN = true;
  const day = K.day, hour = K.hour, money = K.money, hyp = K.hyp, P = function () { return CBZ.player; }, E = function () { return CBZ.cityErrand; };
  const PAY = 150, RAISE = 200, OFF = 30, FROM = 20.8, TILL = 25;          // $ a night, from the fourth on, less for a wrong one; the hours
  const late = function () { const h = hour(); return h < 6 ? h + 24 : h; };                // (the sun's day turns at six: one in the morning is still tonight)

  /* { l: [x, z] the bar, told, hired, nights, day: the last night he stood there, miss, right, wrong, n: how many of them tonight, due: done and not paid,
       coat: 1 sent away tonight, him: "in" | "out", himDay, boss: "won" | "gave", end } */
  function book() { const w = K.ledger(); if (CFG.DOORMAN === false || !w || !w.originPlayed || w.origin !== "barfly" || CBZ.frontier) return null; const B = w.door || (w.door = { nights: 0 }), b = w.first && w.first.bar; if (b && !B.l) { B.l = [Math.round(b.x), Math.round(b.z)]; K.save(); } return B.l ? B : null; }
  let AT = { k: "", A: null, l: null };
  function lot() { const B = book(), A = CBZ.city && CBZ.city.arena; if (!B || !A) return null; const k = B.l.join(); if (AT.k === k && AT.A === A && AT.l && !AT.l.demolished) return AT.l; AT = { k: k, A: A, l: (A.lots || []).filter(function (l) { return l && l.building && Math.round(l.cx) === B.l[0] && Math.round(l.cz) === B.l[1]; })[0] || null }; return AT.l; }
  const man = function () { const l = lot(), v = l && l.building.vendor; return v && !v.dead && v.pos ? v : null; }, dot = function () { const v = man(); return v && v.name || lot() && String(lot().building.name || "").trim() || "The bar"; };
  const post = function (text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: dot(), text: text, priority: 2 }); }, 0); };
  const pin = function () { const w = lot() && K.doorway(lot()), F = CBZ.fullMap; if (w && F && F.setWaypoint) K.safe(function () { F.setWaypoint(w.out.x, w.out.z, "The door"); }, 0); };

  /* ---- WHO COMES. says: his words; ask(c): [label, what he answers, what is done]. ok / no: the right one, the wrong one */
  const go = function (l, a, v, n) { return [l, a, function (c) { rate(n == null ? 1 : n); lets(c); if (v) v(c); }]; }, off = function (l, a, v, n) { return [l, a, function (c) { rate(n == null ? 1 : n); sends(c); if (v) v(c); }]; }, on = function (l, a) { return [l, a, function (c) { c.step++; }]; };
  const WHO = {
    regular: { g: "f", age: 46, wears: "blouse", says: ["Evening. You're new here."], ask: function () { return [go("Go in", "Thank you. He knows what I drink."), off("Full tonight", "It's never full. I'll tell him you said that.", null, -1)]; } },
    couple: { g: "m", age: 33, wears: "suit", says: ["Good evening. Is there music tonight?"], ask: function () { return [go("There is. Go in", "Then we'll stay a while."), off("Not for you", "What did I do?", null, -1)]; } },
    drunk: { g: "m", age: 52, wears: "denim_jacket", says: ["I was just in there. I only went out for the air."], ask: function (c) { return c.step ? [["Out", "", function (q) { rate(1); throws(q); }], off("Go home, friend", "You're a good man. Which way is home?")] : [on("You've had enough", "I've had enough when I say so."), go("Go in", "That's what I said. That's what I said!", null, -1)]; } },
    young: { g: "m", age: 18, wears: "hoodie", says: ["One. I'm meeting somebody."], ask: function (c) { return (c.step ? [] : [on("How old are you?", "Twenty-three. ... Twenty-one.")]).concat([off("Come back when you are", "Everybody says that."), go("Go in", "Really? I mean, sure.", null, -1)]); } },
    money: { g: "m", age: 30, wears: "suit", says: ["I'm on the list. No list? Here's one, it says fifty dollars."], ask: function () { return [["Give it here", "Pleasure. Where's the back room?", function (c) { CBZ.city.addCash(50); if (CBZ.sfx) CBZ.sfx("coin"); rate(-1); lets(c); }], off("Put it away", "Then stay poor. See if I care.")]; } },
    coat: { g: "m", age: 37, wears: "leather", tough: 1, says: ["Just one drink."], ask: function (c) { return c.step ? [go("It stays out here with me", "Careful with it. It was my father's."), off("Not with that", "I'll remember you.", function () { const B = book(); B.coat = 1; K.save(); })] : [on("Open your coat", "What for? ... It's only for the way home."), go("Go in", "Quiet, isn't it? Good.", function () { const B = book(); B.hole = 1; }, -2)]; } },
    back: { g: "m", age: 37, wears: "leather", tough: 1, comes: function (c) { rate(1); K.say(c.p, "I told you I'd remember you.", 2.4); c.ph = "gone"; const p = c.p; setTimeout(function () { if (!K.gone(p)) K.fights(p, true); }, 700); } },
    him: { g: "m", age: 49, wears: "puffer", says: ["They put me out of the other one.", "One glass. I can pay for it. Nearly."], ask: function () { const h = function (how) { return function () { const B = book(); B.him = how; B.himDay = day() + 1; K.save(); }; }; return [go("One. Then home", "God bless you. What's your name?", h("in")), off("Not here", "No. It's always not here.", h("out"))]; } },
    rocco: { name: "Rocco Bruni", g: "m", age: 39, wears: "security", tough: 1, says: ["That's my door."], ask: function (c) { return (c.step ? [] : [on("You left it", "I went for a smoke.")]).concat([["Come and take it", "", function (q) { q.ph = "fight"; q.t = 0; setTimeout(function () { if (!K.gone(q.p)) K.fights(q.p, false); }, 600); }], off("Take it, then", "Keep it. My knees are gone. ... You landed well, you know.", function () { const B = book(); B.boss = "gave"; K.save(); })]); } },
  };
  function list(B) { const n = B.nights | 0; if (n === 0) return ["regular", "drunk", "young", "coat", "him"]; if (n === 1) return ["money", "couple", "drunk", "young"]; if (n === 2) return ["regular", "money", "coat", "rocco"]; const pool = ["regular", "drunk", "young", "money", "coat", "couple"], L = []; for (let i = 0; i < 5; i++) { const k = pool.splice(Math.floor((CBZ.hash01 ? CBZ.hash01(day(), i, 0x7b1) : 0.5) * pool.length) % pool.length, 1)[0]; L.push(k); } return L; }

  /* ---- THE NIGHT */
  let N = null;                                                            // { L: [...], i, gap, cur: { id, D, p, ph, t, step, used }, away }
  function rate(n) { const B = book(); if (!B) return; if (n > 0) B.right = (B.right | 0) + 1; else B.wrong = (B.wrong | 0) - n; K.save(); }
  const w0 = function () { return lot() ? K.doorway(lot()) : null; };
  function lets(c) { c.ph = "in"; c.t = 0; }
  function sends(c) { c.ph = "off"; c.t = 0; }
  function throws(c) {
    const V = CBZ.verbs, w = w0(), p = c.p; let S = null; c.ph = "thrown"; c.t = 0; if (V && V.start && w) S = K.safe(function () { return V.start("grab", V.playerActor ? V.playerActor() : P(), p, { holdFor: 0.5, then: "throw", dir: { x: -w.nx, z: -w.nz } }); }, null);      // (the way he went himself, city/origins.js)
    if (!S) K.say(p, "All right! All right. I'm going.", 2.4); if (CBZ.city.addRespect) CBZ.city.addRespect(2);
  }
  function comes(B, d) {
    const id = N.L[N.i], D = WHO[id], w = w0(), me = P().pos; if (!D || !w) { N.i++; return; } if ((N.gap -= d) > 0) return;
    const q = K.spot({ x: me.x, y: me.y || 0, z: me.z }, 17, 36, N.i * 2.3 + (B.nights | 0) * 1.1); if (!q) { N.gap = 1.5; return; }
    const p = K.person(q, { k: "guest", seed: "guest:" + id + ":" + (B.nights | 0) + ":" + N.i, name: D.name, gender: D.g, age: D.age, outfit: D.wears, aggr: D.tough ? 0.8 : 0.15, hp: D.tough ? 140 : 100, wealth: 0.5 }); if (!p) { N.gap = 1.5; return; } K.keys(p); N.cur = { id: id, D: D, p: p, ph: "come", t: 0, step: 0, used: {}, go: 0 };
  }
  function next(B, wait) { const id = N.cur && N.cur.id; N.cur = null; N.i++; N.gap = wait || 7; B.n = N.i; if (N.i >= N.L.length) { if (B.coat && id !== "back") { B.coat = 0; N.L.push("back"); N.gap = 14; } else { N.done = 1; B.due = 1; B.day = day(); B.nights = (B.nights | 0) + 1; post("That's the last of them. Come in, I'll pay you."); } K.save(); } }
  function guest(B, d) {
    const c = N.cur, p = c.p, w = w0(), me = P(), D = hyp(p.pos, me.pos); c.t += d;
    if (K.gone(p)) { if (p && p.dead && c.ph !== "gone" && c.ph !== "fight") rate(-2); if (c.id === "rocco" && p && p.dead) { B.boss = "won"; K.save(); } next(B); return; }
    if (c.ph === "gone") { if (p.ko > 0 || c.t > 45 || !p.rage && c.t > 6) { if (!(p.ko > 0) && !p.rage) K.off(p); next(B, 9); } return; }
    if (c.ph === "fight") { if (p.ko > 0) { B.boss = "won"; rate(1); K.say(p, "All right. It's yours.", 3); next(B, 9); } else if (c.t > 60 && !p.rage) { K.off(p); next(B, 9); } return; }
    if (c.ph === "thrown") { if (c.t > 6) { if (!K.upset(p)) K.off(p); next(B); } return; }
    if (K.upset(p)) { if (c.ph !== "hit") { c.ph = "hit"; c.t = 0; rate(c.id === "drunk" || c.id === "coat" ? 1 : -1); } if (c.t > 12) next(B); return; }
    if (c.ph === "in") { if (c.t < 1.6) return; if (!c.via) { c.via = 1; E().through(p, { x: w.inside.x, z: w.inside.z }, 1.5); } if (hyp(p.pos, w.inside) < 0.9 || c.t > 9) { K.off(p); next(B); } return; }
    if (c.ph === "off") { if (c.t > 1.8) { K.off(p); next(B); } return; }
    if (c.ph === "come") {
      if (c.t > 60) { K.off(p); next(B, 3); return; } const at = { x: w.out.x - w.nx * 0.7, z: w.out.z - w.nz * 0.7 };
      if (hyp(p.pos, at) > 1.5 && D > 2.6) { if ((c.go -= d) <= 0) { c.go = 0.7; E().go(p, at.x, at.z); } return; }
      K.stand(p, me.pos); if (c.D.comes) { c.D.comes(c); c.t = 0; return; } const L = c.D.says; K.say(p, L[0], 3.4); c.more = L[1] || null; c.ph = c.more ? "more" : "ask"; c.t = 0; return;
    }
    K.stand(p, me.pos); if (c.ph === "more" && c.t > 3) { K.say(p, c.more, 3.6); c.ph = "ask"; c.t = 0; return; }
    // nobody stands there: then nobody stops him
    if (c.ph === "ask" && (hyp(me.pos, w.out) > 9 ? (c.lone = (c.lone || 0) + d) > 9 : (c.lone = 0, c.t > 40))) { rate(-1); lets(c); }
  }
  K.TALKS.push({ who: function () { const c = N && N.cur; return c && c.ph === "ask" && K.free() && K.level(c.p) && hyp(c.p.pos, P().pos) < 5 ? c.p : null; }, name: function () { return N.cur.D.name ? K.first(N.cur.p.name) : ""; }, set: function () {
    const c = N.cur; return c.D.ask(c).filter(function (r) { return !c.used[r[0]]; }).slice(0, 3).map(function (r, i) { return { id: "door-" + c.id + "-" + i, label: r[0], fn: function () { c.used[r[0]] = 1; c.t = 0; if (r[1]) K.say(c.p, r[1], 3.4); r[2](c); } }; }); } });

  /* ---- THE COUNTER */
  const owes = function () { const w = K.ledger(); return !!(w.first && w.first.bar && (g.cityDebt || 0) > 0); };
  function paid(B, v) {
    const bad = B.wrong | 0, sum = Math.max(40, ((B.nights | 0) > 3 || B.boss ? RAISE : PAY) - bad * OFF); let l;
    if (owes()) { const n = Math.min(sum, g.cityDebt); g.cityDebt -= n; if (sum > n) CBZ.city.addCash(sum - n); if (g.cityDebt > 0) l = money(n) + " off the slate. " + money(g.cityDebt) + " to go."; else { K.ledger().first.bar = null; l = "That's the slate gone. And " + (sum > n ? money(sum - n) + " for you." : "you can drink here again."); } } else { CBZ.city.addCash(sum); l = money(sum) + ". "; l += bad === 0 ? "I never heard the room so quiet." : bad < 3 ? "It could have been worse." : "Who are these people you let in?"; }
    const more = B.hole ? "There's a hole in my ceiling. That's on you." : B.boss === "won" && !B.said ? "I saw it from in here. It's two hundred from now on." : "Nine tomorrow?"; if (B.boss) B.said = 1; B.hole = 0; B.due = 0; B.wrong = 0; B.right = 0; B.n = 0; if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); K.save(); if (!v) { post(l); return; } K.say(v, l, 4); setTimeout(function () { if (!K.gone(v)) K.say(v, more, 3.4); }, 4200);
  }
  /* THE ROPE BEFORE THAT DOOR (city/club.js asks). "Bring it, or stay gone", and when he brought it he was turned away for his
     clothes; the man behind the bar wrote that the doorman had quit, and the doorman stood there and threw him out.
     { his: nobody stands there but him, in: he goes in, say } | null: a guest like any other */
  function rope(l) {
    const w = K.ledger(), B = book(); if (!B || !l || Math.round(l.cx) !== B.l[0] || Math.round(l.cz) !== B.l[1]) return null; if (B.told != null && !B.end) return { his: 1, in: 1 };
    const d = w.first && w.first.bar ? g.cityDebt || 0 : 0, c = Math.floor(g.cash || 0); if (!(d > 0)) return { in: 1, say: "Evening. Go in." };
    if (c >= d) return { in: 1, say: "All of it? Go in. Straight to the bar." }; if (c >= 100) return { in: 1, say: "Some of it, then. Straight to the bar." };
    return { say: (d === 350 ? "Three-fifty" : money(d)) + " on the slate. Bring it, or stay gone." };
  }
  // what can be said to him about it (the man behind the bar has his slate, too: firstpeople.js puts the two together)
  function words(v) {
    const B = book(); if (!B || B.end || !v || v !== man()) return []; if (B.due) return [{ id: "door-paid", label: "That's the last of them", fn: function () { paid(B, v); } }];
    if (B.told == null || B.hired) return [];
    return [{ id: "door-yes", label: "About the door", fn: function () { B.hired = 1; K.save(); K.say(v, "Who can't stand, who's too young, who has a gun: out. The rest goes in.", 5); setTimeout(function () { if (!K.gone(v)) K.say(v, owes() ? "Nine till one. It comes off the slate." : "Nine till one. A hundred and fifty.", 3.4); }, 5200); } }];
  }
  K.TALKS.push({ who: function () { const v = owes() ? null : man(); if (!v || !K.free() || !K.level(v) || hyp(v.pos, P().pos) > 3.8 || !words(v).length) return null; K.keys(v); return v; }, name: function () { return K.first(dot()); }, set: function () { return words(man()); } });

  /* ---- THE DAYS */
  let lived = 0;
  function turns(B) {
    if (B.end || P().dead) return; const h = hour(), l = late();
    if (B.told == null) { if (day() >= 1 && h >= 12 && h < 20 && K.free() && lived > 20 && man()) { B.told = day(); K.save(); post("The doorman's quit. You know that door better than anybody. Nine till one. Come and see me."); pin(); } return; }
    if (B.himDay && day() >= B.himDay && h >= 11 && h < 21) { B.himDay = 0; K.save(); post(B.him === "in" ? "Your friend from last night washed every glass in the place. He starts today." : "They picked a man up off a bench by the motel. He had one of our coasters in his pocket. He'll live."); return; }
    if (!B.hired) return;
    if (!N && B.miss !== day() && B.day !== day() && h >= 19.8 && h < 23 && K.free() && lived > 20 && (!w0() || hyp(P().pos, w0().out) > 45)) { B.miss = day(); K.save(); post("Nine o'clock. The door."); pin(); }
    // a night nobody stood there. Three of them, and somebody else does
    if (B.seen !== day() && h >= 8 && h < 20) { if (B.seen != null && B.day !== day() - 1 && B.miss === day() - 1) { B.none = (B.none | 0) + 1; if (B.none >= 3) { B.end = 1; post("I've got somebody for the door. No hard feelings."); } else post("Nobody on the door last night. I had to do it myself."); } else if (B.day === day() - 1) B.none = 0; B.seen = day(); K.save(); }
    if (!N && B.day !== day() && l >= FROM && l < TILL - 1 && w0() && hyp(P().pos, w0().out) < 4.5 && K.free()) { if (B.due) paid(B, null); N = { L: list(B), i: 0, gap: 5, cur: null }; B.wrong = 0; B.right = 0; B.coat = 0; }
  }
  function drop() { if (N && N.cur && N.cur.p && !N.cur.p.dead && !K.upset(N.cur.p)) K.off(N.cur.p); N = null; }
  let acc = 0, WAS = null;
  CBZ.onUpdate(46.71, function (dt) {
    if (CFG.DOORMAN === false || g.mode !== "city" || CBZ.frontier) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; N = null; lived = 0; AT.A = null; } if (g.state !== "playing" || !w || w.origin !== "barfly") return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; if (!P() || !P().pos || !E()) return; const B = book(); if (!B || !lot()) return; turns(B); if (!N) return; if (N.done) { N = null; return; }
    // he has gone, or it is one o'clock, or he lies there himself: that was the night
    const o = w0(), D = o ? hyp(P().pos, o.out) : 99; N.away = D > 40 || P().dead ? (N.away || 0) + d : 0; if (P().dead || N.away > 25 || late() >= TILL + 0.4 && !N.cur) { const n = N.i; drop(); B.day = day(); if (n > 0) { B.wrong = (B.wrong | 0) + 1; B.nights = (B.nights | 0) + 1; B.due = 1; } K.save(); return; }
    if (N.cur) guest(B, d); else comes(B, d);
  });
  CBZ.doorman = { lot: lot, words: words, rope: rope, state: function () { const B = book(); return B ? Object.assign({ tonight: N ? { i: N.i, of: N.L.length, who: N.cur ? N.cur.id + ":" + N.cur.ph : "" } : null }, B) : null; } };
})();
