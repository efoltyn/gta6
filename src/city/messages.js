/* ============================================================
   city/messages.js: WHAT IS WRITTEN FROM TELEPHONE TO TELEPHONE. (Gang City, Frontier, alone and with friends)

   OWNER (2026-12-29): "Make the phone messaging, x type twitter app and phone ACTUALLY work for multiplayer and for single
   player not be bullshit fake."

   A text was a row in the list of calls: it had a name and one line, and you could not answer it. Now there is one thread with everybody,
   and you write in it what you like. Who gets it is somebody (city/folks.js), so it goes as it would go:

     he is asleep            it is there in the morning, and he answers then
     he is at work           he answers when he has a hand free
     he is dead              it is not delivered
     it is a deal            weighed as if you had said it to his face (city/terms.js): yes, no, or his price, Accept or Reject
     it is an order          to a man of yours: he does it (city/gangchat.js)
     it is what stands on    "come here", "yes", "send the car": the same as saying it on the line (phone_apps.js)
     anything else           he answers it out of what is so (city/talk.js)
     it is a friend's        it goes to his telephone (net/netphone.js), and you see when he has it and when he has read it

     CBZ.messages
       in({ id, name, text, choices, note })   something for you: every file that texts the player ends up here (cityPhoneNotify)
       send(id, text)     threads()   thread(id)   read(id)   unread()   open(id)   canon(id, name)
       party(id, name)    the other side of a bargain that is not there in person (city/sayline.js asks it too)
       changed()          a number that is another one when something is
   KEPT in cityWorld.phone, so it is there after a pause of a week.
   LOAD: after phone_apps.js, folks.js, talk.js, terms.js, sayline.js, gangchat.js. No DOM.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.messages || !CBZ.folks) return;
  const g = CBZ.game || (CBZ.game = {}), P = CBZ.folks, KEEP = 60, THREADS = 48, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const clean = function (s, n) { return String(s == null ? "" : s).replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n || 400); };
  const A = function () { return CBZ.phoneApps || null; }, T = function () { return CBZ.terms || null; }, NN = function () { return CBZ.netNation || null; }, NP = function () { return CBZ.netPhone || null; };
  const day = function () { return safe(function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : CBZ.worldDay() | 0; }, 0); }, hour = function () { return safe(function () { return +CBZ.citySunHour(); }, 12); };
  let V = 0, RT = 0; const mark = function () { V++; if (CBZ.cityWorldMarkDirty) safe(CBZ.cityWorldMarkDirty, 0); };
  const book = function () { const b = P.book(); return b.th || (b.th = {}); }, LIVE = {};          // LIVE: what is only so now: who is writing, what was asked { ask, writing, mem }
  const live = function (id) { return LIVE[id] || (LIVE[id] = { mem: {}, ask: null, q: null }); };

  // ================================================================ whose thread it is
  /* One person, one thread, whoever names him and how: a contact ("land:3", "gang:vipers", "met:..", "peer:4"), an account, a name. */
  function canon(id, name) {
    id = id == null ? "" : String(id); if (/^peer:|^all$/.test(id)) return id;
    if (/^man:/.test(id)) { const m = CBZ.gangChat && CBZ.gangChat.man ? CBZ.gangChat.man(id) : null; return m ? P.id(m) : name ? "p:" + name : id; } if (/^met:/.test(id)) { const n = name || contactName(id); return n ? named(n) : id; }
    if (id) { const f = P.ofLine(id); return f || id; }
    const n = clean(name, 48); if (!n) return ""; const C = A() && A().contacts ? safe(A().contacts, []) : [], c = C.find(function (q) { return q.name === n && !/^(?:peer|met|man):/.test(q.id); }); if (c) return canon(c.id, n); return named(n) || "n:" + n;
  }
  const contactName = function (id) { const c = A() && A().contacts ? safe(A().contacts, []).find(function (q) { return q.id === id; }) : null; return c ? c.name : ""; };
  // somebody with a body, by his name. (else nobody: a number, "n:")
  function named(n) { for (const p of CBZ.cityPeds || []) if (p && p.name === n && !p._parked) return P.id(p); const T0 = book(); for (const k in T0) if (T0[k].n === n) return k; return / /.test(n) && !/\b(?:police|bank|desk|office|command|dispatch|house|service|number|dealer|motors|city|department|company)\b/i.test(n) ? "p:" + n : null; }
  function row(id, name) { const B = book(); let t = B[id]; if (!t) { t = B[id] = { n: clean(name || nameOf(id), 48), l: [], u: 0 }; const K = Object.keys(B); if (K.length > THREADS) { const old = K.filter(function (k) { return k !== id && !B[k].u; }).sort(function (a, b) { return last(B[a]) - last(B[b]); })[0]; if (old) delete B[old]; } } else if (name && !/^(?:r|c|g|u):/.test(id)) t.n = clean(name, 48); return t; }
  const last = function (t) { const m = t.l[t.l.length - 1]; return m ? m.d * 24 + m.h : 0; }, isAcc = function (id) { return /^(?:r|p|s|g|c|u|m|police):|^news$/.test(id); };
  function nameOf(id) { if (id === "all") return "Everybody here"; if (isAcc(id)) return P.of(id).name; const B = book(), t = B[id]; if (t && t.n) return t.n; return contactName(id) || String(id).replace(/^[a-z]+:/, ""); }
  function role(id) { if (/^u:/.test(id)) return ""; if (/^r:|^p:/.test(id)) { const a = P.of(id); return a.bio || ""; } if (isAcc(id)) return P.of(id).kind === "ruler" ? "" : ""; const c = A() && A().contacts ? safe(A().contacts, []).find(function (q) { return q.id === id; }) : null; return c && c.role || ""; }

  // ================================================================ a line
  function push(id, m, name) { const t = row(id, name); m.d = day(); m.h = Math.round(hour() * 100) / 100; m.n = t.k = (t.k | 0) + 1; t.l.push(m); while (t.l.length > KEEP) t.l.shift(); mark(); return m; }
  const seen = function (id) { return !!(CBZ.phoneOn && CBZ.phoneOn("thread", id)); };
  /* SOMETHING FOR YOU. choices: [{ id, label, run() -> { ok, line, why, choices } }]: they stand under the line, and by the thumb while it is new */
  function into(o) {
    o = o || {}; const text = clean(o.text, 400) || (o.at ? "I am here." : ""); if (!text) return null; const id = canon(o.id, o.name); if (!id) return null; const t = row(id, o.name), z = t.l[t.l.length - 1]; if (z && !z.m && z.x === text && z.d === day() && Math.abs(z.h - hour()) < 0.2) return z;
    const m = push(id, { x: text, m: o.note ? 2 : 0 }, o.name), L = live(id); L.typing = 0; if (o.at) { m.at = { x: Math.round(o.at.x), z: Math.round(o.at.z) }; if (o.at.n) m.at.n = clean(o.at.n, 40); } if (o.by) m.f = clean(o.by, 24); if (o.choices && o.choices.length) L.ask = { n: m.n, set: o.choices.slice(0, 6), near: RT + 18, name: t.n, id: id }; else if (!o.keep) L.ask = null;
    if (!seen(id)) { t.u = (t.u | 0) + 1; if (!o.still) { if (CBZ.phoneBuzz) CBZ.phoneBuzz(); if (CBZ.speech && CBZ.speech.phone && !(CBZ.phoneOn && CBZ.phoneOn())) safe(function () { CBZ.speech.phone((/^(?:r|p|u):/.test(id) ? t.n.split(" ")[0] : t.n) + ": " + text, { secs: Math.min(6, 2.6 + text.length * 0.03) }); }); } } return m;
  }
  function settle(id, c) {
    const L = live(id), Q = L.ask; if (!Q) return false; L.ask = null; const z = book()[id], m = z && z.l.find(function (x) { return x.n === Q.n; }); if (m) m.a = c.label; mark(); const r = c.run ? safe(function () { return c.run(); }, { ok: false, why: "It can't be done." }) : { ok: true };
    if (r && r.pending && r.choices) { into({ id: id, text: r.why || r.line, choices: r.choices, still: true }); return true; } const w = r && (r.ok ? r.line : r.why); if (w) L.q = { at: RT + 1.6, x: w }; return true;
  }
  // one of them is touched: it is written, as if you had typed it
  function choose(id, cid) { const Q = live(id).ask, c = Q && Q.set.find(function (q) { return q.id === cid; }); if (!c) return false; const m = push(id, { x: c.label, m: 1, s: /^u:/.test(id) ? 0 : 2 }); if (/^u:/.test(id) && NP()) NP().text(id.slice(2), c.label, m); return settle(id, c); }

  // ================================================================ THE OTHER SIDE OF A BARGAIN, who is not there in person
  const WAGE = { retired: 260, clerk: 420, driver: 380, guard: 460, mechanic: 520, doctor: 2400, nurse: 700, teacher: 560, lawyer: 3100, builder: 480 };
  function party(id, name) {
    const t = T(); if (!t) return null; id = String(id || ""); const f = CBZ.frontier; let B = null, p = null, a = null; const acc = P.ofLine(id) || (/^(?:r|p|g|c|u):/.test(id) ? id : null), n = +(/:(\d+)$/.exec(id) || [])[1];
    if (acc && /^u:/.test(acc)) { const q = NN() ? NN().idOf(acc.slice(2)) : null; B = q != null ? t.player(q) : null; }
    else if (acc && /^c:/.test(acc)) B = t.country(acc.slice(2)); else if (/^gen:/.test(id) && CBZ.generals) B = CBZ.generals.party(n); else if (/^patron:/.test(id) && CBZ.patrons) B = CBZ.patrons.party(id.slice(7));
    else if (acc) { a = P.of(acc); p = P.ped(acc); B = p ? t.of(p) : null; if (!B && a.kind === "crew") B = { gang: a.gid, member: a.gid, key: acc }; } else { const c = canon(id, name); p = /^(?:r|p):/.test(c) ? P.ped(c) : CBZ.cityLedgerLive ? safe(function () { return CBZ.cityLedgerLive(id); }, null) : null; B = p ? t.of(p) : null; }
    if (B && B.you) return null; B = Object.assign({ key: "tel:" + (acc || id) }, B || { name: name || nameOf(id), ped: null }); B.name = name || B.name || nameOf(id); B.far = true; B.phone = true; B.acc = acc || null;
    // (nobody's body has his purse: he has what somebody with his work has put by, and it is less when he has spent it)
    if (!B.ped && a && a.kind === "person" && B.fund == null) { const K = P.book(), M = K.purse || (K.purse = {}); Object.defineProperty(B, "fund", { enumerable: true, get: function () { const v = M[acc]; return v != null ? v : Math.round((WAGE[a.job] || (a.job ? 340 : 40)) * (0.4 + P.mix(a.s | 0, 41) * 1.6)); }, set: function (v) { M[acc] = Math.max(0, Math.round(v)); } }); B.known = true; } return B;
  }

  // ================================================================ YOU WRITE
  function send(raw, text, o) {
    const id = canon(raw), x = clean(text, 300); if (!id || !x) return null; o = o || {}; const t = row(id), L = live(id), m = push(id, { x: x, m: 1, s: 0 }); t.u = 0; if (o.at) { m.at = { x: Math.round(o.at.x), z: Math.round(o.at.z) }; if (o.at.n) m.at.n = clean(o.at.n, 40); }
    if (id === "all") { if (NP()) NP().text(null, x, m); mark(); return m; }
    if (/^u:/.test(id)) { if (NP()) NP().text(id.slice(2), x, m); const B = party(id), y = T() && T().you(); if (B && B.net != null && y && CBZ.netTerms && T().read(x, y, B).c.length) CBZ.netTerms.offer(x, B, y, { sms: true }); mark(); return m; }
    if (/^n:/.test(id)) { m.s = -1; m.w = "This number takes no messages"; mark(); return m; }
    if (isAcc(id) && !P.alive(id)) { m.s = -1; m.w = "Not delivered"; mark(); return m; }
    m.s = 1; (t.q = t.q || []).push(m.at ? { x: x, n: m.n, at: m.at } : { x: x, n: m.n }); if (L.at == null || L.at < RT) L.at = RT + wait(id, t.q.length); mark(); return m;
  }
  // how long until he looks at it: a word from his boss is read at once, a stranger's when there is a minute
  function wait(id) { const u = Math.random(); if (!isAcc(id)) return 1.2 + u * 1.8; const a = P.of(id); if (a.kind === "crew" || a.kind === "ruler") return 3 + u * 5; const n = P.now(id), p = P.ped(id); return (p && p.gang === "player" ? 0.8 : n.what === "work" ? 6 : 2.4) + u * (n.what === "work" ? 9 : 4); }
  const free = function (id) { return !/^(?:r|p):/.test(id) || P.awake(id); };

  /* WHAT HE DOES WITH IT. `say(line, choices)`: into the thread */
  function respond(id, x, spot) {
    const L = live(id), ap = A(), t = T(), say = function (l, c, at) { l = clean(l); if (l) { L.mem.last = l; into({ id: id, text: l, choices: c, still: false, at: at || null }); } }, line = P.line(id), acc = isAcc(id), person = /^(?:r|p):/.test(id), tk = CBZ.talk;
    // a spot on the map: does he come? (city/phone_meet.js)
    if (spot && CBZ.phoneMeet) { const m = person ? P.ped(id) : null, to = { x: spot.x, z: spot.z, name: spot.n || "" }; if (m && m.gang === "player" && CBZ.gangChat && CBZ.gangChat.meet) { say(CBZ.gangChat.meet(to, m) || "Not now, boss."); return true; } const r = safe(function () { return CBZ.phoneMeet.ask(/^met:/.test(line) || person ? id : line, nameOf(id), to); }, null); if (r) { say(r.ok ? r.line || "All right." : r.why || "I can't.", r.choices); return true; } }
    // what he asked last
    if (L.ask) { const c = tk ? tk.pick(x, L.ask.set) : null; if (c) return settle(id, c); }
    const me = t && t.you(), B = t ? safe(function () { return party(acc ? line === id ? id : line : id, nameOf(id)); }, null) : null; if (B) { B.say = function (l) { say(l); }; B.choose = function (l, c) { say(l, c); }; }
    // one of yours: an order
    const h = acc ? P.of(id) : null, w0 = h && h.hear ? safe(function () { return h.hear(x); }, null) : null; if (w0) { say(w0); return true; }
    const p = person ? P.ped(id) : null; if (p && p.gang === "player" && CBZ.gangChat && CBZ.gangChat.tell && CBZ.gangChat.tell(p, x, say)) return true;
    if (B && B.net == null) {
      const r = safe(function () { return t.read(x, me, B); }, { c: [] }); if (r.c.length) { const o = safe(function () { return t.put(r.c, me, B, r.threat); }, null); if (o && o.own) { push(id, { x: o.line, m: 2 }); return true; } if (o && (o.line || o.ok)) { if (person) P.shift(id, o.ok ? 0.12 : -0.01); const more = person && o.ok && tk ? tk.also(id, x, "text") : null; if (more) { say(more); return true; } if (CBZ.sayLine && CBZ.sayLine.reply) CBZ.sayLine.reply(o, me, B, person ? null : r.threat); else say(o.line); return true; } }
      if (r.threat && !person) { const w = ap && ap.threat ? ap.threat(line) : null; if (w && w.line) { say(w.line); return true; } }
    }
    // what stands on the glass when you ring him, written instead
    if (!person && ap && ap.script && !/^(?:s|news|police)\b/.test(id)) { const s = safe(function () { return ap.script(line); }, null), C = s && s.choices || [], c = tk ? tk.pick(x, C) : null; if (c && c.id !== "threaten") { const r = safe(function () { return c.run ? c.run() : { ok: true }; }, { ok: false, why: "It can't be done." }), w = r ? r.ok ? r.line || (r.line === "" ? "" : "Done.") : r.why || "It can't be done." : ""; say(w, r && r.pending ? r.choices : null); return true; } if (tk && tk.RX.threat.test(tk.norm(x)) && ap.threat) { const w = ap.threat(line); say(w && w.line || "I will remember that."); return true; } if (!acc) { say(s && s.line || "Yes?", C.length ? C.slice(0, 4) : null); return true; } }
    const a = acc ? P.of(id) : null; if (a && a.write && tk) { const n = tk.norm(x), k = tk.RX.threat.test(n) || tk.RX.insult.test(n) ? "warn" : tk.RX.thanks.test(n) || tk.RX.nice.test(n) ? "thanks" : "ask", w = safe(function () { return a.write(k); }, null); if (w && w.back) { say(w.back); return true; } }
    if (!tk) return false; const R = tk.answer(id, x, { via: "text", me: "you", mem: L.mem }), z = R.act ? tk.act(id, R.act, { via: "text" }) : null; if (z && z.x) say(z.x, z.choices, z.at); else say(typeof z === "string" ? z : R.x); return true;
  }

  // ================================================================ the clock
  function tick(dt) {
    dt = Math.min(0.25, dt || 0); RT += dt; if (g.mode !== "city" || !g.cityWorld) return; if (OF !== P.book()) { OF = P.book(); for (const k in LIVE) delete LIVE[k]; HAD.clear(); V++; } if ((slow += dt) < 0.2) return; const step = slow; slow = 0; const B = book();
    for (const id in B) {
      const t = B[id], L = LIVE[id]; if (L && L.q && RT >= L.q.at) { const x = L.q.x; L.q = null; into({ id: id, text: x, still: true }); }
      if (!t.q || !t.q.length) continue; const l = live(id); if (isAcc(id) && !P.alive(id)) { t.q = null; l.at = null; l.writing = 0; mark(); continue; } if (l.at == null) l.at = RT + 2 + Math.random() * 6; if (!free(id)) { l.at = Math.max(l.at, RT + 2 + Math.random() * 20); continue; } if (RT < l.at) continue;
      // he has it in his hand: read, he writes, it is there
      if (!l.writing) { for (const m of t.l) if (m.m === 1 && m.s === 1) m.s = 2; l.writing = RT + 1.1 + Math.min(3.2, t.q[0].x.length * 0.02 + Math.random() * 1.6); mark(); continue; } if (RT < l.writing) continue;
      l.writing = 0; const q = t.q.shift(); if (!t.q.length) t.q = null; l.at = RT + 1.4 + Math.random() * 1.6; if (!safe(function () { return respond(id, q.x, q.at); }, false)) mark();
    }
    if ((watchT += step) > 4) { watchT = 0; safe(watch, 0); }
  }
  let slow = 0, watchT = 0, OF = null; const HAD = new Map(); let WANTED = 0, WAR = null;

  /* THEY WRITE FIRST, when there is something: who has lost somebody, who sees your face on the news, whose country is at war since this morning.
     Only people you have written with. */
  function watch() {
    const B = book(), w = g.wanted | 0, up = w >= 3 && WANTED < 3; WANTED = w; let one = false;
    for (const id in B) {
      if (!/^(?:r|p):/.test(id) || !P.alive(id) || !B[id].l.some(function (m) { return m.m === 1; })) continue; const m = P.mate(id), h = HAD.get(id); HAD.set(id, m || ""); if (h && !m && P.late(id)) { into({ id: id, text: CBZ.talk.line(["{m} is dead. I do not know what to do.", "They told me an hour ago. {m} is dead."], { m: P.of(h).first }, id) }); continue; }
      if (up && !one && P.awake(id) && P.feels(id) > 0.2) { one = true; into({ id: id, text: CBZ.talk.line(["What have you done? The police are everywhere.", "Your face is on the news. Stay away from my street, please.", "They are looking for you. I have not seen you, all right?"], {}, id) }); }
    }
    const t = T(), mine = t && t.land ? safe(function () { return t.land.mine(); }, null) : null, foe = mine ? safe(function () { return t.land.foe(mine); }, null) : null, key = mine ? mine + ">" + (foe || "") : null; if (WAR != null && key && key !== WAR && foe && WAR.split(">")[0] === mine) { const id = Object.keys(B).find(function (k) { return /^(?:r|p):/.test(k) && P.land(k) === mine && P.alive(k) && P.awake(k) && B[k].l.length; }); if (id) into({ id: id, text: CBZ.talk.mind(id, { k: "war" }, { me: "you" }) || "" }); } WAR = key;
  }

  // ================================================================ for the glass
  const when = function (m) { const d = day(); return m.d === d ? CBZ.clock && CBZ.clock.textAt ? CBZ.clock.textAt(m.h) : Math.floor(m.h) + ":" + ("0" + Math.floor(m.h % 1 * 60)).slice(-2) : m.d === d - 1 ? "Yesterday" : "Day " + (m.d + 1); };
  function threads() { const B = book(), o = []; for (const id in B) { const t = B[id], m = t.l[t.l.length - 1]; if (!m) continue; o.push({ id: id, name: nameOf(id), text: (m.m === 1 ? "You: " : "") + m.x, when: when(m), unread: t.u | 0, at: last(t), k: m.n, acc: isAcc(id) ? id : null }); } return o.sort(function (a, b) { return b.at - a.at || b.k - a.k; }); }
  function thread(id) { id = canon(id); const t = book()[id], L = live(id), u = /^u:/.test(id), on = !u || !!(NN() && NN().idOf(id.slice(2)) != null); return { id: id, name: nameOf(id), role: u ? on ? "" : "Not here now" : role(id), acc: isAcc(id) ? id : null, l: t ? t.l : [], when: when, writing: !!(L.writing || L.typing && L.typing > RT), ask: L.ask ? { n: L.ask.n, choices: L.ask.set.map(function (c) { return { id: c.id, label: c.label }; }) } : null, line: callable(id) }; }
  // the number one rings
  function callable(id) { if (/^n:|^news$|^s:|^all$/.test(id)) return null; if (/^u:/.test(id)) return NN() && NN().idOf(id.slice(2)) != null ? id : null; return isAcc(id) ? P.line(id) : id; }
  function read(id) { id = canon(id); const t = book()[id]; if (t && t.u) { t.u = 0; mark(); if (/^u:/.test(id) && NP()) NP().seen(id.slice(2)); } else if (t && /^u:/.test(id) && NP()) NP().seen(id.slice(2)); }
  const unread = function () { const B = safe(book, {}); let n = 0; for (const k in B) n += B[k].u | 0; return n; };
  function forget(id) { id = canon(id); delete book()[id]; delete LIVE[id]; mark(); }
  // by the thumb, while it is new
  const words = function () { for (const k in LIVE) { const Q = LIVE[k].ask; if (Q && RT < Q.near && !(CBZ.phoneOn && CBZ.phoneOn())) return { name: Q.name, set: Q.set.slice(0, 3).map(function (c) { return { id: "sms-" + c.id, label: c.label, fn: function () { choose(k, c.id); } }; }) }; } return null; }; words.seated = true; (CBZ.dockWords = CBZ.dockWords || []).push(words);
  if (CBZ.onAlways) CBZ.onAlways(50.45, tick);

  CBZ.messages = { in: into, send: send, choose: choose, threads: threads, thread: thread, read: read, unread: unread, open: function (id) { return CBZ.phoneOpen ? CBZ.phoneOpen("thread", canon(id)) : false; }, canon: canon, name: nameOf, party: party, forget: forget, typing: function (id) { live(canon(id)).typing = RT + 4; V++; }, writes: function (id) { if (/^u:/.test(id) && NP()) NP().writes(id.slice(2)); }, mark: mark, changed: function () { return V; }, tick: tick, _respond: respond, _live: live };
})();
