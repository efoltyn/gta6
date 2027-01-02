/* ============================================================
   city/removal.js: HOW A PRESIDENT IS PUT OUT OF OFFICE.

   WHAT WAS WRONG (owner: "I'm out of power way way too fast, it should happen but not so instant"). Two dead filed articles in
   the frame of the shot, six dead or two dead officers took the seat in that same frame, and the marshals gave him thirty
   seconds. Every witness who rang the police counted as another body, and a gunman shot at his own gate counted as a murder.

   NOW IT IS ONE CASE, and the country works through it while he is still President:

     word      ~45 s   the Chief of Staff rings: what do I tell them?
     recall     3 min  the Speaker calls the House back
     hearing    4 min  witnesses before the committee; people at his gate; the whip rings
     house      4 min  the House votes (a majority impeaches; short of it the case is over)
     senate     3 min  the trial opens
     count      3 min  they are about to vote
     verdict    3 min  two thirds convict, and the Vice President is sworn in; short of it he stays
     out        20 s   what the next President writes him, and then the warrant

   About twenty minutes from the shot to the verdict. Each new killing brings the next step nearer, never past MIN of it. A
   massacre has a shorter way: THE CABINET (weight 8 and up) meets without him and signs or does not. It takes six minutes too.
   What he does in between counts: what he told the press, the whip's deals, the address, the senators he sees
   (president_meet.js), the Vice President he sends to the Hill (president_staff.js), whom he has in his cabinet.
   Nothing is forgotten while a case is open (politics.js congress.impeach, presidency.js scandal).

   A scandal without a body (presidency.js day tick) is the same case, begun at the hearing.

     CBZ.removal { body(ped, o) somebody he killed -> false: they were armed and after him, that is no crime
                   deed(info)   it was reported -> how many dead that makes known (0: they knew); crowd: those without a name (newsroom.js)
                   open(why)  close(headline)  on()  state()  voteDay() }
   Kept in presidency.js's own record (S.trial). LOAD: after presidency.js; everything else is read when it is there.
   Check: node tools/removal-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.removal) return;
  const g = CBZ.game || (CBZ.game = {});
  const STEPS = ["word", "recall", "hearing", "house", "senate", "count", "verdict"];
  const GAP = { word: 0.3, recall: 1.2, hearing: 1.6, house: 1.6, senate: 1.3, count: 1.2, verdict: 1.2 };      // world days of 150 s
  const MIN = 0.8, HASTE = 0.3;                 // two minutes between two steps at the very least; what a new killing takes off
  const CABINET_AT = 8, CABINET_MEETS = 1, CABINET_SIGNS = 1.6;
  const HOUSE = 435, NEED_SENATE = 67;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[removal]", e); return d; } };
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  const P = function () { return CBZ.presidency || null; }, Pol = function () { return CBZ.politics || null; }, PS = function () { return CBZ.presidentStaff || null; }, O = function () { return CBZ.presidentOffice || null; };
  const book = function (v) { const p = P(); return p && p.trial ? (v !== undefined ? p.trial(v) : p.trial()) : null; };
  const save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); };
  const sits = function () { const p = P(), c = p && p.current ? safe(function () { return p.current(); }, null) : null; return !!(c && c.kind === "player"); };
  const strong = function () { const p = Pol(); return !!(p && p.authoritarian && safe(function () { return p.authoritarian(); }, false)); };      // (no Congress to do it: his generals do, city/insiders.js, city/dissent.js)

  // the clock of the case: world days, and how far into this one
  let dayWas = null, part = 0;
  const now = function () { return (CBZ.worldDay ? CBZ.worldDay() : 0) + part; };

  // ---------------------------------------------------------------- words
  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"], num = function (n) { return NUM[n] || String(n); }, Cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  const sir = function () { return ((CBZ.player && CBZ.player.gender) || g.playerGender) === "f" ? "ma'am" : "sir"; };
  const inWords = function (n) { return CBZ.paceWords ? CBZ.paceWords(n) : "in a few hours"; };
  const whereOf = function (x, z) { const N = CBZ.news; return N && N.whereWords ? safe(function () { return N.whereWords(x, z); }, "") : ""; };
  const total = function (T) { return (T.dead | 0) + (T.cops | 0); };
  const people = function (n) { return n === 1 ? "one person" : num(n) + " people"; };
  // "the killing of two people outside the White House"
  function deed(T, bare) {
    const n = total(T), at = bare ? "" : T.where || "";
    if (!n) return T.why === "abuse" ? "abuse of power" : "the shooting" + at;
    if (T.cops && !T.dead) return "the killing of " + (T.cops === 1 ? "a police officer" : num(T.cops) + " police officers") + at;
    return "the killing of " + people(n) + at + (T.cops ? ", " + (T.cops === 1 ? "a police officer" : num(T.cops) + " police officers") + " among them" : "");
  }
  const vpName = function () { const p = PS(), v = p && p.person && safe(function () { return p.has && !p.has("vp") ? null : p.person("vp"); }, null); return v && v.name || null; };
  const loyal = function (role) { const p = PS(); return p && p.loyalty ? safe(function () { return p.loyalty(role); }, 60) : 60; };

  // ---------------------------------------------------------------- who says it, and how
  const news = function (h, sub, breaking) { const o = O(); if (o && o.news) safe(function () { o.news(h, { kind: breaking === false ? "story" : "breaking", cat: "POLITICS", sub: sub || "" }); }); };
  const text = function (from, t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: t, priority: 2 }); }); };
  const chief = function () { const p = PS(), c = p && p.person && safe(function () { return p.has && !p.has("chief") ? null : p.person("chief"); }, null); return c && c.name || null; };
  // on the desk when he is at it, in his pocket when he is not (president_office.js offer); from whoever is left if that chair is empty
  function call(role, id, line, yes, no, missed, ignored) {
    const o = O(), who = role === "whip" ? { name: safe(function () { return o.whip(); }, null) || "The party whip", role: "whip" } : { name: chief(), role: "chief" };
    const r = o && o.offer && who.name ? safe(function () { return o.offer({ id: "removal:" + id + ":" + Math.floor(now() * 10), via: "phone", now: true, urgent: true, topic: "removal", who: who, expires: 170, line: line, yes: yes, no: no, missedLine: missed, ifIgnored: ignored }); }, null) : null;
    if (!r) { text(who.name || "The White House", line); if (ignored) ignored(); }
  }

  // ---------------------------------------------------------------- the bodies, and what is known of them
  const BODIES = [];           // { x, z, sx, sz, cop, told }
  function body(ped, o) {
    o = o || {}; if (!ped || !ped.pos) return true;
    const you = CBZ.city && CBZ.city.playerActor, cop = !!o.cop;
    // a man with a gun who came for him: at his own gate, on a stage, in an alley
    if (!cop && o.armed && ped.rage && (ped.rage === you || ped.rage === CBZ.player) && !ped._protUnit && !ped._stateStaff && ped.organization !== "state") return false;
    const p = CBZ.player && CBZ.player.pos || ped.pos; if (BODIES.some(function (b) { return b.ped === ped; })) return true;      // (the shot and the report of it both come by here)
    BODIES.push({ ped: ped, x: ped.pos.x, z: ped.pos.z, sx: p.x, sz: p.z, cop: cop, told: false }); if (BODIES.length > 80) BODIES.shift();
    return true;
  }
  // somebody rang it in, or an officer saw it: whoever lies there is known now, and only once
  function found(info) {
    const x = info.x, z = info.z; let dead = 0, cops = 0;
    for (const b of BODIES) { if (b.told || x != null && Math.min(Math.hypot(b.x - x, b.z - z), Math.hypot(b.sx - x, b.sz - z)) > 70) continue; b.told = true; if (b.cop) cops++; else dead++; }
    return { dead: dead, cops: cops };
  }
  const weight = function (T) { return (T.dead | 0) + (T.cops | 0) * 2.5 + (T.force || 0); };

  function reported(info) {
    info = info || {}; const kill = !!info.kill, f = kill ? found(info) : { dead: 0, cops: 0 }; f.dead += info.crowd | 0; const n = f.dead + f.cops; let T = book();
    if (strong() || !sits()) return n;
    if (T && T.step === "gone") return n;
    const force = !kill && !n && !info.sameEvent && (info.stars | 0) >= 2 ? 0.5 : 0; if (!n && !force) return 0;
    if (!T) {
      const p = P(), F = p.priors ? p.priors(force) : force;                 // (a brandished gun and a stolen cruiser add up as well, only slower)
      if (!n && F < 2) return 0;
      T = open(n ? "dead" : "force", info); if (!T) return n;
    }
    T.dead = (T.dead | 0) + f.dead; T.cops = (T.cops | 0) + f.cops; T.force = Math.min(4, (T.force || 0) + force);
    if (T.why === "abuse" && n) T.why = "dead"; if (n && info.x != null) T.where = whereOf(info.x, info.z) || T.where;
    if (n && T.step !== "word") {                                            // he goes on with it
      T.next = Math.max(now() + 0.25, Math.max((T.last || 0) + MIN, T.next - HASTE * Math.min(3, n)));
      if (T.said === "self") T.said = "lied";
      if (T.cab && T.cab.done && weight(T) > T.cab.w + 6) T.cab = null;
    }
    save(); return n;
  }

  // ---------------------------------------------------------------- the case
  function open(why, info) {
    if (!sits() || strong()) return null; let T = book(); if (T) return T;
    const first = why === "abuse" ? "hearing" : "word";
    T = book({ why: why, dead: 0, cops: 0, force: 0, where: info && info.x != null ? whereOf(info.x, info.z) : "", step: first, next: now() + (why === "abuse" ? 0.9 : GAP.word), last: now(), lean: 0, said: null, cab: null });
    if (why === "abuse") { file(T, "Lawmakers introduce articles of impeachment against president", "They accuse the President of abuse of power"); text(chief() || "The White House", "They filed articles this morning, " + sir() + ". Abuse of power. The committee starts hearing people today, so whatever you were planning to say about it, say it soon."); }
    save(); return T;
  }
  function close(h, sub) { const T = book(); if (!T) return; book(null); BODIES.length = 0; const C = congress(); if (C) C.impeach = Math.max(0, (C.impeach || 0) * 0.35); if (h) news(h, sub); save(); }
  const congress = function () { const p = P(); return p && p.politicsStore ? safe(function () { return p.politicsStore().congress; }, null) : null; };
  function left(T) { let n = Math.max(0, T.next - now()); for (let i = STEPS.indexOf(T.step) + 1; i > 0 && i < STEPS.length; i++) n += GAP[STEPS[i]]; return n; }
  const voteDay = function () { const T = book(); return T && STEPS.indexOf(T.step) >= 2 ? Math.max((CBZ.worldDay ? CBZ.worldDay() : 0) + (T.step === "verdict" ? 0 : 1), Math.ceil(now() + left(T) - 0.5)) : null; };
  function file(T, h, sub) { const p = P(); if (p && p.emit) safe(function () { p.emit("impeach", { day: Math.ceil(now() + left(T)), headline: h, sub: sub, emergency: T.why !== "abuse" }); }); }
  /* WHAT THE VOTE WOULD BE TODAY: politics.js's own count of the two parties, leaning on what he did. One death is close; an
     officer, or two in the street, is not, unless he works for it */
  const lean = function (T) { return (T.why === "abuse" ? 0 : 1.4 * Math.sqrt(weight(T))) + (T.lean || 0); };
  function tally(house) {
    const T = book(), p = Pol(), v = p && p.vote ? safe(function () { return p.vote("impeach", { lean: lean(T) + (house ? 0.35 : 0) }); }, null) : null, all = v ? v.yes + v.no : 0, f = all > 0 ? v.yes / all : 0.7;
    const of = house ? HOUSE : 100, yes = clamp(Math.round(f * of), 0, Math.round(of * 0.94)); return { yes: yes, no: of - yes, pass: yes >= (house ? (HOUSE + 1) / 2 : NEED_SENATE) };
  }
  const bend = function (T, d) { const q = book(); if (q !== T) return; T.lean = clamp((T.lean || 0) + d, -3, 2); save(); };

  const RUN = {
    word: function (T) {
      const n = total(T), w = T.where || "", s = sir();
      const line = !n ? "The police have you firing a gun" + w + ", " + s + ". There are at least six videos of it. What do I tell the press?"
        : T.cops && !T.dead ? (T.cops === 1 ? "A police officer is" : Cap(num(T.cops)) + " police officers are") + " dead" + w + ", " + s + ", and the officers who were there say it was you. The Commissioner is on my other line. What happened?"
        : n === 1 ? "Somebody's been killed" + w + ", " + s + ". The police have witnesses, and the witnesses are saying it was you. Every network has my number. What do I tell them?"
        : Cap(num(n)) + " people are dead" + w + ", " + s + ". Everybody who was there says it was you. I've got the networks on hold. What do I tell them?";
      call("chief", "word", line,
        { label: "Self-defense", reply: "Okay. I'll say you were in danger and you'll make a statement. If there's video that shows something else, I need to hear it from you first.", run: function () { T.said = "self"; bend(T, -0.35); } },
        { label: "Say nothing", reply: "Then the only people talking tonight will be the witnesses.", run: function () { T.said = "none"; bend(T, 0.1); } },
        "I called you about " + deed(T) + ". I had to tell the press we had no comment.", function () { T.said = T.said || "none"; });
    },
    recall: function (T) {
      const n = total(T), whom = !n ? "opens fire" + (T.where || "") : T.cops && !T.dead ? "kills " + (T.cops === 1 ? "police officer" : num(T.cops) + " police officers") : "kills " + people(n);
      news("Speaker calls House back after president " + whom, "Members were told to be at the Capitol by tonight");
      text(chief() || "The White House", "The Speaker is calling the House back. Some of our own people are flying in, " + sir() + ", and I don't think they're coming to help. The committee sits first, then the full House votes. If you want to talk to anybody up there, do it now.");
    },
    hearing: function (T) {
      const n = total(T), lied = T.said === "lied" || T.said === "self" && (n > 1 || T.cops);
      if (T.why !== "abuse") file(T, lied ? "Video contradicts president's account of " + (n > 1 || T.cops ? "killings" : "killing") : "Witnesses describe " + (n > 1 ? "killings" : n ? "killing" : "shooting") + " to House committee",
        lied ? "It was played twice before the House committee" : "\"Nobody was threatening " + (sir() === "sir" ? "him" : "her") + ". We were just standing there.\"");
      if (lied) bend(T, 0.7);
      const pub = CBZ.presidentPublic; if (pub && pub.protest && T.why !== "abuse") safe(function () { return pub.protest(Math.min(70, 18 + weight(T) * 5), deed(T, true), "removal", Math.min(1, 0.45 + weight(T) * 0.05)); });
      call("whip", "hearing", (lied ? "I just sat through that video with forty members of our party. Nobody said a word. " : T.why === "abuse" ? "The committee's done for the day, and it wasn't good. " : "I was in the hearing. Half that committee was crying by the end, and some of those are ours. ") + "The House votes " + inWords(GAP.house) + ". You can go on television, or I can start promising people things.",
        { label: "Make promises", reply: "All right. It'll cost you a couple of bridges and at least one ambassador. I'll call you after the vote.", run: function () { bend(T, -0.45); const pol = safe(function () { return CBZ.cityWorldEnsure().politics; }, null); if (pol) pol.scandal = Math.min(100, (+pol.scandal || 0) + 2); } },
        { label: "I'll go on TV", reply: "Do it today, and say their names. Don't make it about you.", run: function () { bend(T, -0.1); } },
        "The whip rang after the hearing and didn't get you. Some of the votes he was holding have gone home.", function () { bend(T, 0.15); });
    },
    house: function (T) {
      const v = tally(true); T.house = [v.yes, v.no];
      if (!v.pass) { close("House votes down impeachment, " + v.no + " to " + v.yes, "The President stays in office"); text(chief() || "The White House", v.no + " to " + v.yes + ". It's over, " + sir() + ". Please, let's have a quiet week."); return false; }
      news("House impeaches the President, " + v.yes + " to " + v.no, "The Senate opens the trial " + inWords(GAP.senate));
      const s = tally(false), keep = 100 - s.yes;
      call("chief", "house", v.yes + " to " + v.no + ", " + sir() + ". You've been impeached. It goes to the Senate now, and they need sixty-seven votes to remove you. The whip has you at " + num(keep) + " who'll stay with you, and you need thirty-four. If you'd rather not sit through it, there's a letter you can sign.",
        { label: "Fight it", reply: keep < 16 ? "Then I'll fight it with you. I want you to know what it looks like, though." : s.pass ? "Then we have a few hours to find " + num(34 - keep) + " senator" + (34 - keep === 1 ? "" : "s") + ". I'll get you a list." : "Then let's make sure those " + num(keep) + " stay where they are.", run: function () {} },
        { label: "Resign", reply: "I'm sorry, " + sir() + ". I'll bring the letter in and call the Vice President.", run: function () { out("resigned"); } },
        "I tried you after the House vote. The Senate has it now.");
    },
    senate: function (T) {
      const s = tally(false), keep = 100 - s.yes; news("Senate opens trial of the President", "It takes 67 of 100 votes to remove a president", false);
      text(safe(function () { return O().whip(); }, null) || "The party whip", keep < 16 ? "I count " + num(keep) + " with you, and you need 34. I'm not going to tell you that's close. Have you talked to a lawyer?" : keep >= 34 ? "I count " + num(keep) + " with you. You need 34. That's enough if nobody gets scared, and they scare easily. Keep calling them." : "I count " + num(keep) + " with you, and you need 34. A call from you is worth ten of mine. Get some of them in the room if you can.");
    },
    count: function (T) {
      const l = loyal("vp"), v = vpName();
      if (v) text(v, l >= 55 ? "I've spent all day in that building. They vote soon. I told them I don't want your job, and I meant it. Good luck, " + sir() + "." : "You should know they've asked me to be at the Capitol for the vote. I said I would be. I thought you'd want to hear that from me.");
      news("Closing arguments end in Senate trial", "Senators are expected to vote " + inWords(GAP.verdict), false);
    },
    verdict: function (T) {
      const v = tally(false); T.senate = [v.yes, v.no];
      if (v.pass) { out("convicted"); return false; }
      close("Senate acquits the President, " + v.no + " to " + v.yes, "It needed 67 votes to convict"); text(chief() || "The White House", "They only got " + v.yes + ". You're still the President, " + sir() + ". I'm going to go lie down on the floor of my office for ten minutes."); return false;
    },
  };

  // ---------------------------------------------------------------- the other way: his own cabinet
  function cabinet(T) {
    const w = weight(T); if (T.cab && T.cab.done || w < CABINET_AT || T.step === "word" || !vpName()) return;
    const roles = (P().CABINET_ROLES || []).map(function (r) { return r.key; }).filter(function (k) { return k !== "chief" && k !== "vp" && (!PS() || !PS().has || safe(function () { return PS().has(k); }, true)); });
    if (roles.length < 3) return;
    if (!T.cab) {
      T.cab = { at: now() + CABINET_MEETS, w: w, soft: 0 }; save(); return;
    }
    const c = T.cab; if (now() < c.at) return;
    if (!c.met) {
      c.met = 1; c.at = now() + CABINET_SIGNS; c.w = w;
      call("chief", "cabinet", "The Vice President has the Cabinet downstairs with the door shut, " + sir() + ". Nobody told me, I walked in on it. They're reading the Twenty-fifth Amendment. If most of them sign, you're out today, and they don't need Congress for it.",
        { label: "Tell them I'll stop", reply: "I'll tell them. They're going to want to see it, though.", run: function () { c.soft = 12; } },
        { label: "Let them sign", reply: "Yes, " + sir() + ".", run: function () {} },
        "I called to tell you the Cabinet was meeting without you.");
      save(); return;
    }
    const bar = 42 + Math.min(42, weight(T) * 2.2) - (c.soft && weight(T) <= c.w ? c.soft : 0);
    const yes = roles.filter(function (k) { return loyal(k) < bar; }).length, need = Math.floor(roles.length / 2) + 1; c.done = 1; c.w = weight(T);
    if (yes >= need && loyal("vp") < bar + 8) { T.signed = [yes, roles.length]; out("cabinet"); return; }
    news("Cabinet falls short of removing the President", yes >= need ? "Vice President " + vpName() + " refused to sign" : "It needed " + need + " signatures and got " + yes);
    text(chief() || "The White House", yes >= need ? "They had the votes, and " + vpName() + " wouldn't sign. You owe that one a very nice bottle of something." : yes ? Cap(num(yes)) + " of them signed. They needed " + num(need) + ". You'll be sitting across a table from all of them on Monday." : "Nobody signed. They talked for an hour and went back to work.");
    save();
  }

  // ---------------------------------------------------------------- out
  function out(how) {
    const T = book(), p = P(); if (!T || !p || !p.oust) return; const s = T.senate, v = vpName(), next = v ? v + " has been sworn in." : "Nobody has been sworn in yet.";
    const q = { convicted: { how: "removed by the Senate", title: "THE SENATE CONVICTS", line: "The Senate voted " + (s ? s[0] + " to " + s[1] : "") + " to remove the President for " + deed(T) + ". " + next },
      cabinet: { how: "removed by the Cabinet", title: "THE CABINET REMOVES THE PRESIDENT", line: (T.signed ? Cap(num(T.signed[0])) + " of " + num(T.signed[1]) + " Cabinet members" : "The Cabinet") + " signed the letter, over " + deed(T) + ". " + next },
      resigned: { how: "resigned", title: "THE PRESIDENT RESIGNS", line: "The letter was one sentence long. It came hours before the Senate was to open a trial over " + deed(T) + ". " + next } }[how];
    const h1 = how === "convicted" ? "Senate convicts the President" + (s ? ", " + s[0] + " to " + s[1] : "") : how === "cabinet" ? "Cabinet removes the President from office" : "The President resigns";
    const w = weight(T), pardon = how === "resigned" && loyal("vp") >= 58;
    safe(function () { return p.oust({ how: q.how, why: deed(T), title: q.title, line: q.line, headline: h1 }); }, null); if (sits()) return;
    // the case goes on without the office: what the next one writes, and then the warrant
    book({ step: "gone", how: how, next: now() + 0.16, vp: v, pardon: pardon, w: w, why: T.why, dead: T.dead, cops: T.cops, where: T.where }); BODIES.length = 0; if (how !== "resigned" && p.impeached) p.impeached(); save();
  }
  function gone(T) {
    if (T.wrote) { book(null); save(); const p = P(); if (T.pardon || !p || !p.charge) return; const n = total(T); if (n || T.why === "force" || T.how === "convicted") safe(function () { return p.charge(T.cops ? "Murder of a police officer" : n ? "Murder" : "Crimes in office", null, false); }); return; }
    T.wrote = 1; T.next = now() + (T.how === "resigned" ? 1.6 : 0.8);
    if (T.vp) text(T.vp, T.pardon ? "I'm signing a pardon for you this afternoon. Half the country is going to hate me for it. Go home, and please don't make me regret it."
      : T.how === "resigned" ? "Thank you for not making us do it. The agents will help you with your things. I can't do anything about the police, and I won't try to."
      : "I took the oath a few minutes ago. I'm sorry it went like this. The agents will walk you out of the house, and they'll be decent about it if you are. Get a lawyer."); save();
  }

  // ---------------------------------------------------------------- the clock
  let acc = 0, world = null;
  if (CBZ.onUpdate) CBZ.onUpdate(38.79, function (dt) {
    const d = CBZ.worldDay ? CBZ.worldDay() : 0; if (d !== dayWas) { dayWas = d; part = 0; } else part = Math.min(0.999, part + (dt || 0) / (CBZ.PACE_DAY_SECONDS || 150));
    if ((acc += dt || 0) < 0.5) return; acc = 0; if (g.mode !== "city" || g.state && g.state !== "playing") return;
    if (world !== g.cityWorld) { world = g.cityWorld; BODIES.length = 0; }
    const T = book(); if (!T || CBZ.player && CBZ.player.dead) return;
    if (T.step === "gone") { if (sits()) { book(null); save(); } else if (now() >= T.next) gone(T); return; }
    if (!sits() || strong()) { book(null); save(); return; }
    cabinet(T); if (book() !== T || now() < T.next) return;
    const i = STEPS.indexOf(T.step), step = T.step; if (i < 0) { book(null); return; }
    T.last = now(); if (i + 1 < STEPS.length) { T.step = STEPS[i + 1]; T.next = now() + GAP[T.step]; }
    safe(function () { return RUN[step](T); }); save();
  });

  CBZ.removal = {
    body: body, deed: reported, open: open, close: close, voteDay: voteDay, tally: tally,
    on: function () { const T = book(); return !!T && T.step !== "gone"; },
    state: function () { const T = book(); return T ? { step: T.step, why: T.why, dead: T.dead | 0, cops: T.cops | 0, weight: weight(T), next: T.next - now(), left: T.step === "gone" ? 0 : left(T), house: T.house || null, cabinet: T.cab ? { met: !!T.cab.met, done: !!T.cab.done } : null } : null; },
  };
})();
