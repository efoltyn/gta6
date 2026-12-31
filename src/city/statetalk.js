/* ============================================================
   city/statetalk.js — WHAT HE CAME FOR, AND WHAT THE NEXT DAY LOOKS LIKE.

   A head of state sits in front of your desk (city/statevisit.js brought him). He does not wait for your questions: he
   came with two things, a small one and a harder one. You say yes, you meet him half way, or you say no. Then it is
   your turn: help if they ever come for you, money, or he does not go home at all.

   NOTHING HERE IS ONLY A SENTENCE. A trade deal is money in both treasuries every day it runs; a loan leaves yours and
   comes back, or does not; "pull your army back" lowers the readiness the war is fought with; a no to that is his army
   at your border the next day, the General on the telephone, and war two days later if nobody gives way. What the
   people think of it goes through city/politics.js, what the two countries think of each other through
   city/relations.js, and what he thinks of you is city/headsofstate.js: he rings you or he does not on the evening when
   you are on the run (city/presrun.js).

   State is plain data in the world's ledger (cityWorldEnsure().stateVisit: next, deals, massed), saved with it.
   PUBLIC  CBZ.stateTalk = { menu(v), act(v, c, ped), hello(v), ended(v, how), like(cid), demandsFor(cid), massed(cid), morning(), DEM }
   LOAD    after city/headsofstate.js, city/president_meet.js. Read by president_meet.js for a visit of kind "state".
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.stateTalk) return;
  const g = CBZ.game || (CBZ.game = {});
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function HS() { return CBZ.headsOfState || null; }
  function seat() { const h = CBZ.presidency && CBZ.presidency.seat ? safe(function () { return CBZ.presidency.seat(); }, null) : null; return h && h.id ? h : null; }
  function rec(id) { return CBZ.polity && CBZ.polity.get ? safe(function () { return CBZ.polity.get(id); }, null) : null; }
  function mil(id) { return CBZ.polwar && CBZ.polwar.militaryOf ? safe(function () { return CBZ.polwar.militaryOf(id); }, null) : null; }
  function day() { return CBZ.dayCount ? CBZ.dayCount() | 0 : CBZ.worldDay ? CBZ.worldDay() | 0 : 0; }      // (the sun, not the pace clock: "the next morning" is a morning)
  function book() { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g, b = w.stateVisit || (w.stateVisit = {}); b.done = b.done || []; b.next = b.next || []; b.deals = b.deals || []; b.massed = b.massed || {}; return b; }
  function rel(a, b) { return CBZ.relations && CBZ.relations.get ? safe(function () { return +CBZ.relations.get(a, b); }, 0) : 0; }
  function move(cid, kind, n) { const h = seat(); if (h && CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(h.id, cid, kind, n); }); }
  function people(o) { const P = CBZ.politics; if (P && P.event) safe(function () { P.event("statevisit", o); }); }
  function news(t, sub) { const O = CBZ.presidentOffice; if (O && O.news) safe(function () { O.news(t, { kind: "breaking", cat: "WORLD", sub: sub || "" }); }); }
  function money(n) { return "$" + Math.round(+n || 0).toLocaleString("en-US"); }
  function name(cid) { const r = rec(cid); return (r && r.name) || String(cid); }
  function ready(id, d) { const m = mil(id); if (m) m.readiness = clamp((+m.readiness || 0.5) + d, 0.05, 1); }
  function pay(from, to, n) { const a = rec(from), b = rec(to); n = Math.min(n, Math.max(0, (a && a.treasury) || 0)); if (a) a.treasury = (a.treasury || 0) - n; if (b) b.treasury = (b.treasury || 0) + n; return n; }
  function later(days, o) { o.day = day() + days; book().next.push(o); }
  function like(cid) { const h = seat(), H = HS(); return clamp(50 + (h ? rel(h.id, cid) : 0) * 0.4 + (H ? H.mem(cid).like || 0 : 0) * 0.5, 0, 100); }
  // the one he is afraid of: the country he gets on with worst, and it is not you
  function rival(cid) { const h = seat(), L = CBZ.polity && CBZ.polity.list ? safe(function () { return CBZ.polity.list("country"); }, []) : []; let b = null, bv = 1e9; L.forEach(function (r) { if (!r || r.id === cid || (h && r.id === h.id) || r.dissolved || /_rebels_/.test(r.id)) return; const v = rel(cid, r.id); if (v < bv) { bv = v; b = r.id; } }); return b; }
  function loanSum() { const h = seat(), r = h && rec(h.id), t = (r && r.treasury) || 0; return clamp(Math.round(t * 0.2 / 5000) * 5000, 10000, 60000); }
  function allied(cid) { const m = HS() && HS().mem(cid); return !!(m && m.ally != null); }

  /* (Every sentence of his fits in one breath, 56 characters, systems/speech.js pieces; the last breath stands over the
     three answers, so it has to say what he wants. "At home. Pull it back." stood there once.) */
  /* ---- THE DEMANDS ---------------------------------------------------------------------------------------------------
     soft: what he opens with; hard: what he really came for. `ok`: whether it makes sense today. yes / half / no: what it
     does now, and what comes the next morning (later). half can be turned down by somebody who does not like you. */
  const DEM = {
    trade: { soft: 1, ok: function (c) { return !book().deals.some(function (d) { return d.cid === c; }); },
      ask: function (c) { return "You buy your steel from somebody else, and I'd like you to buy ours. Drop the tariff on our steel and we've got a deal."; }, opt: ["Accept", "Trade both ways", "Reject"],
      yes: function (c) { move(c, "trade", 14); later(1, { k: "deal", cid: c, ours: 0, his: 1800, days: 10 }); }, half: function (c) { move(c, "trade", 10); later(1, { k: "deal", cid: c, ours: 1200, his: 1200, days: 10 }); }, no: function (c) { move(c, "insult", 6); } },
    loan: { soft: 1, ok: function (c) { const h = seat(), r = h && rec(h.id); return !!(r && r.treasury >= 20000) && !book().next.some(function (n) { return n.k === "back" && n.cid === c; }); },
      ask: function (c) { return "We're trying to build a railroad, and no bank will give us the money. Could you lend us " + money(loanSum()) + "?"; }, opt: ["Accept", "Lend half", "Reject"],
      yes: function (c) { lend(c, loanSum()); }, half: function (c) { lend(c, loanSum() / 2); }, no: function (c) { move(c, "insult", 5); } },
    sorry: { soft: 1, ok: function (c) { const h = seat(); return !!h && rel(h.id, c) < -12; },
      ask: function (c) { return "You've said some pretty insulting things about my country. I want you to apologize publicly."; }, opt: ["Accept", "Apologize here", "Reject"],
      yes: function (c) { move(c, "trade", 22); later(1, { k: "sorry", cid: c }); }, half: function (c) { move(c, "trade", 8); }, no: function (c) { move(c, "insult", 12); } },
    withdraw: { ok: function (c) { const h = seat(), m = h && mil(h.id); return !!(m && m.readiness > 0.3); },
      ask: function (c) { return "Your tanks are parked right on our border, and my people are scared. I need you to pull them back."; }, opt: ["Accept", "Both pull back", "Reject"],
      yes: function (c) { move(c, "trade", 14); ready(seat().id, -0.15); later(1, { k: "withdraw", cid: c }); }, half: function (c) { move(c, "trade", 10); ready(seat().id, -0.08); ready(c, -0.12); later(1, { k: "bothback", cid: c }); }, no: function (c) { move(c, "border", 10); later(1, { k: "mass", cid: c }); } },
    stand: { ok: function (c) { return !allied(c) && !!rival(c); },
      ask: function (c) { return name(rival(c)) + " is building up its army, and I think they're going to attack us. If they do, will you help us?"; }, opt: ["Accept", "Send weapons", "Reject"],
      yes: function (c) { const x = rival(c); move(c, "aid", 18); HS().mem(c).ally = day(); later(1, { k: "ally", cid: c, x: x }); }, half: function (c) { const h = seat(), a = h && mil(h.id), b = mil(c), n = a ? Math.min(4, a.missiles | 0) : 0; if (n) { a.missiles -= n; if (b) b.missiles = (b.missiles || 0) + n; } move(c, "aid", 11); later(1, { k: "arms", cid: c, x: rival(c) }); }, no: function (c) { move(c, "insult", 8); } },
    paper: { ok: function (c) { const m = HS().mem(c); return !(m.said && m.said.paper != null); },
      ask: function (c) { return "One of your newspapers keeps printing lies about me. I want you to shut it down."; }, opt: ["Accept", "Ask the editor", "Reject"],
      yes: function (c) { move(c, "aid", 14); HS().feel(c, 0, "paper"); later(1, { k: "paper", cid: c }); }, half: function (c) { move(c, "trade", 4); later(1, { k: "editor", cid: c }); }, no: function (c) { move(c, "insult", 6); people({ all: 0.6 }); } },
  };
  const FEEL = { yes: 9, half: 3, no: -8 };
  function lend(c, n) { n = pay(seat().id, c, n); move(c, "aid", 14); later(1, { k: "lent", cid: c, sum: n }); later(6, { k: "back", cid: c, sum: n }); }
  // two of them, the same two all evening: one small, one hard
  function demandsFor(cid) {
    const H = HS(), h = H && H.of(cid); if (!h) return []; const z = H._hash ? H._hash(h.sid + ":" + day()) : day(), S = [], D = []; for (const k in DEM) { if (safe(function () { return DEM[k].ok(cid); }, false)) (DEM[k].soft ? S : D).push(k); }
    if (S.indexOf("sorry") >= 0) S.splice(0, S.length, "sorry"); const a = S.length ? S[z % S.length] : null, b = D.length ? D[(z >>> 5) % D.length] : null; return [a, b].filter(Boolean);
  }

  // ---- the talk (city/president_meet.js hands it over) -----------------------------------------------------------------
  function cidOf(v) { return String(v.id).slice(6); }
  // A minister can sign a trade accord or negotiate an apology. A private
  // emissary can restore a channel, but cannot commit the state to a war.
  function set(v) {
    if (v.dem) return v;
    const id = cidOf(v), role = v.head?.role;
    if (role === "envoy") v.dem = ["channel"];
    else if (role === "minister") v.dem = [DEM.sorry.ok(id) ? "sorry" : DEM.trade.ok(id) ? "trade" : "channel"];
    else if (v.away && CBZ.polwar?.activeWarFor?.(id)?.sides?.includes(seat()?.id)) v.dem = ["peace"];
    else v.dem = demandsFor(id);
    v.i = 0; v.nos = 0; v.did = [];
    return v;
  }
  DEM.channel = {
    ok: () => false, soft:1,
    ask: () => "This stays between us. We'd like to be able to call you directly when something comes up. Can we set that up?",
    opt: ["Open the line","Through staff","Decline"],
    yes: function (c) {
      const m = HS().mem(c);
      m.channel = day();
      if (m.said) delete m.said.phoneThreat;
      move(c,"trade",7);
    },
    half: function (c) { move(c,"trade",3); },
    no: function (c) { move(c,"insult",2); }
  };
  DEM.peace = {
    ok: () => false,
    ask: () => "People are dying on both sides. Can we end this war today?",
    opt: ["Make peace","Keep talking","Walk away"],
    yes: function (c) {
      if (CBZ.polwar?.activeWarFor?.(c)?.sides?.includes(seat()?.id)) CBZ.polwar.makePeace(c);
    },
    half: function (c) { move(c,"trade",4); },
    no: function (c) { move(c,"insult",7); }
  };
  function hello(v) { set(v); const c = cidOf(v), H = HS(); v.step = v.dem.length ? "dem" : "yours"; return v.dem.length ? H.say(c, v.dem.length > 1 ? "first" : "only") + " " + DEM[v.dem[0]].ask(c) : H.say(c, "yours"); }
  // what he asks for is his question: Accept, Reject. Half way, and everything you want of him, you say (read below)
  function menu(v) {
    set(v); if (v.step === "root") v.step = v.i < v.dem.length ? "dem" : "yours";
    if (v.step === "dem") return [{ id: "d:yes", label: "Accept" }, { id: "d:no", label: "Reject" }];
    return [{ id: "say", label: "Speak" }, { id: "bye", label: v.away ? "End talks" : "End dinner" }];
  }
  function read(v, t) {
    set(v); const role = v.head && v.head.role;
    if (v.step === "dem" && /\b(?:half ?way|half|compromise|in the middle|some of it|not all|partly|a part of it|let'?s talk about it|later)\b/.test(t)) return "d:half";
    if (v.step === "dem") { if (/^ (?:yes|yeah|ok|okay|fine|agreed|deal|you have it|i accept|done)\b/.test(t)) return "d:yes"; if (/^ (?:no|never|nope|not a chance|i refuse|forget it|out of the question)\b/.test(t)) return "d:no"; }
    if (role) return null;
    if (v.slip && v.slip !== 1 && /\b(?:who told|vice president|my vp|my deputy|what did (?:he|she) say|when did you (?:talk|speak)|behind my back)\b/.test(t)) return "y:vp";
    if (HS().mem(cidOf(v)).promise == null && /\b(?:refuge|asylum|take me in|hide me|a place to go|shelter|if they (?:ever )?come for me|if i have to run|if i fall)\b/.test(t)) return "y:help";
    if (/\b(?:we need|i need|can you give|help us with|could you spare|lend us|give us)\b.*\b(?:money|cash|a loan|funds)\b/.test(t)) return "y:money";
    return null;
  }
  function words(v) {
    set(v); const m = HS().mem(cidOf(v)), L = [];
    if (v.step === "dem") return ["Let's meet halfway", "$20,000 from the treasury and you drop it", "Not a chance"];
    if (v.slip && v.slip !== 1) L.push("When did you talk to my deputy?"); if (m.promise == null) L.push("If they ever come for me, will you take me in?"); L.push("We need money. Can you help us with cash?", "Sign a defense pact and I'll send you 40 rifles", "You're under arrest"); return L.slice(0, 3);
  }
  function act(v, c, ped) {
    set(v); const id = cidOf(v), H = HS();
    if (v.head?.role && (v.step !== "dem" || !/^d:(yes|half|no)$/.test(c))) return null;
    if (c.indexOf("d:") === 0) {
      let a = c.slice(2); const k = v.dem[v.i], D = DEM[k]; let line;
      // half way: he takes it, or he hears a no in it
      if (k !== "peace" && k !== "channel" && a === "half" && like(id) < 30) { a = "no"; line = H.say(id, "nohalf"); }
      safe(function () { D[a](id); }); H.feel(id, FEEL[a] * (D.soft ? 0.8 : 1.3), a === "no" ? "no" : null); v.did.push(k + ":" + a); if (a === "no") v.nos++; line = line || H.say(id, v.last === a ? a + "2" : a); v.last = a; v.i++;
      if (k === "peace") return {line:a === "yes" ? "Good. I'll order a ceasefire right now." : a === "half" ? "Okay. Let's have our people keep talking." : "Then we don't have a deal.", end:true, how:"done"};
      if (v.head?.role) return {line:k === "channel" && a === "yes" ? "Great. I'll have it set up tonight." : "Okay. I'll pass that along.", end:true, how:"done"};
      // your own deputy has talked to him, and he lets it slip (city/statetrouble.js)
      const q = a !== "yes" && !v.slip && CBZ.stateTrouble ? CBZ.stateTrouble.vp(id) : null; if (q) { v.slip = q.name; line = q.slip; }
      // two times no, to somebody who had little patience with you: he gets up
      if (v.nos >= 2 && like(id) < (H.of(id).manner === "loud" ? 60 : H.of(id).manner === "warm" ? 34 : 46)) { return { line: H.say(id, "storm"), end: true, how: "stormed" }; }
      if (v.i < v.dem.length) { v.step = "dem"; return { line: line + " " + H.say(id, "second") + " " + DEM[v.dem[v.i]].ask(id) }; }
      v.step = "yours"; return { line: line + " " + H.say(id, "yours") };
    }
    if (c === "y:vp") { v.slip = 1; return { line: (CBZ.stateTrouble && CBZ.stateTrouble.askedVp(id)) || H.say(id, "yours") }; }
    const go = function (l) { return { line: l + " " + H.say(id, "leave"), end: true, how: "done" }; };
    if (c === "y:help") { if (like(id) < 58) { H.feel(id, -2); return go(H.say(id, "nohelp")); } H.mem(id).promise = day(); return go(H.say(id, "help")); }
    if (c === "y:money") { const r = rec(id), h = seat(), n = Math.round(clamp(((r && r.treasury) || 0) * 0.12, 0, 40000) / 1000) * 1000; if (like(id) < 62 || n < 4000 || !h) { H.feel(id, -4); return go(H.say(id, "nomoney")); } pay(id, h.id, n); H.feel(id, -8, "money"); later(1, { k: "gift", cid: id, sum: n }); return go(money(n) + ". " + H.say(id, "money")); }
    if (c === "y:none" || c === "bye") return { line: H.say(id, "leave"), end: true, how: "done" };
    return null;                                                    // (taking him away is the Secret Service's business: president_meet.js detain)
  }
  // how the evening ended, besides what was said
  function ended(v, how) {
    const id = cidOf(v), H = HS(), h = v.head || (H && H.of(id)); if (!h || v.ended9) return;      // (v.head: who he was; if he is dead somebody else has his chair already)
    v.ended9 = how; const n = h.name + " of " + h.country;
    if (v.away && (how === "stormed" || how === "walkedout")) {
      move(id,"insult",9); H.feel(id,-10,"stormed");
      news("Talks break down in " + v.venue, h.full + " and the President fail to reach an agreement");
      return;
    }
    if (how === "stormed") { move(id, "insult", 14); H.feel(id, -10, "stormed"); news(h.name + " walks out of White House meeting", h.country + ": \"This conversation is over\""); if (!has("mass", id)) later(1, { k: rel(seat() ? seat().id : "", id) < -10 ? "mass" : "recall", cid: id }); }
    else if (how === "kept" || how === "walkedout") { move(id, "insult", 8); H.feel(id, -10, "waited"); news(h.name + " leaves White House after President doesn't show", h.country); }
    else if (how === "detained") { move(id, "insult", 45); H.feel(id, -60, "held"); news("President orders visiting leader arrested", n); people({ all: -3, scandal: 10, groups: { nat: 5 } }); later(1, { k: "mass", cid: id, hard: 1 }); }
    else if (how === "died") died(id, h);
  }
  function died(id, h) { const b = book(); if (b.dead === h.sid) return; b.dead = h.sid;
    if (h.role) {
      move(id,"insult",40); HS().feel(id,-35,"lostDelegate");
      news(h.full + " killed during talks", h.country + " recalls its delegation");
      people({all:-3,scandal:10});
      return;
    }
    move(id, "war", 60); news(h.full + " killed during White House visit", "He was there as the President's guest".replace("He", h.gender === "f" ? "She" : "He")); people({ all: -4, scandal: 12 }); later(1, { k: "war", cid: id, why: "guest" }); }
  function has(k, cid) { return book().next.some(function (n) { return n.k === k && n.cid === cid; }); }

  // ---- the next morning ------------------------------------------------------------------------------------------------
  function general(cid, m) {
    const A = CBZ.phoneApps, S = CBZ.presidentStaff, who = S && S.who ? safe(function () { return S.who("general"); }, null) : null, L = A && A.contacts ? safe(function () { return A.contacts(); }, []).filter(function (c) { return c.id === "general"; })[0] : null, n = mil(cid); if (!A || !A.ring) return;
    const line = name(cid) + " just moved troops to our border, sir. " + (n && n.soldiers ? Math.round(n.soldiers * 0.4).toLocaleString("en-US") + " of them, just since this morning. " : "") + "What do you want us to do?";
    A.ring({ key: "mass:" + cid + ":" + day(), id: "general", name: (L && L.name) || (who && who.name) || "The General", role: "General", line: line, voicemail: "Sir, we've got foreign troops on our border. Please call me back.", choices: [
      { id: "ours", label: "Send army", run: function () { const h = seat(); if (!h) return { ok: false, why: "Who is this?" }; ready(h.id, 0.15); move(cid, "border", 6); people({ groups: { nat: 3, soc: -2 } }); m.ours = day(); news("President sends troops to the border with " + name(cid), "General says the move is a precaution"); return { ok: true, line: "Yes, sir. They'll be there by tonight." }; } },
      { id: "give", label: "Give in", run: function () { const h = seat(); if (!h) return { ok: false, why: "Who is this?" }; ready(h.id, -0.12); move(cid, "trade", 18); HS().feel(cid, 8); people({ groups: { nat: -5, fas: -4 } }); m.off = true; return { ok: true, line: "Yes, sir. I'll tell them we're pulling back. The troops aren't going to like it." }; } },
      { id: "wait", label: "Wait", run: function () { return { ok: true, line: "Okay, sir. We'll keep watching them." }; } }] });
  }
  const NEXT = {
    deal: function (n) { book().deals.push({ cid: n.cid, ours: n.ours, his: n.his, left: n.days }); if (n.ours) { news("President signs free trade deal with " + name(n.cid), "Expected to bring in " + money(n.ours) + " a day"); people({ all: 0.6 }); } else { news("President drops tariffs on steel from " + name(n.cid), "Steelworkers' union says jobs will be lost"); people({ groups: { rep: 2, soc: -3, nat: -3 } }); } },
    lent: function (n) { news(money(n.sum) + " loan approved for a railroad in " + name(n.cid), "Critics ask why the money isn't being spent at home"); people({ groups: { nat: -2.5, rep: -1 } }); },
    back: function (n) { const h = seat(); if (!h) return; if ((HS().mem(n.cid).like || 0) >= 0) { const p = pay(n.cid, h.id, n.sum * 1.1); news(name(n.cid) + " repays its loan", "The treasury gets back " + money(p)); people({ all: 0.6 }); } else { move(n.cid, "insult", 4); news(name(n.cid) + " defaults on its loan", "The " + money(n.sum) + " is unlikely to be paid back"); people({ all: -0.8 }); } },
    gift: function (n) { news(name(n.cid) + " sends the country financial aid", "The payment is worth " + money(n.sum)); },
    sorry: function (n) { news("President apologizes to " + name(n.cid), "\"I said some things I shouldn't have said\""); people({ all: -0.6, groups: { nat: -4, fas: -3, dem: 2 } }); },
    withdraw: function (n) { news("President pulls troops back from the border with " + name(n.cid), "The General declined to comment"); people({ groups: { nat: -4, soc: 2 } }); if (CBZ.politics && CBZ.politics.instNudge) safe(function () { CBZ.politics.instNudge("army", -4); }); },
    bothback: function (n) { news("Both sides pull troops back from the border", "The President and " + name(n.cid) + " reach an agreement"); people({ all: 1 }); },
    ally: function (n) { news("President promises to defend " + name(n.cid), name(n.x) + " calls it a provocation"); move(n.x, "insult", 16); people({ groups: { nat: 2, soc: -2 } }); angry(n.x, n.cid); },
    arms: function (n) { news("President sends missiles to " + name(n.cid), name(n.x) + " condemns the move"); move(n.x, "insult", 9); },
    paper: function (n) { news("President orders The Courier shut down", "Sources say " + name(n.cid) + " asked for it"); people({ all: -2, scandal: 9, groups: { fas: 3 } }); },
    editor: function (n) { news("The Courier says the President pressured its editor", "Paper says it was asked to go easier on " + name(n.cid)); people({ scandal: 3 }); },
    recall: function (n) { news(name(n.cid) + " recalls its ambassador"); },
    mass: function (n) { const m = book().massed[n.cid] = { day: day() }; ready(n.cid, 0.25); move(n.cid, "border", n.hard ? 20 : 10); news(name(n.cid) + " sends troops to the border", "The General says the army is watching closely"); general(n.cid, m); later(2, { k: "line", cid: n.cid, hard: n.hard || 0 }); },
    // two days they have looked at each other
    line: function (n) { const h = seat(), m = book().massed[n.cid]; delete book().massed[n.cid]; if (!h || !m) return; if (!m.off && rel(h.id, n.cid) <= (n.hard ? -20 : -45)) { war(n.cid, h.id); return; } ready(n.cid, -0.15); news(name(n.cid) + " pulls its troops back from the border", m.off ? "The President had already backed down" : "No shots were fired"); },
    // your guest is dead. If the Bureau found out this morning who had paid for it, the war is theirs and not yours
    war: function (n) { const h = seat(), p = book().paid; if (!h) return; if (p && p.cid === n.cid && p.day === day() && war(n.cid, p.x)) { news(name(n.cid) + " declares war on " + name(p.x), "It blames them for the White House assassination"); return; } war(n.cid, h.id); },
    // who had paid the man on the lawn (city/statetrouble.js)
    gunman: function (n) { if (!n.x) { news("White House gunman refuses to talk", "The Bureau is still investigating who hired him"); return; } if (CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(n.cid, n.x, "insult", 30); }); move(n.x, "insult", 12); if (n.how === "dead") book().paid = { cid: n.cid, x: n.x, day: day() }; news("White House gunman was paid by " + name(n.x), n.how === "before" ? "Agents caught him before he could fire" : n.how === "alive" ? name(n.cid) + " calls it an act of war" : "The visiting leader was killed in the attack"); },
    // you know, and your deputy knows that you know
    vp: function (n) {
      const S = CBZ.presidentStaff, A = CBZ.phoneApps, r = CBZ.stateTrouble && CBZ.stateTrouble.vpRec(); if (!A || !A.ring || !r || r.name !== n.name) return; const low = CBZ.presidentMeet && CBZ.presidentMeet._like ? safe(function () { return +CBZ.presidentMeet._like("vp"); }, 60) < 45 : false, nudge = function (d) { if (S && S.nudge) safe(function () { S.nudge("vp", d); }); };
      A.ring({ key: "vpdinner:" + day(), id: "vp", name: r.name, role: "Vice President", line: "I hear the dinner with " + name(n.cid) + " went well. Did they say anything about me?", voicemail: "Just wondering how the dinner was.", choices: [
        { id: "know", label: "Confront", run: function () { nudge(low ? -14 : 12); return { ok: true, line: low ? "So you know. Then you should also know I'm not the only one who thinks you need to go." : "It was a mistake. I should have told you. It won't happen again." }; } },
        { id: "out", label: "Fire", run: function () { const q = S && S.dismiss ? safe(function () { return S.dismiss("vp", { via: "phone" }); }, null) : null; if (q && q.ok) { news("President fires Vice President", r.name + " secretly met with officials from " + name(n.cid)); return { ok: true, line: q.line || "You're making a big mistake." }; } nudge(-18); return { ok: false, why: (q && q.why) || "I was elected too. You can't fire me." }; } },
        { id: "nothing", label: "Say nothing", run: function () { return { ok: true, line: "Okay. Good. That's good." }; } }] });
    },
  };
  function war(a, b) { const W = CBZ.polwar; if (!W || !W.declareWar || (W.activeWarFor && (W.activeWarFor(a) || W.activeWarFor(b)))) return false; return !!safe(function () { return W.declareWar(a, b, {}); }, null); }
  // the other one rings, and he is not amused
  function angry(x, cid) {
    const A = CBZ.phoneApps, H = HS(), h = H && H.of(x); if (!A || !A.ring || !h) return; A.ring({ key: "angry:" + x + ":" + day(), id: "leader:" + x, name: h.display, role: h.country, line: "You promised " + name(cid) + " you'd fight us if we went to war? Did you think I wouldn't find out?", voicemail: "We need to talk about what you promised " + name(cid) + ". Call me back.", choices: [
      { id: "calm", label: "Back down", run: function () { move(x, "trade", 6); return { ok: true, line: "Good. I'm glad to hear it." }; } }, { id: "stand", label: "Stand firm", run: function () { H.feel(x, -8); move(x, "insult", 8); return { ok: true, line: "Okay. Then I know who my friends are." }; } }] });
  }
  function morning() {
    const b = book(), d = day(), h = seat(); if (!h) { b.next = []; b.deals = []; b.massed = {}; return; }                         // (what you promised is not the next one's to keep)
    if (b.day !== d) { if (b.day != null && d > b.day) for (let i = b.deals.length - 1; i >= 0; i--) { const q = b.deals[i], a = rec(h.id), c = rec(q.cid), n = Math.min(q.left, d - b.day); if (a) a.treasury = (a.treasury || 0) + q.ours * n; if (c) c.treasury = (c.treasury || 0) + q.his * n; if ((q.left -= n) <= 0 || rel(h.id, q.cid) < -50) b.deals.splice(i, 1); } b.day = d; }
    const L = b.next.filter(function (n) { return n.day <= d; }); if (!L.length) return; b.next = b.next.filter(function (n) { return n.day > d; }); L.sort(function (a, c) { return (c.k === "gunman") - (a.k === "gunman"); }); L.forEach(function (n) { if (NEXT[n.k] && (rec(n.cid) || n.k === "war")) safe(function () { NEXT[n.k](n); }); });
  }
  let acc = 0; if (CBZ.onUpdate) CBZ.onUpdate(36.66, function (dt) { if (!(g && g.mode === "city" && g.state === "playing") || (acc += dt || 0) < 1.5) return; acc = 0; morning(); });

  CBZ.stateTalk = { menu: menu, act: act, read: read, words: words, hello: hello, ended: ended, like: like, demandsFor: demandsFor, rival: rival, massed: function (cid) { const m = book().massed; return cid ? m[cid] || null : m; }, morning: morning, died: function (cid, h) { h = h || HS().of(cid); if (h) died(cid, h); }, DEM: DEM };
})();
