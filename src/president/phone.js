/* ============================================================
   president/phone.js — THE REAL WORLD ON HIS PHONE.

   The phone in his pocket is Gang City's (city/phone.js, phone_apps.js,
   holler.js). In this game the people on it are this world's:

     CALLS    the leaders that matter to you today, by their real offices. He
              says how things stand and what he needs; you put a paper to him,
              warn him, or talk him into stopping a war. Your General, your
              Treasury, the bank and the trade office answer from the same
              numbers the book prints.
     HOLLER   what citizens and governments post about what really happened
              (president/holler.js), and what you post: every post is the act
              (world.js "post", "war", "peace", "deal", "alliance").
     TEXTS    the people who write rather than walk in.

   Nothing is decided here. Every answer is an order through presGame.submit,
   so in a room of presidents the host still runs the day.

   Seams used: CBZ.phoneBook (phone_apps.js), CBZ.presLand (holler.js reads it
   where it would read Frontier's countries), holler.add / dm / kind.
   PUBLIC  CBZ.presPhone = { day(S, me), near() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.presPhone) return;
  const PW = function () { return CBZ.presWorld; }, H = function () { return CBZ.presHoller; }, PP = function () { return CBZ.presPapers; };
  const G = function () { return CBZ.presGame && CBZ.presGame.on ? CBZ.presGame : null; };
  // the world and my chair in it, or null once I am out of it
  function W() { const g = G(), S = g && g.state(), me = g ? g.me() : -1; return S && S.c[me] && !S.c[me].out ? { S: S, me: me, c: S.c[me] } : null; }
  function submit(a) { const g = G(); return g ? g.submit(a) : null; }

  /* WHO MATTERS TODAY: whoever I fight, whoever stands on my border, whoever
     is waiting for an answer, my neighbours, my friends, and the big ones. */
  let NEAR = [], NEAR_AT = "", ROWS = [];
  function near() {
    const w = W(); if (!w) return [];
    const S = w.S, c = w.c, key = S.day + ":" + w.me + ":" + c.war.length + ":" + c.allies.length + ":" + c.matters.length;
    if (key === NEAR_AT) return NEAR;
    let top = 1; for (const o of S.c) if (o.gdp > top) top = o.gdp;
    const L = [];
    for (const o of S.c) {
      if (!o.alive || o.id === w.me) continue;
      let s = 34 * Math.sqrt(o.gdp / top) + Math.abs(S.rel[w.me][o.id]) / 5;
      if (c.war.indexOf(o.id) >= 0) s += 200;
      if (o.mob && o.mob.t === w.me || c.mob && c.mob.t === o.id) s += 150;
      if (c.matters.some(function (m) { return m.from === "leader:" + o.id; })) s += 120;
      if (PW().neighbours(S, w.me, o.id)) s += 26;
      if (c.allies.indexOf(o.id) >= 0) s += 12;
      if (o.lord === w.me) s += 20;
      L.push({ id: o.id, s: s });
    }
    L.sort(function (a, b) { return b.s - a.s || a.id - b.id; });
    NEAR = L.slice(0, 16).map(function (q) { return q.id; }); NEAR_AT = key;
    ROWS = NEAR.map(function (i) { return { id: "c:" + S.c[i].key, i: i, name: S.c[i].short }; });
    return NEAR;
  }
  function rows() { near(); return W() ? ROWS : []; }
  // every country there is, for what he names in his own words; the near ones first
  function all() { const w = W(); if (!w) return []; near(); return ROWS.concat(w.S.c.filter(function (o) { return o.alive && o.id !== w.me && NEAR.indexOf(o.id) < 0; }).map(function (o) { return { id: "c:" + o.key, i: o.id, name: o.short }; })); }

  // ============================================================ ON THE LINE
  // a paper in half a line: what we give, for what we get
  function bit(S, t, me) {
    const h = H(), my = t.by === me ? "our " : "their ";
    switch (t.k) {
      case "deal": return "free trade"; case "pact": return "an alliance"; case "nonagg": return "no attack on either side"; case "border": return "the border settled";
      case "tariff0": return my + "tariffs off"; case "lift": return "sanctions off"; case "supply": return my + h.goodName(t.g);
      case "loan": return "a " + h.money(t.amt) + " loan"; case "cash": return h.money(t.amt); case "arms": return my + "weapons"; case "base": return "a base there";
      case "freeze": return my + "bomb stopped"; case "cede": return h.pname(S, t.p); case "gate": return "the border held"; case "stopArms": return "no weapons for " + h.the(S, t.u);
      case "quit": return my + "pact with " + h.the(S, t.u) + " ended"; case "pump": return "more oil pumped";
    }
    return "";
  }
  function paper(S, terms, me) {
    const both = H().BOTH, give = [], get = [], shared = [];
    terms.forEach(function (t) { const s = bit(S, t, me); if (s) (both[t.k] ? shared : t.by === me ? give : get).push(s); });
    const a = give.concat(shared.splice(0, give.length ? 0 : 1)), b = get.concat(shared);
    return H().cap1(a.join(" and ") + (b.length ? (a.length ? " for " : "") + b.join(" and ") : ""));
  }
  const pick = function (a, S, id) { return a[(S.day * 7 + id * 13) % a.length]; };
  function greet(w, o) {
    const S = w.S, h = H(), r = S.rel[w.me][o.id];
    if (w.c.war.indexOf(o.id) >= 0) return o.will != null && o.will < 30 ? "Everybody here wants this war over. Do you have an offer?" : pick(["You've got a lot of nerve calling me.", "What do you want?", "Are you calling to end this?"], S, o.id);
    if (o.mob && o.mob.t === w.me) return "You've seen where my army is.";
    if (w.c.mob && w.c.mob.t === o.id) return "Pull your army off my border, and then we'll talk.";
    if (o.lord === w.me) return "What do you need?";
    const A = PW().aims ? PW().aims(S, o)[0] : null, need = A && A.w > 0.3 && h.want ? " " + h.want(S, o.id, A.k, w.me) : "";
    return (r > 40 ? pick(["It's good to hear from you.", "I was just about to call you.", "My friend."], S, o.id) : r > -10 ? pick(["Go ahead.", "Hi. What can I do for you?"], S, o.id) : r > -45 ? "I didn't expect to hear from you." : "I've only got a minute.") + need;
  }
  function answerTo(r, o, S, yes, no) {
    if (!r) return { ok: false, why: "The line went dead." };
    if (r.queued || r.pending) return { ok: true, line: "I'll call you back." };
    if (r.ok) return { ok: true, line: r.counter ? "Almost. I'll send you what I'd need." : yes };
    return { ok: false, why: r.why === "refused" ? "You haven't moved your troops, so no." : r.why === "no" ? no : PP().why(r) };
  }
  function offers(w, o) {
    const L = (PW().menu ? PW().menu(w.S, w.me, o.id) : []).slice(0, 4);
    if (!L.length) return { ok: false, why: "We don't have anything to negotiate right now." };
    return { ok: true, pending: true, line: "What are you offering?", choices: L.map(function (p, i) {
      return { id: "of" + i, label: paper(w.S, p.terms, w.me), run: function () { return answerTo(submit({ type: "offer", t: o.id, terms: p.terms }), o, w.S, "Great. I'll have my people send the paperwork.", pick(["No, that's not enough.", "No. You know what I want.", "Call me back when you've got a better offer."], w.S, o.id)); } };
    }).concat([{ id: "of-no", label: "Never mind", run: function () { return { ok: true, line: "So why'd you call?" }; } }]) };
  }
  function stop(w, o, terms) {
    const held = w.S.p.filter(function (p) { return p.owner === o.id && p.ctl === w.me; }).sort(function (a, b) { return b.pop - a.pop; })[0];
    return answerTo(submit({ type: "peace", t: o.id, terms: terms }), o, w.S, "Okay. We'll stop shooting at midnight.", held ? "Not while you're still in " + held.name + "." : "Not yet.");
  }
  function talks(key, host, counter) {
    const w = W(), other = w?.S.c.find(q => q.key === key);
    if (!w || !other) return {ok:false,why:"The line went dead."};
    const r = PW().visitReply(w.S,w.c,other,host);
    if (r.refused) return {ok:false,why:r.line};
    if (r.host !== host) {
      if (counter) return {ok:false,why:"We're going to need to reschedule."};
      return {pending:true,why:r.line,choices:[
        {id:"accept",label:"Accept",run:()=>talks(key,r.host,true)},
        {id:"decline",label:"Decline",run:()=>({ok:true,line:"Another time."})}
      ]};
    }
    const sent = submit({type:"audience",t:other.id,host});
    return sent?.ok ? {ok:true,line:sent.queued ? "I'll check with my office." : r.line} : {ok:false,why:"We're going to need to reschedule."};
  }
  function leader(w, o) {
    const S = w.S, t = o.id, war = w.c.war.indexOf(t) >= 0, ch = [];
    ch.push({id:"come",label:"Host talks",run:()=>talks(o.key,w.me)});
    ch.push({id:"visit",label:"Ask to visit",run:()=>talks(o.key,t)});
    if (war) {
      ch.push({ id: "white", label: "Everyone goes home", run: function () { return stop(w, o, "white"); } });
      ch.push({ id: "truce", label: "Stop where the armies are now", run: function () { return stop(w, o, "truce"); } });
      ch.push({ id: "surrender", label: "Surrender", run: function () { return answerTo(submit({ type: "surrender", t: t }), o, S, "Then you're not giving me a choice.", "Come and take it."); } });
    } else if (o.lord !== w.me) {
      ch.push({ id: "offer", label: "Make an offer", run: function () { return offers(w, o); } });
      if (o.war.length === 1 && w.c.war.indexOf(o.war[0]) < 0) ch.push({ id: "host", label: "Talk to " + H().cname(S, o.war[0]), run: function () { return answerTo(submit({ type: "mediate", t: t, u: o.war[0] }), o, S, "Okay. I'll come to you.", "With them? No way."); } });
      if (w.c.mob && w.c.mob.t === t) ch.push({ id: "home", label: "We'll pull back", run: function () { return answerTo(submit({ type: "standDown" }), o, S, "That's the first good idea you've had.", ""); } });
      ch.push({ id: "warn", label: "Threaten", run: function () {
        const r = submit({ type: "post", v: "threaten", t: t }), mine = PW().warStrength(w.c), his = PW().warStrength(o);
        return answerTo(r, o, S, o.leader.aggr > 0.6 && his > mine * 0.5 ? "Try it." : mine > his * 2.5 ? "There's no need for that." : "I'm hanging up.", "");
      } });
    }
    return { line: greet(w, o), choices: ch };
  }

  // ---- your own people, from the same numbers the book prints
  function order(label, act, yes) { return { id: "o:" + label, label: label, run: function () { const r = submit(act); return !r ? { ok: false, why: "The line went dead." } : r.ok ? { ok: true, line: yes } : { ok: false, why: PP().why(r) }; } }; }
  function fire(role, seat) {
    return { id: "resign", label: "Fire", run: function () {
      submit({ type: "fire", role: role });
      const PS = CBZ.presidentStaff; if (seat && PS && PS.dismiss) { try { return PS.dismiss(seat, { via: "phone" }); } catch (e) {} }
      return { ok: true, line: "I see. Goodbye." };
    } };
  }
  function general(w) {
    const S = w.S, c = w.c, ch = [], h = H(), D = c.draft | 0;
    if (c.war.length) {
      const e = c.war[0], at = c.posture[e] === "attack", q = PW().weakest && !(c.push && S.day < c.push.until) ? PW().weakest(S, c) : null, tg = PW().bestTarget(S, e, w.me);
      ch.push(order(at ? "Hold the line" : "Attack " + S.c[e].short, { type: "posture", t: e, v: at ? "hold" : "attack" }, at ? "Yes, sir. We'll dig in and hold." : "Yes, sir. We go at dawn."));
      if (q != null) ch.push(order("Everything at " + h.pname(S, q), { type: "push", p: q }, "Yes, sir. We'll go for that and nothing else."));
      if (tg) ch.push(order("Bomb " + h.pname(S, tg.p), { type: "strike", t: e, p: tg.p, what: tg.what }, "They're fueling up now, sir."));
    } else if (c.mob) {
      ch.push(order("Attack", { type: "war", t: c.mob.t }, "God help us. We go at dawn."));
      ch.push(order("Bring them home", { type: "standDown" }, "They'll be glad to hear it, sir."));
    } else if (!(c.alert > S.day)) ch.push(order("Army on alert", { type: "alert" }, "I'm canceling all leave, sir."));
    if (D < 2) ch.push(order(D ? "Draft everyone" : "Call them up", { type: "draft", v: D + 1 }, "The draft notices go out tomorrow, sir."));
    if (D > 0) ch.push(order("Send them home", { type: "draft", v: D - 1 }, "I'll let the bases know, sir."));
    ch.push(fire("general", "general"));
    return { line: h.standing(S, w.me, "general") || "Sir.", choices: ch };
  }
  function treasury(w) {
    const c = w.c, ch = (PW().wayOut ? PW().wayOut(w.S, c) : []).filter(function (o) { return o.act && o.act.type !== "noop"; }).slice(0, 3).map(function (o) { return order(o.label, o.act, "Okay, I'll offer them that."); });
    ch.push(order("Print money", { type: "print", v: c.print + 1 }, "That's going to push prices up, sir."));
    if (c.print > 0) ch.push(order("Stop the presses", { type: "print", v: 0 }, "Thank God."));
    if (c.spr && c.spr.days > 1) ch.push(c.spr.out > 0 ? order("Close the oil reserve", { type: "reserve", on: 0 }, "I'll shut it off.") : order("Open the oil reserve", { type: "reserve", on: 1 }, "Gas prices should drop within a week."));
    ch.push(fire("treasury", "treasury"));
    return { line: H().standing(w.S, w.me, "treasury"), choices: ch };
  }
  function bank(w) {
    const c = w.c;
    return { line: H().standing(w.S, w.me, "bank"), choices: [
      order("Cut rates", { type: "rate", v: Math.max(0, +(c.rate - 1).toFixed(2)) }, "Okay, but it's going to be in the news."),
      order("Raise rates", { type: "rate", v: +(c.rate + 1).toFixed(2) }, "That's going to hurt them, sir."), fire("bank", null)] };
  }
  // the trade office always has one paper ready: the best one somebody would sign today
  let BEST = null, BEST_AT = "";
  function best(w) {
    const key = w.S.day + ":" + w.me; if (key === BEST_AT) return BEST;
    BEST_AT = key; BEST = null;
    for (const t of near().slice(0, 10)) {
      if (w.c.war.indexOf(t) >= 0 || !PW().menu) continue;
      for (const p of PW().menu(w.S, w.me, t)) if (p.yes && p.mine > 0.4 && (!BEST || p.mine > BEST.mine)) BEST = { t: t, terms: p.terms, mine: p.mine };
    }
    return BEST;
  }
  function trade(w) {
    const b = best(w), S = w.S, h = H(), ch = [];
    let line = h.standing(S, w.me, "trade");
    if (b) {
      line = "My proposal for " + h.the(S, b.t) + ". " + b.terms.map(function (t) { return h.page(S, t, w.me); }).join(". ") + ".";
      ch.push(order("Send them an offer", { type: "offer", t: b.t, terms: b.terms }, "I'll send it over."));
    }
    const q = PW().plans && (w.c.works || []).length < 2 ? PW().plans(S, w.me)[0] : null;
    if (q) ch.push(order("Build " + h.workName(S, q), { type: "build", k: q.k, g: q.g }, "Great. We'll start building this month."));
    ch.push(fire("trade", null));
    return { line: line, choices: ch };
  }
  // Bind the visit to the named officeholder. Replacing the governor
  // before arrival cancels their appointment rather than sending a stranger.
  function adviser(id) {
    const w = W(), role = id.split(":")[1];
    if (!w || !["bank","trade"].includes(role)) return null;
    const a = w.c.cab[role];
    if (!a?.name) return null;
    const key = "pw:"+role+":"+a.name;
    if (id !== "pw:"+role && id !== key) return null;
    return {id:key, name:a.name, gender:a.gender || "m", title:role==="bank"?"Central Bank Governor":"Trade Representative"};
  }
  function briefing(id) {
    if (!adviser(id)) return null;
    const w = W(), b = id.startsWith("pw:bank:") ? bank(w) : trade(w);
    b.choices = b.choices.filter(q=>q.id!=="resign").slice(0,2);
    if (id.startsWith("pw:trade:") && b.choices.length < 2) {
      const t = near().find(i => w.c.tariffs[i]) ?? near().find(i => !w.c.deals.includes(i) && !w.c.war.includes(i));
      if (t != null) {
        const v = w.c.tariffs[t] ? 0 : 0.1;
        const label = (v ? "10% tariff on " : "Lift tariffs on ") + w.S.c[t].short;
        b.choices.push(order(label,{type:"tariff", t, good:"all", v},"I'll let customs know."));
      }
    }
    return b;
  }
  const DESK = { general: general, treasury: treasury, "pw:bank": bank, "pw:trade": trade };
  (CBZ.phoneBook = CBZ.phoneBook || []).push({
    contacts: function () {
      const w = W(); if (!w) return [];
      const S = w.S, out = [{ id: "pw:bank", name: w.c.cab.bank.name, role: "Central Bank Governor", kind: "staff" }, { id: "pw:trade", name: w.c.cab.trade.name, role: "Trade Representative", kind: "staff" }];
      for (const id of near()) { const o = S.c[id]; if (o.human != null && !o.out) continue; out.push({ id: "pw:" + o.key, name: o.leader.name, role: (o.leader.title || "Leader") + ", " + o.name, kind: "leader" }); }
      return out;
    },
    script: function (id) {
      const w = W(); if (!w) return null;
      if (DESK[id]) {
        const b = DESK[id](w), a = adviser(id);
        if (a) b.choices.unshift({id:"come",label:"Invite here",run() {
          const ans = CBZ.presidentMeet?.ask(a.id);
          const ok = ["coming","now","later"].includes(ans?.verdict);
          return ok ? {ok:true,line:ans.line} : {ok:false,why:ans?.line || "I can't meet today."};
        }});
        return b;
      }
      if (id.indexOf("pw:") !== 0) return null;
      const o = w.S.c.find(function (q) { return q.key === id.slice(3); });
      if (o?.human != null && !o.out) return {line:"You should call the president directly.", choices:[]};
      return o && o.alive ? leader(w, o) : { line: "There's nobody there anymore.", choices: [] };
    },
  });

  // ============================================================ HOLLER: whose countries these are
  const byKey = function (k) { const w = W(); return w ? w.S.c.findIndex(function (o) { return o.key === k; }) : -1; };
  const at = function (i) { const w = W(); return w ? w.S.c[i] : null; };
  // why not, or null: may a ruler do that to them today
  function may(k, me, i) {
    const w = W(), o = at(i); if (!w || !o || !o.alive || i === me) return "no";
    const c = w.c, war = c.war.indexOf(i) >= 0, ally = c.allies.indexOf(i) >= 0;
    if (k === "peace") return war ? null : "no";
    if (war) return "no";
    return k === "trade" ? c.deals.indexOf(i) >= 0 ? "have" : null : k === "ally" ? ally || w.S.rel[me][i] < 0 ? "no" : null : k === "threaten" ? ally ? "no" : null : k === "war" ? ally || o.lord === me ? "no" : null : "no";
  }
  const POSTED = { trade: "deal", ally: "alliance", war: "war", peace: "peace" };
  function decree(k, me, i) {
    const w = W(), o = at(i); if (!w || !o) return null;
    const r = submit(k === "threaten" ? { type: "post", v: "threaten", t: i } : k === "peace" ? { type: "peace", t: i, terms: "white" } : { type: POSTED[k], t: i });
    if (!r) return null;
    const strong = PW().warStrength(o) > PW().warStrength(w.c) * 0.7;
    if (r.queued || r.pending) return { ok: true, line: "I saw your post." };
    if (k === "threaten") return { ok: true, line: strong ? "Say that to me when your army's actually here." : "You don't get to talk to us like that." };
    if (k === "war") return r.ok ? { ok: true, line: "Then I guess we're at war." } : { ok: false, line: "All he does is post. His army hasn't moved." };
    if (k === "peace") return r.ok ? { ok: true, line: "Agreed. Tonight." } : { ok: false, line: "Posting about it won't end the war. Get out of our country." };
    return r.ok ? { ok: true, line: k === "ally" ? "We're with you." : "Deal. Let's sign it." } : { ok: false, line: "Not on those terms." };
  }
  // a man at his desk is one account; what he is asked and what he says come from the same mouth as in the room
  const SEAT = { general: "General", treasury: "Treasury Secretary", security: "Bureau Director", bank: "Central Bank Governor", trade: "Trade Representative" };
  function account(id) {
    const w = W(); if (!w) return null;
    if (id.indexOf("c:") === 0) return ruler(w, id);
    if (id.indexOf("m:") !== 0) return null;
    const role = id.slice(2), m = w.c.cab[role]; if (!m) return null;
    return { id: id, kind: "person", get name() { const q = W(); return q && q.c.cab[role] ? q.c.cab[role].name : m.name; }, handle: "@" + role + "office", f: 21000, bio: SEAT[role] + ".", col: { general: "#4c5a34", treasury: "#2f6a4a", security: "#3a3f55", bank: "#6a5a2f", trade: "#2f5a7a" }[role],
      words: [["ask", "How is it going?"], ["thanks", "Good work"]],
      write: function (k) { const q = W(); if (!q) return null; return k === "ask" ? { x: "How is it going?", back: H().standing(q.S, q.me, role) || "Nothing new." } : { x: "Good work.", back: q.c.cab[role].loyalty > 45 ? "Thank you. The team will hear that." : "Noted." }; } };
  }
  // a head of government: his office, his country's colour, and what he writes back
  function ruler(w, id) {
    const i = byKey(id.slice(2)); if (i < 0) return null;
    const o = w.S.c[i];
    return { id: id, kind: "ruler", cid: o.key, get name() { const q = at(i); return q ? q.leader.name : o.leader.name; }, handle: "@" + o.short.toLowerCase().replace(/[^a-z]/g, "") + "gov", col: o.color, mark: o.short.charAt(0), town: "",
      f: 20000 + Math.round(o.pop * 9000), get bio() { const q = at(i); return ((q || o).leader.title || "Leader") + ", " + o.name + "."; },
      words: [["ask", "What can I do for you?"], ["warn", "Threaten"]],
      // what he is written that one government can do to another is done, or he says why not
      hear: function (x) {
        const Ho = CBZ.holler, q = W(), k = Ho && Ho._want ? Ho._want(x) : null; if (!k || !q) return null; const no = may(k, q.me, i);
        if (no) return no === "have" ? "We already have a trade agreement." : k === "peace" ? "We're not at war, and I'd like to keep it that way." : k === "ally" ? (q.c.allies.indexOf(i) >= 0 ? "We're already allies." : "Let's start with something smaller.") : q.c.war.indexOf(i) >= 0 ? "Not while your soldiers are shooting at mine." : "We're allies. Think about what you're saying.";
        const r = decree(k, q.me, i); return !r ? null : k === "war" && !r.ok ? "You keep saying that, but your army hasn't moved." : r.line;
      },
      write: function (k) {
        const q = W(), t = q && q.S.c[i]; if (!t || !t.alive) return null;
        if (k === "warn") { const r = decree("threaten", q.me, i); return { x: "I wouldn't do that if I were you.", back: r ? r.line : "" }; }
        const A = PW().aims ? PW().aims(q.S, t)[0] : null;
        return { x: "What can I do for you?", back: q.c.war.indexOf(i) >= 0 ? "I want your soldiers out of my country." : A ? H().want(q.S, i, A.k, q.me) : "Nothing right now." };
      } };
  }
  let PLACES = [];
  CBZ.presLand = {
    // the country these people live in: what is taken of their wages, whether they are for him, whom he fights
    facts: function () { const w = W(); if (!w) return null; const c = w.c, foe = c.war.length ? w.S.c[c.war[0]] : null; return { name: c.short, ruler: { name: c.leader.name, you: true }, tax: Math.round(c.tax), like: c.approval, foe: foe ? foe.short : null, foeId: foe ? "c:" + foe.key : null }; },
    get places() { const w = W(); if (w && PLACES.length !== w.S.c.length) PLACES = w.S.c.map(function (o) { return [o.name]; }); return PLACES; },
    townId: function (i) { const o = at(i); return o ? o.key : ""; }, townHere: function () { return -1; }, account: account,
    realm: { index: byKey, id: function (i) { const o = at(i); return o ? o.key : ""; }, short: function (i) { const o = at(i); return o ? o.short : ""; }, name: function (i) { const o = at(i); return o ? o.name : ""; },
      ruler: function (i) { const o = at(i), w = W(); return o ? { name: o.leader.name, you: !!w && i === w.me } : null; } },
    moves: { mine: function () { const w = W(); return w ? w.me : -1; }, list: all, may: may, act: decree },
  };
  // what he can say to everybody besides: each is a post the model hears
  function statements() {
    const Ho = CBZ.holler; if (!Ho || !Ho.kind) return false;
    const opt = function (v) { const w = W(); return w ? H().options(w.S, w.me).find(function (o) { return o.act.v === v; }) || null : null; };
    [["calm", "Call for calm"], ["blame", "Blame"], ["promise", "Promise"], ["deny", "Deny"], ["victory", "Claim victory"], ["enemies", "Attack press"]].forEach(function (q) {
      const v = q[0], aimed = v === "blame";
      Ho.kind("pw-" + v, { label: q[1], rule: 2, can: function () { return !!opt(v); },
        to: aimed ? all : null,
        text: function (t) { const w = W(); return w ? [H().voice(w.S, v, aimed && t ? t.i : null)] : [""]; },
        act: function (t) { const o = opt(v), a = o ? Object.assign({}, o.act) : null; if (!a) return { ok: false, why: "Not today." }; if (aimed && t) a.t = t.i; const r = submit(a); return r && (r.ok || r.queued) ? { ok: true, line: aimed ? "Maybe look at your own country first." : null } : { ok: false, why: PP().why(r) || "It didn't send." }; } });
    });
    return true;
  }

  // ============================================================ THE DAY: what is new on it
  const D = { day: -1, seen: {}, words: false };
  function fresh(k) { if (D.seen[k]) return false; D.seen[k] = D.day + 1; return true; }
  function day(S, me) {
    if (S.day === D.day) return; const first = D.day < 0; D.day = S.day;
    const Ho = CBZ.holler; if (!Ho || !Ho.add || !Ho.dm) return;
    if (!D.words) D.words = statements();
    if (S.day % 60 === 0) for (const k in D.seen) if (D.seen[k] < S.day - 220) delete D.seen[k];
    // two posts a day at the most, the oldest first; News One tells its own (holler.js told)
    const P = H().feed(S, me, 10).filter(function (f) { return f.kind !== "press" && S.day - f.d <= 2; }).reverse(); let n = 0;
    for (const f of P) {
      if (n >= 2 || !fresh(f.kind + f.text)) continue;
      const mine = f.kind === "leader" && f.cid === me;
      if (Ho.add(mine ? "you" : f.kind === "leader" ? "c:" + S.c[f.cid].key : "p:" + f.who, f.text, { key: "pw" + S.day })) n++;
    }
    const T = H().messages(S, me, 6).filter(function (t) { return S.day - t.d <= 2; }).reverse(), cab = S.c[me].cab;
    for (const t of T) {
      if (!fresh("t" + t.d + t.from + t.text) || first) continue;
      const role = Object.keys(cab).find(function (r) { return cab[r].name === t.from; }), o = role ? null : S.c.find(function (q) { return q.leader.name === t.from; });
      if (role) Ho.dm("m:" + role, t.text); else if (o) Ho.dm("c:" + o.key, t.text);
    }
  }
  CBZ.presPhone = { day: day, near: near, paper: paper, adviser, briefing };
})();
