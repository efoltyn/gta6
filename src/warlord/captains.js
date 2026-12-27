/* ============================================================
   warlord/captains.js — THE MEN WHO SPEAK FOR THE OTHERS (W.captains)

   A loyalty number told you the army's mood and a full screen card told you
   when it had run out. Between the two there was nobody. These are the somebody:
   up to four of your own soldiers, with their own rifles and their own names,
   raised from the ranks in front of the rest, each with

     A TEMPER     hard, careful, greedy, proud or kind. It decides what he makes
                  of the thing you just did, and what he comes to ask you for.
     A MEMORY     the last few things that moved him, good and bad, by name.
     A PROMISE    what you told him, and the day it is due.
     AN ENEMY     the man you passed over for him, or the man he cannot stand.

   HOW YOU MEET THEM. They stand round the map in front of your tent and say
   what they think of tomorrow. They walk over to where you are sitting and ask
   for a word. If you promise, they remember the day. If you keep it they will
   carry you off a field. If you do not, one of them packs his men and goes, and
   you can stand in his road or not; or he slips out past the watch in the
   middle of the night to talk to somebody who pays better, and if you happen to
   be awake you can follow him.

   And the dead get graves. They stay where they were dug.

   Everything here is a scene with bodies in it (cast.js, camp.js) and one rail
   of answers (ctx.verbs). State is S.flags.cap.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const S = W.state, TAU = Math.PI * 2, clamp = W.clamp;
  const Q = W.captains = {};
  let ctx = null, C = null, X = null, M = null, K = null;
  const pick = function (a) { return a[(Math.random() * a.length) | 0]; };
  const clock = function () { return S.day * 24 + (S.hour < 6 ? S.hour + 24 : S.hour); };
  const gy = function (x, z) { const D = W.desert; return D.renderHeightAt ? D.renderHeightAt(x, z) : D.heightAt(x, z); };
  const first = function (s) { return String(s.name || "").split(" ")[0]; };

  function F() {
    let f = S.flags.cap;
    if (!f) f = S.flags.cap = { list: [], dead: [], gone: [], graves: [], last: null, quarrel: 0, step: 0 };
    return f;
  }
  const soldier = function (id) { for (let i = 0; i < S.army.length; i++) if (S.army[i].id === id) return S.army[i]; return null; };
  function rows() {
    const f = F(), out = [];
    for (let i = f.list.length - 1; i >= 0; i--) { const s = soldier(f.list[i].id); if (!s) { lostOne(f.list[i]); f.list.splice(i, 1); } }
    for (let i = 0; i < f.list.length; i++) out.push(f.list[i]);
    return out;
  }
  function lostOne(c) { F().list.forEach(function (o) { if (o.foe === c.id) o.foe = null; }); }
  Q.list = function () { return rows().map(function (c) { const s = soldier(c.id); return { s: s, temper: c.t, loyalty: Math.round(c.l), promise: c.p, foe: c.foe, why: c.why.slice() }; }); };
  Q.is = function (s) { return !!(s && s.captain); };

  /* ============================================================ TEMPERS
     What each kind of man makes of each kind of day, and how he says so. */
  const T = ["hard", "careful", "greedy", "proud", "kind"];
  const FEEL = {
    won:      { hard: 8, careful: 4, greedy: 5, proud: 6, kind: 2 },
    dear:     { hard: 3, careful: -6, greedy: 0, proud: 2, kind: -7 },
    lost:     { hard: -7, careful: -8, greedy: -8, proud: -9, kind: -5 },
    ran:      { hard: -12, careful: 3, greedy: -2, proud: -12, kind: 2 },
    executed: { hard: 2, careful: -2, greedy: 0, proud: -3, kind: -14 },
    freed:    { hard: -4, careful: 0, greedy: -6, proud: 1, kind: 9 },
    left:     { hard: -1, careful: -4, greedy: 0, proud: -2, kind: -6 },
    saved:    { hard: 1, careful: 2, greedy: 0, proud: 1, kind: 5 },
    dry:      { hard: -3, careful: -8, greedy: -4, proud: -3, kind: -6 },
    unpaid:   { hard: -5, careful: -5, greedy: -17, proud: -7, kind: -3 },
    paid:     { hard: 0.6, careful: 0.6, greedy: 1.6, proud: 0.6, kind: 0.5 },
    slept:    { hard: 0.4, careful: 2.4, greedy: 0.6, proud: 0.6, kind: 1.4 },
    tired:    { hard: -1.5, careful: -5, greedy: -2.5, proud: -2, kind: -4 },
    took:     { hard: 4, careful: 2, greedy: 5, proud: 6, kind: 1 },
    gave:     { hard: -5, careful: -1, greedy: -5, proud: -7, kind: -1 },
    ally:     { hard: -4, careful: 5, greedy: 2, proud: -2, kind: 4 },
    broke:    { hard: 1, careful: -5, greedy: 0, proud: -9, kind: -6 },
    robbed:   { hard: 1, careful: -2, greedy: 7, proud: -5, kind: -9 },
    guarded:  { hard: -1, careful: 3, greedy: 3, proud: 2, kind: 5 },
  };
  // [he liked it, he did not]
  const SAID = {
    won: { hard: "That is how it is done.", careful: "It worked. Count the magazines.", greedy: "Did you see what they were carrying?", proud: "They will tell their sons about today.", kind: "It is over, then. Good." },
    dear: { careful: "Too many. We can't win like that twice.", kind: "I had to close four men's eyes today.", hard: "It cost. It should cost." },
    lost: { hard: "I have never walked backwards so far.", careful: "I said the numbers were wrong. I said it.", greedy: "They have our rifles now.", proud: "Do not ask me to talk about it.", kind: "Let me see to the ones we have." },
    ran: { hard: "We ran. Say the word. We ran.", proud: "My father will hear about this.", careful: "Better a story than a grave.", kind: "Nobody died who did not have to." },
    executed: { kind: "Their hands were tied. Their hands were tied.", hard: "Fewer to feed.", proud: "That was not soldiering.", careful: "The next lot won't surrender. Think about that." },
    freed: { kind: "That was well done. I mean it.", greedy: "Each of those was forty dollars walking away.", hard: "We will meet them again. With rifles." },
    left: { kind: "We left a man back there.", careful: "One down in the sand. The rest are counting.", proud: "He was calling for you." },
    dry: { careful: "I asked about the water this morning.", kind: "They are giving theirs to the hurt.", greedy: "I would pay a year's wage for a cup.", hard: "They will march dry. Not far." },
    unpaid: { greedy: "My men can count. So can I.", hard: "Pay them or feed them. One or the other.", proud: "I vouched for you.", careful: "This is how armies end.", kind: "Some of them send it home, you know." },
    took: { proud: "Our colors look right up there.", greedy: "What does a place like this pay in a month?", hard: "Next one." },
    broke: { proud: "You shook his hand. I was standing there.", careful: "Now nobody will shake it.", kind: "He trusted you." },
    robbed: { greedy: "Silk! Actual silk!", kind: "He had a boy with him. Did you see?", proud: "Is that what we are now?" },
  };
  const KNOWN = { hard: "wants a fight", careful: "counts everything", greedy: "likes money", proud: "will not be shamed", kind: "looks after the men" };
  function temperOf(s) { return T[Math.floor(W.hash01(s.id * 3.7, (S.seed | 0) % 977, 8803) * T.length) % T.length]; }

  /* ============================================================ WHAT MOVES THEM */
  let saying = 0;
  Q.feel = function (what, o) {
    const row = FEEL[what], L = rows();
    if (!row || !L.length) return;
    o = o || {};
    F().last = { k: what, d: S.day };
    let loud = null, lv = 2.9;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], d = row[c.t] * (o.k || 1);
      c.l = clamp(c.l + d, 0, 100);
      if (Math.abs(d) >= 2) { c.why.push({ k: what, d: S.day, v: Math.round(d) }); if (c.why.length > 5) c.why.shift(); }
      if (Math.abs(d) > lv && SAID[what] && SAID[what][c.t]) { lv = Math.abs(d); loud = c; }
    }
    if (loud && !o.quiet && clock() - saying > 0.35) {
      saying = clock();
      const s = soldier(loud.id), t = SAID[what][loud.t];
      M.after(o.wait || 1.4, function () { if (S.army.indexOf(s) >= 0) voice(s, t); });
    }
  };
  function voice(s, text) {
    const a = K && K.on() ? K.actorOf(s) : null;
    if (a) return X.say(a, text, { important: true });
    if (W.phase() === "campaign" && M.where(s.id)) return X.say(M.mouth(s), text, { important: true });
    return false;
  }
  Q.voice = voice;

  /* ============================================================ PROMISES
     { k, d: the day it is due, g: money, n: a count taken when it was made } */
  function promise(c, k, days, o) { c.p = Object.assign({ k: k, d: S.day + days }, o || {}); c.ask = S.day; }
  function keep(c, by) { c.l = clamp(c.l + by, 0, 100); c.why.push({ k: "kept", d: S.day, v: by }); const s = soldier(c.id); c.p = null; if (s) M.after(2, function () { voice(s, pick(["You said it and you did it.", "I will not forget that.", "Good. That's settled, then."])); }); }
  function fail(c, by) { c.l = clamp(c.l - by, 0, 100); c.why.push({ k: "broken", d: S.day, v: -by }); const s = soldier(c.id), was = c.p; c.p = null; if (s) M.after(2, function () { voice(s, was && was.k === "pay" ? "Today was the day. I told them today." : pick(["You gave me your word.", "I counted the days. You did not.", "So that is what it is worth."])); }); }
  function checkPromises(when) {
    const L = rows();
    for (let i = 0; i < L.length; i++) {
      const c = L[i], p = c.p;
      if (!p) continue;
      if (p.k === "fight" && when === "battle") { keep(c, 14); continue; }
      if (p.k === "mercy" && ((S.stats && S.stats.executed) || 0) > p.n) { fail(c, 22); continue; }
      if (p.k === "find" && when === "saved") { keep(c, 15); continue; }
      if (when !== "dawn") continue;
      if (p.k === "rest" && K.rested() && K.tired() < 9 && S.day >= p.d) { keep(c, 9); continue; }
      if (S.day <= p.d) continue;
      if (p.k === "mercy") keep(c, 8); else fail(c, p.k === "fight" ? 16 : 14);
    }
  }

  /* ============================================================ A SCENE
     One at a time. Men walk to you; they speak; there is a rail with answers.
     Walk away from it and that is an answer too. */
  let sc = null, quiet = 0;
  Q.busy = function () { return !!sc; };
  function scene(who, o) { sc = { who: who, o: o || {}, t: 0, open: false, answered: false, no: null }; who.forEach(function (a) { K.borrow(a, "scene"); a.rush = 0; }); return sc; }
  function endScene() {
    if (!sc) return;
    const w = sc.who; sc = null; quiet = 9;
    for (let i = 0; i < w.length; i++) { const a = w[i]; if (a.out) continue; a.face = null; if (a.hold === "scene") { K.giveBack(a); X.act(a, "stand"); } }
  }
  function before(a, i, n, dist) {
    // where the i-th of n stands to talk to you: in front, or at your shoulder if you are sitting at a fire
    const base = S.you.yaw + (C.youAct ? 1.75 : 0.15), y = base + (n > 1 ? (i - (n - 1) / 2) * 0.62 : 0), d = dist || 1.75;
    return { x: S.you.x + Math.sin(y) * d, z: S.you.z + Math.cos(y) * d, yaw: y + Math.PI };
  }
  function come(a, i, n, fn, dist) {
    X.go(a, a.x, a.z, { pace: 1.75, near: 0.3, track: function () { return before(a, i, n, dist); }, then: "stand", done: function (q) { q.face = Math.atan2(S.you.x - q.x, S.you.z - q.z); fn(q); } });
  }
  function gather(L, fn, dist) { let n = 0; L.forEach(function (a, i) { come(a, i, L.length, function () { if (++n === L.length && sc) fn(); }, dist); }); }
  function rail(title, sub, options, no) {
    if (!sc) return;
    const me = sc; me.open = true; me.no = no || null;
    ctx.verbs({ title: title, sub: sub || "", options: options.filter(Boolean).map(function (o) {
      return { label: o.label, note: o.note || "", kind: o.kind || "", disabled: !!o.off, on: function () { if (sc !== me) return; me.answered = true; me.open = false; o.on(); if (sc === me && !me.stay) endScene(); } };
    }) });
  }
  function stepScene(dt) {
    if (!sc) { quiet = Math.max(0, quiet - dt); return; }
    sc.t += dt;
    if (sc.who.some(function (a) { return a.out; })) { if (sc.open) ctx.closeVerbs(); endScene(); return; }
    if (sc.open) {
      const a = sc.who[0], far = Math.hypot(a.x - S.you.x, a.z - S.you.z) > 13, shut = ctx.verbsOpen && !ctx.verbsOpen();
      if (far || shut) { const no = sc.no; sc.open = false; if (!shut) ctx.closeVerbs(); if (no) no(); endScene(); }
      return;
    }
    if (sc.t > 75) endScene();
  }
  function say(a, text, act) { if (act) X.act(a, act); X.say(a, text, { important: true }); }

  /* ============================================================ RAISING ONE */
  function wanted() { const n = S.army.length; return n < 6 ? 0 : clamp(1 + Math.floor((n - 6) / 13), 1, 4); }
  function promote(s, foe) {
    s.captain = 1;
    const t = temperOf(s);
    F().list.push({ id: s.id, t: t, l: 62, foe: foe || null, since: S.day, p: null, why: [], ask: S.day - 1 });
    // he walks at the head of it now
    const i = S.army.indexOf(s); if (i > 0) { S.army.splice(i, 1); S.army.unshift(s); }
    W.emit("captain:raised", { s: s, temper: t });
  }
  function score(s) { return W.tierIndex(s.tier) * 3 + (s.kills || 0) * 0.7 + (s.battles || 0) + (W.events && W.events.bondOf ? W.events.bondOf(s) * 4 : 2) - (s.wounded ? 4 : 0); }
  const PITCH = {
    hard: "Give me ten men and I'll walk through anybody.", careful: "I know how much water we have. Do you?", greedy: "Pay me properly and they'll all be paid properly.",
    proud: "I have never been told to do a thing twice.", kind: "They already come to me. That's all it is.",
  };
  function stepUp() {
    const L = S.army.filter(function (s) { const a = K.actorOf(s); return !s.captain && !s.wounded && a && a.role !== "watch"; }).sort(function (a, b) { return score(b) - score(a) || a.id - b.id; });
    if (L.length < 2) return false;
    // two different kinds of man, and neither a kind you have already got if it can be helped
    const have = {}; rows().forEach(function (c) { have[c.t] = 1; });
    const fresh = L.slice(0, 9).findIndex(function (s) { return !have[temperOf(s)]; }); if (fresh > 0) L.unshift(L.splice(fresh, 1)[0]);
    let b = L[1], bs = -1;
    for (let i = 1; i < Math.min(9, L.length); i++) { const t = temperOf(L[i]), k = (t !== temperOf(L[0]) ? 20 : 0) + (have[t] ? 0 : 10) - i; if (k > bs) { bs = k; b = L[i]; } }
    const two = [K.actorOf(L[0]), K.actorOf(b)];
    scene(two); F().step = S.day;
    gather(two, function () {
      X.talk([[two[0], rows().length ? "There are too many now for " + first(soldier(rows()[0].id)) + " to shout at." : "The men want somebody to answer to."], [two[1], rows().length ? "They could use another. One of us." : "He means one of us."], [two[0], PITCH[temperOf(L[0])], "talk"], [two[1], PITCH[temperOf(b)], "talk"]], function () {
        if (!sc) return;
        const choose = function (s, o) {
          return { label: s.name.toUpperCase(), kind: "hot", note: W.tier(s.tier).label.toLowerCase() + ", " + KNOWN[temperOf(s)], on: function () {
            promote(s, null);
            const a = K.actorOf(s), z = K.actorOf(o);
            say(a, pick(["You won't be sorry.", "Then they'll be ready at first light.", "I'll need a louder voice."]), "bow");
            if (z) M.after(1.8, function () { if (!z.out) say(z, pick(["As you like.", "We'll see how he does.", "Him. Fine."]), "listen"); });
            if (!o.passed) o.passed = s.id;
            const c = F().list[F().list.length - 1], old = F().list.find(function (q) { return soldier(q.id) && soldier(q.id).passed && q.id !== c.id; });
            if (old && soldier(old.id).passed === s.id) { old.foe = s.id; c.foe = old.id; }
          } };
        };
        rail("ONE OF THEM", "", [choose(L[0], b), choose(b, L[0]), { label: "NEITHER", on: function () { say(two[0], "Then they'll go on answering to nobody."); } }], function () { say(two[0], "Another night, then."); });
      });
    });
    return true;
  }

  /* ============================================================ WHAT HE WANTS */
  function wageDay() { return Math.max(20, W.payroll ? W.payroll() : 40); }
  function ask(c) {
    const s = soldier(c.id), a = K.actorOf(s);
    if (!a) return false;
    const f = S.flags, hurt = S.army.filter(function (q) { return q.wounded; }).length, lost = f.march && f.march.lost ? f.march.lost.filter(function (r) { return !r.dead; }) : [];
    let say0 = null, opts = null, no = function () { c.l = clamp(c.l - 4, 0, 100); say(a, "I was talking to you."); };
    const up = function (d) { c.l = clamp(c.l + d, 0, 100); }, g = Math.round((wageDay() * 1.1 + 24) / 5) * 5;
    const N = W.payroll ? S.army.length : 0;
    if (c.t === "greedy" || (c.t !== "kind" && S.gold > wageDay() * 9 && W.hash01(s.id, S.day, 7) < 0.4)) {
      say0 = [[a, S.gold > g * 3 ? "The chest is full. The men have noticed." : "My lads are owed for the last fight."], [a, "$" + g + ". For the ones who march with me.", "plead"]];
      opts = [
        { label: "PAY HIM", note: "$" + g, kind: "hot", off: S.gold < g, on: function () { if (!W.pay(g)) return; up(c.t === "greedy" ? 16 : 9); X.snd("coins", a.x, a.z); say(a, "That's more like it.", "pay"); jealous(c, "paid him"); } },
        { label: "AFTER THE NEXT ONE", note: "a promise, five days", on: function () { up(4); promise(c, "pay", 5, { g: Math.round(g * 1.25 / 5) * 5 }); say(a, "Five days. I'll tell them five days."); } },
        { label: "NO", kind: "bad", on: function () { up(-9); say(a, "I'll find a nicer way to put it to them.", "listen"); } },
      ];
    } else if (c.t === "hard") {
      const st = S.stats || {};
      say0 = [[a, st.battles ? "They're going soft. Sand does that." : "We have marched all this way to look at it?"], [a, "Give them somebody to hit.", "scold"]];
      opts = [
        { label: "WITHIN THREE DAYS", note: "a promise", kind: "hot", on: function () { up(6); promise(c, "fight", 3, { n: st.battles || 0 }); say(a, "Three days. I'll have them clean their rifles.", "bow"); } },
        s.wounded || N < 10 ? null : { label: "TAKE FIVE AND SCOUT", note: "back tomorrow night", on: function () { sendPatrol(c, a); } },
        { label: "WHEN I SAY SO", kind: "bad", on: function () { up(-7); say(a, "You say so. Of course.", "listen"); } },
      ];
    } else if (c.t === "careful") {
      const dry = f.march && M.hoursLeft() < 7;
      say0 = dry ? [[a, "Seven hours of water, if nobody spills any."], [a, "I want a well before I want anything else.", "table"]] : [[a, "The beasts are done. So are half the feet."], [a, "Two nights lying down. Real nights.", "plead"]];
      opts = [
        { label: "WE CAMP TWO NIGHTS", note: "a promise", kind: "hot", on: function () { up(6); promise(c, "rest", 2); say(a, "Good. I'll write it down.", "bow"); } },
        { label: "WE MARCH", kind: "bad", on: function () { up(-6); say(a, "Then somebody should walk at the back and count.", "listen"); } },
      ];
    } else if (c.t === "kind" && S.prisoners && S.prisoners.length) {
      const n = S.prisoners.length;
      say0 = [[a, "There " + (n === 1 ? "is a man" : "are " + M.count(n) + " men") + " tied up behind the camels."], [a, "They stopped shooting when we asked them to.", "plead"]];
      opts = [
        { label: "LET THEM GO", note: n + (n === 1 ? " man" : " men"), kind: "hot", on: function () { freePrisoners(); } },
        { label: "NOBODY SHOOTS THEM", note: "a promise", on: function () { up(6); promise(c, "mercy", 4, { n: (S.stats && S.stats.executed) || 0 }); say(a, "I'll hold you to that.", "bow"); } },
        { label: "THEY STAY TIED", kind: "bad", on: function () { up(-8); say(a, "Then I'll take them some water, at least."); } },
      ];
    } else if (c.t === "kind" && lost.length) {
      const r = lost[0];
      say0 = [[a, first(r.s) + " is still out there."], [a, "He could be alive. A day and a half, a man can last.", "point"]];
      opts = [
        { label: "WE GO BACK FOR HIM", note: "a promise, two days", kind: "hot", on: function () { up(8); promise(c, "find", 2); say(a, M.bearing(r.x - S.you.x, r.z - S.you.z).replace(/^./, function (q) { return q.toUpperCase(); }) + ". I marked where.", "point"); } },
        { label: "HE IS GONE", kind: "bad", on: function () { up(-9); say(a, "I'll tell his cousin, then."); } },
      ];
    } else if (c.t === "kind" && hurt > 1) {
      const p = 18 + hurt * 14;
      say0 = [[a, M.count(hurt).replace(/^./, function (q) { return q.toUpperCase(); }) + " hurt, and I am using boiled shirts."], [a, "There is a man at the last market who sells the real thing.", "plead"]];
      opts = [
        { label: "SEND A RIDER", note: "$" + p, kind: "hot", off: S.gold < p, on: function () { if (!W.pay(p)) return; up(9); for (let i = 0; i < S.army.length; i++) if (S.army[i].wounded) { S.army[i].tended = S.day; S.army[i].med = 1; } X.snd("coins", a.x, a.z); say(a, "He'll be back before light.", "pay"); } },
        { label: "MAKE DO", kind: "bad", on: function () { up(-6); say(a, "Boiled shirts it is."); } },
      ];
    } else if (c.t === "proud" && c.van) {
      return false;
    } else if (c.t === "proud") {
      say0 = [[a, "I walk in your dust. Every day, in your dust."], [a, "Put me in front. Let them see who's coming.", "point"]];
      opts = [
        { label: "TAKE THE FRONT", kind: "hot", on: function () { up(11); c.van = 1; rows().forEach(function (o) { if (o !== c) { if (o.van) { o.van = 0; o.l = clamp(o.l - 8, 0, 100); } else o.l = clamp(o.l - (o.foe === c.id ? 8 : 2), 0, 100); } }); const i = S.army.indexOf(s); if (i > 0) { S.army.splice(i, 1); S.army.unshift(s); } say(a, "You will not be ashamed of it.", "bow"); } },
        { label: "YOU WALK WHERE YOU WALK", kind: "bad", on: function () { up(-10); say(a, "I see.", "listen"); } },
      ];
    }
    if (!say0) return false;
    scene([a]); c.ask = S.day;
    come(a, 0, 1, function () { X.talk(say0.map(function (r) { return [r[0], r[1], r[2] || "talk"]; }), function () { if (sc) rail(s.name.toUpperCase(), "", opts, no); }); });
    return true;
  }
  function jealous(c) {
    const o = rows().find(function (q) { return q !== c && (q.t === "greedy" || q.foe === c.id || q.t === "proud"); });
    if (!o) return;
    o.l = clamp(o.l - 4, 0, 100);
    const a = K.actorOf(soldier(o.id));
    if (a) M.after(4, function () { if (!a.out) X.say(a, "I heard coins. Did anyone else hear coins?"); });
  }
  function due(c) {
    const s = soldier(c.id), a = K.actorOf(s), g = c.p.g;
    if (!a) return false;
    scene([a]);
    come(a, 0, 1, function () { X.talk([[a, "It's the day."], [a, "$" + g + ". You said five days.", "plead"]], function () {
      rail(s.name.toUpperCase(), "", [
        { label: "PAY HIM", note: "$" + g, kind: "hot", off: S.gold < g, on: function () { if (W.pay(g)) { X.snd("coins", a.x, a.z); keep(c, 15); X.act(a, "pay"); } } },
        { label: "NOT TODAY", kind: "bad", on: function () { fail(c, 18); } },
      ], function () { fail(c, 18); });
    }); });
    return true;
  }
  /* THE PRISONERS WALK. Out of the camp with their hands free, looking back. */
  function freePrisoners() {
    const n = S.prisoners.length, L = S.prisoners.splice(0, n), h = K.here();
    Q.feel("freed", { quiet: true });
    if (W.events && W.events.nudge) W.events.nudge(2, "you let them go");
    S.fame += Math.min(8, 1 + n);
    const y0 = h ? h.yaw + Math.PI * 0.5 : S.you.yaw + 1.5;
    for (let i = 0; i < Math.min(10, n); i++) {
      const o = 7 + i * 1.1, x = S.you.x + Math.sin(y0) * o, z = S.you.z + Math.cos(y0) * o;
      const a = X.man({ key: "pz" + L[i].id, s: L[i], x: x, z: z, yaw: y0 + Math.PI, group: "walkoff", act: "bound" });
      a.wait = 1.4 + i * 0.4;
      X.go(a, x + Math.sin(y0) * 170, z + Math.cos(y0) * 170, { pace: 1.7 + (i % 3) * 0.15, done: function (q) { X.gone(q); } });
      if (i === 0) M.after(1.2, function () { X.say(a, "You mean it? Go, go. Before he changes his mind."); });
    }
    W.log("let " + n + (n === 1 ? " prisoner go." : " prisoners go."), "good");
  }
  Q.freePrisoners = freePrisoners;

  /* ============================================================ A PATROL
     Six of yours walk out of the firelight and do not come back until tomorrow
     night, with what they found. How it went is arithmetic on who went. */
  function sendPatrol(c, a) {
    const s = soldier(c.id), L = [s], more = S.army.filter(function (q) { const b = K.actorOf(q); return q !== s && !q.captain && !q.wounded && b && b.role !== "watch"; }).slice(0, 5);
    more.forEach(function (q) { L.push(q); });
    c.l = clamp(c.l + 10, 0, 100);
    say(a, "We'll be back before you miss us.", "bow");
    const h = K.here(), y = h ? h.yaw : S.you.yaw;
    F().patrol = { cap: c, men: L, back: clock() + 21, n: L.length };
    sc.stay = false;
    M.after(1.6, function () {
      L.forEach(function (q, i) {
        const b = K.actorOf(q);
        W.removeSoldier(q.id, false); delete C.away[q.id];
        if (!b) return;
        K.borrow(b, "off"); b.group = "walkoff"; b.leaving = 1; b.wait = i * 0.5;
        X.go(b, S.you.x + Math.sin(y) * 190 + i * 2, S.you.z + Math.cos(y) * 190, { pace: 1.9, as: "guard", done: function (z) { X.gone(z); } });
      });
      F().list = F().list.filter(function (q) { return q.id !== s.id; });
      if (W.loadout && ctx.paintHud) ctx.paintHud();
    });
  }
  function patrolBack() {
    const f = F(), p = f.patrol;
    if (!p || clock() < p.back || sc) return false;
    f.patrol = null;
    const L = p.men, str = W.power(L), r = W.hash01(S.day, L[0].id, 611);
    let found = [], gold = 0, down = 0, line;
    if (r < 0.2 + 0.25 * clamp(1 - str / 14, 0, 1)) { down = L.length > 3 ? 2 : 1; line = "We walked into " + M.count(9 + (r * 40 | 0)) + " of them. They were awake."; }
    else if (r < 0.72) { const n = 2 + ((r * 10) | 0) % 3; for (let i = 0; i < n; i++) found.push(W.bandGunFor(0.35 + r * 0.4)); gold = 30 + Math.round(r * 90); line = "A camp of deserters. They ran before we fired."; }
    else { gold = 12; line = "Nothing but goats and an old man who lied to us."; }
    const lost = [];
    for (let i = 0; i < down; i++) { const s = L.pop(); lost.push(s); S.stats.lost = (S.stats.lost || 0) + 1; if (W.events && W.events.bury) W.events.bury(s, "on patrol"); }
    const y = S.you.yaw + 2.2, inCamp = K.on(), acts = [];
    L.forEach(function (s, i) {
      W.addSoldier(s); if (s === L[0]) { S.army.splice(S.army.indexOf(s), 1); S.army.unshift(s); }
      C.away[s.id] = 1;
      const a = X.man({ key: "a" + s.id, s: s, x: S.you.x + Math.sin(y) * (120 + i * 2.2), z: S.you.z + Math.cos(y) * (120 + i * 2.2), yaw: y + Math.PI, group: inCamp ? "camp" : "fetch" });
      acts.push(a); if (inCamp) { K.men().push(a); a.hold = "scene"; }
    });
    const c = p.cap; c.l = clamp(c.l + (down ? -4 : 7), 0, 100); f.list.push(c);
    const lead = acts[0];
    acts.forEach(function (a, i) {
      X.go(a, a.x, a.z, { pace: 2.3, near: 0.5, as: i ? "guard" : null, track: function () { return { x: S.you.x + Math.sin(S.you.yaw + 0.5 + i * 0.5) * (1.8 + (i ? 1.6 : 0)), z: S.you.z + Math.cos(S.you.yaw + 0.5 + i * 0.5) * (1.8 + (i ? 1.6 : 0)) }; }, done: function (q) {
        q.face = Math.atan2(S.you.x - q.x, S.you.z - q.z);
        if (q !== lead) return;
        for (let k = 0; k < found.length; k++) W.stash(found[k], 1);
        if (gold) { W.earn(gold); X.snd("coins", q.x, q.z); }
        X.talk([[lead, line, "talk"], [lead, down ? "We are " + M.count(L.length) + ". We were " + M.count(p.n) + "." : found.length ? M.count(found.length).replace(/^./, function (z) { return z.toUpperCase(); }) + " rifles, and this." : "At least we stretched our legs."]], function () {
          acts.forEach(function (b) { b.face = null; if (b.out) return; if (K.on() && K.men().indexOf(b) >= 0) { b.hold = null; X.act(b, "stand"); } else K.release(b); });
        });
      } });
    });
    if (lost.length) lost.forEach(function (s) { F().dead.push({ name: s.name, id: s.id, day: S.day }); });
    if (W.sand && lead) M.voice("There! Ours. I count " + M.count(L.length) + ".");
    return true;
  }

  /* ============================================================ ROUND THE MAP
     They argue about tomorrow in front of you, about things that are true. */
  function facts() {
    const out = [], y = S.you, P = [];
    let near = null, nd = 1e9;
    for (let i = 0; i < S.bands.length; i++) { const b = S.bands[i]; if (b.x == null || b.transient) continue; const d = Math.hypot(b.x - y.x, b.z - y.z); if (d < nd && d < 2600) { nd = d; near = b; } }
    if (near) {
      const n = W.bandSize(near), odds = W.yourPower() / Math.max(1, W.bandPower(near)), dir = M.bearing(near.x - y.x, near.z - y.z);
      P.push({ hard: odds > 0.8 ? M.count(n) + " to the " + dir + ". We could be on them by breakfast." : M.count(n) + " to the " + dir + ". I like it anyway.", careful: M.count(n) + " to the " + dir + ". " + (odds > 1.5 ? "Possible. Not free." : "Go round them."), greedy: "Those " + M.count(n) + " to the " + dir + " are carrying something. Everybody is.", proud: "They have seen our fires. Good.", kind: M.count(n) + " to the " + dir + ". Maybe they want a well, same as us." });
    }
    const o = W.outpost && W.outpost.nearest ? W.outpost.nearest(y.x, y.z) : null;
    if (o) { const d = Math.hypot(o.x - y.x, o.z - y.z), h = Math.max(1, Math.round(d / (15.5 * 45))), nm = o.name || "The well"; P.push({ careful: title(nm) + " is " + M.count(h) + (h === 1 ? " hour " : " hours ") + M.bearing(o.x - y.x, o.z - y.z) + ". Water first.", greedy: "Somebody at " + title(nm) + " will buy what we are dragging about.", hard: "We are not a caravan. Leave the shops alone.", kind: "They could do with a roof. " + title(nm) + " has roofs." }); }
    if (S.gold < wageDay() * 2) P.push({ greedy: "The chest has " + (S.gold < wageDay() ? "nothing" : "one morning") + " left in it.", careful: "We can pay them once more. Then we can't.", proud: "Men have fought for less than nothing. Not often." });
    const wea = S.flags.ev && S.flags.ev.wea;
    if (wea === "heat") P.push({ careful: "March at four, stop at ten, march at five. Or bury people.", hard: "Heat is heat.", kind: "The hurt will not take another noon like that." });
    const T0 = W.territory, mine = T0 && T0.regions ? T0.regions.filter(function (r) { return T0.owner(r.id) === "you"; }).length : 0;
    if (T0 && T0.regions && mine) P.push({ proud: M.count(mine) + (mine === 1 ? " province flies" : " provinces fly") + " our colors. The map has room for more.", greedy: "Each one pays. Slowly, but each one pays.", careful: "Whatever we take, somebody has to sit in it." });
    return P;
  }
  const title = function (t) { return String(t).toLowerCase().replace(/(^|\s)\S/g, function (q) { return q.toUpperCase(); }); };
  const capd = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
  let coun = null;
  function council(dt) {
    const h = K.here();
    if (!h || !h.table || h.phase !== "evening" || S.hour < 18.4 || S.hour > 22 || h.R == null) { if (coun) breakUp(); return; }
    const L = rows().map(function (c) { return { c: c, a: K.actorOf(soldier(c.id)) }; }).filter(function (q) { return q.a && (q.a.hold === "table" || !q.a.hold) && q.a.role !== "watch"; });
    if (!coun) {
      if (!L.length || Q._night === S.day || sc) return;
      Q._night = S.day; coun = { t: 0, said: 0, wait: 8, P: facts(), L: L };
      L.forEach(function (q, i) {
        K.borrow(q.a, "table");
        const b = h.table.yaw + [0.5, -0.6, 2.4, -2.5][i % 4], x = h.table.x + Math.sin(b) * 1.28, z = h.table.z + Math.cos(b) * 1.05;
        X.go(q.a, x, z, { yaw: Math.atan2(h.table.x - x, h.table.z - z), then: i % 2 ? "listen" : "table", pace: 1.4 });
      });
      return;
    }
    coun.t += dt;
    if (sc || coun.L.some(function (q) { return q.a.out; })) return;
    coun.wait -= dt;
    const d = Math.hypot(S.you.x - h.table.x, S.you.z - h.table.z);
    if (d < 9 && !coun.met) { coun.met = 1; coun.wait = 0.6; X.say(coun.L[0].a, pick(["Here he is.", "We were just looking at tomorrow.", "Come and look at this."]), { important: true }); coun.wait = 2.4; return; }
    if (coun.wait > 0) return;
    if (coun.said >= coun.P.length * 2 || coun.t > 170) { if (coun.t > 40) breakUp(); return; }
    const p = coun.P[Math.floor(coun.said / 2) % coun.P.length], who = coun.L.filter(function (q) { return p[q.c.t] && !q[Math.floor(coun.said / 2)]; });
    const q = who[(coun.said & 1) % Math.max(1, who.length)];
    coun.said++;
    if (!q) return;
    q[Math.floor((coun.said - 1) / 2)] = 1;
    coun.L.forEach(function (o) { if (o !== q) X.act(o.a, W.hash01(o.a.s.id, coun.said, 3) < 0.5 ? "table" : "listen"); });
    say(q.a, capd(p[q.c.t]), coun.said & 1 ? "table" : "talk");
    if (d < 9) { q.a.face = Math.atan2(S.you.x - q.a.x, S.you.z - q.a.z); const a = q.a; M.after(3.4, function () { a.face = Math.atan2(h.table.x - a.x, h.table.z - a.z); }); }
    coun.wait = 4.2 + Math.random() * 2;
  }
  function breakUp() { const c = coun; coun = null; if (c) c.L.forEach(function (q) { if (q.a.hold === "table") { q.a.face = null; K.giveBack(q.a); X.act(q.a, "stand"); } }); }

  /* ============================================================ TWO OF THEM */
  const ABOUT = {
    executed: { hard: "They'd have done it to us.", kind: "You did it with a smile. I watched you.", proud: "A soldier shoots men who are standing up.", careful: "Nobody will ever surrender to us again.", greedy: "They were worth forty dollars each!" },
    freed: { hard: "He let them walk. They'll be back.", kind: "One of them was sixteen. Sixteen.", greedy: "That was my men's bonus, walking off.", careful: "It costs less than a grudge.", proud: "He can afford to. That's the point of it." },
    lost: { hard: "Your side broke. Not mine.", proud: "Say that again, slower.", careful: "I said don't. I said it twice.", kind: "Can you both count? Count who is missing.", greedy: "Who dropped the rifles? Was it your lot?" },
    unpaid: { greedy: "I'll not lie to them again for him.", proud: "Then don't. Leave. There's the desert.", hard: "Shut up about money.", careful: "He's right about the money.", kind: "Not in front of the men." },
    robbed: { greedy: "You ate well enough on it!", kind: "I ate nothing. Ask anybody.", proud: "We're thieves with a flag now. Cheers.", hard: "He should have had more guards.", careful: "Traders talk. That is all they do." },
    any: { hard: "If you walked any slower you'd be furniture.", careful: "And you'd have us dead by Thursday.", greedy: "Whose turn is it to buy the goat? Not mine.", proud: "Watch how you speak to me.", kind: "Leave him be. You always do this." },
  };
  function quarrel() {
    const L = rows(), f = F();
    if (L.length < 2 || S.day - (f.quarrel || 0) < 3) return false;
    let A = L.find(function (c) { return c.foe && soldier(c.foe); }), B = A && L.find(function (c) { return c.id === A.foe; });
    const k = f.last && S.day - f.last.d <= 3 && ABOUT[f.last.k] ? f.last.k : "any";
    if (!B) {
      // whoever is furthest apart on what just happened
      let bd = 7;
      const R = FEEL[k] || null;
      if (R) for (let i = 0; i < L.length; i++) for (let j = 0; j < L.length; j++) { const d = R[L[i].t] - R[L[j].t]; if (d > bd) { bd = d; A = L[i]; B = L[j]; } }
      if (!B) return false;
      A.foe = B.id; B.foe = A.id;
    }
    const sa = soldier(A.id), sb = soldier(B.id), a = K.actorOf(sa), b = K.actorOf(sb);
    if (!a || !b) return false;
    f.quarrel = S.day;
    breakUp(); scene([a, b]);
    const T0 = ABOUT[k], x = S.you.x + Math.sin(S.you.yaw + 0.5) * 5, z = S.you.z + Math.cos(S.you.yaw + 0.5) * 5;
    let n = 0; const y = S.you.yaw + 0.5 + Math.PI / 2;
    const both = function () {
      if (++n < 2 || !sc) return;
      a.face = Math.atan2(b.x - a.x, b.z - a.z); b.face = a.face + Math.PI;
      X.talk([[a, T0[A.t] || ABOUT.any[A.t], "scold"], [b, T0[B.t] || ABOUT.any[B.t], "scold"], [a, "Say it to my face, then.", "scold"], function () {
        if (!sc) return;
        const hot = A.t === "hard" || A.t === "proud" ? [a, b] : [b, a];
        X.act(hot[0], "slap"); hot[0].onBeat = function () { hot[0].onBeat = null; }; M.after(0.52, function () { if (hot[1].out) return; X.snd("slap", hot[1].x, hot[1].z); X.act(hot[1], "stung"); });
      }, [b, "Everyone saw that."]], function () {
        if (!sc) return;
        X.act(a, "scold"); X.act(b, "scold");
        const side = function (P, O, p, o) { return { label: first(p.s).toUpperCase() + " IS RIGHT", note: KNOWN[P.t], on: function () { P.l = clamp(P.l + 11, 0, 100); O.l = clamp(O.l - 14, 0, 100); O.why.push({ k: "side", d: S.day, v: -14 }); say(p, "You heard him.", "listen"); M.after(1.7, function () { if (!o.out) say(o, "I heard him."); }); } }; };
        rail(first(sa).toUpperCase() + " AND " + first(sb).toUpperCase(), "", [side(A, B, a, b), side(B, A, b, a), { label: "BOTH OF YOU, DIG", note: "in front of everyone", kind: "hot", on: function () {
          A.l = clamp(A.l - 5, 0, 100); B.l = clamp(B.l - 5, 0, 100); if (A.l > 35 && B.l > 35) { A.foe = null; B.foe = null; }
          if (W.events && W.events.nudge) W.events.nudge(2, "you made them both dig");
          const h = K.here(); if (!h) return;
          [a, b].forEach(function (q, i) { q.hold = "dig"; const gx = h.x + Math.sin(h.yaw + 1.9) * (h.R + 6) + i * 1.6, gz = h.z + Math.cos(h.yaw + 1.9) * (h.R + 6); X.run(q, [{ x: gx, z: gz, yaw: h.yaw + 1.9, act: "dig", secs: 26, beat: function (w) { X.snd("dig", w.x, w.z); } }], function () { q.hold = null; }); });
          M.after(9, function () { if (!a.out) X.say(a, "You throw it on my side again and I'll bury you in it."); });
        } }], function () { A.l = clamp(A.l - 3, 0, 100); B.l = clamp(B.l - 3, 0, 100); });
      });
    };
    X.go(a, x + Math.sin(y) * 0.55, z + Math.cos(y) * 0.55, { yaw: y + Math.PI, pace: 2.1, done: both });
    X.go(b, x - Math.sin(y) * 0.55, z - Math.cos(y) * 0.55, { yaw: y, pace: 2.1, done: both });
    return true;
  }

  /* ============================================================ HE IS GOING
     A captain who has had enough comes with his men behind him, packed. */
  function followers(c) {
    const s = soldier(c.id), n = clamp(Math.round(S.army.length * (0.1 + (40 - Math.min(40, c.l)) * 0.004)), 1, 22);
    const E = W.events, L = S.army.filter(function (q) { return q !== s && !q.captain && !q.wounded; }).sort(function (a, b) { return (E && E.bondOf ? E.bondOf(a) - E.bondOf(b) : 0) || a.id - b.id; });
    return [s].concat(L.slice(0, n));
  }
  function leaving(c) {
    const L = followers(c), acts = L.map(function (s) { return K.actorOf(s); }).filter(Boolean).slice(0, 14);
    if (!acts.length || acts[0].s.id !== c.id) return false;
    breakUp(); scene(acts);
    const why = c.why.slice().reverse().find(function (w) { return w.v < 0; }), a = acts[0], s = L[0];
    const because = { broken: "You promised me. I told them you promised me.", unpaid: "I can't feed them on speeches.", executed: "I didn't sign on to shoot men on their knees.", lost: "I am not dying for the next one of your ideas.", ran: "I don't run. You do.", left: "You leave men behind. One day it'd be me.", dry: "Two days without water. Two days.", side: "You made your choice the other night.", robbed: "I was a soldier when I came here.", tired: "They can't stand up. Look at them.", broke: "Your word is worth nothing now. So is mine, beside it." };
    const g = Math.round((L.length * 16 + W.payroll() * 1.5) / 5) * 5;
    let n = 0;
    acts.forEach(function (q, i) {
      const row = i === 0 ? 0 : 1 + (((i - 1) / 5) | 0), k = i === 0 ? 0 : ((i - 1) % 5) - 2;
      X.go(q, q.x, q.z, { pace: 1.9, near: 0.4, as: i ? "guard" : null, track: function () { const y = S.you.yaw + (C.youAct ? 1.75 : 0.1); return { x: S.you.x + Math.sin(y) * (2 + row * 1.7) + Math.cos(y) * k * 1.25, z: S.you.z + Math.cos(y) * (2 + row * 1.7) - Math.sin(y) * k * 1.25, yaw: y + Math.PI }; }, then: i ? "guard" : "stand", done: function () {
        if (++n < Math.min(acts.length, 4) || !sc || sc.told) return; sc.told = 1;
        X.talk([[a, "I'm taking mine and going.", "talk"], [a, (why && because[why.k]) || "It's been a while since I believed any of it."]], function () {
          if (!sc) return;
          const loy = W.events && W.events.loyalty ? W.events.loyalty() : 60;
          rail(s.name.toUpperCase(), L.length + (L.length === 1 ? " man" : " men"), [
            { label: "GO, THEN", on: function () { say(a, "No hard feelings.", "bow"); walkOut(c, L, acts, false); if (W.events && W.events.nudge) W.events.nudge(4, "you let them go, and the rest saw it"); } },
            { label: "WHAT WOULD KEEP YOU", note: "$" + g, kind: "hot", off: S.gold < g, on: function () { if (!W.pay(g)) return; X.snd("coins", a.x, a.z); c.l = clamp(c.l + 34, 0, 100); c.p = null; say(a, "Well. That's an argument.", "pay"); M.after(2, function () { if (acts[1] && !acts[1].out) X.say(acts[1], "Do I unpack?"); }); } },
            { label: "NOBODY LEAVES", kind: "bad", on: function () {
              // whose men are they? if the army is yours, his friends look at their boots
              if (loy >= 55) { say(a, "Then it's just me.", "listen"); M.after(1.6, function () { if (acts[1] && !acts[1].out) X.say(acts[1], "Sorry. Sorry, captain."); }); walkOut(c, [s], [a], false); }
              else { say(a, "Stop us.", "guard"); walkOut(c, L, acts, true); }
            } },
          ], function () { walkOut(c, L, acts, false); });
        });
      } });
    });
    return true;
  }
  /* off the roll and onto the island: a party with your rifles and his name */
  function walkOut(c, L, acts, fight) {
    const f = F(), h = K.here(), s = L[0], y = h ? h.yaw : S.you.yaw + Math.PI;
    f.list = f.list.filter(function (q) { return q !== c; }); s.captain = 0;
    const b = W.makeBand({ size: 1, faction: "warlord", x: S.you.x + Math.sin(y) * (fight ? 34 : 60), z: S.you.z + Math.cos(y) * (fight ? 34 : 60), hostile: fight ? 1 : 0 });
    b.men = L.slice(); b.name = s.name.toUpperCase() + (L.length > 1 ? "'S MEN" : ""); b.gold = 0; b.colour = 0x8c7a5a; b.exCaptain = c.id;
    for (let i = 0; i < L.length; i++) W.removeSoldier(L[i].id, false);
    f.gone.push({ id: c.id, name: s.name, t: c.t, band: b.id, d: S.day, n: L.length, sour: !!fight || c.t === "greedy" || c.t === "proud" });
    if (sc) sc.stay = false;
    let left = acts.length;
    const ready = function () { b.cooldown = fight ? 0 : 40; b.mood = fight ? "hunt" : "roam"; if (fight) b.mutiny = true; S.bands.push(b); if (fight) M.voice("Rifles! He means it!"); };
    acts.forEach(function (q, i) {
      delete C.away[q.s.id];
      if (q.out) { left--; return; }
      K.borrow(q, "off"); q.group = "walkoff"; q.leaving = 1; q.face = null; q.wait = 0.6 + i * 0.25;
      const k = (i % 5) - 2, r = (i / 5) | 0, x = b.x + Math.cos(y) * k * 1.4 - Math.sin(y) * r * 1.6, z = b.z - Math.sin(y) * k * 1.4 - Math.cos(y) * r * 1.6;
      X.go(q, x, z, { pace: fight ? 3.8 : 1.7, as: "guard", yaw: fight ? y + Math.PI : y, done: function (w) { X.gone(w); if (--left === 0) ready(); } });
    });
    if (left <= 0) ready();
    W.log(s.name + " left with " + L.length + (L.length === 1 ? " man." : " men."), "bad");
    W.emit("captain:left", { s: s, n: L.length, fight: !!fight });
  }
  Q.walkOut = walkOut;

  /* AND SOME COME BACK: hungry, or with rifles. */
  function returns() {
    const f = F();
    for (let i = f.gone.length - 1; i >= 0; i--) {
      const g = f.gone[i], age = S.day - g.d, b = S.bands.find(function (q) { return q.id === g.band; });
      if (!b) { f.gone.splice(i, 1); continue; }
      if (age < 3) continue;
      if (g.sour && !g.hunt && W.yourPower() < W.bandPower(b) * 2.2) { g.hunt = 1; b.hostile = 1; b.mood = "hunt"; b.cooldown = 0; b.x = S.you.x + Math.sin(g.d) * 1500; b.z = S.you.z + Math.cos(g.d) * 1500; if (!W.desert.onLand(b.x, b.z)) { b.x = S.you.x - Math.sin(g.d) * 1500; b.z = S.you.z - Math.cos(g.d) * 1500; } }
      else if (!g.sour && !g.back && (W.events && W.events.loyalty ? W.events.loyalty() : 60) > 55 && K.on() && !sc) { g.back = 1; comeHome(g, b); f.gone.splice(i, 1); return; }
      if (age > 9) f.gone.splice(i, 1);
    }
  }
  function comeHome(g, b) {
    const i = S.bands.indexOf(b), y = S.you.yaw + 0.3, L = b.men.slice(0, 40); if (i >= 0) S.bands.splice(i, 1);
    const acts = L.slice(0, 12).map(function (s, k) { const a = X.man({ key: "r" + s.id, s: s, x: S.you.x + Math.sin(y) * (95 + k * 1.6), z: S.you.z + Math.cos(y) * (95 + k * 1.6), yaw: y + Math.PI, group: "return" }); return a; });
    const a = acts[0]; if (!a) return;
    M.voice("Somebody coming in. Hands up. It's " + first(L[0]) + ".");
    sc = { who: acts, o: {}, t: 0, open: false, answered: false, no: null };
    let told = 0;
    acts.forEach(function (q, k) { X.go(q, q.x, q.z, { pace: 1.8, near: 0.5, track: function () { const w = S.you.yaw + (C.youAct ? 1.75 : 0.1), r = k ? 1.8 + ((k - 1) / 4 | 0) * 1.5 : 0, o = k ? ((k - 1) % 4) - 1.5 : 0; return { x: S.you.x + Math.sin(w) * (2 + r) + Math.cos(w) * o * 1.2, z: S.you.z + Math.cos(w) * (2 + r) - Math.sin(w) * o * 1.2, yaw: w + Math.PI }; }, then: k ? "listen" : "stand", done: function () {
      if (k || told || !sc) return; told = 1;
      X.talk([[a, "It's worse out there. I'll say it once.", "plead"], [a, "They'd like to come home. So would I."]], function () {
        const off = function () { acts.forEach(function (w) { if (!w.out) X.go(w, w.x + Math.sin(y) * 150, w.z + Math.cos(y) * 150, { pace: 1.4, done: function (v) { X.gone(v); } }); }); };
        rail(L[0].name.toUpperCase(), L.length + (L.length === 1 ? " man" : " men"), [
          { label: "THERE'S FOOD", kind: "hot", on: function () { acts.forEach(function (w) { X.gone(w); }); L.forEach(function (s) { W.addSoldier(s); C.away[s.id] = 1; }); acts.forEach(function (w) { const n = X.man({ key: "a" + w.s.id, s: w.s, x: w.x, z: w.z, yaw: w.yaw, group: "camp" }); n.gait = 1.4; K.men().push(n); }); L.slice(12).forEach(function (s) { delete C.away[s.id]; }); promote(L[0], null); F().list[F().list.length - 1].l = 74; if (W.events && W.events.nudge) W.events.nudge(5, "you took them back"); } },
          { label: "NOT HERE", kind: "bad", on: function () { say(a, "No. I wouldn't either."); off(); } },
        ], off);
      });
    } }); });
  }

  /* ============================================================ THE ONE WHO SELLS YOU
     Past midnight he gets up, walks out between two sentries and talks to a man
     who is waiting there. If you are awake you can see him go. */
  let spy = null;
  function rivalNear() {
    let best = null, bd = 6500;
    for (let i = 0; i < S.bands.length; i++) { const b = S.bands[i]; if (!b.warlordId || b.mood === "hunt") continue; if (W.warlords && W.warlords.allied && W.warlords.allied("you", b.warlordId)) continue; const d = Math.hypot(b.x - S.you.x, b.z - S.you.z); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  function stepSpy(dt) {
    const h = K.here(), f = F();
    if (!spy) {
      if (!h || h.phase !== "night" || S.hour > 4 || S.hour < 0.4 || Q._spy === S.day || sc) return;
      Q._spy = S.day;
      const c = rows().find(function (q) { return q.l < 32 && (q.t === "greedy" || q.t === "proud") && !q.sold; }), b = c && rivalNear();
      const a = b && K.actorOf(soldier(c.id));
      if (!a) return;
      const y = Math.atan2(b.x - h.x, b.z - h.z), R = h.R + 58, x = h.x + Math.sin(y) * R, z = h.z + Math.cos(y) * R;
      const other = b.men[b.men.length - 1], r = X.man({ key: "spy", s: other, band: b, x: x + Math.sin(y) * 1.1, z: z + Math.cos(y) * 1.1, yaw: y + Math.PI, group: "spy", act: "listen" });
      K.borrow(a, "spy"); spy = { c: c, a: a, r: r, b: b, t: 0, x: x, z: z, y: y, st: "out" };
      X.run(a, [{ x: x, z: z, yaw: y, pace: 1.5, act: "talk", secs: 24, start: function () { spy.st = "talk"; X.say(r, "How many? Where tomorrow?", { ear: 30 }); M.after(3.2, function () { if (spy) X.say(a, "South, by the wells. Half of them asleep on their feet.", { ear: 30 }); }); }, end: function () { sold(spy); } }]);
      return;
    }
    const s = spy;
    if (s.a.out || !h) { X.gone(s.r); spy = null; return; }
    if (s.st !== "back" && Math.hypot(S.you.x - s.x, S.you.z - s.z) < 11 && !sc) {
      s.st = "back"; X.free(s.a);
      // the other one runs for it
      X.say(s.r, "You were followed!"); X.go(s.r, s.x + Math.sin(s.y) * 200, s.z + Math.cos(s.y) * 200, { pace: 6, done: function (q) { X.gone(q); } });
      s.a.hold = null; scene([s.a]); const a = s.a, c = s.c, n = soldier(c.id).name;
      a.face = Math.atan2(S.you.x - a.x, S.you.z - a.z);
      X.talk([[a, "It isn't what it looks like.", "plead"], [a, "It is what it looks like."]], function () {
        rail(n.toUpperCase(), "", [
          { label: "GO BACK TO BED", note: "nobody hears of it", kind: "hot", on: function () { c.l = clamp(c.l + 30, 0, 100); c.sold = 0; c.spared = 1; say(a, "I won't forget this. Either half of it.", "bow"); } },
          { label: "TIE HIS HANDS", on: function () { const q = soldier(c.id); F().list = F().list.filter(function (o) { return o !== c; }); q.captain = 0; W.removeSoldier(q.id, true); S.prisoners.push(q); a.leaving = 1; delete C.away[q.id]; X.act(a, "bound"); M.after(4, function () { X.gone(a); }); Q.feel("side", {}); if (W.events && W.events.nudge) W.events.nudge(-2, "you put a captain in ropes"); } },
          { label: "WALK. THAT WAY.", kind: "bad", on: function () { walkOut(c, [soldier(c.id)], [a], false); } },
        ], function () { sold(s); });
      });
      spy = null;
    }
  }
  function sold(s) {
    s.c.sold = 1; s.st = "back"; F().sale = { by: s.c.id, band: s.b.id, d: S.day };
    X.go(s.r, s.x + Math.sin(s.y) * 220, s.z + Math.cos(s.y) * 220, { pace: 2.4, done: function (q) { X.gone(q); } });
    s.a.hold = null; spy = null;
  }
  /* The bill for it: the column he told comes straight at you, and when it is
     close enough to see faces he goes over to it. */
  function stepSale() {
    const f = F(), v = f.sale;
    if (!v) return;
    const b = S.bands.find(function (q) { return q.id === v.band; }), c = f.list.find(function (q) { return q.id === v.by; });
    if (!b || !c || S.day - v.d > 3) { f.sale = null; return; }
    if (S.hour > 7 && S.hour < 19 && !v.on) { v.on = 1; b.halted = 0; b.hostile = 1; b.cooldown = 0; }
    if (!v.on) return;
    b.mood = "hunt"; b.think = 2;
    const d = Math.hypot(b.x - S.you.x, b.z - S.you.z);
    if (v.hint == null && d < 1500) { v.hint = 1; const o = rows().find(function (q) { return q !== c && q.l > 45; }); if (o) voice(soldier(o.id), "They're coming straight at us. As if they knew."); }
    if (d > 330) return;
    f.sale = null;
    const L = followers(c), y = Math.atan2(b.x - S.you.x, b.z - S.you.z), s = L[0];
    f.list = f.list.filter(function (q) { return q !== c; }); s.captain = 0;
    voice(s, pick(["Nothing personal!", "They pay on the first of the month!"]));
    L.forEach(function (q, i) {
      const p = M.where(q.id) || S.you; W.removeSoldier(q.id, false); b.men.push(q);
      if (i > 15) return;
      const a = X.man({ key: "t" + q.id, s: q, x: p.x, z: p.z, yaw: y, group: "walkoff" }); a.wait = i * 0.15;
      X.go(a, b.x, b.z, { pace: 6, near: 9, track: function () { return b; }, done: function (w) { X.gone(w); } });
    });
    M.after(1.6, function () { M.voice("Where is he going? Where are they all going?"); });
    if (W.events && W.events.nudge) W.events.nudge(-6, s.name + " went over to them");
    W.log(s.name + " went over to " + title(b.name) + " with " + (L.length - 1) + " men.", "bad");
    W.emit("captain:betrayed", { s: s, band: b, n: L.length });
  }

  /* ============================================================ THE FAR FIRE
     events.js's mutiny is still the end of the road. This is the night before
     it: they are round one fire with their backs to you, and somebody is
     standing up. */
  function trouble() {
    const f = F(), E = W.events;
    if (!f.trouble || sc) return false;
    const lead = E.ringleader && E.ringleader(), a = lead && K.actorOf(lead), h = K.here();
    if (!a || !h) return false;
    const cut = E.followers(0.45), L = cut.map(function (s) { return K.actorOf(s); }).filter(function (q) { return q && q !== a && q.role !== "watch" && !q.limp; }).slice(0, 13);
    if (L.length < 2) return false;
    const fr = h.fires[h.fires.length - 1];
    f.trouble = 0; breakUp();
    scene([a].concat(L)); sc.wait = 1; const me = sc;
    X.go(a, fr.x + Math.sin(h.yaw) * 1.6, fr.z + Math.cos(h.yaw) * 1.6, { yaw: h.yaw + Math.PI, then: "scold", pace: 1.6 });
    L.forEach(function (q, i) { const b = h.yaw + Math.PI + (i - L.length / 2) * 0.36, r = 2.7 + (i & 1) * 0.9, x = fr.x + Math.sin(b) * r, z = fr.z + Math.cos(b) * r; X.go(q, x, z, { yaw: Math.atan2(a.to.x - x, a.to.z - z), then: i % 3 ? "sit" : "listen", pace: 1.6 }); });
    const R = ["How many more? Ask him how many more.", "Who here has been paid? Hands up.", "We carry the rifles. We carry the water. He carries what?", "I'm not saying tonight. I'm saying soon."];
    let k = 0; me.tick = function () { if (me.told) return; if (Math.hypot(S.you.x - fr.x, S.you.z - fr.z) < 8) { me.told = 1; meet(); return; } if ((me.wait -= 1 / 60) <= 0) { me.wait = 5; X.say(a, R[k++ % R.length], { important: true, ear: 90 }); } if (me.t > 70 && !me.told) { me.told = 1; endScene(); } };
    const meet = function () {
      a.face = Math.atan2(S.you.x - a.x, S.you.z - a.z); X.act(a, "listen");
      L.forEach(function (q) { q.face = Math.atan2(S.you.x - q.x, S.you.z - q.z); });
      const bonus = Math.round(W.payroll() * 4 + cut.length * 12);
      X.talk([[a, "We were just talking."], [L[0], "He was talking."]], function () {
        if (sc !== me) return;
        rail(lead.name.toUpperCase(), cut.length + " men listening", [
          { label: "SILVER, NOW, TO EVERY MAN", note: "$" + bonus, kind: "hot", off: S.gold < bonus, on: function () { if (!W.pay(bonus)) return; X.snd("coins", a.x, a.z); E.nudge(26, "silver, in every hand, tonight"); E.calm(0); say(L[0], "That'll do me.", "bow"); } },
          { label: "GO, IF YOU'RE GOING", note: cut.length + " men", on: function () { const c = { id: lead.id, t: temperOf(lead), l: 10, why: [] }; const all = [lead].concat(cut.filter(function (s) { return s !== lead; })); walkOut(c, all, [a].concat(L), false); E.nudge(22, "the ones who stayed, stayed on purpose"); E.calm(0); } },
          { label: "TAKE HIM OUT OF THE CAMP", kind: "bad", on: function () { X.gone(a); a.leaving = 1; E.bury(lead, "executed by you"); W.removeSoldier(lead.id, true); S.stats.executed = (S.stats.executed || 0) + 1; E.nudge(-9, "you killed the man they were listening to"); E.calm(-2); Q.feel("executed"); F().dead.push({ name: lead.name, id: lead.id, day: S.day }); } },
          { label: "SIT DOWN WITH THEM", note: "hear it all", on: function () { E.nudge(7, "you sat down and heard it"); E.calm(-1); say(a, "Fine. Then here it is, all of it.", "talk"); } },
        ], function () { E.nudge(-4, "you walked away from it"); });
      });
    };
    M.voice("There's a lot of them round that far fire.");
    return true;
  }
  Q.trouble = function () { F().trouble = 1; };

  /* ============================================================ THE DEAD
     Dug the evening after, where the army is standing, and there for good. */
  let burying = null;
  function burial() {
    const f = F(), h = K.here();
    if (!f.dead.length || !h || sc) return false;
    const L = f.dead.splice(0, f.dead.length), n = Math.min(8, L.length);
    const dig = K.men().filter(function (a) { return !a.out && !a.hold && !a.role && !a.limp; }).slice(0, clamp(n, 2, 4));
    if (dig.length < 2) { f.dead = L; return false; }
    const y = h.yaw - Math.PI / 2, gx = h.x + Math.sin(y) * (h.R + 13), gz = h.z + Math.cos(y) * (h.R + 13), c = Math.cos(y), s = Math.sin(y);
    const spot = []; for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 1.5; spot.push({ x: gx + c * o, z: gz - s * o }); }
    burying = { spot: spot, names: L.map(function (d) { return d.name; }), k: 0, dig: dig, y: y, cap: L.find(function (d) { return d.cap; }), t: 0 };
    dig.forEach(function (a, i) {
      K.borrow(a, "grave");
      const steps = [];
      for (let k = i; k < n; k += dig.length) { const p = spot[k]; steps.push({ x: p.x - Math.sin(y) * 1.05, z: p.z - Math.cos(y) * 1.05, yaw: y, act: "dig", secs: 13, pace: 1.6, beat: function (q) { X.snd("dig", q.x, q.z); }, end: function () { addGrave(p.x, p.z, y, L[k].name); } }); }
      if (!steps.length) steps.push({ x: gx - s * 2.6, z: gz - c * 2.6, yaw: y, act: "listen", secs: 12 });
      X.run(a, steps, function () { if (burying) burying.k++; });
    });
    return true;
  }
  function stepBurial(dt) {
    const b = burying;
    if (!b) return;
    b.t += dt;
    if (!K.on()) { burying = null; return; }
    if (b.st === "stand") return;
    if (b.k >= b.dig.length || b.t > 80) {
      b.st = "stand";
      const near = K.men().filter(function (a) { return !a.out && !a.hold && a.role !== "watch" && !a.limp; }).slice(0, 12), n = b.spot.length, s = Math.sin(b.y), c = Math.cos(b.y), mx = (b.spot[0].x + b.spot[n - 1].x) / 2, mz = (b.spot[0].z + b.spot[n - 1].z) / 2;
      const all = b.dig.concat(near); near.forEach(function (a) { K.borrow(a, "grave"); });
      all.forEach(function (a, i) { const row = (i / 7) | 0, o = (i % 7) - 3; X.go(a, mx - s * (2.4 + row * 1.1) + c * o * 1.0, mz - c * (2.4 + row * 1.1) - s * o * 1.0, { yaw: b.y, then: "bow", pace: 1.5 }); });
      const names = b.names.map(function (q) { return q.split(" ")[0]; }), talk = all[0];
      M.after(9, function () {
        if (!talk || talk.out) { burying = null; return; }
        X.talk([[talk, names.slice(0, 4).join(". ") + (names.length > 4 ? ". And the others." : ".")], [talk, b.cap ? "He would not leave him. That is what they'll say." : pick(["They were good enough. That is a lot.", "Somebody write that down.", "Cover the rifle. He'd want the rifle covered."])]], function () {
          all.forEach(function (a) { if (a.hold === "grave") { K.giveBack(a); X.act(a, "stand"); } }); burying = null;
          if (W.events && W.events.nudge) W.events.nudge(3, "you buried them properly");
        });
      });
    }
  }
  Q.grave = function (x, z, yaw, name) { addGrave(x, z, yaw, name); };
  function addGrave(x, z, yaw, name) { const f = F(); f.graves.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, y: Math.round(yaw * 100) / 100, n: name, d: S.day }); if (f.graves.length > 60) f.graves.shift(); mounds = null; }
  /* mounds with a ring of stones and a board at the head: three meshes for all
     of them, rebuilt when one is added or when you have ridden somewhere else */
  let mounds = null, gT = 0, passed = -9;
  function drawGraves(dt) {
    gT -= dt; if (gT > 0 && mounds) return; gT = 1.5;
    const G = F().graves, near = [];
    for (let i = 0; i < G.length; i++) if (Math.hypot(G[i].x - S.you.x, G[i].z - S.you.z) < 700) near.push(G[i]);
    const key = near.map(function (g) { return g.x + "," + g.z; }).join("|");
    if (mounds && mounds.key === key) {
      if (near.length && S.day - passed > 1 && C.speed() > 2) { const g = near.find(function (q) { return S.day > q.d && Math.hypot(q.x - S.you.x, q.z - S.you.z) < 45; }); if (g) { passed = S.day; M.voice(g.n === "a stranger" ? "Those are the ones nobody knew." : "That's where we put " + g.n.split(" ")[0] + "."); if (W.events && W.events.nudge) W.events.nudge(0.8, "they saw the graves"); } }
      return;
    }
    if (mounds) { CBZ.scene.remove(mounds.g); mounds.g.traverse(function (o) { if (o.isInstancedMesh) o.dispose(); }); }
    const g = new THREE.Group(); mounds = { key: key, g: g };
    if (!near.length) return;
    const P = W.props, a = new THREE.InstancedMesh(geoM || (geoM = P.pillowGeo(0.85, 0.34, 2.0)), P.mat("sand") || P.mat("clay"), near.length), b = new THREE.InstancedMesh(geoS || (geoS = new THREE.IcosahedronGeometry(0.13, 0)), P.mat("rockDark"), near.length * 9), c = new THREE.InstancedMesh(geoB || (geoB = new THREE.BoxGeometry(0.34, 0.75, 0.045).translate(0, 0.3, 0)), P.mat("woodDark"), near.length), d = new THREE.Object3D();
    for (let i = 0; i < near.length; i++) {
      const q = near[i], y = gy(q.x, q.z), s = Math.sin(q.y), k = Math.cos(q.y);
      d.position.set(q.x, y + 0.06, q.z); d.rotation.set(0, q.y, 0); d.scale.set(1, 1, 1); d.updateMatrix(); a.setMatrixAt(i, d.matrix);
      d.position.set(q.x + s * 1.12, y, q.z + k * 1.12); d.rotation.set(0.06, q.y, 0.05 * (i % 3 - 1), "YXZ"); d.updateMatrix(); c.setMatrixAt(i, d.matrix);
      for (let j = 0; j < 9; j++) { const w = j / 9 * TAU, lx = Math.cos(w) * 0.52, lz = Math.sin(w) * 1.08, x = q.x + lx * k + lz * s, z = q.z - lx * s + lz * k, r = 0.8 + W.hash01(i, j, 5) * 0.6; d.position.set(x, gy(x, z) + 0.03, z); d.rotation.set(j, j * 2, i); d.scale.set(r, r * 0.8, r); d.updateMatrix(); b.setMatrixAt(i * 9 + j, d.matrix); }
    }
    [a, b, c].forEach(function (m) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); });
    CBZ.scene.add(g);
  }
  let geoM = null, geoS = null, geoB = null;

  /* ============================================================ THE EVENING'S BUSINESS */
  let bizT = 0;
  function business(dt) {
    const h = K.here();
    if (!h || h.phase !== "evening" || sc || quiet > 0 || burying || spy || (ctx.verbsOpen && ctx.verbsOpen()) || (C.hourRate || 1) > 1.5) return;
    bizT -= dt; if (bizT > 0) return; bizT = 1.5;
    if (S.hour < 6.5 || S.hour > 22.1 || h.t < 14) { if (!(S.hour < 5)) return; }
    if (Q._n !== S.day) { Q._n = S.day; Q._c = 0; }
    const f = F(), L = rows();
    if (burial()) return;
    if (patrolBack()) return;
    if (trouble()) return;
    returns(); if (sc) return;
    const go = L.find(function (c) { return c.l < 20; });
    if (go && leaving(go)) { Q._c += 2; return; }
    if (Q._c >= 3) return;
    const d = L.find(function (c) { return c.p && c.p.k === "pay" && S.day >= c.p.d; });
    if (d && due(d)) { Q._c++; return; }
    if (L.length < wanted() && f.step !== S.day && stepUp()) { Q._c++; return; }
    if (Q._c >= 2) return;
    if (quarrel()) { Q._c++; return; }
    const q = L.filter(function (c) { return !c.p && S.day - c.ask >= 2 && c.l < 88; }).sort(function (a, b) { return a.ask - b.ask || a.l - b.l; });
    for (let i = 0; i < q.length; i++) if (ask(q[i])) { Q._c++; break; }
  }

  let statWas = null;
  function frame(dt) {
    const on = W.phase() === "campaign" && S.you.placed;
    if (!on) return;
    const g = Math.min(0.5, dt * (W.clock ? W.clock.scale() : 1));
    stepScene(g); if (sc && sc.tick) sc.tick();
    drawGraves(g); stepSale();
    if (K.on()) { council(g); business(g); stepSpy(g); stepBurial(g); }
    else { if (coun) breakUp(); burying = null; if (F().patrol && clock() > F().patrol.back && C.speed() < 1) patrolBack(); }
    // what was done on somebody else's screen while you were not looking
    const st = S.stats || {};
    if (statWas) {
      if ((st.executed || 0) > statWas.x) { Q.feel("executed", { wait: 2.5 }); checkPromises("executed"); }
    }
    statWas = statWas || {}; statWas.x = st.executed || 0;
  }

  Q.audit = function () { return { list: rows().map(function (c) { const s = soldier(c.id); return s.name + " " + c.t + " " + Math.round(c.l) + (c.p ? " " + c.p.k + "@" + c.p.d : ""); }), scene: sc ? { t: Math.round(sc.t), open: sc.open, who: sc.who.length } : null, council: coun ? coun.said : null, dead: F().dead.length, graves: F().graves.length, gone: F().gone.length, patrol: !!F().patrol, sale: !!F().sale, spy: !!spy }; };

  W.module("captains", Object.assign(Q, {
    needs: ["campaign", "cast", "march", "camp", "events"],
    boot: function (c) {
      ctx = c; C = W.campaign; X = W.cast; M = W.march; K = W.camp;
      ctx.micro.onFrame(frame, { order: 9, id: "warlord-captains" });
      let unpaid = 0;
      W.on("log", function (r) { if (r && typeof r.text === "string" && r.text.indexOf("could not pay") === 0) unpaid = 1; });
      W.on("dawn", function () {
        Q.feel(unpaid ? "unpaid" : "paid", { quiet: !unpaid, wait: 3 }); unpaid = 0;
        if (K.rested()) Q.feel("slept", { quiet: true }); else if (K.tired() > 18) Q.feel("tired", { quiet: true });
        checkPromises("dawn");
      });
      W.on("battle:end", function (r) {
        if (!r || (r.band && r.band.map)) return;
        const f = F(), dead = r.yourDead || [], n = dead.length + (r.yourSurvivors || []).length, share = n ? dead.length / n : 0;
        for (let i = 0; i < dead.length; i++) f.dead.push({ name: dead[i].name, id: dead[i].id, day: S.day, cap: dead[i].captain ? 1 : 0 });
        // the ones you did not go back for are not carried a week
        if (f.dead.length > 8) f.dead.splice(0, f.dead.length - 8);
        Q.feel(r.outcome === "won" ? (share > 0.25 ? "dear" : "won") : r.outcome === "lost" ? "lost" : "ran", { wait: 3 });
        const van = f.list.find(function (q) { return q.van; }); if (van && r.outcome === "won") van.l = clamp(van.l + 6, 0, 100);
        checkPromises("battle");
        /* THE ONE WHO WOULD NOT LEAVE. You went down and lost, and somebody got
           you out: the most loyal captain you had there, and it cost him. */
        if (r.outcome === "lost") {
          const best = f.list.filter(function (q) { return q.l > 72 && (r.yourSurvivors || []).some(function (s) { return s.id === q.id; }); }).sort(function (a, b) { return b.l - a.l; })[0];
          if (best) { const s = soldier(best.id) || (r.yourSurvivors || []).find(function (q) { return q.id === best.id; }); if (s) { s.wounded = true; s.hp = Math.max(1, Math.round(s.maxHp * 0.15)); S.you.hp = Math.max(S.you.hp || 1, Math.round((S.you.maxHp || 100) * 0.5)); best.l = 96; f.carried = { id: s.id, d: S.day }; } }
        }
      });
      W.on("phase:campaign", function () { const f = F(), v = f.carried; if (!v) return; f.carried = null; const s = soldier(v.id); if (s) M.after(4, function () { voice(s, "You're heavier than you look."); }); });
      W.on("march:left", function () { Q.feel("left", { wait: 4 }); });
      W.on("march:saved", function () { Q.feel("saved", { quiet: true }); checkPromises("saved"); });
      W.on("march:dry", function () { Q.feel("dry", { wait: 5 }); });
      W.on("territory:claim", function (e) { if (!e) return; if (e.to === "you") Q.feel("took", { wait: 3 }); else if (e.from === "you") Q.feel("gave", { quiet: true }); });
      W.on("warlords:ally", function (e) { if (e && (e.a === "you" || e.b === "you")) Q.feel("ally", { quiet: true }); });
      W.on("warlords:break", function (e) { if (e && e.a === "you") Q.feel("broke", { wait: 3 }); });
      const wipe = function () { sc = null; coun = null; spy = null; burying = null; quiet = 0; statWas = null; Q._night = Q._spy = Q._n = null; if (mounds) { CBZ.scene.remove(mounds.g); mounds = null; } };
      W.on("newgame", wipe); W.on("loaded", wipe);
      W.on("phase:leave:campaign", function () { sc = null; coun = null; spy = null; burying = null; X.drop("walkoff"); X.drop("spy"); X.drop("return"); });
    },
  }));
})();
