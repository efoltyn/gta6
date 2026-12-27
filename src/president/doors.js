/* ============================================================
   president/doors.js — WHO IS OUTSIDE YOUR DOOR, AND WHAT YOU BUILD.

   Hangs on president/world.js by use(). Everything here is asked of a
   president who is a person; the other governments live with the same facts
   and are not asked.

   THE DELEGATION (matter "petition"). One of the eight kinds of people
     (home.js) sends somebody. What it wants is read off what is wrong: the
     plant that comes is the one that stands idle, the farmers come in a dry
     year or a cheap one, the pensioners when prices run ahead of them. Yes
     costs money or somebody else's temper. No is remembered, and some of
     them can do something about it: tractors across the road, a head office
     that moves, a wage strike.
   THE WORKS (c.works). A field, a mill, a rail line, a power station: money
     every day for a year or so, and then the country makes a thing it used
     to buy. They run late, they run over, a half-built one stands there with
     your name on it, and an army that takes the town takes the site. They
     belong to the country: the next man cuts the ribbon if you do not last.
   THE BUYER (c.sold). Money today for a port. The owner's government has a
     hand on it from then on, and what it does with it is up to how the two
     of you get on.
   THE WATCHERS (c.eyes). A man with a camera at the docks: send him home,
     or make him yours. While he is, what the security chief reads about that
     country is better (talks.js report). Yours get caught too.
   THE FEUD. Two ministers who want opposite things. One of them asks you to
     choose.

   PACE. All of it waits for a quiet desk (S.day - memo.asked), so it fills
     the gaps between the storms and never adds to one.

   PUBLIC  adds to CBZ.presWorld: plans(S, me) (what could be started today),
     and the acts petition, build, halt, overrun, sell, seize, spy, swap, feud.
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};
  const PW = CBZ.presWorld || (typeof require === "function" ? require("./world.js") : null);
  const X = PW._, clamp = X.clamp, rnd = X.rnd, logEv = X.logEv, rel = X.rel, GI = PW.GI, GOODS = PW.GOODS;
  const human = function (c) { return c.human != null && !c.out; };
  const NOOP = { type: "noop" };
  const states = function (S) { return PW.scen(S).kind === "states"; };             // governors: no embassies, no tanks of their own, nobody's Games
  const pickOf = function (S, L) { return L[Math.floor(rnd(S) * L.length) % L.length]; };
  const grp = function (c, id) { return c.grp ? c.grp[PW.GROUPS.findIndex(function (g) { return g.id === id; })] : 50; };
  const dear = function (c, g) { return c.pl[GI[g]] / GOODS[GI[g]].P0; };             // what a thing costs here against an ordinary year
  const held = function (S, c) { return PW.idx(S).ctl[c.id].map(function (k) { return S.p[k]; }).filter(function (p) { return p.owner === c.id; }); };
  function spend(c, bn) { c.debt += bn; }
  // a little more for something: inside what he may move alone it is done, past it the house votes (home.js move)
  function more(S, c, k, d) { PW.apply(S, { type: "budget", c: c.id, k: k, v: +(c.law[k] + d).toFixed(2) }); }
  function most(L, f) { let b = null, bv = 0; for (const p of L) { const v = f(p); if (v > bv) { bv = v; b = p; } } return b; }
  // the roads are shut for a week and a half, and the shops feel it
  function blockade(S, c, p) {
    if (c.strike || rnd(S) > 0.55) return;
    c.strike = { cut: { food: 0.28 }, port: 0, since: S.day, until: S.day + 9 + Math.floor(rnd(S) * 9), pc: 0, who: "farm" };
    logEv(S, c.id, "blockade", { p: p ? p.id : c.cap });
  }

  // ============================================================ THE DELEGATION
  /* g: who; w: how much it is on their mind today (0 is not at all); d: what
     goes with it; yes/no: what he does, and what comes of it. n counts how
     often they have been sent away before. */
  const PET = {
    wage: { g: "work", yes: "Raise the wage", no: "Not this year",
      w: function (S, c) { return c.strike ? 0 : Math.max(0, c.infl - Math.max(2.5, c.inflHab || 2.5)) * 0.4 + Math.max(0, 40 - grp(c, "work")) * 0.05; },
      ok: function (S, c) { c.core *= 1.003; PW.feel(S, c, { work: 7, poor: 5, biz: -6 }); },
      not: function (S, c, d, n) { PW.feel(S, c, { work: -3 - n }); if (rnd(S) < 0.3 + n * 0.2) PW.walkout(S, c, 4 + n); } },
    plant: { g: "work", yes: "Keep it open", no: "Let it close",
      d: function (S, c) {
        let b = null, bv = 0;
        for (const p of held(S, c)) for (const g in p.fact) { const u = c.util[GI[g]]; if (u > 0.74) continue; const v = p.fact[g] * GOODS[GI[g]].P0 * (0.8 - u) * (1 + (p.neg || 0) * 0.02); if (v > bv) { bv = v; b = { p: p.id, good: g, n: Math.max(400, Math.round(p.fact[g] * GOODS[GI[g]].P0 * 0.365 * 1000 / Math.max(4, c.gdp / Math.max(0.01, c.pop)) / 100 * 1.2) * 100) }; } }
        return b && Object.assign(b, { n: Math.min(9000, b.n), amt: +(c.gdp * 0.0006).toFixed(3) });
      },
      w: function (S, c) { return 1.3; },
      ok: function (S, c, d) { spend(c, d.amt); S.p[d.p].neg = Math.max(-8, (S.p[d.p].neg || 0) - 5); PW.feel(S, c, { work: 4, biz: -1 }); PW.later(S, c, 280 + rnd(S) * 140, "propped", { p: d.p, g: d.good, who: c.leader.name }); },
      not: function (S, c, d) { const p = S.p[d.p]; p.fact[d.good] *= 0.88; p.neg = (p.neg || 0) + 7; PW.feel(S, c, { work: -4, biz: 1 }); } },
    office: { g: "biz", yes: "Cut their tax", no: "Let them go",
      w: function (S, c) { return grp(c, "biz") < 47 && c.tax > 24 ? 0.5 + (c.tax - 24) * 0.05 : 0; },
      ok: function (S, c) { PW.apply(S, { type: "tax", c: c.id, v: Math.round(c.tax) - 1 }); PW.feel(S, c, { biz: 5, poor: -2 }); },
      not: function (S, c, d, n) { PW.feel(S, c, { biz: -3 }); if (rnd(S) < 0.35 + n * 0.15) { c.prod *= 0.9985; PW.feel(S, c, { city: -3, work: -2 }); d.left = 1; } } },
    dig: { g: "biz", yes: "Let them dig", no: "Leave it alone",
      d: function (S, c) {
        let b = null, bv = 0;
        for (const p of held(S, c)) for (const g of ["oil", "gas", "copper", "iron", "rare"]) { const v = (p.fac[g] || 0) * S.yield[GI[g]] * S.P[GI[g]] * Math.max(0, S.P[GI[g]] / GOODS[GI[g]].P0 - 0.95); if (v > bv) { bv = v; b = { p: p.id, good: g }; } }
        return b;
      },
      w: function (S, c, d) { return 0.3 + Math.max(0, S.P[GI[d.good]] / GOODS[GI[d.good]].P0 - 1) * 2.5; },
      ok: function (S, c, d) { S.p[d.p].fac[d.good] *= 1.09; PW.feel(S, c, { biz: 6, work: 3, young: -7, city: -4 }); PW.later(S, c, 220 + rnd(S) * 260, "spill", { p: d.p, g: d.good, who: c.leader.name }); },
      not: function (S, c) { PW.feel(S, c, { biz: -4, young: 3, city: 2 }); } },
    cheap: { g: "farm", yes: "Tax the imports", no: "Bread stays cheap",
      d: function (S, c) {
        if (!S.flow || dear(c, "grain") > 0.96) return null;
        let t = -1, v = 0; for (const o of S.c) if (o.alive && o.id !== c.id && S.flow[GI.grain][c.id][o.id] > v && !(c.tariffs[o.id] && c.tariffs[o.id].grain > 0)) { v = S.flow[GI.grain][c.id][o.id]; t = o.id; }
        return t >= 0 && v > c.dem[GI.grain] * 0.03 ? { t: t } : null;
      },
      w: function (S, c) { return 0.8 + (1 - dear(c, "grain")) * 5; },
      ok: function (S, c, d) { PW.apply(S, { type: "tariff", c: c.id, t: d.t, good: "grain", v: 0.2 }); PW.feel(S, c, { farm: 8, poor: -3, biz: -1 }); },
      not: function (S, c, d, n) { PW.feel(S, c, { farm: -5 - n * 2 }); blockade(S, c); } },
    dry: { g: "farm", yes: "Pay for the seed", no: "They're insured",
      d: function (S, c) { const p = most(held(S, c), function (q) { return q.fac.grain || 0; }); return p ? { p: p.id, amt: +(c.gdp * 0.0008).toFixed(3) } : null; },
      w: function (S, c) { return c.har != null && c.har < 0.93 ? (1 - c.har) * 12 : 0; },
      ok: function (S, c, d) { spend(c, d.amt); S.p[d.p].neg = Math.max(-8, (S.p[d.p].neg || 0) - 6); PW.feel(S, c, { farm: 9, poor: 1 }); },
      not: function (S, c, d) { S.p[d.p].fac.grain *= 0.95; S.p[d.p].neg = (S.p[d.p].neg || 0) + 6; PW.feel(S, c, { farm: -9, old: -2 }); } },
    diesel: { g: "farm", yes: "Pay the difference", no: "Everybody pays",
      d: function (S, c) { return { amt: +(c.gdp * 0.0009).toFixed(3) }; },
      w: function (S, c) { return dear(c, "fuel") > 1.22 ? (dear(c, "fuel") - 1) * 4 : 0; },
      ok: function (S, c, d) { spend(c, d.amt); c.heat.prices = Math.max(0, c.heat.prices - 3); PW.feel(S, c, { farm: 7, work: 3, young: -1 }); },
      not: function (S, c, d, n) { PW.feel(S, c, { farm: -5 - n * 2, work: -2 }); blockade(S, c); } },
    nurses: { g: "city", yes: "Hire more", no: "There's no money",
      w: function (S, c) { return ((c.sick || 0) > 0.002 ? 2.4 : 0) + Math.max(0, 9 - c.law.welfare) * 0.12 + Math.max(0, 42 - grp(c, "city")) * 0.05; },
      ok: function (S, c) { more(S, c, "welfare", 0.3); PW.feel(S, c, { city: 6, old: 4 }); },
      not: function (S, c, d, n) { PW.feel(S, c, { city: -5, old: -4 - n }); if (c.epi) c.epi.i = Math.min(0.3, c.epi.i * 1.1); } },
    reporter: { g: "city", yes: "Open the cell", no: "Keep it locked",
      d: function (S, c) { return { name: X.personName(function () { return rnd(S); }, c.pool) }; },
      w: function (S, c) { return c.freedom < 55 || c.heat.crackdown > 6 ? 0.8 + c.heat.crackdown * 0.06 + Math.max(0, 50 - c.freedom) * 0.012 : 0; },
      ok: function (S, c) { c.freedom = Math.min(100, c.freedom + 2); c.cab.security.mood -= 5; for (const s of c.sec || []) s.w = +(s.w + 1.5).toFixed(1); PW.feel(S, c, { city: 6, young: 4, flag: -1 }); world65(S, c, 3); },
      not: function (S, c) { c.freedom = Math.max(0, c.freedom - 1); PW.feel(S, c, { city: -6, young: -5 }); world65(S, c, -4); } },
    pension: { g: "old", yes: "Raise them", no: "They'll manage",
      w: function (S, c) { return Math.max(0, c.infl - Math.max(3, c.inflHab || 3)) * 0.45 + Math.max(0, 40 - grp(c, "old")) * 0.05; },
      ok: function (S, c) { more(S, c, "welfare", 0.35); PW.feel(S, c, { old: 8, poor: 2, biz: -2 }); },
      not: function (S, c, d, n) { c.heat.prices += 3; PW.feel(S, c, { old: -6 - n * 2 }); } },
    arrested: { g: "young", yes: "Let them go", no: "They broke the law",
      d: function (S, c) { return { n: 100 * Math.round(2 + c.heat.crackdown * 0.4 + rnd(S) * 6) }; },
      w: function (S, c) { return c.heat.crackdown > 5 || c.unrest > 38 ? 1 + c.heat.crackdown * 0.08 : 0; },
      ok: function (S, c) { c.heat.crackdown = Math.max(0, c.heat.crackdown - 8); c.unrest = Math.max(0, c.unrest - 5); c.cab.security.mood -= 4; PW.feel(S, c, { young: 8, city: 4, old: -2, flag: -3 }); },
      not: function (S, c, d, n) { c.unrest = Math.min(100, c.unrest + 5 + n * 2); PW.feel(S, c, { young: -6, city: -2, old: 1, flag: 2 }); } },
    homes: { g: "young", yes: "Build them", no: "The market will",
      d: function (S, c) { const k = PW.biggestCity(S, c.id); return k == null ? null : { p: k }; },
      w: function (S, c) { return Math.max(0, 46 - grp(c, "young")) * 0.05 + (c.rate > 6 ? 0.5 : 0.15); },
      ok: function (S, c, d) { more(S, c, "infra", 0.3); S.p[d.p].neg = Math.max(-8, (S.p[d.p].neg || 0) - 4); PW.feel(S, c, { young: 6, work: 3, old: -1 }); },
      not: function (S, c, d, n) { PW.feel(S, c, { young: -4 - n * 2 }); } },
    vets: { g: "flag", yes: "Pay them", no: "Not yet",
      d: function (S, c) { return { amt: +(c.gdp * 0.0005).toFixed(3) }; },
      w: function (S, c) { return c.dead > 500 ? 1.2 + Math.min(2, c.dead / 20000) : 0; },
      ok: function (S, c, d) { spend(c, d.amt); c.cab.general.mood += 4; PW.feel(S, c, { flag: 8, work: 2 }); },
      not: function (S, c) { c.cab.general.mood -= 5; if (c.will != null) c.will = Math.max(4, c.will - 3); PW.feel(S, c, { flag: -9, old: -2 }); } },
    parade: { g: "flag", yes: "Tanks on the avenue", no: "No parade",
      w: function (S, c) { return c.war.length || c.crisis || states(S) ? 0 : 0.35 + c.heat.pride * 0.04; },
      ok: function (S, c) {
        spend(c, c.gdp * 0.00004); c.heat.pride += 5; c.rally += 2; c.armyPower = Math.min(100, c.armyPower + 1.5); c.cab.general.mood += 5; PW.feel(S, c, { flag: 5, old: 2, young: -3, city: -2 });
        for (const o of S.c) if (o.alive && o.id !== c.id && S.rel[o.id][c.id] < -20 && PW.neighbours(S, o.id, c.id)) rel(S, o.id, c.id, -3);
      },
      not: function (S, c) { PW.feel(S, c, { flag: -2 }); } },
    bread: { g: "poor", yes: "Hold the price", no: "It will come down",
      w: function (S, c) { return (1 - c.fill[GI.food]) * 7 + Math.max(0, dear(c, "food") - 1.12) * 5 + Math.max(0, 36 - grp(c, "poor")) * 0.05; },
      ok: function (S, c) { more(S, c, "welfare", 0.35); c.heat.prices = Math.max(0, c.heat.prices - 4); PW.feel(S, c, { poor: 8, work: 2, biz: -2 }); },
      not: function (S, c, d, n) { c.unrest = Math.min(100, c.unrest + 4 + n * 3); PW.feel(S, c, { poor: -6 }); } },
    evict: { g: "poor", yes: "Stop the evictions", no: "A lease is a lease",
      w: function (S, c) { return (c.rate > 7 ? 0.7 : 0) + Math.max(0, c.u - (c.uHab || c.u) - 0.5) * 0.5; },
      ok: function (S, c) { c.yld += 0.15; PW.feel(S, c, { poor: 6, young: 3, biz: -5 }); },
      not: function (S, c) { c.unrest = Math.min(100, c.unrest + 3); PW.feel(S, c, { poor: -5, biz: 1 }); } },
  };
  // what the free countries make of it
  function world65(S, c, d) { for (const o of S.c) if (o.id !== c.id && o.alive && o.freedom > 65) rel(S, o.id, c.id, d); }
  function petition(S, c) {
    const L = []; let t = 0;
    for (const k in PET) {
      const P = PET[k]; if (c.memo["pt_" + k] != null && S.day - c.memo["pt_" + k] < 230) continue;
      const d = P.d ? P.d(S, c) : {}; if (!d) continue;
      const w = P.w(S, c, d); if (w > 0.2) { L.push([k, d, w]); t += w; }
    }
    if (!L.length) return null;
    let r = rnd(S) * t, i = 0; while (i < L.length - 1 && (r -= L[i][2]) > 0) i++;
    const k = L[i][0], P = PET[k], d = Object.assign({ k: k, g: P.g }, L[i][1]);
    const act = function (v) { return Object.assign({}, d, { type: "petition", v: v }); };
    // (the country in a demand is a fact of it, not somebody the order is aimed at)
    const fix = function (a) { if (a.t != null) { a.u = a.t; delete a.t; } return a; };
    const m = PW.ask(S, c, "petition", "aide", d, [{ label: P.yes, act: fix(act(1)) }, { label: P.no, act: fix(act(0)) }], 20, { gap: 34 });
    if (m) c.memo["pt_" + k] = S.day;
    return m;
  }

  // ============================================================ THE WORKS
  const YEAR = 365;
  function worth(S, g, add, y) { return add * (y || 1) * S.P[GI[g]] * YEAR / 1000; }           // $bn a year
  /* WHAT COULD BE STARTED TODAY, best first: what the country buys and could
     make, a line to the place that has the least, a power station where the
     gas comes from somebody else, the Games once. Read off the state, no dice:
     the page and the trade office say the same thing. */
  function plans(S, c) {
    const out = [], mine = held(S, c); if (!mine.length) return out;
    const busy = {}, site = {}; for (const w of c.works || []) { busy[w.k + (w.g || "")] = 1; site[w.p] = 1; }
    const put = function (k, g, p, add, cost, s) {
      if (busy[k + (g || "")]) return;
      const top = Math.min(c.gdp * 0.011, 3 + Math.sqrt(c.gdp) * 0.3), bn = clamp(cost, Math.min(top, c.gdp * 0.0008), top);
      if (cost > bn && k !== "reactor") add *= bn / cost;                               // (what a government can put in the ground at once)
      out.push({ k: k, g: g, p: p.id, add: +add.toPrecision(4), cost: +bn.toPrecision(3), days: Math.round(clamp(230 + 90 * Math.sqrt(bn / Math.max(0.01, c.gdp) / 0.002), 240, 520)), s: s });
    };
    for (const g of GOODS) {
      const i = GI[g.id], need = c.dem[i], gap = need > 0 ? (need - c.sup[i]) / need : 0; if (gap < 0.12 || g.id === "uranium") continue;
      if (g.raw) {
        const p = most(mine, function (q) { return (q.fac[g.id] || 0) * (1 - q.dmg.raw); }); if (!p) continue;
        const add = Math.min(p.fac[g.id] * 0.5, need * gap * 0.35 / Math.max(0.01, S.yield[i])), v = worth(S, g.id, add, S.yield[i]);
        if (v > c.gdp * 0.0002) put(g.id === "grain" ? "fields" : g.id === "oil" || g.id === "gas" ? "wells" : "mine", g.id, p, add, v * 1.6, v * gap * dear(c, g.id));
      } else {
        const add = need * gap * 0.3, v = worth(S, g.id, add); if (v < c.gdp * 0.0004) continue;
        const p = most(mine, function (q) { return Math.sqrt(q.pop) * (1 + Math.max(0, q.neg || 0) * 0.06) * (q.fact[g.id] ? 1.3 : 1) * (1 - q.dmg.fact) * (0.5 + X.hashStr(q.name + g.id)) * (site[q.id] ? 0.3 : 1); });
        if (p) put("plant", g.id, p, add, v * 0.7, v * 0.35 * gap * dear(c, g.id));
      }
    }
    const gg = GI.gas, gasGap = c.dem[gg] > 0 ? (c.dem[gg] - c.sup[gg]) / c.dem[gg] : 0;
    if (gasGap > 0.25 && c.gdp > 60) { const p = most(mine, function (q) { return Math.sqrt(q.pop) * (q.id === c.cap ? 0.5 : 1); }); put("reactor", null, p, 0.12, worth(S, "gas", c.dem[gg] * 0.12) * 5, worth(S, "gas", c.dem[gg] * 0.12) * gasGap * dear(c, "gas") * 1.4); }
    if (mine.length > 1) {
      const R = PW.regions(S, c).filter(function (r) { return S.p[r.p].ctl === c.id && r.p !== c.cap && S.p[r.p].pop > c.pop * 0.02 && c.memo["ln" + r.p] == null; })[0];
      if (R) put("line", null, S.p[R.p], 0, c.gdp * 0.0025, c.gdp * 0.0002 * (1 + Math.max(0, -R.v) * 0.05));
    }
    if (c.gdp > 250 && c.memo.games == null && !c.war.length && !states(S)) { const k = PW.biggestCity(S, c.id); if (k != null) put("games", null, S.p[k], 0, c.gdp * 0.003, c.gdp * 0.00012); }
    out.sort(function (a, b) { return b.s - a.s || a.p - b.p; });
    return out;
  }
  function start(S, c, q) {
    c.works = c.works || []; if (c.works.length >= 3) return { ok: false, why: "busy" };
    if (c.crisis || c.defaulted > 0) return { ok: false, why: "broke" };
    const w = { id: S.nextId++, k: q.k, g: q.g, p: q.p, add: q.add, cost: q.cost, paid: 0, start: S.day, due: S.day + q.days, by: c.leader.name, asked: 0 };
    c.works.push(w); if (q.k === "games") c.memo.games = S.day; if (q.k === "line") c.memo["ln" + q.p] = S.day;
    S.p[q.p].neg = Math.max(-8, (S.p[q.p].neg || 0) - 2); PW.feel(S, c, { work: 1.5 });
    logEv(S, c.id, "begun", { w: w.k, g: w.g, p: w.p, amt: w.cost });
    return { ok: true };
  }
  function drop(c, w) { c.works = c.works.filter(function (x) { return x !== w; }); }
  function open(S, c, w) {
    const p = S.p[w.p], F = w.k === "plant" ? p.fact : p.fac;
    drop(c, w); p.neg = Math.max(-10, (p.neg || 0) - 7);
    if (w.k === "reactor") { c.dBase[GI.gas] *= 1 - w.add; PW.feel(S, c, { biz: 3, city: 2, young: -2 }); }
    else if (w.k === "line") { c.prod *= 1.002; PW.feel(S, c, { work: 4, city: 3, farm: 2, biz: 3 }); }
    else if (w.k === "games") { c.rally += 6; c.heat.pride += 14; PW.feel(S, c, { young: 5, flag: 6, city: 2 }); for (const o of S.c) if (o.alive && o.id !== c.id && c.war.indexOf(o.id) < 0) rel(S, o.id, c.id, 2); PW.later(S, c, 260 + rnd(S) * 120, "stands", { p: w.p, cost: w.cost, who: w.by }); }
    else { F[w.g] = (F[w.g] || 0) + w.add; PW.feel(S, c, w.k === "fields" ? { farm: 6, poor: 2 } : { work: 5, biz: 2 }); }
    logEv(S, c.id, "built", { w: w.k, g: w.g, p: w.p, from: w.start, by: w.by === c.leader.name ? "" : w.by });
  }
  function worksDay(S, c) {
    if (!c.works || !c.works.length) return;
    for (const w of c.works.slice()) {
      const p = S.p[w.p];
      if (p.ctl !== c.id) { drop(c, w); logEv(S, c.id, "siteLost", { w: w.k, g: w.g, p: w.p }); continue; }
      if (c.strike && c.strike.who !== "farm" || p.prog > 20) { w.due++; continue; }                     // nobody is on the site today
      const left = Math.max(1, w.due - S.day), pay = Math.max(0, w.cost - w.paid) / left; w.paid = +(w.paid + pay).toFixed(5); spend(c, pay);
      const done = (S.day - w.start) / Math.max(1, w.due - w.start);
      // halfway in, somebody has to come and say it
      if (!w.asked && done > 0.45) {
        const bad = clamp(0.42 + c.scandal * 0.012 + (c.freedom < 45 ? 0.12 : 0) - (c.cab.treasury.comp - 1) * 0.4 + (w.cost > c.gdp * 0.005 ? 0.12 : 0), 0.15, 0.8);
        if (!human(c) || rnd(S) > bad) w.asked = 1;
        else if (PW.ask(S, c, "overrun", "treasury", { id: w.id, w: w.k, g: w.g, p: w.p, amt: w.more || (w.more = +(w.cost * (0.25 + rnd(S) * 0.4)).toPrecision(2)), paid: +w.paid.toPrecision(3) }, [{ label: "Pay it", act: { type: "overrun", id: w.id, v: 1 } }, { label: "Stop the work", act: { type: "overrun", id: w.id, v: 0 } }], 16, { pri: 2, lapse: 0 })) w.asked = 1;
      }
      if (S.day >= w.due) open(S, c, w);
    }
  }
  function halt(S, c, w) {
    drop(c, w); const p = S.p[w.p]; p.neg = (p.neg || 0) + 6; c.scandal += 1.5; PW.feel(S, c, { work: -4, biz: -1 });
    logEv(S, c.id, "halted", { w: w.k, g: w.g, p: w.p, amt: +w.paid.toPrecision(3) });
    if (human(c)) PW.later(S, c, 280 + rnd(S) * 140, "ruin", { p: w.p, w: w.k, g: w.g, amt: +w.paid.toPrecision(3), who: c.leader.name });
    return { ok: true };
  }
  function worksAsk(S, c) {
    if ((c.works || []).length >= 2 || c.crisis || c.war.length > 1 || c.yld > Math.max(8, c.yldHab) + 2) return null;
    const L = plans(S, c).filter(function (q) { return c.memo["wk" + q.k + (q.g || "")] == null || S.day - c.memo["wk" + q.k + (q.g || "")] > 500; }), q = L[0]; if (!q) return null;
    const i = q.g ? GI[q.g] : -1;
    const m = PW.ask(S, c, "works", "trade", { w: q.k, g: q.g, p: q.p, amt: q.cost, days: q.days, part: i >= 0 ? Math.round((1 - c.sup[i] / c.dem[i]) * 100) : 0 }, [{ label: "Build it", act: { type: "build", k: q.k, g: q.g } }, { label: "Not now", act: NOOP }], 24, { gap: 120 });
    if (m) c.memo["wk" + q.k + (q.g || "")] = S.day;
    return m;
  }

  // ============================================================ THE BUYER
  function buyerAsk(S, c) {
    if (c.deficit >= 0 || (c.sold || []).length >= 2) return null;
    const M = PW.geo(S), port = most(held(S, c), function (p) { return M.provs[p.id].coast > 0 && !(c.sold || []).some(function (q) { return q.p === p.id; }) ? p.pop * (p.id === c.cap ? 0.6 : 1) : 0; }); if (!port) return null;
    const L = S.c.filter(function (o) { return o.alive && o.id !== c.id && o.gdp > c.gdp * 0.4 && o.gdp > 150 && c.war.indexOf(o.id) < 0 && c.allies.indexOf(o.id) < 0 && c.sanctions.indexOf(o.id) < 0 && S.rel[o.id][c.id] > -25 && S.rel[o.id][c.id] < 45; });
    if (!L.length) return null;
    const o = pickOf(S, L), amt = +clamp(c.gdp * 0.004, 0.2, 40).toPrecision(2);
    return PW.ask(S, c, "buyer", "trade", { t: o.id, p: port.id, amt: amt }, [{ label: "Sell it", act: { type: "sell", t: o.id, p: port.id, amt: amt } }, { label: "It stays ours", act: NOOP }], 22, { gap: 420 });
  }

  // ============================================================ THE WATCHERS
  function rival(S, c) {
    const L = S.c.filter(function (o) { return o.alive && o.id !== c.id && o.gdp > 20 && S.rel[o.id][c.id] < 12 && c.allies.indexOf(o.id) < 0 && o.lord !== c.id && (PW.neighbours(S, c.id, o.id) || o.gdp > 800); });
    return L.length ? pickOf(S, L) : null;
  }
  function spyAsk(S, c) {
    const o = rival(S, c); if (!o || c.eyes && c.eyes[o.id] > S.day) return null;
    const M = PW.geo(S), p = most(held(S, c), function (q) { return (M.provs[q.id].coast > 0 ? 2 : 1) * q.pop; }); if (!p) return null;
    return PW.ask(S, c, "spy", "security", { t: o.id, p: p.id }, [{ label: "Send him home", act: { type: "spy", t: o.id, v: 0 } }, { label: "Make him ours", act: { type: "spy", t: o.id, v: 1 } }], 14, { gap: 210 });
  }
  function caughtAsk(S, c) {
    let id = -1; for (const k in c.eyes || {}) if (c.eyes[k] > S.day && S.c[k].alive) { id = +k; break; }
    if (id < 0) { if (c.budget.security < 1.2) return null; const o = rival(S, c); if (!o) return null; id = o.id; }
    const name = X.personName(function () { return rnd(S); }, c.pool);
    return PW.ask(S, c, "caught", "security", { t: id, name: name }, [{ label: "Make the trade", act: { type: "swap", t: id, v: 1 } }, { label: "Not one of ours", act: { type: "swap", t: id, v: 0, name: name } }], 14, { gap: 300, lapse: 1 });
  }

  // ============================================================ THE FEUD
  const QUARREL = [
    ["general", "treasury", "money", function (S, c) { return c.budget.military < 3 || c.yld > 5 ? 1 : 0.2; }],
    ["bank", "treasury", "presses", function (S, c) { return c.print > 0 || c.rateHold > 0 ? 2 : 0; }],
    ["trade", "general", "war", function (S, c) { return c.war.length ? 1.5 : c.sanctions.length ? 0.6 : 0; }],
    ["security", "trade", "door", function (S, c) { return (c.sold || []).length ? 1.2 : 0.4; }],
    ["treasury", "security", "budget", function (S, c) { return c.budget.security > 2 ? 0.8 : 0.2; }],
  ];
  function feudAsk(S, c) {
    let b = null, bv = 0.3;
    for (const q of QUARREL) {
      const A = c.cab[q[0]], B = c.cab[q[1]], cold = Math.max(0, 62 - A.loyalty) * 0.03 + A.ambition * 0.6 + Math.max(0, 60 - B.loyalty) * 0.01, v = q[3](S, c) * cold;
      if (v > bv && S.day - A.since > 60 && S.day - B.since > 60) { bv = v; b = q; }
    }
    if (!b) return null;
    return PW.ask(S, c, "feud", b[0], { a: b[0], b: b[1], over: b[2], name: c.cab[b[1]].name }, [{ label: { general: "Fire the General", treasury: "Fire the Secretary", security: "Fire the Director", trade: "Fire the envoy" }[b[1]], act: { type: "fire", role: b[1] } }, { label: "They both stay", act: { type: "feud", a: b[0], b: b[1] } }], 16, { gap: 260 });
  }

  // ============================================================ WHAT IT COMES BACK AS
  const E = PW.ECHO = PW.ECHO || {};
  const back = function (S, c, e, k, d) { logEv(S, c.id, "echo", Object.assign({ e: k, from: e.day, p: e.p }, d || {})); };
  // a plant kept open with public money: it found its feet, or it is back with its hand out and shuts anyway
  E.propped = function (S, c, e) {
    const p = S.p[e.p]; if (p.ctl !== c.id || !p.fact[e.g]) return;
    if (c.util[GI[e.g]] > 0.76) { p.fact[e.g] *= 1.03; p.neg = Math.max(-8, (p.neg || 0) - 5); PW.feel(S, c, { work: 4 }); back(S, c, e, "hiring", { g: e.g }); }
    else { p.fact[e.g] *= 0.88; p.neg = (p.neg || 0) + 6; c.heat.scandal += 6; PW.feel(S, c, { work: -4, biz: -2 }); back(S, c, e, "propped", { g: e.g }); }
  };
  E.spill = function (S, c, e) {
    if (S.p[e.p].ctl !== c.id || rnd(S) > 0.45) return;
    const p = S.p[e.p]; p.neg = (p.neg || 0) + 9; c.scandal += 3; c.heat.scandal += 8; PW.feel(S, c, { young: -6, city: -5, farm: -3 }); back(S, c, e, "spill", { g: e.g });
  };
  E.ruin = function (S, c, e) { S.p[e.p].neg = (S.p[e.p].neg || 0) + 4; c.scandal += 2; c.heat.scandal += 6; PW.feel(S, c, { city: -3, work: -3 }); back(S, c, e, "ruin", { w: e.w, g: e.g, amt: e.amt }); };
  E.stands = function (S, c, e) { c.scandal += 1.5; PW.feel(S, c, { city: -2, poor: -3 }); back(S, c, e, "stands"); };
  E.cell = function (S, c, e) { if (c.freedom > 30) { c.scandal += 4; c.heat.scandal += 9; } c.cab.security.loyalty = Math.max(0, c.cab.security.loyalty - 5); PW.feel(S, c, { flag: -6, city: -3 }); back(S, c, e, "cell", { t: e.t, name: e.name }); };
  // the owner of the port remembers whose company he is
  E.landlord = function (S, c, e) {
    const q = (c.sold || []).find(function (x) { return x.p === e.p && x.t === e.t; }), T = S.c[e.t]; if (!q || !T.alive) return;
    if (S.rel[c.id][e.t] > -12 && c.war.indexOf(e.t) < 0) { S.p[e.p].neg = Math.max(-8, (S.p[e.p].neg || 0) - 3); PW.feel(S, c, { work: 2, biz: 2 }); back(S, c, e, "landlordOk", { t: e.t }); PW.later(S, c, 300 + rnd(S) * 200, "landlord", { t: e.t, p: e.p, who: c.leader.name }); return; }
    if (!c.strike) c.strike = { cut: {}, port: 0.25, since: S.day, until: S.day + 40, pc: 0, who: "owner" };
    c.heat.pride += 4; PW.feel(S, c, { flag: -6, biz: -4 }); back(S, c, e, "landlord", { t: e.t });
    PW.ask(S, c, "seize", "trade", { t: e.t, p: e.p }, [{ label: "Take it back", act: { type: "seize", t: e.t, p: e.p } }, { label: "Wait them out", act: NOOP }], 14, { critical: true });
  };

  // ============================================================ THE QUIET DAYS
  /* Nothing on the desk and nobody at the door for a week: somebody comes.
     Weighted, so a country's own trouble decides who. */
  function knock(S, c) {
    if (S.day < 16 || S.day % 2 !== c.id % 2 || c.count || c.matters.length > 1) return;
    if (c.memo.asked != null && S.day - c.memo.asked < 8 || rnd(S) < 0.45) return;
    const L = [[petition, 4], [worksAsk, 1.6], [feudAsk, 0.9]].concat(states(S) ? [] : [[spyAsk, 0.8], [caughtAsk, c.eyes ? 0.7 : 0.25], [buyerAsk, 0.6]]);
    for (let n = 0; n < 3 && L.length; n++) {                                          // (whoever has no reason to come today lets the next one through)
      let t = 0; for (const q of L) t += q[1];
      let r = rnd(S) * t, i = 0; while (i < L.length - 1 && (r -= L[i][1]) > 0) i++;
      if (L.splice(i, 1)[0][0](S, c)) return;
    }
  }

  PW.plans = function (S, id) { return S.c[id] ? plans(S, S.c[id]).slice(0, 4) : []; };
  PW.use({
    name: "doors",
    country: function (S, c) { worksDay(S, c); if (human(c)) knock(S, c); },
    fallen: function (S, c) { for (const k in c.memo) if (/^(pt_|no_|wk)/.test(k)) delete c.memo[k]; },
    acts: {
      petition: function (S, c, T, a) {
        const P = PET[a.k]; if (!P) return { ok: false, why: "gone" };
        const d = Object.assign({}, a); if (d.u != null) d.t = d.u;
        const k = "no_" + P.g, n = c.memo[k] || 0;
        if (a.v) { P.ok(S, c, d); if (n) c.memo[k] = n - 1; } else { P.not(S, c, d, Math.min(3, n)); c.memo[k] = n + 1; }
        logEv(S, c.id, "pet", { what: a.k, ok: a.v ? 1 : 0, p: d.p, g: d.good, t: d.t, n: d.n, name: d.name, amt: d.amt, left: d.left });
        return { ok: true };
      },
      build: function (S, c, T, a) { const q = plans(S, c).find(function (x) { return x.k === a.k && (x.g || null) === (a.g || null); }); return q ? start(S, c, q) : { ok: false, why: "none" }; },
      halt: function (S, c, T, a) { const w = (c.works || []).find(function (x) { return x.id === a.id; }); return w ? halt(S, c, w) : { ok: false, why: "gone" }; },
      overrun: function (S, c, T, a) {
        const w = (c.works || []).find(function (x) { return x.id === a.id; }); if (!w) return { ok: false, why: "gone" };
        if (!a.v) return halt(S, c, w);
        const amt = w.more || +(w.cost * 0.4).toPrecision(2); w.cost = +(w.cost + amt).toPrecision(4); w.due += 35 + Math.floor(rnd(S) * 40);
        c.heat.scandal += 2; PW.feel(S, c, { biz: -1, old: -1 }); logEv(S, c.id, "late", { w: w.k, g: w.g, p: w.p, amt: amt });
        return { ok: true };
      },
      sell: function (S, c, T, a) {
        const p = S.p[a.p | 0]; if (!T || !p || p.ctl !== c.id || (c.sold || []).some(function (q) { return q.p === p.id; })) return { ok: false, why: "gone" };
        const amt = +clamp(c.gdp * 0.004, 0.2, 40).toPrecision(2);
        c.debt -= amt; (c.sold = c.sold || []).push({ p: p.id, t: T.id, day: S.day }); rel(S, c.id, T.id, 7); PW.feel(S, c, { flag: -7, biz: 4, work: -1 });
        if (human(c)) PW.later(S, c, 240 + rnd(S) * 200, "landlord", { t: T.id, p: p.id, who: c.leader.name });
        logEv(S, c.id, "sold", { t: T.id, p: p.id, amt: amt }); return { ok: true };
      },
      seize: function (S, c, T, a) {
        const q = (c.sold || []).find(function (x) { return x.p === (a.p | 0); }); if (!q) return { ok: false, why: "gone" };
        c.sold = c.sold.filter(function (x) { return x !== q; }); if (c.strike && c.strike.who === "owner") c.strike = null;
        rel(S, c.id, q.t, -20); if (PW.trustAdd) for (const o of S.c) if (o.alive && o.id !== c.id && o.gdp > 800) PW.trustAdd(S, o.id, c.id, o.id === q.t ? -25 : -5);
        c.yld += 0.4; c.heat.pride += 6; PW.feel(S, c, { flag: 8, work: 2, biz: -7 }); logEv(S, c.id, "seized", { t: q.t, p: q.p }); return { ok: true };
      },
      spy: function (S, c, T, a) {
        if (!T) return { ok: false, why: "target" };
        if (!a.v) { rel(S, c.id, T.id, -7); c.heat.pride += 2; if (c.eyes) delete c.eyes[T.id]; logEv(S, c.id, "expelled", { t: T.id }); return { ok: true }; }
        const s = c.cab.security;
        if (rnd(S) < clamp(0.3 + c.budget.security * 0.07 + (s.comp - 0.75) * 0.4, 0.2, 0.85)) { (c.eyes = c.eyes || {})[T.id] = S.day + 420; s.mood += 3; logEv(S, c.id, "turned", { t: T.id }); return { ok: true }; }
        rel(S, c.id, T.id, -15); logEv(S, c.id, "spyLost", { t: T.id }); return { ok: true };
      },
      swap: function (S, c, T, a) {
        if (!T) return { ok: false, why: "target" };
        const name = a.name || "", s = c.cab.security; if (c.eyes) delete c.eyes[T.id];
        if (a.v) { rel(S, c.id, T.id, 3); s.mood += 6; s.loyalty = Math.min(100, s.loyalty + 4); PW.feel(S, c, { flag: -1 }); logEv(S, c.id, "swap", { t: T.id }); }
        else { s.mood -= 6; s.loyalty = Math.max(0, s.loyalty - 7); rel(S, c.id, T.id, -5); logEv(S, c.id, "denied", { t: T.id }); PW.later(S, c, 230 + rnd(S) * 200, "cell", { t: T.id, name: name, who: c.leader.name }); }
        return { ok: true };
      },
      feud: function (S, c, T, a) {
        const A = c.cab[a.a], B = c.cab[a.b]; if (!A || !B) return { ok: false, why: "gone" };
        A.loyalty = Math.max(0, A.loyalty - 13); A.mood -= 6; B.loyalty = Math.min(100, B.loyalty + 5);
        // he said one of them goes. sometimes he means himself
        if (A.loyalty < 34 && rnd(S) < 0.5) { logEv(S, c.id, "resigned", { role: a.a, name: A.name }); c.scandal += 2; c.cab[a.a] = X.newMinister(S, a.a, c); }
        return { ok: true };
      },
    },
  });
  if (typeof module !== "undefined" && module.exports) module.exports = PW;
})(typeof globalThis !== "undefined" ? globalThis : this);
