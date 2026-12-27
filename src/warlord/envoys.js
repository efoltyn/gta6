/* ============================================================
   warlord/envoys.js — THE OTHER WARLORDS ARE PEOPLE (W.envoys)

   match.js gives them ground, columns and a handshake. territory.js fights
   their war. Neither of them ever said a word. This is who they are when they
   are not a color on the map:

     A TEMPER   wolf, merchant, lion, fox, heir. One each, off the seed. It
                decides what they want from you and how they ask.
     A MEMORY   what you did to them, by day: columns broken, ground taken,
                prisoners shot, sold or walked home, hands shaken and dropped.
     A RIDER    how any of it reaches you. He comes from where his master's
                nearest column is, with a white rag up and two men behind him,
                finds you on the road or at your fire, says it, waits for an
                answer, and rides back with it. You can take his horse.

   And you can walk up to one of them and talk.

   There is one rider at a time and never two in a day. State: S.flags.court.
   What they decide is read off strength, memory and a hash of the day, so the
   same campaign is the same campaign; only the wording is picked by ear.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord;
  if (!W || !W.state) return;
  const S = W.state, clamp = W.clamp;
  const E = W.envoys = {};
  let ctx = null, C = null, X = null, M = null;
  const pick = function (a) { return a[(Math.random() * a.length) | 0]; };
  const title = function (t) { return String(t).toLowerCase().replace(/(^|\s|-)\S/g, function (q) { return q.toUpperCase(); }); };
  // what people call him. The rest of it is for the map.
  const nm = function (w) { return title(String(w.name).split(" ").slice(0, 2).join(" ")); };
  const cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
  const five = function (n) { return Math.max(5, Math.round(n / 5) * 5); };
  const L$ = function () { return W.warlords && W.warlords.list ? W.warlords.list().filter(function (w) { return w && w.alive && !w.peer; }) : []; };
  const cols = function (id) { return W.warlords.columns(id) || []; };
  const nudge = function (n, w) { if (W.events && W.events.nudge) W.events.nudge(n, w); };
  const feel = function (k, o) { if (W.captains) W.captains.feel(k, o); };

  const KIND = ["wolf", "merchant", "lion", "fox", "heir"];
  const START = { wolf: -18, merchant: 6, lion: 6, fox: 12, heir: -8 };
  function F() { let f = S.flags.court; if (!f) f = S.flags.court = { at: {}, last: 0, deal: null, meet: null }; return f; }
  E.temper = function (id) { const w = W.warlords.warlord(id), i = w ? w.idx : 0; return KIND[Math.floor(W.hash01(i * 3 + 1, (S.seed | 0) % 991, 6007) * KIND.length) % KIND.length]; };
  function rec(id) { const f = F(); return f.at[id] || (f.at[id] = { m: START[E.temper(id)], truce: 0, hist: [], cap: [], pris: [], gift: -9, paid: -9 }); }
  function moved(id, d, k) { const r = rec(id); r.m = clamp(r.m + d, -100, 100); if (k) { r.hist.push({ k: k, d: S.day }); if (r.hist.length > 6) r.hist.shift(); } if (W.warlords.restance) W.warlords.restance(id); return r; }
  const recall = function (id, k) { const h = rec(id).hist; for (let i = h.length - 1; i >= 0; i--) if (h[i].k === k) return h[i]; return null; };
  // how much every column of his wants you, or null for match.js's own answer
  E.appetite = function (id) { const r = F().at[id]; if (!r) return null; if (r.truce >= S.day) return 0; return r.m > 40 ? 0.1 : r.m > 12 ? 0.45 : null; };
  E.mood = function (id) { return Math.round(rec(id).m); };
  function his(id) { return cols(id).reduce(function (n, b) { return n + W.bandPower(b); }, 0); }
  function nearest(id) { let b = null, bd = 1e9; cols(id).forEach(function (q) { const d = Math.hypot(q.x - S.you.x, q.z - S.you.z); if (d < bd) { bd = d; b = q; } }); return b ? { b: b, d: bd } : null; }
  function truce(id, days) { rec(id).truce = S.day + days; moved(id, 0); cols(id).forEach(function (b) { if (b.mood === "hunt") b.mood = "roam"; b.cooldown = Math.max(b.cooldown || 0, 20); }); }
  // he turns every column within reach round, and he means it
  function comes(id, reach) { cols(id).forEach(function (b) { if (Math.hypot(b.x - S.you.x, b.z - S.you.z) > (reach || 4200)) return; b.hostile = 1; b.mood = "hunt"; b.think = 6; b.cooldown = 0; b.halted = 0; }); }

  /* ============================================================ WHAT THEY SAY
     The rider says it in his master's words, because he was made to repeat it. */
  const OFFER = {
    wolf: ["He says you bite. He'd rather you bit somebody else."], merchant: ["He says war is expensive and he has done the sum."],
    lion: ["He has watched how you treat men who can't fight back. He offers his hand."], fox: ["He says you two are the only clever men on this island."], heir: ["He says you may stand beside him."],
  };
  const DEMAND = { wolf: "It's his desert. You're walking on it.", merchant: "Call it a road fee. He calls it a road fee.", lion: "He asks once, and politely.", fox: "He's only thinking of your safety.", heir: "His father never asked. He is being generous." };
  const GLAD = { wolf: "He'll laugh. He likes that.", merchant: "He'll write it down. He writes everything down.", lion: "He'll be glad. He won't say so.", fox: "He said you'd say that. He says that about everything.", heir: "He'll tell everyone it was his idea." };
  const ANGRY = { wolf: "He hoped you'd say that.", merchant: "Then he'll have to spend it on rifles instead.", lion: "I'm sorry to hear it. I mean that.", fox: "Oh dear. Oh, dear.", heir: "He's going to break something when I tell him." };
  function greeting(id) {
    const t = E.temper(id), r = rec(id);
    if (recall(id, "shot")) return "You tied my men's hands first. I heard about that.";
    if (recall(id, "broke")) return "The last time you gave me your hand I counted my fingers afterwards.";
    if (recall(id, "home")) return "My men came home. They said you fed them. Sit, if you like.";
    if (recall(id, "beat")) return { wolf: "You've got teeth. I've still got the marks.", merchant: "Do you know what that column cost me?", lion: "It was well fought. I buried forty.", fox: "I let you win that one. Ask anybody.", heir: "You had the sun behind you. Everybody says so." }[t];
    if (recall(id, "lost")) return { wolf: "You run well.", merchant: "You came back. Good. You still owe me for the ammunition.", lion: "I thought you were dead. I'm glad you're not.", fox: "Still walking? Marvelous.", heir: "Come to say sorry?" }[t];
    return { wolf: "You're the one, then. Smaller than I heard.", merchant: "Before you draw anything, let's talk about what it costs.", lion: "You ride at the front. Good.", fox: "At last! I've heard such things about you.", heir: "You may come closer." }[t];
  }

  /* ============================================================ THE RIDER */
  let V = null;
  E.busy = function () { return !!V; };
  function send(w, k, o) {
    const n = nearest(w.id), a0 = n ? Math.atan2(n.b.x - S.you.x, n.b.z - S.you.z) : W.hash01(w.idx, S.day, 3) * 6.28;
    let x = null, z = null; const slow = o && o.walk, R = slow ? 120 : 430;
    for (let i = 0; i < 9 && x == null; i++) { const a = a0 + (i % 2 ? 1 : -1) * (i >> 1) * 0.4, px = S.you.x + Math.sin(a) * R, pz = S.you.z + Math.cos(a) * R; if (W.desert.onLand(px, pz)) { x = px; z = pz; } }
    if (x == null) return false;
    const y = Math.atan2(S.you.x - x, S.you.z - z), like = { warlordId: w.id, faction: "warlord", colour: w.colour, name: w.name, id: "ev" + w.id, men: [] }, L = [];
    for (let i = 0; i < 3; i++) {
      const id = 640000 + w.idx * 40 + i, s = W.makeSoldier(i ? "soldier" : "veteran", i ? "ak47" : "revolver", { id: id });
      like.men.push(s);
      const a = X.man({ key: "ev" + i, s: s, band: like, x: x + Math.cos(y) * (i - 1) * 3.4 - (i ? Math.sin(y) * 5 : 0), z: z - Math.sin(y) * (i - 1) * 3.4 - (i ? Math.cos(y) * 5 : 0), yaw: y, group: "envoy" });
      if (!slow) a.mount = "horse"; L.push(a);
    }
    V = { w: w, k: k, o: o || {}, L: L, t: 0, st: "ride", x: x, z: z, near: 0, extra: [] };
    L.forEach(follow);
    F().last = S.day;
    return true;
  }
  /* He keeps station off your shoulder, at whatever pace you are riding. On a
     horse he comes in at a gallop and brings it down to yours. */
  function follow(a, i) {
    a.face = null;
    X.go(a, a.x, a.z, { pace: a.mount ? 15 : 2.1, near: 0.6, as: i ? null : "rag", track: function (q) {
      const c = S.you.yaw + (C.youAct ? 1.6 : 0.55), r = 3.4 + (i ? 3 : 0), o = i ? (i === 1 ? -1.8 : 1.8) : 0, px = S.you.x + Math.sin(c) * r + Math.cos(c) * o, pz = S.you.z + Math.cos(c) * r - Math.sin(c) * o;
      if (q.mount) q.pace = clamp(Math.hypot(px - q.x, pz - q.z) * 0.55 + C.speed() + 1, 2.2, 15 + C.speed() * 0.4);
      _at.x = px; _at.z = pz; q.to.near = C.speed() > 1 ? 0.3 : 0.9; return _at;
    }, done: function (q) { q.face = Math.atan2(S.you.x - q.x, S.you.z - q.z); } });
  }
  const _at = { x: 0, z: 0 };
  function speak() {
    V.st = "talk"; const v = V, a = v.L[0], P = PLAY[v.k](v.w, v.o, a);
    a.face = Math.atan2(S.you.x - a.x, S.you.z - a.z);
    const rows = P.say.map(function (t, i) { return [a, t, i ? null : a.mount ? null : "talk"]; });
    X.talk(rows, function () {
      if (V !== v) return;
      if (!P.ask) { if (P.end) P.end(); away(); return; }
      v.st = "wait"; v.none = P.none;
      ctx.verbs({ title: nm(v.w).toUpperCase(), options: P.ask.filter(Boolean).map(function (q) { return { label: q.label, note: q.note || "", kind: q.kind || "", disabled: !!q.off, on: function () { if (V !== v) return; v.st = "told"; q.on(); if (v.st === "told") M.after(q.wait || 2.6, function () { if (V === v) away(); }); } }; }) });
    });
  }
  function reply(text, act) { const a = V.L[0]; if (act && !a.mount) X.act(a, act); X.say(a, text, { important: true }); }
  function away() {
    if (!V) return; const v = V; V = null;
    v.L.forEach(function (a, i) { a.face = null; if (a.out) return; X.go(a, v.x + i * 2, v.z, { pace: a.mount ? 12 : 1.9, near: 4, as: null, done: function (q) { X.gone(q); } }); });
    v.extra.forEach(function (a, i) { if (a.out || a.stay) return; X.go(a, v.x + i, v.z + 3, { pace: 1.8, near: 4, as: "bound", done: function (q) { X.gone(q); } }); });
  }
  /* His horse, then. All three of them, and it is a long way. */
  const FOOT = function (w) { return { label: "SEND HIM BACK ON FOOT", kind: "bad", on: function () {
    V.L.forEach(function (a) { a.mount = null; }); if (W.mounts && W.mounts.stableAdd) { W.mounts.stableAdd("horse", V.L.length); if (W.mounts.mountAll) W.mounts.mountAll(); }
    reply("It's forty miles.", "plead"); S.fame += 8; nudge(8, "they have been waiting for you to do that"); moved(w.id, -34, "insult"); comes(w.id);
  } }; };

  const PLAY = {
    ally: function (w) {
      const id = w.id;
      return { say: [nm(w) + " sends me.", OFFER[E.temper(id)][0], "If you agree, his men and yours walk past each other."], none: function () { W.warlords.refuse(id, "you"); }, ask: [
        { label: "TAKE HIS HAND", kind: "good", on: function () { W.warlords.accept(id, "you"); moved(id, 18, "hand"); reply(GLAD[E.temper(id)], "bow"); } },
        { label: "NO", on: function () { W.warlords.refuse(id, "you"); moved(id, -8); reply(ANGRY[E.temper(id)]); } }, FOOT(w)] };
    },
    tribute: function (w, o) {
      const id = w.id, t = E.temper(id), g = o.g, half = five(g / 2);
      const no = function () { moved(id, -12, "refused"); S.fame += 5; nudge(6, "you said no to his face"); comes(id); reply(ANGRY[t]); };
      return { say: [nm(w) + " has been counting your fires.", DEMAND[t], "$" + g + ", and eight days of quiet."], none: no, ask: [
        { label: "PAY", note: "$" + g, off: S.gold < g, on: function () { if (!W.pay(g)) return; X.snd("coins", S.you.x, S.you.z); truce(id, 8); moved(id, 6, "paid"); nudge(-6, "you paid another warlord"); S.fame = Math.max(0, S.fame - 5); reply(GLAD[t], "bow"); } },
        { label: "HALF", note: "$" + half, off: S.gold < half, on: function () { if (W.yourPower() > his(id) * 0.55 || t === "merchant" || W.hash01(S.day, w.idx, 71) < 0.35) { if (!W.pay(half)) return; X.snd("coins", S.you.x, S.you.z); truce(id, 5); moved(id, 2, "paid"); reply("Half. He bet me a boot you'd say half. Five days, then."); } else { reply("He told me what to say if you said that. It isn't polite."); moved(id, -14, "refused"); comes(id); } } },
        { label: "NO", kind: "hot", on: no }, FOOT(w)] };
    },
    joint: function (w, o) {
      const id = w.id, y = W.warlords.warlord(o.at), n = nearest(o.at), g = o.g;
      return { say: [nm(w) + " and you have something in common.", nm(y) + ". " + (n ? cap(M.bearing(n.b.x - S.you.x, n.b.z - S.you.z)) + " of here, with " + M.count(n.b.men.length) + "." : "Wherever he is."), "Break one column of his inside six days and there's $" + g + "."], ask: [
        { label: "AGREED", note: "$" + g, kind: "hot", on: function () { F().deal = { from: id, at: o.at, g: g, until: S.day + 6 }; moved(id, 6); reply(GLAD[E.temper(id)], "bow"); } },
        { label: "HIS QUARREL, NOT MINE", on: function () { moved(id, -4); reply("He thought you might say that."); } }] };
    },
    paid: function (w, o) { return { say: ["We heard. Everybody heard.", "$" + o.g + ". He counted it twice, so I didn't."], end: function () { W.earn(o.g); X.snd("coins", S.you.x, S.you.z); moved(w.id, 14, "kept"); nudge(2, "he paid what he said"); } }; },
    late: function (w) { return { say: ["Six days, he said. It has been more than six days.", "He isn't angry. He just writes things down."], end: function () { moved(w.id, -12, "late"); } }; },
    mine: function (w) {
      const id = w.id, r = rec(id), n = r.cap.length, g = five(r.cap.reduce(function (q, s) { return q + W.tier(s.tier).hire * 0.8 + 12; }, 0)), t = E.temper(id);
      // they are standing behind him with their hands tied
      const turn = function () { r.cap.length = 0; nudge(-8, "you left them with him"); feel("left"); const s = V.extra[0]; if (s) X.say(s, "Captain? Captain!", { important: true }); };
      return { say: [n === 1 ? "He found one of yours breathing." : "He found " + M.count(n) + " of yours breathing.", t === "lion" ? "He would have sent them for nothing. He has a doctor to pay." : "$" + g + " and you can have " + (n === 1 ? "him" : "them") + " back."], none: turn, ask: [
        { label: "PAY FOR " + (n === 1 ? "HIM" : "THEM"), note: "$" + g, kind: "hot", off: S.gold < g, on: function () { if (!W.pay(g)) return; X.snd("coins", S.you.x, S.you.z); const L = r.cap.splice(0, r.cap.length), ex = V.extra; L.forEach(function (s, i) { back(s, ex[i], id, i); }); moved(id, 6); nudge(9, "you bought your men back"); feel("saved", { k: 2 }); reply("Nice doing business.", "bow"); } },
        { label: "WE DON'T BUY MEN", kind: "bad", on: turn }] };
    },
    yours: function (w) {
      const id = w.id, r = rec(id), P = S.prisoners.filter(function (s) { return r.pris.indexOf(s.id) >= 0; }), n = P.length, g = five(P.reduce(function (q, s) { return q + W.tier(s.tier).hire * (E.temper(id) === "merchant" ? 1.1 : 0.75) + 10; }, 0));
      const go = function () { r.pris = []; S.prisoners = S.prisoners.filter(function (s) { return P.indexOf(s) < 0; }); P.slice(0, 9).forEach(function (s, i) { const y = S.you.yaw + 2.4, a = X.man({ key: "pz" + s.id, s: s, x: S.you.x + Math.sin(y) * (5 + i), z: S.you.z + Math.cos(y) * (5 + i), yaw: y, group: "envoy" }); a.wait = i * 0.4; if (V) V.extra.push(a); }); };
      return { say: [nm(w) + " says you have " + M.count(n) + " of his.", E.temper(id) === "lion" ? "One of them is his sister's son. He told me not to tell you that." : "He'd like " + (n === 1 ? "him" : "them") + " back. $" + g + "."], ask: [
        { label: "SELL " + (n === 1 ? "HIM" : "THEM"), note: "$" + g, on: function () { W.earn(g); X.snd("coins", S.you.x, S.you.z); go(); moved(id, 12, "sold"); reply("On your feet. We're going home."); } },
        { label: "TAKE " + (n === 1 ? "HIM" : "THEM") + ". NO CHARGE", kind: "hot", on: function () { go(); moved(id, 36, "home"); S.fame += 5; feel("freed"); reply("No charge? He'll make me say it again.", "bow"); } },
        { label: "THEY STAY", kind: "bad", on: function () { moved(id, -14, "kept"); reply(ANGRY[E.temper(id)]); } }] };
    },
    gift: function (w) { const id = w.id; return { say: [nm(w) + " says his stable is too full.", "It isn't. He's just like that. This one's yours."], end: function () { rec(id).gift = S.day; if (W.mounts && W.mounts.stableAdd) { W.mounts.stableAdd("horse", 1); if (W.mounts.mountAll) W.mounts.mountAll(); } nudge(3, "a warlord sent you a horse"); X.snd("camel", S.you.x, S.you.z); } }; },
    taunt: function (w) {
      const id = w.id, t = E.temper(id), beat = recall(id, "beat");
      return { say: [beat ? "He says you won because of the wind." : t === "wolf" ? "He says he's seen bigger columns at a funeral." : "He says you should ride at the back, where it's safe.", "I'm only the rider."], ask: [
        { label: "LAUGH", on: function () { nudge(3, "you laughed at him"); moved(id, -4); reply("I'll leave that part out."); } },
        { label: "I'LL BE HERE AT NOON", note: "tomorrow", kind: "hot", on: function () { F().meet = { id: id, d: S.day + 1, x: S.you.x, z: S.you.z }; nudge(5, "you named the place"); reply("Here. Noon. I'll tell him to bring water."); } },
        { label: "TELL HIM TO COME NOW", kind: "bad", on: function () { moved(id, -12, "insult"); comes(id, 6000); reply(ANGRY[t]); } }] };
    },
    count: function (w) {
      const id = w.id, n = S.army.length;
      return { say: ["Dates, from " + nm(w) + ". For his good friend.", "How many rifles is that, altogether? Only so he knows how much bread to send."], ask: [
        { label: "TELL HIM " + n, on: function () { rec(id).turn = S.day + 1; reply("As few as that. Well. Well, well.", "bow"); const c = W.captains && W.captains.list()[0]; if (c) M.after(4, function () { W.captains.voice(c.s, "Why did he want to know that?"); }); } },
        { label: "TELL HIM " + (n * 2 + 7), kind: "hot", on: function () { rec(id).turn = 0; rec(id).fooled = S.day; reply("Oh. Oh, that is a lot of bread."); } },
        { label: "THANK HIM FOR THE DATES", on: function () { rec(id).turn = W.hash01(S.day, w.idx, 5) < 0.5 ? S.day + 2 : 0; reply("You're very welcome. I'll just have a look round on my way out."); } }] };
    },
  };
  // a man you had already counted
  function back(s, a, id, i) {
    s.wounded = true; s.hp = Math.max(1, Math.round((s.maxHp || 60) * 0.3)); W.addSoldier(s); S.stats.lost = Math.max(0, (S.stats.lost || 0) - 1);
    const ev = S.flags.ev; if (ev && ev.fallen) ev.fallen = ev.fallen.filter(function (q) { return q.name !== s.name; }); if (ev && ev.base) ev.base[s.id] = 0.95;
    if (!a || a.out) return; a.stay = 1; C.away[s.id] = 1;
    const n = X.man({ key: "a" + s.id, s: s, x: a.x, z: a.z, yaw: a.yaw, group: "fetch" }); X.gone(a);
    M.after(1.2 + i * 2.4, function () { if (!n.out && W.camp) W.camp.release(n); if (i < 3) X.say(n, ["I knew it. I told them you'd pay.", "Is there any soup?", "They took my boots. I want that written down."][i]); });
  }

  /* ============================================================ YOUR RIDER
     You sent for a man's hand off the map, so one of yours goes and asks him.
     He is gone from the column until the answer is known, and he brings it. */
  let mine = null, facing = 0;
  function rideOut(id) {
    const w = W.warlords.warlord(id); if (!w || w.peer || facing) return;
    const a = M.detail(1)[0]; if (!a) return;
    const n = nearest(id), y = n ? Math.atan2(n.b.x - S.you.x, n.b.z - S.you.z) : S.you.yaw;
    a.mount = "horse"; a.hold = "errand"; mine = { id: id, a: a, y: y };
    X.say(a, pick(["If I'm not back by morning, he said no.", "What if he shoots the rider? Never mind. I'm going.", "Tie something white on me. Somebody."]), { important: true });
    X.go(a, S.you.x + Math.sin(y) * 460, S.you.z + Math.cos(y) * 460, { pace: 11, near: 5, as: "rag", done: function () { a.hidden = true; } });
  }
  function rideBack(id, yes) {
    if (!mine || mine.id !== id) return; const q = mine, a = q.a, w = W.warlords.warlord(id), t = E.temper(id); mine = null;
    const text = yes ? [nm(w) + " says yes.", { wolf: "He hit me on the back so hard I dropped the rag.", merchant: "He made me sign something. I can't write.", lion: "He gave me his own water.", fox: "He asked how many of us there are. I said lots.", heir: "He made me wait four hours, and then he said yes." }[t]] : [nm(w) + " says no.", { wolf: "He laughed the whole time.", merchant: "He showed me the sum. We're a small number.", lion: "He was decent about it.", fox: "He said it so nicely I was a mile off before I noticed.", heir: "He didn't even get up."}[t]];
    if (a.out) { M.voice(text[0]); return; }
    a.hidden = false; X.free(a);
    if (Math.hypot(a.x - S.you.x, a.z - S.you.z) > 520) { a.x = S.you.x + Math.sin(q.y) * 430; a.z = S.you.z + Math.cos(q.y) * 430; }
    a.told = 0; follow(a, 0); const d = a.done; a.done = function (z) { d(z); X.talk([[a, text[0]], [a, text[1]]], function () { a.face = null; a.mount = null; a.hold = null; if (!a.out && W.camp) W.camp.release(a); }); };
  }

  /* ============================================================ WHO WANTS WHAT TODAY
     Asked when you are stopped or at a walk, by daylight or round the evening
     fire, and only until somebody is found. */
  function idea() {
    const f = F(), L = L$(), pay = W.payroll ? W.payroll() : 30, you = W.yourPower(), d = f.deal;
    if (d && d.done) { const w = W.warlords.warlord(d.from); f.deal = null; if (w && w.alive) return [w, "paid", { g: d.g }]; }
    if (d && S.day > d.until) { const w = W.warlords.warlord(d.from); f.deal = null; if (w && w.alive) return [w, "late", {}]; }
    for (let i = 0; i < L.length; i++) { const r = rec(L[i].id); if (r.cap.length && S.day > r.capDay) return [L[i], "mine", { walk: 1 }]; }
    for (let i = 0; i < L.length; i++) { const r = rec(L[i].id); if (r.pris.length && S.day > r.prisDay) { if (S.prisoners.some(function (s) { return r.pris.indexOf(s.id) >= 0; })) return [L[i], "yours", { walk: 1 }]; r.pris = []; } }
    if (f.asked) { const w = W.warlords.warlord(f.asked); f.asked = null; if (w && w.alive && W.warlords.waiting && W.warlords.waiting(w.id, "you")) return [w, "ally", {}]; }
    // the rest are ideas a man has about somebody he can see
    const near = L.map(function (w) { const n = nearest(w.id); return n && n.d < 5200 ? { w: w, d: n.d, t: E.temper(w.id), r: rec(w.id), p: his(w.id) } : null; }).filter(Boolean).sort(function (a, b) { return a.d - b.d; });
    for (let i = 0; i < near.length; i++) {
      const q = near[i], ally = W.warlords.allied("you", q.w.id), h = W.hash01(q.w.idx, S.day, 233);
      if (ally && q.t === "fox" && you < q.p * 0.7 && S.army.length > 3 && !(q.r.fooled && S.day - q.r.fooled < 8) && !q.r.turn && h < 0.6) return [q.w, "count", {}];
      if ((ally || q.r.m > 42) && (q.t === "lion" || q.t === "merchant") && S.day - q.r.gift > 9 && h < 0.35) return [q.w, "gift", {}];
      if (ally || q.r.truce >= S.day) continue;
      if ((q.t === "merchant" || q.t === "fox" || q.r.m > 15) && !f.deal && S.army.length > 9 && h < 0.4) { const y = near.find(function (o) { return o !== q && !W.warlords.allied("you", o.w.id) && !W.warlords.allied(q.w.id, o.w.id) && o.p < you * 2; }); if (y) return [q.w, "joint", { at: y.w.id, g: five(pay * 2.4 + 60 + S.army.length * 5) }]; }
      if ((q.t === "wolf" || q.t === "merchant" || q.t === "heir") && S.army.length > 7 && q.p > you * 1.15 && S.day - q.r.paid > 9 && h < 0.55) { q.r.paid = S.day; return [q.w, "tribute", { g: five(pay * 3 + S.army.length * 6) }]; }
      if ((q.t === "heir" || q.t === "wolf") && q.r.m < -14 && S.fame > 12 && !f.meet && h < 0.5) return [q.w, "taunt", {}];
    }
    return null;
  }
  E.offered = function (id) { F().asked = id; };           // match.js: his hand is out, and somebody has to carry the news

  let thinkT = 5;
  function step(dt) {
    const g = Math.min(0.5, dt * (W.clock ? W.clock.scale() : 1)), f = F();
    if (V) {
      const v = V, a = v.L[0]; v.t += g;
      if (a.out) { V = null; return; }
      const d = Math.hypot(a.x - S.you.x, a.z - S.you.z);
      if (!v.told && d < 330) { v.told = 1; M.voice("Riders, white rag. " + nm(v.w) + "'s."); }
      if (v.st === "ride" || v.st === "talk") v.L.forEach(function (q, i) { if (!q.out && !q.to && Math.hypot(q.x - S.you.x, q.z - S.you.z) > (i ? 11 : 7)) follow(q, i); });
      if (v.st === "ride") { v.near = d < 6.5 ? v.near + g : 0; if (v.near > 0.9 && !(ctx.verbsOpen && ctx.verbsOpen()) && !(W.captains && W.captains.busy())) speak(); else if (v.t > 130) away(); }
      else if (v.st === "wait") { if (d > 26) { if (ctx.verbsOpen()) ctx.closeVerbs(); } if (!ctx.verbsOpen()) { v.st = "gone"; if (v.none) v.none(); X.say(a, "I'll tell him you were busy."); away(); } }
      return;
    }
    if (P) { stepParley(g); return; }
    if (f.meet) appointment(f.meet);
    if ((thinkT -= g) > 0) return; thinkT = 4;
    if (f.last === S.day || S.hour < 7.5 || S.hour > 21.4 || (S.hour > 19.5 && !(W.camp && W.camp.on())) || (ctx.verbsOpen && ctx.verbsOpen()) || (W.captains && W.captains.busy()) || (W.air && W.air.storm() > 0.25) || (W.outpost && W.outpost.current && W.outpost.current())) return;
    for (let i = 0; i < S.bands.length; i++) if (S.bands[i].mood === "hunt" && Math.hypot(S.bands[i].x - S.you.x, S.bands[i].z - S.you.z) < 900) return;
    if (S.day < 2 || W.hash01(S.day, Math.floor(S.hour), 91) > 0.4) return;
    const q = idea(); if (!q) return;
    if (q[2].walk && C.speed() > 1) return;                     // men on foot only find you when you have stopped
    if (send(q[0], q[1], q[2]) && q[1] === "mine") captives(rec(q[0].id).cap);
  }
  function captives(L) { L.slice(0, 6).forEach(function (s, i) { const a = X.man({ key: "cp" + s.id, s: s, x: V.x + 2 + i, z: V.z + 4, yaw: 0, group: "envoy" }); V.extra.push(a); X.go(a, a.x, a.z, { pace: 2.1, near: 0.8, as: "bound", then: "bound", track: function () { const q = V && V.L[1] || S.you, y = q.yaw || 0; return { x: q.x - Math.sin(y) * (1.6 + i * 0.9), z: q.z - Math.cos(y) * (1.6 + i * 0.9) }; } }); }); }
  /* NOON, HERE. He keeps it. If you are not there, that gets about as well. */
  function appointment(m) {
    if (S.day < m.d) return;
    const w = W.warlords.warlord(m.id); if (!w || !w.alive) { F().meet = null; return; }
    if (S.day > m.d || S.hour > 13) { F().meet = null; if (!m.on) return; if (Math.hypot(S.you.x - m.x, S.you.z - m.z) > 900) { S.fame = Math.max(0, S.fame - 10); nudge(-7, "you named the place and were not in it"); M.voice("It's past noon. He'll be standing there telling everyone."); moved(m.id, 4, "absent"); } return; }
    if (S.hour < 10.2 || m.on) return;
    m.on = 1; const n = nearest(m.id); if (!n) return;
    const b = n.b; if (n.d > 1900) { const a = Math.atan2(b.x - m.x, b.z - m.z); for (let i = 0; i < 8; i++) { const y = a + (i % 2 ? 1 : -1) * (i >> 1) * 0.4, x = m.x + Math.sin(y) * 1500, z = m.z + Math.cos(y) * 1500; if (W.desert.onLand(x, z)) { b.x = x; b.z = z; break; } } }
    b.hostile = 1; b.goal = { x: m.x, z: m.z, why: "" }; b.mood = "hunt"; b.think = 60; b.cooldown = 0; b.halted = 0;
  }

  /* ============================================================ FACE TO FACE */
  let P = null;
  function lord(w) { const s = W.makeSoldier("veteran", "revolver", { id: 650000 + w.idx }); s.name = nm(w); s.armour = "plate"; return s; }
  function verbs(b) {
    if (!b.warlordId || b.peer || !W.warlords) return null;
    const w = W.warlords.warlord(b.warlordId); if (!w || !w.alive || b.parley === S.day) return null;
    return [{ label: "TALK TO HIM", on: function () { parley(b, w); } }];
  }
  function parley(b, w) {
    b.parley = S.day; b.held = true; C.stop();
    const y = Math.atan2(b.x - S.you.x, b.z - S.you.z), d = Math.min(15, Math.hypot(b.x - S.you.x, b.z - S.you.z) * 0.7), L = [X.man({ key: "lord" + w.id, s: lord(w), band: b, x: S.you.x + Math.sin(y) * d, z: S.you.z + Math.cos(y) * d, yaw: y + Math.PI, group: "envoy" })];
    for (let i = 0; i < 2; i++) L.push(X.man({ key: "lg" + i, s: b.men[i] || b.men[0], band: b, x: L[0].x + Math.sin(y) * 2 + (i ? 1.6 : -1.6), z: L[0].z + Math.cos(y) * 2, yaw: y + Math.PI, group: "envoy", act: "guard" }));
    P = { b: b, w: w, L: L, y: y, t: 0, open: 0 };
    L.forEach(function (a, i) { const r = i ? 3.8 : 1.9, o = i ? (i === 1 ? -1.3 : 1.3) : 0; X.go(a, S.you.x + Math.sin(y) * r + Math.cos(y) * o, S.you.z + Math.cos(y) * r - Math.sin(y) * o, { yaw: y + Math.PI, pace: 1.5, as: i ? "guard" : null, then: i ? "guard" : "hip", done: function () { if (i || !P) return; X.talk([[a, greeting(w.id), "talk"]], table); } }); });
  }
  function table() {
    if (!P) return;
    const w = P.w, id = w.id, r = rec(id), t = E.temper(id), a = P.L[0], you = W.yourPower(), him = his(id), ally = W.warlords.allied("you", id), g = five((W.payroll ? W.payroll() : 30) * 1.6 + 40 + S.army.length * 3);
    const line = function (text, act, then) { P.open = 0; X.talk([[a, text, act || "talk"]], then || table); }, out = function () { close(); };
    P.open = 1;
    ctx.verbs({ title: nm(w).toUpperCase(), options: [
      ally ? null : { label: "GIVE ME YOUR HAND", on: function () {
        const yes = !w.grudge && W.warlords.betrayals() < 2 && you > him * (t === "lion" ? 0.3 : 0.5) && r.m > (t === "wolf" ? 5 : t === "heir" ? 20 : -6);
        if (!yes) return line(w.grudge ? "I gave it to you once." : you < him * 0.5 ? { wolf: "To hold? You couldn't lift it.", merchant: "Come back when you have something to put in it.", lion: "You're brave to ask. Not yet.", fox: "I'd love to! Next year.", heir: "Do you know who I am?" }[t] : "No. Not after what I've heard.", "listen");
        facing = 1; const shook = W.warlords.offer("you", id) && W.warlords.accept("you", id); facing = 0; if (!shook) return line("Your man already asked. I'm thinking.", "listen"); moved(id, 16, "hand"); line({ wolf: "Ha! All right. Try to keep up.", merchant: "Good. Cheaper for everybody.", lion: "Then it's done. I don't do it twice.", fox: "Friends! I'll send dates.", heir: "Very well. I accept you." }[t], "bow", out);
      } },
      r.truce >= S.day || ally ? null : { label: "EIGHT DAYS OF PEACE", note: "$" + g, disabled: S.gold < g, on: function () { if (r.m < -55 || w.grudge) return line("There isn't enough money.", "listen"); if (!W.pay(g)) return; X.snd("coins", a.x, a.z); truce(id, 8); moved(id, 5, "paid"); line({ wolf: "Eight. I'll be counting.", merchant: "A pleasure. Truly.", lion: "You have my word, and it's worth more than that.", fox: "Eight whole days!", heir: "You see? It's easy to be polite." }[t], "bow"); } },
      { label: "WHO SHOULD I FEAR", on: function () { const L = L$().filter(function (q) { return q.id !== id; }).sort(function (p, q) { return his(q.id) - his(p.id); }), q = L[t === "fox" ? 1 : 0] || L[0]; if (!q) return line("Nobody left. Me."); const n = nearest(q.id), T = E.temper(q.id); line(nm(q) + ". " + { wolf: "He bites first.", merchant: "He'll buy your men out from under you.", lion: "He keeps his word. That's worse, sometimes.", fox: "Never tell him how many you are.", heir: "He wants somebody to be proud of him." }[T] + (n ? " " + cap(M.bearing(n.b.x - S.you.x, n.b.z - S.you.z)) + "." : ""), "point"); } },
      { label: "INSULT HIM", kind: "bad", on: function () { const b = P.b; P.open = 0; moved(id, -30, "insult"); S.fame += 3; nudge(4, "you said it to his face"); if (ally) W.warlords.breakAlly("you", id); X.act(a, "stung"); M.after(1.2, function () { if (!a.out) { X.act(a, "scold"); X.say(a, ANGRY[t] === ANGRY.lion ? "Get to your men. I'll wait until you're there." : "Rifles!", { important: true }); } }); M.after(3.2, function () { close(); if (S.bands.indexOf(b) >= 0) { b.hostile = 1; b.mood = "hunt"; b.think = 8; b.cooldown = 3; } }); } },
      { label: "GO WELL", on: function () { X.say(a, r.m > 10 ? "And you." : "Mm."); out(); } },
    ].filter(Boolean) });
  }
  function close() { if (!P) return; const p = P; P = null; p.b.held = false; if (p.b.mood !== "hunt") { p.b.cooldown = Math.max(p.b.cooldown || 0, 14); p.b._brokeOff = true; p.b.pause = 2; } p.L.forEach(function (a) { if (!a.out) X.go(a, p.b.x, p.b.z, { pace: 1.9, near: 3, done: function (q) { X.gone(q); } }); }); }
  function stepParley(dt) {
    P.t += dt; const a = P.L[0];
    if (S.bands.indexOf(P.b) < 0) { P.L.forEach(X.gone); P = null; return; }
    if (Math.hypot(a.x - S.you.x, a.z - S.you.z) > 26) { if (P.open && ctx.verbsOpen()) ctx.closeVerbs(); close(); return; }
    if (P.open && !ctx.verbsOpen()) close();
  }

  E.audit = function () { return { rider: V ? { from: V.w.name, k: V.k, st: V.st, t: Math.round(V.t) } : null, parley: P ? P.w.name : null, court: L$().map(function (w) { const r = rec(w.id); return nm(w) + " " + E.temper(w.id) + " " + Math.round(r.m) + (r.truce >= S.day ? " truce" + r.truce : ""); }), deal: F().deal, meet: F().meet }; };

  W.module("envoys", Object.assign(E, {
    needs: ["campaign", "cast", "march", "camp", "army", "events", "captains", "warlords"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast; M = W.march;
      C.extras.push(step);
      if (W.army && W.army.extra) W.army.extra.push(verbs);
      W.on("dawn", function () {
        const f = F();
        for (const id in f.at) {
          const r = f.at[id]; r.m = r.m * 0.97; if (r.truce && r.truce < S.day) { r.truce = 0; if (W.warlords.restance) W.warlords.restance(id); }
          // the fox did his sum. You find out when his column does not stop.
          if (r.turn && S.day >= r.turn) { r.turn = 0; const w = W.warlords.warlord(id); if (w && w.alive && W.warlords.allied("you", id)) { W.warlords.breakAlly(id, "you"); moved(id, -20, "turned"); comes(id, 7000); feel("broke", { k: 0.3, quiet: true }); } }
        }
      });
      W.on("battle:end", function (r) {
        const b = r && r.band, id = b && b.warlordId; if (!id || !W.warlords.warlord(id)) return;
        const q = rec(id), f = F(), t = E.temper(id);
        if (r.outcome === "won") {
          moved(id, { wolf: -8, merchant: -18, lion: -6, fox: -14, heir: -24 }[t], "beat");
          q.pris = (r.theirSurvivors || []).map(function (s) { return s.id; }); q.prisDay = S.day; f.fought = id;
          if (f.deal && f.deal.at === id) f.deal.done = 1;
          if (W.warlords.allied("you", id)) W.warlords.breakAlly("you", id);
        } else {
          moved(id, 4, "lost");
          // some of the ones you counted dead were only down
          const D = r.yourDead || [], n = Math.min(5, Math.ceil(D.length * 0.3)); q.cap = [];
          for (let i = 0; i < D.length && q.cap.length < n; i++) if (W.hash01(D[i].id, S.day, 17) < 0.45) q.cap.push(D[i]);
          q.capDay = S.day;
          if (q.cap.length && S.flags.cap) { const L = S.flags.cap.dead; for (let i = L.length - 1; i >= 0; i--) if (q.cap.some(function (s) { return s.id === L[i].id; })) L.splice(i, 1); }
        }
      });
      W.on("territory:claim", function (e) { if (e && e.to === "you" && e.from && W.warlords.warlord(e.from)) moved(e.from, -14, "took"); });
      W.on("warlords:break", function (e) { if (e && e.a === "you" && W.warlords.warlord(e.b)) { moved(e.b, -45, "broke"); L$().forEach(function (w) { if (E.temper(w.id) === "lion") moved(w.id, -12); }); } });
      W.on("warlords:offer", function (e) { if (e && e.from === "you") rideOut(e.to); });
      W.on("warlords:refuse", function (e) { if (e) rideBack(e.b, false); });
      W.on("warlords:ally", function (e) { if (e && e.a === "you") rideBack(e.b, true); else if (e && e.b === "you") rideBack(e.a, true); });
      let shot = null;
      ctx.micro.onFrame(function () { const n = (S.stats && S.stats.executed) || 0; if (shot != null && n > shot && F().fought) { moved(F().fought, -16 * Math.min(3, n - shot), "shot"); L$().forEach(function (w) { if (E.temper(w.id) === "lion") moved(w.id, -4); }); } shot = n; }, { order: 11, id: "warlord-envoys" });
      const wipe = function () { V = null; P = null; mine = null; shot = null; };
      W.on("newgame", wipe); W.on("loaded", wipe);
      W.on("phase:leave:campaign", function () { if (V && V.st === "wait" && V.none) V.none(); if (P) P.b.held = false; V = null; P = null; X.drop("envoy"); });
    },
  }));
})();
