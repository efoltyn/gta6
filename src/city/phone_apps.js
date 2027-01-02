/* ============================================================
   city/phone_apps.js — WHAT THE PHONE DOES. The logic under city/phone.js's
   screen: no DOM, no THREE, so tools/phone-check.mjs runs it in plain node.

   OWNER: "PHONE ADDED TO GANG CITY SO PRES CAN SEE NEWS, AND THEN ALSO CALL
   PEOPLE AND THINGS AND DECLARE WAR OVER IN-GAME FAKE TWITTER ETC".

   TWO APPS, BOTH REAL:
     NEWS    NEWS ONE's own stories (city/newsroom.js): the same store every
             TV paints, read as a list. Nothing here writes a headline of its
             own; dissent.js, warroom.js, polwar.js, the presidency put them
             there by doing things.
     CALLS   people who exist. For a President: his General (war, airstrike,
             nuke, soldiers on the street), his Chief of Staff (the ride, the
             bunker, the address), the Director, the Commissioner, the
             Treasury Secretary and the press secretary; every one of them
             takes "Fire" (president_staff.js dismiss).
             Everybody a President can ring takes "Come to my office", and
             answers it for himself (president_meet.js ask): yes, at an hour,
             only for something, somebody else instead, or no and why.
             The Chief rings with two names for an empty chair. Every foreign head of
             state by name (threaten, make peace, offer a deal). For anyone:
             gang bosses (truce, threaten), one man of your gang (come, hold,
             stash), the people you met (their offers), your pilot and your
             jet if you own them, the gig dispatcher. Every answer runs the
             real verb (warroom, presidency.press, dissent, relations,
             polwar, gangs, playergang, dialogue, playerair, gigs) and the
             person says one short line back on the line (speech.phone).
             Calls come IN too: a leader's last warning, the General when
             war is declared on you, the Chief of Staff when the march is
             set, when the officers meet, when the troops move; the desk
             phone's own matters (president_office.cellCall) when you are
             away from the desk; a contact with work for you.
     HOLLER  is city/holler.js. What a ruler says there is done here
             (decree): "Declare war" declares it (warroom.war with that foe),
             a threat moves relations and he answers, and it is a headline on
             NEWS ONE ("social-post" on the presidency bus; a call: "phone-call").

   The messages sink is here too: CBZ.cityPhoneNotify (every city system's
   one text channel). News goes to NEWS ONE's wire; a message from a person
   lands in the Calls log.

   THE CALL LOG: every call in, out and missed, and every text from a
   person, in one list (Calls opens on it; the desk phone's Dial opens the
   same app). A missed call leaves one line to read ("Call me. It's Kesh.")
   and keeps what the caller wanted until it is answered or goes stale.
   Tapping a row calls back: he says what he wanted and you answer with his
   verbs, or, if it is gone, "Never mind, sir. It's handled." A missed call
   on the desk phone (president_office.js) lands in the same log and its
   callback fetches the same matter from the desk (presidentOffice.callBack).

   PUBLIC: CBZ.phoneApps = { news, log, missedCount, callBack, missed, pending,
     recents, contacts, call, choose, hangup,
     conv, ringing, answer, decline, ring, unread, land,
     markRead, isPresident, audit } and CBZ.cityPhoneNotify / cityPhoneNews.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.phoneApps) return;
  const g = CBZ.game || (CBZ.game = {});

  let CLOCK = 0;
  const RING_SECS = 20, RING_GAP = 8, END_HOLD = 2.6;

  // ---------------------------------------------------------------- text law
  function clean(s) {
    return String(s == null ? "" : s)
      .replace(/\s*[·•—–]\s*/g, ", ").replace(/…/g, "...")
      .replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").trim();
  }
  function money(n) { return "$" + Math.round(+n || 0).toLocaleString("en-US"); }
  function day() { try { return CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; } catch (e) { return 0; } }
  function surname(n) { const a = String(n || "").trim().split(/\s+/); return a[a.length - 1] || n; }
  function strHash(s) { s = String(s || ""); let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0x7fffff; return h; }

  // ---------------------------------------------------------------- world reads
  function W() { return CBZ.warroom || null; }
  function Pres() { return CBZ.presidency || null; }
  function us() { const w = W(); try { return w && w.nation ? w.nation() : null; } catch (e) { return null; } }
  function isPresident() { return !!us(); }
  function polGet(id) { try { return id && CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; } catch (e) { return null; } }
  function countryName(id) { const r = polGet(id); return (r && r.name) || id || ""; }
  // "Kingdom of Kesh" -> "Kesh", "Mbeya Federation" -> "Mbeya"
  function shortName(id) {
    return clean(countryName(id)).replace(/^(the\s+)?(republic|kingdom|federation|empire|state|commonwealth|union)\s+of\s+/i, "")
      .replace(/\s+(federation|republic|kingdom|empire|union)$/i, "").trim() || countryName(id);
  }
  function rel(a, b) { try { return CBZ.relations && CBZ.relations.get ? (CBZ.relations.get(a, b) || 0) : 0; } catch (e) { return 0; } }
  function identity(sid) {
    const O = CBZ.officials;
    if (!sid || !O || !O.identityOf) return null;
    try { const i = O.identityOf(sid); return i && i.name && i.name !== "Someone" ? i : null; } catch (e) { return null; }
  }
  function leaderOf(cid) {
    const rec = polGet(cid);
    if (!rec) return null;
    const holder = rec.office ? rec.office.holder : null;
    const who = identity(holder);
    let title = "President";
    try { if (CBZ.officials && CBZ.officials.titleFor) title = CBZ.officials.titleFor(rec) || title; } catch (e) {}
    if (/monarch/.test(String(rec.govType || "")) && title === "President") title = "King";
    const name = who ? who.name : null;
    return { cid: cid, title: title, name: name, display: name ? title + " " + surname(name) : title + " of " + shortName(cid), full: name ? title + " " + name : title + " of " + shortName(cid) };
  }
  function foreignCountries() {
    if (CBZ.presGame && CBZ.presGame.on) return [];             // (the real world is on the line there: president/phone.js)
    const me = us();
    let l = [];
    try { l = CBZ.polity && CBZ.polity.list ? (CBZ.polity.list("country") || []) : []; } catch (e) { l = []; }
    return l.filter(function (c) { return c && c.id && c.id !== me && !c.dissolved; });
  }
  function enemy() { const w = W(); try { return w && w.enemy ? w.enemy() : null; } catch (e) { return null; } }
  function cabinet() { const p = Pres(); try { return p && p.cabinet ? p.cabinet() : {}; } catch (e) { return {}; } }
  function dissentStage() { try { return CBZ.dissent ? CBZ.dissent.stage() | 0 : 0; } catch (e) { return 0; } }
  function press(key, opts) {
    const p = Pres();
    if (!p || !p.press) return { ok: false, why: "Nobody's answering." };
    try { return p.press(key, opts) || { ok: false, why: "" }; } catch (e) { return { ok: false, why: "It didn't go through." }; }
  }
  // A STRIKE IS AIMED BY YOU: the war room's target board (CBZ.warroom.pick)
  // opens over the call, and the order goes once a spot is chosen; the
  // answer comes back down the line
  function strike(key) {
    const Wr = W();
    if (!Wr?.pick) return { ok:false, why:"Map unavailable." };
    const r = Wr.pick(key, {
      onPick: target => speak(said(press(key, { target }))),
      onResult: result => speak(said(result)),
    });
    return r?.ok ? { ok:true, line:"" } : r;
  }
  function strikeChoices(country) {
    const ch = [{ id:"strike", label:"Airstrike", run:() => strike("strike") }];
    if (W()?.hasMeans?.("bomber",country)) ch.push({ id:"bomber", label:"Bomber strike", run:() => strike("bomber") });
    if (W()?.bunkerChoices?.(country)?.length) ch.push({ id:"bunker", label:"Bunker strike", run:() => strike("bunker") });
    return ch;
  }
  function emit(evt, payload) {
    const p = Pres();
    if (p && p.emit) { try { p.emit(evt, payload); return; } catch (e) {} }
    if (CBZ.news && CBZ.news.event) { try { CBZ.news.event(evt, payload); } catch (e) {} }
  }
  function speak(line) {
    line = clean(line);
    if (!line) return;
    if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(line, { secs: 3.2 }); } catch (e) {} }
  }
  function playerName() {
    const i = identity("player");
    return i ? i.name : "You";
  }
  function gangs() { return (CBZ.cityGangs || []).filter(function (gn) { return gn && !gn.isPlayer && !gn.absorbed && gn.id !== "player" && gn.bossName && !(gn.boss && gn.boss.dead); }); }
  function gangById(id) { const l = CBZ.cityGangs || []; for (let i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i]; return null; }

  /* ========================================================================
     MESSAGES: the city's one text sink (was city/phone.js's)
     ======================================================================== */
  const CONTROL_COPY_RE = /\[[A-Za-z0-9/\- ]{1,8}\]|\b(?:press|click|hold|tap)\b|\bLMB\b|\bRMB\b|Shift\+|\bWASD\b/i;
  const META_COPY_RE = /\b(?:NPC|HUD|UI|reticle|crosshair|respawn(?:ing)?|game over|tutorial|keybind|hotbar|controller|keyboard|mouse|frame ?rate|FPS|first[- ]person|third[- ]person)\b/i;
  const notices = [];            // every accepted notice (tests read CBZ.cityPhoneNews)
  const UNREAD = { news: 0, calls: 0 };
  let newsSeen = 0;
  function sender(from, app) {
    const s = clean(from);
    if (!s || /^(status|alert|system|messages?)$/i.test(s)) return app === "news" ? "City Desk" : "";
    if (/^objective$/i.test(s)) return "Dispatch";
    return s;
  }

  /* THE CALL LOG (owner, iPad: "someone told me the General was trying to
     call me ... I can't see missed calls, and I can't call back").
     One list, newest last: every call in, out and missed, and every text
     from a person. A missed call keeps what the caller wanted (PENDING,
     below) until it is answered or goes stale, and leaves one line to read
     ("Call me. It's Kesh."). Every row is a number you can ring. */
  const POLICE = "police-dispatch"; // "police" is the commissioner, a separate person.
  const LOG = [];
  let LOG_SEQ = 0;
  function hourNow() { try { const h = CBZ.citySunHour ? +CBZ.citySunHour() : NaN; return isFinite(h) ? h : null; } catch (e) { return null; } }
  function logEntry(dir, who, text) {
    const last = LOG[LOG.length - 1];
    if (who.id !== POLICE && last && last.dir === dir && last.name === who.name && last.text === clean(text || "") && CLOCK - last.t < 5) { last.t = CLOCK; return last; }
    const e = { n: ++LOG_SEQ, dir: dir, id: who.id || null, alt: who.alt || null, name: clean(who.name), role: clean(who.role || ""),
      text: clean(text || ""), t: CLOCK, day: day(), hr: hourNow(), returned: dir !== "missed" };
    LOG.push(e);
    if (LOG.length > 40) LOG.shift();
    if (dir === "missed" || dir === "text") UNREAD.calls++;
    return e;
  }
  // tests and the old callers: a text from a person
  function addRecent(name, text) { return logEntry("text", { name: name }, text); }
  // "Call me. They hit first." The caller's own first sentence, short.
  function voicemail(line) {
    const first = (clean(line).match(/^[^.?!]*[.?!]/) || [""])[0].trim();
    return first && first.length <= 44 && !/^(sir|mr\.? president)[.,!?]?$/i.test(first) ? "Call me. " + first : "Call me back.";
  }
  function whenText(e) {
    if (e.day !== day()) return "Day " + (e.day + 1);
    if (e.hr == null) return "";
    return CBZ.clock ? CBZ.clock.textAt(e.hr) : "";
  }
  CBZ.cityPhoneNotify = function (payload) {
    if (typeof payload === "string") payload = { text: payload };
    payload = payload || {};
    const text = clean(payload.text != null ? payload.text : (payload.body != null ? payload.body : ""));
    if (!text || CONTROL_COPY_RE.test(text) || META_COPY_RE.test(text)) return null;
    if (typeof CBZ.cityPhoneWorthy === "function" && !CBZ.cityPhoneWorthy(text, payload, false)) return null;
    const app = String(payload.app || "messages").toLowerCase();
    if (app === "news" && CBZ.news?.statusLine?.(text)) return null;
    const from = sender(payload.from, app);
    const item = { app: app, from: from, text: text, t: CLOCK };
    notices.push(item);
    if (notices.length > 40) notices.shift();
    if (app === "news") {
      // the City Desk's news is NEWS ONE's (city/newsroom.js); tv:false opts out
      if (payload.tv !== false && CBZ.news && CBZ.news.wire) { try { CBZ.news.wire(text, from); } catch (e) {} }
    } else if (from) {
      // whoever writes to you writes into his thread (city/messages.js)
      if (CBZ.messages && g.mode === "city") CBZ.messages.in({ id: payload.id, name: from, text: text, choices: payload.choices });
      else addRecent(from, text);
    }
    return item;
  };
  CBZ.cityPhoneNews = notices;

  /* ========================================================================
     NEWS: NEWS ONE's store, newest first
     ======================================================================== */
  function news() {
    const N = CBZ.news;
    let list = [];
    if (N && N.stories) { try { list = N.stories() || []; } catch (e) { list = []; } }
    const out = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      out.push({ h: clean(s.full || s.h), sub: clean(s.detail || s.sub || ""), cat: s.cat || "", breaking: s.kind === "breaking", t: s.t, age: N.age ? N.age(s) : null, story: s });
    }
    return out;
  }
  function newsCount() { const N = CBZ.news; try { return N && N.audit ? (N.audit().pushed | 0) : 0; } catch (e) { return 0; } }

  /* ========================================================================
     WHAT WHOEVER RULES SAYS IN PUBLIC (city/holler.js): the post is the act. The
     fifteen of Frontier do it among themselves by frontier/moves.js; this is the
     Republic's war room. -> { ok, why, answer() what the other one writes back }
     ======================================================================== */
  function decree(k, cid) {
    const me = us(), Wr = W(), out = function (r, headline, breaking, answer) { if (!r || !r.ok) return { ok: false, why: clean((r && r.why) || "It didn't post.") }; emit("social-post", { by: playerName(), option: k + ":" + cid, headline: headline, breaking: breaking }); return { ok: true, answer: answer || null }; };
    if (!me || !cid) return { ok: false, why: "There's nobody there to talk to." };
    const Ld = leaderOf(cid), nm = Ld ? Ld.display : shortName(cid);
    if (k === "war") return out(Wr && Wr.war ? Wr.war({ foe: cid }) : null, "President declares war on " + shortName(cid) + " in a post", true, function () { return shortName(me) + " is going to regret this."; });
    if (k === "peace") return out(Wr && Wr.peace ? Wr.peace() : null, "President ends the war with " + shortName(cid) + " in a post", false, function () { return "We're ending this war. Both sides have lost enough."; });
    if (k !== "threaten" || !CBZ.relations || !CBZ.relations.event) return { ok: false, why: "It didn't post." };
    const Po = CBZ.politics; let v;
    if (Po && Po.act && Po.owns && Po.owns(me)) { Po.act("threaten", { target: cid, by: "self", scale: 1.2 }); v = rel(me, cid); } else v = CBZ.relations.event(me, cid, "insult", 15);
    return out({ ok: true }, "President threatens " + nm + " in a post", false, function () {
      if (v <= -85 && !enemy() && CBZ.polwar && CBZ.polwar.declareWar) { let w = null; try { w = CBZ.polwar.declareWar(cid, me, {}); } catch (e) { w = null; } if (w) return "Fine. Then we're at war."; }
      return approvalOf(me) < 40 ? "That's big talk from someone whose own voters want them gone." : "We'll see about that.";
    });
  }
  function approvalOf(id) { const r = polGet(id); return r && r.approval != null ? +r.approval : 50; }

  /* ========================================================================
     CALLS
     ======================================================================== */
  function contacts() {
    const out = [{ id: POLICE, name: "Police", kind: "service" }, ...(CBZ.netPhone?.contacts() || []), ...(CBZ.netMeet?.contacts() || [])];
    if (CBZ.jailVisits) {
      const facilities = new Set(inmates().map(facilityName));
      for (const name of facilities) out.push({ id: "facility:" + name, name, kind: "service" });
    }
    const me = us();
    if (!me && CBZ.armyStrikeCountry?.("strike")) out.push({ id:"army-command", name:"Command", kind:"service" });
    if (me) {
      // the one who speaks for the crowd at your gate, while there is one
      callable().forEach(function (p) { if (p.kind === "crowd") out.push({ id: p.id, name: p.name, role: p.title, kind: "crowd" }); });
      // every post that has somebody in it (city/president_staff.js); the
      // Treasury Secretary has no body anywhere, so this is how you reach him
      STAFF.forEach(function (s) {
        const c = staffPerson(s.id);
        if (c) out.push({ id: s.id, name: s.id === "general" ? (c.display || c.name) : c.name, role: s.role, kind: "staff" });
      });
      // the rest of the country's people he can send for (president_meet.js;
      // the bosses, the people he met and the leaders have rows of their own)
      callable().forEach(function (p) { if (/^(rival|sen|gov|biz|press)$/.test(p.kind)) out.push({ id: p.id, name: p.name, role: p.title + (p.place ? ", " + p.place : ""), kind: p.kind === "press" ? "press" : "state" }); });
    }
    // your gang is a chat, not a number (city/gangchat.js): the first row opens it
    if (CBZ.gangChat && CBZ.gangChat.has()) out.unshift({ id: "crew", name: CBZ.gangChat.name(), role: CBZ.gangChat.size() + " people", kind: "crew", chat: true });
    const D = CBZ.cityDialogue;
    if (D && D.contacts) {
      let l = [];
      try { l = D.contacts() || []; } catch (e) { l = []; }
      l.forEach(function (c) { out.push({ id: "met:" + c.id, name: c.name, role: c.friend ? "Friend" : (c.org ? String(c.org) : ""), kind: "met", pending: !!c.pending }); });
    }
    gangs().forEach(function (gn) { out.push({ id: "gang:" + gn.id, name: gn.bossName, role: gn.name, kind: "gang" }); });
    if (me) foreignCountries().forEach(function (c) { const L = leaderOf(c.id); if (L) out.push({ id: "leader:" + c.id, name: L.display, role: countryName(c.id), kind: "leader" }); });
    // (whoever else has people to ring: CBZ.phoneBook [{ contacts() -> rows, script(id) -> { line, choices } | null }], src/frontier/moves.js)
    for (const B of CBZ.phoneBook || []) { try { for (const c of B.contacts() || []) out.push(c); } catch (e) {} }
    let air = null;
    try { air = CBZ.cityAirServices ? CBZ.cityAirServices() : null; } catch (e) { air = null; }
    // your assistant: brings a car or a helicopter you own (city/assistant.js)
    const AS = CBZ.cityAssistant;
    if (AS) out.push({ id: "assistant", name: "Assistant", role: (AS.name && AS.name()) || "Brings your cars", kind: "service" });
    if (air && air.hangar) out.push({ id: "jet", name: "Hangar", role: "F-35", kind: "service" });
    if (CBZ.cityGig) out.push({ id: "dispatch", name: "Dispatch", role: "Work", kind: "service" });
    return out;
  }
  // Keep the jail directory tied to live custody records. A caller or a
  // missed message may still be on the phone after release or transfer.
  function facilityName(r) { return r.facility?.name || "Jail"; }
  function inmates() {
    const records = CBZ.custody?.held?.() || [];
    return records.filter(r => r.agency !== "gang" && (r.status === "held" || r.status === "convicted"));
  }
  function visitInmate(id) {
    if (!inmates().some(r => r.id === id)) return { ok:false, msg:"No longer in custody." };
    return CBZ.jailVisits?.route(id) || { ok:false, msg:"Visiting is unavailable." };
  }
  function booking(r) {
    if (!r || !r.name || r.agency === "gang" || !["held","convicted"].includes(r.status)) return null;
    const id = r.id, line = r.name + " is in custody at " + (r.facility?.name || "the jail") + ".";
    return { key:"booking:" + id, id:"booking:" + id, name:"Police", role:"Custody desk",
      line, voicemail:line, choices:[
        { id:"visit", label:"Plan a visit", run() {
          const result = visitInmate(id);
          return { ok:result.ok, line:result.msg, why:result.msg };
        } },
        { id:"later", label:"Later", run:() => ({ok:true,line:"No problem. Call us if you need directions."}) },
      ] };
  }
  CBZ.jailCall = function (r) {
    const call = booking(r);
    return call && ring(call);
  };
  function jailTargets() {
    const visits = CBZ.jailVisits;
    if (!visits || !isPresident()) return [];
    const people = new Map(), seen = new Set();
    function add(p) {
      if (!p?.id || !p.name || people.has(p.id) || (p.sid && seen.has(p.sid)) || !visits.canOrder(p)) return;
      people.set(p.id, p);
      if (p.sid) seen.add(p.sid);
    }
    for (const p of callable()) add(p);
    // The meeting list includes only the last six friends. Keep the rest
    // of the phone book, too. Services and crew hotlines are never people.
    for (const c of CBZ.cityDialogue?.contacts?.() || []) {
      add({ id:"met:" + c.id, kind:"met", name:c.name, gender:c.gender, sid:c.sid,
        title:c.friend ? "Friend" : c.org || "Contact", notable:0.1 });
    }
    // Meeting a leader normally sends an envoy. An order must identify
    // the actual head of state, including the rulers in Frontier.
    const Q = CBZ.frontier?.realm;
    for (const c of contacts()) if (c.kind === "leader") {
      const cid = c.id.startsWith("leader:") ? c.id.slice(7) :
        Q && /^land:\d+$/.test(c.id) ? Q.id(+c.id.slice(5)) : null;
      if (cid) add(CBZ.stateVisit?.person?.(cid));
    }
    return Array.from(people.values());
  }
  function orderArrest(p) {
    // A reshuffle during confirmation must not arrest the new officeholder.
    const person = jailTargets().find(q => q.id === p.id && q.sid === p.sid && q.name === p.name);
    if (!person) return { ok:false, msg:"That order is no longer available." };
    return CBZ.jailVisits.order(person);
  }
  function contactById(id) { const l = contacts(); for (let i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function Meet() { return CBZ.presidentMeet || null; }
  function callable() { const T = Meet(); if (!T || !T.people) return []; try { return T.people() || []; } catch (e) { return []; } }
  /* COME TO MY OFFICE. He answers there and then, on the line. If there is
     something he wants first, the two answers to that take the place of the
     buttons and the call stays open. */
  function summon(id, label) {
    const T = Meet();
    if (!T || !T.ask || !us()) return null;
    let who = null; try { who = T.who(id); } catch (e) { who = null; }
    if (!who) return null;
    const done = function (a) {
      const ok = /^(now|later|sends|coming)$/.test(a.verdict);
      return { ok: ok, line: a.line, why: a.line || "He hung up.", meeting: a.verdict };
    };
    return { id: "come", label: label || "Invite", run: function () {
      const a = T.ask(id);
      if (a.verdict !== "price") return done(a);
      return { ok: false, pending: true, why: a.line, choices: [
        { id: "pay", label: a.price.label, run: function () { return done(T.pay(id)); } },
        { id: "nopay", label: "Reject", run: function () { T.declined(id); return { ok: true, line: "Your choice." }; } },
      ] };
    } };
  }
  const STAFF = [
    { id: "vp", role: "Vice President" },
    { id: "general", role: "General" }, { id: "chief", role: "Chief of Staff" }, { id: "bureau", role: "Bureau Director" },
    { id: "police", role: "Police Commissioner" }, { id: "treasury", role: "Treasury Secretary" }, { id: "cia", role: "CIA Director" },
    { id: "ss", role: "Secret Service Director" }, { id: "interior", role: "Interior Minister" }, { id: "press", role: "Press Secretary" },
  ];
  // the heads of the services take a quiet word: a deal off the books
  // (city/politics.js deal: their service's loyalty, a hidden scandal risk)
  const HEAD_INST = { general: "army", bureau: "fbi", police: "police", cia: "cia", ss: "ss" };
  function quietWord(role) {
    const Po = CBZ.politics;
    if (!Po || !Po.deal || !HEAD_INST[role]) return null;
    return { id: "deal", label: "Bribe $40,000", run: function () { return Po.deal(HEAD_INST[role], { kind: "bribe", amount: 40000 }); } };
  }
  function staffPerson(role) {
    const PS = CBZ.presidentStaff;
    if (PS && PS.person) { try { return PS.person(role); } catch (e) { return null; } }
    const c = cabinet()[role];
    return c && !c.dead ? c : null;
  }
  // the one way to let somebody go by phone (city/president_staff.js)
  function resign(role) {
    return { id: "resign", label: "Fire", run: function () {
      const PS = CBZ.presidentStaff;
      if (!PS || !PS.dismiss) return { ok: false, why: "You'll have to do that in person." };
      return PS.dismiss(role, { via: "phone" });
    } };
  }
  // the answer on the line: his reply, or why it can't be done. An empty line
  // means the thing answers for itself (the pilot reads his own tasking back).
  function said(r, okLine) {
    if (r && r.ok) return r.line === "" ? "" : (r.line || okLine || "Done.");
    return (r && r.why) || "I can't do that.";
  }

  /* AN ORDER ABOUT SOMEBODY WHO IS NOT HERE, given to the head of a service
     (city/sentmen.js): a name, what you want done, and he decides. */
  function SM() { return CBZ.sentMen || null; }
  function orderBy(id) {
    const S = SM();
    if (!S || !us() || !S.heads()[id]) return null;
    const attempt = CBZ.presidentAttempt?.status(id);
    if (attempt) return { id:"calloff", label:"Call off", run:() => CBZ.presidentAttempt.cancel(id) };
    if (S.out(id).some(function (o) { return o.state !== "back" && !o.result; })) return { id: "calloff", label: "Call them off", run: function () { return S.callOff(id) ? { ok: true, line: "I'm turning them around." } : { ok: false, why: "It's too late for that." }; } };
    // (every one of them: city/phone.js draws more than five as a list one scrolls)
    const page = function () {
      const ch = S.names(id).map(function (q) { return { id: "who:" + q.id, label: q.name + (q.title ? ", " + q.title : ""), run: function () { return what(q); } }; });
      return ch.length ? { ok: false, pending: true, why: "Who?", choices: ch } : { ok: false, why: "Who?" };
    };
    const what = function (q) {
      const o = q.gender === "f" ? "her" : "him";
      const go = v => () => {
        if (v === "kill" && CBZ.presidentAttempt) {
          const r = CBZ.presidentAttempt.pick(id, q.id);
          return r.ok ? { ok:true, line:"" } : r;
        }
        const r = S.ask(id, q.id, v);
        return r.ok ? { ok:true, line:r.line } : { ok:false, why:r.line };
      };
      if (id === "bureau" || id === "cia") return go("detain")();
      return { ok: false, pending: true, why: "What do you want me to do?", choices: [{ id: "detain", label: "Arrest " + o, run: go("detain") }, { id: "kill", label: "Kill " + o, run: go("kill") }, { id: "no", label: "Cancel", run: function () { return { ok: true, line: "Sorry, who?" }; } }] };
    };
    return { id:"name", label:(id === "bureau" || id === "cia") ? "Order an arrest" : "Name target", run:page };
  }
  // ...and you can ring the man himself while they are on the road
  function warnHim(id) {
    const pid = id.replace(/^land:/, "ruler:").replace(/^leader:/, "state:");
    const S = SM(), o = S && S.out().filter(function (q) { return (q.pid === id || q.pid === pid) && q.state !== "back" && !q.result && !q.warned; })[0];
    return o ? { id: "warn", label: "Warn", run: function () { S.warn(o.pid); return { ok: true, line: "Wait, who is? Oh God. Okay, I'm getting out of here." }; } } : null;
  }

  // what a person says when you ring him, and what you can say back; to a
  // President, the first thing he can say is "Come to my office"
  function script(id) {
    if (id.startsWith("peer:")) return CBZ.netMeet?.script(id) || {line:"Unavailable.", choices:[]};
    const s = scriptOf(id), sm = summon(id, id.indexOf("leader:") === 0 ? "Send me your ambassador" : null);
    // A head of state and an ambassador are separate appointments. Larger
    // menus scroll, so adding an action must never displace an existing one.
    if (sm && (s.choices || []).some(c => c.id === "come")) sm.id = "ambassador";
    const order = orderBy(id);
    const actions = [warnHim(id), sm];
    if ((id === "bureau" || id === "cia") && order?.id !== "calloff" && CBZ.presidentAttempt?.available(id)) {
      actions.push({ id:"attempt", label:"Assassinate", run() {
        const result = CBZ.presidentAttempt.pick(id);
        return result.ok ? { ok:true, line:"" } : result;
      } });
    }
    s.choices = actions.concat(order, s.choices || []).filter(Boolean);
    return s;
  }
  function scriptOf(id) {
    for (const B of CBZ.phoneBook || []) {
      let s;
      try { s = B.script(id); } catch (e) { continue; }
      if (!s) continue;
      const F = CBZ.frontier, SV = CBZ.stateVisit;
      if (/^land:\d+$/.test(id) && F && F.realm && SV && SV.meetingChoice) {
        const cid = F.realm.id(+id.slice(5)), pl = SV.plan && SV.plan();
        if (pl && pl.cid === cid && SV.reminder) s.line = SV.reminder(cid);
        else {
          const meeting = SV.meetingChoice(cid);
          if (meeting) s.choices = [meeting].concat(s.choices || []);
        }
      }
      return s;
    }
    const me = us(), Wr = W(), st = dissentStage();
    if (id === "army-command") {
      const country = !me && CBZ.armyStrikeCountry?.("strike");
      return country && Wr ? { line:"Orders, General?", choices:strikeChoices(country) } : { line:"No answer.", choices:[] };
    }
    if (id === "general" && me && Wr) {
      const foe = enemy();
      const ch = [];
      // the army is plotting: letting him go is the first thing on the line
      if (st >= 3) ch.push(resign("general"));
      ch.push(...strikeChoices(me));
      if (!foe) {
        let cw = null;
        try { cw = Wr.canWar(); } catch (e) { cw = null; }
        if (cw && cw.ok) ch.push({ id: "war", label: "War on " + shortName(cw.foe), run: function () { return Wr.war({ foe: cw.foe }); } });
      }
      if (Wr.warheads && Wr.warheads() > 0) ch.push({ id: "nuke", label: "Nuke", run: function () { return strike("nuke"); } });
      if (st >= 1) ch.push({ id: "streets", label: "Clear streets", run: function () { return CBZ.dissent.crackdown(); } });
      const line = st >= 3 ? "Yes?" : foe ? shortName(foe) + " is still fighting, sir. What do you want us to do?" : "Yes, sir. What do you need?";
      const qw = quietWord("general");
      if (qw) ch.push(qw);
      if (st < 3) ch.push(resign("general"));
      return { line, choices:ch };
    }
    if (id === "chief" && me) {
      const ch = [{ id: "ride", label: "Send the car", run: ride }];
      if (st >= 3 || enemy()) ch.push({ id: "bunker", label: "Go to bunker", run: function () { return CBZ.dissent ? CBZ.dissent.bunker() : { ok: false, why: "" }; } });
      if (st >= 1) ch.push({ id: "address", label: "Address the nation", run: function () { return CBZ.dissent.concede(); } });
      const line = st >= 4 ? "Sir, we need to get you out of there right now." : st >= 2 ? "Sir, the opposition's getting organized. I'm worried about it." : "Sir?";
      return { line: line, choices: ch.slice(0, 2).concat([resign("chief")]) };
    }
    // THE VICE PRESIDENT says what he thinks, and takes work (president_staff.js)
    if (id === "vp" && me) {
      const PS = CBZ.presidentStaff;
      const job = function (k, label) { return { id: "vp-" + k, label: label, run: function () { const r = PS.vpTask(k); return r && r.ok ? { ok: true, line: r.line } : { ok: false, why: (r && r.line) || "Not today." }; } }; };
      const ch = PS && PS.vpTask ? [job("speak", "Speak for me"), job("hill", "Work Congress")] : [];
      // HE RINGS THEM for you: three names of the hour, not the list of thirty (city/president_rings.js)
      const RG = CBZ.presidentRings, T3 = Meet();
      if (RG && T3) ch.unshift({ id: "getme", label: "Invite someone", run: function () {
        const L = RG.three(); if (!L.length) return { ok: false, why: "There's nobody else we can ask today." };
        return { ok: false, pending: true, why: "Who do you want to ask? They might say no.", choices: L.map(function (P) { return { id: "get:" + P.id, label: RG.label(P), run: function () {
          const o = summon(P.id), r = o ? o.run() : null; if (!r) return { ok: false, why: "Nobody's answering." };
          const said = (r.line || r.why || ""), q = said ? "\"" + said + "\" " : "";
          if (r.pending) return Object.assign(r, { why: q + "What do you want me to tell them?" });
          return { ok: r.ok, line: q + RG.relay(P, { verdict: r.meeting }), why: q + RG.relay(P, { verdict: r.meeting }) };
        } }; }) };
      } });
      if (st >= 1 && ch.length) ch.push(job("street", "Calm the street"));
      return { line: (PS && PS.vpOpinion && PS.vpOpinion()) || "Yes?", choices: ch.concat([resign("vp")]) };
    }
    // a senator, a governor, an owner, the reporter: he picks up
    if (me && /^(sen:|gov:|biz:|rival$|reporter$)/.test(id)) {
      const T = Meet(), l = T && T._like ? T._like(id) : 50;
      return { line: l == null ? "" : l < 30 ? "What do you want?" : l < 55 ? "Wow, I wasn't expecting to hear from you." : "Good to hear from you.", choices: [] };
    }
    // the rest of the cabinet and the press secretary: a word, and the one verb
    if (/^(bureau|police|treasury|cia|ss|interior|press)$/.test(id) && me) {
      const LINE = { bureau: "Director.", police: "Commissioner here.", treasury: "Treasury.", cia: "Langley.", ss: "Service.", interior: "Interior.", press: "Yes, sir?" };
      const qw = quietWord(id);
      return { line: LINE[id], choices: qw ? [qw, resign(id)] : [resign(id)] };
    }
    if (id.indexOf("leader:") === 0 && me) {
      const cid = id.slice(7), Rn = CBZ.presRun && CBZ.presRun.on() ? CBZ.presRun.ask(cid) : null;       // (he is on the run: one friend, one thing)
      if (Rn) return Rn;
      const v = rel(me, cid), atWar = enemy() === cid;
      const line = atWar ? "You've got some nerve calling me." : v <= -40 ? "What do you want?" : v >= 30 ? "Good to hear from you, friend." : "I'm listening.";
      const ch = [{ id: "threaten", label: "Threaten", run: function () { return threaten(cid); } }];
      if (atWar) ch.push({ id: "peace", label: "Make peace", run: function () { const r = Wr.peace(); return r && r.ok ? { ok: true, line: "Fine. It's over." } : r; } });
      else ch.push({ id: "deal", label: "Offer a deal", run: function () { return deal(cid); } });
      // HE HIMSELF, at your house, at seven (city/statevisit.js); he can say no
      const SV = CBZ.stateVisit, pl = SV && SV.plan();
      if (pl && pl.cid === cid) return { line: SV.reminder ? SV.reminder(cid) : "I'll see you at seven.", choices: ch.slice(0, 1) };
      if (SV && SV.meetingChoice) { const meeting = SV.meetingChoice(cid); if (meeting) ch.unshift(meeting); }
      else if (SV && SV.canAsk(cid)) ch.unshift({ id: "come", label: "Invite", run: function () { const r = SV.invite(cid); return r.ok ? { ok: true, line: r.line } : { ok: false, why: r.why }; } });
      return { line: line, choices: ch };
    }
    if (id.indexOf("gang:") === 0) {
      const gid = id.slice(5);
      let s = 0;
      try { s = CBZ.cityGangStanding ? CBZ.cityGangStanding(gid) : 0; } catch (e) { s = 0; }
      const line = s <= -40 ? "Are you out of your mind, calling me?" : s >= 30 ? "What's up." : "Who is this?";
      return { line: line, choices: [
        { id: "truce", label: "Offer truce", run: function () {
          let cur = 0; try { cur = CBZ.cityGangStanding(gid); } catch (e) {}
          if (cur <= -60) return { ok: false, why: "It's too late for that." };
          if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gid, 15);
          return { ok: true, line: "Fine. Stay off our blocks." };
        } },
        { id: "threaten", label: "Threaten", run: function () { return phoneThreat(id); } },
      ] };
    }
    if (id.indexOf("met:") === 0) {
      const cid = id.slice(4), D = CBZ.cityDialogue;
      let c = null;
      try { const l = D && D.contacts ? D.contacts() : []; for (let i = 0; i < l.length; i++) if (l[i].id === cid) c = l[i]; } catch (e) { c = null; }
      if (!c || !c.pending) return { line: c?.friend ? "Hey! What’s up?" : "Hello?", choices: [] };
      return metOffer(c);
    }
    if (id === "assistant" && CBZ.cityAssistant) return CBZ.cityAssistant.script();
    if (id === "jet") return { line: "Hangar.", choices: [{ id: "strike", label: "Airstrike", run: function () { return CBZ.cityCallAirstrike && CBZ.cityCallAirstrike() ? { ok: true, line: "" } : { ok: false, why: "Jet can't go right now." }; } }] };
    if (id === "dispatch") {
      const G = CBZ.cityGig;
      let act = null;
      try { act = G && G.active ? G.active() : null; } catch (e) { act = null; }
      if (act) return { line: "You're already on a job.", choices: [{ id: "drop", label: "Drop job", run: function () { try { G.fail("dropped"); } catch (e) {} return { ok: true, line: "Your call." }; } }] };
      const job = function (kind) { return function () {
        let l = [];
        try { l = G.offer(kind) || []; } catch (e) { l = []; }
        if (!l.length) return { ok: false, why: "I don't have anything for you right now." };
        let ok = false;
        try { ok = G.accept(l[0]); } catch (e) { ok = false; }
        return ok ? { ok: true, line: "It's yours. I marked the pickup on your map." } : { ok: false, why: "Sorry, somebody already took it." };
      }; };
      return { line: "Dispatch.", choices: [
        { id: "cab", label: "Call taxi", run: function () { const T = CBZ.taxi; return T && T.call && T.call() ? { ok: true, line: "On its way to you." } : { ok: false, why: "Sorry, we don't go out that far." }; } },
        { id: "taxi", label: "Drive taxi", run: job("taxi") },
        { id: "smuggle", label: "Smuggle", run: job("smuggle") },
      ] };
    }
    return { line: "", choices: [] };
  }
  function metOffer(c) {
    const p = c.pending, D = CBZ.cityDialogue;
    const line = p.kind === "job" ? "Got work. " + clean(p.title || "A job") + ", " + money(p.pay) + "." : "Meet me at " + clean(p.place || "the spot") + ".";
    const ans = function (yes, l) { return function () { let ok = false; try { ok = D.phoneAnswer(c.id, yes); } catch (e) { ok = false; } return ok ? { ok: true, line: l } : { ok: false, why: "Forget it then." }; }; };
    return { line: line, choices: [
      { id: "yes", label: "Accept", run: ans(true, "Good.") },
      { id: "no", label: "Reject", run: ans(false, "Your loss.") },
    ] };
  }
  function ride() {
    const p = Pres(), Pl = CBZ.player;
    const site = p && p.site ? (function () { try { return p.site(); } catch (e) { return null; } })() : null;
    const near = site && Pl && Pl.pos && Math.hypot((site.cx || 0) - Pl.pos.x, (site.cz || 0) - Pl.pos.z) < 260;
    if (near && CBZ.motorcade && CBZ.motorcade.run) {
      let h = null;
      try { h = CBZ.motorcade.run({ principal: "player" }); } catch (e) { h = null; }
      if (h) return { ok: true, line: "The car's on the court, sir." };
    }
    if (CBZ.cityCallChopper && CBZ.cityCallChopper()) return { ok: true, line: "The helicopter's coming to you." };
    return { ok: false, why: "Nothing can get to you right now." };
  }
  function threaten(cid) {
    const me = us();
    if (!me || !CBZ.relations || !CBZ.relations.event) return { ok: false, why: "The line went dead." };
    const v = CBZ.relations.event(me, cid, "insult", 15);
    rememberThreat(cid);
    const L = leaderOf(cid);
    emit("phone-call", { text: "President threatens " + (L ? L.display : shortName(cid)) + " by phone", with: cid, headline: "President threatens " + (L ? L.display : shortName(cid)) + " by phone" });
    if (v <= -85 && !enemy() && CBZ.polwar && CBZ.polwar.declareWar) {
      let w = null;
      try { w = CBZ.polwar.declareWar(cid, me, {}); } catch (e) { w = null; }
      if (w) return { ok: true, line: "Okay, then we'll do this the hard way." };
    }
    return { ok: true, line: v <= -60 ? "You're going to regret saying that." : v >= 15 ? "I thought we were friends. I'm going to have to tell my cabinet about this." : "I expected better from you." };
  }
  const DEAL_COST = 20000;
  function deal(cid) {
    const me = us(), rec = polGet(me);
    if (!rec || !CBZ.relations || !CBZ.relations.event) return { ok: false, why: "The line went dead." };
    if ((rec.treasury || 0) < DEAL_COST) return { ok: false, why: "Come back when you can pay." };
    rec.treasury -= DEAL_COST;
    CBZ.relations.event(me, cid, "trade", 15);
    const L = leaderOf(cid);
    emit("phone-call", { text: "President strikes a deal with " + (L ? L.display : shortName(cid)), with: cid, headline: shortName(me) + " and " + shortName(cid) + " strike a deal" });
    return { ok: true, line: "We can work with that." };
  }

  // ---- what a caller still wants (a missed call's matter) ----
  // id -> {line, choices, until}. Kept until you answer it or it goes stale;
  // calling that person back (from the log or from Contacts) is how it reaches
  // you. The desk's own matters (id "desk:<matter>") live in
  // president_office.js and are fetched from there (callBack).
  const PENDING = {};
  const PENDING_SECS = 180;
  function keepPending(id, line, choices) {
    if (!id || id.startsWith("peer:") || id.indexOf("desk:") === 0 || id.indexOf("met:") === 0 || !choices || !choices.length) return;
    PENDING[id] = { line: clean(line), choices: choices, until: CLOCK + PENDING_SECS };
  }
  function pendingFor(id) {
    const p = PENDING[id];
    if (!p) return null;
    if (CLOCK > p.until || (isStaff(id) && !staffPerson(id))) { delete PENDING[id]; return null; }
    return p;
  }
  function isStaff(id) { return STAFF.some(function (s) { return s.id === id; }); }
  function handled() { return isPresident() ? "Never mind, sir. It's handled." : "Never mind. It's handled."; }

  // ---- the call in progress (one at a time) ----
  let CONV = null;      // {id, name, role, line, choices:[{id,label,run}], incoming, state:"talk"|"done", reply, endAt, onDrop}
  function publicConv() {
    if (!CONV) return null;
    return {
      id: CONV.id, open: !!CONV.open, live: !!CONV.live, dialing: !!CONV.dialing && CONV.state === "talk", name: CONV.name, role: CONV.role, line: CONV.line, incoming: !!CONV.incoming, state: CONV.state,
      reply: CONV.reply || "", since: CLOCK - CONV.t0,
      choices: CONV.state === "talk" ? CONV.choices.map(function (c) { return { id: c.id, label: c.label }; }) : [],
    };
  }
  function rememberThreat(cid) {
    const H = CBZ.headsOfState;
    if (H && H.feel) H.feel(cid, -10, "phoneThreat");
  }
  // Short refusals run on the phone clock, specific to this life and number.
  const refusals = new Map();
  function phoneThreat(id) {
    const F = CBZ.frontier;
    if (/^land:\d+$/.test(id) && F && F.realm && F.moves) {
      const m = F.moves.mine(), b = +id.slice(5), Q = F.realm;
      if (m >= 0 && m !== b) {
        const close = Q.likes(m, b) >= 30;
        Q.sour(m, b, -14);
        rememberThreat(Q.id(b));
        if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
        return { ok: true, line: close ? "So your word means nothing." : "Go ahead and try. My guards will be waiting." };
      }
    }
    if (id.startsWith("leader:") && us()) return threaten(id.slice(7));
    if (id.startsWith("gang:")) {
      const gid = id.slice(5), s = CBZ.cityGangStanding ? CBZ.cityGangStanding(gid) : 0;
      if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(gid, 0.6);
      if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gid, -15);
      if (us() && Meet() && Meet().phoneThreat) Meet().phoneThreat(id);
      return { ok: true, line: s >= 30 ? "After all we did for you? Stay off our blocks." : s <= -40 ? "We know where you live." : "You just made a mistake." };
    }
    if (id.startsWith("man:")) return { ok: true, line: CBZ.gangChat && CBZ.gangChat.threat(id) || "What did I do?" };
    const T = Meet(), reply = us() && T && T.phoneThreat && T.phoneThreat(id);
    if (isStaff(id) && !reply && CBZ.presidentStaff && CBZ.presidentStaff.nudge) CBZ.presidentStaff.nudge(id, -14);
    if (id.startsWith("met:") && CBZ.cityDialogue && CBZ.cityDialogue.phoneThreat) {
      const friend = CBZ.cityDialogue.phoneThreat(id.slice(4));
      return { ok: true, line: friend ? "I trusted you. Don't call me again." : "Don't call me again." };
    }
    if (reply) return { ok: true, line: reply };
    for (const [key, r] of refusals) if (r.until <= CLOCK || r.world !== g.cityWorld) refusals.delete(key);
    if (id.startsWith("staff:") && F && F.realm && F.realm.stir) F.realm.stir(+id.slice(6), -4);
    refusals.set(id, { world: g.cityWorld, until: CLOCK + 60 });
    return { ok: true, line: id === "dispatch" ? "I'm not giving you any more work for a while." :
      id === "jet" ? "I'm not sending anything out right now. Call back when you've calmed down." :
      id === "assistant" ? "Get your own car for a while." : isStaff(id) || id.startsWith("staff:") ? "I'm going to hang up now, sir." : "I'm blocking your calls for a while." };
  }
  // The desk is a shortcut into Calls. Services, group orders and jail
  // bookings still use their own verbs and never appear as dinner guests.
  function canInvite(id) {
    if (id.startsWith("peer:")) return !!CBZ.netMeet?.has(id);
    if (/^[rp]:/.test(id)) return !!CBZ.folks?.awake(id);
    return id.startsWith("pw:") || isStaff(id) || /^(crowd|reporter|rival|assistant|gun:fitch)$|^(sen|gov|biz|leader|gang|met|staff|land|opp):/.test(id);
  }
  // MEET: the map comes up, you pick the spot, he says yes or no
  const meetChoice = (id,name) => ({id:"meet",label:"Meet",run:() => {
    const r = CBZ.phoneMeet?.pick(id,name.split(" ")[0],{say:v => meetSaid(id,name,v)}) || {ok:false,why:"I can't meet today."};
    return r.ok ? {ok:true,line:"",held:true} : r;
  }});
  // what he says to it: on the line while it stands, else he writes it
  function meetSaid(id, name, r) {
    if (!r) return; const line = clean(r.ok ? r.line : r.why), on = CONV && CONV.id === id && CONV.state !== "gone";
    if (on) { CONV.state = "talk"; CONV.endAt = 0; CONV.reply = line; CONV.choices = r.choices || []; CONV.callbackChoices = CONV.choices; if (CONV.open || CONV.live) CONV.idleEnd = CONV.open ? CLOCK + OPEN_SECS : 0; else if (!CONV.choices.length) { CONV.state = "done"; CONV.endAt = CLOCK + END_HOLD; } speak(line); }
    else if (line && CBZ.messages) CBZ.messages.in({id,name,text:line,choices:r.choices});
  }
  function offerMeeting(c, id) {
    if (!canInvite(id) || id.startsWith("peer:") || id.startsWith("pw:")) return;
    const state = /^(leader|land):/.test(id);
    const has = key => c.choices.some(choice => choice.id === key);
    if (state) {
      // The diplomatic menu owns the head of state. An invitation to
      // their ambassador is a separate action and cannot replace it.
      if (c.choices.some(o=>o.meeting)) return;
      const cid = id.startsWith("land:") ? CBZ.frontier?.realm?.id(+id.slice(5)) : id.slice(7);
      const meet = cid && CBZ.stateVisit?.meetingChoice?.(cid);
      c.choices = [meet || {id:"meet",label:"Ask to meet",run:()=>({ok:false,
        why:cid && CBZ.stateVisit?.plan?.()?.cid===cid ? CBZ.stateVisit.reminder(cid) : "I can't arrange a visit right now."})},
        ...c.choices.map(v => v.id==="come" ? {...v,id:"ambassador"} : v)];
      return;
    }
    const invite = has("come") ? null : summon(id);
    const add = [];
    if (invite) add.push(invite);
    // a spot on the map. Whoever cannot leave asks you to come to him: that is his answer (city/phone_meet.js)
    if (!has("meet")) add.push(meetChoice(id,c.name));
    const choices = c.choices.slice();
    const at = choices.findIndex(o=>o.id==="come");
    // Return calls keep the question and its original replies together.
    const urgent = c.incoming || c.matter || choices[0]?.id==="resign";
    choices.splice(urgent ? choices.length : at+1,0,...add);
    c.choices = choices;
  }
  const OPEN_SECS = 35;
  // he has picked up
  function connect(id, line) {
    if (!CONV || CONV.state !== "talk" || CONV.id !== id) return false;
    CONV.dialing = false; CONV.pick = 0; CONV.t0 = CLOCK; CONV.line = clean(line || "");
    if (CONV.open && !CONV.choices.length || CONV.live) CONV.choices = [meetChoice(id, CONV.name)];
    if (CONV.open) CONV.idleEnd = CLOCK + OPEN_SECS;
    if (CONV.line) speak(CONV.line);
    return true;
  }
  // the other end is gone. why: what is on the glass for a moment
  function cut(id, why) {
    if (RINGING && RINGING.id === id) { const r = RINGING; RINGING = null; lastRingEnd = CLOCK; logEntry("missed", r, ""); return; }
    for (let i = QUEUE.length - 1; i >= 0; i--) if (QUEUE[i].id === id) QUEUE.splice(i, 1);
    if (!CONV || CONV.id !== id || CONV.state !== "talk") return;
    CONV.onDrop = null; CONV.choices = []; CONV.dialing = false; CONV.reply = clean(why || ""); CONV.line = ""; CONV.state = "done"; CONV.endAt = CLOCK + (why ? END_HOLD : 0.4);
  }
  /* SOMEBODY OF THE TOWN. He picks up when he is awake and has a hand free, and says hello as he would (city/talk.js) */
  function dialPerson(id, who) {
    const F = CBZ.folks, a = F.of(id), name = (who && who.name) || a.name, role = a.bio || "", u = Math.random();
    logEntry("out", { id, name, role });
    if (!F.alive(id)) return startConv({ id, name, role, line: "This number is no longer in service.", unanswered: true });
    const n = F.now(id), will = F.awake(id) && F.feels(id) > -0.6 && !(F.ped(id) && (F.ped(id).restraint || F.ped(id).state === "flee")) && u > (n.what === "work" ? 0.18 : 0.06);
    return startConv({ id, name, role, line: "", open: true, dialing: true, pick: CLOCK + (will ? 1.4 + 2.2 * u : -1) });
  }
  function dialPlayer(id, who) {
    const N = CBZ.netPhone, name = (who && who.name) || (CBZ.folks ? CBZ.folks.of(id).name : id.slice(2));
    logEntry("out", { id, name });
    if (!N || !N.on() || !N.call(id.slice(2))) return startConv({ id, name, line: "No answer.", unanswered: true });
    return startConv({ id, name, line: "", live: true, dialing: true, onDrop: N.hang });
  }
  function startConv(o) {
    CONV = { id: o.id, name: clean(o.name), role: clean(o.role || ""), line: clean(o.line), choices: o.choices || [], incoming: !!o.incoming,
      state: "talk", t0: CLOCK, reply: "", onDrop: o.onDrop || null, matter: !!o.matter, open: !!o.open, live: !!o.live, dialing: !!o.dialing, pick: o.pick || 0 };
    // AN OPEN LINE: somebody of the town, or a friend. Nothing stands on the glass, he says what he wants (city/sayline.js, or his own voice)
    if (o.open || o.live) { if (o.open && !o.dialing) CONV.idleEnd = CLOCK + OPEN_SECS; if (CONV.line) speak(CONV.line); return publicConv(); }
    // Decorate only the first menu. A target picker, a price or a war
    // confirmation is a separate question. Keep the original for callbacks.
    CONV.callbackChoices = CONV.choices;
    // Nomination calls are keyed to the vacant office, not to the caller.
    const speaker = o.id.startsWith("names:") && STAFF.find(s => s.role === o.role);
    const id = o.alt || (speaker && speaker.id) || o.id;
    if (!o.unanswered) offerMeeting(CONV, id);
    if (!o.unanswered && !id.startsWith("peer:") && o.id !== "army-command" && !CONV.choices.some(c => c.label === "Threaten")) {
      CONV.choices = CONV.choices.slice();
      CONV.choices.splice(Math.min(3, CONV.choices.length), 0, { id: "threaten", label: "Threaten", run() {
        delete PENDING[o.id];
        if (o.onDrop) { try { o.onDrop(); } catch (e) {} }
        return phoneThreat(id);
      } });
    }
    if (!CONV.callbackChoices.length && CONV.choices.length) CONV.idleEnd = CLOCK + 12;
    if (!CONV.choices.length) { CONV.state = "done"; CONV.endAt = CLOCK + END_HOLD + (o.incoming ? 1 : 0); }
    speak(CONV.line);
    return publicConv();
  }
  // a call you return marks that person's missed calls as answered
  function returned(id) {
    for (let i = 0; i < LOG.length; i++) if (LOG[i].dir === "missed" && LOG[i].id === id) LOG[i].returned = true;
  }
  // A single number. An active boarding owns its own two-second timer.
  // Ordinary calls dispatch at connection, never just by opening Contacts.
  function dialPolice() {
    const p = CBZ.player;
    if (RINGING || CONV || g.mode !== "city" || g.state !== "playing" || !p || p.dead || g.busted) return null;
    const q = CBZ.pirateEmergency?.();
    const raid = !!(q?.canCall && CBZ.pirateCallPolice?.());
    const entry = logEntry("out", { id: POLICE, name: "Police" });
    const choices = [];
    if (!raid && !q?.reported && isPresident() && jailTargets().length) {
      choices.push({id:"patrol",label:"Send a patrol"}, {id:"orders",label:"Order an arrest"});
    }
    CONV = { id: POLICE, name: entry.name, role: "", line: choices.length ? "What do you need?" : "",
      choices, state: "talk", t0: CLOCK, entry, raid, dialing: !choices.length };
    return publicConv();
  }
  function checkPolice() {
    const p = CBZ.player, c = CONV, q = CBZ.pirateEmergency?.();
    if (!c.dialing) return;
    const connected = p?.pos && !p.dead && !g.busted && g.mode === "city" && g.state === "playing";
    if (connected && (c.raid ? q?.calling && !q.reported : CLOCK - c.t0 < 2)) return;
    let ok = false, reply = "Connection lost.";
    if (connected && (c.raid || q?.reported)) {
      ok = !!q?.reported;
      if (ok) reply = Number.isFinite(q.eta) && q.eta > 0 ? "Patrol ETA " + Math.ceil(q.eta) + " s" : "Okay, we see where you are. Help is on the way.";
    } else if (connected && q?.canCall && CBZ.pirateCallPolice?.()) {
      // A raid began while the phone was ringing.
      c.raid = true;
      return;
    } else if (connected) {
      const {x, y, z} = p.pos;
      const boat = p.driving && CBZ.isMarineHull?.(p._vehicle) ? p._vehicle :
        CBZ.cityCars?.find(b => b?._deckRig?.active && CBZ.isMarineHull?.(b) && b._deckRig.contains?.(x,y,z));
      const guest = CBZ.net?.guest?.();
      ok = guest ? !!CBZ.netCallPolice?.() : boat ? !!CBZ.marinePolice?.assist(boat) :
        !CBZ.cityWaterAt?.(x,z) && !!CBZ.cityPoliceDispatch?.(x,z);
      reply = ok ? (guest ? "Okay, we see where you are. Help is on the way." : "Okay, we're sending a patrol car to you now.") : "I'm sorry, we don't have any units free right now.";
    }
    c.entry.role = ok ? "Position received" : connected && !c.raid ? "No units available" : "Call interrupted";
    c.reply = reply; c.state = "done"; c.endAt = CLOCK + END_HOLD;
    speak(reply);
  }
  /* RING SOMEBODY. id is a contact, or a number from the log (who carries
     the name and title the log kept, so a caller who is not in Contacts,
     an ambassador, the desk, still picks up). If he called you about
     something and it still stands, that is what he says; if it is gone,
     he says so and you get his usual verbs. */
  function dial(id, who) {
    if (id === POLICE) return dialPolice();
    if (CONV && CONV.state === "talk") return publicConv();
    if (!id) return null;
    if (/^u:/.test(id)) return dialPlayer(id, who);
    if (/^[rp]:/.test(id) && CBZ.folks) {
      const m = CBZ.folks.ped(id);                    // (one of yours answers as one of yours)
      if (!(m && m.gang === "player" && CBZ.gangChat && CBZ.gangChat.man(CBZ.gangChat.number(m)))) return dialPerson(id, who);
      id = CBZ.gangChat.number(m);
    }
    const c = contactById(id) || (who && who.alt ? contactById(who.alt) : null);
    if (id.startsWith("peer:") && !c) return null;
    const name = (who && who.name) || (c && c.name), role = (who && who.role) || (c && c.role) || "";
    if (!name) return null;
    let line = null, choices = [], onDrop = null, matter = false;
    if (id.startsWith("facility:")) {
      const facility = id.slice(9);
      const here = inmates().filter(r => facilityName(r) === facility);
      line = here.length ? "Who are you here to see?" : "They’re no longer here.";
      choices = here.map(r => ({ id:"visit:" + r.id, label:"Visit " + r.name, run() {
        if (!inmates().some(a => a.id === r.id && facilityName(a) === facility)) return {ok:false,why:"They’re no longer here."};
        const result = visitInmate(r.id);
        return {ok:result.ok,line:result.msg,why:result.msg};
      } }));
    } else if (id.startsWith("booking:")) {
      const current = booking(inmates().find(r => "booking:" + r.id === id));
      delete PENDING[id];
      line = current ? current.line : "That person is no longer in custody.";
      choices = current ? current.choices : [];
      matter = !!current;
    } else if (id.indexOf("desk:") === 0) {
      const O = CBZ.presidentOffice;
      let cb = null;
      try { cb = O && O.callBack ? O.callBack(id.slice(5)) : null; } catch (e) { cb = null; }
      if (cb) {
        line = cb.line;
        choices = cb.choices.map(function (x) { return { id: x.id, label: x.label, run: function () { return { ok: true, line: cb.answer(x.id) }; } }; });
        onDrop = cb.ignore; matter = true;
      }
    } else {
      const p = pendingFor(id);
      if (p) {
        line = p.line;
        choices = p.choices.map(function (x) { return { id: x.id, label: x.label, run: function () { delete PENDING[id]; return x.run ? x.run() : { ok: true }; } }; });
        matter = true;
      }
    }
    const refusal = refusals.get((who && who.alt) || id);
    if (line == null && refusal && refusal.world === g.cityWorld && refusal.until > CLOCK) {
      logEntry("out", { id, name, role, alt: who && who.alt });
      return startConv({ id, name, role, line: "No answer.", unanswered: true });
    }
    if (line == null) {
      const s = script((c && c.id) || id);
      line = (who?.missed && !id.startsWith("peer:")) ? handled() : s.line;
      choices = s.choices || [];
    }
    returned(id);
    logEntry("out", { id: id, alt: who && who.alt, name: name, role: role });
    return startConv({ id: id, alt: who && who.alt, unanswered: !c && !matter && !choices.length, name: name, role: role, line: line, choices: choices, onDrop: onDrop, matter: matter });
  }
  function call(id) { return dial(id, null); }
  // tap a row of the log
  function callBack(n) {
    let e = null;
    for (let i = 0; i < LOG.length; i++) if (LOG[i].n === n) e = LOG[i];
    if (!e) return null;
    const id = e.id || targetOfName(e.name);
    if (!id) return null;
    return dial(id, { name: e.name, role: e.role, alt: e.alt, missed: e.dir === "missed" });
  }
  // a text's sender, if he is somebody you can ring
  function targetOfName(name) {
    const l = contacts();
    for (let i = 0; i < l.length; i++) if (l[i].name === name) return l[i].id;
    return null;
  }
  function choose(choiceId) {
    if (!CONV || CONV.state !== "talk") return null;
    let ch = null;
    for (let i = 0; i < CONV.choices.length; i++) if (CONV.choices[i].id === choiceId) ch = CONV.choices[i];
    if (!ch && choiceId === "threaten") ch = CONV.choices.find(c => c.label === "Threaten");
    if (!ch) return null;
    if (CONV.id === POLICE) {
      if (ch.id === "orders") {
        CONV = null;
        return {ok:CBZ.phoneOpen("arrests")};
      }
      CONV.dialing = true; CONV.choices = []; CONV.line = ""; CONV.t0 = CLOCK;
      return {ok:true};
    }
    let r = null;
    try { r = ch.run ? ch.run() : { ok: true }; } catch (e) { r = { ok: false, why: "The line went dead." }; }
    if (ch.id === "mv-threaten" && r && r.pending) rememberThreat(CBZ.frontier.realm.id(+CONV.id.slice(5)));
    const line = clean(said(r));
    if (r && r.held) { if (CONV) CONV.idleEnd = 0; return { ok: true, line: "", result: r, pending: true }; }
    if (CONV && (CONV.open || CONV.live)) { CONV.choices = []; CONV.reply = line; if (CONV.open) CONV.idleEnd = CLOCK + OPEN_SECS; if (r && r.pending && r.choices) { CONV.choices = CONV.callbackChoices = r.choices; CONV.line = line; } if (line) speak(line); return { ok: !!(r && r.ok), line: line, result: r, pending: true }; }
    // he said "Sir?": the line stays open on the same question
    // (and a man who wants something first puts two new answers under it)
    if (r && r.pending) { CONV.idleEnd = 0; CONV.reply = line; if (r.choices) { CONV.choices = CONV.callbackChoices = r.choices; CONV.line = line; } speak(line); return { ok: false, line: line, result: r, pending: true }; }
    CONV.state = "done"; CONV.reply = line; CONV.endAt = CLOCK + END_HOLD; CONV.result = r; CONV.onDrop = null;
    speak(line);
    emit("phone-call", { text: "Call with " + CONV.name + ": " + ch.label, with: CONV.id, choice: choiceId, ok: !!(r && r.ok) });
    return { ok: !!(r && r.ok), line: line, result: r };
  }
  // he answers something that was not on the list (city/sayline.js): the line stays open, and his question may have answers of its own
  function reply(line, choices) { if (!CONV || CONV.state !== "talk") return false; line = clean(line); CONV.reply = line; CONV.idleEnd = CONV.open ? CLOCK + OPEN_SECS : 0; if (choices) { CONV.line = line; CONV.choices = CONV.callbackChoices = choices; } speak(line); return true; }
  // hanging up before you answered him: what he wanted still stands
  function hangup() {
    if (!CONV) return false;
    if (CONV.state === "talk") {
      if (CONV.id === POLICE) {
        if (CONV.raid) {
          checkPolice();
          if (CONV.state === "talk") CBZ.pirateCancelCall?.();
        }
        if (CONV.state === "talk" && CONV.dialing) CONV.entry.role = "Cancelled";
      } else if (CONV.onDrop) { try { CONV.onDrop(); } catch (e) {} }
      else if (CONV.matter) keepPending(CONV.id, CONV.line, CONV.callbackChoices);
    }
    CONV = null;
    return true;
  }

  // ---- incoming ----
  const QUEUE = [];
  let RINGING = null, lastRingEnd = -1e9;
  function ring(def) {
    if (!def || !def.name) return null;
    const key = def.key || (def.name + ":" + def.line);
    if (RINGING && RINGING.key === key) return RINGING;
    for (let i = 0; i < QUEUE.length; i++) if (QUEUE[i].key === key) return QUEUE[i];
    const r = { key: key, id: def.id || ("in:" + key), alt: def.alt || null, name: clean(def.name), role: clean(def.role || ""), line: clean(def.line),
      voicemail: clean(def.voicemail || ""), choices: def.choices || [], onMissed: def.onMissed || null, live: !!def.live, onAnswer: def.onAnswer || null, onDrop: def.onDrop || null, born: CLOCK };
    if (r.live) QUEUE.unshift(r); else QUEUE.push(r);       // (a friend is ringing now, whoever else wants something)
    return r;
  }
  function ringing() { return RINGING ? { id: RINGING.id, name: RINGING.name, role: RINGING.role, since: CLOCK - RINGING.t } : null; }
  function answer() {
    if (!RINGING) return null;
    const r = RINGING;
    RINGING = null; lastRingEnd = CLOCK;
    delete PENDING[r.id];
    returned(r.id);
    logEntry("in", r);
    if (r.live) return r.onAnswer && r.onAnswer() === false ? null : startConv({ id: r.id, name: r.name, role: r.role, line: "", live: true, incoming: true, onDrop: r.onDrop });
    return startConv({ id: r.id, alt: r.alt, name: r.name, role: r.role, line: r.line, choices: r.choices, incoming: true, onDrop: r.onMissed, matter: true });
  }
  // declined, or it rang out: a missed call, his line to read, his matter kept
  function decline() {
    if (!RINGING) return false;
    const r = RINGING;
    RINGING = null; lastRingEnd = CLOCK;
    missed(r);
    if (r.onMissed) { try { r.onMissed(); } catch (e) {} }
    return true;
  }
  // president_office.js: a call that rang out on the desk lands here too
  function missed(r) {
    if (!r || !r.name) return null;
    keepPending(r.id, r.line, r.choices);
    return logEntry("missed", r, r.live ? "" : r.voicemail || voicemail(r.line));
  }

  // ---- who calls you, and when ----
  const CALLED = {};          // key -> day it last rang
  function calledRecently(key, days) { return CALLED[key] != null && day() - CALLED[key] < days; }
  /* AN ORDER DOWN THE LINE IS STILL AN ORDER (systems/command.js). The
     General told to hit back, the Chief of Staff told to put soldiers on the
     street: each is a man with a claim on him (the seat) deciding, by what he
     thinks of the President (president_staff.js loyalty) and what the order
     asks of his conscience, remembered across calls (strain), so the man who
     was made to do one ugly thing is the one who says no to the next. A no is
     his line on the phone and a step on the dissent ladder; a man pushed past
     it turns, and the army hears about it. One record per post, so his memory
     is the post's. */
  const OFFICE = {};
  function officeMan(role) {
    if (!staffPerson(role)) return null;
    return OFFICE[role] || (OFFICE[role] = { _officeRole: role, name: role });
  }
  if (CBZ.command && CBZ.command.use) CBZ.command.use("office", {
    authority: function (from, man) { return man && man._officeRole && Pres() && us() ? 1 : 0; },
    standing: function (man) {
      const PS = CBZ.presidentStaff;
      let l = 60;
      try { if (PS && PS.loyalty) l = PS.loyalty(man._officeRole); } catch (e) { l = 60; }
      return Math.max(0, Math.min(1, (+l || 0) / 100));
    },
    witnesses: function () { return 0; },
    lead: function () { return 1; },
    turn: function (man) {
      const D = CBZ.dissent;
      if (D && D.bump) { try { D.bump(man._officeRole === "general" ? 4 : 2, 2, man._officeRole === "general" ? 10 : 3); } catch (e) {} }
      return true;
    },
    cost: function (man, from, kind) {
      const D = CBZ.dissent;
      if (kind === "refuse" && D && D.bump) { try { D.bump(1, 1, man._officeRole === "general" ? 2 : 0); } catch (e) {} }
    },
  });
  // the street, when the order is about it (an order to clear it has people in it)
  const STREET = { _crowd: true, name: "the street" };
  function command(role, order, target, run) {
    return function () {
      const Cm = CBZ.command, man = officeMan(role);
      if (!Cm || !Cm.issue || !man) return run();
      let out = null;
      const opts = { game: "office", say: false, quiet: true,
        exec: function () { out = run(); return !(out && out.ok === false); } };
      const r = Cm.issue(PA(), man, order, target || null, opts);
      if (out) return out;
      // "Sir?" stands as a "Sir?", the same as to his face: the order is
      // pending on him (command.js), the call stays open on it, and giving
      // the same order again inside the window is the push (choose() below)
      if (r.answer === "hesitate") return { ok: false, pending: true, why: "Sir?" };
      if (r.answer === "turn") return { ok: false, why: "I won't be part of this." };
      return { ok: false, why: "No, sir." };
    };
  }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  function staffCall(role, line, choices, key, vm) {
    const cab = cabinet(), c = cab[role];
    if (!c || c.dead) return null;
    CALLED[key] = day();
    return ring({ key: key, id: role, name: role === "general" ? (c.display || c.name) : c.name, role: role === "general" ? "General" : "Chief of Staff", line: line, choices: choices, voicemail: vm });
  }
  function onBusCalls(evt, d) {
    d = d || {};
    const me = us();
    if (!me) return;
    if (evt === "dissent") {
      const D = CBZ.dissent;
      if (!D) return;
      if (d.name === "movement") staffCall("chief", "Sir, there's a huge protest planned for tomorrow, thousands of people. I think you should say something to them before it starts.", [
        { id: "address", label: "Address them", run: function () { return D.concede(); } },
        { id: "streets", label: "Clear streets", run: command("chief", "kill", STREET, function () { return D.crackdown(); }) },
      ], "dissent:movement:" + day(), "Hi sir, there's a big protest planned for tomorrow. Please call me back.");
      else if (d.name === "army") staffCall("chief", "Sir, some army officers had a secret meeting last night, and the General was there. I think they're planning something.", [
        { id: "relieve", label: "Fire him", run: function () { return D.purge(); } },
        { id: "leave", label: "Ignore", run: function () { return { ok: true, line: "Okay, sir. I hope you're right about this." }; } },
      ], "dissent:army:" + day(), "Sir, it's about the General. Please call me back as soon as you can.");
      // a General you put in yourself warns you; the one who was at the meeting does not
      else if (d.name === "coup-armed" && day() - (D.status().purgedDay | 0) < 10) staffCall("general", "Sir, some of my units are heading for the capital, and I didn't order it. I think it's a coup. You need to get to the bunker.", [
        { id: "bunker", label: "Go to bunker", run: function () { return D.bunker(); } },
        { id: "stay", label: "Hold them", run: function () { return { ok: true, line: "I'll try, sir, but some of them aren't listening to me anymore." }; } },
      ], "dissent:coup:" + day(), "Sir, there are troops moving on the capital. Call me right now.");
      else if (d.name === "coup-armed") staffCall("chief", "Sir, there are troops heading for the capital and nobody ordered it. We have to get you out of there.", [
        { id: "bunker", label: "Go to bunker", run: function () { return D.bunker(); } },
        { id: "stay", label: "Stay", run: function () { return { ok: true, line: "Okay, sir. Then I'm staying too." }; } },
      ], "dissent:coup:" + day(), "Sir, there are troops moving on the capital. Call me right now.");
    } else if (evt === "war-declared" && d.defender === me && !d.byPlayer) {
      staffCall("general", "Sir, " + shortName(d.attacker) + " just declared war on us. What do you want us to do?", [
        { id: "strike", label: "Hit back", run: command("general", "kill", null, function () { return strike("strike"); }) },
        { id: "hold", label: "Hold", run: function () { return { ok: true, line: "Yes, sir. We'll hold our positions." }; } },
      ], "war:" + (d.warId || d.attacker), "Sir, " + shortName(d.attacker) + " just declared war on us. Call me back right away.");
    }
  }
  function leaderThreats() {
    const me = us();
    if (!me) return;
    const foe = enemy();
    const l = foreignCountries();
    for (let i = 0; i < l.length; i++) {
      const cid = l[i].id;
      if (cid === foe || rel(me, cid) > -60 || calledRecently("threat:" + cid, 3)) continue;
      const L = leaderOf(cid);
      if (!L) continue;
      CALLED["threat:" + cid] = day();
      ring({ key: "threat:" + cid + ":" + day(), id: "leader:" + cid, name: L.display, role: countryName(cid), voicemail: "You need to pull your forces back from our border. Call me.", line: "You need to pull your forces back from our border right now. I'm not going to ask again.", choices: [
        { id: "backoff", label: "Back off", run: function () { if (CBZ.relations && CBZ.relations.event) CBZ.relations.event(me, cid, "trade", 8); return { ok: true, line: "Good. I appreciate that." }; } },
        { id: "makeme", label: "Threaten", run: function () { return threaten(cid); } },
      ] });
      return;
    }
  }
  const RUNG_OFFERS = {};
  function contactOffers() {
    const D = CBZ.cityDialogue;
    if (!D || !D.contacts) return;
    let l = [];
    try { l = D.contacts() || []; } catch (e) { l = []; }
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (!c.pending) continue;
      const k = c.id + ":" + (c.pending.id || c.pending.title || c.pending.place || "");
      if (RUNG_OFFERS[k]) continue;
      RUNG_OFFERS[k] = true;
      const s = metOffer(c);
      ring({ key: "offer:" + k, id: "met:" + c.id, name: c.name, role: c.friend ? "Friend" : "", line: s.line, choices: s.choices });
      return;
    }
  }
  function deskCalls() {
    if (!isPresident()) return;
    const O = CBZ.presidentOffice;
    if (!O || !O.cellCall || RINGING || QUEUE.length || (CONV && CONV.state === "talk")) return;
    let c = null;
    try { c = O.cellCall(); } catch (e) { c = null; }
    if (!c) return;
    ring({ key: "desk:" + c.id, id: "desk:" + c.id, alt: isStaff(c.role) ? c.role : null, name: c.title || c.name, role: c.roleTitle || "", line: c.line,
      choices: c.choices.map(function (x) { return { id: x.id, label: x.label, run: function () { return { ok: true, line: c.answer(x.id) }; } }; }),
      onMissed: c.ignore });
  }

  let hookedBus = false;
  function hook() {
    const p = Pres();
    if (!hookedBus && p && p.on) {
      hookedBus = true;
      try { p.on("*", function (payload, evt) { try { onBusCalls(String(evt || ""), payload); } catch (e) {} }); } catch (e) {}
    }
  }

  let slow = 0, threatAcc = 0;
  // who rang, who he missed and what was written to him belong to the life, not to the page
  const kept = CBZ.cityKeep ? CBZ.cityKeep("calls", function () {
    const old = function (e) { return Object.assign({}, e, { t: Math.round(e.t - CLOCK) }); };
    return { v: 1, log: LOG.map(old), notes: notices.slice(-20).map(old), unread: Object.assign({}, UNREAD) };
  }) : function () {};
  function callsIn() {
    const v = kept(); if (v === undefined) return;
    const on = v && v.v === 1, now = function (e) { e.t += CLOCK; return e; };
    LOG.length = notices.length = 0; if (on) { LOG.push.apply(LOG, v.log.map(now)); notices.push.apply(notices, v.notes.map(now)); }
    for (const e of LOG) LOG_SEQ = Math.max(LOG_SEQ, e.n);
    UNREAD.news = on ? v.unread.news | 0 : 0; UNREAD.calls = on ? v.unread.calls | 0 : 0; newsSeen = newsCount();
  }
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0));
    CLOCK += dt;
    if (g.mode === "city") callsIn();
    if (CONV?.id === POLICE && CONV.state === "talk") checkPolice();
    if (CONV && CONV.open && CONV.dialing) {
      if (CONV.pick > 0 && CLOCK >= CONV.pick) { const F = CBZ.folks, T = CBZ.talk, r = T && T.answer(CONV.id, "hello", { via: "call", me: "you", mem: {} }); if (F && !F.awake(CONV.id)) cut(CONV.id, "No answer."); else connect(CONV.id, r && r.x || "Yes?"); }
      else if (!(CONV.pick > 0) && CLOCK - CONV.t0 > 9) cut(CONV.id, "No answer.");
    }
    // A greeting without business used to end by itself. Leave a moment to
    // respond, then free the line even if the player put the phone away.
    if (CONV && CONV.state === "talk" && CONV.idleEnd && CLOCK >= CONV.idleEnd) hangup();
    // the conversation ends a beat after the last word
    if (CONV && CONV.state === "done" && CONV.endAt != null && CLOCK >= CONV.endAt) CONV = null;
    // ringing: one at a time, a gap between, unanswered = missed
    if (RINGING && CLOCK - RINGING.t > RING_SECS) decline();
    // a call queued by someone who has since left his post never rings
    const gone = function (r) {
      if (r?.id?.startsWith("peer:")) return !CBZ.netMeet?.live(r.key);
      return !!r && STAFF.some(function (s) { return s.id === r.id; }) && !staffPerson(r.id); };
    if (gone(RINGING)) { RINGING = null; lastRingEnd = CLOCK; }
    while (QUEUE.length && gone(QUEUE[0])) QUEUE.shift();
    if (!RINGING && QUEUE.length && !(CONV && CONV.state === "talk") && (QUEUE[0].live || CLOCK - lastRingEnd > RING_GAP)) {
      RINGING = QUEUE.shift(); RINGING.t = CLOCK;
    }
    // the news badge: stories NEWS ONE pushed since the app was last read
    const nc = newsCount();
    if (nc > newsSeen) { UNREAD.news += nc - newsSeen; newsSeen = nc; }
    slow += dt;
    if (slow < 1) return;
    slow = 0;
    hook();
    if (g.mode !== "city") return;
    try { deskCalls(); } catch (e) {}
    try { contactOffers(); } catch (e) {}
    threatAcc += 1;
    if (threatAcc >= 45) { threatAcc = 0; try { leaderThreats(); } catch (e) {} }
  }
  if (CBZ.onAlways) CBZ.onAlways(50.4, tick);

  // ============================================================
  //  ZILLOW (Real Estate, Open Land, Garages & Hangars) & CARVANA (All Vehicles)
  //  100% Node-safe: no DOM, no THREE — feature-detects live city modules.
  // ============================================================
  function funds() { return (g.cash || 0) + (g.cityBank || 0); }
  function chargeFunds(amt) {
    amt = Math.round(amt || 0);
    if (amt <= 0) return true;
    if (funds() < amt) return false;
    let owe = amt;
    const fromCash = Math.min(g.cash || 0, owe);
    g.cash = (g.cash || 0) - fromCash; owe -= fromCash;
    if (owe > 0) g.cityBank = Math.max(0, (g.cityBank || 0) - owe);
    if (CBZ.cityHudDirty) { try { CBZ.cityHudDirty(); } catch (e) {} }
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
    return true;
  }
  function fmtMoney(n) {
    n = Math.round(n || 0);
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 2) + "M";
    if (n >= 1e3) return "$" + Math.round(n / 1e3) + "K";
    return "$" + n;
  }
  function playerXZ() {
    const P = CBZ.player;
    return (P && P.pos) ? { x: +P.pos.x || 0, z: +P.pos.z || 0, yaw: (CBZ.cam && CBZ.cam.yaw) || 0 } : { x: 0, z: 0, yaw: 0 };
  }
  function setGps(x, z, label) {
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(x, z, label, { exact: true }); } catch (e) {} }
    else if (CBZ.fullMap && CBZ.fullMap.setPin) { try { CBZ.fullMap.setPin(x, z, label); } catch (e) {} }
    else if (CBZ.citySetWaypoint) { try { CBZ.citySetWaypoint(x, z, label); } catch (e) {} }
    if (CBZ.city && CBZ.city.note) { try { CBZ.city.note("GPS set to " + label, 2.4); } catch (e) {} }
    return { ok: true, msg: "GPS set to " + label };
  }
  function lotDoorXZ(lot) {
    const b = lot && lot.building;
    if (b && b.door && isFinite(b.door.x) && isFinite(b.door.z)) return { x: b.door.x, z: b.door.z };
    if (b && b.home && b.home.door && isFinite(b.home.door.x) && isFinite(b.home.door.z)) return { x: b.home.door.x, z: b.home.door.z };
    return { x: (lot && lot.cx) || 0, z: (lot && lot.cz) || 0 };
  }
  function homeFloorTag(lot) {
    const b = lot && lot.building, h = b && b.home;
    if (!h) return "";
    const fl = b._flat;
    const unitLbl = (fl && fl.unit && fl.unit.label) || h.unitLabel || "";
    const fy = (fl && fl.unit && fl.unit.y != null) ? fl.unit.y : (h.loftY != null ? h.loftY : h.floorY);
    const FH = (b.FH || 3.2);
    const flNo = fy != null && fy > 1.5 ? Math.round(fy / FH) : 0;
    const parts = [];
    if (flNo > 0) parts.push("Floor " + flNo);
    if (unitLbl) parts.push(unitLbl);
    return parts.join(" · ");
  }

  // Deterministic listing photo slug (EXACT parity with tools/multicam-studio.mjs)
  function catalogSlug(s) {
    return String(s || "item")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 72) || "item";
  }
  // (a lot's own picture is asked for by the lot: city/homephoto.js. This is for the things with a name: the lock-ups, the Spire's deck)
  function zillowPhotoPaths(id, badge) {
    const HP = CBZ.homePhoto;
    return {
      photo: HP ? HP.file(HP.idKey(id)) : null,
      photoFallback: "assets/catalog/homes/" + catalogSlug("fallback-" + (badge || "home")) + ".jpg",
    };
  }
  function carvanaPhotoPaths(id, kind, tab) {
    return {
      photo: "assets/catalog/cars/" + catalogSlug(id) + ".jpg",
      photoFallback: "assets/catalog/cars/" + catalogSlug("fallback-" + (kind || tab || "car")) + ".jpg",
    };
  }

  // ---- ZILLOW ----
  const SPIRE_HANGAR_PRICE = 1500000;
  function zillowWallet() {
    const S = CBZ.cityStorage;
    const Z = CBZ.cityZillow;
    let ownedZ = 0;
    try { if (Z && Z.playerEmpire) ownedZ = Z.playerEmpire().count | 0; } catch (e) {}
    let hangars = 0, garages = 0;
    try { if (S && S.hangarPlaces) hangars = S.hangarPlaces().length; } catch (e) {}
    try { if (S && S.garagePlaces) garages = S.garagePlaces().length; } catch (e) {}
    return { cash: g.cash || 0, bank: g.cityBank || 0, total: funds(), ownedCount: ownedZ, hangarCount: hangars, garageCount: garages };
  }
  function zillowAllItems(sort) {
    const out = [];
    const me = playerXZ();
    const S = CBZ.cityStorage;
    const Z = CBZ.cityZillow;
    const PL = CBZ.cityPlots;
    const CK = CBZ.compoundKit;

    // 1) Airport Hangars, Garages, Lockups & Freeport from storage.js
    if (S && Array.isArray(S.PROPERTIES)) {
      let spMap = {};
      try {
        const sps = S.spots ? S.spots() : null;
        if (sps) for (let i = 0; i < sps.length; i++) if (sps[i] && sps[i].prop) spMap[sps[i].prop.id] = sps[i];
      } catch (e) {}
      for (let i = 0; i < S.PROPERTIES.length; i++) {
        const prop = S.PROPERTIES[i];
        const owned = !!(S.owns && S.owns(prop.id));
        const sp = spMap[prop.id];
        const px = sp ? sp.x : 0, pz = sp ? sp.z : 0;
        const isHangar = prop.kind === "hangar";
        const isGarage = prop.kind === "garage" || prop.kind === "warehouse";
        const stId = "st:" + prop.id;
        const stBadge = isHangar ? "HANGAR" : isGarage ? "GARAGE" : "VAULT";
        const stPhotos = zillowPhotoPaths(stId, stBadge);
        out.push({
          id: stId,
          source: "storage",
          name: prop.name,
          subtitle: prop.district || (isHangar ? "Airport Apron" : "Storage Facility"),
          badge: stBadge,
          category: isHangar ? "hangars" : "storage",
          photo: stPhotos.photo,
          photoFallback: stPhotos.photoFallback,
          price: prop.cost | 0,
          owned: owned,
          isHome: false,
          canBuy: !owned,
          canFinance: false,
          financeDown: 0,
          x: px, z: pz,
          dist: Math.round(Math.hypot(px - me.x, pz - me.z)),
          cleared: false,
          canBuildHangar: false,
          canBuildGarage: false,
          canDemolish: false,
          demoCost: 0,
          blurb: prop.desc || (isHangar ? "Stores planes, helicopters, tanks & cars permanently." : "Persistent vehicle & gear storage."),
          prop: prop,
        });
      }
    }

    // 2) Spire Mega-Tower Deck Hangar
    try {
      const mt = CBZ.cityMegaTower ? CBZ.cityMegaTower() : null;
      if (mt && mt.hangar) {
        const hx = mt.hangar.x || 0, hz = mt.hangar.z || 0;
        const owned = !!g.cityOwnsHangar;
        const spPhotos = zillowPhotoPaths("spire:hangar", "HANGAR");
        out.push({
          id: "spire:hangar",
          source: "spire",
          name: "Spire Deck Hangar",
          subtitle: "The Spire Mega-Tower",
          badge: "HANGAR",
          category: "hangars",
          photo: spPhotos.photo,
          photoFallback: spPhotos.photoFallback,
          price: SPIRE_HANGAR_PRICE,
          owned: owned,
          isHome: false,
          canBuy: !owned,
          canFinance: false,
          financeDown: 0,
          x: hx, z: hz,
          dist: Math.round(Math.hypot(hx - me.x, hz - me.z)),
          cleared: false,
          canBuildHangar: false,
          canBuildGarage: false,
          canDemolish: false,
          demoCost: 0,
          blurb: "Skyline hangar deck on The Spire. Stores jets, helicopters & armor.",
        });
      }
    } catch (e) {}

    // 3) Every Zillow property & open land parcel
    if (Z && Z.listings) {
      const raw = Z.listings() || [];
      const metroCands = [];
      for (let i = 0; i < raw.length; i++) {
        const rec = raw[i];
        if (!rec || !rec.lot) continue;
        const owned = !!(Z.isOwned && Z.isOwned(rec));
        if (rec.isPublic && !owned) continue;                 // (the public's own is on nobody's list)
        if (rec.marketable === false && !owned && !(Z.leaseOf && Z.leaseOf(rec.lot))) continue;      // (nor is what its owner will not sell)
        if (rec.lot.metroHome && !owned) {
          const d = Math.hypot((rec.lot.cx || 0) - me.x, (rec.lot.cz || 0) - me.z);
          const p = (Z.buyPriceOf ? Z.buyPriceOf(rec) : rec.baseValue) | 0;
          metroCands.push({ rec: rec, d: d, p: p });
          continue;
        }
        out.push(wrapZillowRec(rec, me, Z, PL, CK));
      }
      // Sample metro/suburb houses honoring the active price sort so the true
      // highest- and lowest-priced houses across the entire map appear at top!
      if (sort === "desc") {
        metroCands.sort(function (a, b) { return (b.p - a.p) || (a.d - b.d); });
      } else if (sort === "asc") {
        metroCands.sort(function (a, b) { return (a.p - b.p) || (a.d - b.d); });
      } else {
        metroCands.sort(function (a, b) { return a.d - b.d; });
      }
      const lim = Math.min(48, metroCands.length);
      for (let i = 0; i < lim; i++) out.push(wrapZillowRec(metroCands[i].rec, me, Z, PL, CK));
    }
    return out;
  }
  function wrapZillowRec(rec, me, Z, PL, CK) {
    const lot = rec.lot;
    const owned = !!(Z.isOwned && Z.isOwned(rec));
    // an operation on ground you hold is taken over, for a good deal less than it is worth
    const take = !owned && !rec.legal && Z.canSeizeLot && Z.canSeizeLot(lot) ? Z.seizePriceForLot(lot) : null;
    const price = (take != null ? take : Z.buyPriceOf ? Z.buyPriceOf(rec) : rec.baseValue) | 0;
    const canB = !!(Z.canBuy && Z.canBuy(rec));
    const canF = !!(Z.canFinance && Z.canFinance(rec));
    const fq = canF && Z.financeQuote ? Z.financeQuote(rec) : null;
    const plot = owned && PL && PL.ofLot ? PL.ofLot(lot) : null;
    const isLand = !lot._homeLot && (rec.category === "land" || !!lot.isLandParcel || rec.kind === "park");
    const survey = lot.survey || null, raised = (survey && survey.building) || lot._raised;
    const cleared = !raised && !!(isLand || lot.demolished || (plot && plot.cleared));
    const lotW = lot.w || (lot.building && lot.building.w) || 20;
    const lotD = lot.d || (lot.building && lot.building.d) || 20;
    const hasPieceHangar = !!(plot && CK && CK.piecesOn && (CK.piecesOn(plot) || []).some(function (p) { return p && p.alive && p.defId === "hangar"; }));
    const canBuildHangar = !!(owned && cleared && lotW >= 18 && lotD >= 18 && !hasPieceHangar);
    const canBuildGarage = !!(owned && cleared && lotW >= 9 && lotD >= 9);
    const dq = owned && plot && !cleared && PL && PL.demolitionQuote ? PL.demolitionQuote(plot) : null;
    const badge = isLand ? "LAND" : rec.category === "residence" ? "HOME" : rec.category === "illegal" ? "OPS" : "BIZ";
    const doorPt = lotDoorXZ(lot);
    const px = doorPt.x, pz = doorPt.z;
    const isHome = !!(g.cityHome && (g.cityHome.lot === lot || lot._homeLot && g.cityHome.lot === lot._homeLot));
    const zlId = "zl:" + rec.id;
    const zlPhotos = zillowPhotoPaths(zlId, badge);
    // to let by the week, or let to you (city/landlady.js)
    const week = badge === "HOME" && Z.rentEstimateForLot ? Z.rentEstimateForLot(lot) : null, lease = badge === "HOME" && Z.leaseOf ? Z.leaseOf(lot) : null;
    const cleanAddr = String(rec.address || "").replace(/,\s*$/, "").trim();
    const rawName = String(rec.name || "").trim();
    const isGenericHomeName = !rawName || /^(house|home|apartments?|residence|island tower)\b/i.test(rawName);
    const F = Z.facts(rec.id), storeys = F.storeys, sqft = F.sqft, beds = badge === "HOME" ? F.beds : 0, baths = badge === "HOME" ? F.baths : 0;
    const floorTag = badge === "HOME" ? homeFloorTag(lot) : "";

    // On real Zillow, residences ALWAYS headline with the street address (never "House"!)
    // and show clean Zillow specs (beds · sqft) beneath it.
    let displayName, displaySub;
    if (badge === "HOME") {
      displayName = cleanAddr || (isGenericHomeName ? ("Lot " + rec.id) : rawName);
      const specBits = [];
      if (!isGenericHomeName && rawName !== displayName) specBits.push(rawName);
      if (floorTag) specBits.push(floorTag);
      if (beds > 0) specBits.push(beds + " bd", baths + " ba");
      if (lease) specBits.unshift("You rent this, " + fmtMoney(lease.rent) + " a week");
      if (sqft > 0) specBits.push(sqft.toLocaleString() + " sqft");
      displaySub = specBits.length ? specBits.join(" · ") : (Math.round(lotW) + "×" + Math.round(lotD) + "m");
    } else if (badge === "LAND") {
      displayName = (!rawName || /^public park$/i.test(rawName)) && cleanAddr ? cleanAddr : (rawName || cleanAddr || ("Lot " + rec.id));
      displaySub = (cleanAddr && cleanAddr !== displayName ? cleanAddr + " · " : (rawName && rawName !== displayName ? rawName + " · " : "")) + Math.round(lotW) + "×" + Math.round(lotD) + "m";
    } else {
      const isGenericBiz = !rawName || /^(business|derelict block|illegal business)$/i.test(rawName);
      displayName = isGenericBiz && cleanAddr ? cleanAddr : (rawName || cleanAddr || ("Lot " + rec.id));
      displaySub = (cleanAddr && cleanAddr !== displayName ? cleanAddr + " · " : "") + Math.round(lotW) + "×" + Math.round(lotD) + "m";
    }

    return {
      id: zlId,
      source: "zillow",
      name: displayName,
      address: cleanAddr || displayName,
      subtitle: (CBZ.netLand && CBZ.netLand.of(lot) ? CBZ.netLand.of(lot).n + "'s · " : "") + displaySub,
      badge: badge,
      category: isLand ? "land" : rec.category === "residence" ? "homes" : "biz",
      photo: badge === "LAND" ? zlPhotos.photoFallback : null,
      photoFallback: badge === "LAND" ? zlPhotos.photoFallback : null,
      takeOver: take != null, onMarket: !!(Z.onMarket && Z.onMarket(rec)),
      price: price,
      owned: owned,
      isHome: isHome,
      week: week, lot: lot,
      canBuy: canB,
      canFinance: canF && !!(fq && fq.approved !== false),
      financeDown: fq ? (fq.down | 0) : Math.round(price * 0.2),
      x: px, z: pz,
      dist: Math.round(Math.hypot(px - me.x, pz - me.z)),
      sqft: sqft,
      beds: beds, baths: baths,
      storeys: storeys,
      cleared: cleared,
      hasHangar: hasPieceHangar,
      canBuildHangar: canBuildHangar,
      canBuildGarage: canBuildGarage,
      canDemolish: !!(dq && dq.ok),
      demoCost: dq && dq.ok ? (dq.cost | 0) : 0,
      blurb: raised ? raised.name + ", " + (raised.storeys || 1) + ((raised.storeys || 1) === 1 ? " floor." : " floors.")
        : rec.blurb || (isLand ? "Open buildable land. Build a private Hangar or Garage right on this parcel." : (rec.category === "residence" ? "Residential property with full deed ownership." : "Income-producing city property.")),
      floorTag: floorTag,
      // what the deed itself offers: building on it, the lair under it (city/development.js),
      // and a stable, wherever one fits (city/homestable.js): [{label, run() -> {ok, msg}}]
      actions: !owned ? null : (plot && CBZ.cityProjects ? CBZ.cityProjects.actions(plot) : [])
        .concat(plot && CBZ.homeStable ? CBZ.homeStable.deeds(plot) : []),
      rec: rec,
      plot: plot,
    };
  }
  function zillowList(tab, sort) {
    tab = tab || "all";
    sort = (sort === "desc" || sort === "asc" || sort === "nearest") ? sort : null;
    const all = zillowAllItems(sort);
    let list;
    if (tab === "owned") list = all.filter(function (x) { return x.owned; });
    else if (tab === "land") list = all.filter(function (x) { return x.badge === "LAND"; });
    else if (tab === "hangars") list = all.filter(function (x) { return x.badge === "HANGAR" || x.badge === "GARAGE" || x.badge === "VAULT" || (x.owned && x.canBuildHangar); });
    else if (tab === "homes") list = all.filter(function (x) { return x.badge === "HOME"; });
    else if (tab === "biz") list = all.filter(function (x) { return x.badge === "BIZ" || x.badge === "OPS"; });
    else list = all;

    if (sort === "desc") {
      list.sort(function (a, b) { return (b.price - a.price) || (a.dist - b.dist); });
    } else if (sort === "asc") {
      list.sort(function (a, b) { return (a.price - b.price) || (a.dist - b.dist); });
    } else if (sort === "nearest") {
      const me = playerXZ();
      const distance2 = it => (it.x - me.x) ** 2 + (it.z - me.z) ** 2;
      list.sort((a, b) => distance2(a) - distance2(b) || a.price - b.price);
    } else {
      // Fallback default when called without an explicit sort mode
      const prio = function (x) {
        if (tab === "all") {
          if (x.badge === "HANGAR") return 0;
          if (x.badge === "GARAGE") return 1;
          if (x.badge === "LAND" && x.rec && x.rec.lot && x.rec.lot.isLandParcel) return 2;
          if (x.owned) return 3;
          if (x.badge === "HOME" && x.rec && x.rec.homeListed) return 4;
          return 5;
        }
        if (tab === "hangars") return x.badge === "HANGAR" ? 0 : x.badge === "GARAGE" ? 1 : 2;
        if (tab === "land") return (x.rec && x.rec.lot && x.rec.lot.isLandParcel) ? 0 : 1;
        return x.owned ? 0 : 1;
      };
      list.sort(function (a, b) {
        const pa = prio(a), pb = prio(b);
        if (pa !== pb) return pa - pb;
        if (tab === "homes" || tab === "biz") return (a.price - b.price) || (a.dist - b.dist);
        return (a.dist - b.dist) || (a.price - b.price);
      });
    }
    // Keep the best match for the chosen sort per repeated floor plan.
    // Owned addresses and unique ladder homes must always remain accessible.
    const seen = new Set();
    list = list.filter(function(item) {
      if (item.owned || item.badge !== "HOME" || !item.rec || item.rec.homeListed) return true;
      const lot = item.rec.lot, b = lot.building || {};
      const plan = [item.rec.name, b.storeys, Math.round(b.w), Math.round(b.d),
        item.beds, item.sqft, b.wallColor || b.farWall || b.sign].join("|");
      if (seen.has(plan)) return false;
      seen.add(plan);
      return true;
    });
    return tab === "owned" ? list : list.slice(0, 80);
  }
  function findZillowItem(id) {
    if (!id) return null;
    if (String(id).indexOf("zl:") === 0) {
      const Z = CBZ.cityZillow;
      const rec = Z && Z.recById ? Z.recById(String(id).slice(3)) : null;
      if (rec && rec.lot) return wrapZillowRec(rec, playerXZ(), Z, CBZ.cityPlots, CBZ.compoundKit);
    }
    const all = zillowAllItems();
    for (let i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function zillowBuy(id) {
    const item = typeof id === "object" ? id : findZillowItem(id);
    if (!item) return { ok: false, msg: "Listing not found." };
    if (item.owned) return { ok: false, msg: "You already own this." };
    if (item.source === "storage") {
      const S = CBZ.cityStorage;
      if (!S || !S.buy) return { ok: false, msg: "Storage broker unavailable." };
      if (funds() < item.price) return { ok: false, msg: "Need " + fmtMoney(item.price) + "." };
      S.buy(item.prop);
      return { ok: !!(S.owns && S.owns(item.prop.id)), msg: S.owns && S.owns(item.prop.id) ? "Bought " + item.name + "!" : "Could not purchase." };
    }
    if (item.source === "spire") {
      if (!chargeFunds(SPIRE_HANGAR_PRICE)) return { ok: false, msg: "Need " + fmtMoney(SPIRE_HANGAR_PRICE) + "." };
      g.cityOwnsHangar = true;
      if (CBZ.city && CBZ.city.big) CBZ.city.big("The hangar at the Spire is yours.");
      if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
      return { ok: true, msg: "Spire Deck Hangar is yours!" };
    }
    const Z = CBZ.cityZillow;
    if (!Z || !Z.buy || !item.rec) return { ok: false, msg: "Realty unavailable." };
    Z.buy(item.rec.id, true);
    if (CBZ.cityPlots && CBZ.cityPlots.sync) { try { CBZ.cityPlots.sync(); } catch (e) {} }
    const ok = !!(Z.isOwned && Z.isOwned(item.rec));
    if (ok) {
      const ft = homeFloorTag(item.rec.lot);
      const gpsLabel = item.name + (ft ? " (" + ft + ")" : "");
      setGps(item.x, item.z, gpsLabel);
      return { ok: true, msg: "Deed closed: " + gpsLabel + " · GPS set!" };
    }
    return { ok: false, msg: (Z.lastMessage && Z.lastMessage()) || "Need " + fmtMoney(item.price) + "." };
  }
  function zillowFinance(id) {
    const item = typeof id === "object" ? id : findZillowItem(id);
    const Z = CBZ.cityZillow;
    if (!item || item.source !== "zillow" || !Z || !Z.finance || !item.rec) return { ok: false, msg: "Financing unavailable." };
    Z.finance(item.rec.id);
    if (CBZ.cityPlots && CBZ.cityPlots.sync) { try { CBZ.cityPlots.sync(); } catch (e) {} }
    const ok = !!(Z.isOwned && Z.isOwned(item.rec));
    if (ok) {
      const ft = homeFloorTag(item.rec.lot);
      const gpsLabel = item.name + (ft ? " (" + ft + ")" : "");
      setGps(item.x, item.z, gpsLabel);
      return { ok: true, msg: "Financed " + gpsLabel + " · GPS set!" };
    }
    return { ok: false, msg: (Z.lastMessage && Z.lastMessage()) || "Loan declined." };
  }
  function zillowSell(id) {
    const item = typeof id === "object" ? id : findZillowItem(id);
    const Z = CBZ.cityZillow;
    if (!item || item.source !== "zillow" || !Z || !Z.sell || !item.rec) return { ok: false, msg: "Cannot sell this." };
    Z.sell(item.rec.id);
    if (CBZ.cityPlots && CBZ.cityPlots.sync) { try { CBZ.cityPlots.sync(); } catch (e) {} }
    const sold = !(Z.isOwned && Z.isOwned(item.rec));
    return { ok: sold, msg: sold ? "Sold " + item.name + "." : ((Z.lastMessage && Z.lastMessage()) || "Could not sell.") };
  }
  function zillowSetHome(id) {
    const item = typeof id === "object" ? id : findZillowItem(id);
    const Z = CBZ.cityZillow;
    if (!item || item.source !== "zillow" || !Z || !Z.setHome || !item.rec) return { ok: false, msg: "Not a residence." };
    Z.setHome(item.rec.id);
    return { ok: true, msg: "Home set to " + item.name + "." };
  }
  function zillowGps(id) {
    const item = typeof id === "object" ? id : findZillowItem(id);
    if (!item) return { ok: false, msg: "Not found." };
    const ft = item.rec && item.rec.lot ? homeFloorTag(item.rec.lot) : "";
    const gpsLabel = item.name + (ft ? " (" + ft + ")" : "");
    return setGps(item.x, item.z, gpsLabel);
  }
  function zillowBuildOnLot(id, kind) {
    const item = typeof id === "object" ? id : findZillowItem(id);
    if (!item || item.source !== "zillow" || !item.rec) return { ok: false, msg: "Select an owned land parcel." };
    const PL = CBZ.cityPlots, CK = CBZ.compoundKit;
    if (!PL || !CK) return { ok: false, msg: "Builder unavailable." };
    if (PL.sync) PL.sync();
    const plot = PL.ofLot ? PL.ofLot(item.rec.lot) : null;
    if (!plot) return { ok: false, msg: "Buy this land first." };
    const fn = kind === "hangar" ? CK.buildHangarOnPlot : CK.buildGarageOnPlot;
    if (!fn) return { ok: false, msg: "Blueprint unavailable." };
    const res = fn(plot, { free: false });
    if (res && res.ok) {
      setGps(item.x, item.z, item.name + " (" + (kind === "hangar" ? "Hangar" : "Garage") + ")");
      return { ok: true, msg: (kind === "hangar" ? "Hangar" : "Garage") + " built on " + item.name + "!" };
    }
    return { ok: false, msg: (res && res.reason) || "Could not build here." };
  }
  function zillowDemolish(id) {
    const item = typeof id === "object" ? id : findZillowItem(id);
    const PL = CBZ.cityPlots;
    if (!item || item.source !== "zillow" || !item.rec || !PL || !PL.demolish) return { ok: false, msg: "Demolition unavailable." };
    if (PL.sync) PL.sync();
    const plot = PL.ofLot ? PL.ofLot(item.rec.lot) : null;
    if (!plot) return { ok: false, msg: "Not owned." };
    const ok = !!PL.demolish(plot);
    return { ok: ok, msg: ok ? "Demolition crew dispatched! Clear out!" : "Cannot demolish this building." };
  }

  // ---- CARVANA (All Cars, Commercial/Emergency, Military Armor, Aircraft & Boats) ----
  const PRO_FLEET = [
    { name: "Street Bike",        price: 4200,   body: "motorcycle", detailStyle: "motorcycle", color: 0x2a2d33, sub: "Agile city motorcycle" },
    { name: "Summit 450 Enduro", price: 8700,   body: "motorcycle", detailStyle: "motorcycle", color: 0xe74f1e },
    { name: "Ridge 900 Rally",   price: 16800,  body: "motorcycle", detailStyle: "motorcycle", color: 0x28579b },
    { name: "Ducati Superbike",   price: 21000,  body: "motorcycle", detailStyle: "motorcycle", color: 0xcc1f26, sub: "Track-spec superbike" },
    { name: "Police Interceptor", price: 62000,  body: "suv",        detailStyle: "interceptor", livery: "police", color: 0x111317, sub: "Pursuit-rated squad SUV" },
    { name: "Ambulance",          price: 78000,  body: "van",        detailStyle: "ambulance",   livery: "ambulance", color: 0xf2f4f6, sub: "Heavy EMS rescue box truck" },
    { name: "Police Pursuit",     price: 88000,  body: "muscle",     detailStyle: "pursuit",     livery: "police", color: 0x111317, sub: "High-speed interceptor coupe" },
    { name: "Bison Longhauler",   price: 96000,  body: "semi",       detailStyle: "semi",        color: 0x2b3e58, sub: "14.5m semi tractor-trailer with cargo ramp" },
    { name: "Fuel Tanker",        price: 125000, body: "truck",      detailStyle: "tanker",      color: 0xe6e8eb, sub: "3-axle heavy fuel tanker truck" },
    { name: "Fire Engine",        price: 195000, body: "truck",      detailStyle: "firetruck",   livery: "fire", color: 0xb3121a, sub: "Ladder pumper fire apparatus" },
    { name: "SWAT Armored Truck", price: 280000, body: "truck",      detailStyle: "bearcat",     livery: "swat", color: 0x15181b, sub: "Tactical BearCat armored transport" },
    { name: "Armored Cash Truck", price: 320000, body: "van",        detailStyle: "armored",     color: 0x2c3440, sub: "Bulletproof cash-in-transit van" },
  ];
  const MIL_GROUND = [
    { id: "mil:technical",       unitId: "technical",        name: "Armed Technical",      price: 55000,   sub: "Gun-truck pickup w/ heavy mount" },
    { id: "mil:hmmwv",           unitId: "hmmwv",            name: "M1151 HMMWV",          price: 85000,   sub: "Armored tactical Humvee" },
    { id: "mil:m35_truck",       unitId: "m35_truck",        name: "M35 6x6 Cargo Truck",  price: 95000,   sub: "All-terrain military troop carrier" },
    { id: "mil:jltv",            unitId: "jltv",             name: "Oshkosh JLTV",         price: 115000,  sub: "Joint Light Tactical Vehicle" },
    { id: "mil:fmtv",            unitId: "fmtv",             name: "FMTV Heavy Truck",     price: 135000,  sub: "Armored logistics carrier" },
    { id: "mil:ammo_truck",      unitId: "ammo_truck",       name: "Ammunition Truck",     price: 260000,  sub: "Rockets, missiles and a crane" },
    { id: "mil:maxxpro_mrap",    unitId: "maxxpro_mrap",     name: "MaxxPro MRAP",         price: 220000,  sub: "Mine-resistant armored truck" },
    { id: "mil:stryker_apc",     unitId: "stryker_apc",      name: "M1126 Stryker APC",    price: 650000,  sub: "8x8 armored personnel carrier" },
    { id: "mil:bradley_ifv",     unitId: "bradley_ifv",      name: "M2 Bradley IFV",       price: 1100000, sub: "Tracked infantry fighting vehicle" },
    { id: "mil:m1_abrams",       unitId: "m1_abrams",        name: "M1A2 Abrams Tank",     price: 2500000, sub: "Main battle tank · 120mm cannon" },
    { id: "mil:m270_mlrs",       unitId: "m270_mlrs",        name: "M270 MLRS Launcher",   price: 3200000, sub: "Multiple-launch rocket artillery" },
    { id: "mil:patriot_launcher",unitId: "patriot_launcher", name: "Patriot SAM Battery",  price: 4500000, sub: "Surface-to-air missile launcher" },
  ];
  const AIR_FLEET = [
    { id: "air:single",          airframeType: "single",     unitId: null,             name: "Cessna 172 Skyhawk",   price: 140000,   sub: "Single-engine civil prop plane" },
    { id: "air:heli",            airframeType: "heli",       unitId: null,             name: "Utility Helicopter",   price: 420000,   sub: "Civil light turbine helicopter" },
    { id: "air:vip",             airframeType: "vip",        unitId: null,             name: "VIP Executive Heli",   price: 850000,   sub: "Luxury twin-turbine executive chopper" },
    { id: "air:turboprop",       airframeType: "turboprop",  unitId: null,             name: "King Air Turboprop",   price: 1200000,  sub: "Twin-prop regional aircraft" },
    { id: "air:uh60_black_hawk", airframeType: null,         unitId: "uh60_black_hawk",name: "UH-60 Black Hawk",     price: 1800000,  sub: "Military assault utility helicopter" },
    { id: "air:bizjet",          airframeType: "bizjet",     unitId: null,             name: "Gulfstream G650 Jet",  price: 2400000,  sub: "Long-range private business jet" },
    { id: "air:harrier",         airframeType: null,         unitId: "harrier",        name: "AV-8B Harrier II",      price: 2650000,  sub: "Jump jet · vertical takeoff and hover" },
    { id: "air:f16",             airframeType: null,         unitId: "f16",            name: "F-16 Fighting Falcon",  price: 2850000,  sub: "Light fighter · fastest roll" },
    { id: "air:rafale",          airframeType: null,         unitId: "rafale",         name: "Rafale",                price: 3650000,  sub: "Delta wing · tight turns at low speed" },
    { id: "air:f15",             airframeType: null,         unitId: "f15",            name: "F-15 Eagle",            price: 4100000,  sub: "Twin-engine interceptor · highest top speed" },
    { id: "air:f35",             airframeType: null,         unitId: "f35",            name: "F-35A Lightning II",   price: 3000000,  sub: "5th-gen stealth strike fighter" },
    { id: "air:ah64_apache",     airframeType: null,         unitId: "ah64_apache",    name: "AH-64 Apache Gunship", price: 3400000,  sub: "Heavy attack helicopter" },
    { id: "air:a400m",           airframeType: null,         unitId: "a400m",          name: "A400M Atlas Cargo",    price: 4500000,  sub: "4-prop military airlifter" },
    { id: "air:narrowbody",      airframeType: "narrowbody", unitId: null,             name: "Airliner 737",         price: 5500000,  sub: "Commercial twin-jet airliner" },
    { id: "air:widebody",        airframeType: "widebody",   unitId: null,             name: "Jumbo Widebody 747",   price: 9000000,  sub: "Heavy intercontinental widebody" },
    { id: "air:b52",             airframeType: null,         unitId: "b52",            name: "B-52 Stratofortress",  price: 12000000, sub: "8-engine strategic heavy bomber" },
    { id: "air:b2_spirit",       airframeType: null,         unitId: "b2_spirit",      name: "B-2 Spirit Stealth",   price: 20000000, sub: "Flying-wing stealth bomber" },
  ];

  CBZ.cityHardwareList = { ground: MIL_GROUND, air: AIR_FLEET };      // (what they cost new: city/hardware.js, who buys a stolen one)

  let _proBridged = false;
  function ensureProModelsBridged() {
    if (_proBridged) return;
    const E = CBZ.cityEcon;
    if (!E || !Array.isArray(E.SPECIAL_VEHICLES)) return;
    _proBridged = true;
    for (let i = 0; i < PRO_FLEET.length; i++) {
      const p = PRO_FLEET[i];
      if (!E.SPECIAL_VEHICLES.some(function (x) { return x && x.name === p.name; })) {
        E.SPECIAL_VEHICLES.push({
          name: p.name, value: p.price, rarity: 0.5, color: p.color != null ? p.color : 0xe6eaf0, s: 1.0,
          body: p.body, detailStyle: p.detailStyle, livery: p.livery || undefined,
        });
      }
    }
  }
  function carvanaAllItems() {
    ensureProModelsBridged();
    const out = [];
    const E = CBZ.cityEcon;
    // 1) All road cars (economy.js CARS)
    const cars = (E && Array.isArray(E.CARS)) ? E.CARS : [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const bodyLabel = String(c.body || "car").toUpperCase();
      const cid = "car:" + c.name;
      const cp = carvanaPhotoPaths(cid, "car", "cars");
      out.push({
        id: cid,
        kind: "car",
        tab: "cars",
        name: c.name,
        modelName: c.name,
        body: c.body,
        detailStyle: c.detailStyle,
        badge: bodyLabel,
        photo: cp.photo,
        photoFallback: cp.photoFallback,
        price: c.value | 0,
        sub: c.specLine || (c.maker || "Street") + " · " + (c.body || "sedan"),
        color: c.color,
      });
    }
    // 2) Bikes, Commercial, Heavy & Emergency Fleet
    for (let i = 0; i < PRO_FLEET.length; i++) {
      const p = PRO_FLEET[i];
      const pid = "pro:" + p.name;
      const pp = carvanaPhotoPaths(pid, "pro", "pro");
      out.push({
        id: pid,
        kind: "car",
        tab: "pro",
        name: p.name,
        modelName: p.name,
        body: p.body,
        detailStyle: p.detailStyle,
        livery: p.livery || null,
        color: p.color,
        badge: p.body === "motorcycle" ? "BIKE" : (p.body === "semi" || p.detailStyle === "tanker") ? "HEAVY" : "FLEET",
        photo: pp.photo,
        photoFallback: pp.photoFallback,
        price: p.price,
        sub: p.sub,
      });
    }
    // 3) Military Armor & Ground
    for (let i = 0; i < MIL_GROUND.length; i++) {
      const m = MIL_GROUND[i];
      const mp = carvanaPhotoPaths(m.unitId === "ammo_truck" ? "mil:fmtv" : m.id, "armor", "military");
      out.push({
        id: m.id,
        kind: "armor",
        tab: "military",
        name: m.name,
        unitId: m.unitId,
        badge: m.unitId === "m1_abrams" ? "TANK" : "MIL",
        photo: mp.photo,
        photoFallback: mp.photoFallback,
        price: m.price,
        sub: m.sub,
      });
    }
    // 4) Civil & Military Aircraft
    for (let i = 0; i < AIR_FLEET.length; i++) {
      const a = AIR_FLEET[i];
      const ap = carvanaPhotoPaths(a.id, "air", "air");
      out.push({
        id: a.id,
        kind: "air",
        tab: "air",
        name: a.name,
        unitId: a.unitId,
        airframeType: a.airframeType,
        badge: a.unitId ? "MIL AIR" : "AIR",
        photo: ap.photo,
        photoFallback: ap.photoFallback,
        price: a.price,
        sub: a.sub,
      });
    }
    // 5) Boats & Yachts (from boatyard.js real hulls)
    const BY = CBZ.cityBoatyard;
    if (BY && BY.catalog) {
      let boats = [];
      try { boats = BY.catalog() || []; } catch (e) { boats = []; }
      for (let i = 0; i < boats.length; i++) {
        const b = boats[i];
        const owned = !!(BY.owned && BY.owned(b.key));
        const bid = "boat:" + b.key;
        const bp = carvanaPhotoPaths(bid, "boat", "boats");
        out.push({
          id: bid,
          kind: "boat",
          tab: "boats",
          boatKey: b.key,
          name: b.label || b.model || b.key,
          badge: "BOAT",
          photo: bp.photo,
          photoFallback: bp.photoFallback,
          price: b.price | 0,
          owned: owned,
          sub: (b.loa ? b.loa.toFixed(1) + "m LOA" : "Marine hull") + (b.topKts ? " · " + Math.round(b.topKts) + " kts" : ""),
        });
      }
    }
    return out;
  }
  function carvanaStored() {
    const out = [];
    const catalog = carvanaAllItems();
    const matchCatalog = function (s) {
      for (let k = 0; k < catalog.length; k++) {
        const c = catalog[k];
        if ((s.unitId && c.unitId === s.unitId) ||
            (s.airframeType && c.airframeType === s.airframeType) ||
            (s.name && (c.name === s.name || c.modelName === s.name))) {
          return { photo: c.photo, photoFallback: c.photoFallback, price: c.price | 0 };
        }
      }
      const p = carvanaPhotoPaths("car:" + (s.name || "car"), s.kind || "car", "cars");
      return { photo: p.photo, photoFallback: p.photoFallback, price: 0 };
    };
    const S = CBZ.cityStorage;
    if (S && S.storedSummary) {
      let sum = [];
      try { sum = S.storedSummary() || []; } catch (e) { sum = []; }
      for (let i = 0; i < sum.length; i++) {
        const s = sum[i];
        const ph = matchCatalog(s);
        out.push({
          id: "stored:" + i + ":" + s.name,
          kind: "stored",
          tab: "mine",
          storedKind: s.kind,
          name: s.name,
          badge: s.kind === "air" ? "AIR" : s.kind === "armor" ? "ARMOR" : "CAR",
          photo: ph.photo,
          photoFallback: ph.photoFallback,
          price: ph.price || 0,
          owned: true,
          sub: "Parked in " + s.placeName,
          placeKey: s.placeKey,
          placeName: s.placeName,
        });
      }
    }
    const BY = CBZ.cityBoatyard;
    if (BY && BY.fleet) {
      let fl = [];
      try { fl = BY.fleet() || []; } catch (e) { fl = []; }
      for (let i = 0; i < fl.length; i++) {
        const b = fl[i];
        const bp = carvanaPhotoPaths("boat:" + b.key, "boat", "boats");
        out.push({
          id: "myboat:" + b.key,
          kind: "stored",
          tab: "mine",
          storedKind: "boat",
          boatRec: b,
          name: b.label || b.name,
          badge: "BOAT",
          photo: bp.photo,
          photoFallback: bp.photoFallback,
          price: (b.price | 0) || 0,
          owned: true,
          sub: "Berth " + (b.berthId || "Marina"),
        });
      }
    }
    // your horses (city/stable.js): a man brings one in a trailer
    const ST = CBZ.stable;
    if (ST) for (const h of ST.owned()) {
      const at = ST.home(h.id), a = ST.actor(h.id), P = CBZ.player && CBZ.player.pos, pic = CBZ.cityMugshotSoon ? CBZ.cityMugshotSoon({ beast: { breed: h.breed, coat: h.coat, sex: h.sex, seed: h.seed, marks: h.marks, tack: { bridle: h.tack.bridle } } }, { w: 296, h: 184 }) : false;
      out.push({ id: "horse:" + h.id, kind: "stored", tab: "mine", storedKind: "horse", horse: h.id, name: h.name, badge: "HORSE", photo: pic || null, pending: pic === null, price: ST.worth(h), owned: true, him: h.sex === "mare" ? "her" : "him", at: at, tag: at ? "STABLED" : "OUT",
        sub: (at ? at.name : a && P && Math.hypot(a.pos.x - P.x, a.pos.z - P.z) < 60 ? "Beside you" : "Out") + ". " + ST.status(h.id) + "." });
    }
    return out;
  }
  function carvanaList(tab, sort) {
    tab = tab || "cars";
    sort = (sort === "desc" || sort === "asc") ? sort : null;
    let list;
    if (tab === "mine") list = carvanaStored();
    else {
      const all = carvanaAllItems();
      list = tab === "all" ? all : all.filter(function (x) { return x.tab === tab; });
    }
    if (sort === "desc") {
      list.sort(function (a, b) { return ((b.price || 0) - (a.price || 0)) || (a.name < b.name ? -1 : 1); });
    } else if (sort === "asc") {
      list.sort(function (a, b) { return ((a.price || 0) - (b.price || 0)) || (a.name < b.name ? -1 : 1); });
    }
    return list;
  }
  function carvanaPlaces() {
    const S = CBZ.cityStorage;
    if (!S) return { garages: [], hangars: [] };
    let gs = [], hs = [];
    try { gs = S.garagePlaces ? S.garagePlaces() : []; } catch (e) {}
    try { hs = S.hangarPlaces ? S.hangarPlaces() : []; } catch (e) {}
    return { garages: gs, hangars: hs };
  }
  function carvanaBuy(id, dest) {
    dest = dest || "here";
    const all = carvanaAllItems();
    let item = null;
    for (let i = 0; i < all.length; i++) if (all[i].id === id) { item = all[i]; break; }
    if (!item) return { ok: false, msg: "Vehicle not found." };

    // Boats route directly to boatyard.js (berth + ownership + charge)
    if (item.kind === "boat") {
      const BY = CBZ.cityBoatyard;
      if (!BY || !BY.buy) return { ok: false, msg: "Marina brokerage unavailable." };
      if (BY.owned && BY.owned(item.boatKey)) {
        if (BY.locate) BY.locate(BY.owned(item.boatKey));
        return { ok: true, msg: "You own this hull — marked at berth!" };
      }
      if (funds() < item.price) return { ok: false, msg: "Need " + fmtMoney(item.price) + "." };
      const ok = !!BY.buy(item.boatKey);
      return { ok: ok, msg: ok ? item.name + (CBZ.frontier ? " lies off the harbour. It is on your map." : " berthed at the Marina!") : "Purchase failed." };
    }

    if (funds() < item.price) return { ok: false, msg: "Need " + fmtMoney(item.price) + "." };
    const S = CBZ.cityStorage;

    // Deliver into owned Garage / Hangar (persists cleanly!)
    if (dest === "storage") {
      if (!S) return { ok: false, msg: "Storage unavailable." };
      const pl = carvanaPlaces();
      if (item.kind === "air" && !pl.hangars.length) return { ok: false, msg: "Buy or build a Hangar in Zillow first!" };
      if (item.kind !== "air" && !pl.garages.length && !pl.hangars.length) return { ok: false, msg: "Buy or build a Garage or Hangar first!" };
      let res;
      if (item.kind === "air") res = S.deliverAir({ unitId: item.unitId, airframeType: item.airframeType, name: item.name });
      else if (item.kind === "armor") res = S.deliverArmor(item.unitId, { name: item.name });
      else res = S.deliverCar(item.modelName, { color: item.color });
      if (!res || !res.ok) return { ok: false, msg: (res && res.reason) || "No free bay." };
      chargeFunds(item.price);
      if (CBZ.sfx) { try { CBZ.sfx("coin"); } catch (e) {} }
      const pName = (res.place && res.place.name) || "your storage";
      if (res.place) setGps(res.place.cx, res.place.cz, item.name + " @ " + pName);
      if (CBZ.city && CBZ.city.big) CBZ.city.big("Delivered to " + pName);
      return { ok: true, msg: item.name + " stored in " + pName + "!" };
    }

    /* NOT WHERE YOU ARE LOOKING. This used to put the car 9 m ahead of the
       camera and ask only whether a wall stood on that one point, so it
       landed in lobbies. A car is driven to you now by the dealer's driver
       and parked at the kerb of the nearest street ("here") or on the drive
       of your house ("home"); a helicopter is flown to the nearest pad;
       armour is left at a kerb round the corner. A plane goes to a hangar. */
    const AS = CBZ.cityAssistant;
    if (!AS) return { ok: false, msg: "Delivery unavailable." };
    let res = null;
    if (item.kind === "car") {
      ensureProModelsBridged();
      const isTanker = item.detailStyle === "tanker" || item.modelName === "Fuel Tanker";
      res = AS.deliverNew({ name: item.modelName, color: item.color, tanker: isTanker }, { dest: dest === "home" ? "home" : "kerb" });
    } else if (item.kind === "air") {
      if (!AS.isHeli(item)) return { ok: false, msg: "Planes go to a hangar. Buy or build one in Zillow." };
      res = AS.deliverHeli({ name: item.name, unitId: item.unitId, airframeType: item.airframeType });
    } else if (item.kind === "armor") {
      res = AS.dropNear({ name: item.name, unitId: item.unitId });
    } else return { ok: false, msg: "Unknown vehicle type." };
    if (!res || !res.ok) return { ok: false, msg: (res && res.msg) || "Delivery unavailable." };
    chargeFunds(item.price);
    if (res.gps) setGps(res.gps.x, res.gps.z, item.name);
    if (CBZ.sfx) { try { CBZ.sfx("coin"); } catch (e) {} }
    return { ok: true, msg: res.msg };
  }
  // where a bought car can go besides the street: a free stand on your drive
  function carvanaHomeDrive() {
    const H = CBZ.cityHome;
    const l = H && H.drives ? H.drives() : [];
    for (let i = 0; i < l.length; i++) if (l[i].free > 0) return { name: l[i].name };
    return null;
  }
  function carvanaSummon(item) {
    if (!item) return { ok: false, msg: "Not found." };
    if (item.storedKind === "horse") { const m = CBZ.stable.send(item.horse); return { ok: !/costs/.test(m), msg: m }; }
    if (item.storedKind === "boat" && item.boatRec && CBZ.cityBoatyard && CBZ.cityBoatyard.locate) {
      CBZ.cityBoatyard.locate(item.boatRec);
      return { ok: true, msg: "Located " + item.name + " at Marina." };
    }
    const S = CBZ.cityStorage;
    if (S && S.places && item.placeKey) {
      const PL = S.places();
      for (let i = 0; i < PL.length; i++) {
        if (PL[i].key === item.placeKey) return setGps(PL[i].cx, PL[i].cz, item.name + " @ " + PL[i].name);
      }
    }
    return { ok: false, msg: "Storage location not loaded." };
  }

  // ========================================================================
  //  SECURITY CAMS APP — live CCTV feeds of every building & place you own
  //  (Zillow homes/businesses/land, current safehouse, storage hangars/garages,
  //  Spire Deck Hangar, player gang hideouts, plus player-placed compound cams),
  //  plus a City Public tab for street/landmark cameras.
  // ========================================================================
  function camGroundY(x, z) {
    try {
      if (CBZ.cityGroundHeightAt) {
        const y = +CBZ.cityGroundHeightAt(x, z);
        if (Number.isFinite(y)) return y;
      }
    } catch (e) {}
    return 0;
  }

  function camsForOwnedPlace(place, me, out, usedWorldCamIds) {
    const lot = place.lot || null;
    const b = lot && lot.building ? lot.building : null;
    const cx = place.x != null ? place.x : (b && b.ox != null ? b.ox : (lot ? lot.cx : 0));
    const cz = place.z != null ? place.z : (b && b.oz != null ? b.oz : (lot ? lot.cz : 0));
    const bw = Math.max(6, (b && b.w) || (lot && lot.w) || place.w || 14);
    const bd = Math.max(6, (b && b.d) || (lot && lot.d) || place.d || 14);
    const y0 = camGroundY(cx, cz);
    const dist = Math.round(Math.hypot(cx - me.x, cz - me.z));
    const propName = place.name || (b && b.name) || "Owned Property";
    const propBadge = place.badge || "OWNED";
    const propId = place.id || ("prop:" + Math.round(cx) + "," + Math.round(cz));
    const added = [];
    const pushOne = function (subId, label, pos, yaw, pitch, fov) {
      const rec = {
        id: propId + ":" + subId,
        propId: propId,
        propName: propName,
        propBadge: propBadge,
        camLabel: label,
        channelCode: "CAM-" + String(out.length + 1).padStart(2, "0"),
        pos: pos,
        aimYaw: yaw,
        aimPitch: pitch,
        fov: fov || 66,
        owned: true,
        x: cx,
        z: cz,
        dist: dist,
      };
      out.push(rec);
      added.push(rec);
    };

    // 1) Player-placed compound CCTV cameras on this plot
    try {
      const CK = CBZ.compoundKit;
      const plot = place.plot || (lot && CBZ.cityPlots && CBZ.cityPlots.ofLot ? CBZ.cityPlots.ofLot(lot) : null);
      if (plot && CK && CK.piecesOn) {
        const pieces = CK.piecesOn(plot) || [];
        let cc = 0;
        for (let i = 0; i < pieces.length; i++) {
          const p = pieces[i];
          if (!p || !p.alive) continue;
          const k = p.kind || p.defId;
          if (k !== "camera") continue;
          cc++;
          const yaw = ((p.rot || 0) * Math.PI / 2) + Math.PI;
          const sx = Math.sin(yaw), sz = Math.cos(yaw);
          const px = (p.x || cx) + sx * 0.55, py = (p.y != null ? p.y : y0 + 3.2) + 0.36, pz = (p.z || cz) + sz * 0.55;
          pushOne("comp" + cc, "Compound Cam #" + cc, { x: px, y: py, z: pz }, yaw, -0.34, 68);
        }
      }
    } catch (e) {}

    // 2) Existing physical city CCTV cameras mounted on or inside this lot
    const worldCams = CBZ.cctvCameras || [];
    const maxR = Math.max(bw, bd) * 0.65 + 3.5;
    let hasExterior = false, hasInterior = false;
    for (let i = 0; i < worldCams.length; i++) {
      const c = worldCams[i];
      if (!c || !c.pos || usedWorldCamIds.has(c.id)) continue;
      const match = (lot && c.lot === lot) || (Math.hypot(c.pos.x - cx, c.pos.z - cz) <= maxR && c.kind !== "street");
      if (!match) continue;
      usedWorldCamIds.add(c.id);
      const isIn = String(c.id || "").indexOf("gunshop:") === 0 || (Math.abs(c.pos.x - cx) < bw * 0.45 && Math.abs(c.pos.z - cz) < bd * 0.45);
      if (isIn) hasInterior = true; else hasExterior = true;
      const niceLabel = c.name && c.name.indexOf("·") >= 0
        ? c.name.split("·").slice(1).join("·").trim()
        : (isIn ? "Interior Cam" : "Front Entrance");
      pushOne("w" + i, niceLabel, { x: c.pos.x, y: c.pos.y, z: c.pos.z }, c.aimYaw, c.aimPitch, 66);
    }

    // Derive true outward cardinal normal from center -> door (works for downtown + towns)
    let ox = 0, oz = 1;
    const door = b && b.door;
    if (door && door.x != null) {
      const ddx = door.x - cx, ddz = door.z - cz;
      if (Math.abs(ddx) > 0.25 || Math.abs(ddz) > 0.25) {
        if (Math.abs(ddx) >= Math.abs(ddz)) { ox = ddx > 0 ? 1 : -1; oz = 0; }
        else { ox = 0; oz = ddz > 0 ? 1 : -1; }
      }
    }
    const tx = -oz, tz = ox;
    const halfD = (Math.abs(ox) > 0.5 ? bw : bd) / 2;
    const halfS = (Math.abs(ox) > 0.5 ? bd : bw) / 2;
    const cleared = !!place.cleared || !b || !!(lot && lot.demolished);
    const storeys = (b && b.storeys) || place.storeys || 1;

    // 3) Auto-provision Front Entrance / Perimeter Cam if no physical exterior cam exists
    if (!hasExterior) {
      if (place.isSpireHangar) {
        const hx = cx + ox * (halfD + 1.2) + tx * 6.5, hz = cz + oz * (halfD + 1.2) + tz * 6.5;
        pushOne("front", "Hangar Bay Apron", { x: hx, y: y0 + 4.4, z: hz }, Math.atan2(ox, oz) - 0.25, -0.34, 70);
      } else if (cleared) {
        const px = cx + ox * (halfD - 0.8) + tx * (halfS - 0.8);
        const pz = cz + oz * (halfD - 0.8) + tz * (halfS - 0.8);
        pushOne("perim", "Lot Overview", { x: px, y: y0 + 6.4, z: pz }, Math.atan2(cx - px, cz - pz), -0.42, 72);
      } else {
        const fx = cx + ox * (halfD + 0.65), fz = cz + oz * (halfD + 0.65);
        pushOne("front", "Front Entrance", { x: fx, y: y0 + 3.65, z: fz }, Math.atan2(ox, oz), -0.34, 68);
      }
    }

    // 4) Interior / Lobby Cam for undemolished buildings
    if (!hasInterior && !cleared && b && !place.isSpireHangar) {
      const ix = cx + ox * Math.max(0.5, halfD - 1.5) + tx * Math.max(0.5, halfS - 1.5);
      const iz = cz + oz * Math.max(0.5, halfD - 1.5) + tz * Math.max(0.5, halfS - 1.5);
      const fy = (b.home && b.home.flagship && b.home.floorY > 1) ? b.home.floorY : y0;
      const label = (b.home && b.home.flagship) ? "Penthouse Living" : (propBadge === "HOME" ? "Interior Hall" : "Lobby / Floor");
      const iy = fy + 2.62;
      pushOne("interior", label, { x: ix, y: iy, z: iz }, Math.atan2(cx - ix, cz - iz), -0.26, 70);
    }

    // 5) Rooftop / Skyline / Hangar Overlook for tall buildings, hangars, or yards
    if (storeys >= 3 || place.isStorage || place.isSpireHangar) {
      const roofY = place.isStorage ? (y0 + 7.2) : (y0 + storeys * 3.2 + 2.4);
      const rx = cx - ox * Math.max(1.5, halfD - 1.2) - tx * Math.max(1.5, halfS - 1.2);
      const rz = cz - oz * Math.max(1.5, halfD - 1.2) - tz * Math.max(1.5, halfS - 1.2);
      const rLabel = place.isSpireHangar ? "Spire Helipad Deck" : (place.isStorage ? "Yard / Apron High" : "Roof / Perimeter");
      pushOne("roof", rLabel, { x: rx, y: roofY, z: rz }, Math.atan2(cx - rx, cz - rz), -0.32, 70);
    }
    return added.length;
  }

  function camsOwnedPlaces() {
    const G = CBZ.game || g;
    const places = [];
    const seenLots = new Set();
    const seenIds = new Set();
    const Z = CBZ.cityZillow;
    const S = CBZ.cityStorage;
    const PL = CBZ.cityPlots;

    // 1) All Zillow-owned homes, businesses, shops, and land parcels
    if (Z && Z.listings && Z.isOwned) {
      const raw = Z.listings() || [];
      for (let i = 0; i < raw.length; i++) {
        const rec = raw[i];
        if (!rec || !rec.lot || !Z.isOwned(rec)) continue;
        seenLots.add(rec.lot);
        const plot = PL && PL.ofLot ? PL.ofLot(rec.lot) : null;
        const isLand = !rec.lot._homeLot && (rec.category === "land" || !!rec.lot.isLandParcel || rec.kind === "park");
        const cleared = !!(isLand || rec.lot.demolished || (plot && plot.cleared));
        const badge = isLand ? "LAND" : rec.category === "residence" ? "HOME" : rec.category === "illegal" ? "OPS" : "BIZ";
        const nm = String(rec.name || rec.address || (rec.lot.building && rec.lot.building.name) || "Property").replace(/,\s*$/, "");
        places.push({
          id: "zl:" + rec.id, name: nm, badge: badge, lot: rec.lot, plot: plot,
          x: rec.lot.cx, z: rec.lot.cz, storeys: rec.storeys || (rec.lot.building && rec.lot.building.storeys) || 1,
          cleared: cleared,
        });
        seenIds.add("zl:" + rec.id);
      }
    }

    // 2) Active safehouse / home (even starter apartment or penthouse)
    if (G.cityHome && G.cityHome.lot && !seenLots.has(G.cityHome.lot)) {
      const hl = G.cityHome.lot;
      seenLots.add(hl);
      const nm = (G.cityHome.home && G.cityHome.home.name) || (hl.building && hl.building.name) || "My Safehouse";
      places.push({
        id: "home:active", name: nm, badge: "HOME", lot: hl,
        x: hl.cx, z: hl.cz, storeys: (hl.building && hl.building.storeys) || 1, cleared: false,
      });
    }

    // 3) Owned storage hangars, garages, and vaults
    if (S && S.props && S.owns) {
      const props = S.props() || [];
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (!p || !S.owns(p.id)) continue;
        const badge = p.kind === "hangar" ? "HANGAR" : p.kind === "vault" ? "VAULT" : "GARAGE";
        places.push({
          id: "st:" + p.id, name: p.name || "Storage Property", badge: badge, lot: null,
          x: p.cx != null ? p.cx : p.x, z: p.cz != null ? p.cz : p.z,
          w: p.w || 18, d: p.d || 18, isStorage: true, cleared: false,
        });
      }
    }

    // 4) Owned Spire Deck Hangar (The Mega-Tower)
    try {
      const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
      if (G.cityOwnsHangar && mt && mt.lot && !seenLots.has(mt.lot)) {
        seenLots.add(mt.lot);
        places.push({
          id: "spire:hangar", name: "Spire Deck Hangar", badge: "HANGAR", lot: mt.lot,
          x: mt.lot.cx, z: mt.lot.cz, storeys: (mt.lot.building && mt.lot.building.storeys) || 52,
          isSpireHangar: true, cleared: false,
        });
      }
    } catch (e) {}

    // 5) Player-controlled gang hideouts / turf buildings
    const arena = CBZ.city && CBZ.city.arena;
    if (G.playerGangId && arena && arena.lots) {
      for (let i = 0; i < arena.lots.length; i++) {
        const lt = arena.lots[i];
        if (!lt || seenLots.has(lt) || !lt.building) continue;
        if (lt.building.gang === G.playerGangId) {
          seenLots.add(lt);
          places.push({
            id: "turf:" + i, name: lt.building.name || "Gang Hideout", badge: "TURF", lot: lt,
            x: lt.cx, z: lt.cz, storeys: lt.building.storeys || 1, cleared: false,
          });
        }
      }
    }

    return places;
  }

  function camsList(tab) {
    tab = tab || "owned";
    const me = playerXZ();
    const out = [];
    if (tab === "city") {
      const worldCams = CBZ.cctvCameras || [];
      for (let i = 0; i < worldCams.length; i++) {
        const c = worldCams[i];
        // a building's indoor cameras are its owner's, not the city's
        if (!c || !c.pos || c.interior) continue;
        const kindMap = { bank: "BANK", guns: "SHOP", jewelry: "SHOP", security: "SEC", casino: "CASINO", exec: "TOWER", tower: "TOWER", jail: "PD", military: "MIL", terminal: "AIR", street: "STREET", cityhall: "CIVIC", courthouse: "CIVIC", federal: "GOV" };
        out.push({
          id: "city:" + (c.id || i),
          propId: "city:" + (c.kind || "pub"),
          propName: c.name || ((c.kind || "City").toUpperCase() + " Cam"),
          propBadge: kindMap[c.kind] || "CITY",
          camLabel: c.mountKind === "clamp" ? "Traffic Cam" : (c.mountKind === "pole" ? "Perimeter Pole" : "Exterior Cam"),
          channelCode: "PUB-" + String(i + 1).padStart(2, "0"),
          pos: { x: c.pos.x, y: c.pos.y, z: c.pos.z },
          aimYaw: c.aimYaw,
          aimPitch: c.aimPitch,
          fov: 66,
          owned: false,
          x: c.pos.x,
          z: c.pos.z,
          dist: Math.round(Math.hypot(c.pos.x - me.x, c.pos.z - me.z)),
        });
      }
      return out;
    }

    const places = camsOwnedPlaces();
    const usedWorld = new Set();
    for (let i = 0; i < places.length; i++) {
      camsForOwnedPlace(places[i], me, out, usedWorld);
    }
    return out;
  }

  function camsOwnedCount() {
    try { return camsList("owned").length; } catch (e) { return 0; }
  }

  function camsGps(cam) {
    if (!cam || cam.x == null || cam.z == null) return { ok: false, msg: "No GPS coordinates." };
    return setGps(cam.x, cam.z, cam.propName || "Camera");
  }

  CBZ.phoneApps = {
    news: news,
    // THE CALL LOG, newest first: {n, dir:"in"|"out"|"missed"|"text", name,
    // role, text, when, missed (still unreturned), callable}
    log: function () {
      const out = [];
      for (let i = LOG.length - 1; i >= 0; i--) {
        const e = LOG[i];
        const id = e.id || targetOfName(e.name);
        // a staffer you let go is not on the other end any more
        if (id && isStaff(id) && !staffPerson(id)) continue;
        out.push({ n: e.n, dir: e.dir, id: id, name: e.name, role: e.role, text: e.text, when: whenText(e), missed: e.dir === "missed" && !e.returned, callable: !!id && (!id.startsWith("peer:") || !!CBZ.netMeet?.has(id)) });
      }
      return out;
    },
    missedCount: function () { let n = 0; for (let i = 0; i < LOG.length; i++) if (LOG[i].dir === "missed" && !LOG[i].returned) n++; return n; },
    callBack: callBack, missed: missed,
    pending: function (id) { const p = pendingFor(id); return p ? { line: p.line, choices: p.choices.map(function (c) { return c.label; }) } : null; },
    recents: function () { return LOG.filter(function (e) { return e.dir === "missed" || e.dir === "text"; }).reverse().map(function (e) { return { name: e.name, text: e.text, kind: e.dir }; }); },
    contacts: contacts, canInvite, meetChoice, meetSaid, inmates, visitInmate, jailTargets, orderArrest,
    call: call, callPolice: dialPolice, choose: choose, hangup: hangup, conv: publicConv, reply: reply, connect: connect, cut: cut, script: script, threat: phoneThreat,
    ring: ring, ringing: ringing, answer: answer, decline: decline,
    unread: function () { const H = CBZ.holler, h = H ? H.unread().total : 0; const m = (CBZ.messages ? CBZ.messages.unread() : 0) + (CBZ.gangChat ? CBZ.gangChat.unread() : 0); return { news: UNREAD.news, calls: UNREAD.calls, messages: m, social: h, total: UNREAD.news + UNREAD.calls + m + h + (RINGING ? 1 : 0) }; },
    // the country, for whoever posts about it (city/holler.js)
    land: { us: us, isPresident: isPresident, playerName: playerName, leaderOf: leaderOf, shortName: shortName, foreignCountries: foreignCountries, enemy: enemy, dissentStage: dissentStage, gangs: gangs,
      canWar: function () { const w = W(); try { return w && w.canWar ? w.canWar() : null; } catch (e) { return null; } }, decree: decree },
    markRead: function (app) { if (app in UNREAD) UNREAD[app] = 0; },
    // Zillow & Carvana apps
    zillowWallet: zillowWallet,
    zillowList: zillowList,
    zillowGet: findZillowItem,
    zillowBuy: zillowBuy,
    zillowFinance: zillowFinance,
    zillowSell: zillowSell,
    zillowSetHome: zillowSetHome,
    zillowGps: zillowGps,
    zillowBuildHangar: function (id) { return zillowBuildOnLot(id, "hangar"); },
    zillowBuildGarage: function (id) { return zillowBuildOnLot(id, "garage"); },
    zillowDemolish: zillowDemolish,
    carvanaList: carvanaList,
    carvanaBuy: carvanaBuy,
    carvanaSummon: carvanaSummon,
    carvanaPlaces: carvanaPlaces,
    carvanaHomeDrive: carvanaHomeDrive,
    carvanaIsHeli: function (item) { return !!(item && CBZ.cityAssistant && CBZ.cityAssistant.isHeli(item)); },
    gps: setGps,
    // Security Cams app (owned buildings & places + city public cameras)
    camsList: camsList,
    camsOwnedCount: camsOwnedCount,
    camsGps: camsGps,
    catalogSlug: catalogSlug,
    fmtMoney: fmtMoney,
    audit: function () { return { log: LOG.length, missed: LOG.filter(function (e) { return e.dir === "missed" && !e.returned; }).length, pending: Object.keys(PENDING).length, notices: notices.length, queue: QUEUE.length, ringing: !!RINGING, conv: CONV ? CONV.id : null, hooked: hookedBus }; },
    // tests
    _tick: tick, _hook: hook,
  };
})();
