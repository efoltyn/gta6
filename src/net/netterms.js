/* ============================================================
   net/netterms.js — A DEAL BETWEEN TWO PLAYERS.

   Owner (2026-12-29): "if there was a chat they would chat about war ending terms but they need ability to execute
   those terms in game ... freedom". So the chat is where it is said, and this is what makes it real: what one player
   writes to another is read like anything anybody says (city/terms_read.js). Is there something in it that can be
   done, the other one gets it as a question over his own screen: what he gets, what he gives, Accept, Reject. Only a
   yes moves anything.

   WHO MOVES WHAT. Each machine has its own player's pockets (money, gun, car, shares, house): his half of the deal is
   done there. What belongs to the world (a treasury, an army, a tariff, a peace, a town) is done by the host, for all.
     offer  A -> B   { n, c, s, who }      B looks whether he can, and is asked
     yes    B -> A                         A looks again whether he can. Then his half is done, and
     go     A -> B                         B's half is done
     world  A -> host { c, a, b }          the rest, once, there
     no / off                              nothing happened
   Somebody who is not there (another town, another country) is asked just the same: it stands in his messages with Accept and
   Reject under it (city/messages.js), or on the line if the two are talking.

   API  CBZ.netTerms { offer(text, B, A), pay(id, n, why), waiting() }
   LOAD: after net.js, terms.js, netnation.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, net = CBZ && CBZ.net; if (!net || CBZ.netTerms || !CBZ.terms) return;
  const T = CBZ.terms, g = CBZ.game, OUT = new Map(), IN = new Map(); let serial = 0; const now = function () { return performance.now(); }, TTL = 60000;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, note = function (t) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, 3.5); };
  const send = function (to, op, o) { net.sendEv(Object.assign({ e: "deal", to: to, op: op }, o || {})); }, nameOf = function (id) { const p = net.players.get(id); return p ? p.name : "Somebody"; };
  // his: lies on a player's own machine. The rest is the world's
  const own = function (q) { const t = T.things[q.k]; return !!(t && t.own) && !(q.k === "money" && q.x === "treasury"); }, mineOf = function (q) { return own(q) || q.k === "title" || q.k === "pardon" || q.k === "spare" || q.k === "join" || q.k === "leave" || q.k === "cut"; };
  const card = function () { const y = T.you(); return { country: y.country || null, gang: null }; };
  const party = function (id, who) { const p = T.player(id); if (p && who) p.country = who.country || null; return p; };
  const clean = function (c) { return (Array.isArray(c) ? c : []).slice(0, 8).filter(function (q) { return q && T.things[q.k] && /^(?:a|b|ab)$/.test(q.by) && (q.n == null || isFinite(q.n) && q.n >= 0 && q.n < 1e12) && (q.frac == null || q.frac > 0 && q.frac <= 1); }).map(function (q) { const o = {}; for (const k of ["k", "by", "n", "frac", "pct", "x", "xt", "w", "every", "days", "lend", "off", "to", "buy"]) if (q[k] != null) o[k] = typeof q[k] === "string" ? q[k].slice(0, 40) : q[k]; return o; }); };

  function offer(text, B, A, how) {
    const r = T.read(text, A, B); if (!r.c.length) return { none: true }; B.country = B.country || (CBZ.netNation && CBZ.netNation.countryOf(B.net)) || null;
    const no = T.why(r.c.filter(function (q) { return q.by !== "b"; }), A, B); if (no) { note(no.line); return { ok: false, line: no.line }; }
    const n = ++serial; OUT.set(n, { to: B.net, c: r.c, t: now(), A: A }); send(B.net, "offer", { n: n, c: r.c, s: String(text).slice(0, 240), who: card(), sms: how && how.sms ? 1 : 0, th: r.threat ? r.threat.k : null }); if (!(how && how.sms)) note("Said to " + B.name + ". They'll have to answer that."); return { ok: true, wait: true };
  }
  // what it says, from where he sits: "You get", "You give"
  function lines(c, A, B) { const w = T.words(c, A, B), L = []; if (w.gives.length) L.push("You get: " + w.gives.join(", ")); if (w.takes.length) L.push("You give: " + w.takes.join(", ")); if (w.both.length) L.push(w.both.join(", ")); return L.join(". ") + "."; }
  function ask(id, m) {
    const c = clean(m.c); if (!c.length) return; const A = party(id, m.who), B = T.you(); if (!A) return; const q = { id: id, n: m.n, c: c, A: A, B: B, t: now() }, key = id + ":" + m.n; IN.set(key, q); while (IN.size > 6) IN.delete(IN.keys().next().value);
    const yes = function () { if (!IN.has(key) || now() - q.t > TTL) return { ok: false, line: "That offer isn't available anymore." }; const no = T.why(c.filter(function (x) { return x.by !== "a"; }), A, B); if (no) { IN.delete(key); send(id, "no", { n: m.n, s: no.line }); return { ok: false, line: no.line }; } send(id, "yes", { n: m.n, who: card() }); return { ok: true, line: "Agreed." }; }, not = function () { if (IN.delete(key)) send(id, "no", { n: m.n }); return { ok: true, line: "Rejected." }; };
    const text = lines(c, A, B), P = CBZ.player && CBZ.player.pos, body = A.ped, close = body && body.pos && P && Math.hypot(body.pos.x - P.x, body.pos.z - P.z) < 6 && CBZ.interactions && CBZ.interactions.then;
    if (close) { note(text); CBZ.interactions.then(body, [{ id: "deal-yes", label: "Accept", fn: function () { const r = yes(); if (!r.ok) note(r.line); } }, { id: "deal-no", label: "Reject", fn: not }], { secs: 40, person: true, reach: 9, armed: true }); }
    else {
      const L = [{ id: "yes", label: "Accept", run: yes }, { id: "no", label: "Reject", run: not }], me = "u:" + CBZ.netNation.tag(id), Ap = CBZ.phoneApps, on = Ap && Ap.conv && Ap.conv(); if (on && on.state === "talk" && on.id === me && Ap.reply(text, L)) return;
      if (CBZ.messages) CBZ.messages.in({ id: me, text: (m.s && !m.sms ? "\"" + String(m.s).slice(0, 160) + "\" " : "") + text, choices: L }); else not();
    }
  }
  // each does his own half: the words are the same, only who is "you" is not
  function half(c, A, B, standing) { const mine = c.filter(mineOf); if (mine.length) T.run(mine, A, B, { force: true, quiet: !standing }); if (CBZ.sfx) CBZ.sfx("coin"); }
  function world(c, a, b) { const L = c.filter(function (q) { return !mineOf(q); }); if (!L.length) return; if (net.isHost()) build(L, a, b); else send(net.hostId, "world", { c: L, a: a, b: b }); }
  // (the host, for both of them: a player who sits in a chair is his country)
  function build(c, a, b) {
    const who = function (x) { if (x === net.id) return T.you(); const p = T.player(x); if (p) p.country = CBZ.netNation ? CBZ.netNation.countryOf(x) : null; return p; }, A = who(a), B = who(b); if (!A || !B) return; const no = T.why(c, A, B); if (no) { for (const x of [a, b]) if (x === net.id) note(no.line); else send(x, "say", { s: no.line }); return; }
    T.run(c, A, B, { force: true }); if (CBZ.netNation) CBZ.netNation.push(true);
  }
  // THE LAW OF THE PLACE, on another player: his own machine has his stars and his cell. The police that come are everybody's
  function hit(what, by) {
    if (what === "arrest") { if (g.busted || CBZ.jailHost && CBZ.jailHost.on || g.mode !== "city") return; note("You're wanted for arrest. By order of " + by + "."); if (CBZ.cityAddStars && (g.wanted | 0) < 3) CBZ.cityAddStars(3 - (g.wanted | 0), "warrant"); return; }
    if (CBZ.jailHost && CBZ.jailHost.on) { note("You're free to go. By order of " + by + "."); safe(function () { CBZ.jailHost.release("pardon"); }); return; } if (g.mode === "escape" && g.cityWorld && CBZ.cityJailRelease) { safe(function () { CBZ.cityJailRelease("pardon"); }); return; }
    if (g.busted && CBZ.cityArrestAbort) safe(CBZ.cityArrestAbort); if (CBZ.city && CBZ.city.clearWanted) CBZ.city.clearWanted(); g.heat = 0; g.wanted = 0; note("You're not wanted anymore. By order of " + by + ".");
  }
  function law(id, what, by) { if (id === net.id) hit(what, by); else if (net.players.has(id)) send(id, "law", { w: what, by: by }); else return false; return true; }
  net.onEv("deal", function (m) {
    if (m.to !== net.id || !net.players.has(m.id) || g.mode !== "city" && m.op !== "law") return; const o = m.op === "yes" || m.op === "no" ? OUT.get(m.n) : null;
    if (m.op === "offer" && Number.isSafeInteger(m.n)) return ask(m.id, m);
    if (o && o.to !== m.id) return;
    if (m.op === "no" && o) { OUT.delete(m.n); note(nameOf(m.id) + (m.s ? ": " + String(m.s).slice(0, 120) : " says no.")); return; }
    if (m.op === "yes" && o) {
      OUT.delete(m.n); const B = party(m.id, m.who), A = T.you(); if (!B || now() - o.t > TTL) return send(m.id, "off", { n: m.n }); const no = T.why(o.c.filter(function (q) { return q.by !== "b"; }), A, B); if (no) { note(no.line); return send(m.id, "off", { n: m.n, s: no.line }); }
      half(o.c, A, B, true); send(m.id, "go", { n: m.n }); world(o.c, net.id, m.id); note(nameOf(m.id) + " agreed."); return;
    }
    const q = IN.get(m.id + ":" + m.n); if (m.op === "off") { if (q) { IN.delete(m.id + ":" + m.n); note(m.s ? nameOf(m.id) + ": " + String(m.s).slice(0, 120) : "It fell through."); } return; }
    if (m.op === "go" && q) { IN.delete(m.id + ":" + m.n); half(q.c, q.A, T.you(), true); note("Agreed with " + nameOf(m.id) + "."); return; }
    if (m.op === "world" && net.isHost()) { if (m.a !== m.id && m.b !== m.id) return; return build(clean(m.c), m.a, m.b); }
    if (m.op === "law" && (m.id === net.hostId || CBZ.netNation && CBZ.netNation.countryOf(m.id))) return hit(m.w === "arrest" ? "arrest" : "free", String(m.by || nameOf(m.id)).slice(0, 60));
    if (m.op === "say") return note(String(m.s || "").slice(0, 160));
    if (m.op === "pay" && isFinite(m.v) && m.v > 0 && m.v < 1e9) { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(Math.round(m.v)); note(nameOf(m.id) + " paid you $" + Math.round(m.v).toLocaleString("en-US") + "."); }
  });
  net.on("leave", function (m) { for (const [n, o] of OUT) if (o.to === m.id) OUT.delete(n); for (const [k, q] of IN) if (q.id === m.id) IN.delete(k); }); net.on("_offline", function () { OUT.clear(); IN.clear(); });
  CBZ.netTerms = { offer: offer, law: law, pay: function (id, n) { send(id, "pay", { v: n }); }, waiting: function () { return OUT.size + IN.size; } };
})();
