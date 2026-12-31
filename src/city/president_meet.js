/* ============================================================
   city/president_meet.js — CALL ANYONE TO YOUR OFFICE. THEY CAN SAY NO.

   OWNER (2026-12-21): "I want to see vice president, be able to call anyone
   to meet in my office and they can reject me."

   This file is WHO, WHETHER and WHAT IS SAID. It has no bodies and draws
   nothing: city/president_office.js walks the visitor in (the same path the
   office's own aides use), city/phone_apps.js puts the question on the
   phone, city/president_staff.js keeps the Vice President and the cabinet.

   WHO       people(): the Vice President, the cabinet and the press
             secretary, the leaders and a few members of Congress, the
             governors, your rival, the gang bosses, the owners of the big
             companies, a reporter, an envoy from each country, and the
             people you have met. Every one is a person who already exists in
             the world's own records; the reporter and the envoys are minted
             once, as real ledger people, and stay the same people.
   WHETHER   answerFor(id): read off the world at that moment, never a dice
             roll. What he thinks of you (his own record: a cabinet loyalty,
             his party's, his gang's standing, his country's relations), what
             you did to him before (kept him waiting, threatened him, broke a
             promise), whether he is afraid of not walking out again (who was
             taken away in this office lately), your numbers, a vote on
             removing you, a war, shooting at the gate, and how busy he is.
             Five answers: now, later (at an hour he names), only if you give
             him something, somebody else in his place, or no, with the real
             reason. A no from somebody the country knows can be a headline.
   THE TALK  you say what you want of him in your own words (read(v, text),
             city/sayline.js), with or without money; what HE asks has Accept
             and Reject under it. act(v, what) is what comes of it. Every outcome is one of the systems that already exist
             (city/politics.js acts, the treasury, relations, gang standing,
             the cabinet's nominations, city/custody.js for a man taken away).
   MEMORY    what happened in the room is remembered on the person, and what
             happened to ONE visitor is known to the rest.

   Saved with the presidency (CBZ.presidency.staff().meet).
   PUBLIC: CBZ.presidentMeet = { people, who, answerFor, ask, pay, visits,
     due, place, menu, read, words, act, talk, ended, memory, audit }.
   Check: node tools/president-meet-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.presidentMeet) return;
  const g = CBZ.game || (CBZ.game = {});

  // ---- reads ----------------------------------------------------------------
  function safe(fn, d) { try { const v = fn(); return v === undefined ? d : v; } catch (e) { return d; } }
  function Pz() { return CBZ.presidency || null; }
  function PS() { return CBZ.presidentStaff || null; }
  function Pol() { return CBZ.politics || null; }
  function seat() { const p = Pz(); return p && p.seat ? safe(function () { return p.seat(); }, null) : null; }
  function day() { return safe(function () { return CBZ.worldDay ? CBZ.worldDay() | 0 : 0; }, 0); }
  function hour() { return safe(function () { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; }, 12); }
  function nowT() { return safe(function () { return CBZ.dayTime ? +CBZ.dayTime() : 0; }, 0); }
  function daySecs() { return safe(function () { return CBZ.dayCycleSeconds ? +CBZ.dayCycleSeconds() : 2880; }, 2880) || 2880; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function surname(n) { const a = String(n || "").trim().split(/\s+/); return a[a.length - 1] || String(n || ""); }
  function hash(s) { s = String(s); let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function h01(s) { return (hash(s) % 10007) / 10007; }
  function sir() { const P = CBZ.player; return ((P && P.gender) || g.playerGender) === "f" ? "ma'am" : "sir"; }
  function pol() { const w = CBZ.cityWorldEnsure ? safe(function () { return CBZ.cityWorldEnsure(); }, null) : null; return (w && w.politics) || g.cityPolitics || null; }
  function identity(sid) {
    if (!sid || !CBZ.officials || !CBZ.officials.identityOf) return null;
    const i = safe(function () { return CBZ.officials.identityOf(sid); }, null);
    return i && i.name && i.name !== "Someone" ? i : null;
  }
  function polGet(id) { return safe(function () { return CBZ.polity.get(id); }, null); }
  function enemy() { return safe(function () { return CBZ.warroom && CBZ.warroom.enemy ? CBZ.warroom.enemy() : null; }, null); }
  function relation(cid) { const h = seat(); return h && CBZ.relations && CBZ.relations.get ? safe(function () { return +CBZ.relations.get(h.id, cid) || 0; }, 0) : 0; }
  function shortName(id) {
    const n = (polGet(id) || {}).name || id || "";
    return String(n).replace(/^(the\s+)?(republic|kingdom|federation|empire|state|commonwealth|union)\s+of\s+/i, "").replace(/\s+(federation|republic|kingdom|empire|union)$/i, "").trim() || String(n);
  }
  function gangOf(id) { const L = CBZ.cityGangs || []; for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i]; return null; }
  function emit(evt, d) { const p = Pz(); if (p && p.emit) safe(function () { p.emit(evt, d); }); }
  function news(verb, headline, sub) { emit("act", { verb: verb, headline: headline, sub: sub || "", news: true, breaking: false, reactions: [], day: day() }); }
  function feel(o) { const P = Pol(); if (P && P.event) safe(function () { P.event("meeting", o); }); }
  function money(n) { return "$" + Math.round(+n || 0).toLocaleString("en-US"); }

  // the state of things, as anybody in the country can read it
  function world() {
    const h = seat(), rec = (h && h.rec) || {}, p = pol() || {};
    const st = safe(function () { return Pz().status(); }, null) || {};
    const con = safe(function () { return Pol().congress(); }, null);
    const lock = safe(function () { return Pz().lockdown(); }, null);
    const storm = safe(function () { return !!(CBZ.presStorm && CBZ.presStorm.active()); }, false);
    const auth = /dictator|fascis|junta|monarch|communis/.test(String(rec.govType || ""));
    return {
      approval: Math.round(rec.approval != null ? +rec.approval : 50), scandal: +p.scandal || 0,
      treasury: +rec.treasury || 0, tax: rec.taxRate != null ? +rec.taxRate : 0.1,
      hour: hour(), day: day(), auth: auth, enemy: enemy(), held: st.beganDay != null ? day() - st.beganDay : 99,
      impeachIn: st.impeachDay != null ? Math.max(0, st.impeachDay - day()) : null,
      party: con ? con.presParty : null, congress: con,
      danger: !!(storm || safe(function () { return CBZ.presidentOffice.shut(); }, null) || (lock && lock.active) || (st.threat && st.threat.armed)),
      fear: safe(function () { return +Pol().fear() || 0; }, 0),
      stage: safe(function () { return CBZ.dissent.stage() | 0; }, 0),
      campaign: !!(st.election && st.election.campaigning),
    };
  }

  // ---- memory ---------------------------------------------------------------
  // { who: {id: {like, fear, owes, wrong, wrongDay, word, asked, no, job}},
  //   trap: [{day, w, how, name}], reporter, envoys: {cid: person}, due: [...] }
  function M() {
    const p = Pz(), s = p && p.staff ? safe(function () { return p.staff(); }, null) : null;
    const root = s || (g._presMeetStub || (g._presMeetStub = {}));
    const m = root.meet || (root.meet = {});
    m.who = m.who || {}; m.trap = m.trap || []; m.envoys = m.envoys || {}; m.due = m.due || [];
    return m;
  }
  function mem(id) { const m = M().who; return m[id] || (m[id] = { like: 0, fear: 0, owes: 0, wrong: null, wrongDay: -99, word: null, asked: -99, no: 0 }); }
  function wrong(id, what, like, fear) {
    const m = mem(id);
    m.like = clamp(m.like - (like || 0), -80, 60); m.fear = clamp(m.fear + (fear || 0), 0, 80);
    m.wrong = what; m.wrongDay = day();
  }
  // what happened to a visitor in this building is known to the next one
  // what the country knows you had done to somebody (city/known.js), as it weighs on one like him
  function deeds(P) { const K = CBZ.known; return (K && safe(function () { return K.weight(P); }, null)) || { w: 0, top: null }; }
  function trapped() { const d = day(); let w = 0; M().trap.forEach(function (t) { if (d - t.day <= 12) w += t.w * (1 - (d - t.day) / 16); }); return w; }
  function lastTrap() { const L = M().trap; return L.length ? L[L.length - 1] : null; }

  function mintPerson(key, gender, job) {
    const S = PS();
    if (S && S.mint) { const r = safe(function () { return S.mint("meet:" + key, gender, job); }, null); if (r) return r; }
    return null;
  }

  // ================================================================
  //  WHO
  // ================================================================
  const STAFF_TITLE = { vp: "Vice President", general: "General", chief: "Chief of Staff", bureau: "Bureau Director", police: "Police Commissioner", treasury: "Treasury Secretary",
    cia: "CIA Director", ss: "Secret Service Director", interior: "Interior Minister", press: "Press Secretary" };
  const STAFF = Object.keys(STAFF_TITLE);
  // Read already-issued appointments only. Asking the cabinet or Congress
  // to initialise here would mint people just by pointing at somebody.
  CBZ.officeTitle = function (p) {
    if (!p || p.dead || p.restraint || p._custody || p.detained || p.jailed || p.arrested) return null;
    if (Number.isInteger(p.frontierMayor)) {
      const i = p.frontierMayor, F = CBZ.frontier, t = F && F.towns && F.towns[i];
      if (!t || t.mayor !== p || p._stale) return null;
      const seat = F.townId && polGet(F.townId(i));
      if (seat && (seat.dissolved || (seat.office && seat.office.holder === "player"))) return null;
      const w = CBZ.cityWorldEnsure && CBZ.cityWorldEnsure(), r = w && w.realm && w.realm.r && w.realm.r[i];
      if (r && r.gov && p.name !== r.gov[0]) return null;
      return r && r.over != null ? "Governor" : "Mayor";
    }
    const office = CBZ.presidentOffice;
    if (office && office.isSecretary && office.isSecretary(p)) return "Secretary";
    const sid = p._sid || p._congress || p._bilFounder;
    const post = p._presOfficer || p._presStaff;
    if (!sid && !post && !p.isCompanyOwner) return null;
    const S = g.presWorld, staff = S && S.staff;
    if (S) {
      for (const role of STAFF) {
        const c = role === "press" ? staff && staff.press : S.cabinet && S.cabinet[role];
        if (!c || c.dead || c.vacant) continue;
        if (sid && c.sid ? sid === c.sid : role === post && p.name === c.name) return role === "vp" ? "VP" : STAFF_TITLE[role];
      }
      const congress = S.politics && S.politics.congress;
      if (sid && congress && congress.members) {
        const m = congress.members.find(function (r) { return r.sid === sid; });
        if (m) return m.status !== "sitting" ? null : m.chamber === "house" ? "Representative" : "Senator";
      }
      const envoys = staff && staff.meet && staff.meet.envoys;
      if (sid && p.nation && envoys && envoys[p.nation] && envoys[p.nation].sid === sid) {
        const r = polGet(p.nation);
        if (r && !r.dissolved) return "Ambassador";
      }
    }
    if (p._delegateRole && p._delegateOf) {
      const r = polGet(p._delegateOf), w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g;
      const d = w && w.stateDelegates && w.stateDelegates[p._delegateRole + ":" + p._delegateOf];
      if (d && d.sid === sid && r && !r.dissolved && r.office && d.holder === r.office.holder)
        return p._delegateRole === "minister" ? "Foreign Minister" : "Special Envoy";
      return null;
    }
    if (p.isCompanyOwner && CBZ.cityCompanies && CBZ.cityCompanies.coByOwnerPed) {
      const co = CBZ.cityCompanies.coByOwnerPed(p);
      if (co && co.owner === p) return "CEO";
    }
    if (!sid) return null;
    if (g.billionaires && g.billionaires.founders && g.billionaires.founders.some(function (f) { return f.sid === sid; })) return "CEO";
    const O = CBZ.officials, seat = O && O.officeOf && O.officeOf(sid);
    if (!seat || !seat.rec || seat.rec.dissolved || !O.titleFor) return null;
    if (seat.asDeputy && seat.rec.kind === "country") return "VP";
    const title = O.titleFor(seat.rec);
    return title && title !== "Official" ? (seat.asDeputy ? "Deputy " : "") + title : null;
  };
  function person(id, kind, name, title, o) {
    return Object.assign({ id: id, kind: kind, name: name, title: title || "", gender: "m", sid: null, org: null, notable: 0.6, from: "town" }, o || {});
  }
  function staffPerson(role) {
    const S = PS(), p = S && S.person ? safe(function () { return S.person(role); }, null) : null;
    return p ? person(role, role === "vp" ? "vp" : "staff", p.name, STAFF_TITLE[role], { gender: p.gender || "m", sid: p.sid || null, role: role, from: "house", notable: 0.8 }) : null;
  }
  function senators() {
    const con = safe(function () { return Pol().congress(); }, null);
    if (!con || !con.members) return [];
    const L = con.members.filter(function (m) { return m && m.status === "sitting" && m.name; });
    L.sort(function (a, b) { return (b.leader ? 1 : 0) - (a.leader ? 1 : 0); });
    return L.slice(0, 5).map(function (m) {
      const opp = m.leader && con.presParty && m.party !== con.presParty;
      const PN = { R: "Republican", D: "Democratic" };
      return person("sen:" + m.sid, "sen", m.name, m.leader ? (PN[m.party] || "") + " Leader" : "Senator", { sid: m.sid, gender: m.gender || (identity(m.sid) || {}).gender || "m",
        party: m.party, ideology: m.ideology || null, leader: !!m.leader, opposition: !!(con.presParty && m.party !== con.presParty), rival: opp, notable: m.leader ? 0.85 : 0.6 });
    });
  }
  function governors() {
    const h = seat();
    let L = safe(function () { return CBZ.polity.list("state") || []; }, []);
    if (h) L = L.filter(function (r) { return r && (r.parent === h.id || !r.parent); });
    const out = [];
    L.forEach(function (r) {
      const sid = r.office && r.office.holder, i = sid && sid !== "player" ? identity(sid) : null;
      if (i && out.length < 3) out.push(person("gov:" + r.id, "gov", i.name, "Governor", { sid: sid, gender: i.gender, org: r.id, place: r.name, approval: +r.approval || 50, notable: 0.7 }));
    });
    return out;
  }
  // the one who wants your chair: the name on the ballot against you, or the
  // leader of the other party while there is no race
  function rival() {
    const h = seat();
    const S = h ? safe(function () { return CBZ.elections.status(h.id); }, null) : null;
    const C = S && S.candidates ? S.candidates.filter(function (c) { return c && c.name && c.sid !== "player" && !c.player && !c.isPlayer; })[0] : null;
    if (C) return person("rival", "rival", C.name, "Challenger", { sid: C.sid || null, gender: C.gender || (identity(C.sid) || {}).gender || "m", notable: 0.85 });
    return null;
  }
  function bosses() {
    return (CBZ.cityGangs || []).filter(function (q) { return q && !q.isPlayer && q.id !== "player" && !q.absorbed && q.bossName && !(q.boss && q.boss.dead) && q.bossJailed == null; })
      .map(function (q) { return person("gang:" + q.id, "gang", q.bossName, q.name, { org: q.id, sid: (q.boss && q.boss._sid) || null, gender: (q.boss && q.boss.gender) || "m", notable: 0.6 }); });
  }
  function owners() {
    const B = CBZ.billionaires;
    const L = B && B.founders ? safe(function () { return B.founders() || []; }, []) : [];
    const out = [];
    for (let i = 0; i < L.length && out.length < 3; i++) {
      const r = L[i], id = identity(r.sid), co = safe(function () { return CBZ.corps.get(r.companyId); }, null);
      if (id) out.push(person("biz:" + r.companyId, "biz", id.name, (co && co.name) || "Business owner", { sid: r.sid, gender: id.gender, org: r.companyId, notable: 0.65 }));
    }
    return out;
  }
  function reporter() {
    const m = M();
    if (!m.reporter) m.reporter = mintPerson("reporter", null, "reporter");
    const r = m.reporter;
    return r ? person("reporter", "press", r.name, "News One reporter", { sid: r.sid, gender: r.gender, notable: 0.5 }) : null;
  }
  function envoy(cid) {
    // (the President game's countries are the real world's, not these)
    const m = M(), rec = CBZ.presGame && CBZ.presGame.on ? null : polGet(cid);
    if (!rec || rec.dissolved) return null;
    if (!m.envoys[cid]) m.envoys[cid] = mintPerson("envoy:" + cid, null, "ambassador");
    const r = m.envoys[cid];
    return r ? person("envoy:" + cid, "envoy", r.name, "Ambassador of " + shortName(cid), { sid: r.sid, gender: r.gender, org: cid, notable: 0.65 }) : null;
  }
  function envoys() {
    const h = seat();
    return safe(function () { return CBZ.polity.list("country") || []; }, []).filter(function (r) { return r && r.id && (!h || r.id !== h.id) && !r.dissolved; })
      .slice(0, 6).map(function (r) { return envoy(r.id); }).filter(Boolean);
  }
  function met() {
    const D = CBZ.cityDialogue;
    const L = D && D.contacts ? safe(function () { return D.contacts() || []; }, []) : [];
    return L.slice(-6).filter(function (c) { return c && c.name; }).map(function (c) { return person("met:" + c.id, "met", c.name, c.friend ? "Friend" : (c.org ? String(c.org) : ""), { friend: !!c.friend, notable: 0.1, gender: c.gender || null }); });
  }
  /* THE ONE WHO SPEAKS FOR THE CROWD (city/president_public.js has the crowd,
     its anger and what it is about; this is only the visit). He steps out of it
     in his own body, walks in through the arch, and goes back to it. The next
     crowd has another one, who has nothing against you yet. */
  function PP() { return CBZ.presidentPublic || null; }
  function crowdNow() { const p = PP(); return p && p.crowdLeader ? safe(function () { return p.crowdLeader(); }, null) : null; }
  function crowdPerson() {
    const c = crowdNow();
    if (!c || !c.name) { const v = V.filter(function (q) { return q.id === "crowd" && q.P; })[0]; return v ? v.P : null; }     // they went home while he was with you: he is still who he is
    const m = M();
    if (m.crowdName !== c.name) { m.crowdName = c.name; delete m.who.crowd; }
    return person("crowd", "crowd", c.name, "Speaks for the crowd", { sid: c.sid || null, gender: c.gender || "m", from: "gate", notable: 0.4, what: c.what || "", ask: c.ask || "", give: c.give || "", mood: c.mood || "loud", souls: c.souls | 0 });
  }
  function told(v, how) {
    if (!v || v.told === how) return;
    v.told = how;
    const p = PP(); if (p && p.crowdLeaderTold) safe(function () { p.crowdLeaderTold(how); });
  }
  function people() {
    if (!seat()) return [];
    const out = [], cr = crowdNow() ? crowdPerson() : null;
    if (cr) out.push(cr);
    STAFF.forEach(function (r) { const p = staffPerson(r); if (p) out.push(p); });
    const rv = rival();
    return out.concat(rv ? [rv] : [], senators(), governors(), owners(), bosses(), [reporter()].filter(Boolean), envoys(), met());
  }
  function who(id) {
    if (!id || !seat()) return null;
    if (id.startsWith("pw:")) {
      if (!/^pw:(bank|trade):/.test(id)) return null;
      const a = CBZ.presPhone?.adviser?.(id);
      return a ? person(a.id, "adviser", a.name, a.title, {gender:a.gender}) : null;
    }
    if (STAFF_TITLE[id]) return staffPerson(id);
    if (id === "crowd") return crowdPerson();
    if (id.indexOf("state:") === 0) return CBZ.stateVisit && CBZ.stateVisit.person ? safe(function () { return CBZ.stateVisit.person(id.slice(6)); }, null) : null;      // (he himself: city/statevisit.js)
    if (id.indexOf("leader:") === 0) return envoy(id.slice(7));       // you ring the leader; his ambassador is who can come
    if (id.indexOf("envoy:") === 0) return envoy(id.slice(6));
    const L = people();
    for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i];
    return null;
  }
  // the live body this person already has in the world, if any
  function bodyOf(P) {
    if (!P) return null;
    if (P.role) { const S = PS(); const b = S && S.bodyOf ? safe(function () { return S.bodyOf(P.role); }, null) : null; if (b) return b; }
    if (P.kind === "crowd") { const v = expected("crowd"); return (v && v.ped) || null; }              // (his body is the crowd's until he steps out)
    if (P.kind === "gang") { const q = gangOf(P.org); return q && q.boss && !q.boss.dead && q.boss.pos ? q.boss : null; }
    // (the far ones too: city/peds.js keeps them off the roster while they
    // sleep, and a governor nobody found there was made a second time)
    const is = function (q) { return !!(q && !q.dead && q.pos && ((P.sid && (q._sid === P.sid || q._congress === P.sid)) || (P.kind === "met" && q.name === P.name && q.nameKnown))); };
    if (CBZ.cityPersonsEach) return CBZ.cityPersonsEach(is) || null;
    return (CBZ.cityPeds || []).find(is) || null;
  }

  // ================================================================
  //  WHAT HE THINKS OF YOU — every number is somebody else's record
  // ================================================================
  function like(P, W) {
    const m = mem(P.id);
    let v = 50;
    if (P.role) v = safe(function () { return +PS().loyalty(P.role); }, 60);
    else if (P.kind === "sen") v = safe(function () { return +Pol().partyLoyalty(P.party); }, 50) - (P.rival ? 12 : 0);
    else if (P.kind === "gov") v = 50 + (W.approval - 50) * 0.5 + (h01("gov:" + P.id) - 0.5) * 30;
    else if (P.kind === "rival") v = 26;
    else if (P.kind === "crowd") v = { calm: 46, loud: 36, angry: 26, furious: 16 }[P.mood] || 32;
    else if (P.kind === "gang") v = 46 + 0.4 * safe(function () { return +CBZ.cityGangStanding(P.org) || 0; }, 0) + 12 * (safe(function () { return Pol().debts()[P.org]; }, 0) | 0);
    else if (P.kind === "biz") v = 54 + (0.12 - W.tax) * 160 + (h01("biz:" + P.id) - 0.5) * 20 - (W.stage >= 2 ? 8 : 0);
    else if (P.kind === "press") v = 58 - W.scandal * 0.35 - (W.auth ? 25 : 0);
    else if (P.kind === "state") v = ST() ? ST().like(P.org) : 50;
    else if (P.kind === "envoy") v = W.enemy === P.org ? 5 : 50 + relation(P.org) * 0.5;
    else if (P.kind === "met") {
      const b = bodyOf(P), r = b && b.relPlayer;
      v = P.friend ? 72 : 52;
      if (r) v += ((r.respect || 0) + (r.affection || 0) + (r.loyalty || 0) - (r.grudge || 0) * 1.5) * 0.15;
    }
    return clamp(v + m.like, 0, 100);
  }
  // how sure he is that he walks out again
  function fear(P, W) {
    const m = mem(P.id);
    let v = m.fear + W.fear * 0.25 + (W.auth ? 14 : 0) + trapped() * 26 + Math.min(64, deeds(P).w * 19);
    if (P.role) v *= 0.5;
    if (P.kind === "gang") v += 40 - 12 * (safe(function () { return Pol().debts()[P.org]; }, 0) | 0);
    if (P.kind === "press" && W.auth) v += 15;
    if (P.kind === "envoy") v *= 0.4;                                    // nobody arrests an ambassador lightly
    if (m.word != null && day() - m.word <= 2) v -= 40;                  // he has your word
    return clamp(v, 0, 100);
  }
  const BUSY = { vp: 0.1, staff: 0.16, sen: 0.34, gov: 0.5, rival: 0.3, gang: 0.3, biz: 0.38, press: 0.12, envoy: 0.26, met: 0.2 };
  const HOUR = ["midnight", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "noon"];
  function hourWord(h) { h = Math.round(h) % 24; return h === 0 ? "midnight" : h === 12 ? "noon" : HOUR[h % 12]; }

  // ================================================================
  //  THE ANSWER
  // ================================================================
  /* why -> what he says. {s} is sir / ma'am, {n} your approval, {h} an hour,
     {who} the last visitor who did not walk out, {d} days. One voice a kind,
     falling back to the plain one. Short: it is a phone call. */
  const NOW = {
    adviser: ["Sure. I’ll bring the numbers. See you in a bit."],
    vp: ["I'm down the hall. Coming over, {s}.", "Give me a minute. I'll walk over."], staff: ["On my way, {s}.", "I'm coming up now, {s}."],
    sen: ["I'll be at your gate within the hour.", "All right. I'm heading out the door now."], gov: ["I'm in the capital today. I'll come now."],
    rival: ["Fine. I want to see your face when we talk."], gang: ["Okay. One car, no guns. I'm on my way."], biz: ["For the President? Of course. I'll come right now."],
    press: ["I'm already in the car."], crowd: ["All right. I'm coming in.", "They're letting me through. I'll be right in."], envoy: ["I'm leaving the embassy now."], met: ["Wait, me? At the White House? Yes, I'll be there!"],
  };
  const LATER = {
    adviser: "I’m in a briefing now. I can be there at {h}.",
    vp: "I have people in my office. Give me until {h}.", staff: "I'm in the middle of something. I'll be there at {h}, {s}.", sen: "We're voting until {h}. I'll come after that.",
    gov: "I'm in my own capital. I can be there at {h}.", rival: "I've got a crowd waiting for me. How about {h}?", gang: "I don't do mornings. I can come at {h}, in my own car.", biz: "I'm in a board meeting. I can be there at {h}.",
    press: "I'm on air. I'll be there at {h}.", envoy: "I'm booked up today, but I can do {h}.", met: "I'm at work. I could come at {h}.",
  };
  const NO = {
    first: { all: "You took office this morning. Ask me again once you've done something." },
    danger: { all: "There's shooting at your gate. I'm not driving into that.", staff: "They won't let me through the gate, {s}." },
    vote: { all: "They vote on you in {d}. I can't be seen in that room.", vp: "They vote on you in {d}. If I walk in there, I'm part of it." },
    war: { all: "We're at war. If you want to surrender, then we can talk." },
    trap: { all: "{who} went in there and didn't walk out. No.", gang: "{who} walked in there and never walked out. You think I'm stupid?" },
    deed: { all: "I read what happened to {dead}. I'm not coming.", gang: "You had {dead} taken care of. I'm next? No.", press: "I wrote the story about {dead}. I'm not walking in there.", envoy: "We heard what happened to {dead}. I'm not coming." },
    afraid: { all: "I don't think I'd be coming home after that meeting.", gang: "If I walk in there, your people are going to arrest me. No.", press: "There's no way I'm walking into that building alone." },
    numbers: { all: "You're at {n} percent. I'm not standing next to that.", biz: "You're at {n} percent. My shareholders would kill me." },
    threat: { all: "You threatened me. We're done talking." },
    waited: { all: "Last time you left me sitting in the hallway. I'm not doing that again." },
    broke: { all: "You gave me your word and you broke it." },
    refused: { all: "I asked you for one thing and you said no. So I'm saying no too." },
    scene: { all: "Last time I left that room I felt sick. No." },
    hate: { all: "I have nothing to say to you.", vp: "No. Ask somebody who still likes you.", staff: "I do my job. I don't have to sit with you.", sen: "My people want you gone. What would I tell them?",
      gov: "My state didn't vote for you and neither did I.", rival: "You'll see me when we vote. Not before.", gang: "You're not my friend. Don't call me again.", biz: "You've already cost me enough.",
      press: "I have my story. I don't need you for it.", envoy: "We have nothing to talk about.", met: "I don't want anything to do with you." },
    asked: { all: "I already gave you my answer.", crowd: "You heard me. You come out here." },
    crowd: { all: "Come out here and say it to all of us." },
  };
  const WHY = { deed: "What happened to others was cited", danger: "Shots were reported near the gate", vote: "Congress is about to vote on removing the President", war: "The two countries are at war", trap: "Others were detained in that office",
    afraid: "Fears of being detained were cited", numbers: "The President's approval was cited", first: "The President had held the office for one morning", threat: "Threats by the President were cited", waited: "", broke: "A broken promise was cited", refused: "", scene: "", hate: "" };
  const SENDS = { gang: { title: "Lieutenant", line: "I'm not going to your house. I'll send my cousin, talk to him." }, biz: { title: "Company lawyer", line: "I'll send my lawyer. She speaks for me." },
    envoy: { title: "Embassy counsellor", line: "I'm not available. My deputy will come." }, sen: { title: "Senate aide", line: "I can't come myself. My chief aide will." }, gov: { title: "Lieutenant Governor", line: "I'll send my lieutenant governor." },
    rival: { title: "Campaign manager", line: "You can talk to my campaign manager." } };
  function fill(t, W, o) {
    o = o || {};
    const T = lastTrap(), hw = hourWord(o.at || 0);
    return String(t).replace(/\{s\}/g, sir()).replace(/\{n\}/g, String(W.approval)).replace(/\{h\}/g, hw).replace(/\{H\}/g, hw.charAt(0).toUpperCase() + hw.slice(1))
      .replace(/\{who\}/g, T ? surname(T.name) : "The last one").replace(/\{dead\}/g, o.dead || "them").replace(/\{d\}/g, CBZ.paceWords ? CBZ.paceWords(W.impeachIn || 0, true) : "a few hours");
  }
  function lineOf(T, kind) { const v = T[kind] || T.all; return Array.isArray(v) ? v : [v]; }
  function held(gid) { return safe(function () { return Pol().held().filter(function (x) { return x.gang === gid; })[0] || null; }, null); }

  function inCell(P) {
    const b = bodyOf(P);
    if (b && CBZ.custody && CBZ.custody.holds && safe(function () { return CBZ.custody.holds(b); }, false)) return true;
    return !!(P.sid && safe(function () { return Pol().held().some(function (x) { return x.sid === P.sid; }); }, false));
  }
  // what would get him through the door (null: nothing you have)
  function price(P, W) {
    const T = function (id, label, line, o) { return Object.assign({ id: id, label: label, line: line }, o || {}); };
    if (P.kind === "envoy") {
      if (W.enemy === P.org) return T("peace", "Offer peace", "Say you'll stop shooting, and I'll come.");
      return W.treasury >= 20000 ? T("aid", "Give $20,000", "Give me a reason to come and I'll come.", { cost: 20000 }) : null;
    }
    if (P.kind === "gang") {
      const h = held(P.org);
      if (h) return T("release", "Free " + surname(h.name), "You're holding " + surname(h.name) + ". Let him go and I'll come.", { sid: h.sid });
      return T("word", "Promise safety", "Give me your word I walk out again.");
    }
    if (P.kind === "crowd") return T("word", "Promise safety", "Give me your word I walk out again.");
    if (P.kind === "sen") return W.treasury >= 20000 ? T("state", "Give $20,000", "My state needs money for a bridge. Do that and we can talk.", { cost: 20000 }) : null;
    if (P.kind === "gov") return W.treasury >= 25000 ? T("state", "Give $25,000", "Send my state the money you owe us first.", { cost: 25000 }) : null;
    if (P.kind === "rival") return T("cameras", "Allow cameras", "Only with cameras in the room when I walk in.");
    if (P.kind === "biz") return T("tax", "Lower tax", "If this is about cutting taxes, I'll make time.");
    if (P.kind === "press") return T("cameras", "Allow recording", "Only if it's on the record.");
    if (P.kind === "met") return (g.cash || 0) >= 500 ? T("cash", "Pay $500", "I'd lose a day's pay.", { cost: 500, own: true }) : null;
    return T("about", "Reassure", "Is this about my job? Tell me you still need me.");
  }

  /* answerFor(id) -> { verdict, why, line, etaSecs, at, price, sub, headline }
     PURE: it changes nothing, so the check can ask it anything. */
  function answerFor(id) {
    const P = who(id);
    if (!P) return { verdict: "gone", why: "gone", line: "", person: null };
    const W = world(), m = mem(P.id), L = like(P, W), F = fear(P, W);
    const house = P.from === "house";
    const out = function (verdict, why, line, o) { return Object.assign({ verdict: verdict, why: why, line: line, person: P, like: Math.round(L), fear: Math.round(F) }, o || {}); };
    const no = function (why) {
      const T = NO[why] || NO.hate, ls = lineOf(T, P.kind);
      const dt = why === "deed" ? deeds(P).top : null;
      const a = out("no", why, fill(ls[hash(P.id + W.day) % ls.length], W, dt ? { dead: dt.name ? surname(dt.name) : dt.gender === "f" ? "that woman" : "that man" } : null));
      // a refusal by somebody the country knows gets out, when he has a reason to let it
      if (P.notable >= 0.6 && P.kind !== "gang" && (L < 42 || why === "vote" || why === "numbers" || why === "first") && m.news !== W.day)
        a.headline = { h: (P.title ? P.title.replace(/^News One /, "") + " " : "") + P.name + " refuses to meet the President", sub: WHY[why] || "" };
      return a;
    };
    if (inCell(P)) return out("no", "held", P.kind === "sen" || P.kind === "gov" ? "This is the office. They took " + him(P) + " away. You know that." : (P.gender === "f" ? "She" : "He") + "'s in custody. " + (P.gender === "f" ? "She" : "He") + " can't take calls.");
    const v = expected(P.id);
    if (v) return out("coming", "coming", v.state === "due" ? "I said I'd come, and I'm coming." : "I'm already here.");
    // said no today, and nothing has changed since
    if (m.no === W.day && m.noKey === stateKey(L, F, W)) return out("no", "asked", fill(lineOf(NO.asked, P.kind)[0], W));

    // HE IS STANDING IN IT: the shut gate and the noise are no reason to him. He
    // comes there and then, unless he has reason to think he stays in there.
    if (P.kind === "crowd") {
      if (m.wrong && W.day - m.wrongDay < 5) return no("crowd");
      const word = m.word != null && W.day - m.word <= 2;
      if (!word && (P.mood === "furious" || trapped() >= 0.75 || F >= 60)) { const p = price(P, W); return out("price", "afraid", p.line, { price: p }); }
      const ls = NOW.crowd; return out("now", "now", ls[hash(P.name + W.day) % ls.length], { etaSecs: 2 });
    }
    if (W.danger && !house) return no("danger");
    if (P.kind === "envoy" && W.enemy === P.org) { const p = price(P, W); return m.wrong === "broke" && W.day - m.wrongDay < 6 ? no("broke") : out("price", "war", p.line, { price: p }); }
    // he is afraid of you, and with reason
    if (F >= 60 && F > L * 0.9) {
      if (trapped() >= 0.75) return no("trap");
      if (deeds(P).w >= 0.7 && deeds(P).top) return no("deed");
      if (P.kind === "gang" && !(m.wrong === "broke" && W.day - m.wrongDay < 20)) { const p = price(P, W); return out("price", "afraid", p.line, { price: p }); }
      return no("afraid");
    }
    // the one who leads the other side does not run to a man who has held it for an hour (the first twenty minutes of a term)
    if ((P.rival || P.kind === "rival") && W.held >= 0 && W.held < 8) return no("first");
    // you did something to him, and he has not forgotten it
    if (m.wrong && W.day - m.wrongDay < 5 && L < 45) return no(m.wrong);
    // a vote on removing you: nobody in Congress wants to be in the picture
    if (W.impeachIn != null && (P.kind === "sen" || (P.kind === "vp" && L < 50)) && L < 62) return no("vote");
    if (L < (house ? 22 : 24)) return no("hate");
    if (W.approval < 30 && L < 52 && /^(sen|gov|biz)$/.test(P.kind)) return no("numbers");
    // on the fence: there is something he wants
    if (L < (house ? 34 : 42)) { const p = price(P, W); return p ? out("price", "wants", p.line, { price: p }) : no("hate"); }
    // busy: he names an hour (at night only your own house comes, and the boss, who sleeps days)
    const night = W.hour >= 22 || W.hour < 6.5;
    const slot = Math.floor(W.hour / 4);
    const urgent = P.role === "general" && W.enemy;
    const busy = h01("busy:" + P.id + ":" + W.day + ":" + slot) < (urgent ? 0.6 : BUSY[P.kind] || 0.2);
    if (night && !house && P.kind !== "gang") return later(8, true);
    if (busy && L < 54 && SENDS[P.kind] && !(m.word != null && W.day - m.word <= 2)) { const s = SENDS[P.kind]; return out("sends", "sends", s.line, { sub: { title: s.title }, etaSecs: eta(P) }); }
    if (busy) return later(Math.ceil(W.hour) + 1 + (hash(P.id + W.day) % 2), false);
    { const ls = lineOf(NOW, P.kind); return out("now", "now", fill(ls[hash(P.id + W.day + slot) % ls.length], W), { etaSecs: eta(P) }); }

    function later(h, morning) {
      const wait = morning ? ((h - W.hour + 24) % 24) : h - W.hour;
      return out("later", "busy", morning ? "It's the middle of the night. How about eight tomorrow?" : fill(lineOf(LATER, P.kind)[0], W, { at: h % 24 }), { at: h % 24, etaSecs: Math.max(30, wait / 24 * daySecs()) });
    }
  }
  function stateKey(L, F, W) { return Math.round(L / 6) + ":" + Math.round(F / 10) + ":" + (W.danger ? 1 : 0) + ":" + (W.impeachIn != null ? 1 : 0) + ":" + Math.round(W.approval / 8); }
  // how long until he is at the gate (real seconds); your own people walk over
  function eta(P) { return P.from === "house" ? 1 : P.from === "gate" ? 2 : P.kind === "gov" ? 60 : P.kind === "press" ? 18 : 25 + (hash(P.id + day()) % 25); }

  // ---- asking for real ------------------------------------------------------
  function ask(id) {
    const a = answerFor(id);
    if (a.verdict === "gone" || a.verdict === "coming") return a;
    const P = a.person, m = mem(P.id);
    m.asked = day();
    if (a.verdict === "now" || a.verdict === "later" || a.verdict === "sends") book(P, a);
    else if (a.verdict === "no" && a.why !== "asked" && a.why !== "held") {
      m.no = day(); m.noKey = stateKey(like(P, world()), fear(P, world()), world());
      if (a.headline) { m.news = day(); feel({ scandal: 1, all: -0.3 }); news("snub", a.headline.h, a.headline.sub); }
      emit("meeting", { phase: "refused", id: P.id, name: P.name, why: a.why, text: P.name + " will not come: " + a.why });
    }
    return a;
  }
  // you gave him what he asked for
  function pay(id) {
    const a = answerFor(id);
    if (a.verdict !== "price" || !a.price) return a.verdict === "coming" ? a : { verdict: "no", why: "gone", line: "Forget it.", person: a.person };
    const P = a.person, r = settle(P, a.price);
    if (!r.ok) return { verdict: "no", why: "cant", line: r.line || "You can't, can you?", person: P };
    const L = lineOf(NOW, P.kind);
    const b = { verdict: "now", why: "paid", line: fill(L[0], world()), person: P, etaSecs: eta(P) };
    book(P, b, { cameras: a.price.id === "cameras" });
    return b;
  }
  function declined(id) { const P = who(id); if (P) wrong(P.id, "refused", 4, 0); }
  function settle(P, p) {
    const h = seat(), rec = h && h.rec, m = mem(P.id);
    if (p.cost) {
      if (p.own) { if ((g.cash || 0) < p.cost) return { ok: false }; g.cash -= p.cost; if (CBZ.cityHudDirty) safe(function () { CBZ.cityHudDirty(); }); }
      else { if (!rec || (rec.treasury || 0) < p.cost) return { ok: false, line: "Your treasury's empty. Everybody knows it." }; rec.treasury -= p.cost; }
      m.like = clamp(m.like + 14, -80, 60);
    }
    if (p.id === "aid" && CBZ.relations && CBZ.relations.event && h) safe(function () { CBZ.relations.event(h.id, P.org, "trade", 10); });
    if (p.id === "peace") { const r = safe(function () { return CBZ.warroom.peace(); }, null); if (!r || !r.ok) return { ok: false, line: (r && r.why) || "Your guns are still firing." }; }
    if (p.id === "release") { const r = safe(function () { return Pol().pardon(p.sid); }, null); if (!r || !r.ok) return { ok: false }; m.like += 12; m.word = day(); }
    if (p.id === "word") m.word = day();
    if (p.id === "tax" && rec) { rec.taxRate = Math.max(0, (rec.taxRate != null ? rec.taxRate : 0.1) - 0.01); m.like += 14; }
    if (p.id === "about") { const S = PS(); if (P.role && S && S.nudge) S.nudge(P.role, 8); }
    if (p.id === "cameras") m.like += 6;
    m.wrong = null;
    return { ok: true };
  }

  // ---- the diary: who is coming -----------------------------------------------
  // a visit: { id, sub, cameras, t (dayTime he is at the gate), state }
  //   due      on his way to the gate; nobody has a body yet
  //   coming   president_office.js has him, somewhere between the gate and the door
  //   waiting  in the outer office
  //   in       in the room with you
  // The visits live HERE, with whatever the talk hangs on them (a body, a
  // step); the save gets a plain copy of who is coming and when. A diary that
  // is not the one this page wrote (a load, another character) is read back:
  // whoever was between the gate and the door starts again at the gate.
  let V = [], saved = null;
  function diary() {
    const m = M();
    if (m.due !== saved) {
      V = (Array.isArray(m.due) ? m.due : []).map(function (d) { return { id: d.id, t: +d.t || 0, state: "due", sub: d.sub || null, cameras: !!d.cameras }; });
      saved = m.due;
    }
    return V;
  }
  function keep() { saved = M().due = V.map(function (v) { return { id: v.id, t: v.t, sub: v.sub || null, cameras: !!v.cameras }; }); }
  function visits() { return diary().slice(); }
  function expected(id) { const L = diary(); for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function book(P, a, o) {
    const v = { id: P.id, t: nowT() + (a.etaSecs || 1) / daySecs(), state: "due", sub: null, cameras: !!(o && o.cameras) };
    if (P.kind === "crowd") v.P = P;
    if (a.sub) {
      const r = mintPerson("sub:" + P.id, null, a.sub.title.toLowerCase());
      if (r) v.sub = { name: r.name, gender: r.gender, sid: r.sid, title: a.sub.title };
    }
    diary().push(v); keep();
    emit("meeting", { phase: "agreed", id: P.id, name: P.name, text: P.name + " will come" });
    return v;
  }
  function due() {
    const t = nowT(), L = diary();
    for (let i = 0; i < L.length; i++) if (L[i].state === "due" && L[i].t <= t) return L[i];
    return null;
  }
  // who is standing in front of you: himself, or the one he sent
  function faceOf(v) {
    // A visiting delegation carries its own credentials. Looking up the
    // country again can substitute its ruler for the visitor in the room.
    if (v.head && v.id === "state:" + v.head.cid) {
      const H = v.head;
      return person(v.id, "state", H.name, H.title, { sid: H.sid, gender: H.gender, org: H.cid, notable: 0.95, role: null });
    }
    const P = who(v.id);
    if (!P) return null;
    return v.sub ? Object.assign({}, P, { name: v.sub.name, gender: v.sub.gender, sid: v.sub.sid, title: v.sub.title, role: null, from: "town", stand: true, boss: P.name }) : P;
  }
  function place(v, state) { if (v) v.state = state; }

  // ================================================================
  //  THE TALK
  // ================================================================
  function him(P) { return P.gender === "f" ? "her" : "him"; }
  function vacancy() {
    const S = PS(); if (!S || !S.vacant) return null;
    for (let i = 0; i < STAFF.length; i++) if (safe(function () { return S.vacant(STAFF[i]); }, false)) return STAFF[i];
    return null;
  }
  /* WHAT YOU SAY TO HIM. There is no list of favours: you write it on the line (city/sayline.js) and he answers as the man he is, by
     what he thinks of you, what he is afraid of and what he owes. [what, cost, who it can be said to ("" everybody), the words] */
  const ASK = [
    ["stop", 62, "sen", /\b(?:stop|kill|end|block|drop|bury) (?:the |this |that |my )?(?:impeach\w*|vote|hearing|trial)|against (?:the )?impeach/],
    ["vote", 50, "sen", /\bvote\b|your vote|vote (?:for|with) (?:me|us)/],
    ["hill", 34, "vp", /\b(?:congress|the senate|the house|senators?|the hill)\b/],
    ["speak", 34, "vp", /\b(?:speak|stand|talk|go out) (?:up )?(?:for|on my behalf)|defend me|\bon (?:tv|television|the news)\b/],
    ["name", 58, "gang", /\bwho (?:did|was|is|sent|planted|made|paid)\b|\bgive me (?:a|the|his|their) names?\b|\b(?:bomb|bomber|where is (?:he|his|the|their))\b/],
    ["quiet", 48, "gang", /\b(?:calm|quiet|cool|peace|no (?:more )?shooting|stop (?:the )?shooting)\b/],
    ["truce", 44, "rival", /\b(?:truce|ceasefire|cease fire|stop attacking|a week|pause|leave me alone|go easy)\b/],
    ["peace", 30, "envoy", /\b(?:peace|end (?:the|this) war|stop (?:the|this) war|ceasefire)\b/],
    ["trade", 48, "envoy", /\btrade\b/],
    ["bury", 66, "press", /\b(?:bury|kill|drop|spike|don'?t (?:print|run|write|publish)|forget) (?:the |that |this |your |my )?\w* ?(?:story|article|piece|it|that|report)?/],
    ["fair", 40, "press", /\b(?:my side|be fair|the truth about|listen to me|hear me out|write that|tell (?:them|people))\b/],
    ["fund", 56, "biz", /\b(?:fund|donate|chip in|pay for|give me|i need|lend|invest|contribute)\b/],
    ["truth", 30, "vp staff", /\b(?:the truth|honest(?:ly)?|what do you (?:really )?think|what are they saying|be straight|how bad|what'?s going on)\b/],
    ["withme", 26, "staff", /\b(?:loyal|with me|behind me|trust you|count on you|rely on you|on my side)\b/],
    ["street", 40, "vp gov", /\b(?:calm|quiet|the street|streets|protest\w*|crowds?|riots?)\b/],
    ["back", 54, "", /\b(?:back|support|endorse|stand (?:by|with|behind)|be with|vote for) (?:me|us)\b|\byour (?:support|backing|help)\b|\bhelp me\b/],
    ["word", 35, "", /\bwhat (?:do|are) (?:people|they|you|folks)\b.*\b(?:say|saying|think|want)\b|\bhow (?:am i|are we) doing\b/],
  ];
  const cost = function (k) { for (const q of ASK) if (q[0] === k) return q[1]; return 50; };
  function favourIn(P, W, t) {
    if (P.kind === "crowd" || P.kind === "state") return null;
    for (const q of ASK) if ((q[2] ? q[2].split(" ").indexOf(P.kind) >= 0 : P.kind !== "envoy") && q[3].test(t)) return "f:" + (q[0] === "stop" && W.impeachIn == null ? "vote" : q[0] === "peace" && W.enemy !== P.org ? "trade" : q[0]);
    return null;
  }
  /* read(v, s) -> what of all this he hears in it (an act of the talk below), or null: then it is a deal like any other (city/terms.js) */
  function read(v, s) {
    const P = faceOf(v), W = world(); if (!P) return null; const t = " " + String(s).toLowerCase().replace(/[\u2018\u2019]/g, "'") + " ";
    if (v.step === "counter") { if (/\b(?:yes|yeah|ok|okay|deal|fine|agreed|done|accept|you have it)\b/.test(t)) return "c:yes"; if (/\b(?:no|nope|never|reject|forget it|too much)\b/.test(t)) return "c:no"; }
    if (P.kind === "state" && ST() && ST().read) { const q = ST().read(v, t); if (q) return q; }
    if (/\b(?:arrest (?:him|her|them|this (?:man|woman|clown))|you'?re under arrest|you are under arrest|(?:take|get) (?:him|her) (?:away|out of (?:here|my sight))|cuff (?:him|her)|seize (?:him|her))\b|^ ?guards?\b/.test(t)) return "l:detain";
    if (/^ (?:good ?bye|bye|good ?night|good day|that(?:'s| is| will be) all|dismissed|you can go|you may go|get out|leave|thank you for coming|thanks for coming|we(?:'re| are) done)\b/.test(t)) return "bye";
    // his men, and somebody's name: "have Cole arrested", "kill the governor" (city/sentmen.js)
    if (P.kind === "staff" && SM() && SM().heads()[P.role]) {
      if (/\b(?:call (?:them|it|him|her|your men) (?:off|back)|stand down|turn (?:them|it) around|abort)\b/.test(t)) return "f:calloff";
      const kill = /\b(?:kill\w*|shot|shoot|whack\w*|eliminate|assassinate|take (?:him|her)? ?out|get rid of|dead)\b/.test(t), hold = /\b(?:arrest\w*|detain\w*|bring me|bring (?:him|her)|pick up|lock up|jail|grab|catch|get me)\b/.test(t);
      if (kill || hold) { const N = SM().names(P.role).map(function (q) { const w = String(q.name).toLowerCase().split(/\s+/).filter(function (x) { return x.length > 2; }), tt = String(q.title || "").toLowerCase(); let n = 0; w.forEach(function (x) { if (t.indexOf(x) >= 0) n += 2; }); if (!n && tt.length > 3 && t.indexOf(tt) >= 0) n = 1; return { q: q, n: n }; }).filter(function (x) { return x.n; }).sort(function (a, b) { return b.n - a.n; });
        if (N.length) { v.name = N[0].q.id; return kill ? "h:kill" : "h:detain"; } if (!/\b(?:you|yourself)\b/.test(t)) return "h:who"; }
    }
    if (/\b(?:resign|step down|quit|give up your (?:seat|office|job)|you'?re (?:fired|finished|out)|you are fired|clean out your desk)\b/.test(t) && (P.role || P.kind === "sen" || P.kind === "gov")) return "l:resign";
    const D = CBZ.terms && CBZ.terms.read ? safe(function () { return CBZ.terms.read(s, CBZ.terms.you(), CBZ.terms.of(v.ped) || CBZ.terms.you()); }, null) : null, race = CBZ.running && CBZ.running.now && CBZ.running.now(), C = (D && D.c || []).filter(function (q) { return race || q.k !== "support"; });      // (no race: "vote for my tax law" is about the law, and not a promise for an election. "$10,000 and you vote for my law" got no answer at all)
    // money: with something asked for it that is a price, with nothing asked it is a present
    const cash = C.length === 1 && C[0].k === "money" && C[0].by === "a" && !C[0].ask && !C[0].lend && !C[0].every ? C[0] : null; v.sum = cash;
    if (cash) { const q = favourIn(P, W, t.replace(/\bi(?:'ll| will)? (?:give|pay|lend)\b/g, " ")); return q && q !== "f:fund" ? q : "o:money"; }
    if (C.length > 1) return null;
    if (P.kind === "gang" && held(P.org) && /\b(?:free|release|pardon|let (?:him|her|them) (?:go|out)|out of (?:jail|prison))\b/.test(t)) return "o:pardon";
    if (!P.role && !v.sub && !/^(?:envoy|gang|state)$/.test(P.kind) && /\b(?:work for me|join (?:me|us|my (?:team|cabinet|government))|the job|be my|you'?re my|i want you as|take the chair)\b/.test(t)) { v.post = STAFF.find(function (q) { return t.indexOf(STAFF_TITLE[q].toLowerCase()) >= 0 || q.length > 3 && t.indexOf(" " + q) >= 0; }) || null; return "o:job"; }
    if (/\b(?:or else|you'?ll regret|you will regret|i(?:'ll| will| can) (?:ruin|destroy|end|bury|break|hurt|kill|finish) you|watch yourself|be careful|careful what|i know where you live|your family)\b/.test(t)) return "l:threat";
    { const q = favourIn(P, W, t); if (q) return q; }
    if (/\b(?:thank you|thanks|good (?:work|job)|well done|proud of you|i trust you|great (?:work|job)|you did well)\b/.test(t)) return "o:thanks";
    return null;
  }
  // three sentences one could say to him, for the line (city/sayline.js examples): his to change
  function words(id, ped) {
    const v = TALK && TALK.ped === ped ? TALK.v : null, P = v && faceOf(v); if (!P) return null; const W = world();
    if (P.kind === "state") return ST() && ST().words ? ST().words(v) : null;
    const boss = held(P.org), men = P.kind === "staff" && SM() && SM().heads()[P.role] ? SM().names(P.role)[0] : null;
    return ({ vp: ["Speak for me on television", "Get Congress behind us", "What do you really think?"], staff: men ? ["Arrest " + men.name, "Kill " + men.name, "Can I count on you?"] : ["What are they saying about me?", "Can I count on you?", "Good work"],
      sen: [W.impeachIn != null ? "Stop the impeachment" : "I need your vote", "$20,000 and you vote with me", "Resign, or else"], gov: ["Calm your streets", "Stand with me", "$20,000 from the treasury for your state"], rival: ["A truce for a week", "Come and work for me", "Careful what you say about me"],
      gang: [boss ? "I'll free " + boss.name : "Keep the streets quiet", "Who planted the bomb?", "$20,000 and you leave my people alone"], biz: ["I need money for this country", "Stand with me", "No taxes for your company, and you give me $50,000"], press: ["Drop that story", "Let me tell my side", "$20,000 and it never happened"],
      envoy: [W.enemy === P.org ? "Let us end this war" : "Open trade between us", "I'll lend you 5 jets for 10 days"], met: ["What do people say about me?", "Stand with me", "$500 for your family"], crowd: ["I hear you. Go home now", "$5,000 for the families", "Guards!"] })[P.kind] || null;
  }
  function SM() { return CBZ.sentMen || null; }                         // (an order about somebody who is not here: city/sentmen.js)
  /* what stands over him: what HE asks (Accept, Reject), and otherwise that you can speak, and that he can go */
  function ST() { return CBZ.stateTalk || null; }                      // (a head of state asks, he is not asked: city/statetalk.js)
  function menu(v) {
    const P = faceOf(v);
    if (!P) return [];
    if (P.kind === "adviser") {
      v.brief = CBZ.presPhone.briefing(v.id);
      return (v.brief?.choices || []).map(({id,label})=>({id,label})).concat({id:"bye",label:"End talk"});
    }
    if (P.kind === "state" && ST()) return v.step === "end" ? [] : ST().menu(v);
    const s = v.step || "root", two = function (a, b) { return [{ id: a, label: "Accept" }, { id: b, label: "Reject" }]; };
    if (s === "end") return [];
    if (s === "counter") return two("c:yes", "c:no");
    if (P.kind === "crowd" && P.give && !v.told) return two("cr:give", "cr:no");
    return SAY.concat({ id: "bye", label: "End talk" });
  }
  const SAY = [{ id: "say", label: "Speak" }];
  const REPLY = {
    yes: { vp: "I'll take care of it.", staff: "Yes, {s}.", sen: "You'll have it.", gov: "I can do that.", rival: "Okay, but just for a week.", gang: "Done. Now we're even.", biz: "Consider it done.", press: "All right. I'll listen.", envoy: "I think I can get my government to agree to that.", met: "I'll do it." },
    no: { vp: "No. I'm not putting my name on that.", staff: "I can't do that, {s}.", sen: "I'd lose my seat.", gov: "My voters would never go for that.", rival: "Why would I save you?", gang: "That's not how this works.", biz: "It's bad business.", press: "That's not what I do.", envoy: "I'm afraid that's not possible.", met: "I'd rather not." },
    counter: { sen: "What does my state get out of it?", gov: "What does my state get out of it?", gang: "It costs.", biz: "What do I get?", press: "Then I want the next big story before anyone else.", envoy: "And what do we get?", rival: "What do I get?", met: "Is there something in it for me?", vp: "Then I want a real job here, not just a title.", staff: "I'd need to know you have my back, {s}." },
  };
  function sayAs(T, P, W) { return fill(T[P.kind] || T.staff, W); }

  /* act(v, choiceId, ped) -> { line, end, how }. What it does goes through the
     system that owns it; what he thinks of it is remembered. */
  function act(v, c, ped) {
    const P = faceOf(v), W = world();
    if (!P) return { line: "", end: true };
    const m = mem(v.id);
    if (P.kind === "adviser") {
      const q = v.brief?.choices.find(x=>x.id===c);
      v.brief = null;
      const r = q?.run();
      return {line:r?.line || r?.why || "Good day.", end:true};
    }
    if (P.kind === "state" && ST()) { const r = ST().act(v, c, ped); if (r) return r; }
    v.asks = v.asks || 0;
    if (c === "bye") { if (P.kind === "crowd" && !v.told) told(v, "heard"); return { line: bye(P, W, v), end: true, how: "done" }; }
    if (c === "cr:no") { told(v, "refused"); m.like = clamp(m.like - 4, -80, 60); return { line: "Then I'll go and tell them that.", end: true, how: "done" }; }
    if (c === "cr:give") {
      // (the crowd's own file takes the order back for real, or says why it cannot)
      const p = PP(), r = p && p.crowdGive ? safe(function () { return p.crowdGive(); }, null) : null;
      if (!r || !r.ok) return { line: (r && r.line) || "You can't, can you?" };
      v.told = "given"; m.like = clamp(m.like + 20, -80, 60); m.wrong = null;
      return { line: r.line || "I'll tell them.", end: true, how: "done" };
    }
    const after = function (line, o) { v.asks++; v.step = v.asks >= 4 ? "end" : "root"; return Object.assign({ line: line }, o || {}); };
    // A NAME, said to the head of a service: he decides, and his men go
    if (c === "f:calloff") return after(SM() && SM().callOff(P.role) ? "I'm turning them around." : "It's too late for that.");
    if (c === "h:who") return { line: "Who? Give me a name." };
    if (c === "h:kill" && CBZ.presidentAttempt) {
      const r = CBZ.presidentAttempt.pick(P.role, v.name);
      return after(r.ok ? "" : r.why);
    }
    if (c.indexOf("h:") === 0) return after((SM() && SM().ask(P.role, v.name, c.slice(2)) || {}).line || "Who?");
    if (c.indexOf("f:") === 0) {
      const k = c.slice(2), pay = v.sum, n = pay ? +pay.n || 0 : 0; v.sum = null;
      if (pay) { const T = CBZ.terms, no = T.why([pay], T.you(), T.of(ped)); if (no) return after(no.who && no.who.you ? "You don't have that, " + sir() + "." : no.line); if (tells(P, W, v, n)) return after(tellsAll(P, v)); }
      const score = Math.min(44, n / 700) + like(whoIs(v), W) + fear(whoIs(v), W) * 0.35 + m.owes * 12 + (h01("fav:" + v.id + k + W.day) - 0.5) * 16 - cost(k) - (v.sub ? 8 : 0);
      if (score >= 0) { if (pay) { const T = CBZ.terms, r = T.run([pay], T.you(), T.of(ped)); if (!r.ok) return after(r.line || "With what money?"); m.like = clamp(m.like + 4, -80, 60); } return after(run(k, P, W, v, m)); }
      if (pay && score >= -30) return after("That's not enough for what you're asking.");
      if (score >= -18) { const p = counter(P, W); if (p) { v.counter = p; v.wants = k; v.step = "counter"; return { line: sayAs(REPLY.counter, P, W) + " " + p.label + "." }; } }
      if (k === "bury") { feel({ scandal: 5, all: -1 }); news("exposed", "President asked a reporter to bury a story", P.name + " says no"); m.wrong = "scene"; m.wrongDay = W.day; }
      return after(sayAs(REPLY.no, P, W));
    }
    if (c === "c:yes") {
      const r = settle(whoIs(v), v.counter), k = v.wants;
      if (!r.ok) return after(r.line || "You can't, can you?");
      return after(run(k, P, W, v, m));
    }
    if (c === "c:no") { m.like = clamp(m.like - 3, -80, 60); return after("Then this was a waste of time for both of us."); }
    if (c.indexOf("o:") === 0) return after(offer(c.slice(2), P, W, v, m, ped));
    if (c === "l:threat") {
      const T = ped || { kind: "person", _desc: 1, name: P.name, title: P.title, notable: P.notable };
      const out = threatened(P, ped, T);
      wrong(v.id, "threat", 18, 22);
      if (P.kind === "crowd") { told(v, "threat"); return after("There's a lot more of us than there are of you. I'll tell them that."); }
      if (P.role && PS() && PS().nudge) PS().nudge(P.role, -14);
      const F = fear(whoIs(v), W);
      if (F >= 45) { m.owes = clamp(m.owes + 1, 0, 3); return after("I hear you. What do you want?"); }
      return after(P.kind === "gang" ? "Did you just threaten me?" : out ? "I'm putting this in my story." : P.role ? "I work for you, " + sir() + ". You don't have to talk to me like that." : "I'm not going to forget you said that.", {});
    }
    if (c === "l:resign") return resign(P, W, v, m);
    if (c === "l:detain") return detain(P, W, v, m, ped);
    return { line: "", end: true };
  }
  function tells(P, W, v, n) { return n >= 2000 && !/^(?:gang|met|biz|envoy|state|crowd)$/.test(P.kind) && like(whoIs(v), W) < 30 && h01("clean:" + v.id) < 0.6; }
  function tellsAll(P, v) { wrong(v.id, "scene", 10, 0); feel({ scandal: 8, all: -1.5 }); news("exposed", P.name + " says the President offered money", ""); return "Did you just try to buy me?"; }
  function whoIs(v) { return who(v.id) || faceOf(v); }
  /* A THREAT IS BETWEEN THE TWO OF YOU until one of you tells it (city/known.js): whoever writes for a living or leads a crowd
     tells it, his own people keep it to themselves, and of the others whoever is not afraid of him, half the time. -> he tells it */
  function threatened(P, ped, desc) {
    const tell = P.kind === "press" || P.kind === "crowd" || !P.role && P.kind !== "gang" && P.notable >= 0.25 && fear(P, world()) < 45 && h01("tellthreat:" + P.id + world().day) < 0.5;
    if (CBZ.known && CBZ.known.mine) safe(function () { CBZ.known.mine("threaten", ped || null, { P: { id: P.id, name: P.name, title: P.title, notable: P.notable, kind: P.kind, role: P.role }, desc: desc, tellers: tell ? [ped ? { ped: ped } : { anyone: true }] : [] }); });
    else safe(function () { Pol().act("threaten", { target: desc, by: "self", quiet: true, witnesses: tell ? 1 : 0 }); });
    return tell;
  }
  function counter(P, W) {
    const p = price(P, W);
    if (!p || p.id === "cameras" || p.id === "peace" || p.id === "word") {
      if (P.kind === "press") return { id: "cameras", label: "Give exclusive" };
      if (P.kind === "gang") return W.treasury >= 20000 ? { id: "cash20", label: "Pay $20,000", cost: 20000 } : null;
      if (P.kind === "rival") return { id: "thanks", label: "Give a seat" };
      return null;
    }
    return p;
  }
  function run(k, P, W, v, m) {
    const S = PS(), h = seat();
    m.like = clamp(m.like - 3, -80, 60);
    if (m.owes > 0) m.owes--;
    const party = P.party || W.party;
    if (P.kind === "vp" && /^(speak|hill|street)$/.test(k) && S && S.vpTask) { const r = S.vpTask(k); v.leaves = true; return (r && r.line) || sayAs(REPLY.yes, P, W); }
    if (k === "truth") return (S && S.truth ? S.truth(P.role) : "") || "Nothing you don't already know, " + sir() + ".";
    if (k === "withme") { if (P.role && S && S.nudge) S.nudge(P.role, m.with === W.day ? 0 : 6); m.with = W.day; return "I am, " + sir() + "."; }
    if (k === "vote" && party) safe(function () { Pol().act("praise", { target: party, by: "self", quiet: true, scale: 1.6 }); });
    if (k === "stop") { const C = safe(function () { return Pz().politicsStore().congress; }, null); if (C) C.impeach = Math.max(0, (C.impeach || 0) - 30); if (party) safe(function () { Pol().act("praise", { target: party, by: "self", quiet: true, scale: 1.6 }); }); }
    if (k === "back") { feel({ all: 1.2 }); news("back", (P.title && P.kind !== "met" && P.kind !== "biz" ? P.title + " " : "") + P.name + " stands with the President", ""); }
    if (k === "street" || k === "truce") feel({ all: 1.4 });
    if (k === "quiet") { feel({ all: 0.6 }); if (CBZ.cityGangAddStanding) safe(function () { CBZ.cityGangAddStanding(P.org, 10); }); }
    if (k === "name") return safe(function () { return Pz().bureauIntel(true); }, false) ? (function (q) { return q.den.charAt(0).toUpperCase() + q.den.slice(1); })(Pz().cellPlace()) + ". That's where the bombers are hiding." : "Nothing you'd care about this week.";
    if (k === "fund" && h && h.rec) { const n = 15000 + Math.round(like(whoIs(v), W) / 10) * 2500; h.rec.treasury = (h.rec.treasury || 0) + n; m.owes = 0; return money(n) + ". Just remember who helped you out."; }
    if (k === "bury") feel({ scandal: -6 });
    if (k === "fair") feel({ scandal: -2, all: 0.4 });
    if (k === "trade" && h) { safe(function () { CBZ.relations.event(h.id, P.org, "trade", 12); }); news("trade", shortName(P.org) + " and the President agree a trade deal", ""); }
    if (k === "peace") { const r = safe(function () { return CBZ.warroom.peace(); }, null); if (!r || !r.ok) return (r && r.why) || "My government says no."; }
    if (k === "word") {
      const A = safe(function () { return Pol().angriest(); }, null);
      return W.approval < 35 ? "They want you gone. Sorry, but you asked." : A && A.anger > 60 ? "The " + String(A.name).toLowerCase() + " hate you. Everybody else is just tired of all this." : "Most people think you're doing okay.";
    }
    return sayAs(REPLY.yes, P, W);
  }
  function offer(k, P, W, v, m, ped) {
    const h = seat(), rec = h && h.rec, S = PS();
    if (k === "pardon") { const x = held(P.org), r = x ? safe(function () { return Pol().pardon(x.sid); }, null) : null; if (!r || !r.ok) return "You can't even do that."; m.like += 22; m.owes++; return "You'll let him go today? Then I owe you one."; }
    if (k === "money") {
      const c = v.sum, T = CBZ.terms, B = T && T.of(ped), n = c && +c.n || 0; if (!c || !B) return "With what money?"; v.sum = null;
      const no = T.why([c], T.you(), B); if (no) return no.who && no.who.you ? "You don't have that, " + sir() + "." : no.line;
      // an honest man tells somebody
      if (tells(P, W, v, n)) return tellsAll(P, v);
      const r = T.run([c], T.you(), B); if (!r.ok) return r.line || "Keep it.";
      const w = Math.min(1.4, n / (P.kind === "met" ? 500 : P.kind === "crowd" ? 3000 : 20000));
      if (c.x === "treasury" || n >= 5000) safe(function () { Pol().act("bribe", { target: ped || { kind: "person", _desc: 1, name: P.name, title: P.title, notable: P.notable }, by: "self" }); });
      m.like = clamp(m.like + 18 * w, -80, 60); if (w >= 0.4) m.owes = clamp(m.owes + 1, 0, 3);
      if (P.role && S && S.nudge) S.nudge(P.role, Math.round(10 * w));
      return P.kind === "met" ? "That's a lot of money. Thank you." : w < 0.2 ? "I don't want your money." : "Okay. We never had this conversation.";
    }
    if (k === "job") {
      const role = v.post && safe(function () { return S.vacant(v.post); }, false) ? v.post : v.post ? null : vacancy();
      if (!role || !S || !S.appoint) return "That job doesn't exist.";
      if (like(whoIs(v), W) < 38) return "Work for you? No.";
      const r = S.appoint(role, { name: P.name, gender: P.gender, sid: P.sid, ideology: P.ideology || null, trait: like(whoIs(v), W) >= 70 ? "loyal" : "able" });
      if (!r || !r.ok) return (r && r.why) || "Somebody already has that job.";
      v.leaves = true;
      return r.rejected ? "The Senate voted me down. Thanks for trying." : "I'll take it. When do I start?";
    }
    // thanks, or more say for your own people
    if (P.role && S && S.nudge) { S.nudge(P.role, m.say === W.day ? 0 : 8); m.say = W.day; return "Thank you, " + sir() + ". I mean it."; }
    safe(function () { Pol().act("praise", { target: ped || { kind: "person", _desc: 1, name: P.name, title: P.title, notable: P.notable }, by: "self", quiet: P.notable < 0.6 }); });
    m.like = clamp(m.like + 7, -80, 60);
    return P.kind === "gang" ? "Don't you dare talk about me." : "That's nice of you to say.";
  }
  function resign(P, W, v, m) {
    const S = PS();
    if (P.role && S && S.dismiss) {
      const r = S.dismiss(P.role, { via: "face", ped: v.ped || null, walkOut: false });
      if (!r || !r.ok) { v.asks++; v.step = v.asks >= 4 ? "end" : "root"; return { line: (r && r.why) || "No." }; }
      return { line: r.line, end: true, how: "resigned" };
    }
    // he was elected: only a frightened man, or one who owes you, gives it up
    const F = fear(whoIs(v), W);
    if (F + m.owes * 15 > 70 && F > like(whoIs(v), W)) {
      const T = P.sid || { kind: "person", _desc: 1, name: P.name, title: P.title, notable: P.notable };
      news("resign", (P.title ? P.title + " " : "") + P.name + " resigns after meeting the President", "No reason was given");
      safe(function () { const C = Pz().politicsStore().congress, x = C && C.members.filter(function (q) { return q.sid === T; })[0]; if (x && x.status === "sitting") { x.status = "resigned"; C.seats[x.party] = Math.max(0, C.seats[x.party] - 1); C.vacant++; } });
      wrong(v.id, "scene", 40, 20);
      return { line: "Fine. You'll have my resignation in the morning.", end: true, how: "resigned" };
    }
    wrong(v.id, "scene", 14, 0);
    news("defy", P.name + " refuses to resign", "The President asked in private");
    v.step = "root"; v.asks++;
    return { line: "People voted for me. You don't get to ask that." };
  }
  // TAKE HIM AWAY: the Secret Service is asked, and they may say no
  // (city/politics.js order; the cuffs, the car and the cell are city/custody.js)
  function detain(P, W, v, m, ped) {
    const r = ped ? safe(function () { return Pol().order("ss", "detain", ped); }, null) : null;
    if (!r || !r.ok) {
      wrong(v.id, "threat", 30, 25);
      if (P.notable >= 0.6 && P.kind !== "gang") news("defy", "Agents refuse to detain " + P.name + " at the White House", "");
      return { line: "I'm leaving. Don't call me again.", agent: (r && r.line) || "No, " + sir() + ".", end: true, how: "stormed" };
    }
    return { line: P.kind === "gang" ? "I knew it." : "You can't do this. You can't!", agent: r.line, end: true, how: "detained" };
  }
  function bye(P, W, v) {
    if (v.leaves) return "Yes, sir. I'll get right on it.";
    if (P.kind === "crowd") return v.heard ? "I'll tell them you listened. I can't promise it'll change anything." : "So I'm supposed to go back out there and tell them nothing?";
    const L = like(whoIs(v), W);
    return P.role ? "Yes, " + sir() + "." : L >= 55 ? "Good to see you. Really." : L >= 35 ? "We'll see." : "I'll see myself out.";
  }
  const m0 = function (v) { return mem(v.id); };
  // what he says as he stops in front of you
  function hello(v) {
    const P = faceOf(v), W = world(), L = like(whoIs(v), W);
    if (!P) return "";
    if (P.kind === "adviser") return CBZ.presPhone.briefing(v.id)?.line || "You wanted to see me?";
    if (P.kind === "state" && ST()) return ST().hello(v);
    if (v.sub) return "I speak for " + surname(P.boss) + ". Go ahead.";
    if (P.kind === "vp") return (PS() && PS().vpOpinion ? PS().vpOpinion() : "") || "You asked for me?";
    if (v.kept) return "I've been waiting out there a long time.";
    if (P.role) return L < 35 ? "Yes?" : "You wanted to see me, " + sir() + ".";
    if (P.kind === "crowd") { v.heard = true; m0(v).like = clamp(m0(v).like + 4, -80, 60); return (P.souls > 1 ? "There are " + P.souls + " of us out there. " : "They picked me to come talk to you. ") + (P.ask || "You know what we want, right?"); }
    if (P.kind === "gang") return L < 45 ? "You've got five minutes." : "Nice house. What do you need?";
    if (P.kind === "press") return "Is this on the record?";
    if (P.kind === "envoy") return L < 40 ? "My government is not happy with you." : "It's good to finally sit down with you.";
    if (P.kind === "rival") return "So this is the Oval Office, huh? What do you want?";
    if (P.kind === "met") return "I can't believe I'm in here. What did you want to talk about?";
    return L < 40 ? "I'll listen, but I'm not promising you my support." : "Good to see you. What can I do?";
  }

  // THE CONVERSATION: he speaks, and you say what you want to him (city/sayline.js). A question of HIS has Accept and Reject under it
  // (campaign_ui.js: buttons on a phone, E / hold E with keys)
  let TALK = null, EARS = false;
  function talk(v, ped, done) {
    const UI = CBZ.campaignUI, P = faceOf(v);
    if (!UI || !UI.say || !P || !ped) { done("silent"); return; }
    v.ped = ped; v.step = "root"; v.asks = 0;
    let over = false, asked = 0, swap = false;
    const fin = function (how) { if (over) return; over = true; v.ped = null; if (TALK === me) TALK = null; done(how); };
    v.stop = function () { over = true; v.ped = null; if (TALK === me) TALK = null; if (UI.clearDialogue) safe(function () { UI.clearDialogue(); }); };
    const alive = function () { return !over && !ped.dead && !(CBZ.custody && CBZ.custody.holds && safe(function () { return CBZ.custody.holds(ped); }, false)); };
    const speak = function (line, next) {
      if (!line) { next(); return; }
      if (CBZ.sayThen) CBZ.sayThen(ped, line, function (last) { next(last); }); else next(line);
    };
    const put = function (line) {
      if (!alive()) return;
      const L = menu(v);
      if (!L.length || v.step === "end") { close(line); return; }
      let pr = null;
      const D = ["left", "right", "up"];
      try { pr = UI.say(P.name, line || "", L.map(function (c, i) { return { id: c.id, label: c.label, dir: D[i] }; }), { actor: ped, timeout: false }); } catch (e) { pr = null; }
      if (!pr || !pr.then) { fin("silent"); return; }
      /* HE CAN TAKE HIS TIME, AND NOT FOR EVER. No bar runs out before a man he sent for; but while the General stood there with
         three answers over him nobody else came in, the Chief with the crowd at the gate least of all (page, r75). After a
         minute and a quarter without a word he goes by himself. */
      const n = ++asked; setTimeout(function () { if (n !== asked || !alive() || !UI.clearDialogue) return; sayOnce(ped, "You're busy, sir. Another time."); safe(function () { UI.clearDialogue(); }); }, 75000);
      pr.then(function (c) {
        asked++;
        if (swap) { swap = false; return; }
        if (!alive()) return;
        if (c == null || c === "silence") { fin("silent"); return; }
        if (c === "say") { if (CBZ.sayLine) CBZ.sayLine.open(ped); put(""); return; }
        does(String(c));
      });
    };
    const does = function (c) {
      const r = act(v, c, ped) || {};
      if (r.agent) agentSays(r.agent);
      if (r.end) { if (r.line) sayOnce(ped, r.line); fin(r.how || "done"); return; }
      if (!r.line) { put(""); return; }
      speak(r.line, put);
    };
    // what you say to him on the line: his to answer if it is a thing between the two of you, and a deal like any other if it is not
    const me = { v: v, ped: ped, hear: function (s) {
      if (!alive()) return false; const c = read(v, s); if (!c) { asked++; return false; }
      asked++; swap = true; safe(function () { UI.clearDialogue(); }); setTimeout(function () { swap = false; if (alive()) does(c); }, 700 + Math.min(1200, s.length * 12)); return true;
    } };
    TALK = me; if (!EARS && CBZ.sayLine && CBZ.sayLine.hear) { EARS = true; CBZ.sayLine.hear(function (s, B) { return !!(TALK && B && B.ped === TALK.ped && TALK.hear(s)); }); }
    const close = function (line) { if (line) sayOnce(ped, line); fin("done"); };
    speak(hello(v), put);
  }
  function sayOnce(ped, line) { if (CBZ.citySay) safe(function () { CBZ.citySay(ped, line, "#e8e2cf", Math.min(5, 1.8 + line.length * 0.05)); }); }
  function agentSays(line) {
    const h = seat(), D = h && CBZ.protection && CBZ.protection.get ? safe(function () { return CBZ.protection.get("off_" + h.id); }, null) : null;
    const P = CBZ.player, L = (D && D.memberPedRefs) || [];
    let b = null, bd = 1e9;
    L.forEach(function (q) { if (!q || q.dead || !q.pos || !P) return; const d = Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z); if (d < bd) { bd = d; b = q; } });
    if (b) sayOnce(b, line);
  }

  // ---- how it ended -----------------------------------------------------------
  /* done / silent   he said his goodbye and goes
     kept            he waited outside and you never came
     walkedout       you left the room while he was talking
     detained / died / stormed / resigned / turnedback (the gate closed)
     hunted          you had your men go for him, and he ran */
  function ended(v, how, o) {
    const hurt = how === "died" || how === "detained";
    if (!v || v.over === how || (v.over && !hurt)) return;        // (a visit already over can still end worse)
    v.over = how;
    if (String(v.id).indexOf("state:") === 0 && ST()) { safe(function () { ST().ended(v, how); }); emit("meeting", { phase: "ended", id: v.id, name: (v.head && v.head.name) || "", how: how, text: "" }); return; }
    const Pc = v.id === "crowd" ? v.P : null;
    const L = diary(), i = L.indexOf(v); if (i >= 0) { L.splice(i, 1); keep(); }
    // he was in here and goes back to them with nothing: that is what they hear
    if (Pc && !hurt && !v.told && /^(done|silent|kept|walkedout|stormed)$/.test(how)) told(v, "refused");
    const P = Pc || who(v.id) || { id: v.id, name: (v.sub && v.sub.name) || (o && o.name) || "", notable: 0.3, kind: "met" };
    const name = v.sub ? v.sub.name : P.name, m = mem(v.id), d = day();
    if (how === "kept") { wrong(v.id, "waited", 12, 0); if (P.notable >= 0.6 && P.kind !== "gang" && !P.role) news("snub", "President keeps " + P.name + " waiting, then doesn't show", ""); if (P.role && PS() && PS().nudge) PS().nudge(P.role, -4); }
    else if (how === "walkedout") { wrong(v.id, "waited", 8, 0); if (P.role && PS() && PS().nudge) PS().nudge(P.role, -3); }
    else if (how === "hunted") {                                        // he ran for his life out of your office, and he knows whose men they were
      M().trap.push({ day: d, w: v.sub ? 0.6 : 0.9, how: how, name: name }); if (M().trap.length > 8) M().trap.shift();
      wrong(v.id, "threat", 45, 45);
    } else if (how === "detained" || how === "died") {
      const broke = m.word != null && d - m.word <= 3;
      M().trap.push({ day: d, w: (how === "died" ? 1.6 : 1) * (broke ? 1.3 : 1) * (v.sub ? 0.7 : 1), how: how, name: name });
      if (M().trap.length > 8) M().trap.shift();
      wrong(v.id, broke ? "broke" : "scene", 40, 40);
      if (P.kind === "gang" && CBZ.cityGangAddStanding) safe(function () { CBZ.cityGangAddStanding(P.org, broke ? -45 : -30); });
      if (P.kind === "envoy" && seat() && CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(seat().id, P.org, "insult", 35); });
    } else if (how === "done" || how === "silent") {
      if (v.cameras) { news("meet", "President meets " + P.name + " at the White House", "They spoke on camera"); feel({ all: 0.5 }); }
      m.like = clamp(m.like + 1, -80, 60);
    }
    emit("meeting", { phase: "ended", id: v.id, name: name, how: how, text: name + ": " + how });
  }

  // thrown out of office: nobody comes to see you there any more (nobody holds it
  // against you either: it is not you who sends them home)
  if (CBZ.presidency && CBZ.presidency.on) CBZ.presidency.on("ousted", function () { visits().forEach(function (v) { ended(v, "ousted"); }); });

  CBZ.presidentMeet = {
    people: people, who: who, answerFor: answerFor, ask: ask, pay: pay, declined: declined,
    visits: visits, expected: expected, due: due, place: place, faceOf: faceOf, bodyOf: bodyOf,
    hello: hello, menu: menu, act: act, read: read, words: words, talk: talk, ended: ended,
    phoneThreat: function (id) {
      const P = who(id);
      if (!P) return null;
      const friendly = like(P, world()) >= 65;
      wrong(P.id, "threat", 18, 22);
      if (P.role && PS() && PS().nudge) PS().nudge(P.role, -14);
      const target = { kind: "person", _desc: 1, name: P.name, title: P.title, notable: P.notable };
      const out = threatened(P, null, target);
      if (P.kind === "press") return "You know that was on the record, right?";
      if (P.kind === "crowd") return "I'm putting you on speaker. Let them all hear it.";
      if (friendly) return "I stood up for you. I won't make that mistake again.";
      if (fear(P, world()) >= 45) return "All right. Just leave my family out of this.";
      if (P.role) return "I work for you, sir. You don't have to talk to me like that.";
      return out ? "Great. That's going on the front page." : "My lawyer will be in touch.";
    },
    memory: function (id) { return id ? Object.assign({}, mem(id)) : M(); },
    trapped: trapped,
    audit: function () { return { people: people().length, coming: diary().map(function (v) { return v.id + ":" + v.state; }), trapped: +trapped().toFixed(2) }; },
    _like: function (id) { const P = who(id); return P ? like(P, world()) : null; }, _fear: function (id) { const P = who(id); return P ? fear(P, world()) : null; }, _world: world,
  };
})();
