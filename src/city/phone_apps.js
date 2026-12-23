/* ============================================================
   city/phone_apps.js — WHAT THE PHONE DOES. The logic under city/phone.js's
   screen: no DOM, no THREE, so tools/phone-check.mjs runs it in plain node.

   OWNER: "PHONE ADDED TO GANG CITY SO PRES CAN SEE NEWS, AND THEN ALSO CALL
   PEOPLE AND THINGS AND DECLARE WAR OVER IN-GAME FAKE TWITTER ETC".

   THREE APPS, ALL REAL:
     NEWS    NEWS ONE's own stories (city/newsroom.js): the same store every
             TV paints, read as a list. Nothing here writes a headline of its
             own; dissent.js, warroom.js, polwar.js, the presidency put them
             there by doing things.
     CALLS   people who exist. For a President: his General (war, airstrike,
             nuke, soldiers on the street), his Chief of Staff (the ride, the
             bunker, the address), the Director, the Commissioner, the
             Treasury Secretary and the press secretary; every one of them
             takes "I need your resignation" (president_staff.js dismiss).
             Everybody a President can ring takes "Come to my office", and
             answers it for himself (president_meet.js ask): yes, at an hour,
             only for something, somebody else instead, or no and why.
             The Chief rings with two names for an empty chair. Every foreign head of
             state by name (threaten, make peace, offer a deal). For anyone:
             gang bosses (truce, threaten), your crew (come, hold, hit their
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
     HOLLER  the social feed (an invented name). Citizens, News One, foreign
             leaders and gangs post about what actually happened (the
             presidency bus and the city event ledger). You post from a few
             options tied to the moment, and the post IS the act: "Declare
             war on Kesh" declares it (warroom.war with that foe), "Threaten
             <leader>" moves relations and he answers, "Address the protests"
             is the address order, "Call out <gang>" provokes them. A big
             post is a headline on NEWS ONE ("President declares war on Kesh
             in a post"): every post and call goes out on the presidency bus
             as "social-post" / "phone-call" with a text field.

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
     conv, ringing, answer, decline, ring, feed, postOptions, post, unread,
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
  let SEQ = 0;
  function pick(list, salt) { return list.length ? list[(strHash(String(salt)) + SEQ) % list.length] : null; }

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
    if (!p || !p.press) return { ok: false, why: "Nobody is answering." };
    try { return p.press(key, opts) || { ok: false, why: "" }; } catch (e) { return { ok: false, why: "It didn't go through." }; }
  }
  // A STRIKE IS AIMED BY YOU: the war room's target board (CBZ.warroom.pick)
  // opens over the call, and the order goes once a spot is chosen; the
  // answer comes back down the line
  function strike(key) {
    const Wr = W();
    if (!Wr || !Wr.pick) return press(key);
    const r = Wr.pick(key, { onPick: function (tg) { speak(said(press(key, { target: tg }))); } });
    return r && r.ok ? { ok: true, line: "Show me where." } : r;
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
  function crew() { try { return CBZ.cityPlayerGangMembers ? (CBZ.cityPlayerGangMembers() || []) : []; } catch (e) { return []; } }

  /* ========================================================================
     MESSAGES: the city's one text sink (was city/phone.js's)
     ======================================================================== */
  const CONTROL_COPY_RE = /\[[A-Za-z0-9/\- ]{1,8}\]|\b(?:press|click|hold|tap)\b|\bLMB\b|\bRMB\b|Shift\+|\bWASD\b/i;
  const META_COPY_RE = /\b(?:NPC|HUD|UI|reticle|crosshair|respawn(?:ing)?|game over|tutorial|keybind|hotbar|controller|keyboard|mouse|frame ?rate|FPS|first[- ]person|third[- ]person)\b/i;
  const notices = [];            // every accepted notice (tests read CBZ.cityPhoneNews)
  const UNREAD = { news: 0, calls: 0, social: 0 };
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
  const LOG = [];
  let LOG_SEQ = 0;
  function hourNow() { try { const h = CBZ.citySunHour ? +CBZ.citySunHour() : NaN; return isFinite(h) ? h : null; } catch (e) { return null; } }
  function logEntry(dir, who, text) {
    const last = LOG[LOG.length - 1];
    if (last && last.dir === dir && last.name === who.name && last.text === clean(text || "") && CLOCK - last.t < 5) { last.t = CLOCK; return last; }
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
    const hh = Math.floor(e.hr) % 24, mm = Math.floor((e.hr - Math.floor(e.hr)) * 60);
    return hh + ":" + (mm < 10 ? "0" : "") + mm;
  }
  CBZ.cityPhoneNotify = function (payload) {
    if (typeof payload === "string") payload = { text: payload };
    payload = payload || {};
    const text = clean(payload.text != null ? payload.text : (payload.body != null ? payload.body : ""));
    if (!text || CONTROL_COPY_RE.test(text) || META_COPY_RE.test(text)) return null;
    if (typeof CBZ.cityPhoneWorthy === "function" && !CBZ.cityPhoneWorthy(text, payload, false)) return null;
    const app = String(payload.app || "messages").toLowerCase();
    const from = sender(payload.from, app);
    const item = { app: app, from: from, text: text, t: CLOCK };
    notices.push(item);
    if (notices.length > 40) notices.shift();
    if (app === "news") {
      // the City Desk's news is NEWS ONE's (city/newsroom.js); tv:false opts out
      if (payload.tv !== false && CBZ.news && CBZ.news.wire) { try { CBZ.news.wire(text, from); } catch (e) {} }
    } else if (from) addRecent(from, text);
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
      out.push({ h: clean(s.h), sub: clean(s.sub || ""), cat: s.cat || "", breaking: s.kind === "breaking", t: s.t });
    }
    if (!out.length) {
      for (let i = notices.length - 1; i >= 0; i--) if (notices[i].app === "news") out.push({ h: notices[i].text, sub: "", cat: "", breaking: false });
    }
    return out;
  }
  function newsCount() { const N = CBZ.news; try { return N && N.audit ? (N.audit().pushed | 0) : 0; } catch (e) { return 0; } }

  /* ========================================================================
     HOLLER: the social feed
     ======================================================================== */
  const feed = [];
  const CITIZENS = [];
  function citizen(i) {
    if (!CITIZENS.length) {
      let rng = null;
      if (CBZ.seedStream) { try { rng = CBZ.seedStream("phone:holler"); } catch (e) { rng = null; } }
      if (!rng) { let x = 0x7a11; rng = function () { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
      const F = ["Dana", "Marco", "Keisha", "Tomas", "Priya", "Jake", "Lucia", "Andre", "Mei", "Sam", "Rosa", "Eli"];
      const L = ["Reyes", "Novak", "Grant", "Okafor", "Lind", "Haas", "Moreno", "Clarke", "Duarte", "Sato", "Kale", "Brooks"];
      for (let k = 0; k < 12; k++) {
        let n = null;
        if (CBZ.cityMintName) { try { n = CBZ.cityMintName(rng, rng() < 0.5 ? "f" : "m"); } catch (e) { n = null; } }
        if (!n) n = F[(rng() * F.length) | 0] + " " + L[(rng() * L.length) | 0];
        const p = String(n).split(/\s+/);
        CITIZENS.push({ name: n, handle: "@" + (p[0][0] + (p[p.length - 1] || "")).toLowerCase().replace(/[^a-z0-9]/g, "") + (k * 7 + 3), kind: "citizen" });
      }
    }
    return CITIZENS[Math.abs(i | 0) % CITIZENS.length];
  }
  const PRESS = { name: "News One", handle: "@newsone", kind: "press" };
  function leaderAuthor(cid) {
    const L = leaderOf(cid);
    if (!L) return null;
    return { name: L.display, handle: "@" + shortName(cid).toLowerCase().replace(/[^a-z]/g, "") + "gov", kind: "leader", cid: cid };
  }
  function gangAuthor(gn) { return { name: gn.name, handle: "@" + String(gn.name || "crew").toLowerCase().replace(/[^a-z0-9]/g, ""), kind: "gang", gid: gn.id }; }
  function youAuthor() {
    if (isPresident()) return { name: "President " + surname(playerName()), handle: "@president", kind: "you" };
    const n = playerName();
    return { name: n, handle: "@" + String(n).toLowerCase().replace(/[^a-z0-9]/g, ""), kind: "you" };
  }
  function addPost(author, text, opts) {
    text = clean(text);
    if (!author || !text) return null;
    for (let i = feed.length - 1; i >= 0 && i >= feed.length - 10; i--) {
      if (feed[i].text === text && CLOCK - feed[i].t < 30) return null;
    }
    SEQ++;
    const p = { id: "h" + SEQ, name: author.name, handle: author.handle, kind: author.kind, text: text, t: CLOCK, day: day(), reply: !!(opts && opts.reply) };
    feed.push(p);
    if (feed.length > 40) feed.shift();
    if (author.kind !== "you") UNREAD.social++;
    return p;
  }
  // a post that lands a few seconds later (a reply, a leader answering)
  const LATER = [];
  function later(secs, fn) { LATER.push({ at: CLOCK + secs, fn: fn }); }

  // ---- the world posts about what happened ----
  function onBus(evt, d) {
    d = d || {};
    const me = us();
    const c = function (k) { return citizen(strHash(evt) + k + SEQ); };
    // ANY MOMENT MAY CARRY ITS OWN POSTS: [{kind:"press"|"citizen"|"leader", name?, text, cid?}].
    // The mob, the address and the transfer of power say what people would
    // post; this is the one place they land, a breath apart.
    if (Array.isArray(d.holler)) {
      for (let k = 0; k < d.holler.length && k < 6; k++) {
        const hp = d.holler[k];
        if (!hp || !hp.text) continue;
        const au = hp.kind === "press" ? PRESS : hp.kind === "leader" && hp.cid ? (leaderAuthor(hp.cid) || PRESS)
          : hp.name ? { name: hp.name, handle: "@" + String(hp.name).toLowerCase().replace(/[^a-z0-9]/g, ""), kind: "citizen" } : c(20 + k);
        if (k === 0) addPost(au, hp.text);
        else later(1.5 + k * 1.8, function () { addPost(au, hp.text); });
      }
    }
    switch (evt) {
      case "war-declared": {
        const a = d.attackerName ? shortName(d.attacker) : null, b = d.defenderName ? shortName(d.defender) : null;
        if (!a || !b) return;
        addPost(PRESS, a + " declares war on " + b + ".");
        if (d.byPlayer) {
          addPost(c(1), pick(["Not in my name.", "About time somebody stood up to them.", "My brother ships out tomorrow."], evt + b));
          const la = leaderAuthor(d.defender);
          if (la) later(4, function () { addPost(la, a + " will regret this.", { reply: true }); });
        } else if (d.defender === me) {
          addPost(c(2), pick(["They attacked us. Stay inside tonight.", "Sirens all over the city."], evt + a));
        }
        return;
      }
      case "war-ended":
        if (d.winnerName && d.loserName) addPost(PRESS, "The war between " + shortName(d.winner) + " and " + shortName(d.loser) + " is over.");
        addPost(c(1), "Thank God it's over.");
        return;
      case "airstrike":
        if (d.label) {
          addPost(PRESS, "Airstrike on " + d.label + ".");
          addPost(c(3), pick(["Heard the jets over " + d.label + ". My windows shook.", "Smoke over " + d.label + ". Is everyone ok?"], d.label));
        }
        return;
      case "nuke": {
        const where = d.label ? " near " + d.label : "";
        addPost(PRESS, "Nuclear blast" + where + ".");
        addPost(c(4), "Is this it?");
        const others = foreignCountries().filter(function (x) { return x.id !== d.attacker && x.id !== d.nation; });
        const o = others.length ? leaderAuthor(others[SEQ % others.length].id) : null;
        if (o && d.attackerName) later(5, function () { addPost(o, shortName(d.attacker) + " crossed a line nobody crosses.", { reply: true }); });
        return;
      }
      case "dissent": {
        const nm = String(d.name || "");
        if (nm === "unrest") addPost(c(5), pick(["Everyone I know is out on the street tonight.", "Prices up, wages down, and he gives speeches."], nm));
        else if (nm === "movement") {
          if (d.leader) addPost({ name: d.leader, handle: "@" + String(d.leader).toLowerCase().replace(/[^a-z]/g, ""), kind: "citizen" }, "We march tomorrow. Bring your neighbors.");
          addPost(c(6), "Thousands at the rally. This is real.");
        } else if (nm === "army") addPost(PRESS, "Sources say senior officers met last night without the President.");
        else if (nm === "coup-armed") { addPost(c(7), "Tanks on the ring road. What is going on?"); addPost(PRESS, d.headline || "Troops on the move."); }
        else if (nm === "coup") { addPost(PRESS, d.headline || "The army has taken power."); addPost(c(8), "Stay home. Soldiers everywhere."); }
        else if (nm === "coup-failed") addPost(PRESS, "Coup attempt crushed. The plotters are under arrest.");
        else if (nm === "coup-split") addPost(PRESS, "The army has split. Fighting reported.");
        else if (nm === "calm") addPost(c(10), "Quiet night for once.");
        return;
      }
      case "protest":
        if (d.phase === "start") addPost(c(11), d.groupName ? "The " + d.groupName.toLowerCase() + " are at the Mansion gate. It's packed." : "At the Mansion gate. It's packed.");
        return;
      // the President's people (city/president_staff.js)
      case "dismissal":
        if (d.headline) addPost(PRESS, d.headline + ".");
        addPost(c(9), d.role === "general" ? "He fired the General? Something is happening." : pick(["Another one gone.", "Who's left in there?"], evt + d.name));
        return;
      case "appointment":
        if (d.headline && d.ok === false) addPost(PRESS, d.headline + ".");
        return;
      case "former": {
        if (!d.name || !d.text) return;
        const who = { name: d.name, handle: "@" + String(d.name).toLowerCase().replace(/[^a-z]/g, ""), kind: "citizen" };
        addPost(who, d.text);
        if (d.kind === "leak" && d.headline) addPost(PRESS, d.headline + ".");
        return;
      }
      case "speech":
        if (+d.approvalDelta > 0.5) addPost(c(12), "Good speech. Didn't expect that.");
        else if (+d.approvalDelta < -0.5) addPost(c(12), "Same old lines.");
        return;
      case "impeach":
        addPost(PRESS, "Articles of impeachment filed against the President.");
        return;
      // THE ACT RECORD (city/politics.js): the groups that minded most say so
      // in their own voices; a Congress vote is a line from the press
      case "act": {
        const R0 = d.reactions || [];
        for (let i = 0; i < R0.length; i++) {
          const x = R0[i];
          if (!x || !x.text || !x.name) continue;
          later(1 + i * 2, function () { addPost({ name: x.name, handle: x.handle || ("@" + String(x.name).toLowerCase().replace(/[^a-z]/g, "")), kind: "citizen", group: x.group }, x.text); });
        }
        if (d.headline && d.news !== false) addPost(PRESS, d.headline + ".");
        return;
      }
      case "vote":
        if (d.headline) addPost(PRESS, d.headline + ".");
        return;
      default:
        return;
    }
  }
  function onCity(type, d) {
    const t = String(type || "").toLowerCase();
    d = d || {};
    if (/heist/.test(t) && (d.tier === "bank" || d.tier === "armored")) addPost(citizen(SEQ + 13), d.tier === "bank" ? "Somebody just hit the bank. Cops everywhere." : "Armored truck got cracked open on my street.");
    else if (/jail-escape|breakout/.test(t)) addPost(PRESS, "An inmate has broken out of jail.");
    else if (/quake/.test(t)) addPost(citizen(SEQ + 14), "Did everyone feel that?");
    else if (/tsunami/.test(t)) addPost(citizen(SEQ + 15), "Get to high ground. Now.");
  }

  // ---- what YOU can post (few, tied to the moment, and each one does it) ----
  function postOptions() {
    const out = [];
    const me = us();
    const Wr = W();
    if (me && Wr) {
      const foe = enemy();
      if (!foe) {
        let cw = null;
        try { cw = Wr.canWar ? Wr.canWar() : null; } catch (e) { cw = null; }
        if (cw && cw.ok) out.push({ id: "war:" + cw.foe, label: "Declare war on " + shortName(cw.foe) });
      } else {
        out.push({ id: "peace", label: "Offer " + shortName(foe) + " peace" });
      }
      // threaten the enemy, else whoever we get on with worst
      let tgt = foe, worst = Infinity;
      if (!tgt) foreignCountries().forEach(function (c) { const v = rel(me, c.id); if (v < worst) { worst = v; tgt = c.id; } });
      const L = tgt ? leaderOf(tgt) : null;
      if (L) out.push({ id: "threat:" + tgt, label: "Threaten " + L.display });
      if (dissentStage() >= 1) out.push({ id: "address", label: "Address the protests" });
    } else {
      // anyone: call out the crew whose blocks are nearest
      const P = CBZ.player;
      let best = null, bd = Infinity;
      gangs().forEach(function (gn) {
        const c = gn.center || (gn.turf && gn.turf[0]);
        if (!c || !P || !P.pos) { if (!best) best = gn; return; }
        const d = Math.hypot((c.x != null ? c.x : c.cx) - P.pos.x, (c.z != null ? c.z : c.cz) - P.pos.z);
        if (d < bd) { bd = d; best = gn; }
      });
      if (best) out.push({ id: "callout:" + best.id, label: "Call out " + best.name });
    }
    return out.slice(0, 3);
  }
  function post(id) {
    id = String(id || "");
    const me = us(), Wr = W();
    let r = { ok: false, why: "" }, text = "", headline = null, breaking = false;
    if (id.indexOf("war:") === 0 && me && Wr) {
      const foe = id.slice(4);
      r = Wr.war ? Wr.war({ foe: foe }) : r;
      if (r && r.ok) {
        text = "As of today we are at war with " + shortName(foe) + ". They chose this.";
        headline = "President declares war on " + shortName(foe) + " in a post"; breaking = true;
      }
    } else if (id === "peace" && me && Wr) {
      const foe = enemy();
      r = Wr.peace ? Wr.peace() : r;
      if (r && r.ok && foe) { text = "The war with " + shortName(foe) + " is over. Our people come home."; headline = "President ends the war with " + shortName(foe) + " in a post"; }
    } else if (id.indexOf("threat:") === 0 && me) {
      const cid = id.slice(7);
      const L = leaderOf(cid);
      if (!L || !CBZ.relations || !CBZ.relations.event) r = { ok: false, why: "Nobody to threaten." };
      else {
        // THE POST IS THE ACT (city/politics.js): a threat at a country
        const Po = CBZ.politics;
        let v;
        if (Po && Po.act && Po.owns && Po.owns(me)) { Po.act("threaten", { target: cid, by: "self", scale: 1.2 }); v = rel(me, cid); }
        else v = CBZ.relations.event(me, cid, "insult", 15);
        r = { ok: true };
        text = L.display + ", one more move against us and you will answer for it.";
        headline = "President threatens " + L.display + " in a post";
        const la = leaderAuthor(cid), ap = approvalOf(me);
        later(5, function () {
          if (v <= -85 && !enemy() && CBZ.polwar && CBZ.polwar.declareWar) {
            let w = null;
            try { w = CBZ.polwar.declareWar(cid, me, {}); } catch (e) { w = null; }
            if (w) { addPost(la, "So be it.", { reply: true }); return; }
          }
          addPost(la, ap < 40 ? "Big words from a man his own people want gone." : "We will see.", { reply: true });
        });
      }
    } else if (id === "address" && me) {
      r = CBZ.dissent ? CBZ.dissent.concede() : { ok: false, why: "" };
      if (r && r.ok) { text = "I hear you. Tonight I speak to the nation."; headline = "President promises to answer the protests"; }
    } else if (id.indexOf("callout:") === 0) {
      const gn = gangById(id.slice(8));
      if (!gn) r = { ok: false, why: "They're gone." };
      else {
        if (CBZ.cityGangProvoke) { try { CBZ.cityGangProvoke(gn.id, 0.6); } catch (e) {} }
        if (CBZ.cityGangAddStanding) { try { CBZ.cityGangAddStanding(gn.id, -10); } catch (e) {} }
        r = { ok: true };
        text = gn.name + ", stay off our blocks.";
        const ga = gangAuthor(gn);
        later(4, function () { addPost(ga, "Come find out.", { reply: true }); });
      }
    } else r = { ok: false, why: "" };
    if (!r || !r.ok) return { ok: false, why: clean((r && r.why) || "It didn't go out.") };
    const p = addPost(youAuthor(), text);
    emit("social-post", { text: text, by: youAuthor().name, option: id, headline: headline, breaking: breaking });
    return { ok: true, post: p, text: text, headline: headline };
  }
  function approvalOf(id) { const r = polGet(id); return r && r.approval != null ? +r.approval : 50; }

  /* ========================================================================
     CALLS
     ======================================================================== */
  function contacts() {
    const out = [];
    const me = us();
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
    if (crew().length) out.push({ id: "crew", name: (g.playerGang && g.playerGang.name) || "Crew", role: "Your crew", kind: "crew" });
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
    return { id: "come", label: label || "Come to my office", run: function () {
      const a = T.ask(id);
      if (a.verdict !== "price") return done(a);
      return { ok: false, pending: true, why: a.line, choices: [
        { id: "pay", label: a.price.label, run: function () { return done(T.pay(id)); } },
        { id: "nopay", label: "Forget it", run: function () { T.declined(id); return { ok: true, line: "Your choice." }; } },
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
    return { id: "deal", label: "Something for your people", run: function () { return Po.deal(HEAD_INST[role], { kind: "bribe", amount: 40000 }); } };
  }
  function staffPerson(role) {
    const PS = CBZ.presidentStaff;
    if (PS && PS.person) { try { return PS.person(role); } catch (e) { return null; } }
    const c = cabinet()[role];
    return c && !c.dead ? c : null;
  }
  // the one way to let somebody go by phone (city/president_staff.js)
  function resign(role) {
    return { id: "resign", label: "I need your resignation", run: function () {
      const PS = CBZ.presidentStaff;
      if (!PS || !PS.dismiss) return { ok: false, why: "Not over the phone." };
      return PS.dismiss(role, { via: "phone" });
    } };
  }
  // the answer on the line: his reply, or why it can't be done. An empty line
  // means the thing answers for itself (the pilot reads his own tasking back).
  function said(r, okLine) {
    if (r && r.ok) return r.line === "" ? "" : (r.line || okLine || "Done.");
    return (r && r.why) || "It can't be done.";
  }

  /* AN ORDER ABOUT SOMEBODY WHO IS NOT HERE, given to the head of a service
     (city/sentmen.js): a name, what you want done, and he decides. */
  function SM() { return CBZ.sentMen || null; }
  function orderBy(id) {
    const S = SM();
    if (!S || !us() || !S.heads()[id]) return null;
    if (S.out(id).some(function (o) { return o.state !== "back" && !o.result; })) return { id: "calloff", label: "Call them off", run: function () { return S.callOff(id) ? { ok: true, line: "I'm turning them around." } : { ok: false, why: "It's too late for that." }; } };
    const page = function (n) {
      const N = S.names(id), i = (n * 3) % Math.max(3, N.length);
      const ch = N.slice(i, i + 3).map(function (q) { return { id: "who:" + q.id, label: q.name + (q.title ? ", " + q.title : ""), run: function () { return what(q); } }; });
      if (N.length > 3) ch.push({ id: "more", label: "Somebody else", run: function () { return page(n + 1); } });
      return ch.length ? { ok: false, pending: true, why: "Who?", choices: ch } : { ok: false, why: "Who?" };
    };
    const what = function (q) {
      const o = q.gender === "f" ? "her" : "him", go = function (v) { return function () { const r = S.ask(id, q.id, v); return r.ok ? { ok: true, line: r.line } : { ok: false, why: r.line }; }; };
      return { ok: false, pending: true, why: "What do you want done?", choices: [{ id: "detain", label: "Bring " + o + " in", run: go("detain") }, { id: "kill", label: "Have " + o + " killed", run: go("kill") }, { id: "no", label: "Never mind", run: function () { return { ok: true, line: "I didn't hear a name." }; } }] };
    };
    return { id: "name", label: "There's a name", run: function () { return page(0); } };
  }
  // ...and you can ring the man himself while they are on the road
  function warnHim(id) {
    const S = SM(), o = S && S.out().filter(function (q) { return q.pid === id && q.state !== "back" && !q.result && !q.warned; })[0];
    return o ? { id: "warn", label: "They're coming for you", run: function () { S.warn(id); return { ok: true, line: "Who is? ... I'm leaving." }; } } : null;
  }

  // what a person says when you ring him, and what you can say back; to a
  // President, the first thing he can say is "Come to my office"
  function script(id) {
    const s = scriptOf(id), sm = summon(id, id.indexOf("leader:") === 0 ? "Send me your ambassador" : null);
    const L = [warnHim(id), sm, orderBy(id)].filter(Boolean).concat(s.choices || []);
    // five fit under a thumb (city/phone.js drawCall): the quiet word makes room
    // first, and the last one (letting him go) stays
    while (L.length > 5) { let i = L.findIndex(function (c) { return c.id === "deal"; }); if (i < 0) i = L.length - 2; L.splice(i, 1); }
    s.choices = L;
    return s;
  }
  function scriptOf(id) {
    for (const B of CBZ.phoneBook || []) { let s = null; try { s = B.script(id); } catch (e) { s = null; } if (s) return s; }
    const me = us(), Wr = W(), st = dissentStage();
    if (id === "general" && me && Wr) {
      const foe = enemy();
      const ch = [];
      // the army is plotting: letting him go is the first thing on the line
      if (st >= 3) ch.push(resign("general"));
      if (foe) ch.push({ id: "strike", label: "Airstrike", run: function () { return strike("strike"); } });
      else {
        let cw = null;
        try { cw = Wr.canWar(); } catch (e) { cw = null; }
        if (cw && cw.ok) ch.push({ id: "war", label: "War on " + shortName(cw.foe), run: function () { return Wr.war({ foe: cw.foe }); } });
      }
      if (Wr.warheads && Wr.warheads() > 0) ch.push({ id: "nuke", label: "Nuke", run: function () { return strike("nuke"); } });
      if (st >= 1 && ch.length < 3) ch.push({ id: "streets", label: "Clear the streets", run: function () { return CBZ.dissent.crackdown(); } });
      const line = st >= 3 ? "Yes?" : foe ? shortName(foe) + " is still fighting. Orders?" : "Go ahead, sir.";
      const out = ch.slice(0, st >= 3 ? 3 : 2);
      const qw = quietWord("general");
      if (qw && out.length < 3) out.push(qw);
      if (st < 3) out.push(resign("general"));
      return { line: line, choices: out };
    }
    if (id === "chief" && me) {
      const ch = [{ id: "ride", label: "Send the car", run: ride }];
      if (st >= 3 || enemy()) ch.push({ id: "bunker", label: "Get me to the bunker", run: function () { return CBZ.dissent ? CBZ.dissent.bunker() : { ok: false, why: "" }; } });
      if (st >= 1) ch.push({ id: "address", label: "Address the nation", run: function () { return CBZ.dissent.concede(); } });
      const line = st >= 4 ? "Sir, we need to move you. Now." : st >= 2 ? "The opposition is organised now, sir." : "Sir?";
      return { line: line, choices: ch.slice(0, 2).concat([resign("chief")]) };
    }
    // THE VICE PRESIDENT says what he thinks, and takes work (president_staff.js)
    if (id === "vp" && me) {
      const PS = CBZ.presidentStaff;
      const job = function (k, label) { return { id: "vp-" + k, label: label, run: function () { const r = PS.vpTask(k); return r && r.ok ? { ok: true, line: r.line } : { ok: false, why: (r && r.line) || "Not today." }; } }; };
      const ch = PS && PS.vpTask ? [job("speak", "Speak for me"), job("hill", "Work Congress")] : [];
      // HE RINGS THEM for you: three names of the hour, not the list of thirty (city/president_rings.js)
      const RG = CBZ.presidentRings, T3 = Meet();
      if (RG && T3) ch.unshift({ id: "getme", label: "Get me somebody", run: function () {
        const L = RG.three(); if (!L.length) return { ok: false, why: "There is nobody left to ask today." };
        return { ok: false, pending: true, why: "Who do you want? They can say no.", choices: L.map(function (P) { return { id: "get:" + P.id, label: RG.label(P), run: function () {
          const o = summon(P.id), r = o ? o.run() : null; if (!r) return { ok: false, why: "Nobody picks up." };
          const said = (r.line || r.why || ""), q = said ? "\"" + said + "\" " : "";
          if (r.pending) return Object.assign(r, { why: q + "What do I say?" });
          return { ok: r.ok, line: q + RG.relay(P, { verdict: r.meeting }), why: q + RG.relay(P, { verdict: r.meeting }) };
        } }; }) };
      } });
      if (st >= 1 && ch.length) ch.push(job("street", "Calm the street"));
      return { line: (PS && PS.vpOpinion && PS.vpOpinion()) || "Yes?", choices: ch.concat([resign("vp")]) };
    }
    // a senator, a governor, an owner, the reporter: he picks up
    if (me && /^(sen:|gov:|biz:|rival$|reporter$)/.test(id)) {
      const T = Meet(), l = T && T._like ? T._like(id) : 50;
      return { line: l == null ? "" : l < 30 ? "What do you want?" : l < 55 ? "This is a surprise." : "Good to hear from you.", choices: [] };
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
      const line = atWar ? "You have some nerve calling me." : v <= -40 ? "What do you want?" : v >= 30 ? "Good to hear from you, friend." : "I'm listening.";
      const ch = [{ id: "threaten", label: "Threaten", run: function () { return threaten(cid); } }];
      if (atWar) ch.push({ id: "peace", label: "Make peace", run: function () { const r = Wr.peace(); return r && r.ok ? { ok: true, line: "Fine. It's over." } : r; } });
      else ch.push({ id: "deal", label: "Offer a deal", run: function () { return deal(cid); } });
      // HE HIMSELF, at your house, at seven (city/statevisit.js); he can say no
      const SV = CBZ.stateVisit, pl = SV && SV.plan();
      if (pl && pl.cid === cid) return { line: "We see each other at seven.", choices: ch.slice(0, 1) };
      if (SV && SV.canAsk(cid)) ch.unshift({ id: "come", label: "Come to my house", run: function () { const r = SV.invite(cid); return r.ok ? { ok: true, line: r.line } : { ok: false, why: r.why }; } });
      return { line: line, choices: ch };
    }
    if (id.indexOf("gang:") === 0) {
      const gid = id.slice(5);
      let s = 0;
      try { s = CBZ.cityGangStanding ? CBZ.cityGangStanding(gid) : 0; } catch (e) { s = 0; }
      const line = s <= -40 ? "You got a death wish calling me?" : s >= 30 ? "What's up." : "Who is this?";
      return { line: line, choices: [
        { id: "truce", label: "Truce", run: function () {
          let cur = 0; try { cur = CBZ.cityGangStanding(gid); } catch (e) {}
          if (cur <= -60) return { ok: false, why: "Too late for that." };
          if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gid, 15);
          return { ok: true, line: "Fine. Stay off our blocks." };
        } },
        { id: "threaten", label: "Threaten", run: function () {
          if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(gid, 0.6);
          if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gid, -15);
          return { ok: true, line: "You just made a mistake." };
        } },
      ] };
    }
    if (id === "crew") {
      // the order goes to every man of the gang and each decides
      // (playergang.js cityPlayerGangOrder -> systems/command.js); the voice on the
      // line is the answer most of them gave
      const order = function (k, line) { return function () {
        if (!CBZ.cityPlayerGangOrder) return { ok: false, why: "Nobody picked up." };
        let r = null;
        try { r = CBZ.cityPlayerGangOrder(k); } catch (e) { r = null; }
        if (r && r.ok) return { ok: true, line: r.refused ? "Some of us." : line };
        const a = r && r.answer;
        return { ok: false, why: a === "hesitate" ? "You sure about that?" : a === "refuse" || a === "turn" ? "No." : "Can't." };
      }; };
      return { line: "Yeah, boss?", choices: [
        { id: "follow", label: "Come to me", run: order("follow", "On our way.") },
        { id: "home", label: "Go home", run: order("home", "Heading back.") },
      ] };
    }
    if (id.indexOf("met:") === 0) {
      const cid = id.slice(4), D = CBZ.cityDialogue;
      let c = null;
      try { const l = D && D.contacts ? D.contacts() : []; for (let i = 0; i < l.length; i++) if (l[i].id === cid) c = l[i]; } catch (e) { c = null; }
      if (!c || !c.pending) return { line: "Hey. Nothing for you right now.", choices: [] };
      return metOffer(c);
    }
    if (id === "assistant" && CBZ.cityAssistant) return CBZ.cityAssistant.script();
    if (id === "jet") return { line: "Hangar.", choices: [{ id: "strike", label: "Airstrike", run: function () { return CBZ.cityCallAirstrike && CBZ.cityCallAirstrike() ? { ok: true, line: "" } : { ok: false, why: "Jet can't go right now." }; } }] };
    if (id === "dispatch") {
      const G = CBZ.cityGig;
      let act = null;
      try { act = G && G.active ? G.active() : null; } catch (e) { act = null; }
      if (act) return { line: "You're already on a job.", choices: [{ id: "drop", label: "Drop it", run: function () { try { G.fail("dropped"); } catch (e) {} return { ok: true, line: "Your call." }; } }] };
      const job = function (kind) { return function () {
        let l = [];
        try { l = G.offer(kind) || []; } catch (e) { l = []; }
        if (!l.length) return { ok: false, why: "Nothing on the board." };
        let ok = false;
        try { ok = G.accept(l[0]); } catch (e) { ok = false; }
        return ok ? { ok: true, line: "It's yours. Pickup's marked." } : { ok: false, why: "Somebody took it." };
      }; };
      return { line: "Dispatch.", choices: [
        { id: "delivery", label: "Delivery", run: job("delivery") },
        { id: "taxi", label: "Rideshare", run: job("taxi") },
        { id: "smuggle", label: "Smuggle run", run: job("smuggle") },
      ] };
    }
    return { line: "", choices: [] };
  }
  function metOffer(c) {
    const p = c.pending, D = CBZ.cityDialogue;
    const line = p.kind === "job" ? "Got work. " + clean(p.title || "A job") + ", " + money(p.pay) + "." : "Meet me at " + clean(p.place || "the spot") + ".";
    const ans = function (yes, l) { return function () { let ok = false; try { ok = D.phoneAnswer(c.id, yes); } catch (e) { ok = false; } return ok ? { ok: true, line: l } : { ok: false, why: "Forget it then." }; }; };
    return { line: line, choices: [
      { id: "yes", label: p.kind === "job" ? "I'm in" : "I'll be there", run: ans(true, "Good.") },
      { id: "no", label: p.kind === "job" ? "Not my thing" : "Can't make it", run: ans(false, "Your loss.") },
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
    if (!me || !CBZ.relations || !CBZ.relations.event) return { ok: false, why: "The line is dead." };
    const v = CBZ.relations.event(me, cid, "insult", 15);
    const L = leaderOf(cid);
    emit("phone-call", { text: "President threatens " + (L ? L.display : shortName(cid)) + " by phone", with: cid, headline: "President threatens " + (L ? L.display : shortName(cid)) + " by phone" });
    if (v <= -85 && !enemy() && CBZ.polwar && CBZ.polwar.declareWar) {
      let w = null;
      try { w = CBZ.polwar.declareWar(cid, me, {}); } catch (e) { w = null; }
      if (w) return { ok: true, line: "Then we settle it with guns." };
    }
    return { ok: true, line: v <= -60 ? "You'll regret saying that." : "That's beneath you." };
  }
  const DEAL_COST = 20000;
  function deal(cid) {
    const me = us(), rec = polGet(me);
    if (!rec || !CBZ.relations || !CBZ.relations.event) return { ok: false, why: "The line is dead." };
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
    if (!id || id.indexOf("desk:") === 0 || id.indexOf("met:") === 0 || !choices || !choices.length) return;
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
      id: CONV.id, name: CONV.name, role: CONV.role, line: CONV.line, incoming: !!CONV.incoming, state: CONV.state,
      reply: CONV.reply || "", since: CLOCK - CONV.t0,
      choices: CONV.state === "talk" ? CONV.choices.map(function (c) { return { id: c.id, label: c.label }; }) : [],
    };
  }
  function startConv(o) {
    CONV = { id: o.id, name: clean(o.name), role: clean(o.role || ""), line: clean(o.line), choices: o.choices || [], incoming: !!o.incoming,
      state: "talk", t0: CLOCK, reply: "", onDrop: o.onDrop || null, matter: !!o.matter };
    if (!CONV.choices.length) { CONV.state = "done"; CONV.endAt = CLOCK + END_HOLD + (o.incoming ? 1 : 0); }
    speak(CONV.line);
    return publicConv();
  }
  // a call you return marks that person's missed calls as answered
  function returned(id) {
    for (let i = 0; i < LOG.length; i++) if (LOG[i].dir === "missed" && LOG[i].id === id) LOG[i].returned = true;
  }
  /* RING SOMEBODY. id is a contact, or a number from the log (who carries
     the name and title the log kept, so a caller who is not in Contacts,
     an ambassador, the desk, still picks up). If he called you about
     something and it still stands, that is what he says; if it is gone,
     he says so and you get his usual verbs. */
  function dial(id, who) {
    if (CONV && CONV.state === "talk") return publicConv();
    if (!id) return null;
    const c = contactById(id) || (who && who.alt ? contactById(who.alt) : null);
    const name = (who && who.name) || (c && c.name), role = (who && who.role) || (c && c.role) || "";
    if (!name) return null;
    let line = null, choices = [], onDrop = null, matter = false;
    if (id.indexOf("desk:") === 0) {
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
    if (line == null) {
      const s = script((c && c.id) || id);
      line = (who && who.missed) ? handled() : s.line;
      choices = s.choices || [];
    }
    returned(id);
    logEntry("out", { id: id, alt: who && who.alt, name: name, role: role });
    return startConv({ id: id, name: name, role: role, line: line, choices: choices, onDrop: onDrop, matter: matter });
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
    if (!ch) return null;
    let r = null;
    try { r = ch.run ? ch.run() : { ok: true }; } catch (e) { r = { ok: false, why: "The line went dead." }; }
    const line = clean(said(r));
    // he said "Sir?": the line stays open on the same question
    // (and a man who wants something first puts two new answers under it)
    if (r && r.pending) { CONV.reply = line; if (r.choices) { CONV.choices = r.choices; CONV.line = line; } speak(line); return { ok: false, line: line, result: r, pending: true }; }
    CONV.state = "done"; CONV.reply = line; CONV.endAt = CLOCK + END_HOLD; CONV.result = r; CONV.onDrop = null;
    speak(line);
    emit("phone-call", { text: "Call with " + CONV.name + ": " + ch.label, with: CONV.id, choice: choiceId, ok: !!(r && r.ok) });
    return { ok: !!(r && r.ok), line: line, result: r };
  }
  // hanging up before you answered him: what he wanted still stands
  function hangup() {
    if (!CONV) return false;
    if (CONV.state === "talk") {
      if (CONV.onDrop) { try { CONV.onDrop(); } catch (e) {} }
      else if (CONV.matter) keepPending(CONV.id, CONV.line, CONV.choices);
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
      voicemail: clean(def.voicemail || ""), choices: def.choices || [], onMissed: def.onMissed || null, born: CLOCK };
    QUEUE.push(r);
    return r;
  }
  function ringing() { return RINGING ? { name: RINGING.name, role: RINGING.role, since: CLOCK - RINGING.t } : null; }
  function answer() {
    if (!RINGING) return null;
    const r = RINGING;
    RINGING = null; lastRingEnd = CLOCK;
    delete PENDING[r.id];
    returned(r.id);
    logEntry("in", r);
    return startConv({ id: r.id, name: r.name, role: r.role, line: r.line, choices: r.choices, incoming: true, onDrop: r.onMissed, matter: true });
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
    return logEntry("missed", r, r.voicemail || voicemail(r.line));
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
      if (d.name === "movement") staffCall("chief", "There's a march tomorrow. Thousands. Say something to them.", [
        { id: "address", label: "Address them", run: function () { return D.concede(); } },
        { id: "streets", label: "Clear the streets", run: command("chief", "kill", STREET, function () { return D.crackdown(); }) },
      ], "dissent:movement:" + day(), "Call me. It's the march.");
      else if (d.name === "army") staffCall("chief", "Officers met last night without you. The General was there.", [
        { id: "relieve", label: "Relieve him", run: function () { return D.purge(); } },
        { id: "leave", label: "Leave it", run: function () { return { ok: true, line: "I hope you're right." }; } },
      ], "dissent:army:" + day(), "Call me. It's the General.");
      // a General you put in yourself warns you; the one who was at the meeting does not
      else if (d.name === "coup-armed" && day() - (D.status().purgedDay | 0) < 10) staffCall("general", "Units are moving on the capital without my orders. Get to the bunker.", [
        { id: "bunker", label: "Bunker", run: function () { return D.bunker(); } },
        { id: "stay", label: "Hold them", run: function () { return { ok: true, line: "I'll try. Some of them won't listen." }; } },
      ], "dissent:coup:" + day(), "Call me. Troops are moving.");
      else if (d.name === "coup-armed") staffCall("chief", "Troops are moving on the capital. We have to go.", [
        { id: "bunker", label: "Bunker", run: function () { return D.bunker(); } },
        { id: "stay", label: "I stay", run: function () { return { ok: true, line: "Then God help us." }; } },
      ], "dissent:coup:" + day(), "Call me. Troops are moving.");
    } else if (evt === "war-declared" && d.defender === me && !d.byPlayer) {
      staffCall("general", "They hit first. I need orders.", [
        { id: "strike", label: "Hit back", run: command("general", "kill", null, function () { return strike("strike"); }) },
        { id: "hold", label: "Hold", run: function () { return { ok: true, line: "Holding." }; } },
      ], "war:" + (d.warId || d.attacker), "Call me. It's " + shortName(d.attacker) + ".");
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
      ring({ key: "threat:" + cid + ":" + day(), id: "leader:" + cid, name: L.display, role: countryName(cid), voicemail: "This is your last warning.", line: "Pull your forces back. This is your last warning.", choices: [
        { id: "backoff", label: "Back off", run: function () { if (CBZ.relations && CBZ.relations.event) CBZ.relations.event(me, cid, "trade", 8); return { ok: true, line: "Wise." }; } },
        { id: "makeme", label: "Make me", run: function () { return threaten(cid); } },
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

  let hookedBus = false, hookedCity = false;
  function hook() {
    const p = Pres();
    if (!hookedBus && p && p.on) {
      hookedBus = true;
      try { p.on("*", function (payload, evt) { try { onBus(String(evt || ""), payload); onBusCalls(String(evt || ""), payload); } catch (e) {} }); } catch (e) {}
    }
    if (!hookedCity && typeof CBZ.onCityEvent === "function") {
      hookedCity = true;
      try { CBZ.onCityEvent(function (type, data) { try { onCity(type, data); } catch (e) {} }); } catch (e) {}
    }
  }

  let slow = 0, threatAcc = 0;
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0));
    CLOCK += dt;
    for (let i = LATER.length - 1; i >= 0; i--) if (CLOCK >= LATER[i].at) { const f = LATER[i].fn; LATER.splice(i, 1); try { f(); } catch (e) {} }
    // the conversation ends a beat after the last word
    if (CONV && CONV.state === "done" && CONV.endAt != null && CLOCK >= CONV.endAt) CONV = null;
    // ringing: one at a time, a gap between, unanswered = missed
    if (RINGING && CLOCK - RINGING.t > RING_SECS) decline();
    // a call queued by someone who has since left his post never rings
    const gone = function (r) { return !!r && STAFF.some(function (s) { return s.id === r.id; }) && !staffPerson(r.id); };
    if (gone(RINGING)) { RINGING = null; lastRingEnd = CLOCK; }
    while (QUEUE.length && gone(QUEUE[0])) QUEUE.shift();
    if (!RINGING && QUEUE.length && !(CONV && CONV.state === "talk") && CLOCK - lastRingEnd > RING_GAP) {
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
  function zillowPhotoPaths(id, badge) {
    return {
      photo: "assets/catalog/homes/" + catalogSlug(id) + ".jpg",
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
    const price = (Z.buyPriceOf ? Z.buyPriceOf(rec) : rec.baseValue) | 0;
    const canB = !!(Z.canBuy && Z.canBuy(rec));
    const canF = !!(Z.canFinance && Z.canFinance(rec));
    const fq = canF && Z.financeQuote ? Z.financeQuote(rec) : null;
    const plot = owned && PL && PL.ofLot ? PL.ofLot(lot) : null;
    const isLand = rec.category === "land" || !!lot.isLandParcel || rec.kind === "park";
    // A Frontier survey lot (frontier/life.js) carries its own buildings: once
    // its cabin or tower stands, it is no longer bare ground for a hangar.
    const survey = lot.survey || null, raised = survey && survey.building;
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
    const isHome = !!(g.cityHome && g.cityHome.lot === lot);
    const zlId = "zl:" + rec.id;
    const zlPhotos = zillowPhotoPaths(zlId, badge);
    // to let by the week, or let to you (city/landlady.js)
    const week = badge === "HOME" && Z.rentEstimateForLot ? Z.rentEstimateForLot(lot) : null, lease = badge === "HOME" && Z.leaseOf ? Z.leaseOf(lot) : null;
    const cleanAddr = String(rec.address || "").replace(/,\s*$/, "").trim();
    const rawName = String(rec.name || "").trim();
    const isGenericHomeName = !rawName || /^(house|home|apartments?|residence|island tower)\b/i.test(rawName);
    const storeys = rec.storeys || 1;
    const sqft = rec.sqft || Math.round((lotW * lotD * storeys * (badge === "HOME" ? 7.2 : 10.76)) / 50) * 50;
    const beds = badge === "HOME" ? (rec.beds || Math.max(1, Math.min(6, Math.round((lotW * lotD * storeys) / 145)))) : 0;
    const floorTag = badge === "HOME" ? homeFloorTag(lot) : "";

    // On real Zillow, residences ALWAYS headline with the street address (never "House"!)
    // and show clean Zillow specs (beds · sqft) beneath it.
    let displayName, displaySub;
    if (badge === "HOME") {
      displayName = cleanAddr || (isGenericHomeName ? ("Lot " + rec.id) : rawName);
      const specBits = [];
      if (!isGenericHomeName && rawName !== displayName) specBits.push(rawName);
      if (floorTag) specBits.push(floorTag);
      if (beds > 0) specBits.push(beds + " bd");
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
      subtitle: displaySub,
      badge: badge,
      category: isLand ? "land" : rec.category === "residence" ? "homes" : "biz",
      // A sequential parcel number is not an image identity across world seeds.
      photo: badge === "HOME" || lot.outskirtsId ? null : zlPhotos.photo,
      photoFallback: badge === "HOME" || lot.outskirtsId ? null : zlPhotos.photoFallback,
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
      beds: beds,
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
      // what the deed itself offers (an owned Frontier survey lot: its cabin,
      // apartments and skyscraper): [{label, run() -> {ok, msg}}]
      actions: owned && survey && CBZ.frontier && CBZ.frontier.deedActions ? CBZ.frontier.deedActions(survey) : null,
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
      if (CBZ.city && CBZ.city.big) CBZ.city.big("ACQUIRED SPIRE DECK HANGAR");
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
        sub: (c.maker || "Street") + " · " + (c.body || "sedan"),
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
      const mp = carvanaPhotoPaths(m.id, "armor", "military");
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
      if (CBZ.city && CBZ.city.big) CBZ.city.big("DELIVERED TO " + pName.toUpperCase());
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
        const isLand = rec.category === "land" || !!rec.lot.isLandParcel || rec.kind === "park";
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
        out.push({ n: e.n, dir: e.dir, id: id, name: e.name, role: e.role, text: e.text, when: whenText(e), missed: e.dir === "missed" && !e.returned, callable: !!id });
      }
      return out;
    },
    missedCount: function () { let n = 0; for (let i = 0; i < LOG.length; i++) if (LOG[i].dir === "missed" && !LOG[i].returned) n++; return n; },
    callBack: callBack, missed: missed,
    pending: function (id) { const p = pendingFor(id); return p ? { line: p.line, choices: p.choices.map(function (c) { return c.label; }) } : null; },
    recents: function () { return LOG.filter(function (e) { return e.dir === "missed" || e.dir === "text"; }).reverse().map(function (e) { return { name: e.name, text: e.text, kind: e.dir }; }); },
    contacts: contacts,
    call: call, choose: choose, hangup: hangup, conv: publicConv,
    ring: ring, ringing: ringing, answer: answer, decline: decline,
    feed: function () { return feed.slice().reverse().map(function (p) { return Object.assign({ age: CLOCK - p.t }, p); }); },
    postOptions: postOptions, post: post,
    unread: function () { return { news: UNREAD.news, calls: UNREAD.calls, social: UNREAD.social, total: UNREAD.news + UNREAD.calls + UNREAD.social + (RINGING ? 1 : 0) }; },
    markRead: function (app) { if (app in UNREAD) UNREAD[app] = 0; },
    isPresident: isPresident,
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
    audit: function () { return { posts: feed.length, log: LOG.length, missed: LOG.filter(function (e) { return e.dir === "missed" && !e.returned; }).length, pending: Object.keys(PENDING).length, notices: notices.length, queue: QUEUE.length, ringing: !!RINGING, conv: CONV ? CONV.id : null, hooked: hookedBus }; },
    // tests
    _tick: tick, _hook: hook, _onBus: onBus,
  };
})();
