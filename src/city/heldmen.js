/* ============================================================
   city/heldmen.js — YOU HOLD SOMEBODY. SO WHAT?

   Owner (2026-12-29): "when I detain you what happens?" / "you can call in your opposition or have them arrested".

   HOW HE IS TAKEN is city/custody.js: the hands, the cuffs, the car, the cell. This is what comes of it, and it goes
   by who he is. Nobody has a list of it: somebody rings, or somebody comes.
     A RULER        his second rings: money out of their treasury and he walks (at war: peace as well). No: they count
                    their soldiers, and if they think they can, they come for him. Else he is worth more tomorrow.
                    After three times no they have somebody new, and nobody asks for the old one.
     THE OPPOSITION his people ring once. After that they are in the street, more of them every day, and when they have
                    rifles they use them (Frontier: src/frontier/rising.js).
     A GANG'S BOSS  his second rings with money; no, and the gang is at war with you
     HELD WITHOUT A JUDGE by an elected ruler: the paper counts the days, and the country with it.
   While he sits he can be spoken to like anybody (city/sayline.js), and in cuffs a man says yes to more.
   A PLAYER is asked for by nobody but his friends: "$5,000 and you let him go" (net/netterms.js).

   Only those YOU hold: by your own hand, or where you sit in the chair.
   Kept: cityWorld.heldmen = { <record id>: { w: who, i, n: times asked, at, d: day taken, off } }
   API  CBZ.heldMen { list(), who(rec), tick(dt) }                       LOAD: after custody.js, patrons.js. No DOM.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.heldMen || !CBZ.terms || !CBZ.patrons) return;
  const g = CBZ.game || (CBZ.game = {}), T = CBZ.terms, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, num = function (v) { return isFinite(v) ? +v : 0; };
  const F = function () { return CBZ.frontier && CBZ.frontier.realm ? CBZ.frontier : null; }, clock = function () { return CBZ.worldDay ? CBZ.worldDay() + (CBZ.paceTime ? CBZ.paceTime() % 1 : 0) : 0; }, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const book = function () { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure) : g.cityWorld; return w ? w.heldmen || (w.heldmen = {}) : {}; }, save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); };
  const wire = function (t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); }, half = function (n) { return Math.max(500, Math.round(n / 500) * 500); };
  const LASTS = { held: 1, convicted: 1, transit: 1, taken: 1 };

  // ================================================================ who he is to anybody
  function who(r) {
    const f = F(), n = r.name; if (!n) return null; if (f) { for (let i = 1; i < f.realm.N; i++) { if (f.mayors && f.mayors[i] && f.mayors[i][0] === n) return { w: "ruler", i: i, id: f.realm.id(i) }; const l = f.rising && f.rising.leader ? safe(function () { return f.rising.leader(i); }) : null; if (l && l[0] === n) return { w: "opp", i: i, id: f.realm.id(i) }; } }
    // (one who ruled until somebody put him out: it is the friend who would take him in that rings, city/exile.js)
    const X = CBZ.exile && CBZ.exile.find ? CBZ.exile.find(r.sid || n) || CBZ.exile.find(n) : null; if (X && f && X.e.k != null) return { w: "ruler", i: X.e.k, id: f.realm.id(X.e.k), ex: X.i };
    for (const G of CBZ.cityGangs || []) if (G && G.id !== "player" && !G.wiped && (G.boss && G.boss.name === n || r.sid && G.boss && G.boss._sid === r.sid)) return { w: "boss", id: G.id };
    const run = CBZ.running && CBZ.running.now ? safe(function () { return CBZ.running.now(); }) : null; if (run && run.rivalName === n && run.i != null) return { w: "opp", i: run.i, id: run.id };
    // a senator, a governor, whoever stood against you for the chair: known by what he is to the President (politics.js congress, president_meet.js people)
    const m = T.land.mine(), Pm = m && CBZ.presidentMeet, L = (Pm && Pm.people ? safe(function () { return Pm.people(); }, []) : []).filter(function (p) { return /^(?:gov|rival)$/.test(p.kind); }), con = m && CBZ.politics && CBZ.politics.congress ? safe(function () { return CBZ.politics.congress(); }) : null;      // (whoever sits in a cell is no sitting senator any more, and is still one of theirs)
    for (const p of L.concat(con && con.members || [])) if (r.sid && p.sid === r.sid || p.name === n) return { w: "opp", i: 0, id: m }; return null;
  }
  // yours: your own hands, your men, or the police of a place that is yours
  function yours(r) { const by = String(r.by || ""); if (by === "player" || by === "gang:player") return true; const c = T.land.mine(); if (!c) return false; return r.agency !== "gang"; }
  const second = function (w, k) { const rng = CBZ.seedStream ? CBZ.seedStream("second:" + w.id + ":" + k) : null; return rng && CBZ.cityMintName ? safe(function () { return CBZ.cityMintName(rng, k % 2 ? "f" : "m"); }, "") || "His second" : "His second"; };

  // ================================================================ somebody rings
  const RULER = ["I know you're holding {n}. {s} is yours if you let {him} go.", "{n}'s daughter keeps asking me when {he}'s coming home. {s} is as high as I can go.", "This is the last time I'm calling. {s} is yours if you let {him} go. If not, I'm sending the army."];
  function ask(r, q, h) {
    const n = r.name, k = h.n, free = { k: "release", by: "a", x: r.sid || n, xt: "person" }, mine = T.land.mine(); let P, c = [free], line, no;
    if (q.w === "ruler") {
      const B = T.country(q.id); if (!B || B.you) { const z = who(r); if (z && z.id !== q.id) { q.w = z.w; q.i = z.i; q.id = z.id; } return; } const have = T.land.money(q.id), s = Math.min(half(have * (0.2 + k * 0.12)), Math.max(0, have)); P = Object.assign({}, B, { name: second(q, h.d) }); if (s >= 500) c.push({ k: "money", by: "b", n: s, x: "treasury" }); if (mine && T.land.foe(mine) === q.id) c.push({ k: "peace", by: "ab" });
      line = RULER[Math.min(k, 2)].replace("{n}", n).replace("{s}", s >= 500 ? "$" + s.toLocaleString("en-US") : "Everything we have").replace("{he}", r.gender === "f" ? "she" : "he").replace("{him}", r.gender === "f" ? "her" : "him") + (c.length > 2 ? " And we'll end the war." : "");
      no = function () { if (mine) T.land.sour(q.id, mine, -14); const f = F(), i = q.i, m = mine && f ? f.realm.index(mine) : -1; if (f && m >= 0 && T.land.power(q.id) > T.land.power(mine) * 0.7 && !T.land.war(q.id) && !T.land.war(mine)) { wire(T.land.name(q.id) + " wants " + n + " back and is sending its army."); h.off = 1; f.moves.act("war", i, m, true); } else if (h.n >= 3) { h.off = 1; wire(T.land.name(q.id) + " has given up on getting back " + n + "."); } save(); };
    } else if (q.w === "opp") {
      const l = second(q, h.d); P = { key: "m:" + q.id, name: l, ped: null, fund: 0 }; c.push({ k: "spare", by: "b", x: "other", xt: "who" }); line = k ? "There's a whole crowd of us now and we're coming to your house. Let " + n + " go." : "You locked up " + n + " for giving a speech. Let " + (r.gender === "f" ? "her" : "him") + " go and we'll go home.";
      no = function () { march(q, h); };
    } else {
      const G = CBZ.cityGangById && CBZ.cityGangById(q.id); if (!G) return; const s = half(Math.max(4000, num(G.treasury) * (0.25 + k * 0.1))); P = { key: "g:" + q.id, name: second(q, h.d), ped: null, gang: q.id }; c.push({ k: "money", by: "b", n: Math.min(s, Math.max(500, num(G.treasury))) }); line = "You've got one of ours. We'll pay you $" + s.toLocaleString("en-US") + " to let " + (r.gender === "f" ? "her" : "him") + " go tonight. If you don't, we're coming to get " + (r.gender === "f" ? "her" : "him") + ".";
      no = function () { h.off = 1; G.provoke = 1; if (CBZ.cityGangWar) safe(function () { CBZ.cityGangWar(q.id, "player"); }); if (CBZ.cityFeed) CBZ.cityFeed(G.name + " come for " + n + ".", "#ff9a5e"); save(); };
    }
    CBZ.patrons.offer(P, line, c, { key: "held:" + r.id + ":" + k, id: "held:" + r.id, role: q.w === "boss" ? (CBZ.cityGangById(q.id) || {}).name : T.land.name(q.id), voice: "You're holding one of our people. Call me back.", thanks: "Good. We're outside. Send " + (r.gender === "f" ? "her" : "him") + " out.", bye: q.w === "opp" ? "Then you're going to hear from us." : "You're going to regret that.", yes: function () { h.off = 1; if (mine && q.w === "ruler") T.land.sour(q.id, mine, 8); save(); }, no: no, miss: function () { h.at = clock() + 0.4; } });
  }
  // his people do not need a phone
  function march(q, h) {
    const f = F(), m = T.land.mine(); if (f && f.realm.stir && q.i != null) f.realm.stir(q.i, -9); const R = m && CBZ.polity && CBZ.polity.get(m); if (R && R.approval != null) R.approval = Math.max(0, R.approval - 5);
    if (f && f.rising && f.rising.rise && f.rising.armed && h.n >= 2 && safe(function () { return f.rising.armed(q.i); }, false)) { h.off = 1; safe(function () { f.rising.rise(q.i, "opp:" + q.i); }); } else { const U = m === q.id && CBZ.presidentPublic; if (U && U.protest) safe(function () { const w = "the arrest of " + h.who; U.because("arrest:" + h.who, w, 0.55 + h.n * 0.12); U.protest(18 + h.n * 8, w, "arrest:" + h.who, 0.55 + h.n * 0.12); }); /* (a crowd that is there already takes it up) */ } save();
  }

  // ================================================================ the clock of it
  let acc = 0; function tick(dt) {
    if ((acc += dt) < 2) return; acc = 0; if (g.mode !== "city" || g.state !== "playing" || !g.cityWorld || !CBZ.custody || CBZ.worldIsMine && !CBZ.worldIsMine()) return; const B = book(), now = clock(), L = safe(function () { return CBZ.custody.held(); }, []), seen = {};
    for (const r of L) {
      seen[r.id] = 1; let h = B[r.id]; if (h === 0) continue; if (!h) { const q = LASTS[r.status] && yours(r) ? who(r) : null; if (!q) { B[r.id] = 0; continue; } h = B[r.id] = { w: q.w, i: q.i, id: q.id, who: r.name, n: 0, at: now + 0.35, d: day(), j: day() }; save(); }
      if (h.j < day() && T.land.mine()) { h.j = day(); const m = T.land.mine(), R = CBZ.polity.get(m); if (R && !/dictator|monarch|junta|commun|fasc|theoc/.test(R.govType || "") && !r.trial) { R.approval = Math.max(0, num(R.approval) - 1.5); if ((day() - h.d) % 3 === 0) wire(r.name + " has been held for " + (day() - h.d) + " days without seeing a judge."); } }
      if (!h.off && now >= h.at && h.n < 4) { h.at = now + 1.3; ask(r, h, h); h.n++; save(); break; }
    }
    for (const id in B) if (!seen[id]) delete B[id];
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.64, tick);
  CBZ.heldMen = { list: book, who: who, tick: tick };
})();
