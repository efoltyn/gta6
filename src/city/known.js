/* ============================================================
   city/known.js — WHO SAW IT, WHO TELLS, AND WHAT THE COUNTRY KNOWS.

   OWNER: "when I order someone killed or detained it's realer".

   WHAT WAS WRONG. A killing was "seen" by everybody alive within 30 m, through
   walls and in their sleep, and News One had it the same second. An order that
   was refused, or that failed, left no trace at all. And a man with a NAME cost
   nothing: city/politics.js onDeath counted him "by persons unknown" the moment
   he fell, and the bill for the order was dropped as a second count (measured
   2026-12-22: a plumber cost 2.99 points, a senator 0.00).

   NOW one deed is one record (the list of orders, president_meet.js
   memory().orders), and it says what is KNOWN of it:
     seen      somebody looked at it: his own eyes, by the light there was
               (systems/brain.js). He tells it when he is at a telephone, half a
               minute later. If every one of them is dead or in a cell by then,
               nobody tells it
     told      nobody saw it, but somebody was there: a man who said no to you, a
               head of a service who does not like you, somebody you had shot at
               who got away
     missing   nobody saw anything, but a senator does not come home: a day later
               it is asked where he is
     null      nobody knows
   WHAT THE PRESIDENT DOES HIMSELF is the same kind of record (mine()): a threat,
   a pair of cuffs, a shot of his own. A word between him and his press secretary
   behind a closed door is heard by nobody and stays there; said before the press
   corps it is in the news half a minute later.

   The price (city/politics.js act) is paid when it happens, by how many saw it;
   what comes out later costs again (event).

   WHO READS IT: your visitors (president_meet.js: fear, and their reason), News
   One and the phone (the "act" event), the crowds (the "order-known" event), and
   what brings gunmen to your gate (presidency.js, by the same "act").

   PUBLIC: CBZ.known = { seers, hearers, deed, mine, book, note, list, of, weight, claim, unclaim, audit }
   Check: node tools/known-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.known) return;
  const g = CBZ.game || (CBZ.game = {});

  const SEE_R = 45;                 // m: further off it was a noise in the street
  const PEND = [];                  // what somebody is about to tell
  let CLOCK = 0;
  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function h01(s) { s = String(s); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; }
  function day() { return safe(function () { return CBZ.worldDay() | 0; }, 0); }
  function Pol() { return CBZ.politics || null; }
  function emit(k, d) { const p = CBZ.presidency; if (p && p.emit) safe(function () { p.emit(k, d); }); }

  // ---- the one list of what was ordered ------------------------------------------------
  function book() { const m = CBZ.presidentMeet, M = m && m.memory ? safe(function () { return m.memory(); }) : null, r = M || (g._knownStub || (g._knownStub = {})); return r.orders || (r.orders = []); }
  function note(o) { const L = book(); if (L.indexOf(o) < 0) L.push(o); while (L.length > 30) L.shift(); return o; }

  // ---- WHO SAW IT ---------------------------------------------------------------------------
  function state(q) { return !!(q && (q._protUnit || q.kind === "cop" || q.organization === "state" || q.organization === "military" || q._presPublic || q._sentMen || q._stateStaff)); }
  /* everybody who really looked at it: awake, on his feet, near enough, with
     nothing in between and light to see by. A shot turns every head within 14 m;
     further off only who was looking that way. The state's own men are not
     witnesses: they were sent. */
  function seers(t, o) {
    const out = [], L = CBZ.cityPeds || [], P = CBZ.brain && CBZ.brain.perception;
    if (!t || !t.pos) return out;
    for (let i = 0; i < L.length && out.length < 12; i++) {
      const q = L[i];
      if (!q || q === t || q.dead || q._dormant || q.asleep || q._propBed || (q.ko || 0) > 0 || !q.pos || q.isPlayer || state(q)) continue;
      const d = hyp(q.pos.x, q.pos.z, t.pos.x, t.pos.z); if (d > SEE_R) continue;
      const ok = P && P.sees ? !!safe(function () { return P.sees(q, t, { range: SEE_R, fovHalf: d < 14 || (o && o.loud && d < 25) ? Math.PI : undefined, eyeY: 1.5, targetY: 0.7 }); }, false)
        : d < 30 && (!CBZ.clearLineOfFire || !!safe(function () { return CBZ.clearLineOfFire(q.pos.x, (q.pos.y || 0) + 1.5, q.pos.z, t.pos.x, (t.pos.y || 0) + 0.7, t.pos.z); }, true));
      if (ok) out.push(q);
    }
    return out;
  }
  /* WHO HEARD IT: a threat is words, so whoever stood within earshot with no wall
     between. The ones who serve him heard it too, and keep it to themselves. */
  const HEAR_R = 11;
  function hearers(t) {
    const out = [], L = CBZ.cityPeds || []; if (!t || !t.pos) return out;
    for (let i = 0; i < L.length && out.length < 12; i++) {
      const q = L[i]; if (!q || q === t || q.dead || q._dormant || q.asleep || (q.ko || 0) > 0 || !q.pos || q.isPlayer || state(q) || q._presStaff || q._presOfficer) continue;
      if (hyp(q.pos.x, q.pos.z, t.pos.x, t.pos.z) > HEAR_R || Math.abs((q.pos.y || 0) - (t.pos.y || 0)) > 2) continue;
      if (!CBZ.clearLineOfFire || safe(function () { return CBZ.clearLineOfFire(q.pos.x, (q.pos.y || 0) + 1.5, q.pos.z, t.pos.x, (t.pos.y || 0) + 1.5, t.pos.z); }, true)) out.push(q);
    }
    return out;
  }
  // he can still tell it: alive, free, in this world (or he told it before he left)
  function canTell(w) {
    if (!w) return false;
    if (w.anyone) return true;
    if (w.role) { const S = CBZ.presidentStaff, p = S && S.person ? safe(function () { return S.person(w.role); }) : null; return !!p && (!w.name || p.name === w.name || w.left); }
    const q = w.ped; if (!q) return false;
    return !q.dead && !q.restraint && !q._custodyExit && !(CBZ.custody && CBZ.custody.holds && safe(function () { return CBZ.custody.holds(q); }, false));
  }

  // ---- A DEED ------------------------------------------------------------------------------------
  /* deed({ verb, how, ped | P, by, inst, rec, act, tellers, loud }) -> the record
       how      killed | detained | threatened | refused | lost
       tellers  who else could tell it (men who refused, the one who got away)
     The price is paid here, once, by how many saw it. */
  function deed(o) {
    const t = o.ped || null, P = o.P || {}, r = note(o.rec || {});
    if (r.day == null) r.day = day();
    r.id = r.id || P.id || (t && (t._sid || t.name)) || null; r.name = r.name || P.name || (t && t.nameKnown !== false && t.name) || null;
    r.gender = r.gender || P.gender || (t && t.gender) || "m"; r.verb = o.verb; r.how = o.how; r.by = o.by || r.by || "president"; r.inst = o.inst || r.inst || null;
    const T = Pol() && Pol().describe ? safe(function () { return Pol().describe(t || o.desc || { kind: "person", _desc: 1, name: r.name, title: P.title || "", notable: P.notable }); }) : null;
    if (r.notable == null) r.notable = P.notable != null ? P.notable : T ? T.notable : 0.1;
    r.title = r.title || P.title || (T && T.title) || ""; r.kind = r.kind || P.kind || (T && (T.member ? "sen" : T.gang != null ? "gang" : T.role ? "staff" : null)) || null;
    const S = o.how === "killed" || o.how === "detained" ? (t ? seers(t, { loud: o.how === "killed" || o.loud }) : []) : o.how === "threatened" && t ? hearers(t) : [];
    const n = S.length + (o.unseenTown ? Math.floor(h01("town:" + r.id + r.day) * 3.2) : 0);      // (where you were not: up to three people in the street)
    r.seen = n;
    if (o.act && Pol() && Pol().act) {
      unclaim(t);
      safe(function () { Pol().act(o.how === "killed" ? "kill" : o.how === "threatened" ? "threaten" : o.verb === "arrest" ? "arrest" : "detain", Object.assign({}, o.actOpts || {}, { target: t || o.desc, by: r.by, witnesses: n, quiet: true, keepBody: true, blame: true })); });
    }
    const tell = S.map(function (q) { return { ped: q }; }).concat(o.tellers || []); if (o.unseenTown && n) tell.push({ anyone: true });
    if (tell.length) pend(r, tell, o.how === "refused" ? 45 : 18, o.how === "refused" ? 80 : 35, S.length || o.unseenTown && n ? "seen" : "told");
    else if ((o.how === "killed" || o.how === "detained") && r.notable >= 0.55) r.wait = "missing";
    emit("order-done", { id: r.id, name: r.name, verb: r.verb, how: r.how, seen: n });
    return r;
  }
  // WHAT HE DOES HIMSELF to somebody who stands before him (threaten | detain | kill)
  function mine(verb, ped, more) {
    if (!Pol() || !Pol().owns || !CBZ.gov || !CBZ.gov.holds) return null;
    const h = safe(function () { return CBZ.gov.holds(); }); if (!h || h.kind !== "country" || !Pol().owns(h.id)) return null;
    return deed(Object.assign({ verb: verb, how: verb === "kill" ? "killed" : verb === "threaten" ? "threatened" : "detained", ped: ped, by: "self", inst: "self", act: true }, more || {}));
  }
  function pend(r, tell, a, b, known) { r.wait = known; PEND.push({ r: r, due: CLOCK + a + h01("due:" + r.id + ":" + r.day + r.how) * b, tell: tell, known: known }); }

  // ---- IT COMES OUT ------------------------------------------------------------------------------
  const BY = { self: "the President", ss: "the President's guards", police: "police", fbi: "federal agents", cia: "men nobody can name", army: "soldiers" };
  function who(r) { return r.name && (r.notable >= 0.25 || r.how !== "killed" || r.id) ? (/^(Senator|Governor)$/.test(r.title) ? r.title + " " : "") + r.name : r.gender === "f" ? "a woman" : "a man"; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function headline(r, known) {
    const n = r.seen | 0, by = BY[r.inst] || BY.ss, W = who(r), ppl = n <= 1 ? "One person saw it" : n + " people saw it";
    if (known === "missing") return [W + " has not been seen since yesterday", (r.gender === "f" ? "Her" : "His") + " office has no answer"];
    const one = r.inst === "self";                                     // (the President alone: "kills", his men: "kill")
    if (r.how === "threatened") return [cap(by) + (one ? " threatens " : " threaten ") + W, known === "told" ? "It comes from the one who was threatened" : n <= 1 ? "One person heard it" : n + " people heard it"];
    if (one && r.how === "detained") return [cap(by) + " handcuffs " + W, ppl];
    if (r.how === "killed") return [cap(by) + (one ? " kills " : " kill ") + W, known === "told" ? "Somebody who was there says so" : ppl];
    if (r.how === "detained") return [W + " taken away by " + by, known === "told" ? "Somebody who was there says so" : ppl];
    if (r.how === "refused") return [r.role ? cap(roleName(r.role)) + " refuses to have " + W + (r.verb === "kill" ? " killed" : " arrested") : cap(BY[r.inst] === BY.ss || r.inst === "cia" ? "agents" : BY[r.inst] || "agents") + " refuse to " + (r.verb === "kill" ? "kill " : "arrest ") + W, "The order came from the President"];
    return [W + " says the President's men came to " + (r.verb === "kill" ? "kill " : "take ") + (r.gender === "f" ? "her" : "him"), (r.gender === "f" ? "She" : "He") + " got away"];
  }
  const ROLE = { general: "the General", bureau: "the Bureau Director", police: "the Police Commissioner", cia: "the CIA Director", ss: "the Secret Service Director" };
  function roleName(k) { return ROLE[k] || "an official"; }
  function publish(r, known) {
    r.wait = null; r.known = known; r.knownDay = day();
    const h = headline(r, known), hard = r.how === "killed" ? 1 : r.how === "detained" ? 0.45 : r.how === "threatened" ? 0.2 : r.verb === "kill" ? 0.8 : 0.3, w = hard * (0.35 + r.notable) * (known === "missing" ? 0.5 : 1);
    // what was paid when it happened was paid by who saw it; the rest is paid now
    if (known !== "seen" && Pol() && Pol().event) safe(function () { Pol().event("order-known", { all: -2.2 * w, scandal: 6 * w }); });
    emit("act", { verb: r.how === "killed" ? "kill" : r.how === "detained" ? "detain" : r.how === "threatened" ? "threaten" : "exposed", by: r.by, target: { kind: "person", name: r.name, title: r.title || "", notable: r.notable }, headline: h[0], sub: h[1], news: !(r.inst === "self" && r.how === "killed" && r.notable < 0.55),      // (whom he shot in the street the death desk has told already, all of them in one story: city/newsroom.js)
      breaking: r.notable >= 0.8 && known !== "missing", reactions: [] });
    emit("order-known", { id: r.id, name: r.name, title: r.title || "", kind: r.kind || null, notable: r.notable, verb: r.verb, how: r.how, known: known, seen: r.seen | 0, weight: +w.toFixed(2) });
  }
  function tick() {
    // a load in the middle: whoever was about to tell it still does
    const L = book();
    for (let i = 0; i < L.length; i++) {
      const r = L[i]; if (!r.wait) continue;
      if (r.wait === "missing") { if (day() > r.day) publish(r, "missing"); continue; }
      if (!PEND.some(function (p) { return p.r === r; })) PEND.push({ r: r, due: CLOCK + 15, tell: [{ anyone: true }], known: r.wait });
    }
    for (let i = PEND.length - 1; i >= 0; i--) {
      const p = PEND[i];
      if (L.indexOf(p.r) < 0) { PEND.splice(i, 1); continue; }
      if (CLOCK < p.due) continue;
      PEND.splice(i, 1);
      if (p.tell.some(canTell)) publish(p.r, p.known);
      else { p.r.wait = null; p.r.silenced = true; if ((p.r.how === "killed" || p.r.how === "detained") && p.r.notable >= 0.55) p.r.wait = "missing"; }
    }
  }
  let acc = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(36.49, function (dt) { CLOCK += dt || 0; acc += dt || 0; if (acc < 1) return; acc = 0; tick(); });

  /* THE BILL IS YOURS. A man somebody is ordered to kill is counted by the order,
     not by "persons unknown" the moment he falls (city/politics.js onDeath
     counts whoever has no stamp). Taken back when he lives through it. */
  function claim(t) { if (t && !t._politicsCounted) { t._politicsCounted = "kill"; t._knownClaim = true; } }
  function unclaim(t) { if (t && t._knownClaim) { t._knownClaim = false; if (t._politicsCounted === "kill") t._politicsCounted = null; } }

  // what is known of you these last days, as weight on somebody like P (his fear)
  function weight(P, back) {
    const d = day(), L = book(); let w = 0, top = null, tw = 0;
    for (let i = 0; i < L.length; i++) {
      const r = L[i]; if (!r.known || d - r.knownDay > (back || 12)) continue;
      if (P && (r.id === P.id || (P.sid && r.id === P.sid))) continue;
      let v = (r.how === "killed" ? 1 : r.how === "detained" ? 0.45 : r.how === "threatened" ? 0.12 : r.verb === "kill" ? 0.45 : 0.15) * (0.4 + r.notable) * (r.known === "missing" ? 0.6 : 1) * (1 - (d - r.knownDay) / 16);
      if (P && r.kind && r.kind === P.kind) v *= 1.6;                                   // one like him
      w += v; if (v > tw) { tw = v; top = r; }
    }
    return { w: w, top: top };
  }
  CBZ.known = {
    seers: seers, hearers: hearers, deed: deed, mine: mine, book: book, note: note, claim: claim, unclaim: unclaim, weight: weight,
    list: function (back) { const d = day(); return book().filter(function (r) { return r.known && d - r.knownDay <= (back || 12); }); },
    of: function (id) { const L = book(); for (let i = L.length - 1; i >= 0; i--) if (L[i].id === id) return L[i]; return null; },
    pending: function () { return PEND.map(function (p) { return { name: p.r.name, how: p.r.how, inSecs: Math.round(p.due - CLOCK), canTell: p.tell.filter(canTell).length }; }); },
    audit: function () { return { orders: book().length, known: book().filter(function (r) { return r.known; }).length, pending: this.pending() }; },
  };
})();
