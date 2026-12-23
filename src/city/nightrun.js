/* ============================================================
   city/nightrun.js: THE ONE THAT IS NOT ON THE BOARD. (the Pilot, Gang City)

   Read as the Pilot: Marla has three runs on her board at any hour of any day, a plane to
   pay off, a customs man (games/airport.js), and none of it was tomorrow.

     AFTER THE FIRST    run he is paid for she says it: tomorrow night there is one that is
                        not on the board. After eight
     ODD NIGHTS         a passenger. He does not talk, he pays three times over, and he
                        leaves something on the seat. She asks for it. Or "What bag?", and
                        the next day two men ask
     EVEN NIGHTS        a heart, on ice, for somebody who has till it is there. In time it
                        is worth twice the run; late, she does not want to see him tonight
     NOT THERE          she gives it to somebody else, and says so. Twice, and that was that

   The flying, the board, the pay and customs are airport.js's; it asks here. Saved with the
   life (w.marla).
   API  CBZ.nightRun
     job(dests, pay, home)    what she has tonight beside the board | null
     says(j, to, sum), takes(j), out(j, t)   her words for it; out: he is there, t seconds after he took off
     paid(j)                  he has been paid for one: what she says after it | ""
     bag()  give()  keep()    the thing on the seat
     state()
   Flag: CONFIG.NIGHT_RUN (?cfg_NIGHT_RUN=0)
   LOAD: after city/firstpeople.js; airport.js asks at run time
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.nightRun) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.NIGHT_RUN == null) CFG.NIGHT_RUN = true;
  const day = K.day, hour = K.hour, money = K.money, hyp = K.hyp, P = function () { return CBZ.player; };
  const late = function () { const h = hour(); return h < 6 ? h + 24 : h; }, FROM = 20, TILL = 29, KEPT = 4000;
  /* { k: which one it is, day: the evening, told, miss, bag: 1 it is on the seat | 2 he says there was none, men: the day they ask, lateHeart, end } */
  function book() { const w = K.ledger(); return CFG.NIGHT_RUN !== false && w && w.originPlayed && w.origin === "pilot" && !CBZ.frontier ? w.marla || (w.marla = {}) : null; }
  const post = function (text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: "Marla", text: text, priority: 2 }); }, 0); };
  const heart = function (B) { return B.k % 2 === 0; }, H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const after = function (B, k, n) { B.k = k; B.day = day() + n; B.told = 0; B.miss = 0; K.save(); };

  function job(dests, pay, home) {
    const B = book(); if (!B || !B.k || B.end || !dests || !dests.length) return null; const l = late(); if (B.day !== day() || l < FROM || l > TILL) return null;
    const d = dests[Math.floor(H(B.k, 1, 0x7d1) * dests.length) % dests.length], far = home ? Math.hypot(d.x - home.x, d.z - home.z) : 3000, h = heart(B), base = pay ? pay(d.id, true, h ? 40 : 90) : 1500;
    return { id: "N" + B.k + (h ? "L" : "H"), night: B.k, heart: h, name: h ? "A heart, on ice" : "One passenger", destId: d.id, hot: !h, cargoKg: h ? 12 : 90, payout: Math.round(base * (h ? 2 : 3) / 50) * 50, half: Math.round(base / 2 / 50) * 50, limit: Math.round(50 + far / 75), defect: -1, defectFound: false, defectFixed: false, fixArmed: false, stations: [false, false, false, false] };
  }
  const says = function (j, to, sum) { return j.heart ? "This one's a heart. For " + to + ". " + sum + " if it's there in " + (j.limit > 100 ? K.num(Math.round(j.limit / 60)) + " minutes" : "a minute and a half") + "." : "One passenger, to " + to + ". " + sum + ". He won't talk to you. Don't talk to him."; };
  const takes = function (j) { return j.heart ? "Then go. The clock runs from the runway." : "He's sitting in her already. You never saw him."; };
  // he is over the light: the words on the radio
  function out(j, t) {
    const B = book(); if (!B) return ""; if (j.heart) { B.lateHeart = t > j.limit ? 1 : 0; if (B.lateHeart) j.payout = j.half; K.save(); return B.lateHeart ? "We have it. ... They called from the hospital a minute ago." : "We have it. They're running with it. Come home."; }
    B.bag = 1; K.save(); return "He's out, he's walking. Four-oh-seven, he says to mind the seat.";
  }
  function paid(j) {
    const B = book(); if (!B || B.end) return ""; if (!B.k) { after(B, 1, 1); return "Tomorrow night there's one that isn't on the board. After eight."; }
    if (!j || !j.night) return ""; const h = j.heart, was = B.lateHeart, bag = B.bag === 1; after(B, B.k + 1, 2);
    return h ? (was ? "It didn't get there. Go home. I'll have something the day after tomorrow." : "She's fourteen. They rang me. The day after tomorrow, after eight.") : bag ? "They say he left a bag. Did he?" : "The day after tomorrow, after eight.";
  }
  const bag = function () { const B = book(); return !!B && B.bag === 1; };
  function give() { const B = book(); if (!B) return ""; B.bag = 0; K.save(); CBZ.city.addCash(500); if (CBZ.sfx) CBZ.sfx("coin"); return "I don't want to know how heavy it is. Here. The day after tomorrow, after eight."; }
  function keep() { const B = book(); if (!B) return ""; B.bag = 2; B.men = day() + 1; K.save(); CBZ.city.addCash(KEPT); return "No? Then I heard it wrong. The day after tomorrow, then."; }

  /* ---- TWO MEN ASK */
  let S = null, lived = 0;                                                // { L: [p, p], ph, t, go }
  function men(B, d) {
    if (!S) {
      if (B.men == null || day() < B.men || hour() < 10 || hour() > 22 || lived < 40 || !K.free() || !K.outside() || P()._aircraft) return; const me = P().pos, L = []; for (let i = 0; i < 2; i++) { const q = K.spot({ x: me.x, y: me.y || 0, z: me.z }, 22, 42, day() + i * 0.5), p = q && K.person(q, { k: "bag" + i, seed: "bag:" + day() + ":" + i, outfit: i ? "leather" : "suit", aggr: 0.8, hp: 140 }); if (p) L.push(p); } if (!L.length) return; for (const p of L) K.keys(p);
      S = { L: L, ph: "come", t: 0, go: 0 }; post("They asked me about a bag. I said you'd know."); return;
    }
    S.t += d; const p = S.L[0], me = P(); if (K.gone(p)) { for (const q of S.L) if (!K.gone(q) && !q.rage) K.off(q); S = null; B.men = null; B.bag = 0; K.save(); return; } if (S.L.some(function (q) { return !K.gone(q) && K.upset(q); })) { if (S.ph !== "fight") { S.ph = "fight"; S.t = 0; for (const q of S.L) if (!K.gone(q) && !q.rage) K.fights(q, true); B.men = null; B.bag = 0; K.save(); } if (S.t > 60) S = null; return; }
    const D = hyp(p.pos, me.pos); if (S.ph === "come") { if (D > 100 || S.t > 90) { for (const q of S.L) K.off(q); S = null; return; } if (D < 2.8 && K.free()) { for (const q of S.L) K.stand(q, me.pos); K.say(p, "You flew a friend of ours. He's missing a bag.", 3.6); S.ph = "ask"; S.t = 0; return; } if ((S.go -= d) <= 0) { S.go = 0.6; S.L.forEach(function (q, i) { CBZ.cityErrand.go(q, me.pos.x + i * 1.2, me.pos.z); }); } return; }
    for (const q of S.L) K.stand(q, me.pos); if (S.ph === "ask" && (S.t > 30 || D > 12)) { K.say(p, "Wrong answer.", 2); for (const q of S.L) K.fights(q, true); S.ph = "fight"; S.t = 0; B.men = null; B.bag = 0; K.save(); }
    if (S.ph === "bye" && S.t > 3) { for (const q of S.L) K.off(q); S = null; }
  }
  K.TALKS.push({ who: function () { return S && S.ph === "ask" && K.free() && hyp(S.L[0].pos, P().pos) < 5 ? S.L[0] : null; }, name: function () { return ""; }, set: function () {
    const L = [], B = book(), done = function (l) { B.men = null; B.bag = 0; K.save(); K.say(S.L[0], l, 3.4); S.ph = "bye"; S.t = 0; }; if ((g.cash || 0) >= KEPT) L.push({ id: "bag-give", label: "Here, " + money(KEPT), fn: function () { if (CBZ.city.spend(KEPT)) done("See? Everybody makes mistakes."); } });
    L.push({ id: "bag-none", label: "What bag?", fn: function () { const Q = S; K.say(Q.L[0], "That's what she said you'd say.", 2.4); setTimeout(function () { if (S !== Q) return; Q.ph = "fight"; Q.t = 0; B.men = null; B.bag = 0; K.save(); for (const q of Q.L) if (!K.gone(q)) K.fights(q, true); }, 1500); } }); return L; } });

  let acc = 0, WAS = null;
  CBZ.onUpdate(46.68, function (dt) {
    if (CFG.NIGHT_RUN === false || g.mode !== "city" || CBZ.frontier) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; S = null; lived = 0; } if (g.state !== "playing" || !w || w.origin !== "pilot") return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; lived += d; const B = book(); if (!B || !P() || !P().pos || P().dead) return; men(B, d); if (!B.k || B.end) return;
    if (day() === B.day && hour() >= 18.8 && hour() < 23 && !B.told && K.free()) { B.told = 1; K.save(); post(heart(B) ? "After eight. This one can't wait." : "After eight. You know which one."); }
    // the night went by without him (it is over at five, and the sun's day turns at six)
    if (day() > B.day && hour() >= 9 && hour() < 20) { const n = (B.miss | 0) + 1, h = heart(B); if (n >= 2) { B.end = 1; K.save(); post("I've got a man for the nights now. The board's still here."); return; } B.day = day() + 1; B.told = 0; B.miss = n; K.save(); post(h ? "I had to send it by road. Tomorrow night, if you want one." : "I gave him to somebody else. Tomorrow night there's another."); }
  });
  CBZ.nightRun = { job: job, says: says, takes: takes, out: out, paid: paid, bag: bag, give: give, keep: keep, state: function () { const B = book(); return B ? Object.assign({ there: S ? S.ph : "" }, B) : null; } };
})();
