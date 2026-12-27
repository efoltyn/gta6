/* ============================================================
   city/sentmen.js — GO AND GET HIM. An order about somebody who is not here.

   OWNER: "when I order someone killed or detained it's realer".

   WHAT WAS WRONG. An order worked on the man you were looking at and on
   nobody else. The one way to reach further (city/politics.js order) sent
   nobody: a kill got "Yes, sir." and nothing happened, and an arrest across
   town was over in the same instant (custody.js offscreen: the body gone, the
   record says "held").

   NOW you say it to the head of a service (the General, the Bureau Director,
   the Commissioner, the CIA, the Secret Service Director), at your desk or on
   the telephone, and HE DECIDES (answer): what he thinks of you, how afraid he
   is, who the man is, and what you ask. Then his men go. A TEAM is one record:

     forming   they get their things, at their own building
     drive     by road (systems/roadgraph.js), at a car's speed. When their
               building is at the other end of the country (6 km from the one
               station downtown to the Capitol: 400 s, seen in the page
               2026-12-22), the car of theirs that is nearest gets the call:
               it is LONG metres of road away from him
     there     they get out where he is, or where he lives. He is found, or not
               (city/manhunt.js), and it is an arrest (city/custody.js) or a
               killing (city/orders.js) like any other
     back      the same road; a prisoner is in the back of that car, and only
               when it arrives is he in a cell

   NEAR YOU IT IS REAL: from 175 m on it is a car with men in it. You can
   follow it, stand in its way, shoot at it, or be there first. FAR FROM YOU it
   takes the same time and can go wrong in the same ways (resolve).

   THE MAN HIMSELF is where he is: his own body if he has one anywhere, else his
   address (whereIs): the gang's house, the Capitol by day, the Governor's
   residence, his own door. His body is made there when somebody gets there.

   You are told by the one you gave the order to, in his own words, on your
   telephone. What was asked, by whom it was refused and how it ended is kept
   (president_meet.js memory().orders): others read it.

   PUBLIC: CBZ.sentMen = { ask, answer, names, send, fetch, callOff, warn,
             out, whereIs, target, targets, heads, audit }
   Check: node tools/sentmen-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.sentMen) return;
  const g = CBZ.game || (CBZ.game = {});

  const HEADS = { general: "army", bureau: "fbi", police: "police", cia: "cia", ss: "ss" };
  const TEAM = {
    army: { job: "soldier", car: "guest", n: 4, site: "defence" }, fbi: { job: "federal agent", car: "guest", n: 3, site: "agency" }, cia: { job: "federal agent", car: "guest", n: 3, site: "agency" },
    police: { job: "police officer", car: "police", n: 3 }, ss: { job: "secret service", car: "guest", n: 3 },
  };
  const SEATS = ["driver", "shotgun", "rearR", "rearL"];
  const NEAR = 175, FAR = 240;        // m from you: a car with men in it / a row of numbers again
  const VMAX = 17;                    // m/s: they are in a hurry, in town
  const LONG = 1300;                  // m of road: the most a car is sent for
  const OUT = [], DEAD = [];          // teams on their way; people killed where you were not, whose bodies lie there
  let CLOCK = 0, SEQ = 0, saved = null;

  // ---- everybody else's facts -------------------------------------------------------
  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function hash(s) { s = String(s); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function h01(s) { return (hash(s) % 100000) / 100000; }
  const Meet = function () { return CBZ.presidentMeet || null; }, Pol = function () { return CBZ.politics || null; }, PS = function () { return CBZ.presidentStaff || null; };
  const K = function () { return (CBZ.motorcade && CBZ.motorcade.kit) || null; };
  function seat() { const p = CBZ.presidency; return p && p.seat ? safe(function () { return p.seat(); }) : null; }
  function day() { return safe(function () { return CBZ.worldDay() | 0; }, 0); }
  function hour() { const m = Meet(), w = m && m._world ? safe(function () { return m._world(); }) : null; return w && isFinite(w.hour) ? w.hour : 12; }
  function sir() { const P = CBZ.player; return ((P && P.gender) || g.playerGender) === "f" ? "ma'am" : "sir"; }
  function unseen(p, min) { return !CBZ.leave || !CBZ.leave.unseen || !!safe(function () { return CBZ.leave.unseen({ x: p.x, y: p.y || 0, z: p.z }, { minDistance: min == null ? 25 : min }); }, false); }
  function dYou(p) { const P = CBZ.player; return P && P.pos ? hyp(P.pos.x, P.pos.z, p.x, p.z) : 1e9; }
  function him(P) { return P.gender === "f" ? "her" : "him"; }
  function he(P) { return P.gender === "f" ? "She" : "He"; }
  function surname(P) { const a = String(P.name || "").trim().split(/\s+/); return a[a.length - 1] || "the target"; }
  function emit(k, d) { const p = CBZ.presidency; if (p && p.emit) safe(function () { p.emit(k, d); }); }
  function desc(P) { return { kind: "person", _desc: 1, name: P.name, title: P.title || "", notable: P.notable, gender: P.gender, sid: P.sid || null, role: P.role || null, inst: P.role && HEADS[P.role] || null,
    gang: P.kind === "gang" ? P.org : null, lawless: P.kind === "gang", justified: P.kind === "ruler" && P.enemy ? 1 : P.kind === "gang" ? 0.5 : P.wanted ? 0.6 : 0, member: P.kind === "sen" ? P.sid : null, party: P.party || null, ideology: P.ideology || "dem", witnesses: 0 }; }

  // ================================================================
  //  WHERE HE IS
  // ================================================================
  // the Capitol, the residence: where he comes out, and the room he sits in
  function site(id) { const L = CBZ.govComplexes || []; for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) { const s = L[i], q = s.gate || (isFinite(s.cx) ? { x: s.cx, z: s.cz } : null); return q ? { x: q.x, y: 0, z: q.z, inn: s.seatPoint ? { x: s.seatPoint.x, y: s.seatPoint.y || 0, z: s.seatPoint.z } : null } : null; } return null; }
  function doorOf(lot) { const d = lot && lot.building && lot.building.door; return d && isFinite(d.x) ? { x: d.x + (d.nx || 0) * 1.6, y: 0, z: d.z + (d.nz || 0) * 1.6, inn: d.nx || d.nz ? { x: d.x - d.nx * 1.8, y: 0, z: d.z - d.nz * 1.8 } : null } : lot && isFinite(lot.cx) ? { x: lot.cx, y: 0, z: lot.cz } : null; }
  // the same door every time: his address is as fixed as his name
  function homeOf(P, cache) {
    const A = (CBZ.city && CBZ.city.arena) || CBZ.city || {};
    const L = cache?.homes || (A.lots || []).filter(function (l) { return l && !l.demolished && l.building && l.building.home && doorOf(l); });
    if (cache) cache.homes = L;
    return L.length ? Object.assign(doorOf(L[hash("home:" + (P.sid || P.name)) % L.length]), { what: "home" }) : null;
  }
  function position(b) { return b?._dormant && CBZ.cityPersonXZ ? CBZ.cityPersonXZ(b) : b?.pos; }
  function whereIs(P, cache) {
    if (!P) return null;
    const m = Meet(), b = P.body && !P.body.dead && !P.body._gone ? P.body : m && m.bodyOf ? safe(function () { return m.bodyOf(P); }) : null;
    if (b?.pos && !b.dead) { const q = position(b); return { x: q.x, y: b.pos.y || 0, z: q.z, body: b, what: "seen" }; }
    if (P.kind === "gang" && CBZ.cityGangHQ) { const q = safe(function () { return CBZ.cityGangHQ(P.org); }); if (q) return { x: q.x, y: 0, z: q.z, what: "house" }; }
    const h = hour(), work = h >= 8.5 && h < 18.5;
    if (P.kind === "gov") { const q = site("governor"); if (q) return Object.assign(q, { what: "residence" }); }
    if (work && (P.kind === "sen" || P.kind === "rival")) { const q = site("capitol"); if (q) return Object.assign(q, { what: "Capitol" }); }
    return homeOf(P, cache) || (function () { const q = site("cityhall"); return q ? Object.assign(q, { what: "City Hall" }) : null; })();
  }
  // where a service sets out from
  function baseOf(inst) {
    const T = TEAM[inst] || TEAM.police;
    if (inst === "ss") { const O = CBZ.presidentOffice, G = O && O._gateway ? safe(function () { return O._gateway(); }) : null; if (G) return { x: G.stand.x, y: 0, z: G.stand.z + 12 }; }
    const s = T.site ? site(T.site) : null;
    if (s) return s;
    const st = CBZ.cityPoliceStation ? safe(function () { return CBZ.cityPoliceStation(); }) : null;
    const base = (Number.isFinite(st?.x) ? st : st?.kerb) || CBZ.frontier?.jailAt?.();
    return Number.isFinite(base?.x) && Number.isFinite(base?.z) ? { x: base.x, y: 0, z: base.z } : null;
  }

  // The map and the verbal order use the same people. Frontier's ruler
  // already has a body, even while sleeping out of draw range. Never make
  // a second one at a random home, or substitute an office's next holder.
  function ruler(i) {
    const F = CBZ.frontier, Q = F?.realm, t = F?.towns?.[i], b = t?.mayor;
    if (!i || !Q || !b?.pos || b.frontierMayor !== i || b._stale || b._gone || b.dead ||
        Q.yours(i) || F.taken?.now?.i === i || F.under?.sheltered?.(i) || F.mayors?.[i]?.[0] !== b.name) return null;
    const cid = Q.id(i), title = Q.head(i) === i ? "Mayor" : "Governor";
    return { id: "ruler:" + i, kind: "ruler", org: i, sid: b._sid || null, name: b.name, gender: b.gender,
      body: b, title: title + " of " + Q.short(i), notable: 0.9, enemy: CBZ.warroom?.enemy?.() === cid };
  }
  function visitor(id) {
    const S = CBZ.stateVisit, v = S?.state?.(), b = S?.ped?.();
    if (!v?.cid || id !== "state:" + v.cid || !["greet", "inside", "toCar"].includes(v.phase) ||
        !b?.pos || Number.isInteger(b.frontierMayor) || b.inCar || b._cbzSeat) return null;
    const q = S.person(v.cid);
    return q && q.name === b.name && (!q.sid || q.sid === b._sid) ? { ...q, body: b } : null;
  }
  function named(id) {
    if (typeof id !== "string") return null;
    if (id.startsWith("ruler:")) return ruler(Number(id.slice(6)));
    if (id.startsWith("state:")) return visitor(id);
    if (id.startsWith("met:") && CBZ.cityDialogue?.contacts) {
      const c = CBZ.cityDialogue.contacts().find(c => "met:" + c.id === id);
      return c ? contact(c) : null;
    }
    return Meet()?.who?.(id) || null;
  }
  function invalidBody(b) {
    return !!b && (b === CBZ.player || b === CBZ.city?.playerActor || b.player || b.isPlayer || b.child ||
      b.dead || b._gone || b._stale || b._custodyExit || b.restraint || b._custody || b.arrested ||
      b.detained || b.jailed || CBZ.custody?.holds?.(b));
  }
  function same(a, b) {
    return !!a && !!b && a.id === b.id && a.name === b.name && (a.sid || null) === (b.sid || null);
  }
  function contact(c) {
    if (!c?.name || c.name === "them") return null;
    // Dialogue records created before a stable ledger id use an identity
    // or the actor's original spawn key. Do not take a namesake instead.
    let b = null;
    if (!c.sid && /^(id|px):/.test(c.id)) {
      const matches = p => !!p && p.name === c.name && (p._identityId != null ?
        "id:" + p._identityId === c.id : p._roleSeedX != null &&
        "px:" + Math.round(p._roleSeedX * 4) + ":" + Math.round(p._roleSeedZ * 4) === c.id);
      b = CBZ.cityPersonsEach ? CBZ.cityPersonsEach(matches) : CBZ.cityPeds?.find(matches);
      if (!b) return null;
    }
    return { id: "met:" + c.id, kind: "met", name: c.name, body: b, sid: c.sid || b?._sid, gender: c.gender || b?.gender,
      title: c.friend ? "Friend" : c.org || "", notable: 0.1 };
  }
  function matchesBody(P, b) {
    if (!b) return true;
    // A posted officer gets a temporary pedestrian id from the scene.
    if (P.role && (b._presOfficer || b._presStaff) === P.role) return b.name === P.name;
    return P.sid && b._sid ? b._sid === P.sid || b._congress === P.sid : b.name === P.name;
  }
  function locate(P, role, cache) {
    if (!P?.name || !P.id || P.id === role || P.role === role || P.sid === "player" || P.dead ||
        /^(someone|somebody|you)$/i.test(P.name) || invalidBody(P.body) || onHim(P)) return null;
    if (P.sid && (CBZ.cityLedgerEntry?.(P.sid)?.dead || invalidBody(CBZ.cityLedgerLive?.(P.sid)))) return null;
    const boss = cache?.boss || PS()?.person?.(role);
    if (P.sid && P.sid === boss?.sid) return null;
    const at = whereIs(P, cache), b = at?.body;
    if (!Number.isFinite(at?.x) || !Number.isFinite(at.z) || invalidBody(b) ||
        (P.kind === "crowd" && !b) || !matchesBody(P, b) || b?._presOfficer === role || b?._presStaff === role) return null;
    if (book().some(r => r.how === "killed" && (r.sid && P.sid ? r.sid === P.sid : r.id === P.id && r.name === P.name))) return null;
    const held = cache?.held || CBZ.custody?.held?.() || [];
    if (held.some(r => r.sid && P.sid ? r.sid === P.sid : r.name === P.name)) return null;
    return { person: P, at };
  }
  function target(id, role) {
    return typeof id === "string" && seat() ? locate(named(id), role) : null;
  }
  function targets(role) {
    if (!seat() || !HEADS[role] || !baseOf(HEADS[role])) return [];
    let roster = [...(Meet()?.people?.() || [])];
    const seen = new Set(), list = [], cache = { held: CBZ.custody?.held?.() || [], boss: PS()?.person?.(role) };
    const v = CBZ.stateVisit?.state?.();
    if (v?.cid) roster.unshift(visitor("state:" + v.cid));
    for (const town of CBZ.frontier?.towns || []) if (town?.id) roster.unshift(ruler(town.id));
    // Meetings use only the last six. A saved contact remains a person.
    if (CBZ.cityDialogue?.contacts) {
      roster = roster.filter(p => p?.kind !== "met");
      for (const c of CBZ.cityDialogue.contacts()) roster.push(contact(c));
    }
    for (const P of roster) {
      const entry = locate(P, role, cache);
      if (!entry) continue;
      const key = entry.person.sid || entry.at.body || entry.person.id;
      if (!seen.has(key)) { seen.add(key); list.push(entry); }
    }
    return list;
  }

  // ================================================================
  //  HE DECIDES
  // ================================================================
  const NO = {
    kill: { army: "That is not a soldier's job, {s}.", police: "I'm a policeman, {s}. No.", fbi: "I didn't hear that, {s}.", cia: "Not this one, {s}.", ss: "We keep people alive, {s}. No." },
    detain: { army: "Not without a war, {s}.", police: "On what charge? I can't, {s}.", fbi: "There's no case, {s}. No.", cia: "That's not ours to do, {s}.", ss: "I can't do that to {n}, {s}." },
    men: "I asked them. Nobody will go, {s}.", self: "You're asking me to arrest myself?", mine: "Not one of mine, {s}.",
  };
  const YES = { kill: { army: "You'll hear from me.", police: "I'll see to it.", fbi: "It'll look like something else.", cia: "It'll be quiet.", ss: "Understood." }, detain: { army: "They're moving now.", police: "I'm sending a car.", fbi: "My people are leaving now.", cia: "We'll pick {o} up.", ss: "They're on their way, {s}." } };
  function fill(t, P) { return String(t).replace(/\{s\}/g, sir()).replace(/\{n\}/g, surname(P)).replace(/\{o\}/g, him(P)); }
  /* answer(role, id, verb): what he says, and why. It changes nothing, so the
     check can ask it anything, and the same question today gets the same answer. */
  function answer(role, P, verb) {
    const inst = HEADS[role], m = Meet();
    if (!inst || !P) return { ok: false, why: "gone", line: "Who?" };
    if (P.role === role) return { ok: false, why: "self", line: NO.self };
    const L = m && m._like ? safe(function () { return m._like(role); }, 55) : 55, F = m && m._fear ? safe(function () { return m._fear(role); }, 10) : 10;
    const rec = Pol() && Pol().person ? safe(function () { return Pol().person(role); }) : null, trait = rec && rec.trait;
    const T = desc(P), kill = verb === "kill", n = P.notable == null ? 0.3 : P.notable;
    // what it takes to say yes to this: his name on it, and whether the man had it coming
    const need = (kill ? 50 + n * 24 : 26 + n * 16) - T.justified * 30 + (P.role ? 12 : 0) + (P.role && HEADS[P.role] === inst ? 12 : 0);
    // A federal service will consider an organised crime boss on day one.
    // A domestic political opponent still takes personal loyalty or fear.
    const mandate = kill && P.kind === "gang" && (inst === "cia" || inst === "fbi") ? 5 : 0;
    const will = L * 0.75 + F * 0.3 + mandate + (trait === "loyal" ? 14 : trait === "able" ? -6 : 0);
    const out = function (ok, why, line) { return { ok: ok, why: why, line: fill(line, P), will: Math.round(will), need: Math.round(need), like: Math.round(L) }; };
    if (will < need) {
      if (kill && P.kind === "ruler" && !P.enemy) return out(false, "him", "We're not at war with " + CBZ.frontier.realm.short(P.org) + ", {s}.");
      if (kill && P.kind === "state") return out(false, "him", "We invited {n} here under our protection.");
      if (kill && P.role) return out(false, "him", "I won't turn on my own cabinet, {s}.");
      if (kill && P.kind === "sen") return out(false, "him", "I won't have a member of Congress killed, {s}.");
      return out(false, "him", (NO[kill ? "kill" : "detain"])[inst]);
    }
    // he would; his people are asked next (city/politics.js knows how each service stands)
    const p = Pol() && Pol().refusalChance ? safe(function () { return Pol().refusalChance(inst, verb, T); }, 0) : 0;
    if (h01("men:" + role + ":" + P.id + ":" + verb + ":" + day()) < p * 0.5) return out(false, "men", NO.men);
    return out(true, "yes", (YES[kill ? "kill" : "detain"])[inst]);
  }
  // what was asked of whom, and what came of it: one list, in the presidency's own save
  // (city/known.js keeps it, and what is known of each)
  function book() { if (CBZ.known) return CBZ.known.book(); const m = Meet(), M = m && m.memory ? m.memory() : (g._sentStub || (g._sentStub = {})); return M.orders || (M.orders = []); }
  function note(o) { if (CBZ.known) return CBZ.known.note(o); const L = book(); L.push(o); while (L.length > 24) L.shift(); return o; }
  function inCell(P) { const m = Meet(); return !!(m && m.answerFor && safe(function () { return m.answerFor(P.id).why === "held"; }, false)); }

  // THE ORDER ITSELF, said to a man who can say no
  function ask(role, id, verb, selected) {
    const m = Meet();
    let P = verb === "kill" ? target(id, role)?.person : m && m.who ? safe(function () { return m.who(id); }) : null;
    if (selected && !same(P, selected)) return { ok: false, line: "That person is no longer available." };
    // The short meeting list omits older contacts. Look them up by the
    // phone's stable id so an order never attaches to a replacement.
    if (typeof id==="string" && id.startsWith("met:") && verb==="detain") {
      const c=(CBZ.cityDialogue?.contacts?.()||[]).find(c=>"met:"+c.id===id);
      if(c)P={id,kind:"met",name:c.name,sid:c.sid,gender:c.gender,title:"Contact",notable:.1,
        body:(CBZ.cityPeds||[]).find(b=>!b.dead&&!b._gone&&!b._custodyExit&&(c.sid?b._sid===c.sid:b.name===c.name))};
    }
    verb = verb === "kill" ? "kill" : "detain";
    if (!P || !HEADS[role] || !seat()) return { ok: false, line: "Who?" };
    if (inCell(P)) return { ok: false, line: "We have " + him(P) + " already." };
    const on = onHim(P);
    if (on) return { ok: false, line: "They're already on their way." };
    const a = answer(role, P, verb), S = PS(), who = S && S.person ? safe(function () { return S.person(role); }) : null;
    const rec = note({ day: day(), id: P.id, sid: P.sid || null, name: P.name, gender: P.gender, notable: P.notable, verb: verb, to: role, toName: who && who.name || "", said: a.ok ? "yes" : "no", why: a.why, how: a.ok ? null : "refused" });
    if (!a.ok) {
      // being asked is a wound: him, and his service when it was his men who said no
      if (S && S.nudge) safe(function () { S.nudge(role, verb === "kill" ? -7 : -2); });
      if (a.why === "men" && Pol() && Pol().instNudge) safe(function () { Pol().instNudge(HEADS[role], -3); });
      emit("order-refused", { inst: HEADS[role], verb: verb, target: P.name, by: role, name: rec.toName, line: a.line });
      // one who does not like you does not keep it to himself
      if (CBZ.known && a.like < 45 && h01("tells:" + role + P.id + day()) < (verb === "kill" ? 0.75 : 0.4)) { rec.role = role; CBZ.known.deed({ verb: verb, how: "refused", P: P, desc: desc(P), rec: rec, by: "president", inst: HEADS[role], tellers: [{ role: role, name: rec.toName }] }); }
      return { ok: false, line: a.line, refused: true, why: a.why };
    }
    const o = send(P, verb, HEADS[role], { role: role, rec: rec });
    if (!o) { rec.how = "nowhere"; return { ok: false, line: "Nobody knows where " + (P.gender === "f" ? "she" : "he") + " is, " + sir() + "." }; }
    return { ok: true, line: a.line, id: o.id };
  }
  // who you would name to him: whoever is against you comes first
  function names(role) {
    const m = Meet();
    if (!m || !m.people) return [];
    return safe(function () { return m.people(); }, []).filter(function (P) { return P && P.role !== role && !onHim(P) && !inCell(P); })
      .map(function (P) { const L = m._like ? safe(function () { return m._like(P.id); }, 50) : 50; return { P: P, v: L - P.notable * 14 + (P.role ? 14 : 0) + (P.kind === "met" || P.kind === "envoy" ? 12 : 0) }; })
      .sort(function (a, b) { return a.v - b.v; }).map(function (q) { return { id: q.P.id, name: q.P.name, title: q.P.title, gender: q.P.gender }; });
  }
  // the record's own words (city/known.js): killed, detained, refused, lost, and what became of the rest
  function word(h) { return h === "held" ? "detained" : h; }
  function onHim(P) { for (let i = 0; i < OUT.length; i++) if (OUT[i].state !== "back" && (OUT[i].P.id === P.id || (P.sid && OUT[i].P.sid === P.sid))) return OUT[i]; return null; }

  // ================================================================
  //  THE TEAM
  // ================================================================
  function send(P, verb, inst, o) {
    o = o || {};
    const from = o.from || baseOf(inst), w = whereIs(P);
    if (!from || !w) return null;
    const T = TEAM[inst] || TEAM.police;
    const q = { id: ++SEQ, P: P, verb: verb, inst: inst, role: o.role || null, rec: o.rec || null, act: o.act !== false, state: "forming", t: 0, wait: o.wait != null ? o.wait : 8 + h01("form:" + P.id + day()) * 9,
      n: T.n, x: from.x, z: from.z, from: from, to: { x: w.x, y: w.y || 0, z: w.z, what: w.what, inn: w.inn || null }, path: null, s: 0, v: 0, car: null, men: [], body: w.body || null, job: null,
      warned: false, result: null, held: null, blockT: 0, slowT: 0, hp: null, said: {} };
    if (verb === "kill" && q.role) {
      q.P = { ...P };
      q.country = seat()?.id;
      const head = o.director || PS()?.person?.(q.role);
      q.director = head && { name: head.name, sid: head.sid };
    }
    OUT.push(q); keep();
    emit("sent-men", { phase: "sent", id: q.id, name: P.name, verb: verb, inst: inst });
    return q;
  }
  // somebody in the world, taken by a service from across town (custody.js take)
  function fetch(t, inst, o) {
    if (!t || !t.pos) return null;
    const P = { id: "ped:" + (t._sid || t.name || SEQ), kind: "ped", name: t.name || "the man", title: "", gender: t.gender || "m", sid: t._sid || null, notable: t.nameKnown ? 0.4 : 0.15, wanted: (t.npcWanted | 0) > 0, body: t };
    const on = onHim(P);
    return on || send(P, "detain", TEAM[inst] ? inst : "police", { act: !!(o && o.act), wait: 4, custody: o });
  }
  function tell(o, k, line) {
    if (o.said[k] || o.mute) return;
    o.said[k] = true;
    const S = PS(), who = o.role && S && S.person ? safe(function () { return S.person(o.role); }) : null;
    if (o.role && CBZ.cityPhoneNotify) safe(function () { CBZ.cityPhoneNotify({ app: "messages", from: (who && who.name) || "Dispatch", text: line }); });
    emit("sent-men", { phase: k, id: o.id, name: o.P.name, verb: o.verb, inst: o.inst });
  }
  function route(a, b) {
    const kit = K(), RG = CBZ.roadGraph;
    const R = kit && kit.roadRoute ? safe(function () { return kit.roadRoute(a, b); }) : null, pts = R && R.pts && R.pts.length > 1 ? R.pts : [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
    if (RG && RG.path) {
      const P = safe(function () { return RG.path(pts, R && R.radii && R.radii.length === pts.length ? R.radii : pts.map(function () { return 6; })); });
      if (P && P.len > 1) { const c = safe(function () { return P.caps(VMAX, 3.4, 3.2, 1); }); return { len: P.len, at: function (s) { return RG.pathAt(P, s); }, cap: function (s) { return c ? RG.capAt(P, s, c) : VMAX; } }; }
    }
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + hyp(pts[i].x, pts[i].z, pts[i - 1].x, pts[i - 1].z));
    const len = L[L.length - 1];
    return { len: len, cap: function (s) { return Math.min(VMAX, Math.max(2.5, Math.sqrt(2 * 3 * Math.max(0, len - s)))); }, at: function (s) { let i = 1; while (i < pts.length - 1 && L[i] < s) i++; const A = pts[i - 1], B = pts[i], f = Math.max(0, Math.min(1, (s - L[i - 1]) / (L[i] - L[i - 1] || 1))); return { x: A.x + (B.x - A.x) * f, z: A.z + (B.z - A.z) * f, h: Math.atan2(B.x - A.x, B.z - A.z) }; } };
  }

  // ---- near you: a car, and people in it -------------------------------------------
  function make(o, q) {
    const kit = K(), T = TEAM[o.inst] || TEAM.police;
    if (!kit || !kit.spawnCar || !CBZ.cityPostNpc) return false;
    const car = safe(function () { return kit.spawnCar(T.car, q.x, q.z, q.h || 0); });
    if (!car) return false;
    car.parked = false; car._sentMen = o.id;
    o.car = car; o.men = []; o.hp = null;
    for (let i = 0; i < o.n; i++) {
      const p = safe(function () { return CBZ.cityPostNpc(q.x + 2, q.z + i, { job: T.job, armed: true, weapon: o.inst === "army" ? "Rifle" : "Pistol", archetype: "military", src: "sentmen" }); });
      if (!p) continue;
      p.ammo = Math.max(p.ammo || 0, 60); p._sentMen = o.id; p.organization = o.inst === "army" ? "military" : "state";
      if (CBZ.cityPersonWake) safe(function () { CBZ.cityPersonWake(p, true); });
      if (!safe(function () { return kit.seatIn(p, car, SEATS[i]); }, false)) { if (i === 0) { unpost(p); break; } unpost(p); continue; }
      o.men.push(p);
    }
    if (!o.men.length) { safe(function () { kit.removeCar(car); }); o.car = null; return false; }
    o.n = o.men.length;
    if (o.held) seatPrisoner(o);
    return true;
  }
  function seatPrisoner(o) {
    const kit = K(); let b = o.held.body;
    if (!b || b.dead || b._gone) {
      const at = { x: o.car.pos.x + 2, y: 0, z: o.car.pos.z + 2 }, CU = CBZ.custody;
      b = o.P.look && CU?.personOptions && CBZ.cityPostNpc?.(at.x, at.z, CU.personOptions(o.P, false));
      if (b) CU.identify(b, o.P);
      o.held.body = b = b || bodyAt(o.P, at);
    }
    if (!b) return;
    b.armed = false; b.weapon = null;
    if (safe(function () { return kit.seatIn(b, o.car, "rearL"); }, false)) b.restraint = { state: "in_vehicle", by: o.inst, t: 0, vehicle: o.car };
  }
  function unpost(p) { if (p && !p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); }
  function unmake(o) {
    const kit = K();
    for (let i = 0; i < o.men.length; i++) unpost(o.men[i]);
    if (o.held && o.held.body && !o.held.body.dead) { o.held.body.restraint = null; o.held.body._custodyExit = true; unpost(o.held.body); o.held.body = null; }
    if (o.car && kit) safe(function () { kit.removeCar(o.car); });
    o.men = []; o.car = null; o.hp = null;
  }
  function pin(b, at) { b.staffPost = { x: at.x, z: at.z, face: b.group && b.group.rotation ? b.group.rotation.y : 0 }; b.path = null; b.finalGoal = null; b._sentPin = true; }
  function unpin(b) { if (b && b._sentPin) { b._sentPin = false; b.staffPost = null; } }
  // the man at his address: the same person the country's books hold
  function bodyAt(P, at) {
    const O = CBZ.presidentOffice, b = O && O.bodyFor ? safe(function () { return O.bodyFor(P, at, 0); }) : null;
    // she lives or works here: nobody held her, so she was an ordinary passer-by,
    // and 180 m down the road when they rang at her door (seen in the page)
    if (b) pin(b, at);
    if (b && CBZ.cityPersonWake) safe(function () { CBZ.cityPersonWake(b, true); });
    return b;
  }
  /* SHE IS THERE BEFORE YOU ARE. Coming to her door first, you must find her,
     and nobody may appear in front of your eyes: from 150 m on her body is made
     at the address, where you cannot see it, else inside, behind the door. */
  function present(o) {
    if (o.body && !o.body.dead && !o.body._gone) {
      // out of the door, and there she stays
      const q = o.body; if (o.outside && !o.job && !o.mine && hyp(q.pos.x, q.pos.z, o.to.x, o.to.z) < 2) { o.outside = false; pin(q, { x: q.pos.x, z: q.pos.z }); }
      return q;
    }
    if (o.result || o.held || o.warned || dYou(o.to) > 150) return null;
    if (o.verb === "kill") {
      if (!current(o)) return null;
      const existing = Meet()?.bodyOf?.(o.P);
      if (existing) return (o.body = existing);
    }
    const at = [o.to, o.to.inn].filter(function (q) { return q && unseen(q, 6); })[0];
    if (!at) return null;
    const b = o.body = bodyAt(o.P, at);
    // from inside she comes out of the door on her own feet
    if (b && at === o.to.inn) { unpin(b); o.outside = true; b.controlled = false; b.staffPost = null; b.finalGoal = { x: o.to.x, z: o.to.z }; b.path = null; b.state = "walk"; b.pause = 0; if (b.target && b.target.set) b.target.set(o.to.x, 0, o.to.z); }
    return b;
  }
  function alive(o) { let n = 0; for (let i = 0; i < o.men.length; i++) if (o.men[i] && !o.men[i].dead) n++; return n; }

  // Recheck identity at departure, arrival and resolution. A replacement
  // can have the same title, phone number or address as the intended person.
  function current(o) {
    const b = o.body, P = o.P;
    if (invalidBody(b) || !matchesBody(P, b)) return false;
    if (!o.role) return true;
    const boss = PS()?.person?.(o.role), person = named(P.id);
    if (seat()?.id !== o.country || CBZ.player?.dead || !boss || !o.director ||
        boss.name !== o.director.name || boss.sid !== o.director.sid || !same(P, person) || inCell(P)) return false;
    if (P.sid && CBZ.cityLedgerEntry?.(P.sid)?.dead) return false;
    if (person.body && person.body !== b) return false;
    return !invalidBody(person.body);
  }
  function claim(o, b) {
    o.claim = b._politicsOrder = { inst: o.inst, verb: "kill", day: day() };
    CBZ.known?.claim(b);
  }
  function unclaim(o) {
    const b = o.body;
    if (!o.claim || !b || b._politicsOrder !== o.claim) return;
    b._politicsOrder = null;
    CBZ.known?.unclaim(b);
    o.claim = null;
  }
  function lost(o) {
    o.result = "lost";
    tell(o, "lost", "We lost " + surname(o.P) + ".");
    turn(o);
  }

  // ---- one team, one step ---------------------------------------------------------------
  function step(o, dt) {
    o.t += dt;
    const at = o.path ? o.path.at(o.s) : { x: o.x, z: o.z, h: 0 };
    if (o.car && o.car.pos && o.state !== "drive" && o.state !== "back") { o.x = o.car.pos.x; o.z = o.car.pos.z; } else { o.x = at.x; o.z = at.z; }
    if (o.men.length && fight(o, dt)) return;
    // SOMEBODY WAS THERE FIRST: he is dead, or in other hands
    if ((o.state === "drive" || o.state === "forming" || o.state === "there") && !o.result && (o.lookT = (o.lookT || 0) - dt) <= 0) {
      o.lookT = 1;
      // A dead body must never be replaced by present() between ticks.
      if (o.verb === "kill" && !(o.mine && o.body?.dead) && invalidBody(o.body)) return lost(o);
      if (!o.mine) present(o);
      const b = o.body || (o.P.body || null);
      if (!o.job && !o.mine && b && b.dead) { o.result = "first"; tell(o, "first", "Somebody got to " + surname(o.P) + " first."); turn(o); return; }
      if (!o.job && !o.mine && b && (b.restraint || (CBZ.custody && CBZ.custody.holds && safe(function () { return CBZ.custody.holds(b); }, false)))) { o.result = "first"; tell(o, "first", surname(o.P) + " is in other hands already."); turn(o); return; }
    }
    if (o.state === "forming") { if (o.t > o.wait) setOut(o); return; }
    if (o.state === "drive" || o.state === "back") return drive(o, dt, at);
    if (o.state === "there") return there(o, dt);
  }
  function setOut(o) {
    if (o.verb === "kill" && !current(o)) return lost(o);
    const w = whereIs(o.P);
    if (w) { o.to = { x: w.x, y: w.y || 0, z: w.z, what: w.what, inn: w.inn || null }; o.body = w.body || null; }
    o.path = route(o.from, o.to); o.s = Math.max(0, o.path.len - LONG); o.v = o.s > 0 ? VMAX * 0.6 : 0; o.t = 0; o.state = "drive";
    keep();
  }
  function drive(o, dt, at) {
    const d = dYou(at);
    if (!o.car && d < NEAR && unseen(at)) make(o, at);
    else if (o.car && d > FAR && unseen(at, 60)) unmake(o);
    const want = blocked(o, at) ? 0 : Math.min(VMAX, o.path.cap(o.s));
    o.v = want > o.v ? Math.min(want, o.v + 3 * dt) : Math.max(want, o.v - 7.8 * dt);
    o.s = Math.min(o.path.len, o.s + o.v * dt);
    const q = o.path.at(o.s);
    if (o.car) { const kit = K(); if (!kit.carLive(o.car)) { lostCar(o); return; } kit.poseCar(o.car, q, o.v); }
    // SOMETHING STANDS IN THE ROAD (you, or your car): they say so, then they
    // go on foot when it is near enough, else they turn round
    if (want === 0 && o.car) {
      o.blockT += dt;
      if (o.blockT > 5) say(o, "block", "Get that out of the road!");
      if (o.blockT > 16) { o.blockT = 0; if (o.state === "drive" && hyp(q.x, q.z, o.to.x, o.to.z) < 140) { arrive(o); return; } if (o.state === "drive") { o.result = "blocked"; tell(o, "blocked", "The road to " + surname(o.P) + " is blocked. They're turning back."); turn(o); return; } }
    } else o.blockT = 0;
    // (on the way back it is out of your sight and out of this story after LONG metres)
    if (o.s < (o.state === "back" ? Math.min(o.path.len, LONG) : o.path.len) - 0.8) return;
    if (o.state === "drive") arrive(o); else home(o);
  }
  function say(o, k, line) { if (o.said["say" + k]) return; o.said["say" + k] = true; const p = o.men[0]; if (p && !p.dead && CBZ.citySay) safe(function () { CBZ.citySay(p, line, null, 2.4); }); }
  function blocked(o, q) {
    if (!o.car || (o.eyeT = (o.eyeT || 0) - 1) > 0) return !!o.stop;
    o.eyeT = 6;
    const far = 7 + o.v * o.v / 15 + o.v * 0.3;                      // his bonnet, his brakes, and his foot
    const h = q.h || 0, fx = Math.sin(h), fz = Math.cos(h), hit = function (x, z, w) { const dx = x - q.x, dz = z - q.z, f = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); return f > 1.5 && f < far && s < w; };
    const P = CBZ.player;
    o.stop = !!(P && P.pos && !P.dead && !P.driving && hit(P.pos.x, P.pos.z, 1.7));
    const L = CBZ.cityCars || [];
    for (let i = 0; i < L.length && !o.stop; i++) { const c = L[i]; if (c && c !== o.car && c.pos && hit(c.pos.x, c.pos.z, 2.2)) o.stop = true; }
    return o.stop;
  }
  // SHOT AT, OR RUN OFF THE ROAD: they stop, get out and fight. Whoever is left
  // when it is quiet again goes home; nobody left, and nobody answers the radio
  function fight(o, dt) {
    let hp = 0; for (let i = 0; i < o.men.length; i++) hp += o.men[i].dead ? 0 : (o.men[i].hp || 1);
    const hurt = o.hp != null && hp < o.hp - 0.5 && !(o.state === "there" && o.engaged && alive(o));
    o.hp = hp;
    if (!alive(o)) { over(o, "silent"); return true; }
    if (!hurt && !o.fightT) return false;
    if (hurt) {
      if (!o.fightT) {
        const kit = K(), PA = (CBZ.city && CBZ.city.playerActor) || CBZ.player;
        o.v = 0; if (o.car) kit.poseCar(o.car, { x: o.car.pos.x, z: o.car.pos.z, h: o.car.heading || 0 }, 0);
        for (let i = 0; i < o.men.length; i++) {
          const p = o.men[i]; if (p.dead) continue;
          if (p.inCar) { const s = i % 2 ? 1 : -1; safe(function () { kit.unseat(p, o.car.pos.x + s * 2.1, o.car.pos.z + (i > 1 ? 1.4 : -0.4)); }); }
          p.controlled = false; p.moveOrder = null; p.fear = 0;
          const by = p._vt && p._vt.by && typeof p._vt.by === "object" && !p._vt.by.dead ? p._vt.by : dYou(p.pos) < 60 ? PA : null;
          if (by) { p.rage = by; p.state = "fight"; }
        }
        if (o.held && o.held.body && !o.held.body.dead) { const b = o.held.body; safe(function () { kit.unseat(b, o.car.pos.x - 2.2, o.car.pos.z - 1.6); }); b.restraint = { state: "cuffed", by: o.inst, t: 0, vehicle: null }; b.controlled = true; }
      }
      o.fightT = 12;
    }
    o.fightT -= dt;
    if (o.fightT > 0) return true;
    o.fightT = 0; o.result = o.result || "attacked";
    tell(o, "attacked", "They were attacked on the road. " + (alive(o) === 1 ? "One of them" : "What's left of them") + " is coming back.");
    disband(o); over(o, "attacked");
    return true;
  }
  function lostCar(o) { o.result = "attacked"; tell(o, "attacked", "They lost the car. It's off."); disband(o); over(o, "attacked"); }
  // they walk off, and are gone where nobody looks
  function disband(o) {
    for (let i = 0; i < o.men.length; i++) {
      const p = o.men[i]; if (!p || p.dead || p.inCar && !(o.car && K().carLive(o.car))) continue;
      if (p.inCar) continue;
      p.controlled = false; p.rage = null;
      if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(p, { tag: "sentmen", remove: function (b) { unpost(b); } }); }); else unpost(p);
    }
    o.men = o.men.filter(function (p) { return p && !p.dead && p.inCar; });
  }

  // ---- they are there -------------------------------------------------------------------
  function arrive(o) {
    if (o.verb === "kill" && !current(o)) return lost(o);
    o.state = "there"; o.t = 0; o.v = 0; o.work = 14 + h01("work:" + o.id + o.P.id) * 22;
    const w = whereIs(o.P); if (w && (w.body || !o.body || o.body.dead)) { o.to = { x: w.x, y: w.y || 0, z: w.z, what: w.what, inn: w.inn || null }; o.body = w.body || null; }
    if (o.car) engage(o);
    else tell(o, "there", "They're at " + (o.to.what === "seen" ? "the place " + (o.P.gender === "f" ? "she" : "he") + " was seen" : o.to.what === "home" ? surname(o.P) + "'s door" : "the " + o.to.what) + ".");
    keep();
  }
  // near you: out of the car, and what follows is an arrest or a killing like any other
  function engage(o) {
    if (o.verb === "kill" && !current(o)) return lost(o);
    const kit = K();
    let b = o.body && !o.body.dead ? o.body : present(o);
    if (!b && !o.warned && dYou(o.to) > 150) b = o.body = bodyAt(o.P, o.to);
    const out = [];
    for (let i = 1; i < o.men.length; i++) { const p = o.men[i], s = i % 2 ? 1 : -1; if (p.dead) continue; if (p.inCar) safe(function () { kit.unseat(p, o.car.pos.x + Math.cos(o.car.heading || 0) * s * 2, o.car.pos.z - Math.sin(o.car.heading || 0) * s * 2); }); p.controlled = false; out.push(p); }
    o.engaged = true;
    if (!b || !out.length) { o.result = "nobody"; tell(o, "lost", he(o.P) + " wasn't there."); o.leaveT = 6; return; }
    const O2 = CBZ.cityOrders2, CU = CBZ.custody;
    unpin(b); o.outside = false;                                  // from here it is up to her (city/hunted.js)
    if (o.verb === "kill") {
      claim(o, b);
      o.mine = !!(O2 && O2.send && O2.send(out, b, { onLost: function () { if (!o.result) { o.result = "lost"; if (CBZ.known) { CBZ.known.unclaim(b); if (o.P.kind !== "gang" && CBZ.hunted && (CBZ.hunted.state(b) || {}).knows) CBZ.known.deed({ verb: "kill", how: "lost", ped: b, P: o.P, rec: o.rec, by: o.inst, inst: o.inst, tellers: [{ ped: b }] }); } tell(o, "lost", "We lost " + him(o.P) + "."); o.leaveT = 3; } } }));
      if (!o.mine) return lost(o);
    } else {
      const c = { by: o.inst, verb: "arrest", officers: out, act: o.act, actBy: o.inst, rec: o.rec, unit: { car: o.car, driver: o.men[0] },
        onCuffed: function () { o.result = "held"; tell(o, "held", "We have " + him(o.P) + "."); },
        onEnd: function (j, why) { if (why === "escaped" || why === "nobody") { if (!o.result) { o.result = "lost"; tell(o, "lost", "We lost " + him(o.P) + "."); } o.leaveT = 3; } else { o.custody = why; if (o.rec && !o.rec.how) o.rec.how = why === "dead" ? "died" : "detained"; } } };
      o.job = CU && CU.take ? safe(function () { return CU.take(b, c); }) : null;
      // (from here the car and its driver are custody's: the arrest ends in it)
      if (o.job) { o.gave = true; } else { o.result = "lost"; o.leaveT = 3; }
    }
    keep();
  }
  function there(o, dt) {
    if (o.engaged) {
      const b = o.body;
      if (o.verb === "kill" && b && b.dead && !o.result) { o.result = "killed"; if (CBZ.known) CBZ.known.deed({ verb: "kill", how: "killed", ped: b, P: o.P, rec: o.rec, by: o.inst, inst: o.inst, act: true }); tell(o, "killed", "It's done."); o.leaveT = 5; }
      if (o.verb === "kill" && !o.result && !o.men.some(p => p && !p.dead && !p.inCar && p._order?.target === b)) return lost(o);
      if (o.verb === "detain" && b && b.dead && o.result !== "held") { o.result = "died"; tell(o, "died", surname(o.P) + " is dead. It went wrong."); o.leaveT = 5; }
      if (o.gave && (o.result === "held" || o.job && o.job.done)) { over(o, o.result === "held" ? "held" : o.result || "lost", true); return; }
      if (o.leaveT != null && (o.leaveT -= dt) <= 0) { turn(o); }
      else if (o.t > 240) { o.result = o.result || "lost"; turn(o); }
      return;
    }
    // you come near while they are at it: from here it is real
    if (dYou(o) < NEAR && o.t > 1 && o.path) { const q = o.path.at(o.path.len); if (unseen(q) && make(o, q)) { engage(o); return; } }
    if (o.t < o.work) return;
    resolve(o);
  }
  /* WHERE YOU ARE NOT: the same things decide it. A boss has men at the door, a
     warned man is gone, a man with a name has somebody standing next to him. */
  function chance(o) {
    const P = o.P, b = o.body;
    let p = 0.9 + (o.n - 3) * 0.04 + (o.inst === "army" ? 0.04 : 0);
    if (P.kind === "gang") p -= 0.35;
    if (P.kind === "ruler") p -= Math.min(0.5, (CBZ.frontier?.rulerDead?.men?.(P.org) || 0) * 0.08);
    if (P.kind === "state") p -= Math.min(0.5, (CBZ.stateVisit?.state?.()?.guard || 0) * 0.08);
    if ((P.notable || 0) >= 0.7) p -= 0.12;
    if (b && b.armed) p -= 0.1;
    if (o.warned) p -= 0.55;
    return Math.max(0.05, Math.min(0.96, p));
  }
  function resolve(o) {
    const P = o.P, r = h01("there:" + P.id + ":" + o.verb + ":" + day() + ":" + o.inst), p = chance(o), b = o.body && !o.body.dead ? o.body : null, kill = o.verb === "kill";
    // A shadow team may never settle a scene in view by rolling dice.
    // If a target drove away the car cannot hit them from the old address.
    if (kill) {
      const targetPos = position(b) || o.to;
      if (!current(o) || dYou(o) < NEAR || dYou(targetPos) < NEAR ||
          hyp(targetPos.x, targetPos.z, o.x, o.z) > 100) return lost(o);
    }
    if (r >= p) {
      // men at the door, or an empty house
      if (P.kind === "gang" && !o.warned && r > p + (1 - p) * 0.7) { over(o, "silent"); return; }
      o.result = "nobody"; tell(o, "lost", o.warned ? he(P) + "'s gone. Somebody told " + him(P) + "." : he(P) + " wasn't there."); turn(o); return;
    }
    if (kill) {
      if (b) {
        claim(o, b);
        if (CBZ.cityPersonWake) safe(function () { CBZ.cityPersonWake(b, true); });
        if (CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(b, { byPlayer: false, fromX: b.pos.x + 2, fromZ: b.pos.z + 2, force: 4 }, "shot"); });
        if (!b.dead) return lost(o);
      } else {
        if (Pol() && !CBZ.known) safe(function () { Pol().act("kill", { target: desc(P), by: o.inst, blame: true }); });
        DEAD.push({ P: P, at: o.to, day: day() });
      }
      o.result = "killed";
      if (CBZ.known) CBZ.known.deed({ verb: "kill", how: "killed", ped: b, P: P, desc: desc(P), rec: o.rec, by: o.inst, inst: o.inst, act: true, unseenTown: true });
      tell(o, "killed", "It's done.");
    } else {
      o.result = "held"; o.held = { body: null };
      if (o.act && CBZ.known) CBZ.known.deed({ verb: "arrest", how: "detained", ped: b, P: P, desc: desc(P), rec: o.rec, by: o.inst, inst: o.inst, act: true, unseenTown: true });
      else if (o.act && Pol()) safe(function () { Pol().act("arrest", { target: b || desc(P), by: o.inst, keepBody: true }); });
      if (b) {
        const passenger = CBZ.custody?.transfer?.(b);
        if (passenger) o.P = Object.assign({}, P, passenger, { sid: P.sid || passenger.sid, body: null });
        else { b._custodyExit = true; unpost(b); b._gone = true; }
        o.body = null;
      }
      tell(o, "held", "We have " + him(P) + ". " + he(P) + "'s in the car.");
    }
    turn(o);
  }
  // back the way they came, or to the cells with him
  function turn(o) {
    unclaim(o);
    const f = o.held && CBZ.custody && CBZ.custody.facility ? safe(function () { return CBZ.custody.facility(o.inst); }) : null, to = f && f.x != null ? { x: f.outX != null ? f.outX : f.x, z: f.outZ != null ? f.outZ : f.z } : o.from;
    const here = { x: o.x, z: o.z };
    o.outside = false; unpin(o.body);
    if (o.car && o.men.length) disbandWalkers(o);
    o.state = "back"; o.t = 0; o.s = 0; o.v = 0; o.engaged = false; o.path = route(here, to); o.fac = f;
    if (o.rec && !o.rec.how) o.rec.how = word(o.result);
    keep();
  }
  // whoever is out of the car walks to it: near it he gets in, else he goes his own way
  function disbandWalkers(o) {
    const kit = K();
    for (let i = 0; i < o.men.length; i++) {
      const p = o.men[i]; if (p.dead || p.inCar) continue;
      if (CBZ.cityOrders2 && CBZ.cityOrders2.clear && p._order) safe(function () { CBZ.cityOrders2.clear(p); });
      if (kit.carLive(o.car) && hyp(p.pos.x, p.pos.z, o.car.pos.x, o.car.pos.z) < 7 && unseen(p.pos, 0)) safe(function () { kit.seatIn(p, o.car, SEATS[i] || "rearR"); });
    }
    disband(o);
    if (!o.men.length) { const c = o.car; o.car = null; if (c && unseen(c.pos)) safe(function () { kit.removeCar(c); }); }
  }
  function home(o) {
    if (o.held) {
      const P = o.P, CU = CBZ.custody;
      if (CU && CU.book) safe(function () { CU.book({ look: P.look, job: P.job, res: P.res, charges: P.charges, sid: P.sid || null, name: P.name, title: P.title || "", role: P.role || null, member: P.kind === "sen" ? P.sid : null, gang: P.kind === "gang" ? P.org : null, kind: P.role ? "minister" : P.kind === "sen" ? "member" : P.kind === "gang" ? "gang" : "citizen", gender: P.gender }, { verb: "arrest", by: o.inst, status: "held" }); });
      tell(o, "cell", surname(P) + " is in a cell" + (o.fac && o.fac.name ? " at " + o.fac.name : "") + ".");
    }
    over(o, o.result || "back");
  }
  function over(o, how, handed) {
    if (o.over) return;
    unclaim(o);
    o.over = how; o.outside = false; unpin(o.body);
    if (how === "silent") tell(o, "silent", "Nobody's answering on their radio.");
    if (o.rec && !o.rec.how) o.rec.how = word(how);
    if (o.car && !handed) { const c = o.car; o.car = null; if (unseen(c.pos)) { for (let i = 0; i < o.men.length; i++) if (o.men[i].inCar) unpost(o.men[i]); safe(function () { K().removeCar(c); }); } }
    const i = OUT.indexOf(o); if (i >= 0) OUT.splice(i, 1);
    emit("sent-men", { phase: "over", how: how, id: o.id, name: o.P.name, pid: o.P.id, verb: o.verb, inst: o.inst, role: o.role });
    keep();
  }

  // CALL IT OFF, by the man you gave it to. Not once he is in cuffs or dead.
  function callOff(role, id) {
    let n = 0;
    for (let i = OUT.length - 1; i >= 0; i--) {
      const o = OUT[i];
      if ((role && o.role !== role) || (id != null && o.id !== id) || o.state === "back" || o.result || (o.mine && o.body?.dead)) continue;
      n++; o.result = "calledoff";
      if (o.job && CBZ.custody && CBZ.custody.cancel) safe(function () { CBZ.custody.cancel(o.body); });
      if (o.state === "forming") over(o, "calledoff"); else turn(o);
    }
    return n;
  }
  // SOMEBODY TELLS HIM they are coming (you, or the man you asked)
  function warn(id) { let ok = false; OUT.forEach(function (o) { if (o.P.id === id && !o.result && o.state !== "back") { o.warned = true; ok = true; const b = o.body && !o.body.dead ? o.body : null; o.outside = false; unpin(b); if (b && CBZ.hunted) safe(function () { CBZ.hunted.warn(b); }); emit("sent-men", { phase: "warned", id: o.id, name: o.P.name }); } }); return ok; }

  // ---- the save: who is on the road, and where to ------------------------------------------
  function keep() {
    const m = Meet(), M = m && m.memory ? m.memory() : null; if (!M) return;
    saved = M.sent = OUT.filter(function (o) { return o.P.kind !== "ped"; }).map(function (o) { return { pid: o.P.id, P: Object.assign({}, o.P, { body: null }), verb: o.verb, inst: o.inst, role: o.role, director: o.director, country: o.country, state: o.state, x: Math.round(o.x), z: Math.round(o.z), held: !!o.held, result: o.result }; });
  }
  function restore() {
    const m = Meet(), M = m && m.memory && seat() ? m.memory() : null;
    if (!M || M.sent === saved) return;
    const L = Array.isArray(M.sent) ? M.sent : []; saved = M.sent;
    for (let i = OUT.length - 1; i >= 0; i--) { unmake(OUT[i]); OUT.splice(i, 1); }
    L.forEach(function (d) {
      if (!d || !d.P || d.state === "back" && !d.held || d.verb === "kill" && d.result) return;
      let P = d.P, rec = null;
      if (d.verb === "kill" && d.role) {
        const live = target(P.id, d.role)?.person;
        if (!same(P, live) || (d.country && d.country !== seat()?.id)) return;
        P = live;
        rec = book().find(r => r.id === P.id && r.to === d.role && r.verb === d.verb && !r.how);
      }
      const o = send(P, d.verb, d.inst, { role: d.role, director: d.director, rec, wait: 1, from: { x: d.x, y: 0, z: d.z } });
      if (o && d.held) { o.held = { body: null }; o.result = "held"; turn(o); }
    });
    saved = M.sent;
  }
  // the dead lie where they were killed, when you come by
  function bodies() {
    for (let i = DEAD.length - 1; i >= 0; i--) {
      const q = DEAD[i], d = dYou(q.at);
      if (day() - q.day > 1) { DEAD.splice(i, 1); continue; }
      if (d > 130 || d < 20 || !unseen(q.at, 20)) continue;
      const b = bodyAt(q.P, q.at); if (!b) continue;
      DEAD.splice(i, 1); b._politicsCounted = "kill"; b._sentDead = true;
      if (CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(b, { byPlayer: false, fromX: b.pos.x + 1.5, fromZ: b.pos.z + 1, force: 2 }, "shot"); });
    }
  }
  let slow = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(36.47, function (dt) {
    hear();
    dt = dt || 0; CLOCK += dt; slow += dt;
    if (slow > 1) { slow = 0; restore(); if (OUT.length) keep(); if (DEAD.length) bodies(); }
    for (let i = OUT.length - 1; i >= 0; i--) {
      const o = OUT[i];
      // far from you a team is four sums a second
      if (!o.car && !o.engaged) { o.acc = (o.acc || 0) + dt; if (o.acc < 0.25) continue; const d = o.acc; o.acc = 0; step(o, d); } else step(o, dt);
    }
  });

  // YOU ARE THROWN OUT (city/presidency.js oust): whoever is on the road for you
  // turns round, and nobody reports to a man who is not President any more
  // (presidency.js is parsed long after this file: asked on the first tick that has it)
  let heard = false;
  function hear() {
    if (heard || !CBZ.presidency || !CBZ.presidency.on) return; heard = true;
    CBZ.presidency.on("ousted", function () { OUT.forEach(function (o) { o.mute = true; }); callOff(); });
  }

  CBZ.sentMen = {
    ask: ask, target, targets, answer: function (role, id, verb) { return answer(role, named(id), verb); }, names: names, send: send, fetch: fetch, callOff: callOff, warn: warn, whereIs: whereIs,
    heads: function () { return Object.assign({}, HEADS); }, chance: chance, book: book,
    out: function (role) { return OUT.filter(function (o) { return !role || o.role === role; }).map(function (o) { return { id: o.id, pid: o.P.id, name: o.P.name, verb: o.verb, inst: o.inst, role: o.role, state: o.state, result: o.result, x: o.x, z: o.z, left: o.path ? Math.round((o.state === "back" ? Math.min(o.path.len, LONG) : o.path.len) - o.s) : null, len: o.path ? Math.round(o.path.len) : null, v: +(o.v || 0).toFixed(1), body: o.body && !o.body.dead ? { x: Math.round(o.body.pos.x), z: Math.round(o.body.pos.z) } : null, men: o.men.length || o.n, real: !!o.car, warned: o.warned }; }); },
    audit: function () { return { out: this.out(), dead: DEAD.length, orders: book().length }; },
    _out: OUT, _dead: DEAD,
  };
})();
