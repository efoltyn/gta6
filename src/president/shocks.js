/* ============================================================
   president/shocks.js — WHAT HAPPENS TO A COUNTRY THAT NOBODY ORDERED,
   AND WHAT COMES BACK A YEAR AFTER SOMEBODY DID.

   Hangs on president/world.js by use(). Everything is in the state and
   rolls only the state's own stream.

   THE STRAITS (S.lanes). Ten seas joined by the places ships have to
     pass: Hormuz, Bab el-Mandeb, Suez, Malacca, the Taiwan Strait, the
     Bosporus, Panama. Each is open (1), throttled or shut (0). A country's
     trade is worked out over what is open: cargo that can go round does,
     and costs more; cargo that cannot (oil out of the Gulf) stays where it
     is, and the world is short of it. A strait shuts because of who is at
     war beside it, because armed boats hunt in it, because one ship runs
     aground across it, or because it has not rained in Panama; and the
     insurers say so weeks before the ships stop. A navy big enough can
     escort through one, and get into a fight doing it.
   THE PRODUCERS (S.cartel). Every quarter the oil states agree on a cut or
     let one go, by what the barrel fetches, and some of them cheat.
   THE WEATHER (S.enso, c.har). El Nino comes and goes over years and says
     so months ahead. A country gathers one harvest a year; the ministry's
     estimate comes ten weeks before it and is a little wrong. When bread is
     dear the governments that can shut the granaries do, and the ones who
     buy theirs abroad find out what that means.
   DISASTERS. Storms in their seasons and on their coasts, earthquakes on
     their faults, floods, fires. A storm is on the satellite for days: you
     can clear the coast (and be wrong) or wait. After it, the region
     remembers who came.
   DISEASE (S.flu, c.epi). Once in several years something new. A cluster
     nobody can name, then a curve, carried by whoever trades and travels;
     doors and shops are shut or not, country by country, until there is a
     vaccine.
   PEOPLE ON THE MOVE (c.hosted, c.fled). War, hunger and ruin send people
     to the next country and then to the rich ones; they go home when they
     can.
   THE ECHO (S.echo; world.js later()). A decision with a tail puts its tail
     here with the day it was made. The bridge falls the winter after the
     money for bridges was cut, and the paper prints the date.

   PUBLIC  adds to CBZ.presWorld: lanes(S), lane(S, id), LANES,
     oilShock(S), hazard(S, pid) and the acts escort, reserve, quota,
     evacuate, relief, sendAid, shut, door, gate.
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};
  const PW = CBZ.presWorld || (typeof require === "function" ? require("./world.js") : null);
  const X = PW._, clamp = X.clamp, rnd = X.rnd, logEv = X.logEv, rel = X.rel, GI = PW.GI, GOODS = PW.GOODS;
  const at = function (S, key) { for (const c of S.c) if (c.key === key) return c; return null; };
  const live = function (S, key) { const c = at(S, key); return c && c.alive ? c : null; };
  function feel(S, c, d) { if (PW.feel) PW.feel(S, c, d); }
  function human(c) { return c.human != null && !c.out; }

  // ============================================================ THE STRAITS
  // the seas, and how far it is from one to the next (thousands of sea miles)
  const SEA = { atl: 0, med: 1, black: 2, red: 3, ind: 4, gulf: 5, scs: 6, eas: 7, pac: 8, satl: 9 };
  const EDGES = [
    ["atl", "med", 3], ["med", "black", 1, "bosporus"], ["med", "red", 1.4, "suez"], ["red", "ind", 1.6, "bab"], ["ind", "gulf", 1, "hormuz"],
    ["ind", "scs", 3, "malacca"], ["ind", "scs", 4.4], ["scs", "eas", 1.5, "taiwan"], ["scs", "eas", 2.3], ["eas", "pac", 5], ["scs", "pac", 7],
    ["atl", "pac", 3.6, "panama"], ["atl", "satl", 3.4], ["satl", "ind", 5], ["satl", "pac", 6],
  ];
  const LANES = [
    { id: "hormuz", at: [56.4, 26.5], name: "the Strait of Hormuz", by: ["irn", "omn", "are"] },
    { id: "bab", at: [43.3, 12.6], name: "the Red Sea", by: ["yem", "eri", "dji"] },
    { id: "suez", at: [32.4, 30.4], name: "the Suez Canal", by: ["egy"] },
    { id: "malacca", at: [101, 3], name: "the Strait of Malacca", by: ["mys", "idn", "sgp"] },
    { id: "taiwan", at: [119.6, 24.3], name: "the Taiwan Strait", by: ["chn", "twn"] },
    { id: "bosporus", at: [29, 41.1], name: "the Bosporus", by: ["tur"] },
    { id: "panama", at: [-79.7, 9.1], name: "the Panama Canal", by: ["pan"] },
  ];
  const LN = {}; LANES.forEach(function (l, i) { LN[l.id] = i; });
  // which seas a country trades from: the ones named here, or by where its capital stands
  const PORTS = { usa: ["atl", "pac"], can: ["atl", "pac"], mex: ["atl", "pac"], col: ["atl", "pac"], pan: ["atl", "pac"], gtm: ["atl", "pac"], hnd: ["atl", "pac"], cri: ["atl", "pac"], nic: ["atl", "pac"],
    rus: ["atl", "eas", "black"], tur: ["med", "black"], egy: ["med", "red"], isr: ["med"], sau: ["gulf", "red"], are: ["gulf", "ind"], omn: ["ind"], irn: ["gulf"], irq: ["gulf"], kwt: ["gulf"], bhr: ["gulf"], qat: ["gulf"],
    yem: ["ind"], sdn: ["red"], eri: ["red"], dji: ["ind", "red"], eth: ["ind", "red"], jor: ["red"], ssd: ["ind"], ukr: ["black"], rou: ["black"], bgr: ["black"], geo: ["black"], mda: ["black"], arm: ["black"], aze: ["black"],
    fra: ["atl", "med"], esp: ["atl", "med"], mar: ["atl", "med"], zaf: ["satl", "ind"], aus: ["ind", "scs", "eas"], idn: ["ind", "scs"], mys: ["ind", "scs"], tha: ["scs"], sgp: ["ind", "scs"], ind: ["ind"], lka: ["ind"], bgd: ["ind"], mmr: ["ind"],
    pak: ["ind"], twn: ["eas", "scs"], chn: ["eas", "scs"], phl: ["scs", "eas"], jpn: ["eas"], kor: ["eas"], prk: ["eas"], nzl: ["scs", "pac"], chl: ["pac"], per: ["pac"], ecu: ["pac"], bol: ["pac"], arg: ["satl"], ury: ["satl"], pry: ["satl"], bra: ["satl", "atl"],
    vnm: ["scs"], khm: ["scs"], lao: ["scs"], brn: ["scs"], mng: ["eas"], kaz: ["black", "eas"], uzb: ["black", "ind"], tkm: ["ind"], afg: ["ind"], tjk: ["ind"], kgz: ["eas"], npl: ["ind"], btn: ["ind"], slv: ["pac"] };
  function portsOf(row) {
    if (PORTS[row.id]) return PORTS[row.id];
    const la = row.cities[0][1], lo = row.cities[0][2];
    if (row.reg === "eu") return lo > 11 && la < 47 ? ["med"] : ["atl"];
    if (row.reg === "me") return ["med"];
    if (row.reg === "oc") return ["scs", "pac"];
    if (row.reg === "as") return ["scs"];
    if (row.reg === "na") return ["atl"];
    if (row.reg === "sa") return ["atl"];
    if (row.reg === "af") return la > 28 ? ["med"] : lo > 28 && la < 18 ? ["ind"] : la > 0 && lo < 28 ? ["atl"] : lo > 28 ? ["ind"] : ["satl"];
    return ["atl"];
  }
  // pipelines that go round Hormuz (the East-West line to the Red Sea, the line to Fujairah)
  const PIPE = { sau: 0.55, are: 0.5, irq: 0.2 };
  const CLASS = {};                                    // per scenario: the port classes, and each member's
  function classes(S) {
    if (CLASS[S.scen]) return CLASS[S.scen];
    const rows = CBZ.presScenarios ? CBZ.presScenarios.members(S.scen) : require("./scenarios.js").members(S.scen);
    const list = [], ix = {};
    const atC = rows.map(function (n) { const p = portsOf(n), k = p.join("+"); if (ix[k] == null) { ix[k] = list.length; list.push(p.map(function (s) { return SEA[s]; })); } return ix[k]; });
    return (CLASS[S.scen] = { at: atC, list: list, key: rows.map(function (n) { return n.id; }) });
  }
  function dist(open) {
    const N = 10, D = [];
    for (let i = 0; i < N; i++) { D.push(new Array(N).fill(99)); D[i][i] = 0; }
    EDGES.forEach(function (e) {
      const o = e[3] ? open[LN[e[3]]] : 1;
      if (o <= 0.06) return;
      const w = e[2] * (1 + (1 / o - 1) * 0.8), a = SEA[e[0]], b = SEA[e[1]];
      if (w < D[a][b]) D[a][b] = D[b][a] = w;
    });
    for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (D[i][k] + D[k][j] < D[i][j]) D[i][j] = D[i][k] + D[k][j];
    return D;
  }
  const BASE = dist([1, 1, 1, 1, 1, 1, 1]);
  let LC = null;                                       // the last answer (a scratch, rebuilt from the state)
  /* What the straits do to every country today: at[i] its port class, f[a][b]
     how willingly class a buys from class b, free/inn/out the share of its
     cargo that can leave, arrive, and reach the world outside the scenario,
     freight what the longer way adds to a price. null when all is open. */
  function lanes(S) {
    const L = S.lanes;
    if (!L || !L.length) return null;
    let shut = false;
    for (const l of L) if (l.open < 0.985) shut = true;
    if (!shut) return null;
    const key = S.scen + ":" + S.tv + ":" + L.map(function (l) { return l.open.toFixed(2); }).join(",");
    if (LC && LC.key === key) return LC.v;
    const C = classes(S), D = dist(L.map(function (l) { return l.open; })), nC = C.list.length;
    const best = function (T, a, b) { let m = 99; for (const x of C.list[a]) for (const y of C.list[b]) m = Math.min(m, T[x][y]); return m; };
    const f = [], extra = [];
    for (let a = 0; a < nC; a++) { f.push(new Float64Array(nC)); extra.push(new Float64Array(nC)); for (let b = 0; b < nC; b++) { const d0 = best(BASE, a, b), d1 = best(D, a, b); extra[a][b] = d1 >= 90 ? 90 : Math.max(0, d1 - d0); f[a][b] = d1 >= 90 ? 0.02 : Math.exp(-0.3 * extra[a][b]); } }
    const n = S.c.length, I = PW.idx(S), U = PW.universe();
    const W = S.c.map(function (c) { return c.alive ? c.gdp : 0; }), tw = W.reduce(function (x, y) { return x + y; }, 0);
    const oW = Math.max(0, U.gdp - tw);                // the world outside this scenario: it buys from the Atlantic and from the East
    const v = { at: C.at, f: f, near: I.land, free: new Float64Array(n), inn: new Float64Array(n), out: new Float64Array(n), freight: new Float64Array(n) };
    const reach = function (e) { return e >= 90 ? 0 : Math.exp(-0.05 * e); };
    const hubs = [SEA.atl, SEA.scs, SEA.eas];
    for (let i = 0; i < n; i++) {
      let r = 0, w = 0, fr = 0;
      for (let j = 0; j < n; j++) {
        if (j === i || !W[j]) continue;
        const e = I.land[i][j] ? 0 : extra[C.at[i]][C.at[j]];
        r += W[j] * reach(e); w += W[j]; fr += W[j] * Math.min(12, e);
      }
      // the outside world
      let hub = 90, hub0 = 99; for (const x of C.list[C.at[i]]) for (const h of hubs) { hub = Math.min(hub, D[x][h]); hub0 = Math.min(hub0, BASE[x][h]); }
      const eo = hub >= 90 ? 90 : Math.max(0, hub - hub0);
      r += oW * reach(eo); w += oW; fr += oW * Math.min(12, eo);
      const share = w > 0 ? r / w : 1, pipe = PIPE[C.key[i]] || 0;
      v.free[i] = clamp(Math.max(share, pipe), 0.03, 1); v.inn[i] = clamp(share, 0.25, 1); v.out[i] = clamp(Math.max(reach(eo), pipe), 0.03, 1);
      v.freight[i] = w > 0 ? clamp(fr / w * 0.018, 0, 0.35) : 0;
    }
    LC = { key: key, v: v };
    return v;
  }
  function lane(S, id) { return S.lanes ? S.lanes[LN[id]] : null; }
  function squeeze(S, id, to, days, why, by) {
    const l = lane(S, id); if (!l) return;
    if (l.to < 1 && to >= l.to && S.day < l.until) { l.until = Math.max(l.until, S.day + days); return; }
    l.to = to; l.until = S.day + Math.round(days); l.why = why; l.by = by != null ? by : -1; l.warn = null; l.escort = 0;
    logEv(S, l.by >= 0 ? l.by : -1, "lane", { l: id, open: +to.toFixed(2), why: why });
    S.fear += 0.05 * (1 - to);
  }
  // a government that has a strait and has been hit shuts it (war.js); false when it has none
  function closeLane(S, c) {
    if (!S.lanes) return false;
    for (let i = 0; i < S.lanes.length; i++) if (LANES[i].by[0] === c.key && S.lanes[i].to >= 1) { squeeze(S, LANES[i].id, 0.12, 45 + rnd(S) * 60, "war", c.id); return true; }
    return false;
  }
  // the insurers know first: a warning, and most of the time the thing itself
  function warnLane(S, id, to, days, why, by, lead) {
    const l = lane(S, id); if (!l || l.warn || l.to < 1) return;
    l.warn = { due: S.day + lead, to: to, days: Math.round(days), why: why, by: by != null ? by : -1, real: rnd(S) < 0.7 ? 1 : 0 };
    logEv(S, l.warn.by, "laneWarn", { l: id, why: why });
  }
  function lanesDay(S) {
    if (!S.lanes) return;
    for (const l of S.lanes) {
      if (l.warn && S.day >= l.warn.due) { const w = l.warn; l.warn = null; if (w.real) squeeze(S, l.id, w.to, w.days, w.why, w.by); }
      const want = S.day < l.until ? Math.min(1, l.to + (l.escort || 0)) : 1;
      if (S.day >= l.until && l.to < 1) { l.to = 1; l.escort = 0; logEv(S, -1, "laneOpen", { l: l.id }); }
      l.open = Math.abs(want - l.open) < 0.02 ? want : +(l.open + (want - l.open) * (want < l.open ? 0.3 : 0.06)).toFixed(3);
    }
    if (S.day % 7) return;
    const irn = live(S, "irn"), yem = live(S, "yem"), egy = live(S, "egy"), tur = live(S, "tur"), chn = live(S, "chn"), twn = live(S, "twn");
    if (irn) {
      const hot = irn.war.some(function (e) { return ["usa", "isr", "sau", "are", "gbr"].indexOf(S.c[e].key) >= 0; });
      if (hot && rnd(S) < 0.18) squeeze(S, "hormuz", 0.05 + rnd(S) * 0.25, 40 + rnd(S) * 90, "war", irn.id);
      else if (!hot && rnd(S) < 0.0016 + (irn.sanctionHit || 0) * 0.03) warnLane(S, "hormuz", 0.5 + rnd(S) * 0.25, 20 + rnd(S) * 45, "mines", irn.id, 14 + Math.floor(rnd(S) * 14));
    }
    if (yem && rnd(S) < 0.0045 + (yem.war.length ? 0.01 : 0)) warnLane(S, "bab", 0.25 + rnd(S) * 0.35, 70 + rnd(S) * 160, "boats", yem.id, 10 + Math.floor(rnd(S) * 15));
    if (egy) { if (egy.war.length && rnd(S) < 0.05) squeeze(S, "suez", 0.4, 60, "war", egy.id); else if (rnd(S) < 0.0011) squeeze(S, "suez", 0.02, 6 + rnd(S) * 6, "aground", egy.id); }
    if (tur && tur.war.length && rnd(S) < 0.06) squeeze(S, "bosporus", 0.25, 60, "war", tur.id);
    if (chn && twn && chn.war.indexOf(twn.id) >= 0) squeeze(S, "taiwan", 0.04, 30, "war", chn.id);
    const pan = live(S, "pan");
    if (pan && S.enso && S.enso.v > 0.6 && rnd(S) < 0.05) warnLane(S, "panama", 0.45 + rnd(S) * 0.2, 90 + rnd(S) * 120, "drought", pan.id, 35);
  }

  // ============================================================ THE PRODUCERS
  const OPEC = ["sau", "irq", "irn", "kwt", "are", "dza", "lby", "nga", "cog", "gab", "gnq", "ven", "rus", "kaz", "omn", "aze", "mex"];
  function cartelDay(S) {
    const K = S.cartel;
    if (!K || S.day < K.next) return;
    K.next = S.day + 91;
    const m = S.c.filter(function (c) { return c.alive && OPEC.indexOf(c.key) >= 0; });
    if (m.length < 4) { K.q = 0; return; }
    const r = S.P[GI.oil] / GOODS[GI.oil].P0, was = K.q;
    K.q = clamp(K.q + (r < 0.8 ? 0.04 : r < 0.95 ? 0.02 : r > 1.6 ? -0.06 : r > 1.2 ? -0.03 : 0), 0, 0.14);
    m.forEach(function (c) {
      if ((S.pacts || []).some(function (p) { return p.k === "pump" && p.by === c.id; })) { c.quota = 0; return; }        // he promised somebody more than he promised them
      if (human(c)) { if (K.q !== was) ask(S, c, "cartel", "trade", { q: Math.round(K.q * 100), up: K.q > was }, [{ label: "Keep to it", act: { type: "quota", v: K.q } }, { label: "Pump anyway", act: { type: "quota", v: 0 } }], 25, { pri: 2, lapse: 0 }); else c.quota = Math.min(c.quota || 0, K.q); return; }
      // a government short of money, or at war, signs and pumps
      const cheat = clamp((c.crisis ? 0.5 : 0) + (c.war.length ? 0.4 : 0) + (c.sanctionHit || 0) * 4 + X.hashStr(c.key + "quota") * 0.5, 0, 0.9);
      c.quota = +(K.q * (1 - cheat)).toFixed(3);
    });
    if (Math.abs(K.q - was) > 0.005) logEv(S, m.sort(function (a, b) { return b.sup[GI.oil] - a.sup[GI.oil] || a.id - b.id; })[0].id, "cartel", { q: +K.q.toFixed(3), up: K.q > was ? 1 : 0 });
  }

  // ============================================================ THE WEATHER
  const DRY = { nino: { aus: 0.22, ind: 0.12, idn: 0.12, tha: 0.14, vnm: 0.1, phl: 0.14, mys: 0.08, zaf: 0.2, zwe: 0.28, zmb: 0.24, moz: 0.18, mwi: 0.18, bwa: 0.2, nam: 0.2, eth: 0.12, gtm: 0.14, hnd: 0.14, nic: 0.1, slv: 0.14, col: 0.08, arg: -0.08, ury: -0.08, usa: -0.04, ken: -0.08 },
    nina: { arg: 0.24, ury: 0.18, pry: 0.2, bra: 0.08, usa: 0.08, ken: 0.2, som: 0.3, eth: 0.12, afg: 0.18, irq: 0.12, irn: 0.12, aus: -0.1, ind: -0.04, zaf: -0.06 } };
  function south(S, c) { const M = PW.geo(S), y = c.cap >= 0 ? M.provs[c.cap].ly : 0; return y > M.H * 0.52; }
  function weatherDay(S, m, d) {
    const E = S.enso;
    if (E) {
      E.v += (E.to - E.v) * 0.012;
      if (m === 4 && d === 1) {                        // May: what the ocean will do this winter
        const was = E.to; E.to = +clamp((rnd(S) + rnd(S) + rnd(S) - 1.5) * 1.5 - was * 0.35, -1.2, 1.2).toFixed(2);
        if (Math.abs(E.to) > 0.55) logEv(S, -1, "enso", { up: E.to > 0 ? 1 : 0 });
      }
    }
    const G2 = GI.grain, food = Math.max(S.P[G2] / GOODS[G2].P0, S.P[GI.food] / GOODS[GI.food].P0);
    for (const c of S.c) {
      if (!c.alive) continue;
      const hm = south(S, c) ? 1 : 7;                  // gathered in August, or in February
      if (d === 1 && m === (hm + 10) % 12) {           // ten weeks before: the fields are walked
        let bad = 0;
        if (E) { const T = E.v > 0 ? DRY.nino : DRY.nina; bad = (T[c.key] || 0) * Math.min(1.2, Math.abs(E.v)) * 1.1; }
        const luck = (rnd(S) + rnd(S) + rnd(S) - 1.5) * 0.16, fail = rnd(S) < 0.045 ? 0.12 + rnd(S) * 0.25 : 0;
        c.harN = +clamp(1 - bad + luck - fail, 0.45, 1.16).toFixed(3);
        const est = +clamp(c.harN + (rnd(S) - 0.5) * 0.12, 0.4, 1.2).toFixed(2);
        if (est < 0.86 && (human(c) || c.sup[G2] > 0.12 || c.pop > 60)) logEv(S, c.id, "harvest", { est: Math.round(est * 100) });
      }
      if (c.harN != null && m === hm) { c.har += clamp(c.harN - c.har, -0.03, 0.03); }
      // shut the granaries, or open them again
      if (!human(c) && S.day % 14 === c.id % 14) {
        if (!(c.ban && c.ban.grain) && food > 1.45 && c.sup[G2] > c.dem[G2] * 1.05 && c.leader.auth + (1 - c.har) * 2 > 0.62 && rnd(S) < 0.35) { c.ban = { grain: 1 }; logEv(S, c.id, "ban", { good: "grain", on: 1 }); S.fear += 0.01; }
        else if (c.ban && c.ban.grain && (food < 1.22 || rnd(S) < 0.04)) { delete c.ban; logEv(S, c.id, "ban", { good: "grain", on: 0 }); }
      }
    }
  }

  // ============================================================ DISASTERS
  // where they happen: [kind, latS, latN, lonW, lonE, first month, last month (may wrap), how often]
  const ZONES = [
    ["storm", 24, 41, -98, -70, 5, 10, 1.1], ["storm", 10, 24, -98, -58, 5, 10, 1.2], ["storm", 5, 40, 106, 145, 4, 11, 1.4], ["storm", 6, 25, 76, 96, 3, 11, 0.9],
    ["storm", -27, -10, 31, 62, 10, 3, 0.8], ["storm", -25, -8, 112, 180, 10, 3, 0.9],
    ["quake", 30, 46, 128, 147, 0, 11, 0.7], ["quake", 4, 26, 117, 128, 0, 11, 0.6], ["quake", -11, 6, 94, 152, 0, 11, 0.8], ["quake", -47, -8, 152, 180, 0, 11, 0.5], ["quake", -46, 12, -82, -66, 0, 11, 0.6],
    ["quake", 7, 23, -107, -82, 0, 11, 0.6], ["quake", 32, 62, -155, -114, 0, 11, 0.35], ["quake", 34, 44, 12, 62, 0, 11, 0.6], ["quake", 23, 41, 62, 100, 0, 11, 0.5], ["quake", 30, 36, -8, 10, 0, 11, 0.3],
    ["flood", 5, 35, 65, 122, 5, 9, 1.0], ["flood", -5, 18, -18, 48, 5, 10, 0.7], ["flood", 40, 60, -10, 40, 4, 8, 0.5], ["flood", -35, 5, -75, -34, 10, 4, 0.6], ["flood", 28, 50, -125, -68, 2, 6, 0.6],
    ["fire", 32, 50, -125, -112, 6, 10, 1.0], ["fire", 35, 45, -10, 30, 5, 8, 0.8], ["fire", -44, -20, 113, 154, 10, 2, 1.0], ["fire", 48, 65, -130, -75, 4, 8, 0.7], ["fire", -40, -28, -75, -68, 11, 2, 0.6],
  ];
  const HAZ = {};
  function hazards(S) {                                // per province: the zones it lies in (from the map, once)
    if (HAZ[S.scen]) return HAZ[S.scen];
    const M = PW.geo(S), E = CBZ.presEarth || require("./earth.js");
    const H = M.provs.map(function (g) {
      const lat = E.latN - (g.ly + 0.5) * E.step, lon = E.lonW + (g.lx + 0.5) * E.step, out = [];
      ZONES.forEach(function (z, i) { if (lat >= z[1] && lat <= z[2] && lon >= z[3] && lon <= z[4] && (z[0] !== "storm" || g.coast > 0)) out.push(i); });
      return out;
    });
    return (HAZ[S.scen] = H);
  }
  function inSeason(z, m) { return z[5] <= z[6] ? m >= z[5] && m <= z[6] : m >= z[5] || m <= z[6]; }
  function richness(c) { return clamp(c.gdp / Math.max(0.001, c.pop) / 50, 0.02, 1.3); }
  function hit(S, c, p, kind, sev, clear) {
    // what stands up to it is what was built: rich countries build better, and the money for works keeps it so
    const weak = clamp(1.05 - richness(c) * 0.5 - (c.budget.infra - 2.4) * 0.09, 0.2, 1.25), x = sev * weak;
    p.dmg.city = clamp(p.dmg.city + x * (kind === "quake" ? 0.4 : 0.22), 0, 0.9);
    p.dmg.power = clamp(p.dmg.power + x * 0.5, 0, 0.9);
    p.dmg.fact = clamp(p.dmg.fact + x * 0.25, 0, 0.9);
    if (kind === "flood" || kind === "fire") p.dmg.raw = clamp(p.dmg.raw + x * 0.2, 0, 0.9);
    const dead = Math.round(Math.min(p.pop, 12) * 1e6 * x * x * weak * (kind === "quake" ? 0.0016 : 0.00018) * (clear ? 0.12 : 1));
    c.debt += c.gdp * Math.min(0.02, x * 0.02 * p.pop / Math.max(0.1, c.pop));
    logEv(S, c.id, "disaster", { p: p.id, kind: kind, dead: dead, sev: +sev.toFixed(2) });
    if (!human(c)) { p.neg = Math.min(20, (p.neg || 0) + x * 6 * (1 - richness(c) * 0.6)); if (dead > 200 && c.regime !== "autocracy") c.approval -= Math.min(4, dead / 1500); }
    return dead;
  }
  function disasterDay(S, m) {
    const H = hazards(S);
    // a storm that is on the satellite
    if (S.storm) for (const st of S.storm.slice()) {
      if (S.day < st.due) continue;
      S.storm = S.storm.filter(function (x) { return x !== st; });
      const p = S.p[st.p], c = S.c[p.ctl];
      if (!c.alive) continue;
      if (st.miss) { logEv(S, c.id, "stormMiss", { p: p.id, clear: st.clear ? 1 : 0 }); if (st.clear) { feel(S, c, { biz: -3, city: -2 }); p.neg = (p.neg || 0) + 3; } continue; }
      const dead = hit(S, c, p, "storm", st.sev, st.clear);
      if (human(c)) after(S, c, p, "storm", dead, st);
    }
    if (S.day < 25) return;
    // one roll a day over the whole map, and a second one for a country somebody is playing (his own weather is news to him)
    const roll = function (list, rate) {
      if (!list.length || rnd(S) >= rate) return;
      for (let k = 0; k < 6; k++) {
        const pid = list[Math.floor(rnd(S) * list.length) % list.length], hz = H[pid];
        if (!hz.length) continue;
        const z = ZONES[hz[Math.floor(rnd(S) * hz.length) % hz.length]];
        if (!inSeason(z, m) || rnd(S) > z[7]) continue;
        const p = S.p[pid], c = S.c[p.ctl], sev = clamp(0.25 + rnd(S) * rnd(S) * 0.95, 0, 1.1);
        if (!c.alive) return;
        if (z[0] === "storm") {
          const lead = 9 + Math.floor(rnd(S) * 5), st = { p: pid, due: S.day + lead, sev: +sev.toFixed(2), miss: rnd(S) < 0.38 ? 1 : 0, clear: 0 };
          (S.storm || (S.storm = [])).push(st);
          if (sev > 0.45 || human(c)) logEv(S, c.id, "storm", { p: pid, days: lead });
          if (human(c)) ask(S, c, "storm", "security", { p: pid, days: lead, sev: st.sev, by: st.due }, [{ label: "Clear the coast", act: { type: "evacuate", p: pid } }, { label: "Wait for morning", act: { type: "noop" } }], lead - 1, { critical: true });
        } else { const dead = hit(S, c, p, z[0], sev, false); if (human(c)) after(S, c, p, z[0], dead, null); else if (dead > 400) offerAid(S, c, p, z[0], dead); }
        return;
      }
    };
    roll(S.p.map(function (p) { return p.id; }), 0.03 * clamp(S.c.length / 60, 0.3, 2.5));
    for (const c of S.c) if (human(c) && c.alive) roll(PW.idx(S).ctl[c.id], 0.0075);
  }
  // it is over; what the region sees next is you, or nobody
  function after(S, c, p, kind, dead, st) {
    p.neg = Math.min(25, (p.neg || 0) + 4 + dead / 400);
    if (st && !st.clear && dead > 8 && PW.secret) PW.secret(S, c, "warned", 2 + dead / 300, { p: p.id });
    ask(S, c, "relief", "governor:" + p.id, { p: p.id, kind: kind, dead: dead }, [{ label: "Send everything", act: { type: "relief", p: p.id, v: 1 } }, { label: "Leave it to him", act: { type: "relief", p: p.id, v: 0 } }], 14, { critical: true, lapse: 1 });
  }
  // a neighbour under the rubble: help him, and he remembers it
  function offerAid(S, c, p, kind, dead) {
    for (const h of S.c) {
      if (!human(h) || h.id === c.id || h.war.indexOf(c.id) >= 0) continue;
      ask(S, h, "aid", "leader:" + c.id, { t: c.id, p: p.id, kind: kind, dead: dead }, [{ label: "Send our people", act: { type: "sendAid", t: c.id, p: p.id } }, { label: "Send condolences", act: { type: "noop" } }], 12, { gap: 90 });
    }
    // and governments that never play each other send theirs too
    let best = null, bs = 0;
    for (const o of S.c) if (o.alive && o.id !== c.id && !human(o) && o.gdp > c.gdp && c.war.indexOf(o.id) < 0) { const s = (S.rel[o.id][c.id] + 60) * Math.sqrt(o.gdp) * (0.4 + rnd(S)); if (s > bs) { bs = s; best = o; } }
    if (best) { rel(S, best.id, c.id, 9); if (PW.trustAdd) PW.trustAdd(S, c.id, best.id, 8); p.neg = Math.max(0, (p.neg || 0) - 3); logEv(S, best.id, "sentAid", { t: c.id, p: p.id }); }
  }

  // ============================================================ DISEASE
  function fluStart(S) {
    const pool = S.c.filter(function (c) { return c.alive && c.pop > 3; });
    if (!pool.length) return;
    let t = 0; const w = pool.map(function (c) { const x = Math.sqrt(c.pop) * (1.4 - Math.min(1, richness(c))); t += x; return x; });
    let r = rnd(S) * t, k = 0; while (k < pool.length - 1 && (r -= w[k]) > 0) k++;
    const c = pool[k];
    S.flu = { from: c.id, day: S.day, r0: +(1.8 + rnd(S) * 1.3).toFixed(2), kill: +(0.002 + rnd(S) * rnd(S) * 0.012).toFixed(4), vax: 0, named: 0, dead: 0 };
    S.c.forEach(function (o) { o.epi = { i: 0, r: 0 }; });
    c.epi.i = 0.00002;
    for (const h of S.c) if (human(h)) PW.report && PW.report(S, h, { k: "cluster", t: c.id, conf: clamp(0.35 + h.budget.security * 0.06 + (h.id === c.id ? 0.2 : 0), 0.3, 0.8), truth: 1 });
  }
  function fluDay(S) {
    const F = S.flu;
    if (!F) { if (S.day > 150 && rnd(S) < 1 / (365 * 7.5)) fluStart(S); return; }
    let pop = 0, inf = 0;
    for (const c of S.c) if (c.alive && c.epi) { pop += c.pop; inf += c.epi.i * c.pop; }
    const abroad = pop > 0 ? inf / pop : 0;
    // the laboratories: every research budget in the world, from the day it has a name
    if (F.named) F.vax = Math.min(1, F.vax + 1 / 300);
    let live2 = false;
    for (const c of S.c) {
      if (!c.alive || !c.epi) continue;
      const e = c.epi, s = Math.max(0, 1 - e.i - e.r), shut = c.shut || 0, gate = (c.door ? 0.3 : 1);
      let near = 0; const L = PW.idx(S).land[c.id]; for (const k in L) { const o = S.c[k]; if (o.epi) near = Math.max(near, o.epi.i); }
      const beta = F.r0 / 9 * (1 - 0.72 * shut) * (1 - (c.fear9 || 0));
      const come = (abroad * 0.02 + near * 0.012) * gate * s;
      const neu = Math.min(s, beta * e.i * s + come), rec = e.i / 9;
      const shot = F.vax >= 1 ? 0.0012 + 0.004 * Math.min(1, richness(c)) : 0;
      e.i = Math.max(0, e.i + neu - rec); e.r = Math.min(1, e.r + rec + s * shot);
      if (e.i < 1e-7) e.i = 0;
      // people keep themselves at home when they know somebody who died
      c.fear9 = clamp((c.fear9 || 0) + (Math.min(0.35, e.i * 9) - (c.fear9 || 0)) * 0.05, 0, 0.35);
      const full = clamp(e.i / 0.012, 0, 3), dead = rec * c.pop * 1e6 * F.kill * (0.6 + 0.5 * full) * (1.25 - 0.45 * Math.min(1, c.budget.welfare / 14));
      e.dead = (e.dead || 0) + dead; F.dead += dead;
      c.sick = e.i;
      if (e.i > 0.00002) live2 = true;
      const perM = dead / Math.max(0.01, c.pop);       // deaths a million a day
      if (perM > 0.5) { c.approval -= Math.min(0.06, perM * 0.008); }
      if (shut > 0.05) { feel(S, c, { biz: -0.05 * shut, young: -0.04 * shut, flag: -0.025 * shut, old: 0.02 * shut }); if (S.day % 10 === 0) c.unrest += shut * 0.8; }
      if (!human(c)) {
        // his doctors, his temper, and how long the shops have been shut
        const tol = 0.0035 + (1 - c.leader.auth) * 0.0025 + c.leader.prot * 0.002;
        const wantS = e.i > tol ? 0.8 : e.i > tol * 0.35 ? 0.4 : 0;
        if (S.day % 7 === c.id % 7) { const tired = clamp(((c.memo.shutDays || 0) - 90) / 200, 0, 0.7); c.shut = +clamp((c.shut || 0) + clamp(wantS * (1 - tired) - (c.shut || 0), -0.2, 0.3), 0, 0.85).toFixed(2); }
        c.door = abroad > 0.0002 && F.vax < 1 && c.leader.prot > 0.35 ? 1 : 0;
      } else if (F.named) {
        const big = c.shut || 0;
        if (e.i > 0.0008 && big < 0.3) ask(S, c, "flu", "doctor", { i: +(e.i * 100).toFixed(2), dead: Math.round(e.dead), up: 1 }, [{ label: "Shut the country", act: { type: "shut", v: 0.8 } }, { label: "Keep it open", act: { type: "noop" } }], 16, { gap: 45, pri: 2 });
        else if (e.i < 0.0006 && big > 0.3) ask(S, c, "flu", "doctor", { i: +(e.i * 100).toFixed(2), dead: Math.round(e.dead), up: 0 }, [{ label: "Open up", act: { type: "shut", v: 0 } }, { label: "Stay shut", act: { type: "noop" } }], 16, { gap: 40, pri: 2 });
      }
      c.memo.shutDays = c.shut > 0.1 ? (c.memo.shutDays || 0) + 1 : Math.max(0, (c.memo.shutDays || 0) - 1);
    }
    if (!F.named && abroad > 0.000002) { F.named = S.day; logEv(S, F.from, "flu", {}); S.fear += 0.12; }
    if (F.vax >= 1 && !F.shot) { F.shot = S.day; logEv(S, -1, "vaccine", {}); }
    // it burns out
    if (!live2 || S.day - F.day > 1300) {
      if (F.named) logEv(S, -1, "fluOver", { dead: Math.round(F.dead / 1000) });
      for (const c of S.c) { if (c.epi && c.epi.dead > 0) { c.pop = Math.max(0.001, c.pop - c.epi.dead / 1e6); if (human(c)) c.memo.fluDead = Math.round(c.epi.dead); } delete c.epi; c.shut = 0; c.sick = 0; c.door = 0; delete c.fear9; }
      S.flu = null;
    }
  }

  // ============================================================ PEOPLE ON THE MOVE
  function moveDay(S) {
    const I = PW.idx(S), n = S.c.length;
    // where they can go when they cannot stay
    const rich = S.c.filter(function (c) { return c.alive && richness(c) > 0.35; }).sort(function (a, b) { return b.gdp - a.gdp || a.id - b.id; }).slice(0, 14);
    for (const c of S.c) {
      if (!c.alive) continue;
      const occ = c.war.length ? PW.occupiedShare(S, c) : 0;
      let dmg = 0, pp = 0; if (c.war.length || S.day % 28 === 0) { for (const k of I.own[c.id]) { const p = S.p[k]; dmg += p.pop * Math.max(p.dmg.city, p.dmg.nuke); pp += p.pop; } c.memo.ruin = pp > 0 ? +(dmg / pp).toFixed(3) : 0; }
      const push = occ * 0.9 + (c.war.length && occ + (c.memo.ruin || 0) > 0.01 ? 0.08 : 0) + (c.memo.ruin || 0) * 0.8 + Math.max(0, 0.95 - c.fill[GI.food]) * 1.6 + Math.max(0, c.unrest - 70) * 0.004 + (c.defaulted > 0.7 && richness(c) < 0.3 ? 0.03 : 0);
      if (push > 0.03) {
        const go = c.pop * Math.min(0.012, push * 0.006) * (1 - Math.min(0.9, (c.fled || 0) / Math.max(0.01, c.pop) / 0.3));
        if (go <= 0.0002) continue;
        // the next country first; the ones with money after
        const to = {}; let tw = 0;
        for (const k in I.land[c.id]) { const o = S.c[k]; if (!o.alive || c.war.indexOf(o.id) >= 0) continue; const w = 3 * (o.gate ? 0.15 : 1) * (0.4 + richness(o)); to[k] = w; tw += w; }
        for (const o of rich) { if (o.id === c.id || c.war.indexOf(o.id) >= 0) continue; const w = 0.35 * (o.gate ? 0.3 : 1) * (o.held ? 0.4 : 1) * Math.sqrt(o.pop / 40); to[o.id] = (to[o.id] || 0) + w; tw += w; }
        if (!tw) continue;
        for (const k in to) S.c[k].hosted = +((S.c[k].hosted || 0) + go * to[k] / tw).toFixed(4);
        c.fled = +((c.fled || 0) + go).toFixed(4);
      } else if (c.fled > 0.01) {
        // home again, slowly
        const back = c.fled * 0.012; c.fled = +(c.fled - back).toFixed(4);
        let th = 0; for (const o of S.c) th += o.hosted || 0;
        if (th > 0) for (const o of S.c) if (o.hosted) o.hosted = +Math.max(0, o.hosted - back * o.hosted / th).toFixed(4);
      }
    }
    for (const c of S.c) {
      if (!c.alive || !(c.hosted > 0.001)) continue;
      const h = c.hosted / Math.max(0.01, c.pop), was = c.memo.host0 || 0;
      c.debt += c.hosted * 0.09 * Math.min(1, richness(c)) ;                 // beds, schools: $5,000 a head a year where a head costs that
      if (h > 0.004) feel(S, c, { flag: -Math.min(0.35, h * 9), work: -Math.min(0.2, h * 5), city: h > 0.03 ? -0.05 : 0.02 });
      c.hosted = +(c.hosted * 0.9975).toFixed(4);                          // some settle: they are not guests any more
      if (human(c) && h - was > 0.0025) { if (ask(S, c, "border", "security", { n: +c.hosted.toFixed(2) }, [{ label: "Shut the gate", act: { type: "gate", on: 1 } }, { label: "Let them in", act: { type: "noop" } }], 20, { gap: 150 })) c.memo.host0 = h; }
      else if (!human(c) && !c.gate && h > 0.012 && (c.leader.prot > 0.45 || c.approval < 38) && rnd(S) < 0.05) { c.gate = 1; logEv(S, c.id, "gate", { on: 1 }); }
      if (c.gate && !human(c) && h < 0.004) { c.gate = 0; }
      if (h < was) c.memo.host0 = +h.toFixed(4);
    }
  }

  // ============================================================ THE ECHO
  // what a decision comes back as. Each says whether it still applies: money put back in time is a bridge that stands.
  const ECHO = {
    bridge: function (S, c, e) {
      if (c.budget.infra >= e.v0 - 0.25) return;
      const mine = PW.idx(S).ctl[c.id]; if (!mine.length) return;
      const p = S.p[mine[Math.floor(rnd(S) * mine.length) % mine.length]], dead = 6 + Math.floor(rnd(S) * 40);
      p.neg = (p.neg || 0) + 9; p.dmg.fact = Math.min(0.9, p.dmg.fact + 0.04); c.heat.scandal += 10; c.scandal += 3; feel(S, c, { city: -4, work: -3, old: -3 });
      logEv(S, c.id, "echo", { e: "bridge", p: p.id, dead: dead, from: e.day });
    },
    opened: function (S, c, e) {
      if (c.budget.infra < e.v0 + 0.3) return;
      const mine = PW.idx(S).ctl[c.id]; if (!mine.length) return;
      const p = S.p[mine[Math.floor(rnd(S) * mine.length) % mine.length]]; p.neg = Math.max(-10, (p.neg || 0) - 8); c.prod *= 1.002; feel(S, c, { work: 4, biz: 3 });
      logEv(S, c.id, "echo", { e: "opened", p: p.id, from: e.day });
    },
    ward: function (S, c, e) {
      if (c.budget.welfare >= e.v0 - 0.6) return;
      feel(S, c, { old: -7, poor: -6 }); c.scandal += 2; c.heat.scandal += 6;
      logEv(S, c.id, "echo", { e: "ward", from: e.day });
    },
    lab: function (S, c, e) { if (c.budget.research < e.v0 + 0.3) return; c.prod *= 1.004; c.heat.pride += 6; feel(S, c, { city: 4, biz: 4 }); logEv(S, c.id, "echo", { e: "lab", from: e.day }); },
    inquiry: function (S, c, e) {
      const p = S.p[e.p]; if (!p) return;
      const bad = !e.came;
      if (bad) { c.scandal += 5; c.heat.scandal += 12; p.neg = (p.neg || 0) + 6; feel(S, c, { city: -4, poor: -3 }); } else { p.neg = Math.max(-8, (p.neg || 0) - 6); feel(S, c, { poor: 2, old: 2 }); }
      logEv(S, c.id, "echo", { e: bad ? "inquiry" : "rebuilt", p: e.p, from: e.day });
    },
    arms: function (S, c, e) {
      // rifles outlive the war they were sent for
      const T = S.c[e.t]; if (!T) return;
      const near = Object.keys(PW.idx(S).land[e.t] || {}).map(Number).filter(function (k) { return S.c[k].alive && k !== c.id; });
      if (!near.length) return;
      const N = S.c[near[Math.floor(rnd(S) * near.length) % near.length]];
      N.unrest += 6; N.anger += 4; rel(S, N.id, c.id, -12); if (human(c)) { c.heat.scandal += 6; c.scandal += 2; }
      logEv(S, c.id, "echo", { e: "arms", t: N.id, u: e.t, from: e.day });
    },
    vets: function (S, c, e) {
      if (c.budget.welfare >= (e.v0 || 0) + 0.5) { feel(S, c, { flag: 4, work: 2 }); logEv(S, c.id, "echo", { e: "vetsOk", from: e.day }); return; }
      feel(S, c, { flag: -7, work: -3, old: -2 }); logEv(S, c.id, "echo", { e: "vets", dead: e.dead, from: e.day });
    },
    plant: function (S, c, e) {
      // a tariff builds one factory here and closes another that bought from abroad
      const tt = c.tariffs[e.t]; if (!tt) return;
      const mine = PW.idx(S).ctl[c.id].map(function (k) { return S.p[k]; }).filter(function (p) { return p.fact[e.g] != null; }); if (!mine.length) return;
      const p = mine[Math.floor(rnd(S) * mine.length) % mine.length]; p.fact[e.g] *= 1.05; p.neg = Math.max(-10, (p.neg || 0) - 5); feel(S, c, { work: 3, biz: -2 });
      logEv(S, c.id, "echo", { e: "plant", p: p.id, g: e.g, t: e.t, from: e.day });
    },
    moved: function (S, c, e) {
      if (c.deals.indexOf(e.t) < 0) return;
      const mine = PW.idx(S).ctl[c.id].map(function (k) { return S.p[k]; }).filter(function (p) { return p.fact.steel; }); if (!mine.length) return;
      const p = mine[Math.floor(rnd(S) * mine.length) % mine.length]; p.neg = (p.neg || 0) + 7; feel(S, c, { work: -4, biz: 3 });
      logEv(S, c.id, "echo", { e: "moved", p: p.id, t: e.t, from: e.day });
    },
    base: function (S, c, e) {
      // c hosts e.t's base: soldiers in a town that did not ask for them
      const L = S.c[e.t]; if (!L || !L.bases || L.bases.indexOf(c.id) < 0) return;
      c.heat.pride += 4; feel(S, c, { flag: -6, young: -4 }); rel(S, c.id, L.id, -10);
      logEv(S, c.id, "echo", { e: "base", t: L.id, from: e.day });
      PW.later(S, c, 420, "base", { t: e.t, day: e.day });
    },
    court: function (S, c, e) { if (c.freedom < 45) return; c.scandal += 5; c.heat.crackdown += 8; feel(S, c, { city: -5, young: -6 }); logEv(S, c.id, "echo", { e: "court", from: e.day }); },
  };
  function echoDay(S) {
    if (!S.echo || !S.echo.length) return;
    const due = S.echo.filter(function (e) { return e.due <= S.day; });
    if (!due.length) return;
    S.echo = S.echo.filter(function (e) { return e.due > S.day; });
    for (const e of due) {
      const c = S.c[e.c]; if (!c || !c.alive) continue;
      // it comes back on the man who did it; another leader inherits only the weather
      if (e.who && e.who !== c.leader.name) continue;
      const f = ECHO[e.k] || (PW.ECHO && PW.ECHO[e.k]);
      if (f) f(S, c, e);
    }
  }

  // ============================================================ what the world hears, it answers
  function heard(S, e) {
    const c = e.c >= 0 ? S.c[e.c] : null;
    if ((e.k === "default" || e.k === "crisis") && c) {
      // one government that cannot pay makes the lenders look hard at the ones like it
      const big = Math.min(1, c.gdp / 1500);
      for (const o of S.c) if (o.alive && o.id !== c.id && o.defaulted <= 0) {
        const like = (PW.idx(S).land[c.id][o.id] ? 1 : 0) + (Math.abs(richness(o) - richness(c)) < 0.15 ? 0.6 : 0) + ((o.haven || 0) < 0.1 ? 0.3 : -0.5);
        const w = o.yld - Math.max(o.rate, o.infl, 0);
        if (like > 0.8 && w > 2.2) o.yld += (e.k === "default" ? 1.4 : 0.5) * (0.35 + big) * Math.min(1.5, w / 3);
      }
      if (c.gdp > 800) S.fear += e.k === "default" ? 0.1 : 0.03;
    }
    if (e.k === "deal" && c) [[e.c, e.t], [e.t, e.c]].forEach(function (q) { const o = S.c[q[0]]; if (human(o)) PW.later(S, o, 260 + rnd(S) * 180, "moved", { t: q[1], who: o.leader.name }); });
    if (e.k === "tariff" && c && human(c) && e.v > 0.1 && GI[e.good] != null && !GOODS[GI[e.good]].raw) PW.later(S, c, 280 + rnd(S) * 160, "plant", { t: e.t, g: e.good, who: c.leader.name });
    if (e.k === "crackdown" && c && human(c)) PW.later(S, c, 300 + rnd(S) * 200, "court", { who: c.leader.name });
    if (e.k === "peace") [e.c, e.t].forEach(function (id) { const o = S.c[id]; if (o && human(o) && (o.dead || 0) > 1500) PW.later(S, o, 200 + rnd(S) * 160, "vets", { v0: o.budget.welfare, dead: Math.round(o.dead), who: o.leader.name }); });
    if (e.k === "lane" && e.open < 0.7) for (const o of S.c) {
      if (!human(o)) continue;
      const L = lanes(S), hurt = L ? Math.max(L.freight[o.id] * 4, 1 - L.free[o.id], 1 - L.inn[o.id]) : 0.2;
      if (hurt > 0.05) ask(S, o, "lane", "general", { l: e.l, why: e.why, t: e.c }, [{ label: "Send the navy", act: { type: "escort", l: e.l } }, { label: "Go round", act: { type: "noop" } }], 20, { pri: 2, gap: 60 });
    }
  }
  // is the barrel (or what is put in the tank at home) a shock today?
  function oilShock(S) { return PW.worldPrice(S, "oil") / GOODS[GI.oil].P0; }

  function ask(S, c, kind, from, data, opts, days, o) { return PW.ask(S, c, kind, from, data, opts, days, o); }
  PW.use({
    name: "shocks",
    create: function (S) {
      const states = PW.scen(S).kind === "states";
      S.lanes = states ? [] : LANES.map(function (l) { return { id: l.id, open: 1, to: 1, until: 0, why: "", by: -1, warn: null, escort: 0 }; });
      S.cartel = states ? null : { q: 0.02, next: 40 };
      S.enso = states ? null : { v: 0, to: +((rnd(S) - 0.5) * 1.6).toFixed(2) };
      S.flu = null; S.storm = []; S.echo = [];
      S.c.forEach(function (c) {
        c.har = 1; c.hosted = 0; c.fled = 0;
        // ninety days in the salt caverns, for the ones who can afford caverns
        c.spr = { days: richness(c) > 0.5 && c.sup[GI.oil] < c.dem[GI.oil] * 1.2 ? 90 : 0, out: 0 };
      });
    },
    morning: function (S) {
      const D = PW.date(S.day);
      lanesDay(S); cartelDay(S); weatherDay(S, D.m, D.d); disasterDay(S, D.m); fluDay(S);
      if (S.day % 7 === 3) moveDay(S);
      echoDay(S);
    },
    country: function (S, c) {
      // the reserve runs down, and is filled again when oil is cheap
      const R = c.spr;
      if (R) {
        const use = Math.max(1e-6, c.dem[GI.oil]);
        if (R.out > 0) { R.days = +(R.days - R.out / use).toFixed(2); if (R.days <= 0 || S.day >= R.until) { R.days = Math.max(0, R.days); R.out = 0; } }
        else if (R.days > 0 && R.days < 90 && oilShock(S) < 1.05) R.days = Math.min(90, +(R.days + 0.12).toFixed(2));
        if (human(c) && !R.out && R.days > 25 && oilShock(S) > 1.35 && c.sup[GI.oil] < c.dem[GI.oil]) ask(S, c, "reserve", "treasury", { d: Math.round(R.days), P: Math.round(PW.worldPrice(S, "oil")) }, [{ label: "Open the reserve", act: { type: "reserve", on: 1 } }, { label: "Keep it full", act: { type: "noop" } }], 20, { gap: 150 });
        else if (!human(c) && !R.out && R.days > 25 && oilShock(S) > 1.6 && c.regime !== "autocracy" && rnd(S) < 0.02) { R.out = use * 0.2; R.until = S.day + 120; logEv(S, c.id, "reserve", {}); }
      }
      if (S.day % 30 === c.id % 30) for (const k of PW.idx(S).own[c.id]) { const p = S.p[k]; if (p.neg) { p.neg = +(p.neg * 0.93).toFixed(2); if (Math.abs(p.neg) < 0.3) delete p.neg; } }
    },
    heard: heard,
    acts: {
      // warships beside the tankers: more cargo gets through, and sooner or later somebody shoots
      escort: function (S, c, T, a) {
        const l = lane(S, a.l); if (!l) return { ok: false, why: "where" };
        if (!X.obey(S, c, "general", 0.05)) return { ok: false, why: "refused", role: "general" };
        const big = clamp(X.milBn(c) / Math.max(5, S.bw || 60), 0.1, 1);
        l.escort = clamp((l.escort || 0) + 0.5 * big, 0, 0.7); c.debt += c.gdp * 0.0006;
        logEv(S, c.id, "escort", { l: a.l });
        const by = l.by >= 0 ? S.c[l.by] : null;
        if (l.why !== "aground" && l.why !== "drought" && rnd(S) < 0.3) {
          const dead = 3 + Math.floor(rnd(S) * 25); c.dead += dead; c.heat.war += 6; c.rally += 3; if (by) rel(S, c.id, by.id, -15);
          logEv(S, c.id, "convoy", { l: a.l, dead: dead, t: by ? by.id : null });
        }
        return { ok: true };
      },
      reserve: function (S, c, T, a) {
        const R = c.spr; if (!R || R.days < 1) return { ok: false, why: "empty" };
        if (a.on === 0) { R.out = 0; return { ok: true }; }
        R.out = Math.max(1e-6, c.dem[GI.oil]) * 0.28; R.until = S.day + 150; logEv(S, c.id, "reserve", {});
        return { ok: true };
      },
      quota: function (S, c, T, a) {
        c.quota = clamp(+a.v || 0, 0, 0.3);
        if (!c.quota && S.cartel && S.cartel.q > 0) { S.c.forEach(function (o) { if (o.id !== c.id && o.alive && OPEC.indexOf(o.key) >= 0) rel(S, o.id, c.id, -8); }); logEv(S, c.id, "cheat", {}); }
        return { ok: true };
      },
      evacuate: function (S, c, T, a) {
        const st = (S.storm || []).find(function (x) { return x.p === (a.p | 0); });
        c.debt += c.gdp * 0.0002; if (st) st.clear = 1; logEv(S, c.id, "evacuate", { p: a.p | 0 });
        return { ok: !!st, why: st ? "" : "gone" };
      },
      relief: function (S, c, T, a) {
        const p = S.p[a.p | 0]; if (!p) return { ok: false, why: "where" };
        if (a.v) { p.neg = Math.max(-6, (p.neg || 0) - 13); c.debt += c.gdp * 0.0012; p.dmg.power *= 0.5; p.dmg.city *= 0.8; feel(S, c, { poor: 2, old: 1 }); c.heat.pride += 2; logEv(S, c.id, "relief", { p: p.id }); }
        else { p.neg = (p.neg || 0) + 8; feel(S, c, { city: -2, poor: -2 }); logEv(S, c.id, "noRelief", { p: p.id }); }
        PW.later(S, c, 330 + rnd(S) * 80, "inquiry", { p: p.id, came: a.v ? 1 : 0, who: c.leader.name });
        return { ok: true };
      },
      sendAid: function (S, c, T, a) {
        c.debt += Math.min(c.gdp * 0.0005, 2); rel(S, c.id, T.id, 14); if (PW.trustAdd) PW.trustAdd(S, T.id, c.id, 14);
        const p = S.p[a.p | 0]; if (p) p.neg = Math.max(0, (p.neg || 0) - 4);
        logEv(S, c.id, "sentAid", { t: T.id, p: a.p | 0 });
        return { ok: true };
      },
      shut: function (S, c, T, a) {
        const v = clamp(+a.v || 0, 0, 0.85), was = c.shut || 0; c.shut = v;
        if (v > was + 0.2) { feel(S, c, { old: 4, biz: -5, young: -4 }); if (PW.contest) PW.contest(S, c, "shut", {}); }
        logEv(S, c.id, "shut", { on: v > 0.1 ? 1 : 0 });
        return { ok: true };
      },
      // no flights in: it buys weeks, and the hotels are empty
      door: function (S, c, T, a) { c.door = a.on === 0 ? 0 : 1; feel(S, c, c.door ? { old: 2, biz: -3, city: -2 } : { biz: 2 }); logEv(S, c.id, "door", { on: c.door }); return { ok: true }; },
      gate: function (S, c, T, a) {
        const on = a.on !== 0; c.gate = on ? 1 : 0;
        feel(S, c, on ? { flag: 6, work: 2, city: -6, young: -4 } : { flag: -4, city: 4 });
        for (const k in PW.idx(S).land[c.id]) if (on) rel(S, c.id, +k, -5);
        logEv(S, c.id, "gate", { on: on ? 1 : 0 });
        return { ok: true };
      },
    },
  });
  PW.lanes = lanes; PW.lane = lane; PW.closeLane = closeLane; PW.LANES = LANES; PW.oilShock = oilShock; PW.hazard = function (S, pid) { return hazards(S)[pid].map(function (i) { return ZONES[i][0]; }); };
  PW.richness = richness;
  if (typeof module !== "undefined" && module.exports) module.exports = PW;
})(typeof globalThis !== "undefined" ? globalThis : this);
