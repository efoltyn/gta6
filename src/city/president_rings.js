/* ============================================================
   city/president_rings.js: "WHO DO YOU WANT IN HERE?"

   Owner: "I want to see vice president, be able to call anyone to meet in my
   office and they can reject me."

   Every bit of that existed (city/president_meet.js: thirty people, whether
   they come, why not) and nobody met it: it lay behind a chair he did not know
   he should sit in, or six taps into his telephone, in a list of thirty names.
   Now the one he named does it, in the first minutes of the first morning:

     THE VICE PRESIDENT comes in when the Chief of Staff has gone. Three names,
       not thirty: whoever leads the other side in Congress, the General, and
       whoever is in the news (the one with the bullhorn at the gate, the
       reporter, a boss, the ambassador of the country he is at war with)
     HE RINGS THEM, standing in front of the desk with the telephone at his ear,
       and it is on the speaker: they answer in their own voice, out of his hand.
       What they want first is asked there and then
     ONE OF THEM SAYS NO on the first morning, and says why: the leader of the
       other side does not come to a man who has held the chair for an hour
       (president_meet.js NO.first). If he is not asked for, the Vice President
       has rung him already and says what he said
     AFTER THAT he does it whenever he is asked: walked up to ("Get me
       somebody"), rung up (city/phone_apps.js), and once every morning
     A PRESIDENT WHO IS OUT when he comes gets it as a message, and the visit
       waits for the next time he is in the office

   AND THE GENERAL RINGS, once, after the first time he has had somebody taken or
   killed by the men beside him: for somebody who is not in the room there are
   men too (city/sentmen.js), he only has to give a name. That was one line in a
   list, four taps into a call nobody had a reason to make. Three names, those who
   are most against him first; what he wants done; and the General can say no.

   No body and no walk of its own: he is city/president_staff.js's man, the way
   in and out is city/president_office.js's, the answers are president_meet.js's.
   Saved with the presidency (staff().rings). One look a second.

   API  CBZ.presidentRings
     been()          has he been, or was he never coming   (the dock's "Send for")
     three()         the names of the hour                 (city/phone_apps.js)
     label(P)        a name as it stands on a button
     relay(P, a)     what he says after a call
     scene(ped, done)
   Flag: CONFIG.PRES_RINGS (?cfg_PRES_RINGS=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || CBZ.presidentRings) return;
  const g = CBZ.game || (CBZ.game = {}), CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.PRES_RINGS == null) CFG.PRES_RINGS = true;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const MT = function () { return CBZ.presidentMeet; }, PS = function () { return CBZ.presidentStaff; }, OF = function () { return CBZ.presidentOffice; }, Pz = function () { return CBZ.presidency; };
  const hour = function () { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; }, sun = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const surname = function (n) { const a = String(n || "").trim().split(/\s+/); return a[a.length - 1] || String(n || ""); };
  const seated = function () { return !!(CFG.PRES_RINGS && g.mode === "city" && MT() && PS() && OF() && Pz() && safe(function () { return Pz().seat(); }, null)); };
  const book = function () { const p = Pz(), s = p && p.staff ? safe(function () { return p.staff(); }, null) : null; return s ? s.rings || (s.rings = {}) : null; };
  const him = function (P) { return P.gender === "f" ? "her" : "him"; }, he = function (P) { return P.gender === "f" ? "She" : "He"; };
  let CLOCK = 0;

  // ---- who ------------------------------------------------------------------
  function label(P) {
    const s = surname(P.name);
    if (P.role === "general") return "General " + s;
    if (P.role) return P.name;
    if (P.kind === "crowd") return P.name + ", at the gate";
    if (P.kind === "rival") return P.name + ", your rival";
    if (P.kind === "sen") return "Senator " + s + (P.rival ? ", your rival" : "");
    if (P.kind === "gov") return "Governor " + s;
    if (P.kind === "press") return P.name + ", News One";
    if (P.kind === "gang") return P.name + ", " + P.title;
    if (P.kind === "envoy") return P.name + ", ambassador";
    return P.name;
  }
  // the one who leads the other side
  const foe = function (L) { return L.filter(function (p) { return p.kind === "rival"; })[0] || L.filter(function (p) { return p.kind === "sen" && p.rival; })[0] || null; };
  function three(skip) {
    const T = MT(), L = T ? safe(function () { return T.people(); }, []) : [], out = [], W = T ? safe(T._world, {}) : {}, d = W.day | 0, off = skip || {};
    const add = function (p) {
      if (!p || out.length > 2 || off[p.id] || out.indexOf(p) >= 0 || safe(function () { return T.expected(p.id); }, null)) return;
      const m = safe(function () { return T.memory(p.id); }, {}); if (m.asked != null && m.asked > -90 && d - m.asked < 4) return;      // (asked ten minutes ago: he has his answer)
      out.push(p);
    };
    const by = function (k) { return L.filter(function (p) { return p.kind === k; }); }, role = function (r) { return L.filter(function (p) { return p.role === r; })[0]; };
    add(foe(L)); add(role("general") || role("bureau"));
    // whoever the day is about
    add(by("crowd")[0]);
    if (W.enemy) add(by("envoy").filter(function (p) { return p.org === W.enemy; })[0]);
    add(by("press")[0]);
    const n = sun(), turn = function (k) { const A = by(k); return A.length ? A[n % A.length] : null; };
    add(turn("gang")); add(turn("gov")); add(turn("biz")); add(turn("sen")); add(turn("envoy")); add(role("treasury")); add(role("cia"));
    return out;
  }
  // ---- what he says when they have hung up -------------------------------------
  function relay(P, a) {
    const v = a.verdict;
    if (v === "no") return a.why === "asked" ? "They said the same thing as before." : P.kind === "crowd" ? "They don't trust you, sir. They said no." : "They said no, sir.";
    if (v === "now") return P.from === "house" ? "They're on their way up." : P.from === "gate" ? "They're letting " + him(P) + " through." : "I'm sending a car, sir.";
    if (v === "later") return "I'll see that " + he(P).toLowerCase() + " gets in.";
    if (v === "sends") return "It's better than nothing.";
    return "";
  }

  // ---- the scene ---------------------------------------------------------------
  let S = null;                                   // { ped, left: [], n, no, done, at: [{t, fn}] }
  const later = function (s, fn) { if (S) S.at.push({ t: CLOCK + s, fn: fn }); };
  const live = function () { return !!(S && S.ped && !S.ped.dead && !S.ped.rage && !S.ped.surrender && S.ped.state !== "flee" && seated()); };
  function end(quiet) { const s = S; S = null; if (!s) return; if (s.ped) s.ped._onCall = false; if (s.done) safe(function () { return s.done(quiet ? null : "done"); }, 0); }
  const secsOf = function (l) { return Math.max(1.8, 1.1 + l.length * 0.05); };
  // somebody says something to its end, and then
  function tell(by, line, next) {
    if (!line) { next(); return; }
    const last = function (l) { if (!S) return; if (CBZ.speech && CBZ.speech.say) safe(function () { return CBZ.speech.say(by, l, { secs: secsOf(l), force: true, important: true }); }, 0); later(secsOf(l) + 0.35, next); };
    if (CBZ.sayThen) CBZ.sayThen(by, line, last); else last(line);
  }
  function put(line, L, then) {
    const UI = CBZ.campaignUI, s = S; if (!live() || !UI || !UI.say) { end(true); return; }
    const show = function (last) {
      if (S !== s || !live()) { end(true); return; }
      const D = ["left", "right", "up"]; let pr = null;
      try { pr = UI.say(s.ped.name, last || "", L.map(function (c, i) { return { id: c.id, label: c.label, dir: D[i] }; }), { actor: s.ped, cinematic: true, timeout: 30 }); } catch (e) { pr = null; }
      if (!pr || !pr.then) { end(true); return; }
      pr.then(function (c) { if (S !== s) return; then(c == null || c === "silence" ? null : String(c)); });
    };
    if (CBZ.sayThen && line) CBZ.sayThen(s.ped, line, show); else show(line);
  }
  // the telephone in his hand, on the speaker
  function voice(P) {
    const p = S.ped, a = p.group ? p.group.rotation.y : 0;
    return { name: P.name, pos: { x: p.pos.x + Math.cos(a) * 0.34, y: (p.pos.y || 0) + 1.35, z: p.pos.z - Math.sin(a) * 0.34 }, headY: 0.1 };
  }
  function ring(P) {
    const s = S; s.left = s.left.filter(function (q) { return q.id !== P.id; }); s.n++;
    tell(s.ped, P.kind === "crowd" ? "Somebody down there's got a phone, sir. Hold on." : "Let me get " + him(P) + ". You're on speaker.", function () {
      if (!live()) { end(true); return; }
      s.ped._onCall = true; if (CBZ.sfx) safe(function () { CBZ.sfx("switch", { vol: 0.35 }); }, 0);
      later(1.8, function () { if (live()) heard(P, safe(function () { return MT().ask(P.id); }, null)); else end(true); });
    });
  }
  function heard(P, a) {
    const s = S; if (!a || !a.line) { s.ped._onCall = false; more("Nobody's answering, sir."); return; }
    tell(voice(P), a.line, function () {
      if (!live()) { end(true); return; }
      if (a.verdict === "price") {
        put("What should I tell them?", [{ id: "pay", label: a.price.label }, { id: "no", label: "Reject" }], function (c) {
          if (c !== "pay") { safe(function () { MT().declined(P.id); }, 0); s.ped._onCall = false; more("Okay, never mind."); return; }
          const b = safe(function () { return MT().pay(P.id); }, null); tell(voice(P), b && b.line || "", function () { if (!S) return; s.ped._onCall = false; more(b ? relay(P, b) : ""); });
        });
        return;
      }
      s.ped._onCall = false; if (a.verdict === "no" && a.why !== "asked") { const B = book(); if (B) B.no = 1; if (!s.no && s.first) { s.no = true; more("I told you they might say no."); return; } s.no = true; }
      more(relay(P, a));
    });
  }
  function more(line) {
    const s = S; if (!live()) { end(true); return; }
    if (!s.left.length || s.n > 2) { bye(line); return; }
    put((line ? line + " " : "") + "Who else?", s.left.slice(0, 2).map(function (p) { return { id: p.id, label: label(p) }; }).concat([{ id: "bye", label: "End" }]), function (c) {
      const P = c && s.left.filter(function (q) { return q.id === c; })[0]; if (P) ring(P); else bye("");
    });
  }
  function bye(line) {
    const s = S, B = book() || {}, T = MT(); let out = line || "";
    if (s.first && !B.no) {                       // (he picked only the ones who come: then he hears about the other one)
      const F = s.foe, a = F ? safe(function () { return T.ask(F.id); }, null) : null;
      if (a && a.verdict === "no" && a.line) { B.no = 1; out += (out ? " " : "") + "I rang " + label(F).split(",")[0] + " before I came in. \"" + a.line + "\""; }
    }
    if (!B.told) { B.told = 1; out += (out ? " " : "") + "If you want anybody else, call me."; } else if (!out) out = "Yes, " + (safe(function () { return CBZ.player.gender; }, g.playerGender) === "f" ? "ma'am" : "sir") + ".";
    if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit, 0);
    tell(s.ped, out, function () { end(false); });
  }
  function scene(ped, done, first) {
    if (S || !ped || ped.dead || !seated()) { if (done) done(null); return false; }
    const L = three(); if (!L.length) { if (done) done(null); return false; }
    const B = book(); if (B) { B.day = sun(); B.n = (B.n | 0) + 1; }
    S = { ped: ped, left: L, n: 0, no: false, first: !!first || !B || B.n === 1, foe: foe(safe(function () { return MT().people(); }, [])), done: done || null, at: [] };
    put(S.first ? "Who do you want to see, sir? I'll call them. They might say no." : "Who do you want to see, sir?", L.map(function (p) { return { id: p.id, label: label(p) }; }), function (c) {
      const P = c && L.filter(function (q) { return q.id === c; })[0]; if (P) ring(P); else bye("");
    });
    return true;
  }

  // ---- when he comes -------------------------------------------------------------
  const W = { want: false, since: 0, asked: false, wrote: false, tries: 0, at: 0 };
  function reset() { W.want = false; W.asked = false; W.wrote = false; W.at = 0; S = null; }
  const been = function () { if (!seated()) return true; const B = book(); return !B || (B.n | 0) > 0 || W.wrote || PS().vacant("vp") || CLOCK - W.since > 240; };
  function come() {
    const c = safe(function () { return PS().person("vp"); }, null); if (!c) return;
    W.asked = true;
    OF().offer({ id: "a:vp:" + sun(), via: "aide", topic: "schedule", who: { name: c.name, role: "vp" }, expires: 900, line: "Who do you want to see, sir?", briefOnly: true, yes: { label: "Yes" }, no: { label: "No" },
      speak: function (ped, done) { W.want = W.asked = false; W.at = CLOCK + 60; scene(ped, done); },      // (and tomorrow morning again)
      ifIgnored: function () { W.asked = false; W.want = true; W.at = CLOCK + 45; } });
  }
  // ---- "give me a name" -----------------------------------------------------------
  const NM = { at: 0, role: null };
  function heardOf(e) { const B = book(); if (!B || B.name || NM.at || !e || !/^(attack|kill|detain)$/.test(e.mode || "") || !CBZ.sentMen || !seated()) return; NM.role = PS().vacant("general") ? PS().vacant("bureau") ? null : "bureau" : "general"; if (NM.role) NM.at = CLOCK + 40; }
  function offerName() {
    const B = book(), c = safe(function () { return PS().person(NM.role); }, null); NM.at = 0; if (!B || !c) return; B.name = 1;
    OF().offer({ id: "p:name", via: "phone", topic: "names", kind: "people", who: { name: c.name, role: NM.role }, expires: 240,
      line: "I heard what your men did, sir. If you ever need somebody picked up, give me a name and I'll send people.",
      yes: { label: "Name target", reply: "Who is it, sir?", run: function () { NM.ask = CLOCK + 3.9; } }, no: { label: "Reject", reply: "You know where to find me, sir." } });
  }
  function askName() {
    const UI = CBZ.campaignUI, SM = CBZ.sentMen, c = safe(function () { return PS().person(NM.role); }, null), N = safe(function () { return SM.names(NM.role); }, []).slice(0, 3); NM.ask = 0; if (!UI || !UI.say || !c || !N.length) return;
    const D = ["left", "up", "right"], q = function (line, L, then) { let pr = null; try { pr = UI.say(c.name, line, L.map(function (o, i) { return { id: o.id, label: o.label, dir: D[i] }; }), { phone: true, cinematic: true, timeout: 25 }); } catch (e) { pr = null; } if (pr && pr.then) pr.then(function (k) { const o = L.filter(function (x) { return x.id === k; })[0]; if (o) then(o); }); };
    q("Who?", N.map(function (n) { return { id: n.id, label: n.name, n: n }; }), function (o) {
      const p = o.n.gender === "f" ? "her" : "him";
      q("What do you want us to do, sir?", [{ id: "detain", label: "Arrest " + p }, { id: "kill", label: "Kill " + p }, { id: "no", label: "Cancel" }], function (v) { if (v.id === "no") return; const r = safe(function () { return SM.ask(NM.role, o.id, v.id); }, null); if (r && r.line && CBZ.speech) CBZ.speech.phone(r.line, { secs: 3.6 }); });
    });
  }
  let acc = 0, el = 0, hooked = false;
  CBZ.onUpdate(38.79, function (dt) {
    const e = g.elapsed || 0; if (e < el) { reset(); W.since = CLOCK; } el = e;
    if (g.state !== "playing") return; CLOCK += Math.min(0.1, dt || 0);
    if (S) { for (let i = S.at.length - 1; S && i >= 0; i--) if (CLOCK >= S.at[i].t) { const f = S.at.splice(i, 1)[0].fn; f(); } if (S && !live()) end(true); }
    if ((acc += dt) < 1) return; acc = 0;
    if (!hooked && Pz() && Pz().on) { hooked = true; safe(function () { Pz().on("sworn", function () { reset(); W.since = CLOCK; NM.at = NM.ask = 0; }); Pz().on("guards-order", heardOf); }, 0); }
    if (NM.at && CLOCK > NM.at && seated()) offerName(); if (NM.ask && CLOCK > NM.ask) { if (seated()) askName(); else NM.ask = 0; }
    if (!seated() || W.asked || S || CLOCK < W.at) return;
    const B = book(), h = hour(); if (!B || PS().vacant("vp") || B.day === sun() || h < 7.5 || h > 19 || (B.n | 0) > 0 && safe(function () { return PS().loyalty("vp"); }, 60) < 30) return;
    // the Chief of Staff speaks first; then he is already on his way over
    if (CLOCK - W.since < ((B.n | 0) ? 60 : 9)) return;
    const body = safe(function () { return PS().bodyOf("vp"); }, null);
    if (body && !W.want) { W.want = true; come(); }
    else if (W.want) come();
    // he is out there with the crowd, and nobody comes to him: he gets it in writing
    if (!(B.n | 0) && !W.wrote && CLOCK - W.since > 150 && CBZ.phoneNotify && !(OF().here && OF().here())) { W.wrote = true; const c = PS().person("vp"); if (c) safe(function () { CBZ.phoneNotify({ app: "messages", from: c.name, text: "If you want to see somebody in your office, call me and I'll ask them. They might say no.", priority: 2 }); }, 0); }
  });

  CBZ.presidentRings = { been: been, three: three, label: label, relay: relay, scene: scene, state: function () { const B = book() || {}; return { been: been(), on: !!S, n: B.n | 0, no: !!B.no, want: W.want, asked: W.asked }; } };
})();
