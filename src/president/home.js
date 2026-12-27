/* ============================================================
   president/home.js — THE COUNTRY PUSHES BACK.

   Hangs on president/world.js by use().

   EIGHT KINDS OF PEOPLE, NOT ONE NUMBER. Workers, business, farmers,
     professionals, pensioners, the young, patriots, the poor. The same
     facts reach all of them (work, prices, the war, the police, the tax) and
     weigh differently on each; approval is what they add up to. On top of
     the facts each group has a leaning toward this leader and a memory of
     what he did to it (feel()), which fades over a couple of years, not
     weeks.
   THE HOUSE (c.leg: yours, the middle, theirs). You can move a little money
     by yourself; more than that is a vote two weeks off, and whether you
     have it depends on who likes the thing and how popular you are. It sends
     you bills of its own out of whatever is going wrong, and if you veto one
     two thirds of it wanted, you get it anyway. A prime minister lives only
     as long as it lets him. A president who has made enough of a mess is
     tried by it. A strongman decrees.
   THE COURTS (c.case). Put off a vote, send in the army, sack the bank: a
     judge reads it, weeks later. Obey, or do not, and be a different kind of
     country.
   THE UNIONS (c.strike). When pay falls behind prices a whole industry
     stops, and the market feels it.
   THE PRESS (c.sec). What you would rather nobody knew is on file. Things
     on file come out.
   THE CAMPAIGN (c.camp). Five months: a rival with a name and one thing to
     say about you, donors, towns, a debate, promises (c.oaths) that come due
     with your name on them; then three days of counting.
   Every other government lives under the same facts and the same vote; it is
   only asked nothing, because nobody is there to ask.

   PUBLIC  adds to CBZ.presWorld: GROUPS, feel(S, c, {group: +-}), voteShare,
     whip(S, c, key, value) (percent for it), regions(S, c), secret, contest,
     pledge, comps, house(S, c), and the acts budget, tax, trim, bill,
     postpone, cancelElections, crackdown, settle, ruling, story, stump,
     debate, donor, favor, promise, snap, faceVote, fightImpeach.
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};
  const PW = CBZ.presWorld || (typeof require === "function" ? require("./world.js") : null);
  const X = PW._, clamp = X.clamp, fin = X.fin, rnd = X.rnd, logEv = X.logEv, rel = X.rel, GI = PW.GI, GOODS = PW.GOODS;
  const human = function (c) { return c.human != null && !c.out; };
  function ask(S, c, kind, from, data, opts, days, o) { return PW.ask(S, c, kind, from, data, opts, days, o); }
  const NOOP = { type: "noop" };

  // ============================================================ THE PEOPLE
  const GROUPS = [
    { id: "work", name: "Workers" }, { id: "biz", name: "Business" }, { id: "farm", name: "Farmers" }, { id: "city", name: "Professionals" },
    { id: "old", name: "Pensioners" }, { id: "young", name: "The young" }, { id: "flag", name: "Patriots" }, { id: "poor", name: "The poor" },
  ];
  const IX = {}; GROUPS.forEach(function (g, i) { IX[g.id] = i; });
  const NGR = GROUPS.length;
  /* how hard each fact lands on each of them (one is average) */
  const FACTS = ["jobs", "prices", "growth", "short", "war", "land", "free", "order", "scandal", "tax", "welfare", "money", "pride"];
  const SENS = [
    /* work  */ [1.6, 1.2, 0.9, 1.1, 1.0, 0.9, 0.6, 0.9, 0.8, 0.9, 0.9, 0.9, 0.9],
    /* biz   */ [0.4, 0.7, 2.2, 0.8, 0.7, 0.8, 0.8, 1.2, 0.8, 2.4, 0.1, 2.0, 0.6],
    /* farm  */ [0.6, 1.1, 0.9, 1.0, 1.1, 1.2, 0.5, 0.9, 0.8, 1.1, 0.7, 0.8, 1.4],
    /* city  */ [0.7, 0.7, 1.2, 0.7, 1.1, 0.8, 2.6, 0.9, 1.8, 0.9, 0.8, 1.0, 0.5],
    /* old   */ [0.5, 1.5, 0.5, 1.2, 0.7, 1.1, 0.7, 1.5, 1.0, 0.7, 2.2, 1.3, 1.1],
    /* young */ [1.6, 1.0, 1.0, 0.9, 1.8, 0.7, 1.7, 0.4, 1.3, 0.5, 0.9, 0.8, 0.5],
    /* flag  */ [0.6, 0.8, 0.8, 0.8, 0.4, 1.8, 0.2, 1.6, 0.7, 1.0, 0.3, 0.8, 2.4],
    /* poor  */ [1.3, 1.6, 0.5, 1.8, 1.1, 0.9, 0.6, 0.8, 0.7, 0.2, 2.0, 0.9, 0.7],
  ];
  // what one more percent of the economy spent on each thing (or taken in tax) is to each of them
  const LIKE = {
    military: { flag: 2.4, old: 0.5, work: 0.4, young: -1.5, city: -0.8 }, security: { flag: 1.5, old: 1.4, biz: 0.8, young: -2, city: -1.6 },
    infra: { work: 2, farm: 1.6, city: 1.4, biz: 1.4, poor: 0.8 }, industry: { work: 2.2, biz: 2.2, flag: 0.6 }, welfare: { poor: 2.6, old: 2.4, work: 1.2, young: 0.5, biz: -1.2 },
    research: { city: 2.4, young: 1.4, biz: 1 }, missile: { flag: 2, old: 0.6, young: -0.8 },
    tax: { biz: -1.6, farm: -1.1, work: -1, flag: -1, city: -0.9, old: -0.4, young: -0.4, poor: -0.1 }, freedom: { city: 0.9, young: 0.8, flag: -0.5, old: -0.3 }, scandal: { city: -0.6, young: -0.4, work: -0.3 },
  };
  function weights(c) {
    const r = clamp(c.gdp / Math.max(0.001, c.pop) / 50, 0.02, 1.1);
    const w = [0.24, 0.05 + 0.03 * r, 0.03 + 0.2 * Math.max(0, 1 - r), 0.08 + 0.12 * r, 0.07 + 0.14 * r, 0.24 - 0.1 * r, 0.13, 0.22 - 0.13 * r];
    const t = w.reduce(function (a, b) { return a + b; }, 0);
    return w.map(function (v) { return +(v / t).toFixed(4); });
  }
  // who was ever going to like a man like this
  function leaning(c) {
    const L = c.leader, a = L.aggr - 0.4, u = L.auth - 0.35, p = L.prot - 0.5;
    const l = [10 * p - 2 * u, -12 * p + 2 * a, 6 * p + 5 * u, -16 * u - 8 * a, 5 * u, -13 * u - 11 * a, 15 * a + 11 * u, 2 * p];
    let m = 0; for (let i = 0; i < NGR; i++) m += l[i] * c.gw[i];
    return l.map(function (v) { return +(v - m).toFixed(1); });
  }
  function settle8(c) {                                 // a new country, or a new man in the chair
    c.gw = c.gw || weights(c); c.lean = leaning(c); c.sent = [0, 0, 0, 0, 0, 0, 0, 0];
    c.grp = c.lean.map(function (l) { return +clamp(c.approval + l, 3, 97).toFixed(2); });
    c.approval = sum8(c); c.agg = c.approval; c.apprBias = null;
  }
  function sum8(c) { let a = 0; for (let i = 0; i < NGR; i++) a += c.gw[i] * c.grp[i]; return a; }
  /* FEEL: something was done to somebody and he will remember it. The numbers
     are points of support in that group: a third of it today, the rest over
     the weeks, and then it fades over a year or two. */
  function feel(S, c, d) {
    if (!c.grp) settle8(c);
    for (const k in d) {
      const i = IX[k]; if (i == null || !d[k]) continue;
      c.sent[i] = +clamp(c.sent[i] + d[k], -30, 30).toFixed(3);
      const was = c.grp[i]; c.grp[i] = clamp(was + d[k] * 0.35, 1, 99);
      const m = c.gw[i] * (c.grp[i] - was); c.approval += m; c.agg += m;
    }
  }
  function feelLaw(S, c, k, d) { const L = LIKE[k], o = {}; for (const g in L) o[g] = clamp(L[g] * d * 0.9, -14, 14); feel(S, c, o); }
  /* THE FACTS, as points of national approval (the same numbers for all). What
     people are USED TO counts: South Africa lives with 32% out of work and
     Turkey with 30% inflation; what moves a voter is it getting WORSE than he
     knows. The norms drift toward today over a few years. */
  const V = new Float64Array(FACTS.length);
  function comps(S, c, occ, shortages) {
    const dem = c.regime === "democracy", H = c.heat, uN = Math.max(5, Math.min(30, c.uHab || c.u)), iN = Math.max(2.5, c.inflHab || c.infl);
    V[0] = -2.0 * (c.u - uN);
    V[1] = -1.4 * Math.max(0, c.infl - iN) - H.prices * 0.3;
    V[2] = 0.9 * clamp((c.growth || 0) * 100, -10, 6);
    V[3] = -shortages * 25;
    V[4] = -Math.min(18, c.warDays / 40) - H.war * 0.2;
    V[5] = -occ * 60 + Math.min(10, c.gained * 1.5) - Math.min(20, c.lost * 2.5);
    V[6] = -(dem ? Math.max(0, 60 - c.freedom) * 0.25 + H.crackdown * 0.15 : H.crackdown * 0.04);
    V[7] = -c.unrest * 0.12;
    V[8] = -c.scandal - H.scandal * 0.25;
    V[9] = -(c.tax - 30) * 0.5;
    V[10] = (c.budget.welfare - 13) * 0.6;
    V[11] = -(c.defaulted > 0 ? 10 * c.defaulted : 0) - (c.crisis ? 6 : 0) - S.fear * 8;
    V[12] = c.rally + H.pride * 0.2;
    return V;
  }
  // the same facts for the page that explains them: [{ k, v }] in points of approval, the heaviest first
  function facts(S, c) {
    const F = comps(S, c, PW.occupiedShare(S, c), shortOf(c));
    return FACTS.map(function (k, i) { return { k: k, v: +F[i].toFixed(1) }; }).filter(function (f) { return Math.abs(f.v) >= 0.5; }).sort(function (a, b) { return Math.abs(b.v) - Math.abs(a.v); });
  }
  function shortOf(c) { return (1 - c.fill[GI.food]) * 1.2 + (1 - c.fill[GI.fuel]) * 0.8 + (1 - c.fill[GI.gas]) * 0.4; }

  function peopleSay(S, c) {
    if (!c.grp) settle8(c);
    if (c.uHab == null) { c.uHab = c.u; c.inflHab = c.infl; }
    c.uHab += (c.u - c.uHab) * 0.0012; c.inflHab += (c.infl - c.inflHab) * 0.0012;
    const occ = PW.occupiedShare(S, c), shortages = shortOf(c), F = comps(S, c, occ, shortages);
    let base = 52; for (let k = 0; k < F.length; k++) base += F[k];
    // everything the numbers do not hold (a face, a party, a war at home) is
    // in the leader's real approval on day one; it fades over years
    if (c.apprBias == null) c.apprBias = c.approval - base;
    c.apprBias *= 0.9994;
    // whatever else moved the number today moved everybody
    const ext = c.approval - c.agg;
    for (let i = 0; i < NGR; i++) {
      let a = 52 + c.apprBias + c.lean[i] + c.sent[i];
      for (let k = 0; k < F.length; k++) {
        if (!F[k]) continue;
        let bar = 0; for (let j = 0; j < NGR; j++) bar += c.gw[j] * SENS[j][k];
        a += F[k] * SENS[i][k] / bar;
      }
      const g = c.grp[i] + ext;
      c.grp[i] = +clamp(fin(g + (clamp(a, 2, 97) - g) * 0.025, 40), 1, 99).toFixed(3);
      c.sent[i] = Math.abs(c.sent[i]) < 0.05 ? 0 : +(c.sent[i] * 0.9985).toFixed(3);
    }
    c.approval = clamp(sum8(c), 1, 99); c.agg = c.approval;
    c.rally *= 0.985; c.scandal *= 0.99;
    // ---- the street: what they will not put up with, minus what holds them down
    const sec = c.budget.security, uN = Math.max(5, Math.min(30, c.uHab));
    let worst = 100; for (let i = 0; i < NGR; i++) worst = Math.min(worst, c.grp[i]);
    // (where they can vote him out, most of them wait for the day)
    let U = 6 + Math.max(0, c.u - uN) * 2 + Math.max(0, 50 - c.approval) * (c.elections && c.freedom > 45 ? 0.6 : 1.25) + shortages * 30 + c.anger - sec * 4 + Math.max(0, 40 - c.freedom) * (sec < 2 ? 0.35 : 0.1)
      + c.heat.crackdown * 0.3 + c.heat.prices * 0.3 + c.heat.scandal * 0.15 + Math.max(0, 18 - worst) * 0.5;
    if (c.martial) U = Math.min(U, 25);
    c.unrest += (clamp(U, 0, 100) - c.unrest) * 0.03;
    c.anger *= 0.995;
    if (sec > 3.2) c.freedom = Math.max(0, c.freedom - (sec - 3.2) * 0.004);
    else if (c.regime !== "autocracy" && c.freedom < 85) c.freedom += 0.002;
    // the army's hold: every time it is the army that keeps you in the chair,
    // the army learns it could keep somebody else there
    const ap = 12 + c.budget.military * 4 + (c.regime === "autocracy" ? 15 : 0) + (c.martial ? 30 : 0) + (c.war.length ? 8 : 0);
    c.armyPower = clamp(c.armyPower + (clamp(ap, 0, 100) - c.armyPower) * 0.003, 0, 100);
    if (c.martial) { c.martial++; c.freedom = Math.max(0, c.freedom - 0.01); c.heat.crackdown = Math.max(c.heat.crackdown, 10); }
  }
  /* HOLLER: what the country is saying. Heat per topic, fed by what really
     happened this day (prices, the war, crackdowns, leaks, a plot found
     out, a victory) and by what the president posts. Heat is not a second
     approval: it is how loud each real thing is, and approval, the street
     and the world's opinion all read it. holler.js turns the same heat and
     the same log into the posts you read. */
  function hollerDay(c) {
    const H = c.heat, shortage = (1 - c.fill[GI.food]) + (1 - c.fill[GI.fuel]) * 0.7;
    H.prices += Math.max(0, c.infl - Math.max(3.5, (c.inflHab || 0) * 0.8)) * 0.015 + shortage * 0.6 + (c.fx < 0.8 ? (0.8 - c.fx) * 0.2 : 0);
    H.war += c.war.length ? 0.04 + Math.min(0.5, c.lost * 0.05) : 0;
    H.pride += c.war.length && c.gained > c.lost ? 0.03 : 0;
    H.scandal = Math.max(H.scandal, c.scandal * 0.8);
    H.prices *= 0.97; H.war *= 0.985; H.crackdown *= 0.99; H.scandal *= 0.985; H.plot *= 0.993; H.pride *= 0.98;
    for (const k in H) H[k] = clamp(fin(H[k], 0), 0, 60);
  }
  // coups and revolutions; true when he is gone
  function chairDay(S, c) {
    const gen = c.cab.general, who = c.leader;
    c.coupRisk = clamp((40 - gen.loyalty) / 40, 0, 1) * gen.ambition * (0.3 + c.armyPower / 55) * (0.4 + c.unrest / 80) * clamp(1.4 - c.budget.security / 4, 0.2, 1.4)
      + (c.armyPower > 70 && gen.loyalty < 50 ? 0.08 : 0);
    if (c.coupRisk > 0.05 && rnd(S) < c.coupRisk * 0.004) X.coupAttempt(S, c);
    if (c.leader !== who) return true;
    if (c.unrest > 92) { c.memo.riot = (c.memo.riot || 0) + 1; if (c.memo.riot > 45) { X.fall(S, c, "revolution"); return true; } }
    else c.memo.riot = 0;
    return false;
  }

  /* ONE PLACE AT A TIME: what each region makes of him, from what is in it.
     Derived, never stored: how its plants are running, what fell on it, and
     whether anybody came (p.neg, shocks.js). [{ p, v }], the angriest first. */
  function regions(S, c) {
    const out = [];
    for (const k of PW.idx(S).own[c.id]) {
      const p = S.p[k]; if (p.ctl !== c.id) { out.push({ p: k, v: -30 }); continue; }
      let work = 0, n = 0; for (const g in p.fact) { const q = p.fact[g] * GOODS[GI[g]].P0; work += (c.util[GI[g]] - 0.82) * q; n += q; if (c.strike && c.strike.cut && c.strike.cut[g]) work -= 0.15 * q; }
      let v = (n > 0 ? work / n * 45 : 0) - (p.neg || 0) - p.dmg.city * 35 - p.dmg.power * 22 - p.dmg.fact * 15 - p.dmg.nuke * 60 - (p.prog > 0 ? 14 : 0);
      if (p.fac.grain && c.har != null) v += (c.har - 1) * 25;
      v += (X.hashStr(c.key + p.name) - 0.5) * 9;       // some places never vote for anybody like him, and some always do
      out.push({ p: k, v: +clamp(v, -40, 25).toFixed(1) });
    }
    return out.sort(function (a, b) { return a.v - b.v || a.p - b.p; });
  }

  // ============================================================ THE HOUSE
  const PARL = /prime|chancellor|premier|taoiseach/i;
  function parl(c) { return PARL.test(c.leader.title || ""); }
  function house(S, c) { return PW.scen(S).kind === "states" ? "the legislature" : c.key === "usa" ? "Congress" : parl(c) ? "Parliament" : "the assembly"; }
  function seats(S, c) {
    if (!c.elections) { c.leg = null; return null; }
    if (!c.leg) { const g = Math.round(clamp(47 + (c.approval - 45) * 0.3 + (rnd(S) - 0.5) * 12, 30, 62)); c.leg = { g: g, m: Math.round((100 - g) * (0.14 + rnd(S) * 0.2)), mid: 0 }; }
    return c.leg;
  }
  function popOf(c, fx) { let t = 0; for (const k in fx) { const L = LIKE[k]; if (!L) continue; for (const g in L) t += L[g] * fx[k] * c.gw[IX[g]]; } return t; }
  function count(c, fx, mine) {                         // percent of the house for it
    const L = c.leg, pop = clamp(popOf(c, fx), -6, 6), mood = c.approval - 50;
    let cost = 0; for (const k in fx) if (c.budget[k] != null) cost += fx[k]; else if (k === "tax") cost -= fx[k];
    const thrift = c.yld > Math.max(6, c.yldHab) + 1 && cost > 0 ? 0.16 : c.crisis && cost < 0 ? -0.14 : 0;
    const y = L.g * clamp((mine ? 0.86 : 0.45) + mood * 0.003 + pop * 0.03 - thrift * 0.5, 0.05, 0.99)
      + L.m * clamp(0.48 + mood * 0.006 + pop * 0.09 - thrift, 0.02, 0.97) + (100 - L.g - L.m) * clamp((mine ? 0.12 : 0.42) + mood * 0.003 + pop * 0.06 - thrift, 0.01, 0.9);
    return clamp(y, 2, 97);
  }
  // what you may move without asking anybody (more of it for the army when there is a war)
  function room(c, k) { return k === "tax" ? 1 : Math.max(0.35, c.voted[k] * 0.08) * (c.war.length && (k === "military" || k === "missile" || k === "security") ? 3 : 1); }
  function lawOf(c, k) { return k === "tax" ? c.tax : c.law[k]; }
  function whip(S, c, k, v) { if (!c.leg) return 100; const fx = {}; fx[k] = v - lawOf(c, k); return Math.round(count(c, fx, true)); }
  function filed(S, c, k) { return (S.echo || []).some(function (e) { return e.k === k && e.c === c.id; }); }
  function setLaw(S, c, k, v) {
    const was = lawOf(c, k), d = v - was; if (!d) return;
    if (k === "tax") { c.tax = v; feelLaw(S, c, "tax", d * 0.6); return; }
    c.law[k] = +v.toFixed(2); feelLaw(S, c, k, d);
    if (k === "military") c.cab.general.mood += d * 3;
    if (k === "security") c.cab.security.mood += d * 3;
    // a cut is quiet for a year
    if (!human(c)) return;
    const who = c.leader.name;
    if (k === "infra" && d <= -0.4 && !filed(S, c, "bridge")) PW.later(S, c, 300 + rnd(S) * 170, "bridge", { v0: was, who: who });
    if (k === "infra" && d >= 0.45 && !filed(S, c, "opened")) PW.later(S, c, 330 + rnd(S) * 150, "opened", { v0: was, who: who });
    if (k === "welfare" && d <= -0.8 && !filed(S, c, "ward")) PW.later(S, c, 240 + rnd(S) * 200, "ward", { v0: was, who: who });
    if (k === "research" && d >= 0.45 && !filed(S, c, "lab")) PW.later(S, c, 380 + rnd(S) * 200, "lab", { v0: was, who: who });
  }
  /* MOVE MONEY. Inside the room it is done; past it, it is a vote. A strongman
     has all the room there is; the other governments stay inside theirs. */
  function move(S, c, k, v) {
    v = k === "tax" ? clamp(Math.round(v), 5, 60) : +clamp(v, 0, k === "welfare" ? 30 : 15).toFixed(2);
    c.votes = (c.votes || []).filter(function (q) { return q.k !== k; });
    if (v === lawOf(c, k)) return { ok: true };
    const was = k === "tax" ? c.votedTax : c.voted[k], r = room(c, k) + 1e-6;
    if (!c.leg || Math.abs(v - was) <= r) { setLaw(S, c, k, v); if (!c.leg) { if (k === "tax") c.votedTax = v; else c.voted[k] = v; } return { ok: true }; }
    if (!human(c)) { setLaw(S, c, k, k === "tax" ? Math.round(clamp(v, was - r, was + r)) : +clamp(v, was - r, was + r).toFixed(2)); return { ok: true }; }
    c.votes.push({ k: k, v: v, due: S.day + 12 + Math.floor(rnd(S) * 5) });
    logEv(S, c.id, "tabled", { what: k, v: v, up: v > lawOf(c, k) ? 1 : 0 });
    return { ok: true, vote: true };
  }
  function votesDay(S, c) {
    if (!c.votes || !c.votes.length) return;
    for (const q of c.votes.slice()) {
      const yes = whip(S, c, q.k, q.v), up = q.v > lawOf(c, q.k);
      if (S.day < q.due) {
        if (yes < 50 && !q.told && q.due - S.day < 10) { q.told = 1; ask(S, c, "budgetVote", "treasury", { what: q.k, v: q.v, up: up ? 1 : 0, yes: yes, days: q.due - S.day }, [{ label: "Cut it in half", act: { type: "trim", k: q.k } }, { label: "Let them vote", act: NOOP }], Math.max(2, q.due - S.day - 1), { critical: true }); }
        continue;
      }
      c.votes = c.votes.filter(function (x) { return x !== q; });
      const got = Math.round(clamp(yes + (rnd(S) - 0.5) * 9, 3, 97)), ok = got >= 50;
      if (ok) { setLaw(S, c, q.k, q.v); if (q.k === "tax") c.votedTax = q.v; else c.voted[q.k] = q.v; }
      else { c.approval -= 1.2; c.leg.g = Math.max(20, c.leg.g - 1); }
      logEv(S, c.id, "voted", { what: q.k, v: q.v, up: up ? 1 : 0, yes: got, ok: ok ? 1 : 0 });
    }
  }
  // the bills it sends on its own: each from something that is wrong
  const BILLS = [
    { id: "taxcut", name: "Tax Relief Act", fx: { tax: -3 }, w: function (S, c) { return 0.6 + Math.max(0, c.tax - 33) * 0.2; } },
    { id: "infra", name: "National Infrastructure Act", fx: { infra: 1 }, w: function (S, c) { return 0.6 + Math.max(0, 2.6 - c.law.infra) + (c.u > (c.uHab || 9) + 1 ? 1 : 0); } },
    { id: "defense", name: "Defense Authorization Act", fx: { military: 0.8 }, w: function (S, c) { return c.war.length ? 2 : PW.threat && PW.threat(S, c).v > 0.7 ? 1.4 : 0.4; } },
    { id: "care", name: "Health Security Act", fx: { welfare: 1.5 }, w: function (S, c) { return 0.7 + Math.max(0, 45 - c.grp[IX.poor]) * 0.05 + (S.flu && S.flu.named ? 1.5 : 0); } },
    { id: "police", name: "Public Order Act", fx: { security: 0.8, freedom: -4 }, w: function (S, c) { return c.unrest > 35 ? 2 : 0.3; } },
    { id: "science", name: "Research Futures Act", fx: { research: 0.6 }, w: function () { return 0.5; } },
    { id: "austerity", name: "Balanced Budget Act", fx: { welfare: -2, infra: -0.5 }, w: function (S, c) { return c.yld > Math.max(6, c.yldHab) + 0.7 || c.crisis ? 2.4 : -c.deficit / Math.max(1, c.gdp) > 0.06 ? 1.2 : 0.1; } },
    { id: "press", name: "Open Press Act", fx: { freedom: 6, security: -0.3 }, w: function (S, c) { return c.freedom < 70 || c.heat.crackdown > 6 ? 1.6 : 0.15; } },
    { id: "shield", name: "Missile Shield Act", fx: { missile: 0.5 }, w: function (S, c) { return c.war.length ? 1.2 : 0.25; } },
    { id: "plants", name: "Industrial Renewal Act", fx: { industry: 0.8 }, w: function (S, c) { return 0.4 + Math.max(0, 44 - c.grp[IX.work]) * 0.06; } },
    { id: "taxup", name: "Revenue Act", fx: { tax: 3 }, w: function (S, c) { return -c.deficit / Math.max(1, c.gdp) > 0.06 ? 1.5 : 0.1; } },
    { id: "vets", name: "Veterans Care Act", fx: { welfare: 0.6 }, w: function (S, c) { return c.dead > 800 ? 1.8 : 0; } },
    { id: "ethics", name: "Clean Government Act", fx: { scandal: -8, freedom: 2 }, w: function (S, c) { return c.scandal > 7 ? 2.2 : 0; } },
  ];
  function billFor(S, c) {
    let t = 0; const w = BILLS.map(function (b) { const v = b.id === c.memo.lastBill ? 0 : b.w(S, c); t += v; return v; });
    let r = rnd(S) * t, i = 0; while (i < BILLS.length - 1 && (r -= w[i]) > 0) i++;
    const b = BILLS[i], yes = Math.round(clamp(Math.max(51, count(c, b.fx, false) + 8 + rnd(S) * 14), 51, 86));
    c.memo.lastBill = b.id;
    return { bill: b.id, name: b.name, fx: b.fx, pop: +popOf(c, b.fx).toFixed(1), yes: yes, no: 100 - yes, house: house(S, c) };
  }
  function enact(S, c, fx) {
    for (const k in fx) {
      if (k === "freedom") { c.freedom = clamp(c.freedom + fx[k], 0, 100); feelLaw(S, c, k, fx[k] * 0.4); }
      else if (k === "scandal") { c.scandal = Math.max(0, c.scandal + fx[k]); c.heat.scandal = Math.max(0, c.heat.scandal + fx[k]); feelLaw(S, c, k, fx[k] * 0.4); }
      else { const v = k === "tax" ? clamp(c.tax + fx[k], 5, 60) : Math.max(0, +(c.law[k] + fx[k]).toFixed(2)); setLaw(S, c, k, v); if (k === "tax") c.votedTax = v; else c.voted[k] = v; }
    }
  }
  // a prime minister's own benches, and a president's trial
  function confidenceWeek(S, c) {
    const L = c.leg; if (!L || c.camp || c.count) return false;
    if (parl(c) && c.nextElection - S.day > 60) {
      const p = clamp((33 - c.approval) * 0.0022 * (1 + c.scandal / 15) * (L.g < 50 ? 1.6 : 0.8), 0, 0.06);
      if (p > 0 && rnd(S) < p) {
        if (!human(c)) { if (rnd(S) < 0.7) { X.fall(S, c, "confidence"); return true; } return false; }
        ask(S, c, "confidence", "aide", { yes: Math.round(standing(c)), house: house(S, c) }, [{ label: "Face the vote", act: { type: "faceVote" } }, { label: "Call an election", act: { type: "snap" } }], 9, { critical: true, gap: 200, lapse: 0 });
      }
    } else if (!parl(c) && human(c) && c.scandal > 17 && L.g < 60) {
      if (rnd(S) < (c.scandal - 14) * 0.012) ask(S, c, "impeach", "aide", { house: house(S, c), yes: 100 - L.g }, [{ label: "Fight it", act: { type: "fightImpeach" } }, { label: "Resign", act: { type: "resign" } }], 12, { critical: true, gap: 320, lapse: 0 });
    }
    return false;
  }
  function standing(c) { const L = c.leg; return clamp(L.g * clamp(0.9 + (c.approval - 30) * 0.006 - c.scandal * 0.01, 0.3, 0.99) + L.m * clamp(0.35 + (c.approval - 30) * 0.012, 0.02, 0.9) + 1, 0, 99); }

  // ============================================================ THE COURTS
  const AGAINST = { postpone: 0.35, cancel: 0.42, martial: 0.28, bankFired: 0.22, crackdown: 0.06, shut: -0.08 };
  function contest(S, c, kind, d) {
    if (AGAINST[kind] == null || c.case || c.freedom < 32 || (c.defied || 0) >= 3) return;
    if (kind === "crackdown" && rnd(S) < 0.5) return;
    c.case = Object.assign({ k: kind, due: S.day + 18 + Math.floor(rnd(S) * 24) }, d || {});
  }
  function courtDay(S, c) {
    const Q = c.case; if (!Q || S.day < Q.due) return;
    c.case = null;
    const p = clamp(0.25 + (c.freedom - 40) * 0.01 + AGAINST[Q.k] - (c.approval - 50) * 0.004, 0.05, 0.93);
    if (rnd(S) >= p) { if (human(c)) logEv(S, c.id, "ruling", { what: Q.k, ok: 1 }); return; }
    if (human(c)) { logEv(S, c.id, "ruling", { what: Q.k, ok: 0 }); ask(S, c, "ruling", "aide", { what: Q.k, name: Q.name || null }, [{ label: "Obey it", act: { type: "ruling", v: 1, k: Q.k, name: Q.name || null } }, { label: "Ignore it", act: { type: "ruling", v: 0, k: Q.k } }], 14, { critical: true, lapse: 0 }); return; }
    PW.apply(S, { type: "ruling", c: c.id, v: rnd(S) > c.leader.auth ? 1 : 0, k: Q.k, name: Q.name || null });
  }

  // ============================================================ THE UNIONS
  function unionsMonth(S, c) {
    if (c.strike || c.crisis > 30) return;
    const gap = c.infl - Math.max(2.5, c.inflHab || 2.5), p = (Math.max(0, gap - 1) * 0.012 + Math.max(0, 40 - c.grp[IX.work]) * 0.0045) * (c.freedom < 35 ? 0.3 : 1) * (c.war.length ? 0.35 : 1) * (c.martial ? 0.1 : 1);
    if (rnd(S) < Math.min(0.22, p)) walkout(S, c, Math.max(3, Math.round(gap + 3)));
  }
  function walkout(S, c, pc) {
    if (c.strike) return;
    let g = "steel", bv = 0; for (const m of PW.MADE) { const v = c.sup[GI[m]] * S.P[GI[m]]; if (v > bv && m !== "arms") { bv = v; g = m; } }
    const sea = PW.idx(S).own[c.id].some(function (k) { return PW.geo(S).provs[k].coast > 0; }), port = sea && rnd(S) < 0.35;
    const cut = {}; if (!port) cut[g] = 0.45;
    c.strike = { cut: cut, port: port ? 0.35 : 0, since: S.day, until: S.day + 24 + Math.floor(rnd(S) * 34), pc: pc };
    logEv(S, c.id, "walkout", { g: port ? "port" : g, pc: c.strike.pc });
    if (human(c)) ask(S, c, "strike", "treasury", { g: port ? "port" : g, pc: c.strike.pc }, [{ label: "Meet their terms", act: { type: "settle" } }, { label: "Hold out", act: NOOP }], 18, { pri: 2 });
  }
  function strikeDay(S, c) {
    const K = c.strike; if (!K) return;
    if (S.day < K.until) { if (!human(c) && S.day % 7 === c.id % 7 && rnd(S) < (c.approval < 40 ? 0.3 : 0.12)) PW.apply(S, { type: "settle", c: c.id }); return; }
    // (tractors go home for the harvest, an owner opens his port again: nobody was broken)
    c.strike = null; if (!K.who) feel(S, c, { work: -5, biz: 2 }); logEv(S, c.id, "strikeOver", { won: 0, who: K.who || "" });
  }

  // ============================================================ THE PRESS
  // something he would rather nobody knew. It keeps.
  function secret(S, c, k, w, d) {
    if (!human(c)) return;
    (c.sec || (c.sec = [])).push(Object.assign({ k: k, w: +w.toFixed(1), day: S.day }, d || {}));
    if (c.sec.length > 6) c.sec.shift();
  }
  function pressWeek(S, c) {
    if (!c.sec || !c.sec.length) return;
    for (const s of c.sec) {
      const p = s.w * 0.0024 * clamp(c.freedom / 70, 0.15, 1.3) * (S.day - s.day > 40 ? 1 : 0.25);
      if (rnd(S) >= p) continue;
      if (!ask(S, c, "story", "aide", { what: s.k, from: s.day, p: s.p, t: s.t, name: s.name }, [{ label: "Get ahead of it", act: { type: "story", v: 1, d: s.day, k: s.k } }, { label: "Kill the story", act: { type: "story", v: 0, d: s.day, k: s.k } }], 8, { critical: true, lapse: 0 })) continue;
      return;
    }
  }
  function publish(S, c, s, f) {
    c.sec = c.sec.filter(function (x) { return x !== s; });
    c.scandal += s.w * 1.1 * f; c.heat.scandal += s.w * 2 * f; feel(S, c, { city: -s.w * 0.5 * f, young: -s.w * 0.3 * f, old: -s.w * 0.2 * f });
    if (s.k === "quietArms" && s.t != null) for (const e of S.c[s.t].war) rel(S, e, c.id, -14);
    if (s.p != null && S.p[s.p]) S.p[s.p].neg = (S.p[s.p].neg || 0) + s.w;
    logEv(S, c.id, "expose", { what: s.k, from: s.day, p: s.p, t: s.t, name: s.name, own: f < 1 ? 1 : 0 });
  }

  // ============================================================ PROMISES, WITH A DATE ON THEM
  // k: prices (down a point), jobs (more of them), taxes (not up), peace (no war of ours), care (welfare not cut)
  function pledge(S, c, k, days) {
    const O = c.oaths || (c.oaths = []);
    if (O.some(function (o) { return o.k === k; })) return false;
    O.push({ k: k, day: S.day, due: S.day + Math.round(days || 300), v0: +(k === "prices" ? c.infl : k === "jobs" ? c.u : k === "taxes" ? c.tax : k === "care" ? (c.law || c.budget).welfare : 0).toFixed(2) });
    return true;
  }
  function oathsDay(S, c) {
    if (!c.oaths || !c.oaths.length) return;
    for (const o of c.oaths.slice()) {
      const now = o.k === "taxes" ? c.tax > o.v0 : o.k === "care" ? c.law.welfare < o.v0 - 0.25 : o.k === "peace" ? !!o.war : false;
      if (!now && S.day < o.due) continue;
      const kept = !now && (o.k === "prices" ? c.infl <= o.v0 - 1 || c.infl < 2.5 : o.k === "jobs" ? c.u <= o.v0 - 0.3 : true);
      c.oaths = c.oaths.filter(function (x) { return x !== o; });
      if (kept) { c.heat.pride += 6; feel(S, c, { work: 3, old: 3, city: 3, poor: 3, farm: 2, flag: 2 }); if (c.camp) c.camp.mom += 1.5; }
      else { c.scandal += 5; c.heat.scandal += 10; feel(S, c, { work: -4, old: -4, city: -5, poor: -4, young: -3, farm: -3 }); if (c.camp) c.camp.mom -= 2.5; }
      logEv(S, c.id, kept ? "kept" : "broken", { what: o.k, from: o.day });
    }
  }

  // ============================================================ THE CAMPAIGN AND THE COUNT
  /* What the incumbent gets: halfway between even and what they think of him,
     the campaign, and whatever an unfree country's count adds. */
  function voteShare(S, c) {
    return 51 + (c.approval - 50) * 0.65 + (c.camp ? c.camp.mom - c.camp.str + 3 : 0) + Math.max(0, 60 - c.freedom) * 0.55;
  }
  const PLANK = { jobs: "jobs", growth: "jobs", prices: "prices", short: "prices", war: "war", land: "war", free: "press", order: "order", scandal: "scandal", tax: "tax", welfare: "care", money: "debt", pride: "order" };
  function plank(S, c) {                                // the one thing the other side has to say
    const F = comps(S, c, PW.occupiedShare(S, c), shortOf(c)); let k = 1, v = 0;
    for (let i = 0; i < F.length; i++) if (F[i] < v) { v = F[i]; k = i; }
    return PLANK[FACTS[k]];
  }
  function campaign(S, c) {
    const left = c.nextElection - S.day;
    if (!c.camp) {
      if (!c.elections || c.martial || left > 150 || left < 20 || c.count) return;
      c.camp = { day: S.day, name: X.personName(function () { return rnd(S); }, c.pool), say: plank(S, c), mom: 0, str: +(1.5 + rnd(S) * 4 + Math.max(0, 45 - c.approval) * 0.05).toFixed(1), done: {} };
      logEv(S, c.id, "rival", { name: c.camp.name, say: c.camp.say });
      return;
    }
    const Q = c.camp, D = Q.done; Q.mom = +(Q.mom * 0.988).toFixed(3); Q.left = left;
    if (S.day % 30 === 0) Q.say = plank(S, c);
    const go = function (k, hi, lo, from, data, a, b) { if (!D[k] && left <= hi && left >= lo && ask(S, c, k, from, data, [a, b], 14, { pri: 2 })) D[k] = 1; };
    const R = regions(S, c), low = R.length ? R[0].p : c.cap;
    go("donor", 138, 105, "aide", { name: Q.fund || (Q.fund = X.personName(function () { return rnd(S); }, c.pool)), of: Q.of || (Q.of = ["steel", "oil", "banking", "trucking", "casinos"][Math.floor(rnd(S) * 5) % 5]) }, { label: "Take the money", act: { type: "donor", v: 1 } }, { label: "Send it back", act: { type: "donor", v: 0 } });
    go("stump", 104, 72, "aide", { p: low }, { label: "Go there", act: { type: "stump", p: low } }, { label: "Stay at work", act: NOOP });
    const pk = { prices: "prices", jobs: "jobs", tax: "taxes", war: "peace", care: "care", debt: "taxes", order: "jobs", press: "peace", scandal: "care" }[Q.say] || "jobs";
    if (!(c.oaths || []).some(function (o) { return o.k === pk; })) go("pledge", 70, 46, "aide", { what: pk }, { label: "Promise it", act: { type: "promise", k: pk } }, { label: "Promise nothing", act: NOOP });
    go("debate", 42, 20, "aide", { name: Q.name, say: Q.say }, { label: "Take the stage", act: { type: "debate", v: 1 } }, { label: "Skip it", act: { type: "debate", v: 0 } });
    if (voteShare(S, c) < 48) go("polls", 19, 8, "aide", { share: +voteShare(S, c).toFixed(0), days: left }, { label: "Delay election", act: { type: "postpone" } }, { label: "Let it run", act: NOOP });
  }
  function electionDay(S, c) {
    if (c.martial) { c.nextElection += 180; c.freedom = Math.max(0, c.freedom - 5); c.heat.crackdown += 10; logEv(S, c.id, "postponed", { martial: 1 }); return false; }
    const share = clamp(voteShare(S, c) + (rnd(S) - 0.5) * (human(c) ? 8 : 13), 8, 97);
    if (!human(c)) { result(S, c, share, share >= 50); return true; }
    // region by region: the United States gives each one whole
    let won = share >= 50;
    if (c.key === "usa" && c.camp) {
      let a = 0, t = 0; for (const r of regions(S, c)) { const w = S.p[r.p].pop; t += w; if (share + r.v * 0.35 + (rnd(S) - 0.5) * 5 >= 50) a += w; }
      if (t > 0) won = a / t >= 0.5;
    }
    c.count = { day: S.day, share: +share.toFixed(1), won: won ? 1 : 0, n: 0, lean: +((rnd(S) - 0.5) * 9).toFixed(1) };
    c.nextElection = S.day + c.termDays;
    return false;
  }
  function countDay(S, c) {                             // three nights with the television on
    const N = c.count, d = S.day - N.day; if (d <= N.n) return false;
    N.n = d;
    if (d === 1) { logEv(S, c.id, "count", { in: 34, share: +(N.share + N.lean).toFixed(1) }); return false; }
    if (d === 2) { logEv(S, c.id, "count", { in: 81, share: +(N.share + N.lean * 0.3).toFixed(1) }); return false; }
    if (Math.abs(N.share - 50) < 0.5 && d < 7) { if (d === 3) logEv(S, c.id, "recount", { share: N.share }); return false; }
    c.count = null; result(S, c, N.share, !!N.won); return true;
  }
  function result(S, c, share, won) {
    c.nextElection = S.day + c.termDays; c.camp = null; c.leg = null;
    if (won) { logEv(S, c.id, "reelected", { share: +share.toFixed(1), split: share < 50 ? 1 : 0 }); c.rally += 3; seats(S, c); if (c.leg) c.leg.g = Math.round(clamp(c.leg.g + (share - 50) * 0.5, 30, 66)); }
    else { logEv(S, c.id, "voted out", { share: +share.toFixed(1), split: share >= 50 ? 1 : 0 }); X.fall(S, c, "election"); }
  }
  function halfway(S, c) {                              // the vote in the middle of a term
    const L = c.leg; if (!L || L.mid || parl(c) || c.nextElection - S.day > c.termDays * 0.5) return;
    L.mid = 1; const d = clamp((c.approval - 50) * 0.35 - 3 + (rnd(S) - 0.5) * 7, -16, 9), was = L.g;
    L.g = Math.round(clamp(L.g + d, 22, 68)); L.m = Math.round(clamp(L.m, 4, 100 - L.g - 12));
    if (human(c)) logEv(S, c.id, "midterm", { d: L.g - was, g: L.g });
  }
  const RECORD = { war: 1, peace: 1, crackdown: 1, martial: 1, postponed: 1, cancelled: 1, restored: 1, echo: 1, expose: 1, kept: 1, broken: 1, voted: 1, accord: 1, breach: 1, convoy: 1, relief: 1, noRelief: 1, disaster: 1, reelected: 1, defiedCourt: 1, backedDown: 1, defiant: 1, bankFired: 1, gate: 1, shut: 1, midterm: 1,
    strikeOver: 1, overridden: 1, built: 1, halted: 1, sold: 1, seized: 1, swap: 1, denied: 1, blockade: 1, "default": 1, crisis: 1, armed: 1, escort: 1, sentAid: 1, draft: 1, annexed: 1, nuke: 1, program: 1, freeze: 1, ceded: 1, abandon: 1, allied: 1, survivedVote: 1, acquitted: 1, snap: 1, bailout: 1 };
  const ONUS = { war: 1, peace: 1, accord: 1, breach: 1, allied: 1 };
  PW.ECHO = PW.ECHO || {};
  PW.ECHO.favor = function (S, c, e) { ask(S, c, "favor", "treasury", { name: e.name, of: e.of }, [{ label: "Do it", act: { type: "favor", v: 1, name: e.name, of: e.of } }, { label: "He gets nothing", act: { type: "favor", v: 0, name: e.name, of: e.of } }], 18, { critical: true, lapse: 1 }); };

  // ============================================================ THE DESK
  function deskDay(S, c) {
    // silence is an answer
    const late = c.matters.filter(function (m) { return S.day > m.expires; });
    if (late.length) {
      c.matters = c.matters.filter(function (m) { return S.day <= m.expires; });
      for (const m of late) {
        if (m.kind === "coup" || m.kind === "traitor" || m.kind === "hit") { X.fall(S, c, m.kind === "coup" ? "coup" : "assassinated"); return; }
        if (m.kind === "bill") logEv(S, c.id, "billDied", { name: m.data.name });
        const who = c.cab[m.from]; if (who) who.loyalty -= 2;
        if (m.lapse != null && m.opts[m.lapse]) { const a = JSON.parse(JSON.stringify(m.opts[m.lapse].act)); a.c = c.id; PW.apply(S, a); if (c.out) return; }
      }
    }
    const memo = c.memo, law = c.law, O = function (l, a) { return { label: l, act: a }; };
    // the house sends bills
    if (c.leg && !c.matters.some(function (m) { return m.kind === "bill"; }) && !(memo.m_bill != null && S.day - memo.m_bill < 55)) ask(S, c, "bill", "treasury", billFor(S, c), [O("Sign", { type: "bill", sign: 1 }), O("Veto", { type: "bill", sign: 0 })], 40, { gap: 55 });
    // the bond market
    if (c.yld > Math.max(6, c.yldHab) + 1.1 || c.crisis) ask(S, c, "yields", "treasury", { y: +c.yld.toFixed(1), crisis: c.crisis > 0, debt: +(PW.debtRatio(c) * 100).toFixed(0) },
      wayOut(S, c).concat(c.crisis ? [O("Default", { type: "default" })] : []), 30, { gap: 75, pri: 2 });
    // the central bank wants to move
    const taylor = X.ruleRate(c);
    if (Math.abs(taylor - c.rate) > 2.5 && c.rateHold <= 0) {
      const up = taylor > c.rate;
      ask(S, c, "rates", "bank", { up: up, infl: +c.infl.toFixed(1), rate: +c.rate.toFixed(2) }, [O(up ? "Let him raise" : "Let him cut", { type: "rate", v: +(c.rate + (up ? 1.5 : -1.5)).toFixed(2), free: 1 }), O("Hold rates", { type: "rate", v: +c.rate.toFixed(2) })], 20, { gap: 110 });
    }
    // somebody put a tariff on us
    for (const o of S.c) {
      if (o.id === c.id || !o.alive) continue;
      const t = o.tariffs[c.id], k = "tar" + o.id, on = t && Object.keys(t).filter(function (g) { return t[g] > 0; })[0];
      if (!on) { if (memo[k]) delete memo[k]; continue; }
      if (memo[k] || (S.day < 60 && o.gdp < 300)) continue;
      if (ask(S, c, "tariffed", "trade", { t: o.id, good: on, rate: t[on] }, [O("Tariff them back", { type: "tariff", t: o.id, good: PW.topImport(S, c, o.id), v: Math.max(0.25, t[on]) }), O("Let it go", NOOP), O("Offer a deal", { type: "deal", t: o.id })], 30, { gap: 40 })) memo[k] = S.day;
    }
    // the General sees an opening
    if (!c.war.length && S.day > 100 && c.cab.general.hawk > 0.45 && !(memo.m_opening != null && S.day - memo.m_opening < 260)) {
      let best = -1, bs = 0;
      for (const o of S.c) {
        if (o.id === c.id || !o.alive || c.allies.indexOf(o.id) >= 0 || o.lord === c.id || PW.reach(S, c.id, o.id) < 2) continue;
        const ratio = PW.strength(c) / Math.max(0.1, PW.strength(o));
        if (ratio > 1.8 && S.rel[c.id][o.id] < -15 && ratio > bs) { bs = ratio; best = o.id; }
      }
      if (best >= 0) ask(S, c, "opening", "general", { t: best, ratio: +bs.toFixed(1) }, [O("Invade", { type: "war", t: best }), O("Reject", NOOP)], 25, { gap: 260 });
    }
    // at war: the General picks a target worth hitting
    if (c.war.length && c.planes >= 4 && !(memo.m_target != null && S.day - memo.m_target < 50)) {
      const e = c.war[0], tgt = PW.bestTarget(S, e, c.id);
      if (tgt) ask(S, c, "target", "general", { t: e, p: tgt.p, what: tgt.what }, [O("Strike it", { type: "strike", t: e, p: tgt.p, what: tgt.what }), O("Hold planes", NOOP)], 15, { gap: 50 });
    }
    // the street
    if (c.unrest > 45) ask(S, c, "unrest", "security", { u: Math.round(c.unrest), city: S.p[c.cap].name }, [O("Crack down", { type: "crackdown" }), O("Let them march", NOOP)], 20, { gap: 80, pri: 2 });
    // a government in trouble asks you for money
    if (c.yld < 6 && !c.crisis && S.day % 10 === 0 && !(memo.m_bailoutAsk != null && S.day - memo.m_bailoutAsk < 170)) for (const o of S.c) {
      if (o.id === c.id || !o.alive || o.human != null || !o.crisis || o.gdp > c.gdp * 0.7 || c.war.indexOf(o.id) >= 0 || S.rel[c.id][o.id] < -35) continue;
      if (o.loans.some(function (l) { return l.from === c.id; })) continue;
      const amt = PW.loanSize(c, o);
      ask(S, c, "bailoutAsk", "leader:" + o.id, { t: o.id, amt: amt, y: +o.yld.toFixed(1) }, [O("Lend for an alliance", { type: "bailout", t: o.id, amt: amt, strings: "alliance" }), O("Refuse", NOOP)], 25, { gap: 170 });
      break;
    }
    // the General is the danger
    if (c.cab.general.loyalty < 28 && c.cab.general.ambition > 0.5) ask(S, c, "warning", "security", { name: c.cab.general.name }, [O("Fire the General", { type: "fire", role: "general" }), O("Ignore it", NOOP)], 25, { gap: 150, pri: 2 });
  }

  // what the Treasury Secretary brings when the lenders look away: the cut and the tax that save the most and would pass
  function wayOut(S, c) {
    const best = function (L) {
      let b = null; for (const q of L) { const now = lawOf(c, q.k); if (q.k !== "tax" && now - q.d < 0.2) continue; const s = Math.abs(q.d) * (q.k === "tax" ? 0.8 : 1) * clamp((whip(S, c, q.k, +(now - q.d).toFixed(2)) - 38) / 14, 0.05, 1); if (!b || s > b.s) b = { q: q, s: s, v: +(now - q.d).toFixed(2) }; }
      return b;
    };
    const cut = best([{ k: "welfare", d: 2 }, { k: "welfare", d: 1 }, { k: "infra", d: 0.5 }, { k: "industry", d: 0.5 }].concat(c.war.length ? [] : [{ k: "military", d: 0.5 }, { k: "military", d: 1 }])), tax = best([{ k: "tax", d: -3 }, { k: "tax", d: -2 }, { k: "tax", d: -1 }]);
    const W = { welfare: "Cut welfare ", infra: "Cut roads ", industry: "Cut subsidies ", military: "Cut the army " }, out = [];
    if (cut) out.push({ label: W[cut.q.k] + cut.q.d + "%", act: { type: "budget", k: cut.q.k, v: cut.v } });
    out.push({ label: "Raise taxes " + -tax.q.d + "%", act: { type: "tax", v: Math.min(60, tax.v) } });
    return out;
  }
  function countryDay(S, c) {
    if (c.votedTax == null) c.votedTax = c.tax;
    peopleSay(S, c); hollerDay(c);
    if (chairDay(S, c)) return;
    seats(S, c);
    if (S.day % 182 === c.id % 182) { c.voted = Object.assign({}, c.law); c.votedTax = c.tax; }              // a new budget year: what is law is what was voted
    votesDay(S, c); courtDay(S, c); strikeDay(S, c); oathsDay(S, c); halfway(S, c);
    if (S.day % 30 === (c.id * 7) % 30) unionsMonth(S, c);
    if (S.day % 7 === c.id % 7) { if (confidenceWeek(S, c)) return; if (human(c)) pressWeek(S, c); }
    if (c.count) { if (countDay(S, c)) return; }
    else if (c.elections && c.nextElection > 0 && S.day >= c.nextElection) { if (electionDay(S, c)) return; }
    if (!human(c)) return;
    campaign(S, c);
    deskDay(S, c);
  }

  const free = function (S, c, d, min) { for (const o of S.c) if (o.id !== c.id && o.alive && o.freedom > (min || 60)) rel(S, o.id, c.id, d); };
  PW.use({
    name: "home",
    create: function (S) { for (const c of S.c) { settle8(c); c.votedTax = c.tax; seats(S, c); c.votes = []; c.oaths = []; } },
    country: countryDay,
    contest: contest,
    fallen: function (S, c) {
      c.grp = null; c.apprBias = null; c.leg = null; c.camp = null; c.count = null; c.case = null; c.strike = null; c.votes = []; c.oaths = []; c.sec = []; c.rec = []; c.defied = 0; c.intel = [];
    },
    // THE RECORD: what he did and what came of it, kept for as long as he is there (the log forgets after a season)
    heard: function (S, e) {
      const put = function (c) { if (!c || !human(c)) return; (c.rec || (c.rec = [])).push(e); if (c.rec.length > 46) c.rec.splice(0, c.rec.length - 46); };
      if (e.c >= 0 && RECORD[e.k] && !(e.k === "disaster" && !(e.dead > 60)) && !e.in) put(S.c[e.c]);
      if (e.t != null && e.t >= 0 && e.t !== e.c && ONUS[e.k]) put(S.c[e.t]);
    },
    began: function (S, a) { for (const o of S.c[a].oaths || []) if (o.k === "peace") o.war = 1; },
    acts: {
      budget: function (S, c, T, a) { return c.budget.hasOwnProperty(a.k) ? move(S, c, a.k, +a.v || 0) : { ok: false, why: "key" }; },
      tax: function (S, c, T, a) { return move(S, c, "tax", +a.v || 0); },
      trim: function (S, c, T, a) { const q = (c.votes || []).find(function (x) { return x.k === a.k; }); if (!q) return { ok: false, why: "gone" }; const v = lawOf(c, a.k) + (q.v - lawOf(c, a.k)) / 2; return move(S, c, a.k, v); },
      bill: function (S, c, T, a) {
        const m = c.matters.find(function (x) { return x.kind === "bill"; });
        if (!m) return { ok: false, why: "none" };
        c.matters = c.matters.filter(function (x) { return x !== m; });
        const b = m.data;
        if (a.sign) { enact(S, c, b.fx); logEv(S, c.id, "signed", { name: b.name }); return { ok: true }; }
        if (b.yes >= 67 && rnd(S) < 0.75) { enact(S, c, b.fx); c.approval -= 2; logEv(S, c.id, "overridden", { name: b.name, yes: b.yes }); return { ok: true, over: true }; }
        c.approval -= clamp(b.pop * 0.5, -2, 2) + (b.yes > 60 ? 1.5 : 0); logEv(S, c.id, "vetoed", { name: b.name });
        return { ok: true };
      },
      crackdown: function (S, c) {
        // thin police means it is the army on the street
        if (c.budget.security < 2) { c.armyPower += 8; logEv(S, c.id, "troops", {}); }
        c.heat.crackdown += 14; c.unrest = Math.max(0, c.unrest - 25); c.anger += 12; c.freedom = Math.max(0, c.freedom - 6);
        feel(S, c, c.regime === "democracy" ? { young: -14, city: -11, poor: -6, work: -4, flag: 5, old: 3 } : { young: -6, city: -5, flag: 3 });
        c.cab.security.mood += 4; free(S, c, -6, 65); logEv(S, c.id, "crackdown", {}); contest(S, c, "crackdown", {});
        return { ok: true };
      },
      postpone: function (S, c) {
        if (!c.elections) return { ok: false, why: "none" };
        c.nextElection += 365; c.freedom = Math.max(0, c.freedom - 15); c.unrest += 15; c.anger += 8; c.heat.crackdown += 12; c.camp = null; c.count = null;
        if (c.regime === "democracy") c.regime = "hybrid";
        feel(S, c, { city: -14, young: -10, flag: 2 });
        for (const o of S.c) {
          if (o.id === c.id || !o.alive || o.freedom < 60) continue;
          rel(S, o.id, c.id, -18);
          if (o.human == null && c.freedom < 40 && o.sanctions.indexOf(c.id) < 0 && rnd(S) < 0.5) { o.sanctions.push(c.id); if (o.gdp > 1500) logEv(S, o.id, "sanction", { t: c.id }); }
        }
        logEv(S, c.id, "postponed", {}); contest(S, c, "postpone", {});
        return { ok: true };
      },
      cancelElections: function (S, c) {
        if (!c.elections) return { ok: false, why: "none" };
        c.elections = false; c.nextElection = 0; c.regime = "autocracy"; c.freedom = Math.max(0, c.freedom - 35); c.unrest += 25; c.anger += 20; c.armyPower += 15; c.heat.crackdown += 25; c.leg = null; c.camp = null; c.count = null; c.votes = [];
        feel(S, c, { city: -20, young: -16, work: -5, flag: 4 });
        for (const o of S.c) {
          if (o.id === c.id || !o.alive || o.freedom < 60) continue;
          rel(S, o.id, c.id, -35);
          if (o.human == null && o.sanctions.indexOf(c.id) < 0) { o.sanctions.push(c.id); if (o.gdp > 1500) logEv(S, o.id, "sanction", { t: c.id }); }
        }
        logEv(S, c.id, "cancelled", {}); contest(S, c, "cancel", {});
        return { ok: true };
      },
      // ---- the courts
      ruling: function (S, c, T, a) {
        if (!a.v) {
          c.defied = (c.defied || 0) + 1; c.freedom = Math.max(0, c.freedom - 8); c.heat.crackdown += 8; feel(S, c, { city: -9, young: -6, flag: 3 }); free(S, c, -6);
          if (c.defied >= 2 && c.regime === "democracy") c.regime = "hybrid";
          logEv(S, c.id, "defiedCourt", { what: a.k }); return { ok: true };
        }
        if (a.k === "postpone" && c.elections) { c.nextElection = Math.max(S.day + 60, c.nextElection - 365); c.freedom = Math.min(100, c.freedom + 8); }
        else if (a.k === "cancel" && !c.elections) { c.elections = true; c.regime = "hybrid"; c.nextElection = S.day + 200; c.freedom = Math.min(100, c.freedom + 15); }
        else if (a.k === "martial" && c.martial) { c.martial = 0; c.freedom = Math.min(100, c.freedom + 10); c.cab.general.mood -= 6; }
        else if (a.k === "bankFired") { c.cbIndep = Math.min(1, c.cbIndep + 0.3); c.yld = Math.max(0.2, c.yld - 1); if (a.name) { c.cab.bank.name = String(a.name); c.cab.bank.loyalty = 22; } }
        else if (a.k === "shut") c.shut = 0;
        else if (a.k === "crackdown") { c.anger = Math.max(0, c.anger - 7); c.freedom = Math.min(100, c.freedom + 3); c.cab.security.mood -= 3; }
        feel(S, c, { city: 3, flag: -2 }); logEv(S, c.id, "obeyedCourt", { what: a.k });
        return { ok: true };
      },
      settle: function (S, c) {
        if (!c.strike) return { ok: false, why: "gone" };
        const who = c.strike.who || ""; c.strike = null;
        if (who) { c.debt += c.gdp * 0.0006; feel(S, c, who === "farm" ? { farm: 7, city: -1 } : { flag: -4, biz: 3 }); }
        else { c.debt += c.gdp * 0.0015; c.core *= 1.002; feel(S, c, { work: 8, biz: -4 }); }
        logEv(S, c.id, "strikeOver", { won: 1, who: who });
        return { ok: true };
      },
      story: function (S, c, T, a) {
        const s = (c.sec || []).find(function (x) { return x.day === (a.d | 0) && x.k === a.k; }); if (!s) return { ok: false, why: "gone" };
        if (a.v) { publish(S, c, s, 0.5); return { ok: true }; }
        if (rnd(S) < clamp(0.3 + c.budget.security * 0.07 + (60 - c.freedom) * 0.004, 0.1, 0.8)) { if (rnd(S) < 0.45) { s.w = +(s.w + 5).toFixed(1); s.k = "cover"; s.was = a.k; } else c.sec = c.sec.filter(function (x) { return x !== s; }); return { ok: true, buried: true }; }
        publish(S, c, s, 1.7); return { ok: true, buried: false };
      },
      // ---- the campaign
      donor: function (S, c, T, a) {
        const Q = c.camp; if (!Q) return { ok: false, why: "gone" };
        if (!a.v) { feel(S, c, { city: 1.5 }); return { ok: true }; }
        Q.mom += 3.5; secret(S, c, "donor", 6, { name: Q.fund }); PW.later(S, c, 180 + rnd(S) * 200, "favor", { name: Q.fund, of: Q.of, who: c.leader.name });
        return { ok: true };
      },
      favor: function (S, c, T, a) {
        const s = (c.sec || []).find(function (x) { return x.k === "donor" || x.k === "cover"; });
        if (a.v) { c.debt += c.gdp * 0.001; feel(S, c, { biz: 4, poor: -3 }); if (s) s.w = +(s.w + 4).toFixed(1); return { ok: true }; }
        if (s && rnd(S) < 0.7) publish(S, c, s, 1); return { ok: true };        // he had kept the receipts too
      },
      // he goes there himself: the place feels it, and in a campaign so does the count
      stump: function (S, c, T, a) {
        const p = S.p[a.p | 0]; if (!p || p.ctl !== c.id) return { ok: false, why: "gone" };
        if (c.memo.road != null && S.day - c.memo.road < 9) return { ok: false, why: "soon" };
        c.memo.road = S.day; p.neg = Math.max(-8, +((p.neg || 0) - 9).toFixed(2)); feel(S, c, { work: 0.6, farm: 0.6 });
        if (c.camp) c.camp.mom += 1.4 + Math.min(1.2, p.pop / Math.max(1, c.pop) * 6);
        logEv(S, c.id, "stump", { p: p.id });
        return { ok: true };
      },
      debate: function (S, c, T, a) {
        const Q = c.camp; if (!Q) return { ok: false, why: "gone" };
        if (!a.v) { Q.mom -= 2.5; feel(S, c, { city: -2 }); logEv(S, c.id, "debate", { won: -1, name: Q.name }); return { ok: true }; }
        // the record speaks first, then the man
        const x = (c.approval - 45) * 0.07 - (c.scandal > 6 ? 1.5 : 0) + (rnd(S) - 0.45) * 7; Q.mom += clamp(x, -4.5, 5); logEv(S, c.id, "debate", { won: x > 0 ? 1 : 0, name: Q.name });
        return { ok: true };
      },
      promise: function (S, c, T, a) {
        const k = String(a.k); if (["prices", "jobs", "taxes", "peace", "care"].indexOf(k) < 0) return { ok: false, why: "what" };
        if (!pledge(S, c, k, 420)) return { ok: false, why: "have" };
        feel(S, c, { prices: { old: 3, poor: 3 }, jobs: { work: 4, young: 3 }, taxes: { biz: 5, farm: 3 }, peace: { young: 5, city: 3 }, care: { old: 5, poor: 4 } }[k]);
        if (c.camp) c.camp.mom += 2; logEv(S, c.id, "pledged", { what: k });
        return { ok: true };
      },
      snap: function (S, c) {
        if (!c.elections) return { ok: false, why: "none" };
        c.nextElection = S.day + 45; if (!c.camp) c.camp = { day: S.day, name: X.personName(function () { return rnd(S); }, c.pool), say: plank(S, c), mom: 1, str: +(1.5 + rnd(S) * 3).toFixed(1), done: { donor: 1, stump: 1 } };
        logEv(S, c.id, "snap", { name: c.camp.name }); return { ok: true };
      },
      faceVote: function (S, c) {
        if (!c.leg) return { ok: true };
        const y = standing(c) + (rnd(S) - 0.5) * 8;
        if (y < 46) { X.fall(S, c, "confidence"); return { ok: true, survived: false }; }
        c.rally += 4; logEv(S, c.id, "survivedVote", { yes: Math.round(clamp(y, 46, 80)) }); return { ok: true, survived: true };
      },
      fightImpeach: function (S, c) {
        const L = c.leg || { g: 50 }, p = clamp((c.scandal - 12) * 0.02 + (50 - c.approval) * 0.008 + (55 - L.g) * 0.01, 0.03, 0.75);
        if (rnd(S) < p) { X.fall(S, c, "impeached"); return { ok: true, survived: false }; }
        c.rally += 5; c.scandal *= 0.6; feel(S, c, { flag: 4, city: -4 }); logEv(S, c.id, "acquitted", {}); return { ok: true, survived: true };
      },
    },
  });
  PW.GROUPS = GROUPS; PW.wayOut = wayOut; PW.walkout = walkout; PW.facts = facts; PW.feel = feel; PW.voteShare = voteShare; PW.whip = whip; PW.regions = regions; PW.secret = secret; PW.contest = contest; PW.pledge = pledge; PW.house = house; PW.room = room; PW.isParl = parl;
  if (typeof module !== "undefined" && module.exports) module.exports = PW;
})(typeof globalThis !== "undefined" ? globalThis : this);
