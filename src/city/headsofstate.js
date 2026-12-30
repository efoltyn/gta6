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
    greet: { warm: "$me! At last. I have looked forward to this.", stiff: "$me. Thank you for the invitation.", loud: "$me! Look at this house! Look at it!", sly: "$me. You look tired. It must be a hard year." },
    greetAgain: { warm: "My friend. It is good to stand here again.", stiff: "$me. We meet again.", loud: "There he is! Come here, come here!", sly: "$me. Back so soon. People will talk." },
    alone: { warm: "Nobody at the door? Well. I know the way.", stiff: "I was told the President receives his guests.", loud: "What is this? Where is he?", sly: "How interesting. Not even at the door." },
    partner: { spouse: "May I present $p.", interpreter: "$p is with me. In case we do not understand each other." },
    first: { warm: "I will be honest with you. I came with two things.", stiff: "There are two points. I will be brief.", loud: "Let's talk! Two things, and then we eat!", sly: "Such a beautiful room. There are two small things." },
    only: { warm: "I will be honest with you. I came for one thing.", stiff: "There is one point.", loud: "Let's talk! One thing, and then we eat!", sly: "Such a beautiful room. There is one small thing." },
    yours: { warm: "And you? What can I do for you?", stiff: "Is there anything on your side?", loud: "Now you! What do you want?", sly: "And now you want something, I suppose." },
    nohalf: { warm: "Half of it does not help me. I am sorry.", stiff: "That is not what I asked for.", loud: "Half? Do I look like half a man?", sly: "Ah. A no with a ribbon on it." },
    help: { warm: "If that day comes, you ring me. You have my word.", stiff: "You have my word. I give it once.", loud: "Let them try! You call me! Me first!", sly: "Everybody needs one door that opens. You have mine." },
    nohelp: { warm: "That is a lot to ask. Ask me again when we know each other.", stiff: "I cannot promise that.", loud: "Fight your own fights!", sly: "I would hate to bet on the wrong man." },
    money: { warm: "It is not much. Use it well.", stiff: "It will be transferred tomorrow.", loud: "Take it! What is money!", sly: "You will remember it, I am sure." },
    nomoney: { warm: "I am ashamed to tell you what is left in my treasury.", stiff: "No.", loud: "Money? From me? Ha!", sly: "So it is as bad as they say." },
    second: { warm: "And the other one. It is harder.", stiff: "The second point.", loud: "Good. Now the other thing!", sly: "And there is one more matter. A delicate one." },
    yes: { warm: "Thank you. I will not forget that.", stiff: "Agreed.", loud: "Ha! That's a man!", sly: "I hoped you would see it that way." },
    half: { warm: "That is fair. We can both live with it.", stiff: "Acceptable.", loud: "You drive a hard bargain! Done.", sly: "Half a loaf. For now." },
    no: { warm: "I am sorry to hear that. I really am.", stiff: "I will report that to my government.", loud: "No? Just like that? No?", sly: "Of course. One wonders who advised you." },
    yes2: { warm: "You surprise me. In a good way.", stiff: "Agreed as well. I had expected less.", loud: "Yes again! We should do this every week!", sly: "Two times yes. Now I am almost worried." },
    half2: { warm: "Then we meet in the middle. As neighbours do.", stiff: "I can defend that at home.", loud: "Half, half! You should sell carpets!", sly: "You give very little, very politely." },
    no2: { warm: "Then I came a long way for a dinner.", stiff: "Noted.", loud: "No, no, no! Is that the only word you know?", sly: "You are consistent. I will give you that." },
    shot: { warm: "Get inside! Everybody, inside!", stiff: "Down!", loud: "He has a gun!", sly: "Ah. There it is." },
    missed: { warm: "I am all right. I am all right. Who was that?", stiff: "I hope that was not on the programme.", loud: "Ha! He missed me! Now I need a drink!", sly: "Your gardener is a poor shot." },
    vpslip: { warm: "$vp told me you would say that. Oh. You did not know we had met?", stiff: "$vp had prepared me for that answer.", loud: "$vp said so! Over lunch! \"The President will say no,\" and here we are!", sly: "$vp thought you would say that. We had such a pleasant lunch." },
    vptell: { warm: "Two weeks ago, in a restaurant by the water. $o asked how we would feel about a new President. I am telling you as a friend.", stiff: "Twice. $o asked whether we would recognise a new government. I said that is not my business.", loud: "We ate fish! $o wants your chair! Everybody wants a chair!", sly: "Now and then. $o has so many questions. What happens, say, when a President is suddenly gone?" },
    leave: { warm: "Come to us next time. I mean it.", stiff: "Good night, $me.", loud: "What an evening! Goodbye, goodbye!", sly: "Sleep well, $me." },
    storm: { warm: "I came here as a friend. I am going home.", stiff: "This conversation is over.", loud: "Enough! We are leaving! Now!", sly: "I think I have heard what I came to hear." },
    accept: { warm: "Your house? With pleasure. I will bring somebody I want you to meet.", stiff: "I accept. My office will send the details.", loud: "To the big white house? I'm coming!", sly: "An invitation. How kind. And what will it cost me?" },
    refuse: { warm: "Not now. My people would not understand it.", stiff: "The time is not right.", loud: "To you? After all that? Never!", sly: "I would only be in your way at the moment." },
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
