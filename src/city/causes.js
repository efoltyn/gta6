/* ============================================================
   city/causes.js — WHO IS OUT THERE, AND WHAT THEY WANT.

   Two crowds faced each other in front of the White House and nobody could
   say who they were: "rival crowds". A crowd is somebody. It is communists
   who want the rich taxed and the big companies taken over, and across the
   road from them monarchists who want this President to be king and a wall
   on the border. This file is that: for each of the country's ten groups
   (city/politics.js) what it asks a President for, what is on its signs,
   what it shouts, and how it comes dressed.

     WANTS     one thing a crowd can want of him. It is an order the game
               really has (`run`), it can be had already (`done`), and there
               are words for it: on the news, on a board, out of a mouth.
     CAUSES    a group on the street: its wants, its clothes, its flags.
     KIT       some come in uniform and stand in ranks (blackshirts, a
               militia, a royal guard, a red bloc), some in what they had on.

   TWO OF THEM AT ONCE (pair): groups that cannot stand each other, each with
   something it still wants. The place, the bodies and the police are
   city/president_public.js's (THE TWO OF THEM); what taking a side does is
   here (back, neither, grant, promise, crown).

   A PROMISE IS REMEMBERED. Whoever he stood with waits three days for what he
   told them they would get, and comes back angry if it has not come.

   PUBLIC  CBZ.causes = { get, want, wantsOf, pair, crowd, names, list,
     back, neither, grant, promise, keepers, state }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.causes) return;
  const g = CBZ.game || (CBZ.game = {});
  const safe = function (f, d) { try { return f(); } catch (e) { return d; } };
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const Pz = function () { return CBZ.presidency || null; }, Pol = function () { return CBZ.politics || null; };
  const rec = function () { const h = CBZ.gov && CBZ.gov.holds ? safe(function () { return CBZ.gov.holds(); }, null) : null; return h && h.kind === "country" ? h.rec : null; };
  const woman = function () { return ((CBZ.player && CBZ.player.gender) || g.playerGender) === "f"; };
  const king = function () { return woman() ? "queen" : "king"; };
  const day = function () { return CBZ.paceTime ? CBZ.paceTime() : 0; };
  const cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  // the term's own book (politics.js keeps it with the save and burns it with the term)
  // (somebody else's term has one too, kept beside it: who has stood in that street already)
  const blank = function () { return { given: {}, owed: [], seen: [], crown: null }; }; let THEIRS = null;
  const keptStreet = CBZ.cityKeep ? CBZ.cityKeep("street", function () { return THEIRS; }) : function () {};
  const ours = function () { const P = Pol(); return P && P._ensure ? safe(function () { return P._ensure(); }, null) : null; };
  const book = function () { const v = keptStreet(); if (v !== undefined) THEIRS = v; const S = ours(); return S ? S.causes || (S.causes = blank()) : THEIRS || (THEIRS = blank()); };
  const news = function (h, sub) { const p = Pz(); if (p && p.emit) safe(function () { p.emit("act", { verb: "cause", headline: h, sub: sub || "", news: true, by: "self", count: 1, reactions: [] }); }); };
  const press = function (key) { const p = Pz(); return p && p.press ? safe(function () { return p.press(key); }, null) || { ok: false, why: "" } : { ok: false, why: "" }; };
  let _B = null, _Bt = -1e9;                                       // (what he may order now: asked once a second, not once a want)
  const button = function (key) { const p = Pz(), t = performance.now(); if (!_B || t - _Bt > 900) { _Bt = t; _B = p && p.buttons ? safe(function () { return p.buttons(); }, null) : null; } const L = _B; if (!L) return false; for (let i = 0; i < L.length; i++) if (L[i].key === key) return !!L[i].ok; return false; };
  const policy = function (vec, headline, sub) { const P = Pol(); return P ? safe(function () { return P.act("policy", { by: "self", verbWord: "order", vec: vec, news: true, headline: headline, sub: sub || "" }); }, null) || { ok: false } : { ok: false }; };
  const signs = function (key, t) { const P = Pol(); return P ? safe(function () { return P.executive(key, t); }, null) || { ok: false } : { ok: false }; };
  const pays = function (n) { const r = rec(); if (!r) return true; if ((r.treasury || 0) < n) return false; r.treasury -= n; return true; };

  // ---------------------------------------------------------------- what can be wanted
  /* over     what it is about ("protesting ..."), what: after "they want", how the news and his own people say it
     plea     what one of them says to his face
     label    his answer on a button, say: his answer out loud, no: when he will not
     signs    boards (22 letters at the most), and what they chant
     done()   they have it already; can() he could give it to them today */
  const WANTS = {
    king: { over: "the crown", what: function () { return "a " + king(); }, you: function () { return "you to be " + king(); }, plea: function () { return "We want you to be our " + king() + "."; }, label: function () { return "Become " + king(); }, say: function () { return "If you want a " + king() + ", then I'll be your " + king() + "."; }, no: "I was elected. I'm not going to be anybody's king.",
      signs: function () { return ["CROWN THE PRESIDENT", "WE WANT A " + king().toUpperCase(), "LONG LIVE THE " + king().toUpperCase()]; },
      done: function () { const r = rec(); return !!(r && r.govType === "monarchy") || !!book().crown; }, can: function () { const c = book().no_crown; return !(c && day() - c < 12); }, run: crown },
    wall: { over: "a border wall", what: "a border wall", plea: "Build the wall.", label: "Build wall", say: "We're going to build the wall. They start tomorrow.", no: "There isn't going to be a wall.", signs: ["BUILD THE WALL", "CLOSE THE BORDER"],
      done: function () { const s = CBZ.stateWall && CBZ.stateWall.status ? safe(function () { return CBZ.stateWall.status(); }, null) : null; return !!(s && (s.ordered || s.done)); }, can: function () { return button("wall"); }, run: function () { return press("wall"); } },
    rich: { over: "taxes on the rich", what: "higher taxes on the rich", plea: "Tax the rich.", label: "Tax rich", say: "The rich are going to pay more. I'm signing it today.", no: "I'm not raising taxes on anybody.", signs: ["TAX THE RICH", "MAKE THEM PAY"], can: function () { return button("taxup"); }, run: function () { return press("taxup"); } },
    seize: { over: "the big companies", what: "big companies nationalized", you: "the government to take over the big companies", plea: "Take over the big companies.", label: "Take companies", say: "Those companies are going to belong to the people who work in them.", no: "The government isn't taking anybody's company.", signs: ["TAKE THE COMPANIES", "NO MORE BOSSES"], once: true, run: function () { return signs("nationalise"); } },
    care: { over: "hospital bills", what: "free hospitals", plea: "Make the hospitals free.", label: "Free hospitals", say: "Nobody in this country is going to get a hospital bill again.", no: "We can't pay for free hospitals.", signs: ["FREE HOSPITALS", "CARE FOR EVERYONE"], once: true, can: function () { const r = rec(); return !r || (r.treasury || 0) >= 9000; },
      run: function () { return pays(9000) ? policy({ welfare: 0.3, taxes: 0.05 }, "President makes hospital care free", "It will cost the treasury millions every year") : { ok: false, why: "We can't pay for that, sir." }; } },
    open: { over: "the refugees at the border", what: "refugees let in", plea: "Let the refugees in.", label: "Let them in", say: "We're going to let them in. All of them.", no: "The border stays the way it is.", signs: ["LET THEM IN", "NO WALLS"], once: true, run: function () { return policy({ nation: -0.3, liberty: 0.1 }, "President opens the border to refugees"); } },
    vote: { over: "the next election", what: "elections protected", you: "you to promise there will always be elections", plea: "Promise us there'll always be elections.", label: "Protect vote", say: "There's going to be an election, and if I lose it, I'll go home.", no: "I'm not here to talk about elections.", signs: ["DEFEND DEMOCRACY", "NO KINGS"], once: true,
      run: function () { const w = CBZ.cityWorldEnsure ? safe(function () { return CBZ.cityWorldEnsure(); }, null) : null; if (w && w.politics) w.politics.emergencyPowers = 0; return policy({ liberty: 0.25, press: 0.1 }, "President signs order to protect elections"); } },
    nonazi: { over: "the neo-Nazis", what: "neo-Nazi groups banned", plea: "Ban the Nazis.", label: "Ban Nazis", say: "Those groups are banned, starting today.", no: "I'm not banning anybody.", signs: ["BAN THE NAZIS", "NEVER AGAIN"], done: function () { return banned("nazi"); }, run: function () { return signs("ban", "nazi"); } },
    nocom: { over: "the communists", what: "communists banned", plea: "Ban the communists.", label: "Ban communists", say: "The Communists are banned, starting today.", no: "You don't get banned for what you think.", signs: ["BAN THE COMMUNISTS", "REDS OUT"], done: function () { return banned("com"); }, run: function () { return signs("ban", "com"); } },
    nospy: { over: "the government listening in", what: "an end to the spying", plea: "Stop listening to our phones.", label: "End spying", say: "As of today, nobody in this government listens to your phone without a judge.", no: "The Agency does its job, and it keeps you safe.", signs: ["STOP SPYING ON US", "MY PHONE IS MINE"], once: true,
      run: function () { const P = Pol(); if (P && P.instNudge) P.instNudge("cia", -4); return policy({ surveillance: -0.3, liberty: 0.1 }, "President signs order to end phone surveillance", "Agents will need a judge's order from now on"); } },
    cut: { over: "their taxes", what: "lower taxes", plea: "Cut our taxes.", label: "Cut taxes", say: "I'm cutting your taxes. It's your money.", no: "We need that money. Taxes stay where they are.", signs: ["CUT OUR TAXES", "WE PAY ENOUGH"], can: function () { return button("taxdown"); }, run: function () { return press("taxdown"); } },
    army: { over: "soldiers' pay", what: "more money for the army", plea: "Give our soldiers a raise.", label: "Pay army", say: "Our soldiers are getting a raise, and they've earned it.", no: "The army has enough money.", signs: ["BACK OUR TROOPS", "PAY OUR SOLDIERS"], run: function () { const r = signs("raisepay", "army"); if (r && r.ok) policy({ military: 0.15 }, null); return r; } },
    nocops: { over: "the police", what: "the police gone", plea: "Get rid of the police.", label: "Cut police", say: "I'm cutting the police budget, and I'm cutting it today.", no: "We're not getting rid of the police.", signs: ["NO MORE POLICE", "WHO DO YOU CALL? US"], run: function () { const r = signs("cutpay", "police"); if (r && r.ok) policy({ police: -0.2, liberty: 0.1 }, null); return r; } },
    free: { over: "the prisoners", what: "prisoners set free", plea: "Let the prisoners out.", label: "Free prisoners", say: "Open the doors. They're going home.", no: "They're in there for a reason.", signs: ["FREE THE PRISONERS", "TEAR IT DOWN"], can: function () { return button("amnesty"); }, run: function () { return press("amnesty"); } },
    party: { over: "the other parties", what: "every other party banned", plea: "One party. That's all this country needs.", label: "One party", say: "From now on there's one party in this country.", no: "People get to vote for whoever they want.", signs: ["ONE PARTY", "END THE ELECTIONS"], done: function () { const r = rec(); return !!(r && r.govType === "fascism"); }, can: function () { return button("fascism"); }, run: function () { return press("fascism"); } },
    troops: { over: "crime in the streets", what: "soldiers on every street", plea: "Put soldiers on the streets.", label: "Send soldiers", say: "There are going to be soldiers on every corner by tonight.", no: "I'm not sending soldiers into our own streets.", signs: ["ORDER NOW", "SEND IN THE ARMY"], can: function () { return button("martial"); }, run: function () { return press("martial"); } },
    peace: { over: "the war", what: "the war over", plea: "End the war.", label: "End war", say: "I'm ending the war! Our troops are coming home!", no: "We're going to finish this war.", signs: ["END THE WAR", "BRING THEM HOME"], done: function () { return !button("peace"); }, run: function () { return press("peace"); } },
  };
  function banned(id) { const P = Pol(), L = P && P.groups ? safe(function () { return P.groups(); }, []) : []; return L.some(function (q) { return q.id === id && q.banned; }); }
  const val = function (v) { return typeof v === "function" ? v() : v; };
  // one of them in plain values (null: there is no such thing)
  function want(id) { const W = WANTS[id]; return W ? { id: id, over: W.over, what: val(W.what), you: val(W.you || W.what), plea: val(W.plea), label: val(W.label), say: val(W.say), no: W.no, signs: val(W.signs) } : null; }
  function open(id) {
    const W = WANTS[id], B = book(), t = B.given[id]; if (!W) return false;
    if (t != null && (W.once || day() - t < 8)) return false;
    if (W.done && safe(W.done, false)) return false;
    return !W.can || !ours() || !!safe(W.can, false);         // (what somebody else may order is not for your buttons to say)
  }

  // ---------------------------------------------------------------- the ten of them
  /* kit: {part (0..1 of them), cut (city/clothes.js PAINT.trade), trim, worn, shirt, pants, hat (city/mob.js HATS: 1 cap, 2 knitted, 5 crown, 6 beret), hatc} the ones in uniform,
          `ranks`: they stand in rows and come in step
     else shirt / cap (0..1): how many of the others wear the colour; hat: what is on their heads more often than not
     flags: city/flags.js ids ("big:" on a pole) or a plain colour, picked at random; nation: how many carry the country's own */
  const CAUSES = {
    com: { color: 0xb01e1e, wants: ["rich", "seize", "peace"], shirt: 0.3, cap: 0.3, kit: { part: 0.45, ranks: true, cut: "shirt", worn: "belt", shirt: 0xa31c1c, pants: 0x202228, hat: 6, hatc: 0x8c1515 }, flags: ["big:regime:communism", "#a8201a"], nation: 0,
      yell: ["Tax the rich!", "Whose side are you on?", "My rent went up again! Do something!", "They laid off my whole shift!", "You eat off gold plates in there!", "Stand with the workers!"], back: "I'm with the communists on this one. You work hard, and you should get paid for it.",
      cheer: ["He's with us! Did you hear that?", "Finally! Somebody said it!", "Workers! Workers! Workers!"] },
    soc: { color: 0xd2506a, wants: ["peace", "care", "open", "rich"], shirt: 0.3, cap: 0.15, flags: ["#d2506a"], nation: 0.4,
      yell: ["My mom can't pay for her medicine!", "People are sleeping in their cars!", "I'm still paying for my son's surgery!", "Do something for us for once!", "We're not asking for much!"], back: "I'm with the socialists on this one. Nobody should go broke because they got sick.",
      cheer: ["Yes! Thank you!", "I'm calling my mom right now!", "About time!"] },
    dem: { color: 0x1f4fa8, wants: ["peace", "vote", "care", "nonazi"], shirt: 0.3, cap: 0.25, flags: ["#1f4fa8"], nation: 0.75,
      yell: ["We vote! That's how this works!", "Listen to the people!", "I brought my kids to see this!", "Nobody's above the law!", "Do the right thing!"], back: "I'm with the Democrats on this one. This is a democracy, and it's going to stay one.",
      cheer: ["Yes! That's what I'm talking about!", "Thank you! Thank you!", "That's my President!"] },
    lib: { color: 0xd9a51e, wants: ["cut", "nospy", "peace"], shirt: 0.35, cap: 0.3, hat: 1, hatc: 0xd9a51e, flags: ["#d9a51e"], nation: 0.45,
      yell: ["Keep your hands off my stuff!", "I need a permit to fix my own porch!", "It's my life! Stay out of it!", "You already take a third of it!", "Who asked you to read my mail?"], back: "I'm with the libertarians on this one. You don't need us watching you, and you don't need us in your wallet.",
      cheer: ["Yes! Just leave us alone!", "Did a President really just say that?", "That's it! That's all we want!"] },
    rep: { color: 0xb3262c, wants: ["cut", "wall"], shirt: 0.25, cap: 0.6, hat: 1, flags: ["#b3262c"], nation: 0.8,
      yell: ["It's our money!", "I can't afford to keep my store open!", "Cut the spending!", "Leave us alone and let us work!", "What about the border?"], back: "I'm with the Republicans on this one. You earned that money, and you should keep it.",
      cheer: ["That's right!", "Now you're talking!", "Finally somebody gets it!"] },
    ana: { color: 0x1a1a1a, wants: ["nocops", "free"], shirt: 0, cap: 0, kit: { part: 0.85, cut: "hoody", shirt: 0x17181b, pants: 0x1b1c21, hat: 2, hatc: 0x121316 }, flags: ["#161616"], nation: 0, violent: 0.35,
      yell: ["Nobody voted for you! I didn't!", "Take your guards and go home!", "We don't need you!", "Tear it all down!", "Who's protecting us from them?"], back: "The anarchists have a point. There are too many police in this country.",
      cheer: ["Wait, what? He's agreeing with us?", "I don't trust it. But okay!", "Now fire the rest of them!"] },
    nazi: { color: 0x2b2b2b, wants: ["nocom", "wall"], shirt: 0, cap: 0, kit: { part: 0.8, ranks: true, cut: "shirt", worn: "belt", shirt: 0x6a5236, pants: 0x1c1b1a, hat: 1, hatc: 0x5b4630 }, flags: ["#1c1b1a"], nation: 0.25, violent: 0.3,
      yell: ["Close the border!", "This country's going under!", "Lock them up!", "Say it! Say you're with us!"], back: "The people in the brown shirts are right about this one.",
      cheer: ["He said it! He really said it!", "You all heard him!"] },
    nat: { color: 0x4b5236, wants: ["wall", "army"], shirt: 0.2, cap: 0.6, hat: 1, kit: { part: 0.5, ranks: true, cut: "shirt", worn: "belt", shirt: 0x59603f, pants: 0x3f442f, hat: 1, hatc: 0x4a5038 }, flags: ["#4b5236"], nation: 0.9,
      yell: ["Our country first!", "My brother's on that border right now!", "Build it!", "Stand up for your own people!", "Stop apologizing for us!"], back: "I'm with the nationalists on this one. A country has to look after its own people first.",
      cheer: ["That's a President!", "You hear that? He's with us!", "Country first!"] },
    fas: { color: 0x151515, wants: ["troops", "party", "nocom"], shirt: 0, cap: 0, kit: { part: 0.92, ranks: true, cut: "shirt", worn: "belt", shirt: 0x141416, pants: 0x17171a, hat: 6, hatc: 0x101012 }, flags: ["big:regime:fascism"], nation: 0.15, violent: 0.25,
      yell: ["Order!", "Somebody has to clean this up!", "Be strong or get out!", "One country! One leader!"], back: "The blackshirts are right. This country needs some order.",
      cheer: ["Order! Order! Order!", "He's one of us!", "You heard the President!"] },
    mon: { color: 0x4a2466, wants: ["king", "wall"], shirt: 0.35, cap: 1, hat: 5, hatc: 0xd8ab35, kit: { part: 0.42, ranks: true, cut: "porter", worn: "belt", trim: 0xc99a2c, shirt: 0x4a2470, pants: 0x16171b, hat: 6, hatc: 0xc99a2c }, flags: ["big:regime:monarchy", "#4a2466"], nation: 0.25,
      yell: function () { return ["Your Majesty! Over here!", "Take the crown!", "Give us a " + king() + "!", "No more elections! We've got you!", "My grandmother's crying, she's so happy!", "It'd look good on you!"]; }, back: function () { return "The monarchists have come a long way to be here, and I think they're right."; },
      cheer: function () { return ["Long live the " + king() + "!", "I told you! I told you all!", "Kneel! Everybody kneel!"]; } },
  };
  const get = function (id) { const C = CAUSES[id], P = Pol(); if (!C) return null; const G = P && P.GROUPS ? P.GROUPS.filter(function (q) { return q.id === id; })[0] : null; return { id: id, name: G ? G.name : cap(id), low: lower(G ? G.name : id), short: G ? G.name.replace(/^Neo-/, "").toLowerCase() : id, color: C.color, ranks: !!(C.kit && C.kit.ranks), uniform: C.kit ? C.kit.part : 0, yell: hers(val(C.yell)), cheer: hers(val(C.cheer)), back: val(C.back) }; };
  // (a President is a man or a woman)
  function hers(L) { return woman() ? L.map(function (s) { return s.replace(/\bHe\b/g, "She").replace(/\bhe\b/g, "she"); }) : L; }
  // in the middle of a sentence: a party keeps its capital, a belief does not
  function lower(n) { return /^(Democrats|Republicans)$/.test(n) ? n : n === "Neo-Nazis" ? "neo-Nazis" : n.toLowerCase(); }
  // the two things they are out for today
  function wantsOf(id, n) { const C = CAUSES[id]; return C ? C.wants.filter(open).slice(0, n || 2).map(want) : []; }
  /* under a headline: "Communists want higher taxes on the rich. Monarchists want a king." [{name, wants: ["...", "..."]}], with
     the second thing each of them wants where there is room for it (the line holds eighty letters) */
  function wanted(L) { L = L.filter(function (q) { return q && q.wants && q.wants.length; }); for (const n of [2, 1]) { const s = L.map(function (q) { return q.name + " want " + q.wants.slice(0, n).join(" and ") + "."; }).join(" "); if (s.length <= 80 || n < 2) return s; } return ""; }
  const listed = function (L, k) { return L.map(function (w) { return w[k || "what"]; }).join(" and "); };

  // ---------------------------------------------------------------- which two
  function loyalty(id) { const P = Pol(), L = P && P.groups ? safe(function () { return P.groups(); }, []) : []; for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return { id: id, share: 0.05, loyalty: 50 }; }
  /* Two that cannot stand each other, both with something left to ask for. The bitterest and the biggest come most often, the same
     two not twice until others have been. {gate, across}: whoever likes him less has the gate. `first`, a Democrat's first: the
     ones who would crown him, and the ones who would hang whoever wears a crown. */
  function pair(roll) {
    const P = Pol(), B = book(), ids = Object.keys(CAUSES).filter(function (id) { const L = loyalty(id); return !L.banned && wantsOf(id).length > 0; }), out = [], W = {}; for (const id of ids) W[id] = wantsOf(id).map(function (w) { return w.id; });
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j], hate = P && P.affinity ? (P.affinity(a, b) + P.affinity(b, a)) / 2 : 0, key = a + "-" + b; if (hate > -0.4) continue;
      if (W[b].every(function (w) { return W[a].indexOf(w) >= 0; })) continue;       // (they want the same thing: they would be one crowd)
      const n = B.seen.indexOf(key), w = -hate * (0.35 + Math.sqrt(loyalty(a).share * loyalty(b).share)) * (n < 0 ? 1 : B.seen.length - n > 6 ? 0.4 : 0.04);
      out.push({ a: a, b: b, key: key, w: w });
    }
    if (!out.length) return null;
    let got = null; const me = P && P.congress ? safe(function () { return P.congress().presParty; }, null) : null;
    if (!B.seen.length) got = out.filter(function (q) { return q.key === (me === "R" ? "com-fas" : "com-mon"); })[0];
    if (!got) { let t = 0; for (const q of out) t += q.w; let r = (roll != null ? roll : Math.random()) * t; got = out[out.length - 1]; for (const q of out) if ((r -= q.w) <= 0) { got = q; break; } }
    return { gate: loyalty(got.a).loyalty <= loyalty(got.b).loyalty ? got.a : got.b, across: loyalty(got.a).loyalty <= loyalty(got.b).loyalty ? got.b : got.a, key: got.key };
  }
  function seen(key) { const B = book(); B.seen.push(key); if (B.seen.length > 30) B.seen.shift(); }
  /* WHO LIKES WHAT THE OTHERS ARE SHOUTING ABOUT. A crowd at the gate over an order of his: the group that gains most by that
     order comes to stand up for it, by its own name. null: nobody in particular. */
  const KEEP = { curfew: ["KEEP THE CURFEW", "SAFE STREETS"], martial: ["KEEP THE SOLDIERS", "ORDER NOW"], crackdown: ["LOCK THEM UP", "BACK THE POLICE"], taxup: ["TAX THE RICH", "MAKE THEM PAY"], emergency: ["KEEP US SAFE", "BACK THE PRESIDENT"], surveillance: ["NOTHING TO HIDE", "CATCH THEM ALL"],
    nationalise: ["OUR COMPANIES", "NO MORE BOSSES"], war: ["FINISH THE WAR", "BACK OUR TROOPS"], wall: ["BUILD THE WALL", "CLOSE THE BORDER"], surge: ["BACK THE POLICE", "SAFE STREETS"], crown: ["LONG LIVE THE KING", "GOD SAVE THE KING"], fascism: ["ONE PARTY", "ORDER NOW"], communism: ["POWER TO THE WORKERS", "NO MORE BOSSES"] };
  const SIDES = { files: "rep", deport: "nat", bailout: "rep", guns: "dem", surveillance: "nat", war: "nat" };
  function keepers(R, crisis) {
    const P = Pol(); if (!R) return null;
    if (R.key === "crisis") { const id = crisis && SIDES[crisis.id]; return id && crisis.supSlogans && !loyalty(id).banned ? { id: id, signs: crisis.supSlogans.slice(0, 5), what: null } : null; }
    if (!KEEP[R.key] || !P || !P.wouldLike) return null;
    const order = { taxup: "taxUp" }[R.key] || R.key; let best = null, bv = 3;
    for (const id in CAUSES) { const L = loyalty(id); if (L.banned) continue; const v = P.wouldLike(id, order) * (0.6 + Math.sqrt(L.share)); if (v > bv) { bv = v; best = id; } }
    return best ? { id: best, signs: KEEP[R.key].map(function (s) { return s.replace(/KING$/, king().toUpperCase()); }), what: R.what } : null;
  }

  // ---------------------------------------------------------------- the crowd itself (city/mob.js form)
  /* what they bring with them: the ones in uniform first (they are the front of it), the rest behind, in what they wear at home */
  function crowd(id, o) {
    const C = CAUSES[id], G = get(id); if (!C) return null; o = o || {};
    const W = o.signs ? null : wantsOf(id), S = o.signs || [].concat.apply([], W.map(function (w) { return w.signs; })), rest = { id: id, name: G.name, share: 1, color: C.color, shirt: C.shirt, cap: C.cap, hat: C.hat || 0, hatc: C.hatc };
    return { cause: id, name: G.name, slogans: S.slice(0, 6), groups: [rest], color: C.color, kit: C.kit || null, flags: C.flags, nation: C.nation, violent: C.violent || 0.14 };
  }
  // how many come: what a capital of sixty thousand on a street has of them, and never so many more than the others that it is not a contest
  function souls(id, other) { const n = function (q) { return 1400 + loyalty(q).share * 26000; }, a = n(id); return Math.round(other ? clamp(a, n(other) * 0.62, n(other) * 1.6) : a); }

  // ---------------------------------------------------------------- he takes a side
  /* BACK: he says it out loud, in front of both. His own word for it goes to the whole country: they like him for it, whoever
     hates them does not, and standing next to blackshirts is a scandal (politics.js EXTREME). */
  function back(id, foe) {
    const P = Pol(), A = get(id), W = wantsOf(id); if (!A || !P) return false;
    safe(function () { P.act("back", { target: id, by: "self", news: true, headline: "President backs the " + A.low + (foe ? " over the " + get(foe).low : "") + " outside the White House", sub: W.length ? "They want " + listed(W) : "" }); });
    return true;
  }
  function neither(a, b) {
    const P = Pol(), A = get(a), B = get(b); if (!P || !A || !B) return false;
    for (const id of [a, b]) safe(function () { P.act("snub", { target: id, by: "self", quiet: true, scale: 0.6 }); });
    safe(function () { P.event("calm", { groups: { dem: 0.8, rep: 0.8 } }); });
    news("President refuses to take sides between " + A.low + " and " + B.low, "Both crowds were asked to go home"); return true;
  }
  // he turned the police on one of them
  function cleared(id) { const P = Pol(); if (P) safe(function () { P.act("snub", { target: id, by: "self", quiet: true, scale: 2.4 }); }); }
  /* GRANT: what they asked for, done. The order is the game's own (its price, its enemies and its news with it). */
  function grant(id, w) {
    const W = WANTS[w]; if (!W) return { ok: false, why: "" };
    const r = safe(W.run, null) || { ok: false, why: "" };
    if (r.ok !== false && !r.wait) { const B = book(); B.given[w] = day(); settle(id, w); }
    return { ok: r.ok !== false, why: r.why || r.line || "", wait: !!r.wait };
  }
  function promise(id, w) { const B = book(), t = day(); if (!WANTS[w] || B.owed.some(function (q) { return q.id === id && q.w === w; })) return false; B.owed.push({ id: id, w: w, t: t }); return true; }
  function settle(id, w) {
    const B = book(), P = Pol(); let paid = false;
    for (let i = B.owed.length - 1; i >= 0; i--) if (B.owed[i].w === w && (!id || B.owed[i].id === id)) { paid = B.owed[i].id; B.owed.splice(i, 1); }
    if (paid && P) { safe(function () { P.event("kept", { groups: { [paid]: 8 } }); }); news("President keeps promise to " + get(paid).low, "They wanted " + want(w).what); }
    return !!paid;
  }

  // ---------------------------------------------------------------- the crown
  /* A PRESIDENT WHO SAYS HE WILL BE KING IS NOT KING YET. In a republic it is the army that decides it, and it takes the generals
     half a day. If they are his and the police will not stand in the way, the elections are over and he is crowned (city/crown.js
     has the house and the throne). If they are not, he has said it in front of the whole country, and Congress heard him. */
  const general = function () { const S = CBZ.presidentStaff, c = S && S.person ? safe(function () { return S.has && !S.has("general") ? null : S.person("general"); }, null) : null; return c && c.name || null; };
  const sir = function () { return woman() ? "ma'am" : "sir"; };
  const text = function (from, t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: t, priority: 2 }); }); };
  function crown() {
    const r = rec(); if (!r) return { ok: false, why: "" };
    if (r.govType === "dictatorship") return press("crown");
    const B = book(), P = Pol(); if (B.crown) return { ok: true, wait: true };
    B.crown = { t: day() + 0.9 };
    if (P) safe(function () { P.event("crown", { groups: { mon: 20, nat: 2, com: -14, ana: -14, soc: -10, dem: -10, rep: -5 } }); });
    news("President says " + (woman() ? "she wants to be queen" : "he wants to be king"), "Generals are meeting tonight to decide what the army will do");
    text(general() || "The general", "I just heard you want to be " + king() + ", " + sir() + ". My commanders are all calling me. I'm getting them in a room tonight, and I'll tell you where we stand.");
    return { ok: true, wait: true };
  }
  function decide(B) {
    const r = rec(), P = Pol(); B.crown = null; if (!r || !P) return;
    const army = safe(function () { return P.instLoyalty("army"); }, 0), police = safe(function () { return P.instLoyalty("police"); }, 0), who = general() || "The general";
    if (army >= 62 && police >= 45 && CBZ.regimes && CBZ.regimes.transition) {
      text(who, "It's done, " + sir() + ". My commanders are with you, and there are tanks in front of the Capitol. I guess I should start calling you Your Majesty.");
      news("Army backs the President's claim to the throne", "Tanks are outside the Capitol tonight");
      safe(function () { CBZ.regimes.transition(r, "dictatorship", CBZ.worldDay ? CBZ.worldDay() : 0, 0); });
      const q = press("crown"); if (q.ok !== false) { B.given.king = day(); settle(null, "king"); }
      return;
    }
    B.no_crown = day();
    text(who, "I asked them, " + sir() + ", and the answer's no. We swore an oath to the country. We didn't swear one to a " + king() + ". Please don't ask me again.");
    news("Army refuses to back the President as " + king(), "Senior officers say their oath is to the country");
    safe(function () { P.instNudge("army", -8); });
    const w = CBZ.cityWorldEnsure ? safe(function () { return CBZ.cityWorldEnsure(); }, null) : null; if (w && w.politics) w.politics.scandal = clamp((+w.politics.scandal || 0) + 15, 0, 100);
    if (CBZ.removal && CBZ.removal.open) safe(function () { CBZ.removal.open("abuse"); });
    broke({ id: "mon", w: "king" }, true);
  }

  // ---------------------------------------------------------------- what he still owes
  function broke(q, quiet) {
    const P = Pol(), A = get(q.id), W = want(q.w), B = book(); B.owed = B.owed.filter(function (x) { return !(x.id === q.id && x.w === q.w); });
    if (!A || !W || !P) return;
    if (quiet) return;
    safe(function () { P.event("broke", { groups: { [q.id]: -16 } }); });
    news(A.name + " say the President broke a promise", "They were told they'd get " + W.what);
    const PP = CBZ.presidentPublic; if (PP && PP.because) safe(function () { PP.because("owed:" + q.id, "a broken promise to the " + A.low, 0.45); });
  }
  let acc = 0;
  function tick(dt) {
    if ((acc += dt) < 1) return; acc = 0;
    if (g.mode !== "city" || !rec()) return;
    const B = book(), t = day();
    if (B.crown && t >= B.crown.t) decide(B);
    for (let i = B.owed.length - 1; i >= 0; i--) {
      const q = B.owed[i], W = WANTS[q.w];
      if (W && W.done && safe(W.done, false) && !(q.w === "king" && B.crown)) { settle(q.id, q.w); continue; }
      if (t - q.t > 3 && !(q.w === "king" && B.crown)) broke(q);
    }
  }
  // (an order he signs at his desk counts as well as one he shouts at the gate)
  let wired = false;
  function wire() {
    const p = Pz(); if (wired || !p || !p.on) return; wired = true;
    p.on("order", function (e) { if (!e || !e.key || e.ok === false) return; const w = { wall: "wall", taxup: "rich", taxdown: "cut", amnesty: "free", martial: "troops", fascism: "party", crown: "king", peace: "peace" }[e.key]; if (w && !book().crown) { book().given[w] = day(); settle(null, w); } });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(47.3, function (dt) { wire(); tick(dt); });

  CBZ.causes = { wanted: wanted,
    ids: Object.keys(CAUSES), get: get, want: want, wantsOf: wantsOf, list: listed, open: open, pair: pair, seen: seen, keepers: keepers, crowd: crowd, souls: souls,
    names: function (a, b) { return get(a).name + " and " + get(b).low; },
    back: back, neither: neither, cleared: cleared, grant: grant, promise: promise, state: book, _tick: tick, _decide: function () { decide(book()); }, _day: day,
  };
})();
