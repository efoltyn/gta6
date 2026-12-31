/* ============================================================
   city/hitman_m_small.js: THE HOURS BETWEEN THE FILES. (the Hitman)

   Read as the Hitman: the first name is done by noon, and the Bureau's man wants him
   after dark. Then a file, then nothing till the next. In between he had a room, a
   gun case and a telephone that did not ring.

   NICO HAS A SMALL NAME, one a day at most, whenever nobody else has him in hand. It
   comes the way every job of his comes (city/hitman.js CBZ.hitmanJobs): the burner on
   the bed, the envelope under the door, the folder, a bag by some bins. The man is
   somebody who lives in this city, with his own work and his own bed. What is new is
   that each of them is one thing the folder does not say:

     NOT ALONE    a friend walks with him, and the friend is armed
     A DECENT MAN walk up to him without a gun in your hand and he asks you for a day.
                  Give it to him and he is gone by night. Nico pays nobody and has
                  nothing for two days; somebody writes to you from another state
     TWICE AS MUCH he took a suitcase that was not his, and offers you what they pay
                  you, twice. Take it and let him run, and Nico hears of it. Or take it,
                  and do it all the same
     AN EASY ONE  it is what it says

   1,500 dollars, and more with every one that is done, up to 4,000; clean pays half as
   much again, seen or messy less, as ever. The Bureau reads the same papers: Voss knows
   at the next meeting what became of the decent man and of the suitcase.

   Saved with the Hitman's records (records.hitman.small).
   API  CBZ.hmSmall { state() }
   LOAD: after city/hitman.js, agency.js, firstpeople.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.game || !K || !CBZ.hitmanJobs || !CBZ.hitmanJobs.add || CBZ.hmSmall) return;
  const g = CBZ.game, day = K.day, P = function () { return CBZ.player; }, hyp = K.hyp, money = K.money;
  const ORDER = ["alone", "decent", "twice", "easy"], PAY = 1500, STEP = 250, TOP = 4000;
  const post = function (from, text) { if (CBZ.phoneNotify) K.safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: text, priority: 2 }); }, 0); };
  function book() { const R = CBZ.agency && CBZ.agency.records ? CBZ.agency.records() : null; return R ? R.small || (R.small = { n: 0, day: -1, rest: 0 }) : null; }
  const kind = function () { const B = book(); return ORDER[(B ? B.n | 0 : 0) % ORDER.length]; };
  const TALE = {
    alone: { call: ["It's Nico. A small one. He talks too much, to everybody.", "He's got a friend with him lately. I'd be careful of the friend."], why: "Talked about people who read the papers", brief: ["He talks. Somebody minds.", "He has a friend these days. Nico."], security: { label: "A friend", detail: "Walks beside him. Something heavy under the jacket.", seen: true } },
    decent: { call: ["Nico. I don't like this one either.", "He saw something at the docks, and he told the police.", "Don't talk to him. Just do it."], why: "Was at pier nine, and said so", brief: ["He went to the police. Somebody minds.", "Don't talk to him. Nico."], security: { label: "Nobody", detail: "Goes to work. Goes home to two girls.", seen: true } },
    twice: { call: ["Nico. He took a suitcase that wasn't his.", "He'll say anything. Don't listen to him."], why: "A suitcase", brief: ["He took a suitcase. They want him, not the suitcase.", "He'll say anything. Nico."], security: { label: "Nobody", detail: "Looks over his shoulder.", seen: true } },
    easy: { call: ["Nico. An easy one. Owes the wrong people.", "In and out. Then buy yourself something."], why: "More than he can pay", brief: ["He owes a lot of money and he's stopped answering his phone.", "You get more if nobody sees you. Nico"], security: null },
  };

  let LIVE = null;                                                        // { S: the mark, k, friend, ph: "" | "stop" | "ask" | "told", t, st }
  function make(st) {
    const B = book(), A = CBZ.agency; if (!B || !A || !A.markOf || !CBZ.hitmanBind) return null; let con = null; try { con = CBZ.hitmanBind(0, { minDist: 70, male: true, salt: 17 + (B.n | 0) * 7 }); } catch (e) { con = null; }
    const S = A.markOf(con); if (!S) return null; const k = st.kind || (st.kind = kind()); B.day = day(); if (!st.counted) { st.counted = 1; B.n = (B.n | 0) + 1; } const pay = Math.min(TOP, PAY + STEP * (B.done | 0)), T = TALE[k];
    LIVE = { S: S, k: k, friend: null, ph: "", t: 0, st: st, pay: pay, notes: [] };
    return { mark: S.ped, name: S.name, role: S.con.facts && S.con.facts[0] ? String(S.con.facts[0].v) : "", pay: pay, weight: "nobody", cause: "shot", kills: S.kills, con: con,
      file: function () { return A.streetFile(S, { fact: { k: "WHY", v: T.why }, brief: T.brief, security: T.security, notes: LIVE ? LIVE.notes : [] }); },
      pinAt: function () { const d = S.work && S.work.building && S.work.building.door, p = S.ped.pos; return { x: d ? d.x : p.x, z: d ? d.z : p.z, label: S.name, key: "small" }; },
      tick: tick, isGuard: function (p) { return !!(LIVE && LIVE.friend === p); }, onDead: dead, onShot: function () { if (LIVE && LIVE.friend && hyp(LIVE.friend.pos, P().pos) < 70) bristle(); }, end: function () { off(); } };
  }
  const note = function (l) { if (LIVE && LIVE.notes.indexOf(l) < 0) LIVE.notes.push(l); };
  function bristle() { const f = LIVE && LIVE.friend; if (f && !f.dead && !f.rage) K.fights(f, true); }
  function off() { if (!LIVE) return; const f = LIVE.friend, p = LIVE.S.ped; if (f && !f.dead && !f.rage) K.off(f); if (p && !p.dead) { p._hitMark = p._campaignTarget = p._agencyMark = false; if (LIVE.ph) CBZ.cityErrand.free(p); } LIVE = null; }
  function dead() {
    const B = book(), L = LIVE; if (!B || !L) return; B.done = (B.done | 0) + 1; bristle(); if (L.k === "decent") { B.word = "killed"; B.who = L.S.name; } if (L.st.paid) { B.word = "both"; B.who = L.S.name; }
    if (L.k === "decent" && CBZ.phoneNotify) setTimeout(function () { post("Nico", "It's done, then. Don't tell me about it."); }, 6000);
  }
  // he walks, and nobody is told: the job is off
  function walks(word, rest, line) {
    const B = book(), S = LIVE.S; B.word = word; B.who = S.name; B.rest = day() + rest; B.back = word === "spared" ? day() + 2 : 0; if (S.ped._hitMark) S.ped._hitMark = false; const p = S.ped; LIVE.ph = ""; off(); K.off(p); CBZ.hitmanJobs.drop(); K.save(); setTimeout(function () { post("Nico", line); }, 14000);
  }

  function tick(dt) {
    const L = LIVE; if (!L) return; const p = L.S.ped, me = P(); if (!p || p.dead || !me || !me.pos) return; const D = hyp(p.pos, me.pos); L.t += dt;
    if (!L.S.identified && D < 40 && !K.wall(p.pos, me.pos, p.pos.y)) { L.S.identified = true; note("I saw his face. It's him."); }
    if (L.k === "alone") {                                                // the friend: there when he comes into sight, a step behind him
      let f = L.friend; if (!f && !L.st.fell && D < 90) { const q = { x: p.pos.x + 1.1, y: p.pos.y || 0, z: p.pos.z + 1.1 }; if (K.unseen(q)) { f = L.friend = K.person(q, { k: "friend", seed: "friend:" + L.S.name, outfit: "leather", aggr: 0.8, hp: 130 }); note("There's a second man."); } }
      if (f && (f.dead || K.gone(f))) { L.st.fell = 1; L.friend = null; } else if (f && !f.rage && !K.upset(f)) { const d = hyp(f.pos, p.pos); if (K.upset(p)) bristle(); else if (d > 2.2) { if ((f._go = (f._go || 0) - dt) <= 0) { f._go = 0.7; CBZ.cityErrand.go(f, p.pos.x, p.pos.z, d > 9); } } else K.stand(f, null); }
      return;
    }
    if (L.k !== "decent" && L.k !== "twice" || L.st.paid) return;
    if (L.ph && (K.upset(p) || D > 9)) { CBZ.cityErrand.free(p); L.ph = "told"; return; }
    if (!L.ph && D < 4 && K.free() && K.level(p) && !K.upset(p) && !(CBZ.cityHasGun && CBZ.cityHasGun()) && !K.wall(p.pos, me.pos, p.pos.y)) { K.keys(p); K.stand(p, me.pos); L.ph = "stop"; L.t = 0; K.say(p, L.k === "decent" ? "You're from them. I knew it would be somebody." : "Wait. Wait. How much are they giving you?"); }
    if (L.ph) K.stand(p, me.pos);
    if (L.ph === "stop" && L.t > 3) { L.ph = "ask"; K.say(p, L.k === "decent" ? "I've got two girls. Give me till tonight. We'll be gone." : "I've got it on me. Twice that. And I was never here."); }
  }
  K.TALKS.push({ who: function () { return LIVE && LIVE.ph === "ask" && K.free() && hyp(LIVE.S.ped.pos, P().pos) < 5 ? LIVE.S.ped : null; }, name: function () { return LIVE.S.name; }, set: function () {
    const L = LIVE, p = L.S.ped; if (L.k === "decent") return [
      { id: "small-go", label: "Let him run", fn: function () { K.say(p, "Thank you. God. Thank you."); walks("spared", 2, "He's gone, they say. The whole house. Somebody told him. I've got nothing for you for a while."); } },
      { id: "small-no", label: "Refuse", fn: function () { K.say(p, "Then not in front of them. Please."); L.ph = "told"; CBZ.cityErrand.free(p); } }];
    const n = L.pay * 2; return [
      { id: "small-take", label: "Take " + money(n), fn: function () { CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); K.say(p, "There. All of it. I'm going. I'm gone."); L.st.paid = 1; L.ph = "told"; note("He paid me " + money(n) + "."); CBZ.cityErrand.free(p); L.gone = 0; K.save(); } },
      { id: "small-keep", label: "Refuse", fn: function () { K.say(p, "What are you, then? What do you want?"); L.ph = "told"; CBZ.cityErrand.free(p); } }];
  } });

  CBZ.hitmanJobs.add({ id: "small", order: 99, again: true, from: "Nico",
    call: function () { return TALE[kind()].call.map(function (l) { return { by: "phone", line: l }; }); },
    when: function () { const B = book(); return !!B && B.day !== day() && day() >= (B.rest | 0) && K.hour() >= 7 && K.hour() < 21 && !(P() && P().dead) && !(g.wanted > 0); },
    make: make });

  // he has the money and a minute: past eighty metres, or when he is out of sight for long, he is out of the city; and the letter that comes later
  let acc = 0; if (CBZ.onUpdate) CBZ.onUpdate(46.75, function (dt) {
    if ((acc += dt) < 1 || g.mode !== "city" || g.state !== "playing") return; const d = acc; acc = 0; const L = LIVE, B = book(); if (!B || !P() || !P().pos) return;
    if (L && L.st.paid && !L.S.ped.dead) { L.gone = hyp(L.S.ped.pos, P().pos) > 60 ? (L.gone || 0) + d : 0; if (L.gone > 25) walks("sold", 3, "I hear he paid somebody. I hear it was you. Don't call me."); }
    if (B.back && day() >= B.back && K.hour() > 9) { B.back = 0; K.save(); post("Unknown number", "We're in another state. The girls have a room each. You don't know me. Thank you."); }
  });
  CBZ.hmSmall = { state: function () { const B = book(); return { book: B, live: LIVE ? { k: LIVE.k, ph: LIVE.ph, name: LIVE.S.name, pay: LIVE.pay, friend: !!LIVE.friend, paid: !!LIVE.st.paid } : null }; } };
})();
