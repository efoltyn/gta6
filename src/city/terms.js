/* ============================================================
   city/terms.js — AN AGREEMENT. What two sides give each other, whoever they are.

   Owner (2026-12-29): "im wining in war and I decide ok we can make peace but we need money from you so game
   mechanic for giving money in peace agreement but dont need ability to offer with preset buttons ... freedom"
   and "I should be able to give you jets but we dont need a give jets button". So nothing in this game has a
   button for a deal. Somebody SAYS what he gives and what he wants (city/terms_read.js reads it), the other
   one says yes, no, or a price, and what they agreed on HAPPENS: with the money, the rifles, the aeroplanes,
   the towns, the taxes and the prisoners this world really has.

   ONE THING FOR EVERYBODY. A bribe, tribute, a ransom, lend-lease, a peace with conditions, money for a
   campaign and the favour asked for it, a title for a friend, a cut for a boss: each of them is two lists,
   what A does and what B does. A player, a man in the street, a policeman, a gang's boss, the ruler of a
   country and a player on another machine are all a PARTY.

     PARTY    { key, name, you, net, ped, country, gang, cop }  what he can speak for: his own pocket, his gang's men,
              the treasury and the army of the country he rules
     THINGS   one row each (T below): word() what it is called on the paper, can() why it cannot be done, val() what
              it is worth to somebody, act() it is done
     MIND     somebody who is not a player adds it up in dollars: what he gets, what it costs him, whether he likes
              you, whether he is afraid of you. Short of it he names the sum that is missing. An honest policeman
              takes no money
     THE BOOK what lasts longer than a minute (so much a day, for ten days, lent, peace, a pact) stands in
              cityWorld.terms, is paid every morning, comes back when it is due, and whoever breaks it is known for it

   API  CBZ.terms
     you()  of(ped)  country(id)  player(netId)            a party
     read(text, A, B)          -> { c, threat, rest }
     words(c, A, B)            -> { gives: [..], takes: [..] }       what the paper says
     why(c, A, B)              "" or the first thing that cannot be done
     judge(c, A, B, threat)    -> { yes, line, more }                what B says to it (more: he wants so much on top)
     say(text, A, B)           -> { ok, line, c, more, ask }          said across the table; done when he says yes
     run(c, A, B)              done, without asking anybody again
     decree(c, A)              a ruler alone: what he orders in his own country
     book() day() broke(A, B, why)                                    what stands
     add(kind, row)            another system's thing
   LOAD: after terms_read.js, laws.js, firstpeople.js; everything else is asked when it is there. No DOM, no THREE.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.terms || !CBZ.termsRead) return;
  const g = CBZ.game || (CBZ.game = {}), max = Math.max, min = Math.min, round = Math.round, abs = Math.abs;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, num = function (v) { return isFinite(v) ? +v : 0; };
  const hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }, key = function (s) { let h = 7; s = String(s); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 99991; return h; };
  const $ = function (n) { return "$" + round(n).toLocaleString("en-US"); }, day = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const F = function () { return CBZ.frontier && CBZ.frontier.realm ? CBZ.frontier : null; }, Q = function () { const f = F(); return f && f.realm; };
  const pol = function (id) { return CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; };
  const nice = function (n) { const s = n < 1000 ? 50 : n < 10000 ? 500 : n < 1e5 ? 1000 : 5000; return max(50, Math.ceil(n / s) * s); };
  const cap = function (s) { return String(s || "").replace(/^./, function (c) { return c.toUpperCase(); }); };
  const save = function () { if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); };
  const wire = function (t) { if (CBZ.netNation && CBZ.netNation.say && CBZ.netNation.say(t)) return; if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); };

  // ================================================================ the countries, whichever map it is
  const LAND = {
    ix: function (id) { const q = Q(); return q && id != null ? q.index(id) : -1; },
    name: function (id) { const q = Q(), i = LAND.ix(id); if (q && i >= 0) return q.short(i); const r = pol(id); return r ? r.short || r.name : String(id || ""); },
    // whom you rule: the towns in Frontier, else the office you hold
    mine: function () { const f = F(); if (f && f.moves && f.moves.mine) { const i = f.moves.mine(); return i >= 0 ? f.realm.id(i) : null; } const h = CBZ.gov && CBZ.gov.holds ? safe(function () { return CBZ.gov.holds(); }) : null; return h && h.kind === "country" ? h.id : null; },
    money: function (id) { const r = pol(id); return r ? round(num(r.treasury)) : 0; },
    pay: function (id, n) { const r = pol(id); if (!r || num(r.treasury) < n) return false; r.treasury = num(r.treasury) - n; return true; },
    earn: function (id, n) { const r = pol(id); if (r) r.treasury = num(r.treasury) + n; },
    army: function (id) { return CBZ.polwar && CBZ.polwar.militaryOf ? safe(function () { return CBZ.polwar.militaryOf(id); }) : null; },
    war: function (id) { return CBZ.polwar && CBZ.polwar.activeWarFor ? safe(function () { return CBZ.polwar.activeWarFor(id); }) : null; },
    foe: function (id) { const w = LAND.war(id); return w ? w.sides[0] === id ? w.sides[1] : w.sides[0] : null; },
    // 0..1: how the war stands for him. 1: the other one is beaten
    stands: function (id) { const w = LAND.war(id), f = w && w.fronts && w.fronts[0], p = f ? num(f.position) : 0.5; return w ? w.sides[0] === id ? p : 1 - p : 0.5; },
    likes: function (a, b) { const q = Q(), i = LAND.ix(a), k = LAND.ix(b); if (q && i >= 0 && k >= 0) return q.likes(i, k); return CBZ.relations && CBZ.relations.get ? num(safe(function () { return CBZ.relations.get(a, b); }, 0)) : 0; },
    sour: function (a, b, n) { const q = Q(), i = LAND.ix(a), k = LAND.ix(b); if (q && i >= 0 && k >= 0) q.sour(i, k, n); else if (CBZ.relations && CBZ.relations.event) safe(function () { CBZ.relations.event(a, b, n); }); },
    power: function (id) { const f = F(), i = LAND.ix(id); if (f && f.moves && f.moves.power && i >= 0) return f.moves.power(i); const m = LAND.army(id); return m ? max(1, num(m.soldiers) + num(m.planes) * 15 + num(m.missiles) * 8) : 50; },
    worth: function (id) { const q = Q(), i = LAND.ix(id); return q && i >= 0 && q.income ? 15000 + q.income(i) * 14 : 250000; },
    over: function (id) { const q = Q(), i = LAND.ix(id); if (!q || i < 0) return null; const o = q.row(i).over; return o == null ? null : q.id(o); },
    act: function (k, a, b) { const f = F(), i = LAND.ix(a), j = LAND.ix(b); if (f && f.moves && i >= 0 && j >= 0) return f.moves.act(k, i, j, true); return null; },
    approve: function (id, n) { const r = pol(id); if (r && r.approval != null) r.approval = max(0, min(100, num(r.approval) + n)); },
  };

  // ================================================================ who
  function you() {
    const N = CBZ.net, id = N && N.active ? N.id : 0, c = LAND.mine();
    return { key: "p:" + (id || "me"), you: true, name: CBZ.cityPlayerName ? CBZ.cityPlayerName() || "You" : "You", ped: CBZ.city && CBZ.city.playerActor || CBZ.player, country: c, gang: CBZ.cityGangById && CBZ.cityGangById("player") ? "player" : null };
  }
  const GN = function () { return CBZ.generals || null; }, EX = function () { return CBZ.exile || null; };
  function player(id) { const N = CBZ.net, p = N && N.players && N.players.get(id); return p ? { key: "p:" + id, net: id, name: p.name || "Player", ped: CBZ.netRemoteActor ? CBZ.netRemoteActor(id) : null, country: p.country || null, gang: p.gang || null } : null; }
  function country(id) { const q = Q(), i = LAND.ix(id), r = pol(id); if (!r && i < 0) return null; const h = q && i >= 0 ? q.ruler(i) : null; if (h && h.you) return you(); return { key: "c:" + id, country: id, name: h && h.name || LAND.name(id), far: true, rules: true }; }
  function of(p) {
    if (!p) return null; if (p.netKind === "player" && p.netId != null) return player(p.netId);      // (first: another player's body says isPlayer too, and he was taken for you)
    if (p.isPlayer || p.player || CBZ.player === p || CBZ.city && CBZ.city.playerActor === p) return you();
    const o = { key: "s:" + (p._sid || p.nid || p.name || "somebody"), ped: p, name: p.name || "Somebody", known: !!p.nameKnown }, q = Q(), i = p.frontierMayor;
    if (i != null && q) { const h = q.head(i); if (h === i) { o.country = q.id(i); o.rules = true; } else { o.governor = q.id(i); } o.key = "c:" + q.id(i); }
    const Z = CBZ.presidency, c = !o.country && Z && Z.current ? safe(function () { return Z.current(); }) : null; if (c && c.ped === p) { o.country = "republic"; o.rules = true; o.key = "c:republic"; }
    // (before his desk: whoever came is who he is, a head of state for his country, an owner for his company)
    const SV = CBZ.stateVisit, st = SV && SV.ped && SV.ped() === p ? safe(function () { return SV.state().cid; }) : null; if (st && !o.country) { o.country = st; o.rules = true; o.key = "c:" + st; }
    const G0 = !o.country && CBZ.presidentOffice && CBZ.presidentOffice.guest ? safe(function () { return CBZ.presidentOffice.guest(); }) : null; if (G0 && G0.ped === p) { const w = CBZ.presidentMeet && CBZ.presidentMeet.who ? safe(function () { return CBZ.presidentMeet.who(G0.id); }) : null, id = String(G0.id || ""); if (w) { if (w.org && /^(?:envoy|leader|land|gov)$/.test(w.kind)) { o.country = w.org; o.key = "c:" + w.org; } else if (w.org && w.kind === "gang") { o.gang = o.member = w.org; o.key = "g:" + w.org; } else if (w.org && w.kind === "biz") { o.company = w.org; o.fund = 300000; } o.name = w.name || o.name; o.known = true; } o.visitor = id; }
    if (p.kind === "cop" || p.isCop || p.cop || CBZ.cityCops && CBZ.cityCops.indexOf(p) >= 0) o.cop = true;
    if (p.gang && CBZ.cityGangById) { const G = CBZ.cityGangById(p.gang); if (G) { o.member = p.gang; if (G.boss === p) { o.gang = p.gang; o.key = "g:" + p.gang; } } }
    if (p.gang === "player") o.mine = true;
    // (an army is one person's: city/generals.js; and one who ruled until somebody put him out: city/exile.js)
    if (p._general != null && GN()) { o.general = p._general; o.key = "gen:" + p._general; o.fund = 4000; o.name = "General " + GN().last(p._general); } if (p._exile != null) { o.exile = p._exile; o.key = "ex:" + p._exile; }
    return o;
  }
  const near = function (P, r) { const a = P && P.ped && P.ped.pos, b = CBZ.player && CBZ.player.pos; return !!a && !!b && Math.hypot(a.x - b.x, a.z - b.z) < (r || 12); };
  // everybody and everything that has a name somebody could say
  function names(A, B) {
    const L = [], q = Q(), put = function (id, t, n, also) { if (n) L.push({ id: id, t: t, n: n, also: also || [] }); };
    if (q) for (let i = 0; i < q.N; i++) put(q.id(i), "country", q.short(i), [q.name(i)].concat(q.name(i).indexOf("The ") === 0 ? [q.name(i).slice(4)] : []));
    else if (CBZ.polity && CBZ.polity.list) for (const r of safe(function () { return CBZ.polity.list("country"); }, [])) put(r.id, "country", r.name, r.short ? [r.short] : []);
    const CO = CBZ.corps && CBZ.corps.COMPANIES || []; for (const c of CO) put(c.id, "company", c.name, [c.name.split(" ")[0]]);
    const E = CBZ.cityEcon && CBZ.cityEcon.CARS || [], seen = {}; for (const c of E) if (c.brand && !seen[c.brand]) { seen[c.brand] = 1; put(c.brand, "brand", cap(c.brand)); }
    for (const G of CBZ.cityGangs || []) if (G && G.id !== "player") put(G.id, "gang", G.name, [String(G.name).replace(/^The /, "")]);
    const men = new Set(), man = function (n, id) { n = String(n || ""); if (n.length < (id && id.slice(0, 2) === "p:" ? 2 : 3) || men.has(n)) return; men.add(n); const w = n.split(" "); put(id || n, "person", n, w.length > 1 ? [w[0], w[w.length - 1]] : []); };
    const N = CBZ.net; if (N && N.active && N.players) { for (const [id, p] of N.players) man(p.name, "p:" + id); if (N.id != null && N.name) man(N.name, "p:" + N.id); }
    for (const r of CBZ.custody && CBZ.custody.held ? safe(function () { return CBZ.custody.held(); }, []) : []) man(r.name, r.sid || r.name);
    const me = CBZ.player && CBZ.player.pos; if (me) { const P = []; for (const p of CBZ.cityPeds || []) if (p && p.pos && p.name && !p.dead && (p.nameKnown || p.frontierMayor != null)) { const d = Math.hypot(p.pos.x - me.x, p.pos.z - me.z); if (d < 220) P.push([d, p]); } P.sort(function (a, b) { return a[0] - b[0]; }); P.slice(0, 40).forEach(function (e) { man(e[1].name, e[1]._sid || e[1].name); }); }
    const f = F(); if (f && f.rising && f.rising.leader) for (let i = 1; i < q.N; i++) { const l = safe(function () { return f.rising.leader(i); }); if (l) man(l[0], "opp:" + i); }
    const xb = EX() && g.cityWorld && g.cityWorld.exile; if (xb && xb.c) for (const i in xb.c) man(xb.c[i].n[0], "ex:" + i);
    if (f && f.mayors) for (let i = 1; i < q.N; i++) if (f.mayors[i]) man(f.mayors[i][0], "ruler:" + i);
    const r = CBZ.running && CBZ.running.now ? safe(function () { return CBZ.running.now(); }) : null; if (r && r.rivalName) man(r.rivalName, "rival");
    const z = CBZ.presidency && CBZ.presidency.current ? safe(function () { return CBZ.presidency.current(); }) : null; if (z && z.kind === "npc" && z.name) man(z.name, "ruler:0"); return L;
  }
  const nameOf = function (c, A, B) { if (c.xt === "who") return c.x === "self" ? "me" : c.x === "other" ? "you" : c.x; const n = LASTN.find(function (o) { return o.id === c.x && o.t === c.xt; }); return n ? n.n : c.x === "foreign" ? "foreign goods" : c.x || ""; };
  let LASTN = [];
  // the body somebody means, if he is near enough to be seen
  function body(c, A, B) {
    if (c.xt !== "who" && c.xt !== "person") return null; if (c.x === "self") return A.ped; if (c.x === "other") return B && B.ped;
    const me = CBZ.player && CBZ.player.pos; let b = null, bd = 90; for (const p of CBZ.cityPeds || []) { if (!p || p.dead || !p.pos || p === (B && B.ped)) continue; const hit = c.xt === "person" ? p._sid === c.x || p.name === c.x || p.name === nameOf(c) : p.restraint || CBZ.custody && CBZ.custody.jobOf && CBZ.custody.jobOf(p); if (!hit) continue; const d = Math.hypot(p.pos.x - me.x, p.pos.z - me.z); if (d < bd) { bd = d; b = p; } } return b;
  }

  // ================================================================ whose pocket
  const wallet = function (P, c) { return c && c.x === "treasury" && P.country || !P.you && !P.net && P.country ? "land" : "own"; };
  const purse = function (P) { const p = P.ped; if (P.gang && P.gang !== "player" && CBZ.cityGangById) { const G = CBZ.cityGangById(P.gang); if (G && num(G.treasury) > 0) return num(G.treasury); } if (P.fund != null) return P.fund; return p ? max(num(p.cash), num(p.wallet)) : 0; };
  const has = function (P, c) { return wallet(P, c) === "land" ? LAND.money(P.country) : P.you ? num(g.cash) : P.net ? 1e12 : purse(P); };
  function spend(P, c, n) {
    if (!(n > 0)) return true; if (wallet(P, c) === "land") return LAND.pay(P.country, n); if (P.net) return true;
    if (P.you) { if (num(g.cash) < n) return false; if (CBZ.city && CBZ.city.spend) return !!CBZ.city.spend(n); g.cash -= n; return true; }
    if (P.fund != null) { P.fund -= n; return true; } if (P.gang && P.gang !== "player") { const G = CBZ.cityGangById(P.gang); if (G && num(G.treasury) >= n) { G.treasury -= n; return true; } } if (P.ped && num(P.ped.cash) >= n) { P.ped.cash -= n; return true; } return false;
  }
  function gain(P, c, n) {
    if (!(n > 0)) return; if (c && c.x === "treasury" && P.country || !P.you && !P.net && P.country) { LAND.earn(P.country, n); return; } if (P.net) return;
    if (P.you) { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); else g.cash = num(g.cash) + n; if (CBZ.sfx) CBZ.sfx("coin"); return; }
    if (P.gang && P.gang !== "player") { const G = CBZ.cityGangById(P.gang); if (G) { G.treasury = num(G.treasury) + n; return; } } if (P.fund != null) P.fund += n; else if (P.ped) P.ped.cash = num(P.ped.cash) + n;
  }

  // the case with it was taken off him before he was home
  function ungain(P, c, n) {
    if (wallet(P, c) === "land") { LAND.earn(P.country, -Math.min(n, Math.max(0, LAND.money(P.country)))); return; }
    const G = P.gang && P.gang !== "player" && CBZ.cityGangById ? CBZ.cityGangById(P.gang) : null; if (G) G.treasury = Math.max(0, num(G.treasury) - n); else if (P.fund != null) P.fund = Math.max(0, P.fund - n); else if (P.ped) P.ped.cash = Math.max(0, num(P.ped.cash) - n);
  }

  // ================================================================ THE THINGS
  /* word(c, D): on the paper, as the one who does it would say it. can(c, G, R, D): "" or why not. act(c, G, R, D): G does it, R has
     it. val(c, P, mine, O, D): what it is worth to P in dollars (minus: it costs him); mine: P is the one who does it.
     own: it lies on somebody's own machine (his money, his gun): in a room of players each of them does his half. */
  const T = {}, often = function (c) { return c.every ? min(num(c.days) || 10, 10) / c.every : 1; }, D_ = function (c) { return c.days ? " for " + c.days + (c.days === 1 ? " day" : " days") : ""; }, E_ = function (c) { return c.every ? c.every === 1 ? " a day" : c.every === 7 ? " a week" : " a month" : ""; };
  const sum = function (c, P) { return c.frac ? round(has(P, c) * c.frac) : num(c.n); };
  T.money = { own: true, word: function (c, D) { return c.ask ? "money" : (c.frac ? (c.frac === 1 ? "all" : "half") + (c.x === "treasury" ? " the treasury" : " the money") : $(c.n)) + E_(c) + D_(c) + (c.lend ? ", as a loan" : ""); },
    can: function (c, G) { if (c.ask) return "How much?"; const n = sum(c, G); return n > has(G, c) && !G.net ? G.you ? c.x === "treasury" ? "There isn't that much in the treasury." : "You don't have " + $(n) + "." : "I don't have that much." : ""; },
    val: function (c, P, mine, O) { const n = sum(c, mine ? P : O) * often(c); return mine ? -n * (c.lend ? 0.15 : 1) : n * (c.lend ? 0.4 : 1); },
    /* before you it is a thing: twenty thousand and more in a case, which IS the money (yours to carry, bank or lose; his until somebody takes it off
       him, and then he has not got it), less than that in notes. From afar, out of a treasury, or to a player in another room: from book to book */
    act: function (c, G, R) {
      const n = sum(c, G), B = CBZ.cashBags; if (!spend(G, c, n)) return false; c.n = n; delete c.frac;
      const here = B && B.give && !G.net && !R.net && G.ped && R.ped && near(G.you ? R : G, 5), big = n >= 20000;
      if (here && big && R.you && wallet(R, c) === "own" && safe(function () { return B.give(G.ped, R.ped, n, "briefcase"); })) return true;
      gain(R, c, n); if (here) safe(function () { if (big) B.give(G.ped, R.ped, n, "briefcase", { lost: function (v) { ungain(R, c, v); } }); else B.notes(G.ped, R.ped); }); return true;
    } };
  // ---- arms of a country, or out of a gang's boxes. A crate holds twelve rifles (frontier/arms.js)
  const CRATE = { rifles: 12, ammo: 1, rockets: 1 }, PRICE = { rifles: 260, ammo: 160, rockets: 900 };
  // (Frontier keeps the book of who has what: arms.js. In Gang City a gang has a few boxes of its own, and what is sold out of them is gone)
  const BOXES = { has: function (s) { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g.cityWorld, B = w.gunBoxes || (w.gunBoxes = {}), h = CBZ.hash01 ? CBZ.hash01(String(s).length, String(s).charCodeAt(String(s).length - 1), 0x9b7) : 0.5; return B[s] || (B[s] = { rifles: 2 + Math.floor(h * 4), ammo: 6, rockets: h > 0.6 ? 1 : 0 }); },
    take: function (s, l) { const b = BOXES.has(s); for (const k in l) b[k] = Math.max(0, num(b[k]) - l[k]); }, give: function (s, l) { const b = BOXES.has(s); for (const k in l) b[k] = num(b[k]) + l[k]; } };
  const ARMS = function () { const f = F(); return f && f.arms || BOXES; };
  const store = function (P) { const f = F(); return f && f.arms && P.country ? LAND.ix(P.country) : P.gang && !P.you && P.gang !== "player" ? "gang:" + P.gang : null; };
  /* guns that are THERE: in the bags on you and at your feet you can pay with them, and who has no magazine of his own gets them in
     duffels, put into his hand */
  const loose = function () { const B = CBZ.cashBags, me = CBZ.player && CBZ.player.pos; return B && B.list && me ? B.list().filter(function (b) { return b.arms && b.arms.length && !b._cbzBy && !b.car && Math.hypot(b.x - me.x, b.z - me.z) < 7; }) : []; };
  const inBags = function (G, c) { return G.you && c.x === "rifles" ? loose().reduce(function (n, b) { return n + b.arms.length; }, 0) : 0; };
  function fromBags(n) { const B = CBZ.cashBags; for (const b of loose()) while (n > 0 && b.arms && b.arms.length) { if (!B.armTake(b)) break; n--; } return n <= 0; }
  function duffels(from, to, x, n) {
    const B = CBZ.cashBags, at = from.pos, L = []; if (!B || !B.spawn || !at) return false; const kinds = x === "rockets" ? ["Rocket Launcher"] : ["AK-47", "Rifle"];
    for (let i = 0, bag = null; i < n; i++) { const k = kinds[i % kinds.length]; if (!bag || !B.armRoom(bag, k)) { bag = B.spawn(at.x + 0.7 * (L.length ? 1 : 0.4) + 0.75 * (L.length % 3), at.y || 0, at.z + 0.6 + 0.6 * Math.floor(L.length / 3), 0, { empty: true, srcName: "guns", open: true }); if (!bag) break; L.push(bag); } B.armPut(bag, k, x === "rockets" ? 2 : 60); }
    return L.length > 0;
  }
  T.arms = { word: function (c) { return (c.frac ? (c.frac === 1 ? "all the " : "half the ") + c.x : c.n + " " + (c.x === "ammo" ? "crates of ammo" : c.n === 1 ? c.x.slice(0, -1) : c.x)) + E_(c) + D_(c) + (c.lend ? ", lent" : ""); },
    can: function (c, G, R) { const s = store(G); if (c.n > 0 && inBags(G, c) >= c.n) return ""; if (R && R.you && store(R) == null) { if (c.x === "ammo") return "You can buy ammo at any gun store."; if (c.n > 60) return "I can't give you more than sixty at once."; if (!near(G, 8)) return "You'll have to come pick them up. I'm not mailing you guns."; } if (s == null) return G.you ? "You have no stock of " + c.x + "." : "I don't deal in " + c.x + "."; const h = ARMS().has(s) || {}, n = c.frac ? round(num(h[c.x]) * CRATE[c.x] * c.frac) : c.n; return !(n > 0) || num(h[c.x]) * CRATE[c.x] < n ? G.you ? "You don't have that many " + c.x + " in your magazine." : "I don't have that many." : ""; },
    val: function (c, P, mine) { const v = num(c.n || 40) * PRICE[c.x] * often(c) * (c.lend ? 0.35 : 1); return mine ? -v * 1.1 : v * (P.country && LAND.war(P.country) ? 1.4 : 0.8); },
    act: function (c, G, R) { const A = ARMS(), s = store(G); if (c.n > 0 && inBags(G, c) >= c.n) { const t = store(R); fromBags(c.n); if (t != null) A.give(t, { rifles: Math.max(0.1, round(c.n / CRATE.rifles * 10) / 10) }); return true; } const h = A.has(s) || {}, n = c.frac ? round(num(h[c.x]) * CRATE[c.x] * c.frac) : c.n, k = max(1, Math.ceil(n / CRATE[c.x])), l = {}; l[c.x] = k; const to = store(R); if (typeof s === "number" && typeof to === "number" && A.order && c.x === "rifles" && k >= 6) { if (safe(function () { return A.order(s, to, { gift: 1 }); })) return true; } A.take(s, l); if (to != null) A.give(to, l); else if (R.you && G.ped) duffels(G.ped, R.ped, c.x, n); return true; } };
  // ---- the army's
  const army = function (k, one, price, word) {
    return { word: function (c) { return (c.frac ? (c.frac === 1 ? "all " : "half the ") + word[1] : c.n + " " + (c.n === 1 ? word[0] : word[1])) + D_(c) + (c.lend ? ", lent" : ""); },
      can: function (c, G) { const m = G.country && LAND.army(G.country); if (!m) return k === "soldiers" && G.gang ? "" : G.you ? "You don't have an army." : "I don't have an army."; const n = c.frac ? Math.floor(num(m[k]) * c.frac) : c.n; return !(n > 0) || num(m[k]) < n ? G.you ? "Your army has " + round(num(m[k])) + " " + word[1] + "." : "We have " + round(num(m[k])) + " " + word[1] + " ourselves." : ""; },
      val: function (c, P, mine) { const v = num(c.n || 5) * price * (c.lend ? 0.3 : 1), w = P.country && LAND.war(P.country); return mine ? -v * (w ? 2.2 : 1) : v * (w ? 1.5 : 0.7); },
      act: function (c, G, R) { const m = G.country && LAND.army(G.country), t = R.country && LAND.army(R.country); if (!m) return true; const n = c.frac ? Math.floor(num(m[k]) * c.frac) : c.n; m[k] = num(m[k]) - n; if (t) { t[k] = num(t[k]) + n; if (t.readiness != null) t.readiness = min(1, t.readiness + 0.03); } c.n = n; delete c.frac; if (CBZ.warMoved) safe(function () { CBZ.warMoved(k, n, G.country, R.country); }); return true; } };
  };
  T.planes = army("planes", 1, 9000, ["jet", "jets"]); T.troops = army("soldiers", 1, 110, ["man", "men"]); T.tanks = army("tanks", 1, 7000, ["tank", "tanks"]);
  T.missiles = { word: function (c) { return c.n + " " + (c.x === "warheads" ? c.n === 1 ? "warhead" : "warheads" : c.n === 1 ? "missile" : "missiles") + D_(c) + (c.lend ? ", lent" : ""); } }; { const m = army("missiles", 1, 4000, ["missile", "missiles"]), w = army("warheads", 1, 120000, ["warhead", "warheads"]); ["can", "val", "act"].forEach(function (k) { T.missiles[k] = function (c, G, R, D) { return (c.x === "warheads" ? w : m)[k](c, G, R, D); }; }); }
  // ---- between two countries, or two gangs
  const sides = function (A, B, c) { return c && c.xt === "gang" && c.x ? null : A.country && B.country && A.country !== B.country; };
  const gangs = function (c, A, B) { return c.xt === "gang" ? c.x : A.gang && A.gang !== "player" ? A.gang : B.gang && B.gang !== "player" ? B.gang : A.member && !A.mine ? A.member : B.member && !B.mine ? B.member : null; };
  T.peace = { mutual: true, word: function (c, D) { return sides(D.A, D.B, c) ? "Peace between " + LAND.name(D.A.country) + " and " + LAND.name(D.B.country) + D_(c) : "Both sides stop shooting" + D_(c); },
    can: function (c, G, R, D) { if (sides(D.A, D.B, c)) return LAND.foe(D.A.country) === D.B.country ? "" : "We're not at war."; return gangs(c, D.A, D.B) || D.A.ped && D.B.ped ? "" : "We're not fighting."; },
    val: function (c, P, mine, O, D) { if (sides(D.A, D.B, c)) { const s = LAND.stands(P.country), w = LAND.war(P.country), t = w && w.fatigue ? num(w.fatigue[P.country]) : 0; return round((0.52 - s) * 160000 + t * 700 + (LAND.power(O.country) / LAND.power(P.country) - 1) * 9000); } const id = gangs(c, D.A, D.B), v = id && CBZ.cityGangProvoked ? num(CBZ.cityGangProvoked(id)) : 0; return -400 - v * 1500 + (CBZ.cityGangStanding && id ? num(CBZ.cityGangStanding(id)) * 20 : 0); },
    act: function (c, G, R, D) { if (sides(D.A, D.B, c)) { const r = LAND.act("peace", D.A.country, D.B.country); if (!r || !r.ok) safe(function () { CBZ.polwar.makePeace(D.A.country); }); return true; } const id = gangs(c, D.A, D.B); if (id) { if (CBZ.cityGangTruce) CBZ.cityGangTruce(id, "player", c.days || 0); else { const E = CBZ.cityGangById(id); if (E) E.provoke = 0; if (CBZ.cityGangSetPlayerFriendly) CBZ.cityGangSetPlayerFriendly(id, true); } } for (const q of [D.A, D.B]) if (q.ped && !q.you && q.ped.rage) { q.ped.rage = null; q.ped.state = "idle"; q.ped.huntPlayer = 0; } return true; } };
  T.ally = { mutual: true, word: function (c, D) { return c.off ? "The pact ends" : "If one of us gets attacked, the other one helps"; }, can: function (c, G, R, D) { return !sides(D.A, D.B, c) && !gangs(c, D.A, D.B) ? "Only countries and gangs can make an alliance." : ""; },
    val: function (c, P, mine, O) { if (!sides(P, O, c)) return c.off ? 0 : (feels(P, O) - 25) * 260; return c.off ? 0 : (LAND.likes(P.country, O.country) - 24) * 550 + min(9000, (LAND.power(O.country) / LAND.power(P.country) - 0.6) * 6000); }, act: function (c, G, R, D) { if (!sides(D.A, D.B, c)) { const id = gangs(c, D.A, D.B); if (c.off) { if (CBZ.citySetRelation) CBZ.citySetRelation(id, "player", "neutral"); return true; } return !!(CBZ.cityGangAlly && CBZ.cityGangAlly(id, "player")); } const r = LAND.act(c.off ? "unally" : "ally", D.A.country, D.B.country); if (!r) LAND.sour(D.A.country, D.B.country, c.off ? -20 : 25); return true; } };
  T.trade = { mutual: true, word: function (c) { return c.off ? "We stop trading with each other" : "Open trade between us"; }, can: function (c, G, R, D) { return !sides(D.A, D.B, c) ? "Only countries can make a trade deal." : ""; }, val: function (c, P, mine, O) { return c.off ? -800 : 2500 + LAND.likes(P.country, O.country) * 120; }, act: function (c, G, R, D) { const r = LAND.act(c.off ? "untrade" : "trade", D.A.country, D.B.country); if (!r) LAND.sour(D.A.country, D.B.country, c.off ? -8 : 8); return true; } };
  // what a country is from now on: its ruler says it, whoever holds it says it for it, and a beaten one may have to (city/takeover.js change)
  const IS = { republic: "a republic", crown: "a kingdom", junta: "under the army", order: "a state of one party", commune: "a commune", company: "a company" };
  const TK = function () { return CBZ.takeover && CBZ.takeover.change ? CBZ.takeover : null; }, landOf = function (c, G) { return c.x || G.country; };
  T.regime = { word: function (c, D) { const id = landOf(c, D.G), K = TK(), own = D.G.you && K && id === D.G.country, p = own ? safe(function () { return K.odds(id, c.f); }, 1) : 1; return (id ? LAND.name(id) : "The country") + " is " + IS[c.f] + (p >= 1 ? "" : p > 0.72 ? ". The army would back you" : p > 0.45 ? ". It could go either way" : ". The army wouldn't back you"); },
    can: function (c, G) { const id = landOf(c, G), K = TK(); if (!id || !G.country) return G.you ? "You're not in charge of a country." : "I'm not in charge of a country."; if (!K) return "Not today."; if (id !== G.country && LAND.over(id) !== G.country) return LAND.name(id) + " is not " + (G.you ? "yours" : "mine") + " to change."; return K.formOf(id) === c.f ? "It already is one." : ""; },
    val: function (c, P, mine) { return mine ? -(30000 + LAND.worth(P.country) * 0.6) : 4000; },
    act: function (c, G, R, D) { const id = landOf(c, G), K = TK(), r = G.you || id !== G.country ? K.change(id, c.f) : K.regime(id, c.f); c.line = r.line || r.why || ""; return !!r.ok; } };
  T.war = { word: function (c) { return "War on " + nameOf(c); }, can: function (c, G) { if (c.xt === "gang") return ""; if (!G.country) return G.you ? "You don't have an army." : "I don't have an army."; return LAND.war(G.country) ? "We're already in one war. That's enough." : G.country === c.x ? "On ourselves?" : ""; },
    val: function (c, P, mine) { if (!mine) return 9000; if (c.xt === "gang") return -6000; return -26000 - LAND.likes(P.country, c.x) * 500 + min(24000, (LAND.power(P.country) / LAND.power(c.x) - 1) * 14000); }, act: function (c, G) { if (c.xt === "gang") { if (CBZ.cityGangWar) CBZ.cityGangWar(G.gang || G.member || "player", c.x); return true; } const r = LAND.act("war", G.country, c.x); if (!r) safe(function () { CBZ.polwar.declareWar(G.country, c.x, { byPlayer: !!G.you }); }); return true; } };
  T.joinwar = { word: function (c, D) { return "Soldiers in the war beside " + (D.R.country ? LAND.name(D.R.country) : "us"); }, can: function (c, G, R) { if (!G.country || !R.country) return "Only countries can do that."; if (!LAND.war(R.country)) return "There's no war to join."; const f = F(); return f && f.moves ? f.moves.may("join", LAND.ix(G.country), LAND.ix(R.country)) : ""; },
    val: function (c, P, mine, O) { if (!mine) return 14000; const foe = LAND.foe(O.country); return -15000 + LAND.likes(P.country, O.country) * 330 - (foe ? LAND.likes(P.country, foe) * 150 : 0); }, act: function (c, G, R) { LAND.act("join", G.country, R.country); return true; } };
  T.land = { word: function (c, D) { return c.off ? nameOf(c) + " is free" : nameOf(c) + " goes to " + (D.R.country ? LAND.name(D.R.country) : D.R.you ? "you" : D.R.name); }, can: function (c, G, R) { const q = Q(), i = LAND.ix(c.x); if (!q || i <= 0) return "You can't sign that away."; const o = LAND.over(c.x); if (o !== G.country && c.x !== G.country) return G.you ? nameOf(c) + " isn't yours to give away." : "That's not mine to give away."; if (c.off && o == null) return nameOf(c) + " is already independent."; return c.off || R.country ? "" : "Only a country can run a town."; },
    val: function (c, P, mine) { const v = LAND.worth(c.x); return mine ? -v * (P.country === c.x ? 5 : c.off ? 0.8 : 1.4) * (P.country && LAND.war(P.country) ? max(0.35, LAND.stands(P.country) * 1.6) : 1) : c.off ? 3000 : v; },
    act: function (c, G, R) { const q = Q(), i = LAND.ix(c.x); if (c.off) return !!q.free(i); const b = LAND.ix(R.country); if (LAND.over(c.x) && q.id(q.head(i)) !== R.country) q.free(i); if (b === i) return true; return q.cede ? q.cede(b, i) : q.conquer(b, i); } };
  // ---- what a ruler writes (city/laws.js)
  const L_ = function () { return CBZ.laws; }, rules = function (P) { return P.country ? "" : P.you ? "You're not in charge of a country." : "I don't make the laws."; };
  T.tariff = { law: true, word: function (c) { return c.off ? "No tariff on " + (c.x ? nameOf(c) : "anything") : c.pct + "% tariff on " + (c.x ? nameOf(c) : "foreign goods") + D_(c); }, can: function (c, G) { return rules(G) || (!L_() ? "There's nobody to collect it." : c.off && !L_().any(G.country, c.x || null) ? "There's no tariff like that." : ""); },
    val: function (c, P, mine, O) { const his = c.x === O.country || c.x === P.country; if (mine) return c.off ? -1500 : -(1200 + c.pct * 60 + (c.xt === "country" ? max(0, LAND.likes(P.country, c.x)) * 160 : 0)); return c.x === P.country ? (c.off ? 1 : -1) * 220 * num(c.pct || 25) : his ? 0 : 1500; }, act: function (c, G) { L_().tariff(G.country, c.x || "foreign", c.xt || "all", c.off ? 0 : c.pct, c.days); return true; } };
  T.tax = { law: true, word: function (c) { return c.to ? "Taxes at " + c.pct + "%" : (c.off ? "Taxes down by " : "Taxes up by ") + c.pct + "%"; }, can: function (c, G) { const r = rules(G); if (r) return r; const n = num(pol(G.country) && pol(G.country).taxRate) * 100; return c.off && n <= 0.5 ? "Taxes can't go any lower." : ""; },
    val: function (c, P, mine) { const n = num(P.country && pol(P.country) && pol(P.country).taxRate) * 100, d = c.to ? c.pct - n : c.off ? -c.pct : c.pct; return mine ? d < 0 ? d * 900 : -d * 700 : d < 0 ? -d * 300 : -d * 300; }, act: function (c, G) { const r = pol(G.country), n = num(r.taxRate) * 100, to = max(0, min(45, c.to ? c.pct : n + (c.off ? -c.pct : c.pct))); r.taxRate = to / 100; LAND.approve(G.country, (n - to) * 1.1); return true; } };
  /* ---- the line round the country: who may come, what is done to whoever comes anyway, and what stands on it (frontier/borderwatch.js,
     walls.js). In the City there is no field to stand guard in: there the office that writes the visas gets it (city/migration.js) */
  const WB = function () { const f = F(); return f && f.watch || null; }, edgeOf = function (c, G, R) { const x = c.us ? R.country : c.xt === "country" || c.xt === "land" ? c.x : null; return x && x !== G.country ? x : null; }, bx = function (x) { return x == null ? null : LAND.ix(x); };
  T.wall = { law: true, word: function (c, D) { const x = edgeOf(c, D.G, D.R) || D.R.country !== D.G.country && D.R.country; return (c.off ? "We take down the wall" : c.stop ? "We stop building the wall" : "A wall") + (x ? (c.off || c.stop ? " on the border with " : " against ") + LAND.name(x) : c.off || c.stop ? "" : " on the border"); },
    can: function (c, G, R) { const r = rules(G), w = WB(); if (r) return r; if (!w) return "There's no border like that here."; const x = edgeOf(c, G, R) || R.country !== G.country && R.country; return w.wallNo(LAND.ix(G.country), x ? LAND.ix(x) : null, c.off ? "off" : c.stop ? "stop" : "build"); },
    val: function (c, P, mine, O) { if (!mine) return c.off ? 9000 : c.stop ? 5000 : -7000; return c.off || c.stop ? -(5000 + max(0, -LAND.likes(P.country, O.country || c.x)) * 260) : -9000 - LAND.likes(P.country, c.x || O.country) * 200; },
    act: function (c, G, R) { const x = edgeOf(c, G, R) || R.country !== G.country && R.country, r = WB().wall(LAND.ix(G.country), x ? LAND.ix(x) : null, c.off ? "off" : c.stop ? "stop" : "build"); c.line = r.line; return r.ok; } };
  T.border = { law: true, word: function (c, D) { const w = WB(), x = edgeOf(c, D.G, D.R); return w ? w.word(LAND.ix(D.G.country), bx(x), c) + D_(c) : c.entry === "closed" ? "We close the border" : c.entry === "open" || c.lvl === "wave" ? "We open the border" : "New rules at the border"; },
    can: function (c, G, R) { const r = rules(G), x = edgeOf(c, G, R); if (r) return r; if (WB()) return x && LAND.ix(x) < 0 ? "We don't share a border with them." : ""; return CBZ.migration && (c.entry || c.lvl) ? "" : "There's nobody stationed at that border."; },
    val: function (c, P, mine, O) { const soft = c.entry === "open" || c.lvl === "wave" || c.step < 0, hard = c.entry === "closed" || c.lvl === "shoot" || c.step > 0; if (!mine) return soft ? 4500 : hard ? -4000 : 0; return soft ? -(2600 + max(0, 20 - LAND.likes(P.country, O.country || c.x)) * 170) : hard ? -2500 : -800; },
    act: function (c, G, R) { const w = WB(), x = edgeOf(c, G, R); if (w) { c.line = w.set(LAND.ix(G.country), bx(x), { lvl: c.lvl, entry: c.entry, step: c.step, men: c.men, till: c.days || 0 }) + "."; return true; } const v = c.entry === "closed" || c.lvl === "shoot" || c.lvl === "hold" ? "closed" : c.entry === "open" || c.lvl === "wave" ? "open" : "selective", r = pol(G.country), vote = r && r.govType === "democracy"; if (!safe(function () { return CBZ.migration.setPolicy(G.country, "immigration", v); }, false)) return false; c.line = vote ? "They're going to vote on it." : v === "closed" ? "The border's closed." : v === "open" ? "The border's open." : "From now on, only people with work permits can come in."; return true; } };
  // the people before his house, and what he says about them (frontier/outcry.js; at the White House its own gate: president_public.js)
  T.crowd = { word: function (c) { return { hear: "They are heard", clear: "Clear the protesters out", gas: "Use tear gas on the protesters", shoot: "Order the soldiers to fire on the protesters" }[c.how]; }, can: function (c, G) { const r = rules(G), f = F(); return r || (f && f.outcry || CBZ.presidentPublic && CBZ.presidentPublic.gateOrder ? "" : "There aren't any protesters out there."); }, val: function (c, P, mine) { return mine ? c.how === "shoot" ? -60000 : -3000 : 500; },
    act: function (c, G) { const f = F(), P = CBZ.presidentPublic, r = f && f.outcry ? f.outcry.order(LAND.ix(G.country), c.how) : c.how === "hear" ? P.crowdGive() : P.gateOrder({ shoot: "fire", clear: "push" }[c.how] || c.how); c.line = r && (r.line || r.why) || "It's done."; return !!(r && r.ok !== false); } };
  T.exempt = { law: true, word: function (c) { return "No taxes for " + (c.xt === "self" || c.xt === "who" ? "the company of " + (c.x === "other" ? "the other side" : "whoever asks") : nameOf(c) || "it") + D_(c); }, can: function (c, G) { return rules(G) || (L_() ? "" : "There's no tax office."); }, val: function (c, P, mine) { return mine ? -4500 : 4000; }, act: function (c, G, R, D) { L_().exempt(G.country, c.xt === "self" ? (c.x === "other" ? D.B : D.A).key : c.x || R.key, c.days); return true; } };
  T.contract = { law: true, word: function (c) { return "A government road contract for " + (c.xt === "self" ? "your company" : nameOf(c)); }, can: function (c, G) { return rules(G) || (LAND.money(G.country) < 8000 ? "There's no money for that." : ""); }, val: function (c, P, mine) { return mine ? -6000 : 9000; }, act: function (c, G, R, D) { if (L_()) L_().contract(G.country, c.xt === "self" ? D.A : R, c.x, 10); return true; } };
  // ---- the law, and people
  // (another player: on his own machine, by the law of the place. net/netterms.js)
  const netOf = function (c, D) { const m = /^p:(\d+)$/.exec(c.x || ""); return m ? +m[1] : c.x === "other" && D.B && D.B.net != null ? D.B.net : c.x === "self" && D.A && D.A.net != null ? D.A.net : null; }, law = function (id, what, G) { return !!(CBZ.netTerms && CBZ.netTerms.law && CBZ.netTerms.law(id, what, G.country ? "the ruler of " + LAND.name(G.country) : G.name)); };
  T.pardon = { word: function (c, D) { const b = c.xt === "person" ? nameOf(c) : c.x === "self" ? D.G.you ? "you" : "me" : c.x; return "The charges get dropped" + (c.xt === "person" ? " for " + b : ""); }, can: function (c, G, R) { if (c.xt === "person" || c.x && c.x !== "self" && c.x !== "other") return ""; if (R.you && !(g.wanted > 0) && !g.busted) return "You're not wanted for anything."; return G.cop || G.country || G.governor ? "" : G.you ? "" : G.ped && G.ped.rage ? "" : "I'm not the police."; },
    val: function (c, P, mine, O) { const s = num(g.wanted); return mine ? P.cop ? -(180 + 260 * s * s) : P.country ? -(400 + 700 * s) : -200 : 200 + 500 * s; },
    act: function (c, G, R, D) { const n = netOf(c, D); if (n != null) return law(n, "free", G); if (c.xt === "person" && CBZ.custody && CBZ.custody.pardon) { const r = CBZ.custody.get(nameOf(c)); if (r) { CBZ.custody.pardon(r.id); return true; } } if (R.you || c.x === "self" && !R.net) { if (CBZ.city && CBZ.city.clearWanted) CBZ.city.clearWanted(); g.heat = 0; g.wanted = 0; for (const k of CBZ.cityCops || []) if (k && k.rage) { k.rage = null; k.huntPlayer = 0; } } if (G.ped && G.ped.rage) { G.ped.rage = null; G.ped.state = "idle"; } return true; } };
  T.release = { word: function (c, D) { const x = gone_(c, D); return x ? x.e.n[0] + " is handed over to " + LAND.name(cidOf(x.i)) : (c.xt === "person" ? nameOf(c) : c.x === "him" || c.x === "her" ? "The prisoner" : cap(c.x)) + " goes free"; }, can: function (c, G, R, D) { const x = gone_(c, D); if (x) return R.country === cidOf(x.i) ? "" : "Give him to who? You'd have to talk to whoever runs " + LAND.name(cidOf(x.i)) + "."; const K = CBZ.custody; if (netOf(c, D) != null) return G.country || G.cop ? "" : "You'd have to ask whoever's in charge here."; if (!K) return "Nobody's locked up right now."; const p = body(c, D.A, D.B), r = c.xt === "person" ? K.get(nameOf(c)) || K.get(c.x) : null; return p && (p.restraint || K.jobOf(p)) || r || K.held().length ? "" : "Nobody by that name is locked up."; }, val: function (c, P, mine, O, D) { if (gone_(c, D)) return mine ? -(9000 + LAND.worth(P.country) * 0.25) : 12000; return mine ? -2500 : 4000; },
    act: function (c, G, R, D) { const x = gone_(c, D); if (x) { c.wired = 1; return !!EX().hand(x.i, x.e.k); } const n = netOf(c, D); if (n != null) return law(n, "free", G); const K = CBZ.custody, p = body(c, D.A, D.B); if (p && K.jobOf(p) && K.free(p)) return true; if (p && p.restraint) { p.restraint = null; if (CBZ.verbs && CBZ.verbs.setCuffs) safe(function () { CBZ.verbs.setCuffs(p, false); }); p.state = "idle"; p.controlled = false; return true; } const r = c.xt === "person" ? K.get(nameOf(c)) || K.get(c.x) : K.held()[0]; if (r) K.release(r.id, { how: "released" }); return true; } };
  T.arrest = { word: function (c) { return nameOf(c) + " is arrested"; }, can: function (c, G, R, D) { if (netOf(c, D) != null) return G.cop || G.country ? "" : "You're not a cop here."; return G.cop || G.country || G.you ? body(c, D.A, D.B) || c.xt === "person" ? "" : "Who?" : "I'm not the police."; }, val: function (c, P, mine) { return mine ? P.cop ? -900 : -5000 : 3000; }, act: function (c, G, R, D) { const n = netOf(c, D); if (n != null) return law(n, "arrest", G); const p = body(c, D.A, D.B); if (p && CBZ.custody) { CBZ.custody.take(p, { by: "police", why: "ordered" }); return true; } if (CBZ.sentMen && CBZ.sentMen.send) safe(function () { CBZ.sentMen.send("police", nameOf(c), "detain"); }); return true; } };
  T.kill = { word: function (c) { return nameOf(c) + " dies"; }, can: function (c, G, R, D) { return G.gang || G.member || G.country || G.you ? body(c, D.A, D.B) || c.xt === "person" || c.xt === "gang" ? "" : "Who?" : "I don't do that."; }, val: function (c, P, mine) { return mine ? P.gang ? -5000 : P.member ? -1800 : -16000 : 5000; },
    act: function (c, G, R, D) { const p = body(c, D.A, D.B); if (p && G.ped && !G.you) { const men = G.gang && CBZ.cityGangMuster ? safe(function () { return CBZ.cityGangMuster(CBZ.cityGangById(G.gang), 2, p.pos); }, null) : null, L = men && men.length ? men : [G.ped]; for (const m of L) { m.rage = p; m.state = "fight"; m.controlled = false; m.aggr = 0.95; if (!m.armed) { m.armed = true; m.weapon = "Pistol"; m.ammo = 18; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(m); }); } } return true; } if (CBZ.sentMen && CBZ.sentMen.send && G.country) safe(function () { CBZ.sentMen.send("cia", nameOf(c), "kill"); }); return true; } };
  T.spare = { word: function (c, D) { return "Hands off " + (c.x === "self" ? "the other side and what is theirs" : c.x === "other" ? "you" : nameOf(c)) + D_(c); }, can: function () { return ""; }, val: function (c, P, mine) { return mine ? P.gang ? -1500 : P.cop ? -1200 : P.country ? -3000 : -100 : 1500; },
    act: function (c, G, R, D) { const id = G.gang && G.gang !== "player" ? G.gang : G.member && !G.mine ? G.member : null; if (id && (R.you || c.x === "self")) { const E = CBZ.cityGangById(id); if (E) E.provoke = 0; if (CBZ.cityGangTruce) CBZ.cityGangTruce(id, "player", c.days || 0); else if (CBZ.cityGangSetPlayerFriendly) CBZ.cityGangSetPlayerFriendly(id, true); } if ((G.cop || G.country) && L_() && L_().blind) L_().blind(G.country || (R.ped && placeOf(R.ped)), R.gang || R.key, c.days || 7); if (G.ped && G.ped.rage) { G.ped.rage = null; G.ped.state = "idle"; } return true; } };
  function placeOf(p) { const q = Q(); if (!q || !p.pos) return "republic"; const i = q.at(p.pos.x, p.pos.z); return i >= 0 ? q.id(i) : "republic"; }
  // ---- armies and the ones they put into houses (city/generals.js, city/exile.js)
  const cidOf = function (i) { const q = Q(); return q ? q.id(i) : LAND.mine() || "republic"; }, tagOf = function (P) { return P.you ? GN().self() : P.net != null && CBZ.netNation ? "net:" + CBZ.netNation.tag(P.net) : null; };
  // somebody who ruled once, and is the guest of the one who is spoken to
  function gone_(c, D) { const X = EX(); if (!X || c.xt !== "person" && !/^(?:him|her)$/.test(c.x || "") || !D.G.country) return null; const k = LAND.ix(D.G.country); if (c.xt === "person") { const q = X.find(c.x) || X.find(nameOf(c)); return q && q.e.st === "abroad" && q.e.k === k ? q : null; } const m = D.R.country ? LAND.ix(D.R.country) : -1, e = m >= 0 ? X.row(m) : null; return e && e.st === "abroad" && e.k === k ? { i: m, e: e } : null; }
  // who is to sit there again, and where: { i, e: the one who was put out, me: it is a player }
  function again(c, D) {
    const X = EX(); if (!X) return null; const l = c.l ? LAND.ix(c.l) : -1; if (c.x === "self" || c.x === "other") { const P = c.x === "self" ? D.A : D.B; if (P !== D.R && P !== D.G) return null; const who = P.general != null || P.country && !P.you ? D.A : P; if (who.exile != null) return { i: who.exile, e: X.row(who.exile) }; const tg = who.net != null ? tagOf(who) : null, L = who.you ? X.mine() : tg && Q() ? Array.from({ length: Q().N }, function (_, k) { return k; }).filter(function (k) { return (X.own(k) || {}).you === tg; }) : []; const i = l >= 0 ? L.indexOf(l) >= 0 ? l : -1 : D.G.general != null && L.indexOf(D.G.general) >= 0 ? D.G.general : L.length ? L[0] : -1; return i >= 0 ? { i: i, e: X.own(i), me: who } : { i: -1, me: who }; }
    if (c.xt === "person") { const q = X.find(c.x) || X.find(nameOf(c)); return q || null; } const i = l >= 0 ? l : D.G.general != null ? D.G.general : D.G.country ? LAND.ix(D.G.country) : D.R.country ? LAND.ix(D.R.country) : -1, e = i >= 0 ? X.row(i) : null; return e ? { i: i, e: e } : null;
  }
  const busy = function () { const f = F(), X = EX(); return !!(f && f.rising && f.rising.now || X && X.state().S); };
  T.restore = { word: function (c, D) { const x = again(c, D), n = x && x.me ? x.me.you ? "You are" : x.me.name + " is" : x ? x.e.n[0] + " is" : cap(nameOf(c)) + " is"; return n + " back in the house" + (x && x.i >= 0 ? " in " + LAND.name(cidOf(x.i)) : ""); },
    can: function (c, G, R, D) { const X = EX(), x = again(c, D); if (!X || !x) return "Who?"; if (x.i < 0) return "That job was never " + (x.me.you ? "yours" : "theirs") + "."; if (!x.me && !X.alive(x.i)) return "He's dead. Nobody can fix that."; if (G.you && G.country === cidOf(x.i)) return ""; if (G.general != null) return G.general !== x.i ? "That's not my army." : GN().lame(x.i) ? "I only just got this job." : busy() ? "Not tonight. There's already fighting over there." : ""; if (!G.country) return G.you ? "You can't give that job back." : "I don't have an army."; if (G.country === cidOf(x.i)) return "That's my job you're talking about."; if (LAND.war(G.country)) return "I've got my own war to deal with."; return busy() ? "Not tonight. There's already fighting over there." : ""; },
    val: function (c, P, mine, O, D) { const x = again(c, D); if (!mine) return 6000; if (!x || x.i < 0) return -20000; if (P.general != null) return x.e && x.e.l >= 58 ? -1500 : -GN().price(x.i) * (0.5 + GN().loyal(x.i) / 60); const r = LAND.power(cidOf(x.i)) / Math.max(1, LAND.power(P.country)); return -(5000 + 11000 * Math.min(3, r)) * (x.e && x.e.k === LAND.ix(P.country) ? 0.3 : 1); },
    act: function (c, G, R, D) { const X = EX(), x = again(c, D); if (!x || x.i < 0) return false; if (G.you && G.country === cidOf(x.i) && x.me) return !!CBZ.takeover.claim(x.i, tagOf(x.me), { force: true, why: "gave", name: x.me.name }).ok; if (G.you && G.country === cidOf(x.i)) return !!X.back(x.i, x.e && x.e.k != null && x.e.st === "abroad" ? String(x.e.k) : "word"); const to = x.me ? tagOf(x.me) : null; if (G.general != null) { if (to) GN().win(x.i, to); const r = to ? GN().rise(x.i, to) : { ok: X.siege(x.i, "army", {}), line: "Tell him to get ready. We're going." }; c.line = r.line; return !!r.ok; } c.line = pick(["They're leaving tonight. Meet them at the gate.", "You'll have them by tonight. Stay behind them and keep your head down."], D.B); return !!X.order(LAND.ix(G.country), x.i, to); } };
  function coupAt(c, D) { if (c.x && (c.xt === "country" || c.xt === "land")) return LAND.ix(c.x); const m = /^(?:ruler|ex):(\d+)$/.exec(c.x || ""); if (m) return +m[1]; return D.G.general != null ? D.G.general : D.R.general != null ? D.R.general : -1; }
  T.coup = { word: function (c, D) { const i = coupAt(c, D); return "The house in " + (i >= 0 ? LAND.name(cidOf(i)) : "that country") + " changes hands"; },
    can: function (c, G, R, D) { const i = coupAt(c, D), f = F(); if (i < 0) return "Where?"; const id = cidOf(i); if (R.country === id) return R.you ? "You're already in charge there." : "I'm already in charge there."; if (G.you) return "You do it first, and then we'll talk."; if (busy()) return "Not tonight. There's already fighting over there."; if (G.general != null) return G.general !== i ? "That's not my army." : GN().lame(i) ? "I only just got this job." : ""; if (G.country) return G.country === id ? "You want me to overthrow myself?" : i && f && f.arms ? "" : "Not Juniper. Nobody gets out of there alive."; return G.gang ? i && f && f.rising ? "" : "I run a few blocks, not an army." : "I don't have an army."; },
    val: function (c, P, mine, O, D) { const i = coupAt(c, D); if (!mine) return 8000; if (P.general != null) return O && GN().ours(i, tagOf(O)) ? -500 : -(4000 + GN().price(i) * 1.5 * (0.35 + GN().loyal(i) / 55)); return P.country ? -(13000 + LAND.likes(P.country, cidOf(i)) * 220) : -9000; },
    act: function (c, G, R, D) { const i = coupAt(c, D), f = F(), id = cidOf(i); if (G.general != null) { const to = tagOf(R); if (to) GN().win(i, to); const r = GN().rise(i, to); c.line = r.line; return !!r.ok; } if (G.country) { f.arms.give("opp:" + i, { rifles: 8, ammo: 10, rockets: 1 }); if (hash(i, day(), 0x7f1) < 0.35) { LAND.sour(id, G.country, -30); setTimeout(function () { wire("Rifles with " + LAND.name(G.country) + "'s stamp have been found in " + LAND.name(id) + "."); }, 60000); } CBZ.takeover.coup(i, { by: "opp", men: 5 }); c.line = "There are people over there who'll fight. They just needed guns, and I sent them some."; return true; } CBZ.takeover.coup(i, { by: "player", men: 7 }); c.line = "I know some guys who'd love to do that. Watch the news."; return true; } };
  // an army that stands with somebody. (Anybody else's support is for an election)
  const armyOf = function (G) { return G.general != null && GN() ? G.general : -1; };
  T.support = { word: function (c, D) { const a = armyOf(D.G); return a >= 0 ? "The army of " + LAND.name(cidOf(a)) + " stands behind " + (D.R.you ? "you" : D.R.name) : "Support in the election for " + (c.x === "self" ? "whoever asks" : c.x === "other" ? "the other side" : nameOf(c)); }, can: function (c, G, R) { const a = armyOf(G); if (a >= 0) return GN().lame(a) ? "I only just got this job." : R.you && GN().ours(a) ? "I already told you I'd support you." : ""; return R.you && !(CBZ.running && CBZ.running.now && CBZ.running.now()) ? "You're not running for anything." : ""; }, val: function (c, P, mine, O) { if (mine && armyOf(P) >= 0) return -(2000 + GN().price(P.general) * (0.2 + GN().loyal(P.general) / 45)); return mine ? -(P.country ? 5000 : P.gang ? 2500 : 120) : 1500; },
    act: function (c, G, R) { const a = armyOf(G); if (a >= 0) { const to = tagOf(R); return !!(to && GN().win(a, to)); } if (R.you && CBZ.running) CBZ.running.boost(G.country ? 12 : G.gang ? 6 : 2, (G.name || "Somebody") + " stands with you.", "back:" + G.key); else if (G.you && L_() && L_().back) L_().back(R.country, R.name); return true; } };
  T.resign = { word: function (c, D) { if (D.G.exile != null) return D.G.name + " gives up " + LAND.name(cidOf(D.G.exile)); return (D.G.you ? "You step" : D.G.name + " steps") + " down"; }, can: function (c, G) { const r = CBZ.running && CBZ.running.now ? CBZ.running.now() : null; return G.exile != null || G.country || G.governor || r && (r.rivalName === G.name || G.you) ? "" : "From what?"; }, val: function (c, P, mine) { return mine ? P.exile != null ? -22000 : P.rules ? -(60000 + LAND.worth(P.country)) : -9000 : 9000; },
    act: function (c, G, R) { if (G.exile != null) return !!(EX() && EX().drop(G.exile)); const f = F(), r = CBZ.running && CBZ.running.now ? CBZ.running.now() : null; if (r && r.rivalName === G.name && !G.rules) { if (r.kind === "town") f.chair.win && CBZ.running.boost(40, G.name + " is out of the race.", "out"); else if (CBZ.elections && CBZ.elections.strike) CBZ.elections.strike(r.id, r.rivalSid); return true; } if (G.you && G.country && f && LAND.ix(G.country) > 0) { f.chair.lose(LAND.ix(G.country), "quit"); return true; } if (!G.you && G.country && f && LAND.ix(G.country) > 0) { if (CBZ.takeover && CBZ.takeover.vacate) CBZ.takeover.vacate(G.country, "resigned"); else f.rulerDead.fall && f.chair.win && R.you && f.chair.win(LAND.ix(G.country), "given"); return true; } if (CBZ.presidency && CBZ.presidency.oust && G.country) safe(function () { CBZ.presidency.oust({ how: "resigned", title: G.you ? "YOU HAVE RESIGNED" : null, line: "It's done. I signed it, and nobody saw me." }); }); return true; } };
  T.title = { word: function (c, D) { return (c.x === "self" ? D.R.you ? "You are" : D.R.name + " is" : c.x === "other" ? D.R.you ? "You are" : D.R.name + " is" : cap(c.x) + " is") + " called " + c.w; }, can: function (c, G) { return CBZ.givenTitle ? "" : "Not today."; }, val: function (c, P, mine) { const big = /president|general|minister|king|queen|boss|chief|captain|governor|mayor/i.test(c.w); return mine ? -(big ? 1500 : 150) : big ? 1600 : 300; }, act: function (c, G, R) { const to = R.net != null ? R.net : R.you ? "me" : R.ped; if (to != null && CBZ.givenTitle) CBZ.givenTitle.set(to, c.w, { by: G.name }); return true; } };
  T.join = { word: function (c, D) { return (D.G.you ? "You come" : D.G.name + " comes") + " along" + D_(c); }, can: function (c, G) { return G.country ? "I've got a country to run." : G.cop ? "I've got a job." : G.ped ? "" : "I'm not there right now."; }, val: function (c, P, mine) { return mine ? -(P.ped && P.ped.job && P.ped.job !== "none" ? 260 : 120) : 300; }, act: function (c, G, R) { if (R.you && G.ped) { if (!safe(function () { return CBZ.cityRecruit(G.ped); }, false) && CBZ.followerOrder) safe(function () { CBZ.followerOrder(G.ped, "come"); }); } return true; } };
  T.leave = { word: function (c, D) { return (D.G.you ? "You leave" : D.G.name + " leaves") + (c.x ? " " + nameOf(c) : ""); }, can: function (c, G) { return G.country && !c.x ? "This is my town. I'm staying." : ""; }, val: function (c, P, mine) { return mine ? -150 : 200; }, act: function (c, G) { if (G.ped && !G.you && CBZ.leave && CBZ.leave.go) { G.ped.rage = null; safe(function () { CBZ.leave.go(G.ped, { tag: "terms" }); }); } return true; } };
  T.cut = { word: function (c, D) { return c.pct + "% of what " + (D.G.you ? "you make" : D.G.name + " makes") + (c.every > 1 ? E_(c) : ""); }, can: function (c, G) { return G.you || G.gang || G.member || G.country || G.net ? "" : "Of what?"; }, val: function (c, P, mine) { const v = c.pct * (P.country ? 900 : 60); return mine ? -v : v; }, act: function (c, G, R) { if (G.member && G.mine && CBZ.cityGangCut) CBZ.cityGangCut(G.ped, 100 - c.pct); return true; } };
  // ---- what one has on him
  T.gun = { own: true, word: function (c, D) { return D.G.you ? "Your " + (heldGun() || c.w) : D.G.name + "'s " + (D.G.ped && D.G.ped.weapon || c.w); }, can: function (c, G) { return G.you ? heldGun() ? "" : "You're not holding a gun." : G.net ? "" : G.ped && G.ped.armed && G.ped.weapon ? "" : "I don't have a gun on me."; }, val: function (c, P, mine, O) { const v = gunWorth(mine ? P : O); return mine ? -v * 1.3 : v * 0.8; },
    act: function (c, G, R) { const w = G.you ? heldGun() : G.net ? c.w : G.ped && G.ped.weapon; if (!w) return false; c.w = w;
      if (G.you) { const id = CBZ.currentWeaponId || CBZ.weaponInventory && CBZ.weaponInventory[0]; if (R.ped && !R.net && CBZ.cityHandGun) return !!safe(function () { return CBZ.cityHandGun(R.ped, id); }, false); if (!CBZ.lockWeapon || !CBZ.lockWeapon(id)) return false; }
      else if (G.ped && !G.net) { G.ped.armed = false; G.ped.weapon = null; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(G.ped); }); }
      if (R.you) { if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(w); } else if (R.ped && !R.net && CBZ.cityGiveGunToNpc) safe(function () { CBZ.cityGiveGunToNpc(R.ped, w); }); return true; } };
  function heldGun() { if (CBZ.cityHasGun && !CBZ.cityHasGun() && !(CBZ.weaponInventory && CBZ.weaponInventory.length)) return ""; return (CBZ.cityCurrentWeaponName && CBZ.cityCurrentWeaponName()) || ""; }
  function gunWorth(P) { const w = P.you ? heldGun() : P.ped && P.ped.weapon, v = CBZ.cityEcon && CBZ.cityEcon.buyPrice ? safe(function () { return CBZ.cityEcon.buyPrice(w); }, 0) : 0; return num(v) || 600; }
  // (the one he sits in; else the nearest that is his: yours are the ones you own, his the one he came out of or keeps by his door)
  const carOf = function (P, c) { const me = P.ped && P.ped.pos, p = CBZ.player; if (P.you && p && p.driving && p._vehicle) return p._vehicle; if (P.ped && !P.you && P.ped.vehicle && !P.ped.vehicle.dead && P.ped.vehicle.pos) return P.ped.vehicle; let b = null, bd = 30; if (me) for (const k of CBZ.cityCars || []) { if (!k || k.dead || !k.pos || !k.group && !k.pos) continue; const own = P.you ? k.owned || k.stolen && k._playerLeft : k.ownerPed === P.ped || k._owner === P.ped || k.driver === P.ped || k._chopHis && k._chopHis.boss === P.ped; if (!own) continue; const d = Math.hypot(k.pos.x - me.x, k.pos.z - me.z); if (d < bd) { bd = d; b = k; } } return b; };
  const carWorth = function (k) { return max(500, num(k && (k.value || k.model && k.model.value)) || 3000); };
  T.car = { own: true, word: function (c, D) { const k = carOf(D.G, c), n = k && (k.name || k.model && k.model.name) || c.w; return D.G.you ? "Your " + n : D.G.name + "'s " + n; }, can: function (c, G) { return G.net || carOf(G, c) ? "" : G.you ? "You have no " + c.w + " here." : "I have no " + c.w + " here."; }, val: function (c, P, mine, O) { const v = carWorth(carOf(mine ? P : O, c)); return mine ? -v * 1.25 : v * 0.8; },
    act: function (c, G, R) { const k = carOf(G, c); if (!k) return !!G.net; k.owned = false; k._owner = null; k._persist = true; k.ai = false; if (R.you) { k.stolen = false; k.owned = true; } else if (R.ped && !R.net) k._owner = R.ped; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true; } };
  // (the deed of the house one stands in or means: city/zillow.js keeps them)
  const Z_ = function () { return CBZ.cityZillow; };
  T.house = { own: true, word: function (c, D) { return D.G.you ? "Your " + c.w : D.G.name + "'s " + c.w; }, can: function (c, G) { const l = lotOf(G, c), z = Z_(); if (/block|turf|territory/.test(c.w)) return !(gangs(c, G, G) || G.gang) ? "Only a gang can give that away." : l ? "" : "Which block? Go stand on it and tell me."; if (!l || !z) return G.you ? "Go stand in the house you want to sell." : "I own no " + c.w + "."; return !G.you || z.ownsLot(l) ? "" : "That's not yours."; }, val: function (c, P, mine, O) { const l = lotOf(mine ? P : O, c), z = Z_(), r = l && z && z.listings() ? z.listings().find(function (q) { return q.lot === l; }) : null, v = r ? num(z.buyPriceOf(r)) || num(r.value) : 0; return mine ? -(v || 60000) * 1.25 : (v || 60000) * 0.75; },
    act: function (c, G, R) { const l = lotOf(G, c), z = Z_(); const crew = G.gang || (G.member && !G.mine ? G.member : null); if (/block|turf|territory/.test(c.w)) return !!(l && CBZ.cityGangGive && CBZ.cityGangGive(crew || "player", l, R.gang || "player")); if (crew && crew !== "player" && l && l._gang === crew && CBZ.cityGangGive) return CBZ.cityGangGive(crew, "house", R.gang || "player"); if (!l || !z || !z.deed) return false; return z.deed(l, !!R.you); } };
  function lotOf(P, c) { const p = P.ped && P.ped.pos; if (!p) return null; if (/block|turf|territory/.test(c.w)) { const A = CBZ.city && CBZ.city.arena; let b = null, bd = 60; for (const l of A && A.lots || []) { const d = Math.hypot(l.cx - p.x, l.cz - p.z); if (d < bd) { bd = d; b = l; } } return b; } const M = CBZ.gangMansion && P.gang && P.gang !== "player" && /house|home|mansion/.test(c.w) ? CBZ.gangMansion.of(P.gang) : null; if (M && M.lot) return M.lot; if (P.ped._digs && !P.you) return P.ped._digs; return CBZ.cityNav && CBZ.cityNav.indoorLotAt ? safe(function () { return CBZ.cityNav.indoorLotAt(p.x, p.z); }) : null; }
  const symOf = function (x) { const L = CBZ.corps && CBZ.corps.COMPANIES || [], c = L.find(function (q) { return q.id === x; }); if (c) return c.sym; const b = { kotori: "KAI", bison: "VLT", voltra: "VLT", adler: "VLT", falcone: "VLT" }[x]; return b || null; };
  T.stake = { own: true, word: function (c, D) { return c.buy ? $(c.n) + " into " + nameOf(c) : c.pct ? c.pct + "% of " + nameOf(c) : (c.n || 1) + " shares of " + nameOf(c); }, can: function (c, G) { const s = symOf(c.x), S = CBZ.stocks; if (!s || !S) return "That's not for sale."; if (c.buy) return G.you && num(g.cash) < c.n ? "You don't have " + $(c.n) + "." : ""; return G.you ? num(S.position(s).qty) >= sharesOf(c) ? "" : "You don't have that many shares." : ""; }, val: function (c, P, mine) { const S = CBZ.stocks, v = c.buy ? c.n : sharesOf(c) * num(S && S.get(symOf(c.x)) && S.get(symOf(c.x)).price); return c.buy ? mine ? -c.n * 0.4 : c.n * 0.3 : mine ? -v : v; },
    act: function (c, G, R) { const s = symOf(c.x), S = CBZ.stocks; if (c.buy) { if (G.you) S.buy(s, max(1, Math.floor(c.n / max(1, S.get(s).price)))); return true; } const n = sharesOf(c); if (G.you) S.sell(s, n); if (R.you) S.grant(s, n); return true; } };
  function sharesOf(c) { return c.pct ? max(1, round(c.pct * 40)) : num(c.n) || 1; }

  // ================================================================ on paper
  const sideOf = function (c, A, B) { return c.by === "b" ? [B, A] : [A, B]; };
  const ctx = function (c, A, B) { const s = sideOf(c, A, B); return { A: A, B: B, G: s[0], R: s[1] }; };
  function read(text, A, B) { LASTN = names(A, B); const r = CBZ.termsRead(text, { names: LASTN }), army = B && (B.general != null || B.country); r.c = r.c.map(function (q) { return q.k === "coup" && q.soft && !army ? { k: "house", by: q.by === "b" ? "a" : q.by, x: "mine", xt: "own", w: "house" } : B && B.exile != null && q.k === "house" ? { k: "restore", by: "a", x: "other", xt: "who" } : q; }); r.c = r.c.filter(function (q) { if (q.xt !== "you") return true; if (B && B.country) { q.x = B.country; q.xt = "country"; return true; } if (B && B.gang) { q.x = B.gang; q.xt = "gang"; return true; } return false; }); return r; }
  // what each side does, in the reader's own words: "3 jets", "$50,000 a day for 10 days"
  function words(c, A, B) { const o = { gives: [], takes: [], both: [] }; for (const q of c) { const t = T[q.k]; if (!t) continue; const w = cap(safe(function () { return t.word(q, ctx(q, A, B)); }, q.k)); (q.by === "ab" || t.mutual ? o.both : q.by === "a" ? o.gives : o.takes).push(w); } return o; }
  function why(c, A, B) { for (const q of c) { const t = T[q.k]; if (!t) continue; const D = ctx(q, A, B), w = safe(function () { return t.can(q, D.G, D.R, D); }, "") || ""; if (w) return { c: q, who: D.G, line: w }; } return null; }

  // ================================================================ the other one's mind
  const honest = function (P) { return P.cop && !P.dirty && hash(key(P.name), 3, 0x7e1) < 0.3; };
  const vain = function (P) { return 0.6 + hash(key(P.name), 5, 0x7e2) * 0.9; };
  function feels(B, A) {                                            // -100..100, what B thinks of A
    if (B.general != null && GN()) return A.you || A.net != null ? GN().regard(B.general) : 0; if (B.exile != null && A.country && A.country === cidOf(B.exile)) return -70;
    if (A.country && B.country) return LAND.likes(B.country, A.country); const f = F(); if (B.country && A.you && f && f.regard) return num(safe(function () { return f.regard(LAND.ix(B.country)).points; }, 0));
    const p = B.ped; if (p && A.you) { if (p.relPlayer != null) return max(-100, min(100, num(p.relPlayer))); if (B.gang && CBZ.cityGangStanding) return num(CBZ.cityGangStanding(B.gang)); } return 0;
  }
  function fear(B, A, threat) {
    if (!threat) return 0; if (threat.k === "war") { if (!A.country || !B.country) return 0; const r = LAND.power(A.country) / LAND.power(B.country); return r > 1 ? min(90000, (r - 1) * 26000 * (0.6 + 0.8 * hash(key(B.name), day(), 0x7e3))) : 0; }
    const p = B.ped, gun = A.you && CBZ.cityHasGun ? !!safe(function () { return CBZ.cityHasGun(); }) : false, c = p ? num(p.aggr) : 0.6; if (B.cop) return threat.k === "kill" ? 0 : 600; return max(0, (gun ? 5200 : 700) * (1.15 - c) * (B.country ? 0.8 : 1));
  }
  const NO = { land: ["I'm not giving you any towns.", "My dad's buried there. No."], resign: ["The army put me here, and I'm not leaving.", "I'm not quitting. You'll have to drag me out."], war: ["I'm not sending people's kids off to die for that.", "That's not our war."], joinwar: ["I'm not sending our kids into that."], kill: ["I'm going to pretend you didn't say that.", "You'll have to find somebody else for that."], ally: ["I don't trust you enough for that yet."], peace: ["Why would I stop now? We're winning.", "You started this."], planes: ["I need all of those planes."], troops: ["I can't spare anybody."], money: ["For that? No way.", "How much money do you think I have?"], tariff: ["A lot of our stores buy from them. I can't do that."], release: ["He's staying in jail."], join: ["I've got my own life, you know."], gun: ["I'm keeping my gun."], car: ["I need my car."], support: ["Come back when more people are supporting you."], coup: ["I'm not going to betray my country for you.", "If you say that again, I'll have you arrested."], restore: ["I can't. People are going hungry here as it is.", "I feel bad for you, but I can't help."] };
  const YES = { peace: ["Okay. Let's end this.", "So it's over. Good."], pardon: ["I never saw you. Go.", "Go. Quickly."], ally: ["Okay. If they come after you, we'll help."], money: ["Okay, that works.", "Good. We've got a deal."], title: ["I like the sound of that."], support: ["You've got my word."], restore: ["Okay. We're going to get you home."], coup: ["You'll know when it happens."], any: ["Deal.", "Good. Done.", "We've got a deal.", "All right. Shake on it."] };
  const pick = function (L, P) { return L[Math.floor(hash(key(P.name), day() + L.length, 0x7e4) * L.length) % L.length]; };
  // WHAT HE OWES YOU: a gift is remembered to the dollar and pays for the next thing you ask of him. (Money for somebody's campaign is one)
  const owes = function (A, B, set) { const K = book(), f = K.fav || (K.fav = {}), k = B.key + "<" + A.key; if (set != null) { if (set > 0) f[k] = round(set); else delete f[k]; } return num(f[k]); };
  function judge(c, A, B, threat) {
    const mine = c.filter(function (q) { return q.by === "b" || q.by === "ab"; }), corrupt = B.cop && c.some(function (q) { return q.by === "a" && (q.k === "money" || q.k === "gun" || q.k === "car"); }) && mine.length;
    if (corrupt && honest(B)) return { yes: false, honest: true, line: "Are you trying to bribe me? Put your hands where I can see them." };
    let v = 0, worst = null, wv = 0; for (const q of c) { const t = T[q.k]; if (!t || !t.val) continue; const m = q.by === "b" || (q.by === "ab" && false); let x = num(safe(function () { return t.val(q, B, m, A, ctx(q, A, B)); }, 0)); if (q.k === "title" && !m) x *= vain(B); v += x; if (x < wv) { wv = x; worst = q; } }
    const like = feels(B, A), scale = B.country || B.general != null ? 60 : B.gang ? 25 : 4, f = fear(B, A, threat), bare = v + like * scale, owe = mine.length ? owes(A, B) : 0; v = bare + f + owe * 0.9; if (like < -45 && !f && !(B.country && LAND.foe(B.country) === A.country)) v -= B.country ? 9000 : 400;
    if (!mine.length) return v > -2000 || !c.length ? { yes: true, line: c.some(function (q) { return q.k === "money"; }) ? pick(["For me? Thank you.", "What's this for? Actually, don't tell me."], B) : pick(YES.any, B), v: v } : { yes: false, line: "I don't want anything from you.", v: v };
    if (v >= 0) { const k = (mine[0] || {}).k; const used = owe && bare < 0 ? min(owe, -bare / 0.9) : 0; return { yes: true, used: used, line: used > 0 ? pick(["I haven't forgotten what you did for me.", "I owe you one."], B) : f > 0 && v - f < 0 ? pick(["Okay! Okay!", "Take it! Just go!"], B) : pick(YES[k] || YES.any, B), v: v, scared: f > 0 && v - f < 0 }; }
    // short of it: so much on top, if that is a sum a man like this one could have
    const more = nice(-v * 1.12), can = A.net ? 1e9 : max(num(A.you ? g.cash : 0), A.country ? LAND.money(A.country) : 0), had = c.reduce(function (s, q) { return s + (q.by === "a" && q.k === "money" ? num(q.n) : 0); }, 0);
    if (worst && !/^(?:resign|land)$/.test(worst.k) || worst && worst.k === "land" && -v < can * 1.4) if ((more <= max(can * 1.05, had * 3, 300) || B.general != null) && more < (B.country || B.general != null ? 4e5 : 6e4) && like > -60) return { yes: false, more: more, line: had ? pick(["Make it " + $(more + had) + ".", $(more + had) + ". Then yes."], B) : pick([$(more) + ", and we've got a deal.", "For " + $(more) + ", maybe."], B), v: v };
    return { yes: false, line: pick(worst && NO[worst.k] || ["No.", "I don't think so.", "What do I get for that?"], B), v: v };
  }

  // ================================================================ done
  const LASTS = /^(?:peace|ally|trade|spare|support|tariff|exempt|cut|join)$/;
  function book() { const w = CBZ.cityWorldEnsure ? safe(function () { return CBZ.cityWorldEnsure(); }) : g.cityWorld; return w ? w.terms || (w.terms = { n: 0, L: [], day: day() }) : { n: 0, L: [], day: day() }; }
  function run(c, A, B, o) {
    o = o || {}; const no = o.force ? null : why(c, A, B); if (no) return { ok: false, line: no.line, who: no.who };
    // (money first: a yes that was not paid for is no yes)
    const L = c.slice().sort(function (a, b) { return (a.k === "money" ? 0 : 1) - (b.k === "money" ? 0 : 1); }), done = [];
    for (const q of L) { const t = T[q.k]; if (!t) continue; if (o.only && !o.only(q, t)) continue; const D = ctx(q, A, B); let r = false; try { r = t.act(q, D.G, D.R, D); } catch (e) { console.error("[terms] " + q.k, e); } if (r !== false) done.push(q); }
    if (o.quiet) return { ok: true, done: done };
    const K = book(), stand = c.filter(function (q) { return q.every || q.lend || q.days || LASTS.test(q.k); });
    if (stand.length) { const e = { id: ++K.n, day: day(), a: A.key, b: B.key, an: A.name, bn: B.name, ac: A.country || null, bc: B.country || null, ag: A.gang || null, bg: B.gang || null, c: stand, last: day() }; K.L.push(e); if (K.L.length > 40) K.L.shift(); }
    if (A.you && B.ped && !B.country && B.ped.relPlayer != null) B.ped.relPlayer = min(100, B.ped.relPlayer + 6); if (A.country && B.country) LAND.sour(A.country, B.country, 6);
    news(c, A, B); save(); if (CBZ.presidency && CBZ.presidency.emit) safe(function () { CBZ.presidency.emit("deal", { c: c, a: A.key, b: B.key, an: A.name, bn: B.name }); }); return { ok: true, done: done };
  }
  // what the country reads of it: only what countries do, and what was done in the open
  function news(c, A, B) {
    if (!A.country && !B.country || A.general != null || B.general != null || c.some(function (q) { return /^(?:coup|restore)$/.test(q.k); })) return; const a = A.country ? LAND.name(A.country) : A.you ? A.name : "", b = B.country ? LAND.name(B.country) : B.name; if (!a || !b || a === b) return; const open = c.filter(function (q) { return !q.wired && !/^(?:cut|spare|pardon|kill|title|gun|car|stake)$/.test(q.k); }); if (!open.length || !open.some(function (q) { return q.k !== "money" || q.x === "treasury"; })) return;
    const say = function (q) { const D = ctx(q, A, B), v = safe(function () { return T[q.k].word(q, { A: A, B: B, G: { name: D.G === A ? a : b, country: D.G.country }, R: { name: D.R === A ? a : b, country: D.R.country } }); }, "") || ""; return LASTN.some(function (o) { return v.indexOf(o.n) === 0; }) ? v : v.charAt(0).toLowerCase() + v.slice(1); }, L = open.filter(function (q) { return !(q.k === "peace" || q.k === "ally" || q.k === "trade" || q.k === "war" || q.k === "joinwar" || q.k === "land"); }), g1 = L.filter(function (q) { return q.by === "a"; }).map(say), g2 = L.filter(function (q) { return q.by !== "a"; }).map(say);
    const S = []; if (g1.length) S.push(a + " gives " + b + ": " + g1.join(", ") + "."); if (g2.length) S.push(b + " gives " + a + ": " + g2.join(", ") + "."); if (S.length) wire(S.join(" "));
  }
  // a ruler alone, or somebody who tells his own people: what is written on his own
  function decree(c, A) {
    const L = c.filter(function (q) { return T[q.k] && (T[q.k].law || /^(?:war|land|title|pardon|release|arrest|regime|crowd|restore)$/.test(q.k)); }); if (!L.length) return { ok: false, line: "You can't order any of that." };
    const me = L.map(function (q) { return Object.assign({}, q, { by: "a" }); }), no = why(me, A, A); if (no) return { ok: false, line: no.line };
    const f = F(), i = LAND.ix(A.country); if (f && f.state && i > 0 && !f.state.decree(i) && me.some(function (q) { return T[q.k].law; })) { const v = f.state.ask(i, "law:" + me.map(function (q) { return q.k + (q.x || ""); }).join("+"), 0.55); if (!v.ok) return { ok: false, line: v.line }; }
    const r = run(me, A, A, { quiet: true }), one = me.length === 1 && me[0].line; if (one && !r.done.length) return { ok: false, line: one }; if (one) { save(); return { ok: true, c: me, line: one }; } if (r.ok) { wire(LAND.name(A.country) + ": " + me.map(function (q) { return T[q.k].word(q, ctx(q, A, A)); }).join(". ") + "."); save(); } return { ok: r.ok, c: me, line: r.ok ? "It's done." : r.line };
  }

  // ================================================================ said across the table
  function say(text, A, B) {
    const r = read(text, A, B); if (!r.c.length) return { ok: false, none: true, line: "", rest: r.rest, threat: r.threat, c: [] };
    return put(r.c, A, B, r.threat);
  }
  function put(c, A, B, threat) {
    const mineNo = why(c.filter(function (q) { return q.by === "a"; }), A, B); if (mineNo) return { ok: false, c: c, own: true, line: mineNo.line };
    const his = why(c.filter(function (q) { return q.by !== "a"; }), A, B); if (his) return { ok: false, c: c, line: his.line, cannot: true };
    if (B.net != null) return { ok: false, c: c, wait: true, line: "" };
    // (a war is told, not asked)
    if (c.length && c.every(function (q) { return q.k === "war" && q.by === "a" && (q.x === B.country || q.x === B.gang); })) { const d = run(c, A, B); return { ok: d.ok, c: c, line: d.ok ? pick(["Okay, if that's what you want.", "You're going to regret this war."], B) : d.line }; }
    const j = judge(c, A, B, threat); if (!j.yes && B.general != null && !j.more && GN() && c.some(function (q) { return q.by === "b" && /^(?:support|coup|restore)$/.test(q.k); })) GN().refused(B.general); if (!j.yes) return { ok: false, c: c, line: j.line, more: j.more || 0, honest: j.honest, v: j.v };
    const d = run(c, A, B); if (!d.ok) return { ok: false, c: c, line: d.line }; const said = (d.done || []).find(function (q) { return q.line; }), gift = c.every(function (q) { return q.by === "a"; }) ? c.reduce(function (s, q) { return s + (q.k === "money" ? num(q.n) : q.k === "arms" || q.k === "gun" || q.k === "planes" ? max(0, -num(safe(function () { return T[q.k].val(q, A, true, B, ctx(q, A, B)); }, 0))) * 0.7 : 0); }, 0) : 0; if (gift || j.used) { owes(A, B, owes(A, B) + gift - num(j.used)); save(); } if (j.scared && B.ped && B.ped.relPlayer != null) B.ped.relPlayer = max(-100, B.ped.relPlayer - 30);
    if (gift && B.general != null && GN()) GN().gift(B.general, gift); return { ok: true, c: c, line: said ? said.line : j.line, done: d.done };
  }
  // he wants so much on top: the same paper with that on it
  function top(c, n) { const L = c.map(function (q) { return Object.assign({}, q); }), m = L.find(function (q) { return q.by === "a" && q.k === "money" && !q.every; }); if (m) m.n = num(m.n) + n; else L.push({ k: "money", by: "a", n: n }); return L; }

  // ================================================================ every morning
  const party = function (k, cId, nm) { if (/^p:/.test(k)) { const y = you(); if (y.key === k || k === "p:me") return y; const q = player(k.slice(2)) || player(+k.slice(2)); return q || null; } if (cId) return country(cId); return null; };
  function morning() {
    const K = book(), d = day(); if (K.day === d) return; K.day = d; const keep = [];
    for (const e of K.L) {
      const A = party(e.a, e.ac), B = party(e.b, e.bc); let live = false, broke = null;
      for (const q of e.c) {
        const end = q.days ? e.day + q.days + (q.every ? 1 : 0) : null; if (end != null && d >= end) { if (q.lend && !q.back) { q.back = 1; back(q, A, B, e); } continue; } live = true;
        if (q.every && q.k === "money" && A && B && d - e.last >= q.every) { const D = ctx(q, A, B); if (!spend(D.G, q, num(q.n))) broke = D.G; else { gain(D.R, q, num(q.n)); if (D.G.you || D.R.you) if (CBZ.city && CBZ.city.note) CBZ.city.note((D.G.you ? "Paid to " + D.R.name : D.G.name + " paid you") + " " + $(q.n), 3); } }
      }
      if (d - e.last >= 1) e.last = d; if (broke) { broken(e, broke, "stopped paying"); continue; } if (live) keep.push(e);
    }
    K.L = keep; save();
  }
  function back(q, A, B, e) { if (!A || !B) return; const D = ctx(q, A, B), t = T[q.k], z = Object.assign({}, q); delete z.lend; delete z.days; const no = t.can(z, D.R, D.G, { A: B, B: A, G: D.R, R: D.G }); if (no) { broken(e, D.R, "did not give back what was lent"); return; } safe(function () { t.act(z, D.R, D.G, { A: B, B: A, G: D.R, R: D.G }); }); if ((A.you || B.you) && CBZ.city && CBZ.city.note) CBZ.city.note(cap(t.word(z, D)) + (D.G.you ? ": back with you" : ": given back"), 3.5); }
  function broken(e, who, what) { const o = who.key === e.a ? [e.a, e.ac, e.b, e.bc, e.bn] : [e.b, e.bc, e.a, e.ac, e.an]; if (o[1] && o[3]) { LAND.sour(o[1], o[3], -28); wire(LAND.name(o[1]) + " " + what + ". " + LAND.name(o[3]) + " calls off the deal."); } else if (who.you && CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: o[4] || "Unknown number", text: "You gave me your word, and you broke it. I won't forget that.", priority: 2 }); }); }
  // whoever does the opposite of what he signed: war on a friend, a tariff he had taken off
  function broke(A, B, whatK, what) { const K = book(); let hit = false; K.L = K.L.filter(function (e) { const m = (e.ac === A && e.bc === B || e.ac === B && e.bc === A) && e.c.some(function (q) { return q.k === whatK; }); if (m) { hit = true; broken(e, e.ac === A ? { key: e.a } : { key: e.b }, what || "broke its word"); } return !m; }); return hit; }
  if (CBZ.onUpdate) { let t = 0; CBZ.onUpdate(46.62, function (dt) { if ((t += dt) < 2) return; t = 0; if (g.mode === "city" && g.state === "playing" && g.cityWorld && !(CBZ.net && CBZ.net.active && CBZ.net.guest && CBZ.net.guest())) morning(); }); }

  CBZ.terms = { you: you, of: of, country: country, player: player, names: names, read: read, words: words, why: why, judge: judge, say: say, put: put, top: top, run: run, decree: decree, book: book, day: morning, owes: owes, broke: broke, feels: feels, land: LAND, things: T, add: function (k, row) { T[k] = row; }, near: near };
})();
