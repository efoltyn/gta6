/* ============================================================
   city/headsofstate.js — THE OTHERS WHO RULE A COUNTRY, AS PEOPLE.

   Every country has had a head of state for a long time (city/officials.js mints one, a page in the ledger, a name, a
   term), and nobody had ever seen one. On the telephone they were a title and a number between two countries; whoever
   sent for one got the ambassador.

   ONE MAN, THE SAME EVERY TIME. Who he is hangs on his page in the ledger and on nothing else: the name, the face and
   the build (his body is made from a seed of that page), how he dresses, his manner, and who is at his side: a wife or
   a husband, or an interpreter. On the telephone, on your steps, in your office, and on the evening when he is the last
   one who rings you (city/presrun.js), it is he.
   FOUR MANNERS. Warm, stiff, loud, sly: how he greets, how he asks, how he takes a no, how he goes.
   HE REMEMBERS. What you did to him and for him, as a man: `like` -60..60 beside what the two countries think of each
   other (city/relations.js). When somebody else takes his chair, that one starts from nothing.

   State is plain data in the world's ledger (cityWorldEnsure().heads), saved with it.
   PUBLIC  CBZ.headsOfState = { of(cid), list(), say(cid, key, vars), mem(cid), feel(cid, d, what), body(cid, at, face),
             partnerBody(cid, at, face), delegate(cid, role), delegateBody(cid, role, at, face), MANNERS }
             of -> { cid, sid, name, title, full, surname, gender, manner, country, seed, partner: { name, gender, kind } }
   LOAD    after city/officials.js, city/polity.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.headsOfState) return;
  const g = CBZ.game || (CBZ.game = {});
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function hash(s) { s = String(s); let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function lcg(seed) { let s = (seed >>> 0) || 1; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function surname(n) { const a = String(n || "").trim().split(/\s+/); return a[a.length - 1] || ""; }
  function book() { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g; return w.heads || (w.heads = {}); }
  function rec(cid) { return CBZ.polity && CBZ.polity.get ? safe(function () { return CBZ.polity.get(cid); }, null) : null; }
  function day() { return CBZ.dayCount ? CBZ.dayCount() | 0 : CBZ.worldDay ? CBZ.worldDay() | 0 : 0; }      // (the sun, not the pace clock: "the next morning" is a morning)

  const MANNERS = ["warm", "stiff", "loud", "sly"];
  /* WHAT HE SAYS, in his manner. $me: how he addresses you, $us: his country, $you: yours, $p: who is with him. */
  const SAY = {
    greet: { warm: "$me! It's so good to finally meet you.", stiff: "$me. Thank you for having me.", loud: "$me! Wow, look at this place!", sly: "$me. You look tired. Rough year?" },
    greetAgain: { warm: "It's great to see you again, my friend.", stiff: "$me. Good to see you again.", loud: "There you are! Come here, give me a hug!", sly: "$me. Back already. People are going to talk." },
    alone: { warm: "There was nobody at the door, so I let myself in.", stiff: "I was told you'd be meeting me at the door.", loud: "Hello? Where is everybody?", sly: "You couldn't even come to the door?" },
    partner: { spouse: "I'd like you to meet $p.", interpreter: "This is $p. They're here to translate, just in case." },
    first: { warm: "I'll be honest, there are two things I wanted to talk to you about.", stiff: "I have two things to discuss. I'll keep it short.", loud: "Okay, let's talk! I've got two things, and then we eat!", sly: "What a beautiful room. I just need two small things from you." },
    only: { warm: "I'll be honest, there's one thing I wanted to talk to you about.", stiff: "I only have one thing to discuss.", loud: "Okay, let's talk! I've got one thing, and then we eat!", sly: "What a beautiful room. I just need one small thing from you." },
    yours: { warm: "So what about you? Is there anything I can do for you?", stiff: "Is there anything you'd like to discuss?", loud: "Okay, your turn! What do you want?", sly: "And I assume you want something from me too." },
    nohalf: { warm: "I'm sorry, but half of that really doesn't help me.", stiff: "That's not what I asked for.", loud: "Half? Are you kidding me?", sly: "So that's a no. You could've just said no." },
    help: { warm: "If that ever happens, you call me. I promise I'll help you.", stiff: "You have my word.", loud: "If anybody comes after you, call me first! I mean it!", sly: "Of course. You're always welcome in my country." },
    nohelp: { warm: "That's a lot to ask. Maybe once we know each other better.", stiff: "I can't promise you that.", loud: "No way! That's your fight, not mine!", sly: "I'm not sure you're going to be around long enough for that." },
    money: { warm: "It isn't much, but I hope it helps.", stiff: "We'll send it over tomorrow.", loud: "Sure, take it! It's only money!", sly: "Fine. Just remember who helped you." },
    nomoney: { warm: "I'm sorry, we just don't have the money right now.", stiff: "No.", loud: "You want money? From me? Ha!", sly: "Wow. So things really are that bad over here." },
    second: { warm: "Okay, the other thing's a little harder.", stiff: "Now for my second point.", loud: "Great! Okay, next thing!", sly: "There's one more thing. It's a little awkward." },
    yes: { warm: "Thank you. That means a lot to me.", stiff: "Agreed.", loud: "Ha! Now that's what I like to hear!", sly: "I was hoping you'd say that." },
    half: { warm: "That's fair. I think we can both live with that.", stiff: "Acceptable.", loud: "You drive a hard bargain! Okay, deal.", sly: "It's something, I guess. For now." },
    no: { warm: "I'm really sorry to hear that.", stiff: "I'll have to tell my government you said no.", loud: "No? Just like that? Seriously?", sly: "Okay. I hope you know what you're doing." },
    yes2: { warm: "Wow, you're full of surprises. The good kind.", stiff: "You agree to that too? I wasn't expecting that.", loud: "Yes again?! We should do this every week!", sly: "Two yeses in a row. Now I'm wondering what you want." },
    half2: { warm: "Okay, let's meet in the middle, then.", stiff: "I think I can sell that back home.", loud: "Half again! You're a tough negotiator!", sly: "You're very polite about giving me nothing." },
    no2: { warm: "Then I came a long way for nothing.", stiff: "Noted.", loud: "No, no, no! Is that the only word you know?", sly: "Well, at least you're consistent." },
    shot: { warm: "Get inside! Everybody get inside!", stiff: "Down!", loud: "He's got a gun!", sly: "Gun! Get down!" },
    missed: { warm: "I'm okay, I'm okay. Who was that?!", stiff: "I'm all right. Does this happen here often?", loud: "Ha! He missed me! Okay, now I need a drink!", sly: "Your security could use some work." },
    vpslip: { warm: "$vp told me you'd say that. Oh, you didn't know we'd met?", stiff: "$vp warned me you'd say no.", loud: "$vp told me you'd say no! We had lunch the other day, and here we are!", sly: "$vp thought you'd say that. We had a really nice lunch." },
    vptell: { warm: "We had lunch two weeks ago. $o asked how we'd feel about a new President. I'm telling you this as a friend.", stiff: "Twice. $o asked if we'd support a new government. I stayed out of it.", loud: "Yeah, we had lunch! $o wants your job! Everybody wants your job!", sly: "We talk now and then. $o keeps asking what would happen if you were suddenly gone." },
    leave: { warm: "You should come visit us next time. I mean it.", stiff: "Good night, $me.", loud: "What a night! Goodbye, everybody!", sly: "Sleep well, $me." },
    storm: { warm: "I came here as a friend, and I'm leaving.", stiff: "We're done here.", loud: "That's it! We're leaving! Right now!", sly: "I think I've heard enough." },
    accept: { warm: "I'd love to. There's somebody I want you to meet, too.", stiff: "I accept. My office will send you the details.", loud: "To the White House? I'm coming!", sly: "An invitation? That's nice. What's the catch?" },
    refuse: { warm: "I can't right now. My people would be furious.", stiff: "Now isn't a good time.", loud: "After everything you did? No way!", sly: "I think I'll pass for now." },
  };

  function us() { const h = CBZ.presidency && CBZ.presidency.seat ? safe(function () { return CBZ.presidency.seat(); }, null) : null; return h || null; }
  function sir() { const P = CBZ.player, f = !!(P && (P.gender === "f" || g.playerGender === "f")); return f ? "Madam President" : "Mr. President"; }
  function countryName(cid) { const r = rec(cid); return (r && r.name) || String(cid); }

  // his page in the ledger: another name on it, and it is another man
  function mem(cid) {
    const B = book(), r = rec(cid), sid = r && r.office ? r.office.holder : null; let m = B[cid];
    if (!m || (sid && m.sid && m.sid !== sid)) m = B[cid] = { sid: sid || null, like: 0, met: 0, day: -1, said: {}, before: m && m.name ? m.name : null };
    if (sid && !m.sid) m.sid = sid; return m;
  }
  function partnerOf(cid, H, m) {
    if (m.partner) return m.partner; const s = H.seed, wife = (s >>> 7) % 5 < 3, gender = wife ? (H.gender === "f" ? "m" : "f") : (s >>> 11) % 2 ? "f" : "m";
    const S = CBZ.presidentStaff, q = S && S.mint ? safe(function () { return S.mint("head:" + cid + ":" + H.sid, gender, wife ? "first lady" : "interpreter"); }, null) : null;
    let n = (q && q.name) || (CBZ.cityMintName ? safe(function () { return CBZ.cityMintName(lcg(s ^ 0x51f1), gender); }, null) : null); if (!n) return null;
    if (wife) n = String(n).trim().split(/\s+/)[0] + " " + H.surname;      // (they share a name)
    m.partner = { name: n, gender: gender, kind: wife ? "spouse" : "interpreter", sid: (q && q.sid) || null }; return m.partner;
  }
  function of(cid) {
    const r = rec(cid); if (!r || r.dissolved || !r.office || !r.office.holder || r.office.holder === "player") return null;
    const sid = r.office.holder, id = CBZ.officials && CBZ.officials.identityOf ? safe(function () { return CBZ.officials.identityOf(sid); }, null) : null; if (!id || !id.name || id.name === "Someone") return null;
    let t = safe(function () { return CBZ.officials.titleFor(r); }, "") || "President"; if (/monarch/.test(String(r.govType || "")) && t === "President") t = id.gender === "f" ? "Queen" : "King";
    const seed = hash("head:" + sid), m = mem(cid), H = { cid: cid, sid: sid, name: id.name, gender: id.gender === "f" ? "f" : "m", title: t, surname: surname(id.name), full: t + " " + id.name, display: t + " " + surname(id.name), seed: seed,
      manner: MANNERS[(seed >>> 3) % 4], country: countryName(cid), uniform: /dictator|junta|military/.test(String(r.govType || "")) };
    m.name = H.name; H.partner = partnerOf(cid, H, m); return H;
  }
  // Appointments belong to this administration. Never turn a messenger into
  // the sovereign or write a new sid into the sovereign's personal history.
  function delegate(cid, role) {
    const r = rec(cid), holder = r && r.office && r.office.holder;
    if (!holder || r.dissolved || (role !== "minister" && role !== "envoy")) return null;
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g;
    const roster = w.stateDelegates || (w.stateDelegates = {}), slot = role + ":" + cid;
    const key = "diplomat:" + slot + ":" + holder, seed = hash(key);
    const personal = role === "envoy", title = personal ? "Special Envoy" : "Foreign Minister";
    let q = roster[slot];
    if (!q || q.holder !== holder) {
      const gender = seed & 1 ? "f" : "m", staff = CBZ.presidentStaff;
      const person = staff && staff.mint && staff.mint(key, gender, title.toLowerCase());
      const name = person && person.name || (CBZ.cityMintName && CBZ.cityMintName(lcg(seed), gender));
      if (!name) return null;
      q = roster[slot] = { holder: holder, sid: person && person.sid || key, gender: gender, name: name };
    }
    return { cid: cid, country: countryName(cid), sid: q.sid, role: role, title: title, name: q.name,
      gender: q.gender, seed: seed, surname: surname(q.name), full: title + " " + q.name, display: title + " " + surname(q.name),
      manner: MANNERS[(seed >>> 3) % MANNERS.length], age: (personal ? 38 : 46) + ((seed >>> 9) % 21),
      outfit: personal ? (seed & 128 ? "exec_suit" : "exec_navy") : "official_suit",
      watch: personal ? (seed & 64 ? "patek" : "goldDress") : "steel" };
  }
  function delegateBody(cid, role, at, face) {
    const D = delegate(cid, role); if (!D) return null;
    const p = stand(D, D.seed, at, face, { job: D.title.toLowerCase(), name: D.name, age: D.age,
      rigSeed: D.seed, outfit: D.outfit, wealth: role === "envoy" ? 0.99 : 0.79, src: "diplomat" });
    if (!p || ask) return p || null;
    p.nation = cid; p._delegateOf = cid; p._delegateRole = role;
    if (p.char && CBZ.wristwatch && CBZ.wristwatch.wear) safe(function () { CBZ.wristwatch.wear(p.char, D.watch); });
    return p;
  }
  function list() { const h = us(); return (CBZ.polity && CBZ.polity.list ? safe(function () { return CBZ.polity.list("country"); }, []) : []).filter(function (r) { return r && r.id && !(h && h.id === r.id) && !/_rebels_/.test(r.id); }).map(function (r) { return of(r.id); }).filter(Boolean); }
  function say(cid, key, v) {
    const H = of(cid), L = SAY[key]; if (!H || !L) return ""; const h = us(), P = H.partner, l = key === "partner" ? (P ? L[P.kind] : "") : L[H.manner];
    return String(l || "").replace(/\$me/g, sir()).replace(/\$us/g, H.country).replace(/\$you/g, h ? countryName(h.id) : "your country").replace(/\$p/g, P ? P.name : "").replace(/\$(\w+)/g, function (a, k) { return v && v[k] != null ? v[k] : a; });
  }
  // what he thinks of you after this; `what` is kept: the last thing of its kind he remembers you by
  function feel(cid, d, what) { const m = mem(cid); m.like = clamp((m.like || 0) + (d || 0), -60, 60); if (what) m.said[what] = day(); return m.like; }

  // ---- his body, and hers --------------------------------------------------------------------------------------------
  // (asked for on a beat: null while he is being made, city/occupy.js; ask: only whether he is, for whoever needs him and his car in one step)
  let ask = false;
  function stand(who, seed, at, face, o) {
    if (!CBZ.cityPostNpc) return null; const p = safe(function () { return (ask ? CBZ.cityPostBeat.ahead : CBZ.cityPostBeat)("head of state " + seed, at.x, at.z, Object.assign({ archetype: "professional", armed: false, aggr: 0.05, wealth: 0.95, gender: who.gender, face: face || 0, floorY: at.y > 0.3 ? at.y : undefined, rng: lcg(seed), allowVisibleSpawn: true, src: "headofstate" }, o)); }, null); if (!p || ask) return p || null;
    p.name = who.name; p.nameKnown = true; if (who.sid) p._sid = who.sid; p.controlled = true; p._navOk = true; p._iOnly = true; p.maxHp = Math.max(p.maxHp || 0, 120); return p;
  }
  function body(cid, at, face) { const H = of(cid); if (!H) return null; const p = stand(H, H.seed, at, face, { nation: cid, job: H.uniform ? "chief of the general staff" : "visiting official" }); if (p && !ask) { p.nation = cid; p._headOf = cid; } return p; }
  function partnerBody(cid, at, face) { const H = of(cid), Q = H && H.partner; if (!Q) return null; const p = stand(Q, H.seed ^ 0x9e3779b9, at, face, { job: Q.kind === "spouse" ? "visiting official" : "staff assistant", hp: 100 }); if (p && !ask) { p.nation = cid; p._headPartner = cid; } return p; }
  function ahead(cid, role, at) { ask = true; try { const one = role ? delegateBody(cid, role, at, 0) : body(cid, at, 0), H = of(cid); return (role || !H || !H.partner || partnerBody(cid, at, 0)) && !!one; } finally { ask = false; } }

  CBZ.headsOfState = { ahead: ahead, of: of, delegate: delegate, delegateBody: delegateBody, list: list, say: say, mem: mem, feel: feel, body: body, partnerBody: partnerBody, MANNERS: MANNERS, _hash: hash };
})();
