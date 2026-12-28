/* ============================================================
   president/talks.js — WHAT EVERY GOVERNMENT WANTS, WHAT IT WOULD GIVE FOR
   IT, WHAT IT PROMISED, AND WHETHER IT IS BLUFFING.

   Hangs on president/world.js by use().

   AIMS. Nobody's wishes are written down. A government short of oil wants
     oil; one under sanctions wants them off; one that cannot sell a bond
     wants money; one with a bigger enemy next door wants a friend with an
     army; one whose land somebody holds wants it back. aims(S, c) reads all
     of that off the same numbers everything else runs on, so what a leader
     calls about today is what is wrong with his country today.
   THE TABLE. An offer is a list of terms, each given by one side: a trade
     deal, tariffs or sanctions off, two years of somebody's gas, a loan,
     money, weapons, a base, a defense pact, a promise not to attack, a bomb
     program stopped, a city handed over, a border held, an ally dropped.
     worth() is what a term is to one side, in one currency, from its own
     trouble; judge() adds them up with how far he trusts the other man to
     keep the ones that take years; build() finds what has to be put next to
     a wish for the other side to say yes. The same three functions answer
     your offer, make his, and run the deals the others make with each other.
   MEMORY (S.trust). How far a trusts b, beyond liking him: kept words add,
     a broken supply contract or a dropped ally takes away for years, and
     everybody who was watching marks it too.
   PROMISES THAT RUN (S.pacts). Watched every week. Whoever breaks one is
     named.
   THE BORDER AND THE BLUFF (c.mob). A leader who means to go to war moves
     his army first, and so does one who only wants something. He asks for
     it. Then he comes, or he goes home, and what the other side's friends
     do in those weeks is part of which. You can do it to them.
   THE WATCH (c.intel). What the security chief thinks he sees: an army that
     may be an exercise, a factory that may be a factory. He says how sure he
     is; he is right about that often.
   SUMMITS. Twice a year the big ones sit in one room about whatever hurts.

   PUBLIC  adds to CBZ.presWorld: aims, trust, trustAdd, judge,
     menu(S, me, t) (what could be put to him today), threat, mobilize,
     report, CLAIMS, and the acts offer, sign, turnDown, mobilize,
     standDown, alert, summit, siteStrike.
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};
  const PW = CBZ.presWorld || (typeof require === "function" ? require("./world.js") : null);
  const X = PW._, clamp = X.clamp, rnd = X.rnd, logEv = X.logEv, rel = X.rel, GI = PW.GI, GOODS = PW.GOODS;
  const human = function (c) { return c.human != null && !c.out; };
  const has = function (a, v) { return a.indexOf(v) >= 0; };
  function feel(S, c, d) { if (PW.feel) PW.feel(S, c, d); }
  function ask(S, c, kind, from, data, opts, days, o) { return PW.ask(S, c, kind, from, data, opts, days, o); }

  // ============================================================ TRUST
  function trust(S, a, b) { return clamp(S.rel[a][b] * 0.35 + ((S.trust && S.trust[a + "_" + b]) || 0), -100, 100); }
  function trustAdd(S, a, b, d) {
    if (a === b || a < 0 || b < 0) return;
    const M = S.trust || (S.trust = {}), k = a + "_" + b, v = Math.round(clamp((M[k] || 0) + d, -80, 60) * 10) / 10;
    if (Math.abs(v) < 1) delete M[k]; else M[k] = v;
  }
  // the ones who were watching: the neighbours, the powers, the victim's friends
  function watched(S, by, victim, d) {
    for (const o of S.c) if (o.alive && o.id !== by && o.id !== victim && (o.gdp > 1200 || has(o.allies, victim) || PW.neighbours(S, o.id, by))) trustAdd(S, o.id, by, d);
  }

  // ============================================================ READING A COUNTRY (all from the state: an order can be judged before the day's market)
  function dep(c, id) { const g = GI[id]; return c.dem[g] > 1e-9 ? clamp(1 - c.sup[g] / c.dem[g], 0, 1) : 0; }
  function price(S, id) { return PW.worldPrice(S, id) / GOODS[GI[id]].P0; }
  // about how much of a's economy is trade with b
  function share(S, a, b) {
    let v = 0; for (let g = 0; g < GOODS.length; g++) v += (a.imp[g] + a.exp[g]) * S.P[g];
    let w = 0; for (const o of S.c) if (o.alive && o.id !== a.id) w += o.gdp;
    w += S.scen === "world" ? 0 : PW.universe().gdp * 0.4;
    return clamp(v * 0.365 / Math.max(1, a.gdp), 0, 1.2) * clamp(b.gdp / Math.max(1, w) * (PW.neighbours(S, a.id, b.id) ? 3 : 1), 0, 0.7) * clamp((S.rel[a.id][b.id] + 110) / 120, 0.1, 1.4);
  }
  function worldGdp(S) { let t = 0; for (const o of S.c) if (o.alive) t += o.gdp; return Math.max(1, t); }
  // the one who could hurt him: { v (his strength over ours and half our friends'), t }
  function threat(S, c) {
    let mine = PW.warStrength(c); for (const a of c.allies) if (S.c[a].alive) mine += PW.warStrength(S.c[a]) * 0.5;
    let v = 0, t = -1;
    for (const o of S.c) {
      if (!o.alive || o.id === c.id || S.rel[c.id][o.id] > -20 || has(c.allies, o.id)) continue;
      const rc = PW.reach(S, o.id, c.id); if (!rc) continue;
      const x = PW.warStrength(o) / Math.max(0.3, mine) * (rc === 2 ? 1 : 0.5) * (has(c.war, o.id) ? 1.5 : 1) * (o.mob && o.mob.t === c.id ? 1.4 : 1);
      if (x > v) { v = x; t = o.id; }
    }
    return { v: v, t: t };
  }
  function maxTariff(from, on) { const t = from.tariffs[on]; let m = 0; if (t) for (const k in t) m = Math.max(m, t[k]); return m; }
  /* CLAIMS: land one government says is its own and another holds, as both
     say in public. A claim is a grievance; what is done about it is up to
     whoever is in office. */
  const CLAIMS = [["chn", "twn"], ["arg", "gbr"], ["ven", "guy"], ["ind", "pak"], ["pak", "ind"], ["mar", "esp"], ["bol", "chl"], ["sdn", "egy"], ["egy", "sdn"], ["jpn", "rus"], ["kor", "jpn"], ["jpn", "kor"], ["tur", "grc"], ["grc", "tur"],
    ["cyp", "tur"], ["syr", "isr"], ["gtm", "blz"], ["prk", "kor"], ["kor", "prk"], ["eri", "eth"], ["eth", "eri"], ["aze", "arm"], ["srb", "bih"], ["chn", "ind"], ["ind", "chn"], ["chn", "phl"], ["phl", "chn"], ["vnm", "chn"], ["geo", "rus"], ["mda", "rus"],
    ["irn", "are"], ["are", "irn"], ["com", "fra"], ["mdg", "fra"], ["mus", "gbr"], ["esp", "gbr"], ["ukr", "rus"], ["rus", "ukr"], ["dza", "mar"], ["som", "eth"], ["ssd", "sdn"], ["sdn", "ssd"], ["nic", "col"], ["ury", "arg"], ["khm", "tha"], ["tha", "khm"], ["kgz", "tjk"], ["tjk", "kgz"], ["cod", "rwa"], ["rwa", "cod"]];
  function claims(S, a, b) {
    if (PW.scen(S).kind === "states") return false;
    const x = S.c[a].key, y = S.c[b].key;
    if (!CLAIMS.some(function (q) { return q[0] === x && q[1] === y; })) return false;
    return !(S.pacts || []).some(function (p) { return p.k === "border" && ((p.by === a && p.to === b) || (p.by === b && p.to === a)); });
  }
  // a city of a's that b sits on, with no war on
  function lostTo(S, a, b) { let best = null; for (const k of PW.idx(S).own[a]) { const p = S.p[k]; if (p.ctl === b && (!best || p.pop > best.pop)) best = p; } return best; }

  /* WHAT HE WANTS: [{ k, w (0..1), t (from whom), g (of what) }], the worst first. */
  function aims(S, c) {
    const out = [], L = c.leader, lean = clamp(1.25 - c.gdp / Math.max(0.05, c.pop) / 45, 0.25, 1.1);      // (a rich country that buys its bread abroad does not lie awake over it)
    const add = function (k, w, o) { if (w > 0.12) out.push(Object.assign({ k: k, w: +Math.min(1, w).toFixed(3) }, o || {})); };
    let bw = 0, bg = null;
    for (const g of ["oil", "gas", "fuel"]) { const d = dep(c, g), w = d > 0.35 ? (d - 0.3) * 0.36 * lean * price(S, g) + Math.max(0, price(S, g) - 1.1) * 0.5 * d + (1 - c.fill[GI[g]]) * 2 : 0; if (w > bw) { bw = w; bg = g; } }
    add("energy", bw, { g: bg });
    bw = 0; bg = null;
    for (const g of ["grain", "food"]) { const d = dep(c, g), w = d > 0.3 ? (d - 0.25) * 0.42 * lean * price(S, g) + Math.max(0, price(S, g) - 1.1) * 0.7 * d + (1 - c.fill[GI[g]]) * 2.5 : 0; if (w > bw) { bw = w; bg = g; } }
    add("bread", bw, { g: bg });
    let sg = 0, st = -1, tg = 0, tt = -1;
    for (const o of S.c) {
      if (!o.alive || o.id === c.id) continue;
      if (has(o.sanctions, c.id) && o.gdp > sg) { sg = o.gdp; st = o.id; }
      if (o.tariffs[c.id]) { const w = maxTariff(o, c.id) * share(S, c, o); if (w > tg) { tg = w; tt = o.id; } }
    }
    if (st >= 0) add("relief", (c.sanctionHit || 0) * 22 + 0.1, { t: st });
    if (tt >= 0) add("market", 0.15 + tg * 14, { t: tt });
    else if (L.prot < 0.5) add("market", 0.16 + (0.5 - L.prot) * 0.3, {});
    add("money", c.crisis ? 0.95 : c.yld - Math.max(c.rate, c.infl) > 5 ? 0.55 : 0);
    const th = threat(S, c);
    if (th.t >= 0) add("safety", (th.v - 0.4) * 0.55 + (c.war.length ? 0.3 : 0), { t: th.t });
    if (PW.occupiedShare(S, c) > 0 && !c.war.length) { for (const k of PW.idx(S).own[c.id]) if (S.p[k].ctl !== c.id) { add("land", 0.8, { t: S.p[k].ctl }); break; } }
    else for (const o of S.c) if (o.alive && o.id !== c.id && claims(S, c.id, o.id)) { add("land", 0.25 + L.aggr * 0.3, { t: o.id }); break; }
    if ((c.hosted || 0) / Math.max(0.01, c.pop) > 0.006) {
      let f = -1, fw = 0; for (const o of S.c) if (o.alive && o.id !== c.id && PW.neighbours(S, c.id, o.id) && o.id !== c.lord) { const w = (o.fled || 0) + 0.2 + (o.hosted || 0) * 0.5; if (w > fw) { fw = w; f = o.id; } }
      add("people", c.hosted / Math.max(0.01, c.pop) * 30, { t: f });
    }
    for (const o of S.c) if (o.alive && o.nukeProg > 0 && o.id !== c.id && S.rel[c.id][o.id] < -20 && PW.reach(S, o.id, c.id)) { add("bomb", 0.5 + o.nukeProg / 1500, { t: o.id }); break; }
    if (c.approval < 38) add("pride", 0.25 + (38 - c.approval) / 60);
    return out.sort(function (a, b) { return b.w - a.w || (a.k < b.k ? -1 : 1); });
  }

  // ============================================================ THE TERMS
  const TWO = { deal: 1, pact: 1, nonagg: 1, border: 1 };                 // both sides give these
  const LONG = { supply: 1, freeze: 1, gate: 1, stopArms: 1, nonagg: 1, pact: 1, border: 1, pump: 1 };      // only worth what his word is worth
  function other(t, A, B) { return t.by === A.id ? B : A; }
  // can it still be given at all?
  function feasible(S, t, A, B) {
    const by = S.c[t.by], to = other(t, A, B);
    if (!by || (by !== A && by !== B)) return false;
    switch (t.k) {
      case "deal": return !has(A.deals, B.id) && !has(A.war, B.id);
      case "tariff0": return maxTariff(by, to.id) > 0;
      case "lift": return has(by.sanctions, to.id) || !!by.embargo[to.id];
      case "supply": return GI[t.g] != null && by.sup[GI[t.g]] > by.dem[GI[t.g]] * 1.04 && !(S.pacts || []).some(function (p) { return p.k === "supply" && p.from === by.id && p.to === to.id && p.g === t.g; });
      case "loan": return t.amt > 0 && t.amt < by.gdp * 0.08 && !to.loans.some(function (l) { return l.from === by.id; });
      case "cash": return t.amt > 0 && t.amt < by.gdp * 0.05;
      case "arms": return t.amt > 0 && t.amt < by.gdp * 0.02;
      case "base": return !(to.bases && has(to.bases, by.id)) && by.lord < 0;
      case "pact": return !has(A.allies, B.id) && !has(A.war, B.id) && A.lord < 0 && B.lord < 0;
      case "nonagg": return !has(A.war, B.id) && !has(A.allies, B.id) && !(S.pacts || []).some(function (p) { return p.k === "nonagg" && (p.by === A.id || p.to === A.id) && (p.by === B.id || p.to === B.id); });
      case "freeze": return by.nukeProg > 0;
      case "cede": { const p = S.p[t.p | 0]; return !!p && !has(A.war, B.id) && (p.owner === by.id || p.owner === to.id) && p.ctl === by.id && p.id !== by.cap && PW.idx(S).own[by.id].length > 1; }
      case "gate": return !to.held && !has(A.war, B.id);
      case "stopArms": { const u = S.c[t.u | 0]; return !!u && u.alive && has(u.war, to.id) && u !== by; }
      case "border": return claims(S, A.id, B.id) || claims(S, B.id, A.id);
      case "quit": return has(by.allies, t.u | 0) && (t.u | 0) !== to.id && by.lord < 0;
      case "pump": return (by.quota || 0) > 0;
    }
    return false;
  }
  /* What one term is to me, out of nothing in particular: ten is something a
     government would remember, a hundred is a province. */
  function worth(S, me, o, t) {
    const give = t.by === me.id, L = me.leader, r = S.rel[me.id][o.id], cold = Math.max(0, -r);
    switch (t.k) {
      case "deal": return 3 + 60 * share(S, me, o) - L.prot * 7 - cold * 0.12;
      case "tariff0": { const m = maxTariff(give ? me : o, give ? o.id : me.id); return give ? -(1 + L.prot * 7) : 2 + Math.min(16, share(S, me, o) * m * 260); }
      case "lift": return give ? -(4 + cold * 0.09 + (me.freedom > 65 && o.freedom < 35 ? 4 : 0) + (o.war.length && !has(me.war, o.war[0]) ? 3 : 0)) : 4 + o.gdp / worldGdp(S) * 80 + (me.sanctionHit || 0) * 60;
      case "supply": {
        const pr = price(S, t.g), g = GI[t.g];
        return give ? -(1.2 + Math.max(0, pr - 1) * 7 + (me.sup[g] < me.dem[g] * 1.1 ? 8 : 0)) : dep(me, t.g) * pr * 11 + (1 - me.fill[g]) * 30;
      }
      case "loan": { const pc = t.amt / Math.max(1, me.gdp) * 100; return give ? -(0.6 + pc * 2.2 + (o.crisis ? 2 : 0) - (r > 40 ? 1.5 : 0)) : me.crisis ? 6 + pc * 1.3 : me.yld > 7 ? 2 + pc * 0.7 : pc * 0.15; }
      case "cash": return (give ? -9 : 7) * t.amt / Math.max(1, me.gdp) * 100;
      case "arms": { const need = me.war.length ? 1.3 : clamp(threat(S, me).v, 0.25, 1.2); return give ? -(0.6 + t.amt / Math.max(1, me.gdp) * 100 * 9 + (o.war.length ? 1.5 : 0) + cold * 0.1) : need * Math.min(12, 3 + t.amt / Math.max(0.3, X.milBn(me)) * 14); }
      case "base": {
        if (give) return -(7 + L.prot * 5 + (100 - r) * 0.04 - Math.min(9, threat(S, me).v * 6));
        let near = 0; for (const x in PW.idx(S).land[o.id]) if (S.rel[me.id][x] < -30) near = 6;       // a border with somebody I do not like
        return 3 + near + L.aggr * 3;
      }
      case "pact": {
        const th = threat(S, me), s = clamp(PW.warStrength(o) / Math.max(0.3, PW.warStrength(me)), 0, 2);
        let drag = 0; for (const e of o.war) if (!has(me.war, e)) drag += 4 + clamp(PW.warStrength(S.c[e]) / Math.max(0.3, PW.warStrength(me)), 0, 2) * 4;
        const common = o.war.some(function (e) { return has(me.war, e); }) || (th.t >= 0 && S.rel[o.id][th.t] < -30);
        return Math.min(2, th.v) * 6 * (common ? 1.3 : 0.6) + s * 2.5 - drag - Math.max(0, 45 - r) * 0.28 - 4.5 - Math.min(5, me.allies.length * 0.5);
      }
      case "nonagg": { const s = clamp(PW.warStrength(o) / Math.max(0.3, PW.warStrength(me)), 0, 2); return 1 + s * 3 - L.aggr * (s < 0.8 ? 7 : 2) - (claims(S, me.id, o.id) ? 2 : 0); }
      case "freeze": return give ? -(13 + L.mad * 8 + Math.min(8, threat(S, me).v * 5)) : 6 + cold * 0.09;
      case "cede": {
        const p = S.p[t.p | 0], sh = p.pop / Math.max(0.01, me.pop);
        if (give) return p.owner === me.id ? -(14 + sh * 260 + L.aggr * 4) : -(3 + Math.min(14, sh * 60) + L.aggr * 6);
        return p.owner === me.id ? 13 + sh * 150 : 5 + Math.min(20, sh * 90);
      }
      case "gate": return give ? -2.5 : 1 + Math.min(12, (me.hosted || 0) / Math.max(0.01, me.pop) * 700);
      case "stopArms": return give ? -(1.5 + Math.max(0, S.rel[me.id][t.u | 0]) * 0.09) : 8;
      case "border": return claims(S, me.id, o.id) ? 3 - L.aggr * 9 - cold * 0.05 : 6;
      case "quit": return give ? -(6 + Math.max(0, S.rel[me.id][t.u | 0]) * 0.1 + Math.min(8, threat(S, me).v * 4)) : 7;
      case "pump": return give ? -(2 + (me.quota || 0) * 40) : clamp((price(S, "oil") - 1) * 10, 0, 12) * (0.3 + dep(me, "oil"));
    }
    return 0;
  }
  // does he sign? every term, what the other man's word is worth, and what he thinks of him
  function judge(S, me, o, terms) {
    const tr = clamp(0.6 + trust(S, me.id, o.id) / 150, 0.2, 1.1), r = S.rel[me.id][o.id];
    let v = r * 0.025 - 0.6 - (r < -70 ? 6 : 0);
    for (const t of terms) { const w = worth(S, me, o, t); v += w > 0 && LONG[t.k] && (TWO[t.k] || t.by === o.id) ? w * tr : w; }
    return { v: v, yes: v > 0.6 };
  }
  const tkey = function (t) { return t.k + (TWO[t.k] ? "" : t.by) + (t.g || "") + (t.p != null ? t.p : "") + (t.u != null ? t.u : ""); };
  const round = function (v) { return v >= 20 ? Math.round(v) : v >= 2 ? Math.round(v * 2) / 2 : Math.max(0.1, Math.round(v * 10) / 10); };
  // everything `a` could put on the table that `b` might want
  function gifts(S, a, b) {
    const out = [], seen = {};
    const add = function (t) { t.by = a.id; const k = tkey(t); if (!seen[k] && feasible(S, t, a, b)) { seen[k] = 1; out.push(t); } };
    for (const m of aims(S, b)) {
      if (m.k === "energy" || m.k === "bread") { add({ k: "supply", g: m.g }); if (m.g === "oil" || m.g === "fuel") { add({ k: "supply", g: "oil" }); add({ k: "pump" }); } }
      else if (m.k === "money") { if (a.yld < 9 && !a.crisis) add({ k: "loan", amt: round(Math.min(b.gdp * 0.1, a.gdp * 0.025)) }); }
      else if (m.k === "safety") {
        if (m.t !== a.id) { if (S.rel[a.id][b.id] > 35) add({ k: "pact" }); add({ k: "arms", amt: round(Math.min(X.milBn(b) * 0.3 + 0.2, a.gdp * 0.0015)) }); if (has(a.allies, m.t)) add({ k: "quit", u: m.t }); }
      } else if (m.k === "land") { const p = lostTo(S, b.id, a.id); if (p) add({ k: "cede", p: p.id }); }
      else if (m.k === "people") add({ k: "gate" });
      else if (m.k === "bomb") add({ k: "freeze" });
    }
    add({ k: "lift" }); add({ k: "tariff0" }); add({ k: "deal" }); add({ k: "border" });
    if (S.rel[a.id][b.id] < 0) add({ k: "nonagg" });
    for (const e of b.war) if (S.rel[a.id][e] > 30) { add({ k: "stopArms", u: e }); break; }
    if (S.rel[a.id][b.id] > 20 && b.gdp > a.gdp * 3 && X.milBn(b) > 25) add({ k: "base" });
    if (a.yld < 9) add({ k: "cash", amt: round(Math.min(b.gdp * 0.008, a.gdp * 0.002)) });
    return out;
  }
  /* What has to stand next to his wish for the other side to sign: me puts to
     o a list of [wish, what I give for it]. need: only those I would sign too. */
  function build(S, me, o, need) {
    const wants = gifts(S, o, me).map(function (t) { return { t: t, w: worth(S, me, o, t) }; }).filter(function (x) { return x.w > 1.5; }).sort(function (a, b) { return b.w - a.w; }).slice(0, 5);
    const gives = gifts(S, me, o).map(function (t) { return { t: t, w: worth(S, o, me, t), c: -worth(S, me, o, t) }; }).filter(function (x) { return x.w > 0.8 && x.c < 30; })
      .sort(function (a, b) { return (b.w - Math.max(0, b.c) * 0.9) - (a.w - Math.max(0, a.c) * 0.9); });
    const out = [];
    for (const w of wants) {
      const terms = [w.t], used = {}; used[tkey(w.t)] = 1;
      let J = judge(S, o, me, terms);
      for (const g of gives) {
        if (J.yes || terms.length >= 4) break;
        if (used[tkey(g.t)]) continue;
        // his oil for my oil is no deal
        if (terms.some(function (t) { return t.k === g.t.k && !TWO[t.k]; })) continue;
        used[tkey(g.t)] = 1; terms.push(g.t); J = judge(S, o, me, terms);
      }
      const mine = judge(S, me, o, terms);
      if (need && !(J.yes && mine.yes)) continue;
      out.push({ terms: terms, his: J.v, yes: J.yes, mine: mine.v });
    }
    return out;
  }
  /* WHAT YOU COULD PUT TO HIM TODAY (the table page): up to four, the ones he
     would sign first, and one that costs you and only buys his goodwill. */
  function menu(S, me, t) {
    const c = S.c[me], T = S.c[t];
    if (!c || !T || !T.alive || t === me || has(c.war, t)) return [];
    const L = build(S, c, T, false).sort(function (a, b) { return (b.yes ? 1 : 0) - (a.yes ? 1 : 0) || b.mine - a.mine; }).slice(0, 3);
    const g = gifts(S, c, T).filter(function (x) { return x.k === "arms" || x.k === "cash" || x.k === "supply" || x.k === "loan"; })[0];
    if (g && !L.some(function (p) { return p.terms.length === 1 && p.terms[0].k === g.k; })) L.push({ terms: [g], his: 1, yes: true, mine: 0 });
    return L;
  }

  // ============================================================ SIGNED
  function sign(S, A, B, terms) {
    const done = [];
    for (const t of terms) {
      if (!feasible(S, t, A, B)) continue;
      const by = S.c[t.by], to = other(t, A, B), P = S.pacts || (S.pacts = []);
      switch (t.k) {
        case "deal": X.accept(S, A, B, "deal"); break;
        case "tariff0": delete by.tariffs[to.id]; break;
        case "lift": by.sanctions = by.sanctions.filter(function (x) { return x !== to.id; }); delete by.embargo[to.id]; rel(S, by.id, to.id, 10); logEv(S, by.id, "unsanction", { t: to.id, in: 1 }); break;
        case "supply": P.push({ k: "supply", g: t.g, from: by.id, to: to.id, by: by.id, day: S.day, until: S.day + 730 }); break;
        case "loan": X.bailout(S, by, to, t.amt, "none"); break;
        case "cash": by.debt += t.amt; to.debt = Math.max(0, to.debt - t.amt); break;
        case "arms": PW.sendArms(S, by, to, t.amt, true); for (const e of to.war) rel(S, e, by.id, -10); logEv(S, by.id, "armed", { t: to.id, u: to.war.length ? to.war[0] : -1, amt: +(+t.amt).toFixed(1), in: 1 }); break;
        case "base": (to.bases || (to.bases = [])).push(by.id); if (!has(by.allies, to.id)) by.allies.push(to.id); if (!has(to.allies, by.id)) to.allies.push(by.id);
          feel(S, by, { flag: -7, young: -3 }); logEv(S, by.id, "base", { t: to.id, in: 1 }); PW.later(S, by, 300 + rnd(S) * 200, "base", { t: to.id, who: by.leader.name }); break;
        case "pact": X.accept(S, A, B, "alliance"); break;
        case "nonagg": P.push({ k: "nonagg", by: A.id, to: B.id, day: S.day, until: S.day + 1100 }); break;
        case "freeze": by.nukeProg = 0; P.push({ k: "freeze", by: by.id, to: to.id, day: S.day, until: S.day + 1100 }); logEv(S, by.id, "freeze", { t: to.id, in: 1 }); break;
        case "cede": { const p = S.p[t.p | 0]; if (p.owner === to.id) X.setCtl(S, p, to.id); else X.transfer(S, p.id, to.id); feel(S, by, { flag: -14 }); feel(S, to, { flag: 9 }); logEv(S, by.id, "ceded", { t: to.id, p: p.id, in: 1 }); X.checkAlive(S); break; }
        case "gate": to.held = 1; P.push({ k: "gate", by: by.id, to: to.id, day: S.day, until: S.day + 730 }); break;
        case "stopArms": P.push({ k: "stopArms", by: by.id, to: to.id, u: t.u | 0, day: S.day, until: S.day + 730 }); trustAdd(S, t.u | 0, by.id, -25); rel(S, t.u | 0, by.id, -20); break;
        case "border": P.push({ k: "border", by: A.id, to: B.id, day: S.day, until: 1e9 }); logEv(S, A.id, "border", { t: B.id }); break;
        case "quit": { const u = S.c[t.u | 0]; by.allies = by.allies.filter(function (x) { return x !== u.id; }); u.allies = u.allies.filter(function (x) { return x !== by.id; }); rel(S, by.id, u.id, -30); trustAdd(S, u.id, by.id, -30); logEv(S, by.id, "abandon", { t: u.id, in: 1 }); break; }
        case "pump": by.quota = 0; P.push({ k: "pump", by: by.id, to: to.id, day: S.day, until: S.day + 365 }); break;
      }
      done.push(t);
    }
    if (!done.length) return false;
    rel(S, A.id, B.id, 5); trustAdd(S, A.id, B.id, 5); trustAdd(S, B.id, A.id, 5);
    if (done.length > 1 || !TWO[done[0].k]) logEv(S, A.id, "accord", { t: B.id, terms: done });
    return true;
  }
  function broken(S, p, by, v) {
    S.pacts = S.pacts.filter(function (x) { return x !== p; });
    if (p.k === "gate") S.c[p.to].held = 0;
    trustAdd(S, v, by, -35); watched(S, by, v, -6); rel(S, v, by, -18);
    logEv(S, by, "breach", { t: v, what: p.k, g: p.g || null });
    // what he gave for it, he takes back
    const V = S.c[v], c = S.c[by];
    if (!human(V) && V.freedom > 45 && S.rel[v][by] < -25 && !has(V.sanctions, by) && rnd(S) < 0.4) { V.sanctions.push(by); logEv(S, v, "sanction", { t: by }); }
    if (human(c)) { c.heat.scandal += 3; feel(S, c, { city: -2, biz: -2 }); }
  }
  function pactsWeek(S) {
    for (const p of (S.pacts || []).slice()) {
      const a = S.c[p.by], b = S.c[p.to];
      if (!a.alive || !b.alive || a.lord === b.id || b.lord === a.id) { if (p.k === "gate") b.held = 0; S.pacts = S.pacts.filter(function (x) { return x !== p; }); continue; }
      if (S.day >= p.until) { if (p.k === "gate") b.held = 0; trustAdd(S, b.id, a.id, 6); S.pacts = S.pacts.filter(function (x) { return x !== p; }); if (human(a) || human(b)) logEv(S, a.id, "pactOver", { t: b.id, what: p.k, g: p.g || null }); continue; }
      const war = has(a.war, b.id);
      if (p.k === "supply") {
        const em = a.embargo[b.id];
        if (war || (em && (has(em, p.g) || has(em, "all"))) || (a.ban && a.ban[p.g]) || has(a.sanctions, b.id)) broken(S, p, a.id, b.id);
        else if (has(b.sanctions, a.id)) broken(S, p, b.id, a.id);
      } else if (p.k === "freeze") { if (a.nukeProg > 0) broken(S, p, a.id, b.id); }
      else if (p.k === "pump") { if ((a.quota || 0) > 0.005) broken(S, p, a.id, b.id); }
      else if (p.k === "gate" && war) broken(S, p, a.id, b.id);
    }
  }

  // ============================================================ HE WORKS THE PHONE
  function partnersFor(S, c, m) {
    const L = [];
    const ok = function (o) { return o.alive && o.id !== c.id && !has(c.war, o.id) && o.lord !== c.id && c.lord !== o.id; };
    if (m.t != null && m.t >= 0 && m.k !== "safety") { if (ok(S.c[m.t])) L.push(S.c[m.t]); return L; }
    const score = function (o) {
      if (m.g) { const g = GI[m.g], s = Math.max(o.sup[g] - o.dem[g], o.sup[GI.oil] * (m.g === "fuel" ? 0.3 : 0)); return s <= 0 ? -1 : s * (S.rel[c.id][o.id] + 60); }
      if (m.k === "money") return o.yld < 8 && o.gdp > c.gdp * 0.7 ? (S.rel[c.id][o.id] + 50) * Math.sqrt(o.gdp) : -1;
      if (m.k === "safety") return o.id === m.t ? -1 : (S.rel[c.id][o.id] - 5) * Math.sqrt(PW.warStrength(o)) * (S.rel[o.id][m.t] < -10 ? 1.5 : 0.6);
      return (S.rel[c.id][o.id] + 20) * Math.sqrt(o.gdp) * (PW.neighbours(S, c.id, o.id) ? 2 : 1) * (has(c.deals, o.id) ? 0.1 : 1);
    };
    for (const o of S.c) if (ok(o)) { const s = score(o); if (s > 0) L.push({ o: o, s: s }); }
    return L.sort(function (a, b) { return b.s - a.s || a.o.id - b.o.id; }).slice(0, 4).map(function (x) { return x.o; });
  }
  function pitch(S, c, o, P, why, n, audience) {                  // a leader puts a paper to you, by phone
    const data = {t:c.id, terms:P.terms, why, n:n || 1};
    const choices = [{ label: "Agree", act: { type: "sign", t: c.id, terms: P.terms } }, { label: "Turn it down", act: { type: "turnDown", t: c.id, terms: P.terms, why: why, n: n || 1 } }];
    // A signed bilateral gets a place on the desk even when the regular
    // AI call quota is full. One outstanding offer per counterpart.
    if (audience || (human(c) && c.bilateral?.t === o.id && c.bilateral.until > S.day && o.bilateral?.t === c.id)) {
      if (o.matters.some(m => m.kind === "package" && m.data.t === c.id)) return null;
      const m = X.addMatter(S, o, "package", "leader:" + c.id, data, choices, 20);
      if (m) m.lapse = 1;
      return m;
    }
    return ask(S, o, "package", "leader:" + c.id, data, choices, 20, { gap: n > 1 ? 0 : 24, pri: n > 1 ? 2 : 1, lapse: 1 });
  }
  // which trouble a term is the answer to
  const FOR = { lift: "relief", tariff0: "market", deal: "market", loan: "money", cash: "money", pact: "safety", arms: "safety", base: "safety", quit: "safety", nonagg: "safety", stopArms: "safety", supply: "energy", cede: "land", border: "land", gate: "people", freeze: "bomb", pump: "energy" };
  function serves(m, t) { return t.k === "supply" ? m.g === t.g || (m.g === "fuel" && t.g === "oil") : FOR[t.k] === m.k; }
  function bargain(S, c) {
    if (c.lord >= 0) return;
    const A = aims(S, c).slice(0, 3); if (!A.length) return;
    const m = A[rnd(S) < 0.6 ? 0 : Math.floor(rnd(S) * A.length)];
    let L = partnersFor(S, c, m); if (!L.length) return;
    // whoever you are, if you have what he needs he tries you more often than the numbers say
    const hu = S.c.filter(function (o) { return human(o) && has(L, o); });
    const o = hu.length && rnd(S) < 0.6 ? hu[0] : L[Math.floor(rnd(S) * L.length) % L.length];
    const P = build(S, c, o, true); if (!P.length) return;
    // the paper that answers what is wrong today, before the one that is merely good business
    const fit = function (q) { return Math.min(q.his, q.mine) + (serves(m, q.terms[0]) ? 6 : 0); };
    P.sort(function (a, b) { return fit(b) - fit(a); });
    if (human(o)) pitch(S, c, o, P[0], serves(m, P[0].terms[0]) ? m.k : FOR[P[0].terms[0].k] || "table", 1);
    else sign(S, c, o, P[0].terms);
  }
  PW.ECHO = PW.ECHO || {};
  // he was turned down, he has thought about it, and he still needs it
  PW.ECHO.sweeter = function (S, c, e) {
    const o = S.c[e.t]; if (!human(o) || has(c.war, o.id)) return;
    let terms = e.terms.filter(function (t) { return feasible(S, t, c, o); });
    if (!terms.some(function (t) { return t.by === o.id || TWO[t.k]; })) return;
    let more = false;
    for (const t of terms) if (t.by === c.id && (t.k === "cash" || t.k === "loan" || t.k === "arms")) { t.amt = round(t.amt * 1.5); more = true; }
    if (!more) for (const g of gifts(S, c, o)) { if (terms.length >= 4 || terms.some(function (t) { return tkey(t) === tkey(g); })) continue; if (worth(S, o, c, g) > 1 && judge(S, c, o, terms.concat([g])).yes) { terms = terms.concat([g]); more = true; break; } }
    if (more && judge(S, c, o, terms).yes && pitch(S, c, o, { terms: terms }, e.why, 2)) return;
    // no more to give: he finds somebody else
    const m = aims(S, c).find(function (x) { return x.k === e.why; }); if (!m) return;
    for (const q of partnersFor(S, c, m)) { if (human(q)) continue; const P = build(S, c, q, true); if (P.length) { sign(S, c, q, P[0].terms); logEv(S, c.id, "elsewhere", { t: q.id, u: o.id }); return; } }
  };

  // ============================================================ THE BORDER AND THE BLUFF
  /* what a man with an army on your border asks for: the thing about you he
     minds, or the thing you have */
  function demandOf(S, c, T) {
    const by = T.id;
    const lost = lostTo(S, c.id, T.id); if (lost && lost.id !== T.cap) return [{ k: "cede", by: by, p: lost.id }];
    if (has(T.sanctions, c.id)) return [{ k: "lift", by: by }];
    for (const a of T.allies) if (S.c[a].alive && S.rel[c.id][a] < -20) return [{ k: "quit", by: by, u: a }];
    if (maxTariff(T, c.id) > 0) return [{ k: "tariff0", by: by }];
    if (T.nukeProg > 0) return [{ k: "freeze", by: by }];
    for (const g of ["oil", "gas", "grain", "iron", "copper", "rare", "uranium"]) if (T.sup[GI[g]] > T.dem[GI[g]] * 1.3 && dep(c, g) > 0.3) return [{ k: "supply", by: by, g: g }];
    return [{ k: "cash", by: by, amt: round(T.gdp * 0.006) }];
  }
  function together(S, c, T) {                          // c against T and the friends who would really come
    let s = PW.warStrength(T) * 1.25;
    for (const a of T.allies) if (S.c[a].alive && a !== c.id) s += PW.warStrength(S.c[a]) * (S.rel[a][T.id] > 45 ? 0.45 : 0.2) * (S.c[a].war.length ? 0.4 : 1);
    return PW.warStrength(c) / Math.max(0.05, s);
  }
  function mobilize(S, c, T) {
    if (c.mob || has(c.war, T.id) || !c.alive || !T.alive) return false;
    // an army that has just been out to the border and back is not sent again next month, least of all to the same one
    if (!human(c) && ((c.memo.mobbed != null && S.day - c.memo.mobbed < 240) || (c.memo["mb" + T.id] != null && S.day - c.memo["mb" + T.id] < 900))) return false;
    c.memo.mobbed = S.day; c.memo["mb" + T.id] = S.day;
    const quick = PW.scen(S).tension ? 0.6 : 1, L = c.leader;
    // most of them mean it; a man in trouble at home, or one with less to gain than he says, may not
    const real = human(c) ? -1 : rnd(S) < clamp(0.3 + L.aggr * 0.5 + (together(S, c, T) > 2 ? 0.2 : 0), 0, 0.92) ? 1 : 0;
    c.mob = { t: T.id, day: S.day, until: S.day + Math.round((human(c) ? 60 : 32 + rnd(S) * 26) * quick), real: real, asked: 0 };
    logEv(S, c.id, "mob", { t: T.id });
    rel(S, c.id, T.id, -10); T.rally += 3; S.fear += clamp(c.gdp / 40000, 0.004, 0.03);
    for (const h of S.c) if (human(h) && h.id !== c.id && (h.id === T.id || has(h.allies, T.id) || PW.neighbours(S, h.id, T.id) || c.gdp + T.gdp > 3000)) report(S, h, { k: "mob", t: c.id, u: T.id, truth: real === 1 ? 1 : 0 });
    return true;
  }
  function home(S, c, got) { const t = c.mob.t; delete c.mob; logEv(S, c.id, "stoodDown", { t: t, got: got ? 1 : 0 }); if (got) { c.rally += 4; } else { c.memo.bluff = (c.memo.bluff || 0) + 1; c.approval -= 2; rel(S, c.id, t, 4); } }
  function mobDay(S, c) {
    const M = c.mob, T = S.c[M.t];
    if (!T.alive || has(c.war, T.id) || has(c.allies, T.id) || T.lord === c.id) { delete c.mob; return; }
    c.debt += c.gdp * 0.00001;
    if (human(c)) { if (S.day >= M.until) { home(S, c, false); feel(S, c, { flag: -5 }); } return; }
    if (!M.asked && S.day - M.day >= 8) {
      M.asked = 1; M.dem = demandOf(S, c, T);
      if (human(T)) { ask(S, T, "ultimatum", "leader:" + c.id, { t: c.id, terms: M.dem, days: M.until - S.day }, [{ label: "Give it to him", act: { type: "sign", t: c.id, terms: M.dem, dem: 1 } }, { label: "Hang up", act: { type: "defyHim", t: c.id } }], Math.max(4, M.until - S.day), { critical: true, lapse: 1 }); return; }
      // he counts divisions, his and his friends', and how often this man has gone home before
      const v = M.dem.reduce(function (a, t) { return a + worth(S, T, c, t); }, 0) + clamp(together(S, c, T), 0, 2.6) * 3.4 * clamp(1 - (c.memo.bluff || 0) * 0.2, 0.3, 1) - T.leader.aggr * 5 - 3 + rnd(S) * 6;
      if (v > 0 && sign(S, T, c, M.dem)) { feel(S, T, { flag: -9 }); trustAdd(S, T.id, c.id, -20); home(S, c, true); }
      return;
    }
    if (S.day < M.until) return;
    const o = together(S, c, T);
    if (M.real && o > 1.05 && !c.crisis) { delete c.mob; X.startWar(S, c.id, T.id, "declared"); c.posture[T.id] = "attack"; } else home(S, c, false);
  }
  // you moved yours: what he does about it
  PW.ECHO.faced = function (S, T, e) {
    const c = S.c[e.t]; if (!c.mob || c.mob.t !== T.id || has(c.war, T.id)) return;
    const o = together(S, c, T) * clamp(1 - (c.memo.bluff || 0) * 0.25, 0.25, 1);
    if (o > 1.25 + T.leader.aggr * 0.8) {
      const L = gifts(S, T, c).filter(function (t) { return !TWO[t.k] && t.k !== "base" || t.k === "border"; }).map(function (t) { return { t: t, w: worth(S, c, T, t), c: -worth(S, T, c, t) }; })
        .filter(function (x) { return x.w > 1 && x.c < o * 7; }).sort(function (a, b) { return b.w - a.w; });
      if (L.length && pitch(S, T, c, { terms: L.slice(0, 2).map(function (x) { return x.t; }) }, "fear", 2)) return;
    }
    T.rally += 5; T.alert = S.day + 90; logEv(S, T.id, "defiant", { t: c.id });
    for (const a of T.allies) if (S.c[a].alive) rel(S, a, c.id, -8);
    if (T.leader.aggr > 0.5 && !T.mob && !T.war.length) mobilize(S, T, c);
  };

  // ============================================================ THE WATCH
  /* A report: what is true, and what the chief thinks. He is right as often
     as he says he is. */
  function report(S, h, o) {
    const chief = h.cab.security, conf = o.conf != null ? o.conf : clamp(0.45 + (h.budget.security - 1) * 0.09 + (chief.comp - 1) * 0.3 + (h.eyes && h.eyes[o.t] > S.day ? 0.2 : 0) + rnd(S) * 0.12, 0.4, 0.95);        // (a man of ours inside: doors.js)
    const R = { k: o.k, t: o.t, u: o.u != null ? o.u : -1, p: o.p != null ? o.p : -1, day: S.day, conf: +conf.toFixed(2), says: rnd(S) < conf ? o.truth : 1 - o.truth, truth: o.truth };
    (h.intel || (h.intel = [])).push(R); if (h.intel.length > 6) h.intel.shift();
    if (o.k === "mob" && !(h.id === o.u || has(h.allies, o.u))) return R;                       // on the page, not at the door
    if (!R.says && o.k !== "mob") return R;
    const O = { mob: [{ label: "Put them on alert", act: { type: "alert" } }, { label: "Watch it", act: { type: "noop" } }],
      weapons: [{ label: "Destroy it", act: { type: "siteStrike", t: o.t, p: R.p } }, { label: "Keep watching", act: { type: "noop" } }],
      cluster: [{ label: "Close the airports", act: { type: "door", on: 1 } }, { label: "Wait for tests", act: { type: "noop" } }] }[o.k];
    ask(S, h, "intel_" + o.k, "security", { k: o.k, t: o.t, u: R.u, p: R.p, says: R.says, conf: R.conf }, O, 18, { pri: 2, gap: 30 });
    return R;
  }
  function watchDay(S, h) {
    if (h.intel && h.intel.length && S.day - h.intel[0].day > 150) h.intel.shift();
    // an exercise that looks like something, a warehouse that looks like something
    if (rnd(S) < 1 / 620) {
      const L = S.c.filter(function (o) { return o.alive && !human(o) && o.id !== h.id && S.rel[h.id][o.id] < -30 && !has(h.war, o.id) && !o.mob && PW.reach(S, o.id, h.id); });
      if (L.length) { const o = L[Math.floor(rnd(S) * L.length) % L.length]; report(S, h, { k: "mob", t: o.id, u: h.id, truth: 0 }); }
    }
    if (S.day % 30 === 11) for (const o of S.c) {
      if (!o.alive || human(o) || o.id === h.id || S.rel[h.id][o.id] > -35 || o.nukes > 0 || h.memo["wp" + o.id]) continue;
      const real = o.nukeProg > 300;
      if (!real && !(o.leader.mad > 0.45 && o.freedom < 40 && rnd(S) < 0.02)) continue;
      h.memo["wp" + o.id] = S.day; const mine = PW.idx(S).ctl[o.id], p = mine.filter(function (k) { return k !== o.cap; });
      report(S, h, { k: "weapons", t: o.id, p: p.length ? p[Math.floor(rnd(S) * p.length) % p.length] : o.cap, truth: real ? 1 : 0 });
      break;
    }
  }
  PW.ECHO.nothing = function (S, c, e) {
    c.scandal += 9; c.heat.scandal += 22; c.heat.plot += 8; feel(S, c, { city: -9, young: -8, flag: -4 });
    for (const o of S.c) if (o.alive && o.id !== c.id) { rel(S, o.id, c.id, -6); if (o.gdp > 800) trustAdd(S, o.id, c.id, -10); }
    logEv(S, c.id, "echo", { e: "nothing", p: e.p, t: e.t, from: e.day });
  };

  // ============================================================ SUMMITS
  function topicOf(S) {
    if (S.flu && S.flu.named) return { k: "disease" };
    let w = null, wd = 0; for (const k in S.wars || {}) { const x = S.wars[k], d = (x.dead[x.a] || 0) + (x.dead[x.b] || 0); if (!x.talks && d > wd) { wd = d; w = x; } }
    const T = [];
    if (w) T.push({ k: "war", a: w.a, b: w.b });
    if (price(S, "oil") > 1.3) T.push({ k: "oil" });
    if (price(S, "grain") > 1.3 || S.c.some(function (c) { return c.alive && c.ban; })) T.push({ k: "food" });
    let d = null; for (const c of S.c) if (c.alive && c.crisis && (!d || c.gdp > d.gdp)) d = c;
    if (d) T.push({ k: "debt", a: d.id });
    T.push({ k: "trade" });
    return T[Math.floor(rnd(S) * T.length) % T.length];
  }
  function rich(S, n) { return S.c.filter(function (c) { return c.alive; }).sort(function (a, b) { return b.gdp - a.gdp || a.id - b.id; }).slice(0, n); }
  function summitDay(S) {
    const M = S.summit; if (!M) return;
    if (!M.on) {
      if (S.day < M.next) return;
      const L = rich(S, 14).filter(function (c) { return !human(c) && !c.crisis; }); if (L.length < 3) { M.next = S.day + 200; return; }
      const h = L[Math.floor(rnd(S) * L.length) % L.length];
      M.on = { host: h.id, due: S.day + 16, topic: topicOf(S), go: {} };
      for (const c of S.c) if (human(c)) ask(S, c, "summit", "leader:" + h.id, { t: h.id, topic: M.on.topic.k, a: M.on.topic.a, b: M.on.topic.b }, [{ label: "Go", act: { type: "summit", v: 1 } }, { label: "Send a minister", act: { type: "summit", v: 0 } }], 14, { pri: 2 });
      return;
    }
    if (S.day < M.on.due) return;
    const O = M.on, h = S.c[O.host], T = O.topic, A = rich(S, 12); M.on = null; M.next = S.day + 160 + Math.floor(rnd(S) * 80);
    if (!h.alive) return;
    const went = S.c.filter(function (c) { return human(c) && O.go[c.id]; });
    let sum = 0, n = 0; for (const a of A) for (const b of A) if (a.id < b.id) { sum += S.rel[a.id][b.id]; n++; }
    const ok = rnd(S) < clamp(0.42 + sum / Math.max(1, n) / 110 + went.length * 0.15, 0.12, 0.88);
    for (const c of went) { c.heat.pride += ok ? 8 : 2; for (const a of A) rel(S, a.id, c.id, 3); if (T.k === "war" || T.k === "disease") feel(S, c, { city: 3 }); }
    for (const c of S.c) if (human(c) && !O.go[c.id]) rel(S, h.id, c.id, -4);
    if (ok) {
      if (T.k === "oil") { if (S.cartel) S.cartel.q = Math.max(0, S.cartel.q - 0.04); for (const c of S.c) if (c.quota) c.quota = Math.max(0, +(c.quota - 0.04).toFixed(3)); S.fear *= 0.6; }
      else if (T.k === "food") { for (const c of S.c) if (c.ban && !human(c)) { delete c.ban; logEv(S, c.id, "ban", { good: "grain", on: 0 }); } S.fear *= 0.8; }
      else if (T.k === "disease") { if (S.flu) S.flu.vax = Math.min(1, S.flu.vax + 0.15); }
      else if (T.k === "war") PW.apply(S, { type: "mediate", c: h.id, t: T.a, u: T.b });
      else if (T.k === "debt") { const d = S.c[T.a]; if (d.alive && d.crisis) for (const a of A) if (!human(a) && a.id !== d.id && !has(a.war, d.id) && !a.crisis) { X.bailout(S, a, d, round(Math.min(d.gdp * 0.12, a.gdp * 0.03)), "none"); break; } }
      else { let k = 0; for (const a of A) for (const b of A) if (k < 3 && a.id < b.id && !human(a) && !human(b) && S.rel[a.id][b.id] > 15 && feasible(S, { k: "deal", by: a.id }, a, b)) { X.accept(S, a, b, "deal"); k++; } }
    }
    logEv(S, h.id, "summit", { topic: T.k, a: T.a, b: T.b, ok: ok ? 1 : 0 });
  }

  // ============================================================ BETWEEN COUNTRIES, EVERY DAY
  // which camp each member is in (nations.js / states.js BLOCS), per scenario
  const BLOCOF = {};
  function blocOf(S) {
    if (BLOCOF[S.scen]) return BLOCOF[S.scen];
    const B = X.sourceOf(PW.scen(S)).BLOCS || {}, k = {};
    Object.keys(B).forEach(function (name, bi) { B[name].forEach(function (id) { k[id] = bi; }); });
    return (BLOCOF[S.scen] = S.c.map(function (c) { return k[c.key] != null ? k[c.key] : -1; }));
  }
  // countries that share a currency (nations.js MONEY) share its rate and its price
  const MIX = {};
  function moneyDay(S) {
    if (!MIX[S.scen]) MIX[S.scen] = (X.sourceOf(PW.scen(S)).MONEY || []).map(function (m) { return m.map(function (k) { return S.c.findIndex(function (c) { return c.key === k; }); }).filter(function (i) { return i >= 0; }); });
    MIX[S.scen].forEach(function (m, gi) {
      let w = 0, f = 0, r = 0;
      for (const i of m) { const c = S.c[i]; if (!c.alive || c.out === "annexed") continue; w += c.gdp; f += Math.log(c.fx) * c.gdp; r += c.rate * c.gdp; }
      if (w <= 0) return;
      f = Math.exp(f / w); r = r / w;
      for (const i of m) { const c = S.c[i]; if (!c.alive) continue; c.fx += (f - c.fx) * (gi < 3 ? 1 : 0.2); c.rate += (r - c.rate) * (gi < 3 ? 0.25 : 0.03); if (gi < 3) c.cbIndep = Math.max(c.cbIndep, 0.8); }
    });
  }
  function diplomacyDay(S) {
    const C = S.c, n = C.length, states = PW.scen(S).kind === "states";
    if (S.day % 5 === 0) {
      const BL = blocOf(S), cross = states ? -35 : -20;
      // what two countries think of each other walks toward what they are to each other
      for (let a = 0; a < n; a++) {
        const A = C[a]; if (!A.alive) continue;
        const row = S.rel[a];
        for (let b = a + 1; b < n; b++) {
          const B = C[b]; if (!B.alive) continue;
          let base = 15 - Math.abs(A.freedom - B.freedom) * 0.45;
          if (BL[a] >= 0 && BL[b] >= 0) base += BL[a] === BL[b] ? 10 : cross;
          if (has(A.allies, b)) base += 30;
          if (has(A.deals, b)) base += 15;
          if (has(A.war, b)) base -= 80;
          if (has(A.sanctions, b) || has(B.sanctions, a)) base -= 25;
          const v = Math.round((row[b] + (clamp(base, -100, 100) - row[b]) * 0.01) * 100) / 100;
          row[b] = S.rel[b][a] = v;
        }
      }
      // land somebody says is his does not get forgotten
      if (!states) for (const q of CLAIMS) { const a = C.findIndex(function (c) { return c.key === q[0]; }), b = C.findIndex(function (c) { return c.key === q[1]; }); if (a >= 0 && b >= 0 && C[a].alive && C[b].alive && claims(S, a, b)) rel(S, a, b, -0.12); }
      // what the world hears about each country (Holler) moves what it thinks
      for (const c of C) {
        if (!c.alive) continue;
        const loud = c.heat.crackdown * 0.03 + c.heat.plot * 0.06;
        if (loud > 0.05) for (const o of C) if (o.alive && o.id !== c.id && (o.freedom > 55 || c.heat.plot > 5)) rel(S, o.id, c.id, -loud);
      }
    }
    /* SANCTIONS bite in proportion to who is sanctioning, and wear out: a
       flag of convenience, a trader in a third country, a neighbour who
       never signed. The bigger the ones who did not join, the faster. */
    const gw = worldGdp(S), hit = new Float64Array(n);
    for (const o of C) if (o.alive) for (const t of o.sanctions) hit[t] += o.gdp / gw;
    for (const c of C) {
      if (!c.alive) continue;
      if (hit[c.id] > 0.01) c.leak = Math.min(0.65, (c.leak || 0) + (1 - hit[c.id]) * 0.0007); else if (c.leak) { c.leak = c.leak < 0.01 ? 0 : c.leak * 0.99; }
      c.sanctionHit = hit[c.id] * 0.08 * (1 - 0.6 * (c.leak || 0));
    }
    // incidents: a border shooting, a spy ring, a seized ship. Neighbours and
    // countries that are already cold have them more
    if (S.day % 3 === 0) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      if (!C[a].alive || !C[b].alive) continue;
      const near = PW.neighbours(S, a, b), r = S.rel[a][b];
      // far away, only countries already at odds have them, and only where one of them has ships and spies to have them with
      if (!near && (r >= -20 || Math.max(C[a].gdp, C[b].gdp) < 400)) continue;
      const p = (near ? (r > 30 ? 0.0012 : 0.0035) : 0.0007) * (r < 0 ? 1.8 : 1);
      if (rnd(S) >= p || has(C[a].war, b) || (has(C[a].allies, b) && rnd(S) < 0.7)) continue;
      rel(S, a, b, -(8 + rnd(S) * 18));
      const kind = Math.floor(rnd(S) * 4);
      if (C[a].gdp + C[b].gdp > 700 || human(C[a]) || human(C[b])) logEv(S, a, "incident", { t: b, near: near ? 1 : 0, kind: kind });
    }
    if (!states) moneyDay(S);
    // a currency is worth what it is against the others
    let lw = 0, ww = 0;
    for (const c of C) if (c.alive) { lw += Math.log(c.fx) * c.gdp; ww += c.gdp; }
    if (ww > 0) { const m = Math.exp(lw / ww); for (const c of C) if (c.alive) c.fx = clamp(c.fx / m, 0.02, 5); }
    // panic and fallout fade
    S.fear *= 0.993; S.fallout *= 0.9985;
  }

  // the world's answer to whoever goes to war on purpose, and what he broke doing it
  function began(S, a, b, why) {
    const A = S.c[a], B = S.c[b];
    for (const p of (S.pacts || []).slice()) if (p.k === "nonagg" && ((p.by === a && p.to === b) || (p.by === b && p.to === a))) broken(S, p, a, b);
    if (why !== "declared" && why !== "truce") return;
    const said = [];
    for (const o of S.c) {
      if (!o.alive || human(o) || o.id === a || o.id === b || o.freedom < 60 || o.gdp < 100 || has(o.allies, a) || has(o.sanctions, a) || o.lord >= 0) continue;
      if (S.rel[o.id][b] < 0 || rnd(S) > clamp(0.65 - share(S, o, A) * 6 - Math.max(0, S.rel[o.id][a]) * 0.004, 0.05, 0.9)) continue;
      o.sanctions.push(a); o.deals = o.deals.filter(function (x) { return x !== a; }); A.deals = A.deals.filter(function (x) { return x !== o.id; }); said.push(o);
    }
    said.sort(function (x, y) { return y.gdp - x.gdp; }).slice(0, 3).forEach(function (o) { logEv(S, o.id, "sanction", { t: a }); });
    if (B.freedom > 40) watched(S, a, b, -5);
  }
  // a pact, a base or a bomb beside somebody who minds: his red line, and he says so
  function redLine(S, x, y, what) {                     // y (a power) has put itself into x's country
    const h = human(S.c[x]) ? S.c[x] : human(S.c[y]) ? S.c[y] : null;
    let worst = null, ws = 0;
    for (const k in PW.idx(S).land[x]) {
      const o = S.c[k]; if (!o.alive || o.id === y || human(o) || S.rel[o.id][y] > -25 || o.leader.aggr < 0.3 || o.lord >= 0) continue;
      rel(S, o.id, x, -10); rel(S, o.id, y, -8); trustAdd(S, o.id, y, -6);
      const s = PW.warStrength(o) * o.leader.aggr; if (s > ws) { ws = s; worst = o; }
    }
    if (!worst || S.rel[worst.id][x] > 20) return;
    logEv(S, worst.id, "redline", { t: x, u: y, what: what });
    const T = S.c[x], P = S.c[y];
    if (h) ask(S, h, "redline", "leader:" + worst.id, { t: worst.id, x: x, y: y, what: what }, [{ label: "Pull it back", act: { type: "leaveAlliance", t: h.id === x ? y : x } }, { label: "It stays", act: { type: "defyHim", t: worst.id } }], 16, { critical: true, lapse: 1 });
    else if (!worst.war.length && !worst.mob && rnd(S) < worst.leader.aggr * 0.35 && PW.warStrength(worst) > PW.warStrength(T)) mobilize(S, worst, rnd(S) < 0.8 ? T : P);
  }
  function heard(S, e) {
    if (e.k === "allied") { const a = S.c[e.c], b = S.c[e.t]; redLine(S, a.gdp < b.gdp ? a.id : b.id, a.gdp < b.gdp ? b.id : a.id, "pact"); }
    else if (e.k === "base") redLine(S, e.c, e.t, "base");
    else if (e.k === "abandon") { trustAdd(S, e.t, e.c, -20); if (S.c[e.t].war.length) watched(S, e.c, e.t, -5); }
    else if (e.k === "tariff" && e.v > 0) trustAdd(S, e.t, e.c, -6);
    else if (e.k === "betrayed") { trustAdd(S, e.t, e.c, -30); watched(S, e.c, e.t, -8); }
    else if (e.k === "backedDown") { const c = S.c[e.t]; if (c.mob && c.mob.t === e.c) home(S, c, true); }
    else if (e.k === "armed") for (const p of (S.pacts || []).slice()) if (p.k === "stopArms" && p.by === e.c && p.u === e.t) broken(S, p, p.by, p.to);
  }

  // terms that came over the wire are only what they say they are
  function clean(S, c, T, list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 5).map(function (t) {
      const o = { k: String(t.k), by: t.by | 0 };
      if (t.g != null) o.g = String(t.g); if (t.p != null) o.p = t.p | 0; if (t.u != null) o.u = t.u | 0; if (t.amt != null) o.amt = Math.max(0, +t.amt || 0);
      return o;
    }).filter(function (t) { return feasible(S, t, c, T); });
  }

  // Previewing a call never consumes randomness. Resolve against the same
  // rules again on the host's tick, including a human taking the seat.
  function visitReply(S, c, T, host) {
    const no = line => ({line, refused:true});
    if (!human(c) || !T?.alive || T.out || T.human != null || c === T || (host !== c.id && host !== T.id))
      return no("The president is unavailable.");
    if (S.day < (c.memo["talks"+T.id] || 0)) return no("Let's give our last talks some time.");
    if (T.audienceUntil > S.day || c.audienceUntil > S.day) return no("We already have talks scheduled.");
    const r = S.rel[c.id][T.id], ally = has(T.allies,c.id);
    const tensions = has(c.war,T.id) || has(T.sanctions,c.id) || has(c.sanctions,T.id) ||
      c.mob?.t === T.id || T.mob?.t === c.id;
    if (tensions || r < -45) return no("Neither capital is safe for talks right now.");
    const stronger = T.gdp > c.gdp * 2 || PW.warStrength(T) > PW.warStrength(c) * 3;
    const homeOnly = stronger && !ally || T.war.length || T.crisis || r < -10;
    if (host === c.id && homeOnly) return {host:T.id, line:"I can host in " + (T.capital || T.short) + ". Will you come?"};
    if (host === T.id && !ally && !homeOnly && c.gdp > T.gdp * 4) return {host:c.id, line:"I'd prefer to come to you."};
    return {host, line:host === c.id ? "Yes. Let's meet in " + (c.capital || c.short) + "." : "I'll host in " + (T.capital || T.short) + "."};
  }
  PW.visitReply = visitReply;
  PW.use({
    name: "talks",
    create: function (S) {
      S.trust = {}; S.pacts = [];
      S.summit = PW.scen(S).kind === "states" ? null : { next: 70 + Math.floor(rnd(S) * 90), on: null };
      // the free trade the world opened with: neighbours and camps that already trade as one
      const BL = blocOf(S);
      for (const a of S.c) for (const b of S.c) if (a.id < b.id && a.war.indexOf(b.id) < 0 && !a.tariffs[b.id] && !b.tariffs[a.id] && S.rel[a.id][b.id] > (BL[a.id] >= 0 && BL[a.id] === BL[b.id] ? 38 : PW.neighbours(S, a.id, b.id) ? 25 : 58)) { a.deals.push(b.id); b.deals.push(a.id); }
      // the sanctions the world opened with have been leaking for a while
      for (const c of S.c) { let n = 0; for (const o of S.c) if (has(o.sanctions, c.id)) n++; if (n) c.leak = 0.3; }
    },
    day: function (S) {
      diplomacyDay(S);
      if (S.day % 7 === 2) pactsWeek(S);
      if (S.day % 30 === 20) for (const k in S.trust) { const v = Math.round(S.trust[k] * 9.85) / 10; if (Math.abs(v) < 1) delete S.trust[k]; else S.trust[k] = v; }
      summitDay(S);
    },
    country: function (S, c) {
      if (c.mob) mobDay(S, c);
      if (human(c)) { watchDay(S, c); return; }
      if (S.day % 30 === c.id % 30) {
        // the big ones, the ones in trouble, and anybody with a reason to know you
        let p = 0.05 + Math.min(0.35, c.gdp / 12000) + (c.crisis || c.war.length ? 0.15 : 0);
        for (const h of S.c) if (human(h) && (PW.neighbours(S, c.id, h.id) || Math.abs(S.rel[c.id][h.id]) > 45)) p = Math.max(p, 0.3);
        if (rnd(S) < p) bargain(S, c);
      }
    },
    began: began,
    heard: heard,
    fallen: function (S, c, why) {
      if (c.mob) delete c.mob;
      // a new man is not the old one: half of what was held against him goes with him
      for (const k in S.trust) if (+k.split("_")[1] === c.id) { S.trust[k] = Math.round(S.trust[k] * 5) / 10; if (Math.abs(S.trust[k]) < 1) delete S.trust[k]; }
    },
    acts: {
      audience: function (S,c,T,a) {
        const reply = visitReply(S,c,T,a.host);
        if (reply.refused || reply.host !== a.host) return {ok:false, why:"refused"};
        c.memo["talks"+T.id] = S.day + 60;
        c.audienceUntil = T.audienceUntil = S.day + 3;
        const guest = a.host === c.id ? T : c;
        guest.debt += Math.min(0.01, guest.gdp * 0.00001);
        rel(S,c.id,T.id,2);
        trustAdd(S,T.id,c.id,2);
        logEv(S,a.host,"bilateral",{t:guest.id});
        // Put a proposal from the other government on the desk. An
        // agreement to meet never signs the agreement on the player's behalf.
        const deal = menu(S,T.id,c.id).find(p => p.mine > 0);
        if (deal && !c.matters.some(m => m.kind === "package" && m.data.t === T.id))
          pitch(S,T,c,deal,"table",1,true);
        return {ok:true};
      },
      // Separate signatures reach the host from the two phones. A proposal
      // can expire or a seat can turn over before the second one arrives.
      bilateral: function (S, c, T, a) {
        if (!T?.alive || !human(c) || !human(T) || a.other !== T.human ||
            (a.host !== c.id && a.host !== T.id) || (a.by !== c.human && a.by !== T.human) ||
            !Number.isSafeInteger(a.n) || a.n <= 0) return {ok:false, why:"gone"};
        const other = T.talkRequest;
        if (!other || other.until <= S.day || other.t !== c.id || other.other !== c.human ||
            other.host !== a.host || other.n !== a.n || other.by !== a.by) {
          c.talkRequest = {t:T.id, other:T.human, host:a.host, n:a.n, by:a.by, until:S.day+5};
          return {ok:true, pending:true};
        }
        delete c.talkRequest;
        delete T.talkRequest;
        const h = S.c[a.host], guest = h === c ? T : c;
        h.bilateral = {t:guest.id, other:guest.human, host:h.id, until:S.day+20};
        guest.bilateral = {t:h.id, other:h.human, host:h.id, until:S.day+20};
        logEv(S, h.id, "bilateral", {t:guest.id});
        return {ok:true};
      },
      offer: function (S, c, T, a) {
        if (!T || !T.alive || has(c.war, T.id)) return { ok: false, why: "target" };
        const terms = clean(S, c, T, a.terms); if (!terms.length) return { ok: false, why: "terms" };
        if (human(T)) { pitch(S, c, T, { terms: terms }, "table", 1); return { ok: true, pending: true }; }
        const k = "of" + T.id, tired = c.memo[k] != null && S.day - c.memo[k] < 6; c.memo[k] = S.day;
        const J = judge(S, T, c, terms);
        if (J.yes) { sign(S, c, T, terms); return { ok: true }; }
        // he says what it would take, if you have it
        if (!tired) {
          const extra = gifts(S, c, T).map(function (t) { return { t: t, w: worth(S, T, c, t), c: -worth(S, c, T, t) }; }).filter(function (x) { return x.w > 1; }).sort(function (x, y) { return (y.w - y.c * 0.4) - (x.w - x.c * 0.4); });
          let L = terms.slice();
          for (const x of extra) { if (L.length >= 4 || L.some(function (t) { return tkey(t) === tkey(x.t); })) continue; L = L.concat([x.t]); if (judge(S, T, c, L).yes) break; }
          if (L.length > terms.length && judge(S, T, c, L).yes) {
            ask(S, c, "counter", "leader:" + T.id, { t: T.id, terms: L, n: terms.length }, [{ label: "Agree", act: { type: "sign", t: T.id, terms: L } }, { label: "Too much", act: { type: "noop" } }], 18, { critical: true });
            return { ok: true, counter: true };
          }
        }
        logEv(S, T.id, "refusedOffer", { t: c.id, kind: "package" }); rel(S, c.id, T.id, tired ? -3 : -1);
        return { ok: false, why: "no" };
      },
      sign: function (S, c, T, a) {
        if (!T || !T.alive) return { ok: false, why: "target" };
        const terms = clean(S, c, T, a.terms); if (!terms.length) return { ok: false, why: "gone" };
        if (a.dem) {
          // given to a man with an army on the border: he goes home, and everybody saw it
          if (!T.mob || T.mob.t !== c.id) return { ok: false, why: "gone" };
          sign(S, c, T, terms); feel(S, c, { flag: -13, young: -3, old: 2 }); trustAdd(S, c.id, T.id, -20); home(S, T, true);
          for (const h of c.allies) trustAdd(S, h, c.id, -6);
          logEv(S, c.id, "backedDown", { t: T.id });
          return { ok: true };
        }
        // the paper is his; the weeks since may have changed his mind
        if (!human(T) && !judge(S, T, c, terms).yes && judge(S, T, c, terms).v < -4) { logEv(S, T.id, "refusedOffer", { t: c.id, kind: "package" }); return { ok: false, why: "no" }; }
        return { ok: sign(S, c, T, terms) };
      },
      turnDown: function (S, c, T, a) {
        if (!T) return { ok: true };
        rel(S, c.id, T.id, a.why === "fear" ? -2 : -1.5);
        if (!human(T) && a.why !== "fear" && (a.n | 0) < 2 && rnd(S) < 0.75) PW.later(S, T, 9 + rnd(S) * 12, "sweeter", { t: c.id, terms: clean(S, c, T, a.terms), why: String(a.why || ""), who: T.leader.name });
        return { ok: true };
      },
      defyHim: function (S, c, T) { if (T) { rel(S, c.id, T.id, -6); feel(S, c, { flag: 4 }); c.rally += 2; logEv(S, c.id, "defiant", { t: T.id }); if (!T.mob && !human(T) && !T.war.length && rnd(S) < T.leader.aggr * 0.5 && PW.reach(S, T.id, c.id)) mobilize(S, T, c); } return { ok: true }; },
      mobilize: function (S, c, T) {
        if (!T || has(c.war, T.id)) return { ok: false, why: "target" };
        if (c.mob) return { ok: false, why: "have" };
        if (!PW.reach(S, c.id, T.id)) return { ok: false, why: "far" };
        if (!X.obey(S, c, "general", 0.08)) return { ok: false, why: "refused", role: "general" };
        c.debt += c.gdp * 0.0008; mobilize(S, c, T);
        if (!human(T)) PW.later(S, T, 6 + rnd(S) * 9, "faced", { t: c.id });
        return { ok: true };
      },
      standDown: function (S, c) { if (!c.mob) return { ok: false, why: "none" }; home(S, c, false); return { ok: true }; },
      alert: function (S, c) { c.alert = S.day + 75; c.debt += c.gdp * 0.0004; c.cab.general.mood += 2; logEv(S, c.id, "alert", {}); return { ok: true }; },
      summit: function (S, c, T, a) { const M = S.summit; if (!M || !M.on) return { ok: false, why: "gone" }; if (a.v) { M.on.go[c.id] = 1; c.debt += 0.01; } return { ok: true }; },
      // a site the watch says is a weapons plant. It is, or it is not
      siteStrike: function (S, c, T, a) {
        const p = S.p[a.p | 0]; if (!T || !p || p.ctl !== T.id) return { ok: false, why: "where" };
        if (!X.obey(S, c, "general", 0.15)) return { ok: false, why: "refused", role: "general" };
        const real = T.nukeProg > 0;
        X.airStrike(S, c, T.id, p.id, "factories");
        if (real) T.nukeProg = Math.max(1, Math.round(T.nukeProg * 0.35));
        else if (human(c)) PW.later(S, c, 120 + rnd(S) * 90, "nothing", { t: T.id, p: p.id, who: c.leader.name });
        return { ok: true };
      },
    },
  });
  PW.aims = aims; PW.trust = trust; PW.trustAdd = trustAdd; PW.judge = judge; PW.menu = menu; PW.threat = threat; PW.mobilize = mobilize; PW.report = report; PW.CLAIMS = CLAIMS;
  if (typeof module !== "undefined" && module.exports) module.exports = PW;
})(typeof globalThis !== "undefined" ? globalThis : this);
