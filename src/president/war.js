/* ============================================================
   president/war.js — HOW A WAR IS FOUGHT, FED, TIRED OF AND ENDED.

   Hangs on president/world.js by use(). world.js starts a war (startWar),
   moves land (transfer, annex) and takes a surrender (capitulate); this is
   everything in between.

   THE FRONT. Every pair of touching cities held by two enemies is a front.
     A side brings its men, its kit and its fuel (world.js strength()), the
     shells it has (c.ammo), and what the country still thinks of it
     (c.will). Whoever is attacked on ground nobody has moved over for
     months is dug in; whoever attacks out of a city he took last spring is
     at the end of a long road with people on both sides of it who hate him.
     Lines harden, armies run dry, winters stop everybody. So most wars slow
     down, and what moves them again is a push: shells saved for weeks and
     spent on one city (c.push).
   SHELLS. An attack eats them faster than a peacetime factory makes them. A
     bigger military budget and a full arms market make more; friends send
     theirs. Friends send theirs to the other side too.
   THE COUNTRY AT WAR (c.will, 0..100). People who were invaded hold on. People
     whose government went looking for it count the dead. The draft fills the
     ranks and empties the squares, then fills them again.
   HOW IT ENDS. Not only with a flag on the last city: a truce on the line as
     it stands (S.truce: nobody signs anything away, and it can break), both
     sides going home, one side signing over what it lost, a surrender. When
     both have had enough somebody else's capital has a table in it, and a
     government both of them can stand puts them in the room.
   A STRIKE IS NOT A WAR until the other man says so: he has a few days to
     choose between war, one back, the sea lanes, and swallowing it.

   PUBLIC  adds to CBZ.presWorld: warOf(S, a, b), truceOf(S, a, b),
     warStrength(c), odds(S, a, b), warHurt(S, c, enemy), warTakes(S, c,
     enemy, terms, mediator), sendArms(S, from, to, bn, loud), weakest(S, c),
     and the acts draft, push, arm, mediate, hitBack, appeal.
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};
  const PW = CBZ.presWorld || (typeof require === "function" ? require("./world.js") : null);
  const X = PW._, clamp = X.clamp, rnd = X.rnd, logEv = X.logEv, rel = X.rel, GI = PW.GI;
  const human = function (c) { return c.human != null && !c.out; };
  const key = function (a, b) { return a < b ? a + "_" + b : b + "_" + a; };
  function feel(S, c, d) { if (PW.feel) PW.feel(S, c, d); }
  function ask(S, c, kind, from, data, opts, days, o) { return PW.ask(S, c, kind, from, data, opts, days, o); }

  /* THE RECORD OF A WAR: a went to b, on that day; last, when a city last
     changed hands; dig, how deep the line is (0..1); dead, by country;
     talks, the table there is now. */
  function open(S, a, b, day) { return (S.wars[key(a, b)] = { a: a, b: b, day: day, last: day, dig: 0, dead: {}, talks: null, tried: -999 }); }
  function warOf(S, a, b) {
    if (!S.wars) S.wars = {};
    return S.wars[key(a, b)] || (S.c[a].war.indexOf(b) >= 0 ? open(S, a, b, S.day) : null);
  }
  function truceOf(S, a, b) { return (S.truce && S.truce[key(a, b)]) || null; }
  // men, kit, fuel and the General (world.js), and the shells and the heart to go on
  function strength(c) {
    return PW.strength(c) * (0.5 + 0.5 * Math.min(1, c.ammo != null ? c.ammo : 1)) * (0.68 + 0.45 * (c.will != null ? c.will : 70) / 100);
  }
  // how a fight between the two would go today, each alone: above 1, a has the better of it
  function odds(S, a, b) { return strength(S.c[a]) / Math.max(0.05, strength(S.c[b]) * 1.25); }

  // ============================================================ one day of every front
  function warDay(S) {
    if (S.day % 15 === 7) trucesDay(S);
    const C = S.c;
    let any = false;
    for (const c of C) {
      if (c.war.length && c.alive) any = true;
      else if (c.ammo != null) { delete c.ammo; delete c.will; delete c.push; }
    }
    if (!any) { S.wars = {}; return; }
    const M = PW.geo(S), I = PW.idx(S), mon = PW.date(S.day).m;
    const occ = C.map(function (c) { return c.alive && c.war.length ? PW.occupiedShare(S, c) : 0; });
    // what holding other people's cities costs: men who are not at the front
    const str = C.map(function (c) {
      if (!c.alive || !c.war.length) return 0;
      let tied = 0; for (const k of I.ctl[c.id]) { const p = S.p[k]; if (p.owner !== c.id) tied += p.pop * 0.035; }
      return strength(c) * clamp(1 - tied / Math.max(0.5, c.div), 0.4, 1);
    });
    const edges = [], perC = C.map(function () { return 0; });
    for (const p of S.p) {
      const a = p.ctl;
      if (a < 0 || !C[a].war.length) continue;
      const g = M.provs[p.id];
      const tryEdge = function (q, sea) {
        const b = S.p[q].ctl;
        if (b < 0 || b === a || C[a].war.indexOf(b) < 0) return;
        edges.push({ from: p.id, to: q, a: a, b: b, sea: sea });
        perC[a] += C[a].posture[b] === "attack" ? 2 : 1;
      };
      for (const q of g.adj) tryEdge(q, false);
      for (const q of g.sea) tryEdge(q, true);
    }
    // across an ocean: a landing on the enemy's longest coast, from home
    for (const A of C) {
      if (!A.alive || !A.war.length || !X.blueWater(S, A)) continue;
      for (const b of A.war) {
        if (A.posture[b] !== "attack" || edges.some(function (e) { return e.a === A.id && e.b === b; })) continue;
        const q = X.landingFor(S, b);
        if (q == null || A.cap < 0 || S.p[A.cap].ctl !== A.id) continue;
        edges.push({ from: A.cap, to: q, a: A.id, b: b, sea: true, far: true });
        perC[A.id] += 2;
      }
    }
    const flips = [], pushed = {}, used = C.map(function () { return 0; }), bled = C.map(function () { return 0; });
    for (const e of edges) {
      const A = C[e.a], B = C[e.b];
      if (A.posture[e.b] !== "attack") continue;
      const w = warOf(S, e.a, e.b), big = A.push && A.push.p === e.to && S.day < A.push.until;
      const wa = 2 / Math.max(1, perC[e.a]), wb = 1 / Math.max(1, perC[e.b]);
      const g = M.provs[e.to], north = g.ly < M.H * 0.32;
      const cold = !north ? 1 : mon <= 2 || mon === 11 ? 0.82 : mon === 3 || mon === 10 ? 0.9 : 1;    // snow, and the mud either side of it
      const road = S.p[e.from].owner !== e.a ? 0.86 : 1;                                              // out of a city he took, down somebody else's road
      const spent = !big && A.push && S.day < A.push.until + 45 ? 0.85 : 1;                           // the weeks after a push
      const atk = Math.max(0.01, str[e.a] * wa) * (e.far ? 0.22 : e.sea ? 0.35 : 1) * (1 + A.budget.research * 0.02) * cold * road * (big ? 1.7 : spent);
      const dfn = Math.max(0.01, str[e.b] * wb) * 1.2 * (1 + 0.65 * w.dig) * (1 + B.budget.infra * 0.02) * (e.to === B.cap ? 1.4 : 1) * (1 + occ[B.id] * 1.5) * (B.alert && S.day < B.alert ? 1.12 : 1);
      const share = atk / (atk + dfn), tgt = S.p[e.to];
      if (tgt.by !== e.a && tgt.by >= 0 && pushed[e.to]) continue;
      // ground is taken at the pace of men on foot, however lopsided the fight
      const step = Math.max(0, 4 * share - 1.9) * 0.42;
      if (step > 0) { tgt.prog += step; tgt.by = e.a; pushed[e.to] = 1; }
      // both sides bleed where they meet
      const lossA = 0.002 * dfn * (0.6 + share) * (big ? 1.8 : 1), lossB = 0.002 * atk * (1.4 - share);
      A.div = Math.max(0, A.div - lossA); B.div = Math.max(0, B.div - lossB);
      const da = lossA * 9000, db = lossB * 9000;
      A.dead += da; B.dead += db; bled[e.a] += da; bled[e.b] += db;
      w.dead[e.a] = Math.round((w.dead[e.a] || 0) + da); w.dead[e.b] = Math.round((w.dead[e.b] || 0) + db);
      used[e.a] += wa * (big ? 1.8 : 1); used[e.b] += wb * 0.6;
      if (tgt.prog >= X.toTake(M, e.to)) flips.push({ p: e.to, by: e.a });
    }
    for (const f of flips) {
      const p = S.p[f.p];
      if (p.prog < X.toTake(M, f.p)) continue;
      const from = p.ctl, w = warOf(S, f.by, from), T = C[f.by], L = C[from];
      X.setCtl(S, p, f.by); p.prog = 0; p.by = -1;
      p.dmg.raw = Math.min(0.9, p.dmg.raw + 0.15); p.dmg.fact = Math.min(0.9, p.dmg.fact + 0.2); p.dmg.city = Math.min(0.9, p.dmg.city + 0.12);
      T.gained++; L.lost++;
      T.will = clamp((T.will != null ? T.will : 60) + 3, 5, 95);
      L.will = clamp((L.will != null ? L.will : 60) - (p.owner === from ? 1.5 : 4), 5, 100);      // losing what you took hurts more than it should
      if (w) { w.last = S.day; w.dig = Math.max(0, w.dig - 0.35); }
      if (T.push && T.push.p === f.p) { T.push.until = S.day; T.push.won = 1; }
      logEv(S, f.by, "took", { p: p.id, from: from, back: p.owner === f.by ? 1 : 0 });
    }
    // cities nobody pushed on today recover
    for (const p of S.p) if (p.prog > 0 && !pushed[p.id]) { p.prog = Math.max(0, p.prog - 0.6); if (!p.prog) p.by = -1; }
    for (const k in S.wars) {
      const w = S.wars[k];
      if (!C[w.a].alive || !C[w.b].alive || C[w.a].war.indexOf(w.b) < 0) { delete S.wars[k]; continue; }
      w.dig = Math.min(1, w.dig + 1 / 260);            // a yard of trench a day
    }
    for (const c of C) {
      if (!c.alive || !c.war.length) continue;
      c.warDays++;
      homeFront(S, c, used[c.id], bled[c.id], occ[c.id]);
      // capitulation: the capital gone and most of the people under the enemy
      if (c.war.length && c.cap >= 0 && S.p[c.cap].ctl !== c.id && PW.occupiedShare(S, c) > 0.55) X.capitulate(S, c);
    }
    if (S.day % 10 === 0) backers(S);
    if (S.day % 15 === 7) tables(S);
  }

  /* THE SHELLS AND THE HEART. */
  function chose(S, c) { return c.war.some(function (e) { const w = warOf(S, c.id, e); return w && w.a === c.id; }); }
  function homeFront(S, c, used, bled, occ) {
    const mine = chose(S, c);
    if (c.ammo == null) c.ammo = 1;
    if (c.will == null) c.will = clamp((mine ? (c.regime === "democracy" ? 50 : 60) : 80) + c.rally * 0.6, 20, 95);
    const eco = clamp(c.budget.military / Math.max(0.6, c.memo.mil0 || 2), 0.5, 2.6);
    const made = 0.0055 * (0.35 + 0.65 * c.fill[GI.arms]) * eco * (c.ammo < 0.4 ? 1.3 : 1);
    c.ammo = clamp(c.ammo + made - 0.0105 * Math.min(1.6, used), 0.05, 1.3);
    // the dead, by the million of living; a free press counts them out loud
    const perM = bled / Math.max(0.05, c.pop), loud = 0.55 + c.freedom / 130;
    let d = -0.028 - Math.min(0.2, perM * 0.011) * loud - (c.draft || 0) * 0.012 - Math.max(0, c.infl - 12) * 0.0008;
    if (!mine) d = d * 0.5 + (occ > 0.02 ? 0.02 : 0);  // it is their own street
    c.will = clamp(c.will + d, mine ? 4 : occ < 0.5 ? 26 : 8, 100);
    if (c.will < 25) { c.div *= 0.9988; c.cab.general.loyalty = Math.max(0, c.cab.general.loyalty - 0.02); c.heat.war = Math.min(60, c.heat.war + 0.05); }
    if (c.push && S.day === c.push.until + 1) { if (!c.push.won) c.will = Math.max(5, c.will - 5); logEv(S, c.id, c.push.won ? "pushWon" : "pushFail", { p: c.push.p }); }
    if (human(c)) generalAsks(S, c, occ);
  }

  // ---- the push: where a front is weakest, and what the General makes of it (he is an optimist)
  function weakest(S, c) {
    const M = PW.geo(S), I = PW.idx(S); let best = null, bs = 1e9;
    for (const k of I.ctl[c.id]) for (let s = 0; s < 2; s++) for (const q of s ? M.provs[k].sea : M.provs[k].adj) {
      const e = S.p[q].ctl; if (c.war.indexOf(e) < 0) continue;
      const v = X.toTake(M, q) - S.p[q].prog * 1.5 + (S.p[q].owner === c.id ? -45 : 0) + (q === S.c[e].cap ? 30 : 0) + (s ? 60 : 0);
      if (v < bs) { bs = v; best = q; }
    }
    return best;
  }
  function chance(S, c, q) {                            // the truth about a push, 0..1
    const e = S.p[q].ctl, w = warOf(S, c.id, e);
    const r = strength(c) * 1.7 / Math.max(0.05, strength(S.c[e]) * 1.2 * (1 + 0.65 * (w ? w.dig : 0)));
    return clamp(0.5 + (r - 1) * 0.4, 0.05, 0.95);
  }
  function generalAsks(S, c, occ) {
    const g = c.cab.general, resting = c.push && S.day < c.push.until + 60;
    if (!resting && c.ammo > 0.55 && c.warDays > 20) {
      const q = weakest(S, c);
      if (q != null) {
        const said = clamp(chance(S, c, q) + 0.08 + g.hawk * 0.18, 0.2, 0.9);
        ask(S, c, "offensive", "general", { p: q, t: S.p[q].ctl, est: Math.round(said * 10), back: S.p[q].owner === c.id ? 1 : 0 },
          [{ label: "Give the order", act: { type: "push", p: q } }, { label: "Not yet", act: { type: "noop" } }], 18, { gap: 75, pri: 2 });
      }
    }
    if (!(c.draft > 0) && (occ > 0.05 || c.div < X.divTarget(c) * 0.8)) ask(S, c, "draft", "general", { n: Math.max(1, Math.round(c.pop * 4)) },
      [{ label: "Call them up", act: { type: "draft", v: 1 } }, { label: "Volunteers only", act: { type: "noop" } }], 20, { gap: 200, pri: 2 });
    if (c.ammo < 0.45) ask(S, c, "shells", "general", { a: Math.round(c.ammo * 100) },
      [{ label: "Double the orders", act: { type: "budget", k: "military", v: +Math.min(15, Math.max(1, (c.law || c.budget).military) * 1.5).toFixed(1) } }, { label: "Make them last", act: { type: "noop" } }], 20, { gap: 150, pri: 2 });
  }

  // ---- who feeds whom: friends of each side, and enemies of the other
  function backers(S) {
    for (const k in S.wars) {
      const w = S.wars[k];
      for (let s = 0; s < 2; s++) {
        const me = S.c[s ? w.b : w.a], foe = S.c[s ? w.a : w.b];
        for (const o of S.c) {
          if (!o.alive || o.id === me.id || o.id === foe.id || o.war.length || human(o) || o.lord >= 0) continue;
          if (S.rel[o.id][me.id] < 42 || S.rel[o.id][foe.id] > -15 || o.yld > 8 || o.gdp < 200) continue;
          if (S.pacts && S.pacts.some(function (p) { return p.k === "stopArms" && p.by === o.id && p.u === me.id; })) continue;
          // the one that was attacked gets it easier, and patience runs out on lenders too
          sendArms(S, o, me, Math.min(o.gdp * 0.00005 * (s ? 1 : 0.5), 1.2) * clamp(1.25 - (S.day - w.day) / 2600, 0.35, 1.2), false);
          const h = "h" + o.id;
          if (!w[h]) { w[h] = 1; rel(S, o.id, foe.id, -6); logEv(S, o.id, "armed", { t: me.id, u: foe.id }); }
        }
      }
    }
  }
  function sendArms(S, from, to, bn, loud) {
    from.debt += bn;
    const f = bn / Math.max(0.4, X.milBn(to) * 0.35);
    if (to.war.length) to.ammo = clamp((to.ammo != null ? to.ammo : 1) + f * 0.5, 0.05, 1.3);
    to.div += Math.min(1.5, bn * 0.05); to.equip = clamp(to.equip + f * 0.05, 0.2, 1);
    if (loud) rel(S, from.id, to.id, Math.min(12, 3 + bn));
  }

  // ============================================================ how it ends
  // the capitals that have had a table in them
  const HOSTS = { che: 25, qat: 25, tur: 22, omn: 20, nor: 20, vat: 18, sau: 16, are: 16, egy: 14, sgp: 14, aut: 12, ken: 12, usa: 12, fin: 10, bra: 10, zaf: 8, chn: 8, dza: 8, idn: 8 };
  function mediatorFor(S, a, b) {
    let best = null, bs = -1e9;
    for (const m of S.c) {
      if (!m.alive || m.id === a || m.id === b || m.war.indexOf(a) >= 0 || m.war.indexOf(b) >= 0 || m.lord >= 0) continue;
      let lo = Math.min(S.rel[m.id][a], S.rel[m.id][b]);
      if (lo < -25) continue;
      if (PW.trust) lo += 0.3 * Math.min(PW.trust(S, a, m.id), PW.trust(S, b, m.id));
      const s = lo + (HOSTS[m.key] || 0) + Math.log(m.gdp + 1) * 1.5 + (human(m) ? 12 : 0) + rnd(S) * 12;
      if (s > bs) { bs = s; best = m; }
    }
    return best;
  }
  // how badly he wants out: 0 not at all, 1 today
  function hurt(S, c, e) {
    const r = strength(c) / Math.max(0.05, strength(S.c[e]));
    let holds = 0; for (const k of PW.idx(S).ctl[c.id]) if (S.p[k].owner === e) holds++;
    return clamp((62 - (c.will != null ? c.will : 60)) / 60 + (r < 0.6 ? 0.25 : r > 1.8 ? -0.25 : 0) + (c.crisis ? 0.2 : 0) + PW.occupiedShare(S, c) * 0.8
      + (holds ? 0.12 : 0) + (c.ammo != null && c.ammo < 0.35 ? 0.15 : 0) - c.leader.aggr * 0.25, 0, 1);
  }
  // what he would sign: "white" everyone home, "truce" stop on the line, "status" the line is the border
  function takes(S, c, e, terms, m) {
    let mine = 0, his = 0;
    for (const p of S.p) { if (p.owner === c.id && p.ctl === e) mine++; else if (p.owner === e && p.ctl === c.id) his++; }
    const h = hurt(S, c, e) + (m ? 0.08 : 0);
    if (terms === "status") return h + (his && !mine ? 0.5 : 0) - (mine ? 0.45 + mine * 0.02 : 0) > 0.45;
    if (terms === "truce") return h - (mine ? 0.12 : 0) + (his ? 0.12 : 0) > 0.42;
    return h + (mine ? 0.3 : 0) - (his ? 0.2 + his * 0.03 : 0) > 0.45;
  }
  function tables(S) {
    for (const k in S.wars) {
      const w = S.wars[k], A = S.c[w.a], B = S.c[w.b];
      if (!A.alive || !B.alive || A.lord >= 0 || B.lord >= 0) continue;
      if (w.talks) { if (S.day >= w.talks.due) close(S, w); continue; }
      if (S.day - w.day < 60 || S.day - w.tried < 100) continue;
      const ha = hurt(S, A, B.id), hb = hurt(S, B, A.id), stuck = w.dig > 0.8 ? 0.15 : 0;
      const p = human(A) || human(B) ? (Math.max(ha, hb) + stuck > 0.5 ? 0.25 : 0) : clamp((ha + hb) / 2 + stuck - 0.38, 0, 0.6);
      if (rnd(S) >= p) continue;
      const m = mediatorFor(S, w.a, w.b);
      if (!m) continue;
      if (!human(m)) { convene(S, w, m); continue; }
      const t = ha > hb ? w.a : w.b;
      if (ask(S, m, "host", "leader:" + t, { t: t, u: t === w.a ? w.b : w.a }, [{ label: "Bring them here", act: { type: "mediate", t: w.a, u: w.b } }, { label: "Not our war", act: { type: "noop" } }], 20, { gap: 120 })) w.tried = S.day;
    }
  }
  function convene(S, w, m) {
    w.talks = { m: m.id, due: S.day + 20 + Math.floor(rnd(S) * 25) }; w.tried = S.day;
    logEv(S, m.id, "talks", { t: w.a, u: w.b, p: m.cap });
  }
  function close(S, w) {
    const m = S.c[w.talks.m], A = S.c[w.a], B = S.c[w.b]; w.talks = null;
    const held = S.p.some(function (p) { return (p.owner === w.a && p.ctl === w.b) || (p.owner === w.b && p.ctl === w.a); });
    // the paper most likely to be signed first; if nobody holds anything there is only one paper
    const order = held ? ["truce", "status", "white"] : ["white"];
    const hu = human(A) ? A : human(B) ? B : null, ai = hu === A ? B : A;
    for (const t of order) {
      if (hu) {
        if (!human(ai) && !takes(S, ai, hu.id, t, m)) continue;
        ask(S, hu, "truce", "leader:" + m.id, { t: ai.id, m: m.id, terms: t }, [{ label: "Sign it", act: { type: "accept", t: ai.id, kind: "peace", terms: t, m: m.id } }, { label: "Walk out", act: { type: "refuseOffer", t: ai.id, kind: "peace" } }], 20, { critical: true });
        return;
      }
      if (takes(S, A, B.id, t, m) && takes(S, B, A.id, t, m)) { X.makePeace(S, w.a, w.b, t, m.id); return; }
    }
    logEv(S, m.id, "talksFail", { t: w.a, u: w.b });
    A.will = Math.min(100, (A.will || 50) + 2); B.will = Math.min(100, (B.will || 50) + 2);
    if (human(m)) m.heat.pride = Math.max(0, m.heat.pride - 4);
  }
  // a truce is a promise two armies look at down their sights
  function trucesDay(S) {
    for (const k in S.truce) {
      const t = S.truce[k], A = S.c[t.a], B = S.c[t.b];
      if (!A.alive || !B.alive || A.lord === B.id || B.lord === A.id || A.war.indexOf(t.b) >= 0) { delete S.truce[k]; continue; }
      const line = S.p.some(function (p) { return (p.owner === t.a && p.ctl === t.b) || (p.owner === t.b && p.ctl === t.a); });
      if (!line) { delete S.truce[k]; continue; }
      if (S.day - t.day > 1100 && S.rel[t.a][t.b] > -20) { delete S.truce[k]; logEv(S, t.a, "truceHeld", { t: t.b }); continue; }
      if (S.day - t.day < 150) continue;
      for (let s = 0; s < 2; s++) {
        const c = s ? B : A, o = s ? A : B;
        if (human(c) || c.lord >= 0 || c.war.length || c.crisis) continue;
        const r = clamp(odds(S, c.id, o.id), 0, 2);
        if (r > 0.9 && rnd(S) < 0.01 * c.leader.aggr * r * (t.m >= 0 && S.c[t.m].alive ? 0.6 : 1)) { X.startWar(S, c.id, o.id, "truce"); break; }
      }
    }
  }

  // ============================================================ a strike on somebody he is not at war with
  function struck(S, c, T, p) {
    rel(S, c.id, T.id, -45); if (PW.trustAdd) PW.trustAdd(S, T.id, c.id, -45);
    T.rally += 9; c.rally += 2;
    for (const o of S.c) if (o.alive && o.id !== c.id && o.id !== T.id) rel(S, o.id, c.id, o.allies.indexOf(T.id) >= 0 ? -20 : o.freedom > 60 ? -4 : -2);
    if (human(T)) {
      ask(S, T, "struck", "general", { t: c.id, p: p.id }, [{ label: "Hit back", act: { type: "hitBack", t: c.id } }, { label: "Take it to the world", act: { type: "appeal", t: c.id } }], 10, { critical: true, lapse: 1 });
      return;
    }
    if (!(S.echo || []).some(function (e) { return e.k === "answer" && e.c === T.id && e.t === c.id; })) PW.later(S, T, 2 + rnd(S) * 5, "answer", { t: c.id, p: p.id });
  }
  PW.ECHO = PW.ECHO || {};
  PW.ECHO.answer = function (S, T, e) {
    const c = S.c[e.t]; if (!c.alive || T.war.indexOf(c.id) >= 0) return;
    const L = T.leader, near = PW.reach(S, T.id, c.id) > 0, r = odds(S, T.id, c.id);
    let together = r; for (const a of T.allies) if (S.c[a].alive && a !== c.id && S.rel[a][T.id] > 40) together += 0.35 * odds(S, a, c.id);
    if (near && (together > 1.1 || (L.aggr > 0.6 && together > 0.55))) { X.startWar(S, T.id, c.id, "strike"); return; }
    if (T.planes >= 4 && (near || T.planes > 60) && r > 0.12) { const tg = PW.bestTarget(S, c.id, T.id); if (tg) { X.airStrike(S, T, c.id, tg.p, tg.what, true); return; } }
    // a weak man with a strait has a strait
    if (PW.closeLane && L.aggr + L.mad > 0.6 && PW.closeLane(S, T)) return;
    // he swallows it, and does not forget
    logEv(S, T.id, "swallowed", { t: c.id });
    for (const o of S.c) if (o.alive && o.id !== c.id && o.freedom > 60 && S.rel[o.id][T.id] > 0) rel(S, o.id, c.id, -8);
  };

  PW.use({
    name: "war",
    create: function (S) {
      S.wars = {}; S.truce = {};
      for (const a of S.c) for (const b of a.war) if (a.id < b) {          // the wars already being fought: a line that has been there a while
        const first = a.posture[b] === "attack" ? a.id : b, w = open(S, first, first === b ? a.id : b, -250);
        w.last = -40; w.dig = 0.7;
      }
    },
    began: function (S, a, b, why) {
      if (S.truce && S.truce[key(a, b)]) delete S.truce[key(a, b)];
      if (!S.wars) S.wars = {};
      open(S, a, b, S.day);
      if (S.c[a].mob) delete S.c[a].mob;
      if (why === "truce" && PW.trustAdd) for (const o of S.c) if (o.alive && o.id !== a) PW.trustAdd(S, o.id, a, o.id === b ? -30 : -8);
    },
    ended: function (S, a, b, how) {
      if (S.wars) delete S.wars[key(a, b)];
      if (how.terms === "truce") (S.truce || (S.truce = {}))[key(a, b)] = { a: a, b: b, day: S.day, m: how.m };
      if (how.m < 0) return;
      const m = S.c[how.m];
      if (PW.trustAdd) { PW.trustAdd(S, a, m.id, 12); PW.trustAdd(S, b, m.id, 12); }
      if (human(m)) { m.heat.pride += 14; m.rally += 5; for (const o of S.c) if (o.alive && o.id !== m.id) rel(S, o.id, m.id, 4); }
    },
    war: warDay,
    struck: struck,
    country: function (S, c) { if (c.draft > 0 && !c.war.length && !human(c) && S.day % 30 === c.id % 30) c.draft--; },
    acts: {
      draft: function (S, c, T, a) {
        const v = clamp(Math.round(+a.v || 0), 0, 2), was = c.draft || 0; if (v === was) return { ok: true };
        c.draft = v; feel(S, c, v > was ? { young: -11 * (v - was), work: -4, flag: 3 } : { young: 6, work: 2 });
        if (c.will != null) c.will = clamp(c.will - 5 * (v - was), 5, 100);
        logEv(S, c.id, "draft", { v: v, up: v > was ? 1 : 0 });
        return { ok: true };
      },
      push: function (S, c, T, a) {
        const p = S.p[a.p | 0]; if (!p || c.war.indexOf(p.ctl) < 0) return { ok: false, why: "nowar" };
        if (c.push && S.day < c.push.until) return { ok: false, why: "have" };
        if (!X.obey(S, c, "general", 0.08)) return { ok: false, why: "refused", role: "general" };
        c.push = { p: p.id, t: p.ctl, from: S.day, until: S.day + 38 }; c.posture[p.ctl] = "attack";
        logEv(S, c.id, "push", { p: p.id, t: p.ctl });
        return { ok: true };
      },
      // weapons for somebody else's war: his army lasts longer, and his enemy knows whose shells they are
      arm: function (S, c, T, a) {
        if (!T) return { ok: false, why: "target" };
        const bn = clamp(+a.amt || c.gdp * 0.0006, 0.05, c.gdp * 0.01);
        sendArms(S, c, T, bn, true); if (PW.trustAdd) PW.trustAdd(S, T.id, c.id, 8);
        T.war.forEach(function (e) { rel(S, e, c.id, a.quiet ? -4 : -14); });
        if (a.quiet) { if (PW.secret) PW.secret(S, c, "quietArms", 7, { t: T.id }); }
        else logEv(S, c.id, "armed", { t: T.id, u: T.war.length ? T.war[0] : -1, amt: +bn.toFixed(1) });
        if (human(c)) PW.later(S, c, 380 + rnd(S) * 260, "arms", { t: T.id, who: c.leader.name });
        return { ok: true };
      },
      mediate: function (S, c, T, a) {
        const U = a.u != null ? S.c[a.u | 0] : null; if (!T || !U || T.war.indexOf(U.id) < 0) return { ok: false, why: "nowar" };
        const w = warOf(S, T.id, U.id); if (!w || w.talks) return { ok: false, why: "have" };
        const lo = S.rel[c.id][T.id] < S.rel[c.id][U.id] ? T : U;
        if (S.rel[c.id][lo.id] < -45) { logEv(S, lo.id, "refusedOffer", { t: c.id, kind: "host" }); return { ok: false, why: "no" }; }
        convene(S, w, c); return { ok: true };
      },
      hitBack: function (S, c, T) {
        const tg = T ? PW.bestTarget(S, T.id, c.id) : null; if (!tg) return { ok: false, why: "where" };
        X.airStrike(S, c, T.id, tg.p, tg.what, true); feel(S, c, { flag: 5 }); return { ok: true };
      },
      appeal: function (S, c, T) {
        if (!T) return { ok: false, why: "target" };
        for (const o of S.c) {
          if (!o.alive || o.id === c.id || o.id === T.id) continue;
          rel(S, o.id, T.id, o.freedom > 55 ? -14 : -4);
          if (!human(o) && o.freedom > 60 && S.rel[o.id][c.id] > 30 && S.rel[o.id][T.id] < 0 && o.sanctions.indexOf(T.id) < 0) { o.sanctions.push(T.id); logEv(S, o.id, "sanction", { t: T.id }); }
        }
        feel(S, c, { flag: -4, city: 3 }); logEv(S, c.id, "appeal", { t: T.id });
        return { ok: true };
      },
    },
  });
  PW.warOf = warOf; PW.truceOf = truceOf; PW.odds = odds; PW.warStrength = strength; PW.warTakes = takes; PW.warHurt = hurt; PW.sendArms = sendArms; PW.weakest = weakest; PW.pushChance = chance;
  if (typeof module !== "undefined" && module.exports) module.exports = PW;
})(typeof globalThis !== "undefined" ? globalThis : this);
