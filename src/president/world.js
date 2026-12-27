/* ============================================================
   president/world.js — THE WORLD, AS ONE DETERMINISTIC MODEL.

   President is a game about knock-on consequences, so there is exactly one
   model and every number in it is connected to every other: a refinery hit
   by your air strike takes fuel off the world market, the world price of
   fuel goes up, your own factories pay it, your unemployment and your CPI
   move, your approval moves, your next election moves. Nothing here is a
   separate minigame with its own numbers.

   SHAPE
     state   one plain JSON object (no THREE, no DOM, no typed arrays, no
             Math.random): everything that changes. JSON.stringify(S) is a
             save game and a network snapshot.
     geo     the map (land, provinces, adjacency, sea lanes) is DERIVED from
             the scenario (S.scen: the Full World, a region, the USA;
             president/scenarios.js) by geo(S) and cached; it is never in
             the state and never on the wire. Nor are the day's trade flows
             (S.flow, a scratch every market day rebuilds).
     step    step(S, actions) applies the actions (from humans, in order),
             lets every AI president act through the SAME apply(), then
             simulates one day. Lockstep multiplayer is: the host broadcasts
             { day, actions } and every client runs step() on the same state.
     act     every decision anyone (human, AI, cabinet) makes is an action
             object { type, c, ... } passed to apply(). There is no other way
             to change the world.

   DAY = ONE TICK. Economy, markets, bonds, war fronts, politics and the
   people around each president all advance once per day.

   THE PARTS. This file is the map, the goods, the money, the men with guns
   and the one door every order goes through. Four more files hang on it by
   use(): shocks.js (sea lanes, harvests, storms, disease, people on the
   move, the oil producers, and what comes back a year later), war.js (how a
   war is fought, fed, tired of and ended), talks.js (what every government
   wants, what it promised, the table and the bluff, what the watch sees) and
   home.js (the people by group and by region, the legislature, the courts,
   the unions, the press, the campaign and the vote). A part gives:
     create(S)   what it adds to the state on the first morning
     morning(S)  before the day's market     day(S)  after the day's war
     country(S, c)  every living country, last thing     acts { type: fn }
     heard(S, event)  everything the log took today, once each
     began(S, a, b, why)  ended(S, a, b, { terms, m })  a war
     struck(S, c, T, p)   a strike on somebody c is not at war with
     fallen(S, c, why)    a government goes      contest(S, c, kind)  courts
   All of it is in the state and none of it rolls anything but rnd(S).

   CONQUEST. A war takes land city by city (warDay); a country whose capital
   and most of whose people are held surrenders (or yields when asked); the
   victor annexes it (its land, its people and its economy are his) or keeps
   its government on as a puppet that fights his wars, and can annex a
   puppet whenever he likes. A country that keeps swallowing its neighbours
   makes them band together (balance). The scenario is won when every other
   member is annexed or your puppet.

   PUBLIC  CBZ.presWorld = {
     create(seed, { scen }) -> S    geo(S | scenario id) -> map   scen(S) -> the scenario row
     realm(S, c) -> how much of the scenario c holds, rules and has conquered
     step(S, actions[])             apply(S, action) -> {ok, why}
     clone(S)  view(S, c) -> derived numbers for papers
     GOODS, RAW, MADE, BUDGET, ROLES, date(day) -> {y, m, d, text}
     tradeFlow(S, from, to, good) -> units/day   worldPrice(S, good)
     front(S, c) -> [{a, b, prog, attacker}]   checksum(S)
     use(part)  later(S, c, days, k, data)  _ (the inner functions, for the parts)
   }
   Node: require('./world.js') returns the same object.
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};

  // =============================================================== numbers
  const clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  const fin = function (v, d) { return (typeof v === "number" && isFinite(v)) ? v : (d || 0); };
  // ---- the parts (shocks.js, war.js, talks.js, home.js, ai.js hang on here)
  const PARTS = [], ACTS = {};
  function use(part) {
    if (PARTS.some(function (p) { return p.name === part.name; })) return API;
    PARTS.push(part);
    for (const k in part.acts || {}) ACTS[k] = part.acts[k];
    return API;
  }
  function hook(name, S, a, b, c) { for (const p of PARTS) if (p[name]) p[name](S, a, b, c); }
  // the state's own stream (mulberry32): the ONLY randomness in the world
  function rnd(S) {
    let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function stream(seed) {
    const S = { rng: seed | 0 };
    return function () { return rnd(S); };
  }
  function hash2(seed, x, y) {
    let h = (seed | 0) ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // ================================================================ goods
  /* Quantities are "M units a day" in each good's own unit, prices are $
     per unit, so value in $bn a year is q * P * 0.365. World quantities are
     the opening world (supply = demand at P0); recipes are input per output
     in the same units. */
  const GOODS = [
    { id: "oil", name: "Crude oil", unit: "Mbbl/d", pu: "$/bbl", P0: 75, raw: 1, fd: 5, el: 0.18, fac: "wells", show: 1 },
    { id: "gas", name: "Natural gas", unit: "bcf/d", pu: "$/mcf", P0: 4, raw: 1, fd: 300, el: 0.25, fac: "fields", show: 1 },
    { id: "iron", name: "Iron ore", unit: "Mt/d", pu: "$/t", P0: 110, raw: 1, fd: 0, el: 0.3, fac: "mines", show: 1 },
    { id: "copper", name: "Copper", unit: "kt/d", pu: "$/t", P0: 9000, raw: 1, fd: 0.025, el: 0.3, fac: "mines", show: 1000 },
    { id: "rare", name: "Rare earths", unit: "t/d", pu: "$/kg", P0: 60000, raw: 1, fd: 0.0002, el: 0.2, fac: "mines", show: 1e6, pshow: 0.001 },
    { id: "grain", name: "Grain", unit: "Mt/d", pu: "$/t", P0: 250, raw: 1, fd: 0.8, el: 0.18, fac: "farms", show: 1 },
    { id: "uranium", name: "Uranium", unit: "t/d", pu: "$/kg", P0: 130000, raw: 1, fd: 0.00016, el: 0.2, fac: "mines", show: 1e6, pshow: 0.001 },
    { id: "fuel", name: "Fuel", unit: "Mbbl/d", pu: "$/bbl", P0: 105, raw: 0, q: 95, fd: 95, el: 0.22, rec: { oil: 1.05 }, show: 1 },
    { id: "steel", name: "Steel", unit: "Mt/d", pu: "$/t", P0: 650, raw: 0, q: 5.2, fd: 5.05, el: 0.35, rec: { iron: 1.4, gas: 3 }, show: 1 },
    { id: "chips", name: "Electronics", unit: "M/d", pu: "$/unit", P0: 110, raw: 0, q: 40, fd: 38, el: 0.5, rec: { copper: 0.000875, rare: 0.000015, gas: 0.5 }, show: 1 },
    { id: "food", name: "Food", unit: "Mt/d", pu: "$/t", P0: 520, raw: 0, q: 6.5, fd: 6.5, el: 0.28, rec: { grain: 1.1 }, show: 1 },
    { id: "arms", name: "Arms", unit: "k/d", pu: "$k/unit", P0: 500000, raw: 0, q: 0.004, fd: 0.004, el: 0.6, rec: { steel: 37.5, chips: 500 }, show: 1000, pshow: 0.001 },
  ];
  const GI = {}; GOODS.forEach(function (g, i) { GI[g.id] = i; });
  const RAW = GOODS.filter(function (g) { return g.raw; }).map(function (g) { return g.id; });
  const MADE = GOODS.filter(function (g) { return !g.raw; }).map(function (g) { return g.id; });
  const NG = GOODS.length;
  // CPI basket: what a household notices
  const CPIW = { food: 0.32, fuel: 0.3, gas: 0.13, chips: 0.15, steel: 0.1 };
  // world raw production at the start = what the factories eat + final use
  (function () {
    GOODS.forEach(function (g) { if (g.raw) g.q = g.fd; });
    GOODS.forEach(function (m) {
      if (!m.rec) return;
      for (const r in m.rec) GOODS[GI[r]].q += m.rec[r] * m.q;
    });
    // intermediates that are themselves made (steel and chips into arms)
    GOODS.forEach(function (m) { if (!m.raw) m.fdShare = m.fd / m.q; });
  })();

  const BUDGET = [
    { id: "military", name: "Military", d: 2.4 },
    { id: "security", name: "Police & intelligence", d: 1.4 },
    { id: "infra", name: "Infrastructure", d: 2.4 },
    { id: "industry", name: "Industry", d: 1.0 },
    { id: "welfare", name: "Welfare & health", d: 13 },
    { id: "research", name: "Research", d: 1.4 },
    { id: "missile", name: "Missile defense", d: 0.3 },
  ];
  const ADMIN = 6;            // % GDP the state spends whatever you sign
  const ROLES = ["general", "treasury", "bank", "trade", "security"];
  const ROLE_TITLE = { general: "General", treasury: "Treasury Secretary", bank: "Central Bank Governor", trade: "Trade Representative", security: "Security Chief" };

  // =============================================================== names
  /* NOBODY HERE IS MADE UP. The countries, their borders, their leaders and
     their numbers are real (president/nations.js, president/states.js,
     president/earth.js). The people AROUND a leader (his ministers, the man
     who replaces him when he falls) are not anybody in particular: a first
     name and a surname from his own country's language. */
  function nationsData() { return CBZ.presNations || (typeof require === "function" ? require("./nations.js") : null); }
  function statesData() { return CBZ.presStates || (typeof require === "function" ? require("./states.js") : null); }
  function earthData() { return CBZ.presEarth || (typeof require === "function" ? require("./earth.js") : null); }
  function scenData() { return CBZ.presScenarios || (typeof require === "function" ? require("./scenarios.js") : null); }
  // the scenario of a state, of an id, or the whole world
  function scenOf(x) {
    const T = scenData(), id = typeof x === "string" ? x : x && x.scen ? x.scen : "world";
    return T.byId[id] || T.byId.world;
  }
  // the data file a scenario's members (and their grudges and treaties) come from
  function sourceOf(sc) { return sc.kind === "states" ? statesData() : nationsData(); }
  function pick(r, a) { return a[Math.floor(r() * a.length) % a.length]; }
  function personName(r, pool) {
    const P = nationsData().names(pool);
    return pick(r, P[0]) + " " + pick(r, P[1]);
  }
  // a fixed number in 0..1 for a name: the same in every game and every scenario
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h / 4294967296;
  }

  // ============================================================== the map
  /* THE REAL WORLD AS TILES (earth.js: equirectangular, a few tenths of a
     degree a tile). A scenario's members are the countries in play; each is
     split into provinces, one per city in its row, each grown over the
     member's own tiles from its city; a front moves city by city. Land of a
     country not in play is `land` but no province: it is drawn, named and
     bordered, and nobody marches across it. Sea lanes run only over open
     water. One map per scenario, built once and cached. */
  const GEOS = {};
  let LAND = null, USL = null;
  function decodeRle(rle, N) {
    const out = new Int16Array(N);
    let o = 0;
    for (let i = 0; i < rle.length; i += 2) {
      const v = rle.charCodeAt(i) - 0x30 - 1, n = rle.charCodeAt(i + 1) - 0x30;
      out.fill(v, o, o + n); o += n;
    }
    return out;
  }
  // the colours a member without its own gets, picked so neighbours differ
  const PALETTE = ["#c9705a", "#5f9e74", "#5b7fb8", "#d4a94e", "#8c6ab0", "#4f9a8f", "#c45f8a", "#9aae4e", "#7a86c9", "#d38a4f",
    "#6aa65a", "#b35f5f", "#4f8ab5", "#c9ad6e", "#a07a5a", "#5fa6b0", "#b0708c", "#7cae6e", "#d98a8a", "#8a9a5b"];
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function geo(arg) {
    const sc = scenOf(arg);
    if (GEOS[sc.id]) return GEOS[sc.id];
    const E = earthData();
    const Wd = E.W, Ht = E.H, N = Wd * Ht, step = E.step;
    if (!LAND) LAND = decodeRle(E.rle, N);
    const land = LAND;                                 // earth country index per tile, -1 sea
    const rows = scenData().members(sc.id);
    const nat = new Int16Array(N).fill(-1);            // member per tile
    if (sc.kind === "states") {
      if (!USL) USL = decodeRle(E.usRle, N);
      const k = {}; rows.forEach(function (s, i) { k[s.iso] = i; });
      const map = E.us.map(function (p) { return k[p] != null ? k[p] : -1; });
      for (let i = 0; i < N; i++) if (USL[i] >= 0) nat[i] = map[USL[i]];
    } else {
      const natOfE = {};
      rows.forEach(function (n, k) {
        [n.iso].concat(n.also || []).forEach(function (iso) { E.iso.forEach(function (x, e) { if (x === iso) natOfE[e] = k; }); });
      });
      for (let i = 0; i < N; i++) { const e = land[i]; if (e >= 0 && natOfE[e] != null) nat[i] = natOfE[e]; }
    }
    const tileOf = function (lat, lon) {
      let x = Math.floor((lon - E.lonW) / step); x = ((x % Wd) + Wd) % Wd;
      const y = Math.floor((E.latN - lat) / step);
      return { x: x, y: Math.max(0, Math.min(Ht - 1, y)) };
    };
    const nb4 = function (j) {
      const x = j % Wd, y = (j / Wd) | 0;
      return [x > 0 ? j - 1 : j + Wd - 1, x < Wd - 1 ? j + 1 : j - Wd + 1, y > 0 ? j - Wd : -1, y < Ht - 1 ? j + Wd : -1];
    };
    // ---- the cities: a seed tile each, on its own member's land
    const cell = new Int32Array(N).fill(-1);
    const provs = [];
    const RAD = Math.max(7, Math.round(4.2 / step));
    const addProv = function (k, ct, ci, j) {
      const id = provs.length;
      cell[j] = id;
      provs.push({ id: id, nation: k, name: ct[0], city: ct[3], occ: ct[4] || null, capital: ci === 0, seed: j,
        n: 0, coast: 0, adj: [], sea: [], lx: j % Wd, ly: (j / Wd) | 0 });
    };
    const has = new Uint8Array(rows.length);
    rows.forEach(function (n, k) {
      n.cities.forEach(function (ct, ci) {
        const t = tileOf(ct[1], ct[2]);
        let best = -1, bd = 1e9;
        for (let dy = -RAD; dy <= RAD; dy++) for (let dx = -RAD; dx <= RAD; dx++) {
          const x = (t.x + dx + Wd) % Wd, y = t.y + dy;
          if (y < 0 || y >= Ht) continue;
          const j = y * Wd + x;
          if (nat[j] !== k || cell[j] >= 0) continue;
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = j; }
        }
        if (best < 0) return;                          // the city's tile is somebody else's: no province
        addProv(k, ct, has[k] ? 1 : 0, best); has[k] = 1;
      });
    });
    // a member none of whose cities found its land (a tiny island the grid
    // moved): its capital goes on its own nearest tile
    rows.forEach(function (n, k) {
      if (has[k]) return;
      const t = tileOf(n.cities[0][1], n.cities[0][2]);
      let best = -1, bd = 1e18;
      for (let j = 0; j < N; j++) {
        if (nat[j] !== k) continue;
        let dx = Math.abs(j % Wd - t.x); dx = Math.min(dx, Wd - dx);
        const dy = ((j / Wd) | 0) - t.y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = j; }
      }
      if (best >= 0) { addProv(k, n.cities[0], 0, best); has[k] = 1; }
    });
    // ---- grow every city over its member's tiles, all at once (a fair race)
    let q = provs.map(function (p) { return p.seed; }), qi = 0;
    while (qi < q.length) {
      const j = q[qi++];
      for (const t of nb4(j)) if (t >= 0 && cell[t] < 0 && nat[t] >= 0 && nat[t] === provs[cell[j]].nation) { cell[t] = cell[j]; q.push(t); }
    }
    // islands with no city of their own: the nearest city of the same member
    const provsOf = rows.map(function () { return []; });
    provs.forEach(function (p) { provsOf[p.nation].push(p); });
    for (let i = 0; i < N; i++) {
      if (nat[i] < 0 || cell[i] >= 0) continue;
      const x = i % Wd, y = (i / Wd) | 0;
      let best = -1, bd = 1e18;
      for (const p of provsOf[nat[i]]) {
        let dx = Math.abs(p.lx - x); dx = Math.min(dx, Wd - dx);
        const dy = p.ly - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = p.id; }
      }
      if (best >= 0) cell[i] = best;
    }
    // ---- sizes, coasts, land borders
    const adjSet = provs.map(function () { return {}; });
    const sx = provs.map(function () { return 0; }), sy = provs.map(function () { return 0; });
    for (let i = 0; i < N; i++) {
      const p = cell[i]; if (p < 0) continue;
      const pr = provs[p];
      pr.n++; sx[p] += i % Wd; sy[p] += (i / Wd) | 0;
      for (const t of nb4(i)) {
        if (t < 0) continue;
        if (land[t] < 0 && nat[t] < 0) pr.coast++;
        else if (cell[t] >= 0 && cell[t] !== p) adjSet[p][cell[t]] = 1;
      }
    }
    provs.forEach(function (pr, k2) {
      pr.cx = sx[k2] / Math.max(1, pr.n); pr.cy = sy[k2] / Math.max(1, pr.n);
      pr.adj = Object.keys(adjSet[k2]).map(Number).sort(function (a, b) { return a - b; });
    });
    // ---- the sea: lanes between coasts
    const LANE_HALF = Math.round(6.6 / step);          // a lane reaches this far out from each coast
    const isSea = function (j) { return land[j] < 0 && nat[j] < 0; };
    const sOwn = new Int32Array(N).fill(-1), sDist = new Int16Array(N).fill(9999);
    const sq = [];
    for (let i = 0; i < N; i++) {
      if (!isSea(i)) continue;
      for (const t of nb4(i)) if (t >= 0 && cell[t] >= 0) { sOwn[i] = cell[t]; sDist[i] = 1; sq.push(i); break; }
    }
    let sk = 0;
    while (sk < sq.length) {
      const j = sq[sk++];
      if (sDist[j] >= LANE_HALF) continue;
      for (const t of nb4(j)) if (t >= 0 && isSea(t) && sOwn[t] < 0) { sOwn[t] = sOwn[j]; sDist[t] = sDist[j] + 1; sq.push(t); }
    }
    const seaSet = provs.map(function () { return {}; });
    for (let j = 0; j < N; j++) {
      if (sOwn[j] < 0) continue;
      const x = j % Wd, y = (j / Wd) | 0;
      const nb = [x < Wd - 1 ? j + 1 : j - Wd + 1, y < Ht - 1 ? j + Wd : -1];
      for (const t of nb) {
        if (t < 0 || sOwn[t] < 0 || sOwn[t] === sOwn[j]) continue;
        if (sDist[t] + sDist[j] > LANE_HALF * 2) continue;
        const a = sOwn[j], b = sOwn[t];
        if (adjSet[a][b]) continue;
        seaSet[a][b] = 1; seaSet[b][a] = 1;
      }
    }
    provs.forEach(function (pr, k2) { pr.sea = Object.keys(seaSet[k2]).map(Number).sort(function (a, b) { return a - b; }); });
    // ---- every member's colour: its own, or the palette's colour least like its neighbours'
    const nbOf = rows.map(function () { return {}; });
    provs.forEach(function (p) { for (const q2 of p.adj) { const b = provs[q2].nation; if (b !== p.nation) nbOf[p.nation][b] = 1; } });
    const tiles = rows.map(function () { return 0; });
    provs.forEach(function (p) { tiles[p.nation] += p.n; });
    const colors = rows.map(function (n) { return n.color || null; });
    rows.map(function (n, k) { return k; }).sort(function (a, b) { return tiles[b] - tiles[a] || a - b; }).forEach(function (k) {
      if (colors[k]) return;
      let best = PALETTE[0], bs = -1;
      PALETTE.forEach(function (col, pi) {
        const c0 = hexRgb(col);
        let near = 1e9;
        for (const b in nbOf[k]) { if (!colors[b]) continue; const c1 = hexRgb(colors[b]); near = Math.min(near, Math.abs(c0[0] - c1[0]) + Math.abs(c0[1] - c1[1]) + Math.abs(c0[2] - c1[2])); }
        const s = near + hashStr(rows[k].id + pi) * 40;
        if (s > bs) { bs = s; best = col; }
      });
      colors[k] = best;
    });
    // ---- what the map shows first, in tiles (x may run past the right edge: it wraps)
    const fr = sc.frame || [-180, 180, E.latN, E.latS];
    const frame = {
      x: Math.floor((fr[0] - E.lonW) / step), y: Math.max(0, Math.floor((E.latN - fr[2]) / step)),
      w: Math.min(Wd, Math.ceil((fr[1] - fr[0]) / step)), h: 0,
    };
    frame.h = Math.min(Ht, Math.ceil((E.latN - fr[3]) / step)) - frame.y;
    GEOS[sc.id] = { scen: sc.id, W: Wd, H: Ht, cell: cell, land: land, nat: nat, provs: provs, P: provs.length,
      names: E.names, step: step, latN: E.latN, lonW: E.lonW, tileOf: tileOf, frame: frame, colors: colors, members: rows.map(function (n) { return n.id; }) };
    return GEOS[sc.id];
  }

  /* THE WORLD OUTSIDE THE SCENARIO. A scenario's members are not the whole
     planet: Europe trades with China, the Gulf sells its oil to Asia. The
     whole world's economy is the sum of every row in nations.js; what is
     not a member is one more trader, "the rest of the world", that buys and
     sells at the world price and is never sanctioned. In the Full World it
     is almost nothing; in the Middle East it is most of the planet. */
  let UNI = null;
  function universe() {
    if (UNI) return UNI;
    const NA = nationsData();
    const U = { gdp: 0, w: 0, res: {}, byId: {} };
    RAW.forEach(function (g) { U.res[g] = 0; });
    NA.list.forEach(function (n) {
      const w = Math.pow(n.gdp, 0.8) * (n.ind || 1) * (0.85 + hashStr(n.id) * 0.3);
      U.byId[n.id] = { gdp: n.gdp, w: w, res: n.res || {} };
      U.gdp += n.gdp; U.w += w;
      RAW.forEach(function (g) { U.res[g] += (n.res && n.res[g]) || 0; });
    });
    UNI = U;
    return U;
  }

  // ============================================================ creation
  function ymdDay(s) {
    // "YYYY-MM" -> days after the start (the 1st of that month)
    if (!s) return 0;
    const a = String(s).split("-"), st = nationsData().START;
    return Math.round((Date.UTC(+a[0], (+a[1] || 1) - 1, 1) - Date.UTC(st.y, st.m - 1, st.d)) / 86400000);
  }
  /* create(seed, { scen }): the real world (or one region of it) on the
     first day of the game. The seed is only the dice (who the ministers are,
     how the leaders lean when the data says nothing, every roll that
     follows); the world itself is the one in the data files, the same every
     game. */
  function create(seed, opts) {
    seed = (seed | 0) || 1;
    const sc = scenOf(opts && opts.scen), SRC = sourceOf(sc), NA = nationsData();
    const M = geo(sc.id);
    const rows = scenData().members(sc.id);
    const nC = rows.length;
    const S = { v: 3, scen: sc.id, seed: seed, nC: nC, rng: (seed * 2654435761) | 0, day: 0, nextId: 1, tv: 0, log: [], fallen: [], over: null, fear: 0, fallout: 0 };
    const r = function () { return rnd(S); };
    const idOf = {}; rows.forEach(function (n, k) { idOf[n.id] = k; });
    S.c = rows.map(function (n, c) {
      const reg = n.regime;
      const dial = (SRC.DIALS && SRC.DIALS[n.id]) || null;
      const capP = M.provs.find(function (p) { return p.nation === c && p.capital; }) || M.provs.find(function (p) { return p.nation === c; });
      const nextV = !n.elections ? 0 : n.next ? Math.max(30, ymdDay(n.next)) : Math.round(120 + hashStr(n.id + "vote") * (n.term || 4) * 365);
      return {
        id: c, key: n.id, name: n.name, short: n.short, pool: n.pool, color: M.colors[c], cap: capP ? capP.id : -1, capital: capP ? capP.name : "", regime: reg,
        freedom: n.freedom, elections: !!n.elections, termDays: Math.round((n.term || 4) * 365.25), nextElection: nextV,
        human: null, alive: !!capP, out: null, lord: -1, q: n.q || 0.5, q0: n.q || 0.5,
        leader: { name: n.leader, title: n.title, since: 0, original: true,
          aggr: clamp((dial ? dial[0] : r() * 0.6) + (sc.aggr || 0), 0, 1), mad: dial ? dial[1] : r() * r() * 0.5, auth: dial ? dial[2] : (reg === "autocracy" ? 0.6 + r() * 0.4 : r() * 0.5), prot: dial ? dial[3] : r() },
        pop: n.pop, gdp0: n.gdp, gdp: n.gdp, prod: 1, gap: 0, svc0: 0, u: n.u, cpi: 100, core: 100, cpiHist: [], infl: n.infl, infl0: n.infl,
        inflBias: null,
        tax: 0, budget: {}, debt: 0, coupon: 0, yld: 0, rate: n.rate, rateHold: 0, rating: "A", defaulted: 0, crisis: 0, haven: n.haven || 0,
        approval: n.approval, unrest: clamp(8 + (50 - n.approval) * 0.4 + (n.u > 10 ? 8 : 0), 3, 60), anger: 0, scandal: 0, rally: 0,
        div: 0, planes: 0, md: 0, nukes: n.nukes || 0, nukeProg: n.nukeProg || 0, equip: 1, supply: 1, warDays: 0, dead: 0,
        posture: {}, tariffs: {}, sanctions: [], embargo: {}, allies: [], deals: [], war: [],
        stock: new Array(NG).fill(0), sup: new Array(NG).fill(0), dem: new Array(NG).fill(0),
        imp: new Array(NG).fill(0), exp: new Array(NG).fill(0), fill: new Array(NG).fill(1), pl: GOODS.map(function (g) { return g.P0; }),
        dBase: new Array(NG).fill(0), util: new Array(NG).fill(0.85), cap0: new Array(NG).fill(0), gi0: 1,
        tradeIn: 0, tradeOut: 0, tariffRev: 0, rev: 0, spend: 0, deficit: 0,
        cab: {}, matters: [], memo: {}, gained: 0, lost: 0,
        armyPower: reg === "autocracy" ? 45 : reg === "hybrid" ? 28 : 15, martial: n.martial ? 1 : 0,
        print: 0, fx: 1, cbIndep: reg === "democracy" ? 0.9 : reg === "hybrid" ? 0.6 : 0.35,
        heat: { prices: 0, war: 0, crackdown: 0, scandal: 0, plot: 0, pride: 0 },
        loans: [], patron: -1, ind: n.ind || 1,
      };
    });
    // ---- provinces: the cities, their people, what is under them
    S.p = M.provs.map(function (g) {
      const occ = g.occ != null && idOf[g.occ] != null ? idOf[g.occ] : g.nation;
      return { id: g.id, name: g.name, owner: g.nation, ctl: occ, pop: 0, fac: {}, fact: {}, dmg: { raw: 0, fact: 0, power: 0, city: 0, nuke: 0 }, prog: 0, by: -1 };
    });
    S.c.forEach(function (c) {
      const mine = M.provs.filter(function (g) { return g.nation === c.id; });
      // the people: the metros, and the country's remainder spread over its land
      const metro = mine.reduce(function (a, g) { return a + g.city; }, 0);
      const tiles = mine.reduce(function (a, g) { return a + g.n; }, 0) || 1;
      const rest = Math.max(0, c.pop - metro);
      mine.forEach(function (g) { S.p[g.id].pop = Math.max(0.005, (metro > c.pop ? g.city * c.pop / metro : g.city) + rest * g.n / tiles); });
      // deposits: the country's real output (real units), over its provinces by land, a little uneven
      const res = rows[c.id].res || {};
      RAW.forEach(function (gid) {
        const tot = res[gid] || 0;
        if (tot <= 0) return;
        const w = mine.map(function (g) { return g.n * (0.4 + r() * 1.2) * (gid === "grain" ? 1 : (r() < 0.55 ? 1 : 0.08)); });
        const wt = w.reduce(function (a, b) { return a + b; }, 0) || 1;
        mine.forEach(function (g, i) { const v = tot * w[i] / wt; if (v > tot * 0.02) S.p[g.id].fac[gid] = +v.toFixed(4); });
      });
    });
    /* ---- each member's share of the world economy, and what is left outside.
       Raw deposits are real units; a real unit is the same share of the
       world's output in every scenario (yield). Demand is a share of world
       GDP, factories a share of the world's industry. A state is a share of
       the USA's. */
    const U = universe();
    const rep = {};                                    // the rows of nations.js the members stand for
    if (sc.kind === "states") rep.usa = 1; else rows.forEach(function (n) { rep[n.id] = 1; });
    let sw = 0;
    if (sc.kind === "states") rows.forEach(function (s) { sw += Math.pow(s.gdp, 0.8) * (s.ind || 1); });
    const shareW = rows.map(function (n) {
      if (sc.kind === "states") return U.byId.usa.w * Math.pow(n.gdp, 0.8) * (n.ind || 1) / Math.max(1e-9, sw) / U.w;
      return U.byId[n.id].w / U.w;
    });
    const out = { gdp: U.gdp, w: U.w, res: {} };
    RAW.forEach(function (g) { out.res[g] = U.res[g]; });
    for (const id in rep) { const u = U.byId[id]; if (!u) continue; out.gdp -= u.gdp; out.w -= u.w; RAW.forEach(function (g) { out.res[g] -= u.res[g] || 0; }); }
    S.yield = GOODS.map(function (g) { return g.raw ? g.q / Math.max(1e-9, U.res[g.id]) : 0; });
    const outShare = Math.max(0, out.gdp) / U.gdp, outW = Math.max(0, out.w) / U.w;
    // the rest of the world at the opening prices: what it makes and what it uses
    S.out = { sup: GOODS.map(function (g) { return g.raw ? Math.max(0, out.res[g.id]) * S.yield[GI[g.id]] : g.q * outW; }), dem: GOODS.map(function (g) { return g.fd * outShare; }) };
    GOODS.forEach(function (m) { if (m.rec) for (const k in m.rec) S.out.dem[GI[k]] += m.rec[k] * m.q * outW; });
    // ---- the state's books, the cabinet, the elections
    S.P = GOODS.map(function (g) { return g.P0; });
    S.PHist = GOODS.map(function (g) { return [g.P0]; });
    S.c.forEach(function (c) {
      const n = rows[c.id];
      const share = c.gdp / U.gdp;
      const rich = c.gdp / Math.max(0.001, c.pop);       // $k a head
      BUDGET.forEach(function (b) { c.budget[b.id] = +(b.d * (0.85 + r() * 0.3)).toFixed(1); });
      c.budget.military = n.mil;
      c.budget.welfare = +clamp(rich > 30 ? 15 + (c.freedom - 80) * 0.1 : rich > 10 ? 9 : 5, 3, 22).toFixed(1);
      c.budget.missile = +(n.nukes > 0 || n.mil > 3 ? 0.5 : 0.2).toFixed(1);
      if (c.regime === "autocracy") c.budget.security += 1.2;
      const spend = ADMIN + BUDGET.reduce(function (a, b) { return a + c.budget[b.id]; }, 0);
      c.debt = c.gdp * n.debt / 100;
      // the deficit a country really runs: taxes a few points under what it spends
      const intPct = c.debt / c.gdp * (c.rate + 1.0) * (1 - c.haven * 0.5);
      c.tax = clamp(Math.round(spend + intPct - (n.debt > 90 ? 4 : 2.5)), 12, 50);
      c.yld = yieldTarget(S, c); c.coupon = c.yld; c.yldHab = +c.yld.toFixed(3);
      ROLES.forEach(function (role) { c.cab[role] = newMinister(S, role, c); });
      GOODS.forEach(function (g, i) {
        c.dBase[i] = g.fd * share * (0.85 + r() * 0.3);
        if (g.raw) return;
        // factories: the member's share of the world's, in its biggest cities
        const cap = g.q / 0.85 * shareW[c.id];        // factories run at 85% in a normal year
        c.cap0[i] = cap;
        const mine = S.p.filter(function (p) { return p.owner === c.id; }).sort(function (a, b) { return b.pop - a.pop || a.id - b.id; });
        const top = mine.slice(0, Math.max(1, Math.min(6, mine.length)));
        const tp = top.reduce(function (a, p) { return a + Math.sqrt(p.pop); }, 0) || 1;
        top.forEach(function (p) { p.fact[g.id] = cap * Math.sqrt(p.pop) / tp; });
      });
    });
    // a navy that crosses oceans: in a small world, a smaller one does
    S.bw = clamp(0.3 * S.c.reduce(function (a, c) { return Math.max(a, milBn(c)); }, 0), 5, 60);
    S.c.forEach(function (c) {
      const n = rows[c.id];
      const army = n.army != null ? n.army : (n.troops || 0) / 40;
      if (army) c.armyX = Math.max(0, army - divTarget(c));
      c.div = divTarget(c); c.planes = Math.round(planeTarget(c)); c.md = mdTarget(c);
      GOODS.forEach(function (g, i) { c.stock[i] = 30 * (c.dBase[i] + interDemand(S, c, i)); });
      c.memo.mil0 = c.budget.military; c.memo.infra0 = c.budget.infra; c.memo.res0 = c.budget.research;
    });
    // ---- the world as it stands: blocs, grudges, treaties, sanctions, tariffs
    S.rel = [];
    for (let a = 0; a < nC; a++) S.rel.push(new Array(nC).fill(0));
    const bloc = {};
    for (const b in SRC.BLOCS) SRC.BLOCS[b].forEach(function (id) { bloc[id] = b; });
    const same = sc.kind === "states" ? 30 : null, cross = sc.kind === "states" ? -18 : -25;
    for (let a = 0; a < nC; a++) for (let b = a + 1; b < nC; b++) {
      const ka = S.c[a].key, kb = S.c[b].key, ba = bloc[ka], bb = bloc[kb];
      let v = 12 - Math.abs(S.c[a].freedom - S.c[b].freedom) * 0.15;
      if (ba && ba === bb) v = same != null ? same : ba === "west" ? 55 : 40;
      else if (ba && bb) v = cross;
      S.rel[a][b] = S.rel[b][a] = Math.round(v);
    }
    SRC.REL.forEach(function (t) { const a = idOf[t[0]], b = idOf[t[1]]; if (a != null && b != null) S.rel[a][b] = S.rel[b][a] = t[2]; });
    SRC.ALLIANCES.forEach(function (grp) {
      const ids = grp.map(function (k2) { return idOf[k2]; }).filter(function (x) { return x != null; });
      ids.forEach(function (a) { ids.forEach(function (b) { if (a !== b && S.c[a].allies.indexOf(b) < 0) S.c[a].allies.push(b); }); });
    });
    SRC.SANCTIONS.forEach(function (t) { const a = idOf[t[0]], b = idOf[t[1]]; if (a != null && b != null && S.c[a].sanctions.indexOf(b) < 0) S.c[a].sanctions.push(b); });
    SRC.TARIFFS.forEach(function (t) { const a = idOf[t[0]], b = idOf[t[1]]; if (a != null && b != null) S.c[a].tariffs[b] = { all: t[2] }; });
    // a few silent days to settle the markets and measure goods value added,
    // then services are whatever the rest of the economy is
    for (let k2 = 0; k2 < 4; k2++) marketDay(S);
    S.c.forEach(function (c) { c.svc0 = Math.max(c.gdp0 * 0.4, c.gdp0 - goodsVA(S, c)); c.gdp = c.gdp0; c.tariffRev = 0; c.tradeIn = 0; c.tradeOut = 0; c.gi0 = goodsIndex(c); c.cpiHist = [100]; });
    // the wars already being fought on the first morning
    SRC.WARS.forEach(function (t) {
      const a = idOf[t[0]], b = idOf[t[1]];
      if (a == null || b == null) return;
      const A = S.c[a], B = S.c[b];
      A.war.push(b); B.war.push(a); A.posture[b] = "attack"; B.posture[a] = "hold";
      A.allies = A.allies.filter(function (x) { return x !== b; }); B.allies = B.allies.filter(function (x) { return x !== a; });
      A.warStart = B.warStart = -250; A.warDays = B.warDays = 250;
    });
    logEv(S, -1, "world", { scen: sc.id });
    S.c.forEach(function (c) { c.law = Object.assign({}, c.budget); c.voted = Object.assign({}, c.budget); });
    hook("create", S);
    return S;
  }

  function newMinister(S, role, c) {
    const r = function () { return rnd(S); };
    return { role: role, name: personName(r, c && c.pool), loyalty: 55 + r() * 30, ambition: r(), hawk: r(), comp: 0.75 + r() * 0.5, since: S.day, mood: 0 };
  }

  // ===================================================== derived budgets
  function milBn(c) { return c.gdp * c.budget.military / 100; }
  // the budget buys divisions; a country that fields more men than its budget (conscripts, aid) carries the
  // difference; every state keeps a few, fewer the smaller it is (the Vatican is not two divisions)
  function divTarget(c) { return clamp(0.25 + Math.sqrt(Math.max(0, c.pop)) * 0.25, 0.25, 2) * (1 + (c.draft || 0)) + milBn(c) * 0.55 / 3 * (1 + 0.15 * (c.draft || 0)) + (c.armyX || 0); }
  function planeTarget(c) { return milBn(c) * 0.25 / 0.35; }
  function mdTarget(c) { return 1 - Math.exp(-c.budget.missile * 0.9 * (0.8 + c.budget.research * 0.1)); }
  function spendPct(c) { return ADMIN + BUDGET.reduce(function (a, b) { return a + c.budget[b.id]; }, 0); }
  function official(c) { let t = 0; for (const l of c.loans) t += l.amt; return t; }
  // government-to-government loans are cheaper, so the market weighs them less
  function debtRatio(c) { return (c.debt + official(c) * 0.5) / Math.max(0.02, c.gdp); }

  function yieldTarget(S, c) {
    // a reserve currency or a nation of savers carries debt the market shrugs at
    const dr = debtRatio(c) * (1 - (c.haven || 0));
    let y = Math.max(0.25, c.rate) + 1.1;
    if (dr > 0.6) y += 2.4 * (dr - 0.6);
    if (dr > 1.2) y += 5 * (dr - 1.2) * (dr - 1.2) + 2 * (dr - 1.2);
    const def = -c.deficit / Math.max(0.02, c.gdp) * 100;            // deficit as % GDP (positive = deficit)
    if (c.deficit < 0 && def > 3) y += 0.35 * (def - 3);
    // inflation the policy rate does not already pay for
    y += 0.4 * Math.max(0, c.infl - Math.max(2, c.rate - 1));
    if (c.war && c.war.length) y += 1.2 + 4 * occupiedShare(S, c);
    y += c.unrest / 30 + (c.coupRisk || 0) * 8;
    y += (c.sanctionHit || 0) * 12;
    y += c.defaulted > 0 ? 8 * c.defaulted : 0;
    // who runs the place matters to a lender by how much he is owed: nobody asks a rich kingdom with no debt about its courts
    const owed = clamp(dr / 0.6, 0.15, 1.2);
    if (c.freedom < 35) y += (35 - c.freedom) * 0.03 * owed;
    // a bank that answers to the president, a press that prints the deficit,
    // a currency on the floor: the market prices all three
    y += (1 - c.cbIndep) * 3 * owed + c.print * 0.3 + (c.fx < 0.7 ? (0.7 - c.fx) * 12 : 0);
    return clamp(y, 0.2, 60);
  }

  /* WHO HOLDS WHAT, AND WHO TOUCHES WHOM: derived from the provinces and
     cached until territory changes (S.tv counts every change of hands), so
     a world of two hundred countries asks "whose border is this" in O(1).
     Never in the state; never on the wire. */
  const IDX = typeof WeakMap === "function" ? new WeakMap() : null;
  function idx(S) {
    let I = IDX && IDX.get(S);
    if (I && I.tv === S.tv && I.n === S.c.length) return I;
    const n = S.c.length, M = geo(S);
    I = { tv: S.tv, n: n, own: [], ctl: [], land: [], sea: [] };
    for (let k = 0; k < n; k++) { I.own.push([]); I.ctl.push([]); I.land.push({}); I.sea.push({}); }
    for (const p of S.p) {
      I.own[p.owner].push(p.id); I.ctl[p.ctl].push(p.id);
      const g = M.provs[p.id], a = p.ctl;
      for (const q of g.adj) { const b = S.p[q].ctl; if (b !== a) I.land[a][b] = 1; }
      for (const q of g.sea) { const b = S.p[q].ctl; if (b !== a) I.sea[a][b] = 1; }
    }
    if (IDX) IDX.set(S, I);
    return I;
  }
  // every change of hands goes through here
  function setCtl(S, p, c) { if (p.ctl !== c) { p.ctl = c; S.tv = (S.tv || 0) + 1; } }

  function interDemand(S, c, gi) {
    const id = GOODS[gi].id;
    let t = 0;
    GOODS.forEach(function (m, mi) {
      if (!m.rec || !m.rec[id]) return;
      t += m.rec[id] * factoryCap(S, c, mi) * (c.util ? c.util[mi] : 0.85);
    });
    return t;
  }
  // capacity a country can actually run today: its own factories in the
  // provinces it controls, minus what has been bombed
  function factoryCap(S, c, mi) {
    if (!S.p) return c.cap0[mi];
    const id = GOODS[mi].id;
    let t = 0;
    for (const k of idx(S).ctl[c.id]) {
      const p = S.p[k];
      if (!p.fact[id]) continue;
      const occ = p.owner !== c.id ? 0.5 : 1;
      t += p.fact[id] * occ * (1 - p.dmg.fact) * (1 - p.dmg.power * 0.8) * (1 - p.dmg.nuke);
    }
    return t;
  }
  function rawOutput(S, c, gi) {
    const id = GOODS[gi].id, y = S.yield[gi];
    let t = 0;
    for (const k of idx(S).ctl[c.id]) {
      const p = S.p[k];
      if (!p.fac[id]) continue;
      const occ = p.owner !== c.id ? 0.5 : 1;
      let f = p.fac[id] * y * occ * (1 - p.dmg.raw) * (1 - p.dmg.power * 0.5) * (1 - p.dmg.nuke);
      if (id === "grain") f *= (1 - S.fallout * 0.35) * (c.har != null ? c.har : 1);
      else if (id === "oil" && c.quota) f *= 1 - c.quota;           // what the producers agreed not to pump
      f *= clamp(Math.pow(S.P[gi] / GOODS[gi].P0, 0.35), 0.3, 1.3);
      if (p.prog > 0) f *= 0.7;                                   // a contested province
      t += f;
    }
    return t * clamp(1 + (c.budget.infra - 2.4) * 0.02, 0.9, 1.1);
  }

  // ============================================================ the market
  /* One day of every market. Each country brings what it produced and what
     it wants; the gap is offered to or asked of the world; trade routes are
     weighted by tariffs, deals, alliances and relations and cut to zero by
     war, sanctions and embargoes. The rest of the world (S.out: everything
     outside the scenario) buys and sells what is left at the world price.
     What is left unmatched moves the world price; what a country could not
     get moves its own price above it. */
  function tariffOn(S, imp, exp, gid) {
    const t = S.c[imp].tariffs[exp];
    if (!t) return 0;
    return t[gid] != null ? t[gid] : (t.all || 0);
  }
  // the access of every importer to every exporter, before tariffs and embargoes (once a day)
  function accessBase(S) {
    const C = S.c, n = C.length, A = new Float64Array(n * n);
    const fxw = C.map(function (c) { return Math.pow(clamp(c.fx, 0.2, 3), -0.4); });
    for (let i = 0; i < n; i++) {
      const a = C[i];
      if (!a.alive) continue;
      const row = i * n;
      for (let j = 0; j < n; j++) {
        if (j === i || !C[j].alive) continue;
        A[row + j] = (0.75 + 0.25 * (S.rel[i][j] + 100) / 200) * fxw[j];
      }
      for (const j of a.deals) A[row + j] *= 1.25;
      for (const j of a.allies) A[row + j] *= 1.1;
      for (const j of a.war) A[row + j] = 0;
      // sanctions leak: a flag of convenience, a trader in a third country (talks.js)
      for (const j of a.sanctions) { const lk = 0.5 * (C[j].leak || 0); A[row + j] *= lk; A[j * n + i] *= lk; }
    }
    // a strait that is shut makes the far side of it farther away (shocks.js)
    const L = S.lanes && API.lanes ? API.lanes(S) : null;
    if (L) for (let i = 0; i < n; i++) {
      const ti = L.at[i], row = i * n, near = L.near[i];
      for (let j = 0; j < n; j++) if (A[row + j] > 0 && !near[j]) A[row + j] *= L.f[ti][L.at[j]];
    }
    for (let i = 0; i < n; i++) {
      const st = C[i].strike;
      if (st && st.port) for (let j = 0; j < n; j++) { A[i * n + j] *= 1 - st.port; A[j * n + i] *= 1 - st.port; }
    }
    return A;
  }
  // the flows are a scratch of the day, rebuilt by every market day: never in the state, never on the wire
  function flowsFor(S, n) {
    if (S.flow && S.flow.length === NG && S.flow[0].length === n) return S.flow;
    const F = [];
    for (let g = 0; g < NG; g++) { const m = []; for (let i = 0; i < n; i++) m.push(new Float64Array(n)); F.push(m); }
    Object.defineProperty(S, "flow", { value: F, writable: true, enumerable: false, configurable: true });
    return F;
  }
  function marketDay(S) {
    const C = S.c, n = C.length;
    const FL = flowsFor(S, n);
    // ---- supply and demand per country, raw first, then factories
    for (const c of C) {
      if (!c.alive) { for (let g = 0; g < NG; g++) { c.sup[g] = 0; c.dem[g] = 0; } continue; }
      const gdpF = Math.pow(Math.max(0.2, c.prod * (1 + c.gap)), 0.7);
      for (let g = 0; g < NG; g++) {
        const gd = GOODS[g];
        if (gd.raw) c.sup[g] = rawOutput(S, c, g);
        else {
          // a factory runs when it can get its inputs and the price pays for them
          let acc = 1, cost = 0;
          for (const r in gd.rec) { const ri = GI[r]; acc = Math.min(acc, c.fill[ri]); cost += gd.rec[r] * c.pl[ri]; }
          const margin = (c.pl[g] - cost) / Math.max(1e-9, c.pl[g]);
          // a supply curve: 85% in a normal year, flat out when the price is up a quarter, idling in a glut
          let want = clamp(acc * clamp(0.85 + 0.6 * (c.pl[g] / gd.P0 - 1), 0.4, 1) * (margin < 0 ? 0.6 : 1), 0, 1);
          // the men who run it are out, or at home with a fever
          if (c.strike && c.strike.cut && c.strike.cut[gd.id]) want *= 1 - c.strike.cut[gd.id];
          if (c.shut) want *= 1 - 0.35 * c.shut;
          c.util[g] += (want - c.util[g]) * 0.15;
          c.sup[g] = factoryCap(S, c, g) * c.util[g];
        }
        // final demand: income, own price, and what the budget is buying
        let fd = c.dBase[g] * gdpF * Math.pow(Math.max(0.05, c.pl[g] / gd.P0), -gd.el);
        if (gd.id === "arms") fd *= (c.budget.military / Math.max(0.3, c.memo.mil0 || 1)) * (c.war.length ? 1.6 : 1);
        if (gd.id === "steel") fd *= 0.75 + 0.25 * c.budget.infra / Math.max(0.3, c.memo.infra0 || 1);
        if (gd.id === "chips") fd *= 0.85 + 0.15 * c.budget.research / Math.max(0.3, c.memo.res0 || 1);
        if (gd.id === "fuel" && c.war.length) fd *= 1.12;
        c.dem[g] = fd;
      }
      for (let g = 0; g < NG; g++) c.dem[g] += interDemand(S, c, g);
      if (c.spr && c.spr.out > 0) c.sup[GI.oil] += c.spr.out;      // the reserve, being pumped out
    }
    const A0 = accessBase(S), A = new Float64Array(n * n);
    const offer = new Float64Array(n), need = new Float64Array(n), left = new Float64Array(n), want = new Float64Array(n);
    const scale = new Float64Array(n), tot = new Float64Array(n), imp = new Float64Array(n), exp = new Float64Array(n);
    const rowGot = new Float64Array(n), rowSold = new Float64Array(n), sel = new Int32Array(n), buy = new Int32Array(n);
    // ---- trade, good by good
    for (let g = 0; g < NG; g++) {
      const gd = GOODS[g], gid = gd.id, F = FL[g];
      // this good's access: the day's base, less its tariffs and embargoes
      A.set(A0);
      for (let i = 0; i < n; i++) {
        const c = C[i];
        for (const j in c.tariffs) { const t = tariffOn(S, i, +j, gid); if (t > 0) A[i * n + (+j)] /= 1 + 4 * t; }
        for (const j in c.embargo) { const em = c.embargo[j]; if (em.indexOf(gid) >= 0 || em.indexOf("all") >= 0) A[(+j) * n + i] = 0; }
      }
      // a contract is served before the market is
      if (S.pacts) for (const pc of S.pacts) if (pc.g === gid) A[pc.to * n + pc.from] *= 5;
      const LO = S.lanes && API.lanes ? API.lanes(S) : null;      // the straits (shocks.js), null when every one is open
      let strand = 0;                                              // what cannot get out of where it is
      let wSup = 0, wDem = 0, wStock = 0;
      for (let i = 0; i < n; i++) {
        const c = C[i];
        F[i].fill(0); offer[i] = 0; need[i] = 0; imp[i] = 0; exp[i] = 0; rowGot[i] = 0; rowSold[i] = 0;
        if (!c.alive) continue;
        const target = 30 * c.dem[g];
        const net = c.sup[g] - c.dem[g] + (c.stock[g] - target) * 0.06;
        // (a government that has shut its granaries sells nobody any)
        // and a strait that is shut lets out, and in, only what it lets through
        if (net > 0) offer[i] = c.ban && c.ban[gid] ? 0 : net * (LO ? LO.free[i] : 1); else need[i] = -net * (LO ? LO.inn[i] : 1);
        if (net > 0) strand += c.ban && c.ban[gid] ? net : LO ? net * (1 - LO.free[i]) : 0;
        wSup += c.sup[g]; wDem += c.dem[g]; wStock += c.stock[g];
      }
      left.set(offer); want.set(need);
      // who sells and who buys this good today (a seller never buys it)
      let ns = 0, nb = 0;
      for (let i = 0; i < n; i++) { if (offer[i] > 1e-12) sel[ns++] = i; else if (need[i] > 1e-12) buy[nb++] = i; }
      for (let round = 0; round < 3; round++) {
        // every buyer spreads what he wants over the sellers, by their stock and his access
        for (let s2 = 0; s2 < ns; s2++) tot[sel[s2]] = 0;
        for (let b2 = 0; b2 < nb; b2++) {
          const i = buy[b2];
          scale[i] = 0;
          if (want[i] <= 1e-12) continue;
          const row = i * n;
          let ws = 0;
          for (let s2 = 0; s2 < ns; s2++) { const j = sel[s2]; if (left[j] > 1e-12) ws += left[j] * A[row + j]; }
          if (ws <= 0) continue;
          const sc = scale[i] = want[i] / ws;
          for (let s2 = 0; s2 < ns; s2++) { const j = sel[s2]; if (left[j] > 1e-12) tot[j] += left[j] * A[row + j] * sc; }
        }
        // a seller asked for more than he has sells it pro rata
        for (let b2 = 0; b2 < nb; b2++) {
          const i = buy[b2], sc = scale[i];
          if (!sc) continue;
          const row = i * n, Fi = F[i];
          let got = 0;
          for (let s2 = 0; s2 < ns; s2++) {
            const j = sel[s2];
            if (left[j] <= 1e-12) continue;
            const q = left[j] * A[row + j] * sc;
            if (q <= 0) continue;
            const v = q * (tot[j] > left[j] ? left[j] / tot[j] : 1);
            Fi[j] += v; got += v; exp[j] += v;
          }
          imp[i] += got;
        }
        for (let b2 = 0; b2 < nb; b2++) { const i = buy[b2]; want[i] = Math.max(0, need[i] - imp[i]); }
        for (let s2 = 0; s2 < ns; s2++) { const j = sel[s2]; left[j] = Math.max(0, offer[j] - exp[j]); }
      }
      /* THE REST OF THE WORLD: what it makes and uses at today's price; its
         surplus goes to whoever is still short, its shortfall buys what is
         still on offer, at the world price, sanctions or not. */
      const P0 = gd.P0, pr = S.P[g] / P0;
      const sOut = S.out ? S.out.sup[g] * Math.pow(pr, 0.3) : 0, dOut = S.out ? S.out.dem[g] * Math.pow(Math.max(0.05, pr), -gd.el) : 0;
      const outNet = sOut - dOut;
      // (the rest of the world is across the water too: what a shut strait keeps in stays in)
      const ow = function (i) { return LO ? LO.out[i] : 1; };
      if (outNet > 0) {
        let tw = 0; for (let i = 0; i < n; i++) tw += want[i] * ow(i);
        if (tw > 1e-12) { const f = Math.min(1, outNet / tw); for (let i = 0; i < n; i++) rowGot[i] = want[i] * ow(i) * f; }
      } else if (outNet < 0) {
        let tl = 0; for (let j = 0; j < n; j++) tl += left[j] * ow(j);
        if (tl > 1e-12) { const f = Math.min(1, -outNet / tl); for (let j = 0; j < n; j++) { rowSold[j] = left[j] * ow(j) * f; left[j] -= rowSold[j]; } }
      }
      // ---- the world price: fundamentals (ours and the world outside's) plus how thin our stocks are
      const stockDays = wStock / Math.max(1e-9, wDem);
      const D = wDem + dOut, Sp = wSup + sOut - strand;
      let x = (D - Sp) / Math.max(1e-9, D) + 0.01 * (30 - stockDays);
      x = clamp(x, -0.6, 0.6);
      let P = S.P[g] * Math.exp(0.025 * x);
      // long-run pull toward what it costs to produce (very slow)
      P += (P0 - P) * 0.0008;
      S.P[g] = clamp(P, P0 * 0.15, P0 * 15);
      const panic = (gid === "oil" || gid === "gas" || gid === "fuel" || gid === "grain" || gid === "food") ? S.fear : S.fear * 0.3;
      const Pw = S.P[g] * (1 + panic);
      // ---- each country's books for this good
      for (let i = 0; i < n; i++) {
        const c = C[i];
        if (!c.alive) continue;
        const im = imp[i] + rowGot[i], ex = exp[i] + rowSold[i];
        let trf = 0, tariffW = 0;
        for (const j in c.tariffs) { const t = tariffOn(S, i, +j, gid); if (t > 0) { const f = F[i][+j]; trf += f * Pw * t; tariffW += f * t; } }
        c.imp[g] = im; c.exp[g] = ex;
        c.tariffRev += trf * 0.365;
        c.tradeIn += im * Pw * 0.365; c.tradeOut += ex * Pw * 0.365;
        const avail = c.stock[g] + c.sup[g] + im - ex;
        const used = Math.min(c.dem[g], Math.max(0, avail));
        c.fill[g] = c.dem[g] > 1e-12 ? clamp(used / c.dem[g], 0, 1) : 1;
        c.stock[g] = clamp(avail - used, 0, 120 * Math.max(c.dem[g], 1e-9) + 1e-9);
        // local price: the world's, plus the tariff on what came in, plus
        // the scramble when it did not come, minus a glut that cannot leave
        const tAvg = im > 1e-12 ? tariffW / im : 0;
        const glut = offer[i] > 1e-12 ? left[i] / Math.max(1e-9, c.sup[g]) : 0;
        const pl = Pw / Math.pow(clamp(c.fx, 0.05, 5), 0.7) * (1 + tAvg * clamp(im / Math.max(1e-9, c.dem[g]), 0, 1)) * (LO ? 1 + LO.freight[i] * clamp(im / Math.max(1e-9, c.dem[g]), 0, 1) : 1) * (1 + 1.6 * (1 - c.fill[g])) * (1 - 0.45 * clamp(glut, 0, 1));
        c.pl[g] += (pl - c.pl[g]) * 0.25;
        c.pl[g] = Math.max(P0 * 0.05, fin(c.pl[g], P0));
      }
    }
  }
  function goodsIndex(c) {
    let gi = 0; for (const k in CPIW) gi += CPIW[k] * c.pl[GI[k]] / GOODS[GI[k]].P0;
    return gi;
  }
  function goodsVA(S, c) {
    let va = 0;
    for (let g = 0; g < NG; g++) {
      const gd = GOODS[g];
      if (gd.raw) va += c.sup[g] * S.P[g];
      else {
        let cost = 0; for (const r in gd.rec) cost += gd.rec[r] * S.P[GI[r]];
        va += c.sup[g] * Math.max(gd.P0 * 0.05, S.P[g] - cost);
      }
    }
    return va * 0.365;
  }

  // ======================================================== the economy
  // money signed today is not money spent today: a cut bites in weeks, a
  // road takes a year to turn into men with shovels
  const RAMP = { military: 60, security: 50, infra: 100, industry: 90, welfare: 40, research: 90, missile: 80 };
  function spendDay(c) {
    if (!c.law) return;
    for (const k in c.budget) {
      const d = c.law[k] - c.budget[k];
      if (!d) continue;
      const step = Math.max(0.004, Math.abs(d) / RAMP[k]) * (c.war.length && (k === "military" || k === "missile") ? 2.5 : 1);
      c.budget[k] = Math.abs(d) <= step ? c.law[k] : +(c.budget[k] + Math.sign(d) * step).toFixed(4);
    }
  }
  // the rate a careful governor would set: his country's own habit, prices, and slack
  // (he looks through part of a dear winter, and none of a runaway)
  function ruleRate(c) { return clamp(3 + 0.8 * Math.min(8, c.infl - 2) + 1.05 * Math.max(0, c.infl - 10) + 50 * c.gap + (c.rate0 || 0), 0, 60); }
  function economyDay(S, c) {
    spendDay(c);
    const fillE = (c.fill[GI.fuel] * 0.6 + c.fill[GI.gas] * 0.4);
    const fillF = c.fill[GI.food];
    const fillC = c.fill[GI.chips];
    // the state's books ($bn a year, booked daily)
    const spend = spendPct(c) * c.gdp / 100;
    const royalty = RAW.reduce(function (a, id) { return a + c.sup[GI[id]] * S.P[GI[id]] * 0.365 * 0.12; }, 0);
    // the printing press pays for what the taxes do not
    const rev = c.tax * c.gdp / 100 + c.tariffRev + royalty + c.print * c.gdp / 100;
    const interest = c.debt * c.coupon / 100;
    c.rev = rev; c.spend = spend + interest; c.interest = interest;
    c.deficit = rev - c.spend;                 // negative = borrowing
    // refinancing crisis: the market will not roll you
    if (c.crisis > 0) {
      c.crisis++;
      if (c.crisis > 60 && c.defaulted <= 0) doDefault(S, c, "forced");
    }
    // stress is what the market charges OVER the money's own price (the
    // policy rate, or inflation): 18% in Brazil is a normal Tuesday
    const stress = c.yld - Math.max(c.rate, c.infl, 0);
    if (!c.crisis && c.defaulted <= 0 && (stress > 9 || (stress > 6 && debtRatio(c) * (1 - (c.haven || 0)) > 1.1) || (stress > 5 && -c.deficit / Math.max(0.02, c.gdp) > 0.1))) { c.crisis = 1; logEv(S, c.id, "crisis", { y: +c.yld.toFixed(1) }); }
    if (c.crisis && stress < 4) { c.crisis = 0; logEv(S, c.id, "crisisOver", {}); }
    const crisisCut = c.crisis ? Math.min(0.25, c.crisis / 240) : 0;       // the spending nobody would lend for
    c.debt = Math.max(0, c.debt - c.deficit / 365 - (crisisCut * spend / 365));
    // GDP here is real; the debt is in money, and inflation eats money
    c.debt *= 1 - clamp(c.infl, 0, 80) / 100 / 365;
    // official loans: interest plus a tenth of the principal a year, paid to
    // the lender (borrowed, if it has to be)
    for (const l of c.loans) {
      const L = S.c[l.from];
      const pay = l.amt * (l.rate / 100 + 0.1) / 365;
      c.debt += pay; l.amt = Math.max(0, l.amt - l.amt * 0.1 / 365);
      if (L && L.alive) L.debt = Math.max(0, L.debt - pay);
    }
    c.loans = c.loans.filter(function (l) { return l.amt > 0.5; });
    // coupon walks to the market as debt rolls over (about seven years)
    c.coupon += (c.yld - c.coupon) / (7 * 365);
    // bond market
    c.yld += (yieldTarget(S, c) - c.yld) * 0.04;
    c.yld = clamp(c.yld, 0.2, 60);
    c.yldHab += (c.yld - c.yldHab) * 0.0025;                         // what this country is used to paying: dear is dearer than that
    const spr = c.yld - Math.max(c.rate, c.infl, 0);
    c.rating = c.defaulted > 0.5 ? "D" : spr < 1.4 ? "AAA" : spr < 2 ? "AA" : spr < 2.8 ? "A" : spr < 3.8 ? "BBB" : spr < 5 ? "BB" : spr < 7 ? "B" : "CCC";
    if (c.defaulted > 0) c.defaulted = Math.max(0, c.defaulted - 1 / (5 * 365));
    // ---- output: potential grows, the gap breathes
    const def = -c.deficit / Math.max(0.02, c.gdp) * 100;
    const occ = occupiedShare(S, c);
    // money is tight by the REAL rate: 15% in Brazil is not 15% in Germany
    const real = clamp(c.rate - Math.max(0, c.infl) - 1, -9, 16);      // (past a point nobody borrows in that money at all: a runaway price is not a boom)
    let target = 0.004 * (def - 2) - 0.004 * real - Math.min(0.05, Math.max(0, c.infl - 25) * 0.0006)
      - 0.22 * (1 - fillE) - 0.18 * (1 - fillF) - 0.06 * (1 - fillC)
      - (c.sanctionHit || 0) - (c.war.length ? 0.01 + occ * 0.3 : 0)
      - Math.max(0, c.unrest - 20) / 1300 - crisisCut * 0.3 - (c.defaulted > 0 ? 0.05 * c.defaulted : 0)
      - S.fear * 0.03 - (c.tax > 38 ? (c.tax - 38) * 0.002 : 0)
      - (c.shut || 0) * 0.09 - (c.sick || 0) * 0.5 - (c.strike ? 0.012 : 0) - (c.draft || 0) * 0.008;
    // what was already true on the first morning (a deficit, a war, a tax rate)
    // is in that morning's numbers: only what changes after it moves output,
    // and the first morning is forgotten over years
    if (c.gap0 == null) c.gap0 = +(-target).toFixed(5);
    c.gap0 *= 0.9992;
    target = clamp(target + c.gap0, -0.3, 0.06);
    c.gap += (target - c.gap) * 0.02;
    let gStar = 0.008 + c.budget.research * 0.0035 + c.budget.infra * 0.0022 + c.budget.industry * 0.0015 + (c.budget.welfare - 12) * 0.0004
      - Math.max(0, c.tax - 32) * 0.0006 - (c.freedom < 45 ? (45 - c.freedom) * 0.0001 : 0) - (c.war.length ? 0.01 : 0);
    c.prod *= 1 + gStar / 365;
    // nuked or bombed cities take their services with them
    let lostPop = 0, totPop = 0;
    for (const k of idx(S).own[c.id]) { const p = S.p[k]; totPop += p.pop; lostPop += p.pop * Math.max(p.dmg.city * 0.5, p.dmg.nuke); }
    const cityF = totPop > 0 ? 1 - lostPop / totPop : 1;
    const svc = c.svc0 * c.prod * (1 + c.gap) * cityF;
    const gdpNew = Math.max(c.gdp0 * 0.05, svc + goodsVA(S, c));   // (the Vatican's economy is not a billion dollars)
    // growth as it is reported: the last few months at a yearly rate, not one day's trading
    { const g1 = clamp((gdpNew / Math.max(0.02, c.gdp) - 1) * 365, -4, 4); c.growth = c.growth == null ? gStar : +(c.growth + (g1 - c.growth) * 0.012).toFixed(5); }
    c.gdp = gdpNew;
    // factories capacity grows with industry spend
    // investment follows prices: a high price builds plants and sinks wells,
    // a glut idles them; industry money speeds both
    if (S.day % 30 === (c.id % 30)) {
      const base = (0.012 + (c.budget.industry - 1) * 0.008) / 12;
      for (const pk of idx(S).own[c.id]) {
        const p = S.p[pk];
        if (p.ctl !== c.id) continue;
        for (const k in p.fact) { const gi = GI[k]; const pr = c.pl[gi] / GOODS[gi].P0; p.fact[k] = Math.max(0, p.fact[k] * (1 + base + clamp((pr - 1.1) * 0.012, -0.006, 0.03) * (0.6 + c.budget.industry * 0.4))); }
        for (const k in p.fac) { const gi = GI[k]; const pr = S.P[gi] / GOODS[gi].P0; p.fac[k] *= 1 + 0.01 / 12 + (pr > 1.15 ? clamp((pr - 1.15) * 0.012, 0, 0.025) * (0.6 + c.budget.industry * 0.4) : pr < 0.75 ? -0.012 * (0.75 - pr) / 0.6 - 0.002 : 0); }
      }
    }
    // ---- jobs and prices
    let utilAvg = 0, utilN = 0;
    MADE.forEach(function (id) { utilAvg += c.util[GI[id]]; utilN++; });
    utilAvg /= Math.max(1, utilN);
    let uT = 5.2 - c.gap * 55 + (0.9 - utilAvg) * 10 - (c.war.length ? 1 : 0) + (c.crisis ? 2 : 0);
    if (c.u0 == null) c.u0 = +(c.u - uT).toFixed(4);          // (a third of South Africa was out of work long before you came)
    c.u0 *= 0.9996;
    uT = clamp(uT + c.u0, 1.5, 45);
    c.u += (uT - c.u) * 0.02;
    const def3 = Math.max(0, def - 3);
    const push = 0.02 + (c.gap < 0 ? 0.2 : 0.45) * c.gap + 0.004 * def3 - 0.0035 * real + (c.defaulted > 0 ? 0.08 * c.defaulted : 0)
      + c.print * 0.009 + (1 - c.cbIndep) * 0.012 + Math.max(0, 1 - c.fx) * 0.04;
    // the inflation a country walked in with is where it starts (Argentina, Turkey, Iran; and the ones that had it under control); that fades over years, not days
    if (c.inflBias == null) c.inflBias = +(c.infl0 / 100 - push).toFixed(5);
    c.inflBias *= 0.9988;
    c.core *= 1 + (push + c.inflBias) / 365;
    // the stores start full and take most of a year to find their level: that slow creep is the world settling, not prices going up. A shock is faster than this and is felt whole
    const gi = goodsIndex(c);
    if (S.day < 300) { const lim = 0.0005 * clamp((300 - S.day) / 100, 0, 1); c.gi0 += clamp(gi - c.gi0, -lim, lim); }
    c.cpi = c.core * (0.62 + 0.38 * gi / c.gi0);
    if (S.day % 30 === 0) { c.cpiHist.push(+c.cpi.toFixed(3)); if (c.cpiHist.length > 13) c.cpiHist.shift(); }
    const h = c.cpiHist;
    if (h.length >= 2) {
      // year on year; until there is a year, the months there are, weighted
      const back = h[0], months = h.length - 1;
      const yoy = (Math.pow(c.cpi / Math.max(1e-6, back), 12 / Math.max(1, months)) - 1) * 100;
      const w = Math.min(1, months / 12);
      c.infl = yoy * w + (c.infl0 != null ? c.infl0 : 2) * (1 - w);
    }
    c.infl = clamp(fin(c.infl, 2), -30, 400);
    // ---- the central bank
    if (c.rate0 == null) c.rate0 = +(c.rate - ruleRate(c)).toFixed(3);
    c.rate0 *= 0.998;
    const taylor = ruleRate(c);
    // an independent governor leans against the press; a puppet does not
    const want = taylor + c.print * 0.6 * c.cbIndep;
    if (c.rateHold > 0) c.rateHold--;
    else c.rate += (want - c.rate) * 0.01 * c.cab.bank.comp * (0.3 + c.cbIndep);
    c.cbIndep = clamp(c.cbIndep + 0.00008, 0, 1);
    // ---- the currency: real rates, the press, the trade balance, the panic
    const tb = (c.tradeOut - c.tradeIn) / Math.max(0.02, c.gdp);
    const dfx = 0.00012 * clamp((c.rate - c.infl) - 1, -10, 10) - 0.00012 * c.print + 0.004 * tb / 30
      - (c.crisis ? 0.0015 : 0) - c.defaulted * 0.001 - (1 - c.cbIndep) * 0.0002 + (1 - c.fx) * 0.0004;
    c.fx = clamp(c.fx * Math.exp(clamp(dfx, -0.02, 0.02)), 0.02, 5);
    // ---- military follows the budget, slowly
    const dt = divTarget(c);
    // a bigger budget raises men faster (a war economy mobilises; a small one trickles)
    c.div += clamp(dt - c.div, -0.06, (0.04 + 0.006 * Math.sqrt(Math.max(0, milBn(c)))) * (1 + 1.5 * (c.draft || 0)));
    c.div = Math.max(0, c.div);
    const pt = planeTarget(c);
    if (c.planes < pt && S.day % 4 === 0) c.planes += Math.min(1 + Math.floor(pt / 200), Math.ceil(pt - c.planes));
    if (c.planes > pt * 1.3 && S.day % 10 === 0) c.planes--;
    c.md += (mdTarget(c) - c.md) * 0.004;
    // how well the army fights follows what it is given, over years: money
    // above what the country is used to, and research (training, kit, the air)
    const q0 = c.q0 != null ? c.q0 : (c.q || 0.5);
    const qT = clamp(q0 + 0.025 * (c.budget.military - (c.memo.mil0 != null ? c.memo.mil0 : 2)) + 0.04 * (c.budget.research - 1.4), 0.15, 1.3);
    c.q = (c.q || q0) + (qT - (c.q || q0)) * 0.0015;
    c.equip += (clamp(c.fill[GI.arms] * 1.05, 0.2, 1) - c.equip) * 0.02;
    c.supply += (clamp(c.fill[GI.fuel] * 1.05, 0.15, 1) - c.supply) * 0.05;
    if (c.nukeProg > 0) {
      c.nukeProg += (0.5 + c.budget.research * 0.4) * (c.fill[GI.uranium] > 0.5 ? 1 : 0.2);
      if (c.nukeProg >= 730) { c.nukeProg = 0; c.nukes += 3; logEv(S, c.id, "bomb", {}); worldReacts(S, c, "bomb"); }
    }
    // repairs: infrastructure money fixes what was bombed
    const fix = 0.003 + c.budget.infra * 0.0015;
    for (const pk of idx(S).own[c.id]) {
      const p = S.p[pk];
      if (p.ctl !== c.id) continue;
      p.dmg.raw = Math.max(0, p.dmg.raw - fix); p.dmg.fact = Math.max(0, p.dmg.fact - fix);
      p.dmg.power = Math.max(0, p.dmg.power - fix * 1.5); p.dmg.city = Math.max(0, p.dmg.city - fix * 0.5);
      p.dmg.nuke = Math.max(0, p.dmg.nuke - 0.00025);
    }
    c.tariffRev = 0; c.tradeIn = 0; c.tradeOut = 0;
  }

  function doDefault(S, c, why) {
    c.debt *= 0.5; c.defaulted = 1; c.crisis = 0; c.coupon = Math.min(c.coupon, 6);
    c.approval -= 12; c.unrest += 15; c.gap -= 0.04;
    logEv(S, c.id, "default", { why: why });
  }

  // ======================================================== who holds the chair
  function coupAttempt(S, c) {
    const gen = c.cab.general;
    if (c.human != null && !c.out) {
      // a human sees it come through the door; the answer is his
      if (!c.matters.some(function (m) { return m.kind === "coup"; })) addMatter(S, c, "coup", "general", { name: gen.name }, [
        { label: "Step down", act: { type: "resign" } },
        { label: "Arrest him", act: { type: "arrest", role: "general" }, fatal: 1 },
      ], 3, true);
      return;
    }
    const p = clamp(0.35 + gen.ambition * 0.3 - c.budget.security * 0.06 + c.unrest / 200, 0.05, 0.9);
    if (rnd(S) < p) fall(S, c, "coup");
    else { logEv(S, c.id, "coupFailed", { name: gen.name }); c.cab.general = newMinister(S, "general", c); }
  }

  /* A president falls: the leader is out, a new one (always an AI) comes in.
     For a human that is the end of the game. */
  function fall(S, c, why) {
    if (c.out && c.leader.original === false && c.human == null) { /* an AI successor falling: just replace */ }
    const was = c.leader;
    S.fallen.push({ c: c.id, name: was.name, why: why, day: S.day, original: !!was.original });
    logEv(S, c.id, "fall", { why: why, name: was.name, orig: was.original ? 1 : 0 });
    if (c.human != null && was.original) { c.out = why; c.humanLost = S.day; }
    hook("fallen", S, c, why);
    c.leader = { name: personName(function () { return rnd(S); }, c.pool), title: c.leader.title, since: S.day, original: false, aggr: rnd(S), mad: rnd(S) * rnd(S), auth: c.regime === "autocracy" ? 0.5 + rnd(S) * 0.5 : rnd(S) * 0.5, prot: rnd(S) };
    c.approval = clamp(c.approval + 15, 30, 65); c.unrest *= 0.6; c.scandal = 0; c.rally = 0;
    if (why === "coup" || why === "ousted") { c.regime = "autocracy"; c.elections = false; c.freedom = Math.min(c.freedom, 25); }
    if (why === "revolution") { c.regime = "democracy"; c.elections = true; c.freedom = Math.max(c.freedom, 60); c.nextElection = S.day + c.termDays; }
    if (why === "election") c.nextElection = S.day + c.termDays;
    if (why === "confidence") c.nextElection = S.day + 75;
    c.matters = [];
    // a new leader brings his own people
    ROLES.forEach(function (role) { if (rnd(S) < 0.6) c.cab[role] = newMinister(S, role, c); });
    checkOver(S);
  }

  // =========================================================== war
  function neighbours(S, a, b) { return !!idx(S).land[a][b]; }
  function reach(S, a, b, noBase) {
    // land border, or a sea lane between them
    const I = idx(S);
    if (I.land[a] && I.land[a][b]) return 2;
    if (I.sea[a] && I.sea[a][b]) return 1;
    // a base in a country next to b is a border with b
    const A = S.c[a];
    if (!noBase && A && A.bases) for (const h of A.bases) if (h !== b && S.c[h] && S.c[h].alive && S.c[h].allies.indexOf(a) >= 0 && reach(S, h, b, true) === 2) return 1;
    // a navy that crosses oceans reaches any coast
    if (A && blueWater(S, A) && landingFor(S, b) != null) return 1;
    return 0;
  }
  // the real world is wider than a lane: a power with an ocean-going navy
  // (a military budget big for its world) can land on any coast it is at war with
  function blueWater(S, c) { return milBn(c) >= (S.bw || 60) && c.div > 4; }
  function landingFor(S, b) {
    const M = geo(S);
    let best = null, bc = 0;
    for (const k of idx(S).ctl[b] || []) if (M.provs[k].coast > bc) { bc = M.provs[k].coast; best = k; }
    return best;
  }
  function occupiedShare(S, c) {
    let own = 0, lost = 0;
    for (const k of idx(S).own[c.id]) { const p = S.p[k]; own += p.pop; if (p.ctl !== c.id) lost += p.pop; }
    return own > 0 ? lost / own : 0;
  }
  function strength(c) { return c.div * c.equip * c.supply * c.cab.general.comp * (c.q || 0.6); }

  function startWar(S, a, b, why) {
    const A = S.c[a], B = S.c[b];
    if (a === b || A.war.indexOf(b) >= 0 || !A.alive || !B.alive) return false;
    A.war.push(b); B.war.push(a);
    A.posture[b] = A.posture[b] || "attack";
    B.posture[a] = B.posture[a] || "hold";
    // alliances break, trade deals with an enemy end
    A.allies = A.allies.filter(function (x) { return x !== b; }); B.allies = B.allies.filter(function (x) { return x !== a; });
    A.deals = A.deals.filter(function (x) { return x !== b; }); B.deals = B.deals.filter(function (x) { return x !== a; });
    rel(S, a, b, -60);
    A.rally += 6; B.rally += 12;
    if (A.warDays === 0) A.warStart = S.day;
    if (B.warDays === 0) B.warStart = S.day;
    logEv(S, a, "war", { t: b, why: why || "" });
    hook("began", S, a, b, why || "");
    // the world reacts to an aggressor (not to a puppet marching beside its master)
    if (why !== "lord") S.c.forEach(function (c) { if (c.id !== a && c.id !== b) rel(S, c.id, a, -8 - (c.allies.indexOf(b) >= 0 ? 25 : 0)); });
    S.fear += why === "lord" ? 0.005 : 0.04;
    // allies of the defender are called
    B.allies.slice().forEach(function (x) { callToArms(S, x, b, a); });
    // a puppet marches where its master marches
    S.c.forEach(function (o) { if (o.alive && o.lord === a && o.id !== b && o.war.indexOf(b) < 0) startWar(S, o.id, b, "lord"); });
    return true;
  }
  function callToArms(S, ally, friend, enemy) {
    const c = S.c[ally];
    if (!c.alive || c.war.indexOf(enemy) >= 0 || ally === enemy) return;
    if (c.lord === friend) { startWar(S, ally, enemy, "lord"); return; }        // a puppet has no say
    if (c.lord === enemy) return;                                                // nor can it fight its master
    if (c.human != null && !c.out) {
      addMatter(S, c, "callToArms", "general", { friend: friend, enemy: enemy }, [
        { label: "Join the war", act: { type: "war", t: enemy } },
        { label: "Stay out", act: { type: "leaveAlliance", t: friend } },
      ], 20);
      return;
    }
    const join = S.rel[ally][friend] > 35 && S.rel[ally][enemy] < 30 && strength(c) > 1;
    if (join) startWar(S, ally, enemy, "ally");
    else { c.allies = c.allies.filter(function (x) { return x !== friend; }); S.c[friend].allies = S.c[friend].allies.filter(function (x) { return x !== ally; }); rel(S, ally, friend, -30); logEv(S, ally, "abandon", { t: friend }); }
  }
  /* LAND CHANGES HANDS. A province's people, its services and its share of
     the country's spending go with it, so a country that takes a rich
     province gets richer, not only bigger. */
  function transfer(S, pid, to) {
    const p = S.p[pid], from = p.owner;
    if (from === to) { setCtl(S, p, to); return; }
    const F = S.c[from], T = S.c[to];
    let own = 0; for (const k of idx(S).own[from]) own += S.p[k].pop;
    const f = own > 0 ? clamp(p.pop / own, 0, 1) : 1;
    const kept = 0.8;                                  // war and a new flag cost a fifth
    T.svc0 += F.svc0 * f * kept; F.svc0 *= 1 - f;
    for (let g = 0; g < NG; g++) { T.dBase[g] += F.dBase[g] * f * kept; F.dBase[g] *= 1 - f; }
    T.pop += F.pop * f; F.pop *= 1 - f;
    p.owner = to; p.ctl = to; p.prog = 0; p.by = -1;
    S.tv = (S.tv || 0) + 1;
  }
  /* HOW IT STOPS. "white": everybody goes home. "status": the line is the
     border now, and the land under it changes hands. "truce": the line is
     where the guns stopped; nobody signs anything away (war.js keeps it). */
  function makePeace(S, a, b, terms, m) {
    const A = S.c[a], B = S.c[b];
    if (A.war.indexOf(b) < 0) return;
    A.war = A.war.filter(function (x) { return x !== b; }); B.war = B.war.filter(function (x) { return x !== a; });
    delete A.posture[b]; delete B.posture[a];
    for (const p of S.p) {
      const pair = (p.owner === a && p.ctl === b) || (p.owner === b && p.ctl === a);
      if (!pair) continue;
      if (terms === "truce") { p.prog = 0; p.by = -1; continue; }
      if (terms === "white") setCtl(S, p, p.owner);
      else transfer(S, p.id, p.ctl);             // the land changes hands
      p.prog = 0; p.by = -1;
    }
    if (!A.war.length) { A.warDays = 0; A.gained = 0; A.lost = 0; A.memo.peaceDay = S.day; }
    if (!B.war.length) { B.warDays = 0; B.gained = 0; B.lost = 0; B.memo.peaceDay = S.day; }
    rel(S, a, b, 25);
    logEv(S, a, "peace", { t: b, terms: terms || "status", m: m != null ? m : -1 });
    hook("ended", S, a, b, { terms: terms || "status", m: m != null ? m : -1 });
    // a master's peace is his puppets' peace
    S.c.forEach(function (o) {
      if (o.alive && o.lord === a && o.war.indexOf(b) >= 0) makePeace(S, o.id, b, terms, m);
      if (o.alive && o.lord === b && o.war.indexOf(a) >= 0) makePeace(S, o.id, a, terms, m);
    });
    checkAlive(S);
  }
  // a puppet whose master is gone, or weaker than it, is its own again
  function puppetsDay(S) {
    const C = S.c;
    for (const c of C) {
      if (!c.alive || c.lord < 0) continue;
      const L = C[c.lord];
      if (!L || !L.alive) { freePuppet(S, c, "masterless"); continue; }
      if (c.human == null && S.day % 30 === c.id % 30 && strength(c) > strength(L) * 1.3 && rnd(S) < 0.25) freePuppet(S, c, "broke");
    }
  }
  // the fight it takes to take a province: a desert the size of France is not a city block
  function toTake(M, pid) { return 60 * clamp(Math.pow(M.provs[pid].n / 150, 0.35), 0.7, 2.2); }
  /* THE SURRENDER. Every enemy keeps what it holds; the one holding the
     capital (or the one it surrendered to) sets the terms: the whole
     country, or its government kept on as a puppet. A human victor is asked
     (the phone); an AI decides by appetite and by what is left to swallow. */
  function capitulate(S, c, to) {
    let taker = to != null ? to : c.cap >= 0 ? S.p[c.cap].ctl : -1;
    if (taker >= 0 && S.c[taker].lord >= 0 && S.c[S.c[taker].lord].alive) taker = S.c[taker].lord;   // a puppet's prize is its master's
    logEv(S, c.id, "capitulated", { to: taker });
    c.war.slice().forEach(function (e) { makePeace(S, c.id, e, "status"); });
    if (c.alive) fall(S, c, "capitulated");
    const T = taker >= 0 ? S.c[taker] : null;
    if (c.alive && T && T.alive && T.id !== c.id) {
      if (T.human != null && !T.out) {
        makePuppet(S, c, T);
        addMatter(S, T, "surrender", "leader:" + c.id, { t: c.id }, [
          { label: "Annex them", act: { type: "annex", t: c.id } },
          { label: "Keep regime", act: { type: "noop" } },
        ], 30);
      } else {
        let left = 0, mine = 0;
        for (const k of idx(S).own[c.id]) left += S.p[k].pop;
        for (const k of idx(S).own[T.id]) mine += S.p[k].pop;
        if (T.leader.aggr > 0.8 || (T.leader.aggr > 0.45 && left < mine * 0.15)) annex(S, T, c);
        else makePuppet(S, c, T);
      }
      T.memo.taken = (T.memo.taken || 0) + 1;
      balance(S, T);
    }
    checkAlive(S);
  }
  /* THE BALANCE OF POWER. A country that keeps swallowing its neighbours
     frightens the rest: from its second conquest, the countries on its
     borders (and those already its enemies) band together, and from its
     third, if together they are the stronger, they may go to war with it.
     Conquering everyone is possible; it is never quiet. */
  function balance(S, L) {
    if ((L.memo.taken || 0) < 2) return;
    const fear = S.c.filter(function (o) {
      if (!o.alive || o.id === L.id || o.lord >= 0 || o.human != null || o.allies.indexOf(L.id) >= 0) return false;
      const rc = reach(S, o.id, L.id);
      return rc === 2 || (rc > 0 && S.rel[o.id][L.id] < -30);
    });
    fear.forEach(function (o) { rel(S, o.id, L.id, -12); });
    const band = fear.filter(function (o) { return S.rel[o.id][L.id] < 0; });
    if (band.length < 2) return;
    band.forEach(function (a) { band.forEach(function (b) {
      if (a.id === b.id || S.rel[a.id][b.id] < -20) return;
      if (a.allies.indexOf(b.id) < 0) a.allies.push(b.id);
      rel(S, a.id, b.id, 5);
    }); });
    let sum = 0; band.forEach(function (o) { sum += strength(o); });
    logEv(S, L.id, "coalition", { n: band.length });
    if ((L.memo.taken || 0) >= 3 && sum > strength(L) * 1.2 && rnd(S) < 0.3) band.forEach(function (o) {
      if (o.war.indexOf(L.id) < 0 && strength(o) > strength(L) * 0.12) startWar(S, o.id, L.id, "coalition");
    });
  }
  function makePuppet(S, c, L) {
    if (!c.alive || c.id === L.id) return;
    c.lord = L.id; c.lordDay = S.day;
    // its treaties are its master's now
    c.allies.forEach(function (x) { if (S.c[x]) S.c[x].allies = S.c[x].allies.filter(function (y) { return y !== c.id; }); });
    c.allies = [L.id];
    if (L.allies.indexOf(c.id) < 0) L.allies.push(c.id);
    c.sanctions = c.sanctions.filter(function (x) { return L.sanctions.indexOf(x) >= 0; });
    delete L.tariffs[c.id]; delete c.tariffs[L.id];
    rel(S, c.id, L.id, 40);
    logEv(S, L.id, "puppet", { t: c.id });
    // the master's wars are its wars
    L.war.forEach(function (e) { if (e !== c.id && c.war.indexOf(e) < 0) startWar(S, c.id, e, "lord"); });
    checkOver(S);
  }
  function freePuppet(S, c, why) {
    const L = S.c[c.lord];
    c.lord = -1;
    if (L) { L.allies = L.allies.filter(function (x) { return x !== c.id; }); c.allies = c.allies.filter(function (x) { return x !== L.id; }); rel(S, c.id, L.id, -40); }
    logEv(S, c.id, "free", { t: L ? L.id : -1, why: why || "" });
  }
  /* THE WHOLE COUNTRY: every province it owns, and every one it holds, is
     the taker's; it is gone from the map and the taker's colour is there. */
  function annex(S, L, c) {
    if (!c.alive || !L.alive || c.id === L.id) return false;
    for (const k of idx(S).own[c.id].slice()) transfer(S, k, L.id);
    for (const p of S.p) if (p.ctl === c.id) setCtl(S, p, L.id);
    L.debt += c.debt * 0.5;                            // half the debt is honoured
    L.unrest += 4;
    c.war.slice().forEach(function (e) { makePeace(S, c.id, e, "white"); });
    S.c.forEach(function (o) {
      if (o.id === L.id || o.id === c.id || !o.alive) return;
      rel(S, o.id, L.id, o.allies.indexOf(c.id) >= 0 ? -20 : -6);
      if (o.lord === c.id) o.lord = L.id;            // its puppets change masters
    });
    logEv(S, L.id, "annexed", { t: c.id });
    checkAlive(S);
    return true;
  }
  function checkAlive(S) {
    for (const c of S.c) {
      if (!c.alive) continue;
      const own = idx(S).own[c.id];
      if (!own.length) {
        c.alive = false;
        c.war.slice().forEach(function (e) { S.c[e].war = S.c[e].war.filter(function (x) { return x !== c.id; }); });
        c.war = [];
        S.c.forEach(function (o) { o.allies = o.allies.filter(function (x) { return x !== c.id; }); if (o.lord === c.id) o.lord = -1; });
        c.lord = -1;
        if (c.leader.original || c.human != null) S.fallen.push({ c: c.id, name: c.leader.name, why: "annexed", day: S.day, original: !!c.leader.original });
        if (c.human != null && !c.out) { c.out = "annexed"; c.humanLost = S.day; }
        c.leader.original = false;
        logEv(S, c.id, "gone", {});
      } else if (c.cap < 0 || S.p[c.cap].owner !== c.id) {
        // a new capital: the biggest city still held
        let best = null; for (const k of own) { const p = S.p[k]; if (!best || p.pop > best.pop) best = p; }
        if (best) { c.cap = best.id; c.capital = best.name; }
      }
    }
    checkOver(S);
  }
  // how much of the scenario a country has: what it holds, its puppets, who is still free
  function realm(S, cid) {
    const I = idx(S), c = S.c[cid];
    let held = 0, pop = 0, tot = 0;
    for (const p of S.p) { tot += p.pop; if (p.ctl === cid || (p.ctl >= 0 && S.c[p.ctl].lord === cid)) { held++; pop += p.pop; } }
    const others = S.c.filter(function (o) { return o.id !== cid; });
    const puppets = others.filter(function (o) { return o.alive && o.lord === cid; }).length;
    const gone = others.filter(function (o) { return !o.alive; }).length;
    const free = others.filter(function (o) { return o.alive && o.lord !== cid; }).length;
    return { cities: held, of: S.p.length, own: I.ctl[cid].length, popShare: tot > 0 ? pop / tot : 0, puppets: puppets, gone: gone, free: free,
      rivals: others.length, conquered: others.length - free, alive: !!(c && c.alive) };
  }

  // ======================================================== strikes
  function airStrike(S, c, t, pid, what, answer) {
    const T = S.c[t], p = S.p[pid];
    // NOTHING IS GATED: no air force means cruise missiles bought today, on
    // the budget (and the bonds); the odds are what change, never the button
    let wing = Math.min(Math.floor(c.planes), 24), missiles = 0;
    if (wing < 4) { missiles = 4 - wing; c.debt += missiles * 1.5; }
    let lost = 0;
    const intercept = clamp(T.md * 0.55 + T.planes / Math.max(1, T.planes + wing * 6) * 0.15, 0, 0.85);
    for (let i = 0; i < wing; i++) if (rnd(S) < intercept) lost++;
    let mHit = 0;
    for (let i = 0; i < missiles; i++) if (rnd(S) >= intercept * 1.2) mHit++;
    const hit = wing - lost + mHit * 0.6;
    c.planes = Math.max(0, c.planes - lost);
    const dmg = clamp(hit * 0.026 * (0.8 + c.budget.research * 0.08), 0, 0.95);
    if (what === "oil" || what === "raw") p.dmg.raw = clamp(p.dmg.raw + dmg, 0, 0.97);
    else if (what === "factories") p.dmg.fact = clamp(p.dmg.fact + dmg, 0, 0.97);
    else if (what === "power") p.dmg.power = clamp(p.dmg.power + dmg, 0, 0.97);
    else if (what === "city") {
      p.dmg.city = clamp(p.dmg.city + dmg * 0.6, 0, 0.9);
      const killed = p.pop * dmg * 0.004; p.pop = Math.max(0.05, p.pop - killed);
      T.rally += 8; T.dead += killed * 1e6;
      S.c.forEach(function (o) { if (o.id !== c.id && o.id !== t) rel(S, o.id, c.id, -6); });
      if (c.regime === "democracy") c.approval -= 3;
    }
    if (what !== "city") S.fear += 0.01;
    logEv(S, c.id, "strike", { t: t, p: pid, what: what, lost: lost, wing: wing + missiles, hit: Math.round(hit) });
    // a strike is not a war until the other man says it is (war.js); his answer to one is not asked about again
    if (c.war.indexOf(t) < 0 && !answer) hook("struck", S, c, T, p);
    return { ok: true, lost: lost, hit: hit };
  }
  function nuke(S, c, t, pid, answer) {
    const T = S.c[t], p = S.p[pid];
    // no stockpile: a crude device, bought and smuggled; it may fizzle, and
    // everybody will know where it came from
    const crude = c.nukes < 1;
    if (crude) { c.debt += 20; c.heat.plot += 20; }
    else c.nukes--;
    if (c.war.indexOf(t) < 0) startWar(S, c.id, t, "nuke");
    const stopped = rnd(S) < T.md * (crude ? 0.5 : 0.35) || (crude && rnd(S) < 0.4);
    logEv(S, c.id, "nuke", { t: t, p: pid, stopped: stopped, crude: crude });
    S.fear = Math.min(2.5, S.fear + 0.6);
    worldReacts(S, c, "nuke");
    if (stopped) return { ok: true, stopped: true };
    const yieldF = crude ? 0.5 : 1;
    const killed = p.pop * 0.35 * yieldF;
    p.pop = Math.max(0.05, p.pop - killed); p.dmg.nuke = 0.95 * yieldF; p.dmg.raw = Math.max(p.dmg.raw, 0.95 * yieldF); p.dmg.fact = Math.max(p.dmg.fact, 0.95 * yieldF);
    T.dead += killed * 1e6; T.div *= 0.85;
    S.fallout = Math.min(1, S.fallout + 0.25);
    S.c.forEach(function (o) { if (o.alive) o.approval -= 4; });
    // the answer, if the target can give one
    // an answer is never itself answered here: the next exchange is a day's decision
    if (!answer && T.nukes > 0 && T.human == null && rnd(S) < 0.85) {
      const tg = biggestCity(S, c.id);
      if (tg != null) nuke(S, T, c.id, tg, true);
    }
    return { ok: true, stopped: false };
  }
  function worldReacts(S, c, what) {
    S.c.forEach(function (o) {
      if (o.id === c.id || !o.alive) return;
      rel(S, o.id, c.id, what === "nuke" ? -80 : -25);
      if (o.freedom > 60 && o.sanctions.indexOf(c.id) < 0 && o.human == null) { o.sanctions.push(c.id); logEv(S, o.id, "sanction", { t: c.id }); }
      o.allies = o.allies.filter(function (x) { return x !== c.id; });
      c.allies = c.allies.filter(function (x) { return x !== o.id; });
    });
  }
  /* A plot found out: the victim's friends turn on you, everybody else
     trusts you less, the country hears it on Holler. If you were already
     the world's problem, the world may decide to deal with you. */
  function plotFound(S, c, T) {
    rel(S, c.id, T.id, -70);
    c.heat.plot += 40; c.scandal += 8;
    S.c.forEach(function (o) {
      if (o.id === c.id || o.id === T.id || !o.alive) return;
      const friend = S.rel[o.id][T.id] > 30 || o.allies.indexOf(T.id) >= 0;
      rel(S, o.id, c.id, friend ? -45 : -15);
      if (friend) { o.allies = o.allies.filter(function (x) { return x !== c.id; }); c.allies = c.allies.filter(function (x) { return x !== o.id; }); }
      if (friend && o.human == null && o.freedom > 50 && o.sanctions.indexOf(c.id) < 0) { o.sanctions.push(c.id); logEv(S, o.id, "sanction", { t: c.id }); }
    });
    if (T.human == null && rnd(S) < 0.5) startWar(S, T.id, c.id, "plot");
    // the gang-up: the countries that hate you most, together
    let sum = 0, n = 0; S.c.forEach(function (o) { if (o.id !== c.id && o.alive) { sum += S.rel[o.id][c.id]; n++; } });
    if (n && sum / n < -30) {
      const foes = S.c.filter(function (o) { return o.alive && o.id !== c.id && o.human == null && S.rel[o.id][c.id] < -50 && reach(S, o.id, c.id) > 0; }).slice(0, 3);
      if (foes.length >= 2) { foes.forEach(function (o) { if (o.war.indexOf(c.id) < 0) startWar(S, o.id, c.id, "coalition"); }); logEv(S, c.id, "coalition", { n: foes.length }); }
    }
  }
  /* A bailout: the lender borrows it on its own bond market, the borrower
     swaps market debt for a cheap official loan, and the strings are real. */
  // what one government can put up for another: what the other needs, or what its own lenders would let it
  function loanSize(L, B) { const v = Math.min(B.gdp * 0.12, L.gdp * 0.02); return v >= 10 ? Math.round(v) : +v.toFixed(v >= 1 ? 1 : 2); }
  function bailout(S, L, B, amt, strings) {
    L.debt += amt;
    B.debt = Math.max(0, B.debt - amt);
    B.loans.push({ from: L.id, amt: amt, rate: 2, day: S.day, strings: strings || "none" });
    B.patron = L.id;
    if (B.crisis) B.crisis = 0;
    B.yld = Math.max(1, B.yld - 2);
    rel(S, L.id, B.id, 25);
    if (strings === "alliance" || strings === "bases") {
      if (L.allies.indexOf(B.id) < 0) L.allies.push(B.id);
      if (B.allies.indexOf(L.id) < 0) B.allies.push(L.id);
    }
    if (strings === "bases") { (L.bases || (L.bases = [])).push(B.id); B.approval -= 3; B.heat.pride = Math.max(0, B.heat.pride - 5); }
    if (strings === "trade") {
      if (L.deals.indexOf(B.id) < 0) L.deals.push(B.id);
      if (B.deals.indexOf(L.id) < 0) B.deals.push(L.id);
      delete B.tariffs[L.id];
    }
    logEv(S, L.id, "bailout", { t: B.id, amt: +(+amt).toFixed(2), strings: strings || "none" });
    return { ok: true };
  }
  function biggestCity(S, cid) {
    let best = null; for (const k of idx(S).ctl[cid] || []) { const p = S.p[k]; if (p.dmg.nuke < 0.5 && (!best || p.pop > best.pop)) best = p; }
    return best ? best.id : null;
  }

  // =========================================================== people
  /* Every president has five people, and every order runs through one of
     them. They can refuse. They remember. They leak, quit and turn. */
  function obey(S, c, role, weight) {
    const m = c.cab[role];
    let p = m.loyalty / 100 * 0.75 + 0.35 - weight;
    if (role === "general") p += (m.hawk - 0.5) * 0.4 * (weight > 0.2 ? 1 : 0);
    if (c.approval < 30) p -= 0.1;
    const yes = rnd(S) < clamp(p, 0.05, 0.99);
    if (!yes) { m.loyalty -= 4; logEv(S, c.id, "refused", { role: role }); }
    else if (weight > 0.3) m.loyalty -= weight * 6 * (1 - m.hawk);
    return yes;
  }
  function peopleDay(S, c) {
    ROLES.forEach(function (role) {
      const m = c.cab[role];
      let target = 45 + (c.approval - 50) * 0.5 + m.mood;
      if (role === "general") target += (c.budget.military - 2.2) * 6 + (c.war.length ? (m.hawk - 0.4) * 15 : 0) - Math.max(0, c.armyPower - 40) * 0.35;
      if (role === "security") target += (c.budget.security - 1.4) * 6;
      if (role === "treasury") target -= Math.max(0, c.yld - Math.max(6, c.yldHab)) * 3 + (c.crisis ? 15 : 0);
      if (role === "bank") target -= (c.rateHold > 0 ? 18 : 0) + c.print * 3 * c.cbIndep;
      if (role === "trade") target -= c.sanctions.length * 2;
      m.loyalty += (clamp(target, 0, 100) - m.loyalty) * 0.006;
      m.loyalty = clamp(fin(m.loyalty, 50), 0, 100);
      m.mood *= 0.995;
      // a leak: the scandal is real, the timing is his
      if (m.loyalty < 30 && rnd(S) < 0.0025 * (30 - m.loyalty) / 30) {
        c.scandal += 3 + rnd(S) * 5; logEv(S, c.id, "leak", { role: role, name: m.name });
      }
      // he quits
      if (m.loyalty < 12 && rnd(S) < 0.01) {
        logEv(S, c.id, "resigned", { role: role, name: m.name });
        c.scandal += 2; c.cab[role] = newMinister(S, role, c); c.cab[role].loyalty = 50;
      }
    });
    // the Security Chief who wants your chair sends a man through the door
    const sc = c.cab.security;
    if (sc.loyalty < 18 && sc.ambition > 0.55 && rnd(S) < 0.0015) {
      if (c.human != null && !c.out) {
        if (!c.matters.some(function (m) { return m.kind === "traitor"; })) addMatter(S, c, "traitor", "security", { name: sc.name }, [
          { label: "Sign it", act: { type: "resign" } },
          { label: "Refuse", act: { type: "defy" }, fatal: 1 },
        ], 2, true);
      } else if (rnd(S) < 0.4 - c.budget.security * 0.05) fall(S, c, c.leader.original ? "ousted" : "assassinated");
    }
  }

  // ============================================================ matters
  /* What reaches a human president's desk. A matter names who brings it,
     the facts it is about, and the decisions on offer: each decision is an
     action, so answering one is applying it. Only humans get matters; AI
     presidents decide the same questions in ai.js through the same apply. */
  function addMatter(S, c, kind, from, data, opts, days, critical) {
    if (c.human == null || c.out) return null;
    const m = { id: S.nextId++, kind: kind, from: from, data: data || {}, opts: opts, day: S.day, expires: S.day + (days || 30), critical: !!critical };
    c.matters.push(m);
    if (c.matters.length > 12) { const i = c.matters.findIndex(function (x) { return !x.critical; }); c.matters.splice(Math.max(0, i), 1); }
    return m;
  }
  /* ASK: a matter that waits its turn. A man can only be asked so much: one
     new thing every few days, four on the desk at most, and never the same
     question twice inside its own gap. A part that gets null asks again
     another day; what cannot wait (o.critical) always gets through.
       o  { gap, pri (2: ahead of the ordinary), critical, lapse (the answer
            that silence gives) } */
  function ask(S, c, kind, from, data, opts, days, o) {
    o = o || {};
    if (c.human == null || c.out) return null;
    const memo = c.memo, k = "m_" + kind;
    if (c.matters.some(function (m) { return m.kind === kind; })) return null;
    if (o.gap && memo[k] != null && S.day - memo[k] < o.gap) return null;
    if (!o.critical) {
      if (memo.asked != null && S.day - memo.asked < (o.pri >= 2 ? 2 : 6)) return null;
      if (c.matters.filter(function (m) { return !m.critical; }).length >= (o.pri >= 2 ? 5 : 3)) return null;
      memo.asked = S.day;
    }
    memo[k] = S.day;
    const m = addMatter(S, c, kind, from, data, opts, days, o.critical);
    if (m && o.lapse != null) m.lapse = o.lapse;
    return m;
  }
  function topImport(S, c, from) {
    let best = "steel", bv = -1;
    for (let g = 0; g < NG; g++) { const v = S.flow ? S.flow[g][c.id][from] * S.P[g] : 0; if (v > bv) { bv = v; best = GOODS[g].id; } }
    return best;
  }
  // how far one province is from the nearest one somebody holds, km
  function kmFrom(S, by, pk) {
    const M = geo(S), g = M.provs[pk], E = earthData(), st = E.step * 111;
    const kx = Math.cos((E.latN - g.ly * E.step) * Math.PI / 180); let b = 1e9;
    for (const k of idx(S).ctl[by] || []) { const q = M.provs[k], dx = (q.lx - g.lx) * kx, dy = q.ly - g.ly, d = dx * dx + dy * dy; if (d < b) b = d; }
    return Math.sqrt(b) * st;
  }
  // what is worth bombing in e, for by: the wells and the works that are worth most, and that his planes can come back from
  function bestTarget(S, e, by) {
    let best = null, bv = 0;
    const far = by == null || blueWater(S, S.c[by]);
    for (const pk of idx(S).ctl[e] || []) {
      if (!far && kmFrom(S, by, pk) > 1600) continue;
      const p = S.p[pk];
      let raw = 0; for (const k in p.fac) raw += p.fac[k] * S.yield[GI[k]] * S.P[GI[k]];
      raw *= 1 - p.dmg.raw;
      let fac = 0; for (const k in p.fact) fac += p.fact[k] * S.P[GI[k]] * 0.3;
      fac *= 1 - p.dmg.fact;
      if (raw > bv) { bv = raw; best = { p: p.id, what: "oil" }; }
      if (fac > bv) { bv = fac; best = { p: p.id, what: "factories" }; }
    }
    return best;
  }
  // ============================================================ actions
  /* apply(S, a) is the ONLY way the world changes. a.c is the country
     acting. Humans' actions come through the network with a.c set by the
     host from the seat; AI presidents call it directly. */
  function rel(S, a, b, d) {
    if (a === b) return;
    // two decimals: a world of two hundred countries is forty thousand of these on the wire
    const v = Math.round(clamp(S.rel[a][b] + d, -100, 100) * 100) / 100;
    S.rel[a][b] = S.rel[b][a] = v;
  }
  function apply(S, a) {
    if (!a || typeof a.type !== "string") return { ok: false, why: "bad" };
    const c = S.c[a.c | 0];
    if (!c || !c.alive) return { ok: false, why: "nobody" };
    if (c.human != null && c.out && a.type !== "seat") return { ok: false, why: "out" };
    const T = a.t != null ? S.c[a.t | 0] : null;
    if (a.t != null && (!T || T.id === c.id)) return { ok: false, why: "target" };
    if (ACTS[a.type]) return ACTS[a.type](S, c, T, a, apply) || { ok: true };
    switch (a.type) {
      case "noop": return { ok: true };
      case "rate": {
        const v = clamp(+a.v || 0, 0, 40);
        if (!a.free) {
          // overruling the bank: he may not take it, the market notices
          if (!obey(S, c, "bank", 0.25)) return { ok: false, why: "refused", role: "bank" };
          c.rateHold = 180; c.yld += 0.4; c.cbIndep = Math.max(0, c.cbIndep - 0.08);
        }
        c.rate = v; return { ok: true };
      }
      case "tariff": {
        if (!T) return { ok: false, why: "target" };
        const g = a.good === "all" || GI[a.good] != null ? a.good : null;
        if (!g) return { ok: false, why: "good" };
        const v = clamp(+a.v || 0, 0, 2);
        const tt = c.tariffs[T.id] || (c.tariffs[T.id] = {});
        const was = tt[g] || 0;
        if (g === "all") { for (const k in tt) delete tt[k]; }
        tt[g] = v;
        if (!Object.keys(tt).some(function (k) { return tt[k] > 0; })) delete c.tariffs[T.id];
        rel(S, c.id, T.id, -(v - was) * 30);
        if (v > was) { c.deals = c.deals.filter(function (x) { return x !== T.id; }); T.deals = T.deals.filter(function (x) { return x !== c.id; }); }
        logEv(S, c.id, "tariff", { t: T.id, good: g, v: v });
        return { ok: true };
      }
      case "sanction": {
        if (!T) return { ok: false, why: "target" };
        const on = a.on !== 0 && a.on !== false;
        const i = c.sanctions.indexOf(T.id);
        if (on && i < 0) { c.sanctions.push(T.id); rel(S, c.id, T.id, -30); c.deals = c.deals.filter(function (x) { return x !== T.id; }); T.deals = T.deals.filter(function (x) { return x !== c.id; }); logEv(S, c.id, "sanction", { t: T.id }); }
        if (!on && i >= 0) { c.sanctions.splice(i, 1); rel(S, c.id, T.id, 10); logEv(S, c.id, "unsanction", { t: T.id }); }
        return { ok: true };
      }
      case "embargo": {
        if (!T) return { ok: false, why: "target" };
        const list = c.embargo[T.id] || (c.embargo[T.id] = []);
        const g = a.good;
        if (GI[g] == null && g !== "all") return { ok: false, why: "good" };
        const i = list.indexOf(g);
        if (a.on === 0) { if (i >= 0) list.splice(i, 1); if (!list.length) delete c.embargo[T.id]; }
        else if (i < 0) { list.push(g); rel(S, c.id, T.id, -15); logEv(S, c.id, "embargo", { t: T.id, good: g }); }
        return { ok: true };
      }
      case "deal": case "alliance": case "peace": {
        if (!T) return { ok: false, why: "target" };
        const kind = a.type;
        if (kind === "deal" && c.deals.indexOf(T.id) >= 0) return { ok: false, why: "have" };
        if (kind === "alliance" && c.allies.indexOf(T.id) >= 0) return { ok: false, why: "have" };
        if (kind === "peace" && c.war.indexOf(T.id) < 0) return { ok: false, why: "nowar" };
        if (kind !== "peace" && c.war.indexOf(T.id) >= 0) return { ok: false, why: "war" };
        // a human on the other end decides; an AI answers now
        if (T.human != null && !T.out) {
          addMatter(S, T, "offer", kind === "deal" ? "trade" : kind === "peace" ? "general" : "security", { kind: kind, t: c.id, terms: a.terms || "white" }, [
            { label: "Accept", act: { type: "accept", t: c.id, kind: kind, terms: a.terms || "white" } },
            { label: "Refuse", act: { type: "refuseOffer", t: c.id, kind: kind } },
          ], 20);
          logEv(S, c.id, "offered", { t: T.id, kind: kind });
          return { ok: true, pending: true };
        }
        const yes = CBZ.presWorld.ai && CBZ.presWorld.ai.accepts ? CBZ.presWorld.ai.accepts(S, T, c, kind, a.terms) : S.rel[T.id][c.id] > 20;
        if (!yes) { logEv(S, T.id, "refusedOffer", { t: c.id, kind: kind }); rel(S, c.id, T.id, -3); return { ok: false, why: "no" }; }
        return accept(S, T, c, kind, a.terms);
      }
      case "accept": {
        if (!T) return { ok: false, why: "target" };
        return accept(S, c, T, a.kind, a.terms, a.m);
      }
      case "refuseOffer": { if (T) { rel(S, c.id, T.id, -5); logEv(S, c.id, "refusedOffer", { t: T.id, kind: a.kind }); } return { ok: true }; }
      case "leaveAlliance": {
        if (!T) return { ok: false, why: "target" };
        c.allies = c.allies.filter(function (x) { return x !== T.id; }); T.allies = T.allies.filter(function (x) { return x !== c.id; });
        rel(S, c.id, T.id, -25); logEv(S, c.id, "abandon", { t: T.id });
        return { ok: true };
      }
      case "war": {
        if (!T) return { ok: false, why: "target" };
        if (c.war.indexOf(T.id) >= 0) { c.posture[T.id] = "attack"; return { ok: true }; }
        // your puppet is annexed, not invaded; a puppet does not choose its own wars
        if (T.lord === c.id) return { ok: false, why: "yours" };
        if (c.lord >= 0 && (c.lord === T.id || S.c[c.lord].war.indexOf(T.id) < 0)) return { ok: false, why: "puppet" };
        if (!obey(S, c, "general", c.allies.indexOf(T.id) >= 0 ? 0.45 : 0.12)) return { ok: false, why: "refused", role: "general" };
        startWar(S, c.id, T.id, "declared");
        c.posture[T.id] = "attack";
        return { ok: true };
      }
      case "posture": {
        if (!T || c.war.indexOf(T.id) < 0) return { ok: false, why: "nowar" };
        c.posture[T.id] = a.v === "attack" ? "attack" : "hold"; return { ok: true };
      }
      case "strike": {
        if (!T) return { ok: false, why: "target" };
        const p = S.p[a.p | 0];
        if (!p || p.ctl !== T.id) return { ok: false, why: "where" };
        if (c.war.indexOf(T.id) < 0 && !obey(S, c, "general", 0.15)) return { ok: false, why: "refused", role: "general" };
        return airStrike(S, c, T.id, p.id, a.what || "oil");
      }
      case "nuke": {
        if (!T) return { ok: false, why: "target" };
        const p = S.p[a.p != null ? a.p | 0 : biggestCity(S, T.id)];
        if (!p || p.ctl !== T.id) return { ok: false, why: "where" };
        if (!obey(S, c, "general", 0.42)) return { ok: false, why: "refused", role: "general" };
        return nuke(S, c, T.id, p.id);
      }
      case "assassinate": {
        if (!T) return { ok: false, why: "target" };
        // the leaders the world opened with are real people: nobody here plots to kill one
        if (T.leader.original && T.human == null) return { ok: false, why: "no" };
        if (!obey(S, c, "security", 0.3)) return { ok: false, why: "refused", role: "security" };
        const mine = c.budget.security * c.gdp, theirs = T.budget.security * T.gdp;
        const p = clamp(0.12 + 0.55 * mine / (mine + theirs * 1.6), 0.05, 0.7);
        // A HUMAN TARGET IS NOT A ROLL: the men come for him in his own
        // building (city/president_storm.js) and the fight answers ("storm").
        // A page with no building lets the clock run out, and he falls.
        if (T.human != null && !T.out) {
          if (!T.matters.some(function (m) { return m.kind === "hit"; })) addMatter(S, T, "hit", "security", { by: c.id }, [{ label: "Run", act: { type: "noop" } }], 4, true);
          logEv(S, c.id, "sent", { t: T.id });
          return { ok: true, sent: true };
        }
        const hit = rnd(S) < p;
        const caught = rnd(S) < (hit ? 0.35 : 0.65);
        logEv(S, c.id, hit ? "killed" : "plotFailed", { t: T.id, name: T.leader.name, caught: caught });
        if (caught) plotFound(S, c, T);
        if (hit) fall(S, T, "assassinated");
        return { ok: true, hit: hit, caught: caught };
      }
      case "nukeProgram": {
        if (c.nukeProg > 0) return { ok: false, why: "have" };
        c.nukeProg = 1; logEv(S, c.id, "program", {});
        S.c.forEach(function (o) { if (o.id !== c.id && o.freedom > 60) rel(S, o.id, c.id, -20); });
        return { ok: true };
      }
      case "freePress": {
        c.freedom = Math.min(100, c.freedom + 8); c.law.security = Math.max(0, +(c.law.security - 0.3).toFixed(2)); c.cab.security.mood -= 4;
        S.c.forEach(function (o) { if (o.id !== c.id && o.freedom > 65) rel(S, o.id, c.id, 5); });
        logEv(S, c.id, "freePress", {});
        return { ok: true };
      }
      case "restoreElections": {
        if (c.elections) return { ok: false, why: "have" };
        c.elections = true; c.regime = "hybrid"; c.nextElection = S.day + 365; c.freedom = Math.min(100, c.freedom + 20); c.anger = Math.max(0, c.anger - 15);
        S.c.forEach(function (o) { if (o.id !== c.id && o.freedom > 60) rel(S, o.id, c.id, 15); });
        logEv(S, c.id, "restored", {});
        return { ok: true };
      }
      case "martial": {
        const on = a.on !== 0 && a.on !== false;
        if (on && !c.martial) {
          if (!obey(S, c, "general", 0.2)) return { ok: false, why: "refused", role: "general" };
          c.martial = 1; c.unrest = Math.min(c.unrest, 30); c.freedom = Math.max(0, c.freedom - 20); c.armyPower += 30; c.anger += 15;
          c.heat.crackdown += 25; c.cab.general.mood += 6; hook("contest", S, c, "martial", {});
          S.c.forEach(function (o) { if (o.id !== c.id && o.freedom > 60) rel(S, o.id, c.id, -20); });
          logEv(S, c.id, "martial", { on: 1 });
        } else if (!on && c.martial) {
          c.martial = 0; c.cab.general.mood -= 6; c.freedom = Math.min(100, c.freedom + 5);
          logEv(S, c.id, "martial", { on: 0 });
        }
        return { ok: true };
      }
      case "print": {
        const v = clamp(+a.v || 0, 0, 25);
        const was = c.print;
        c.print = +v.toFixed(1);
        if (v > was) { c.cab.bank.loyalty -= (v - was) * 2 * c.cbIndep; c.cab.treasury.mood -= (v - was); }
        logEv(S, c.id, "print", { v: c.print });
        return { ok: true };
      }
      case "post": {
        // a post IS the act (Holler): what it does depends on the moment
        const H = c.heat, v = a.v;
        const credible = c.approval > 35 && H.scandal < 20;
        if (v === "calm") { if (credible) { H.prices *= 0.7; H.war *= 0.8; c.unrest = Math.max(0, c.unrest - 3); } else H.scandal += 2; }
        else if (v === "blame") { if (!T) return { ok: false, why: "target" }; H.prices *= 0.6; H.pride += 4; rel(S, c.id, T.id, -12); }
        else if (v === "threaten") { if (!T) return { ok: false, why: "target" }; rel(S, c.id, T.id, -20); c.rally += 3; H.pride += 5; S.fear += 0.01; }
        else if (v === "promise") { if (!API.pledge || !API.pledge(S, c, "prices", 120)) return { ok: false, why: "have" }; c.approval += 3; }
        else if (v === "deny") {
          if (rnd(S) < 0.3 + c.budget.security * 0.08) { H.scandal *= 0.5; H.plot *= 0.6; c.scandal *= 0.7; }
          else { H.scandal *= 1.3; H.plot *= 1.3; H.scandal += 3; }
        }
        else if (v === "enemies") { c.freedom = Math.max(0, c.freedom - 3); H.crackdown += 5; c.approval += 1; S.c.forEach(function (o) { if (o.id !== c.id && o.freedom > 60) rel(S, o.id, c.id, -5); }); }
        else if (v === "victory") { if (c.gained > c.lost) H.pride += 6; else { H.scandal += 5; c.scandal += 2; } }
        else return { ok: false, why: "verb" };
        logEv(S, c.id, "post", { v: v, t: T ? T.id : null });
        return { ok: true };
      }
      case "bailout": {
        // lend a government money, with strings; it comes off your own bonds
        if (!T) return { ok: false, why: "target" };
        const amt = +clamp(+a.amt || loanSize(c, T), T.gdp * 0.01, Math.max(c.gdp, T.gdp) * 0.6).toFixed(2);
        const strings = a.strings === "alliance" || a.strings === "bases" || a.strings === "trade" ? a.strings : "none";
        if (T.human != null && !T.out) {
          addMatter(S, T, "bailoutOffer", "leader:" + c.id, { t: c.id, amt: amt, strings: strings }, [
            { label: "Take the money", act: { type: "acceptBailout", t: c.id, amt: amt, strings: strings } },
            { label: "Refuse", act: { type: "refuseOffer", t: c.id, kind: "bailout" } },
          ], 20);
          logEv(S, c.id, "offered", { t: T.id, kind: "bailout" });
          return { ok: true, pending: true };
        }
        const yes = CBZ.presWorld.ai && CBZ.presWorld.ai.takesBailout ? CBZ.presWorld.ai.takesBailout(S, T, c, amt, strings) : (T.yld > 7 || T.crisis > 0);
        if (!yes) { logEv(S, T.id, "refusedOffer", { t: c.id, kind: "bailout" }); return { ok: false, why: "no" }; }
        return bailout(S, c, T, amt, strings);
      }
      case "acceptBailout": {
        if (!T) return { ok: false, why: "target" };
        return bailout(S, T, c, clamp(+a.amt || 0, 1, Math.max(c.gdp, T.gdp) * 0.6), a.strings);
      }
      case "defaultLoan": {
        // walk away from what you owe a government (or every government)
        const from = a.t != null ? a.t | 0 : -1;
        let n = 0;
        c.loans = c.loans.filter(function (l) {
          if (from >= 0 && l.from !== from) return true;
          n += l.amt; const L = S.c[l.from];
          if (L) { rel(S, c.id, L.id, -55); L.approval -= Math.min(6, l.amt / Math.max(1, L.gdp) * 200); L.allies = L.allies.filter(function (x) { return x !== c.id; }); c.allies = c.allies.filter(function (x) { return x !== L.id; }); logEv(S, c.id, "betrayed", { t: L.id, amt: Math.round(l.amt) }); }
          return false;
        });
        if (c.patron === from || from < 0) c.patron = -1;
        if (!n) return { ok: false, why: "none" };
        c.yld += 1.5;
        return { ok: true };
      }
      /* CONQUEST. Annex a puppet (the whole country is yours), let it go, ask
         an enemy to give up (it says yes when it is beaten), or give up. */
      case "annex": {
        if (!T) return { ok: false, why: "target" };
        if (T.lord !== c.id) return { ok: false, why: "notyours" };
        annex(S, c, T);
        return { ok: true };
      }
      case "release": {
        if (!T || T.lord !== c.id) return { ok: false, why: "notyours" };
        freePuppet(S, T, "released"); rel(S, c.id, T.id, 60);
        S.c.forEach(function (o) { if (o.alive && o.id !== c.id && o.id !== T.id) rel(S, o.id, c.id, 4); });
        return { ok: true };
      }
      case "surrender": {
        if (!T || c.war.indexOf(T.id) < 0) return { ok: false, why: "nowar" };
        if (T.human != null && !T.out) {
          if (!T.matters.some(function (m) { return m.kind === "demand" && m.data.t === c.id; })) addMatter(S, T, "demand", "leader:" + c.id, { t: c.id }, [
            { label: "Surrender", act: { type: "yield", t: c.id } },
            { label: "Fight on", act: { type: "noop" } },
          ], 10);
          logEv(S, c.id, "offered", { t: T.id, kind: "surrender" });
          return { ok: true, pending: true };
        }
        const AI = CBZ.presWorld.ai;
        if (!(AI && AI.yields && AI.yields(S, T, c))) { logEv(S, T.id, "refusedOffer", { t: c.id, kind: "surrender" }); rel(S, c.id, T.id, -3); return { ok: false, why: "no" }; }
        capitulate(S, T, c.id);
        return { ok: true };
      }
      case "yield": {
        if (!T || c.war.indexOf(T.id) < 0) return { ok: false, why: "nowar" };
        capitulate(S, c, T.id);
        return { ok: true };
      }
      case "fire": {
        const role = a.role;
        if (!c.cab[role]) return { ok: false, why: "role" };
        const was = c.cab[role];
        logEv(S, c.id, "fired", { role: role, name: was.name });
        c.cab[role] = newMinister(S, role, c); c.cab[role].loyalty = 62;
        ROLES.forEach(function (r) { if (r !== role) c.cab[r].mood -= 1.5; });
        if (role === "general") c.equip *= 0.95;
        if (role === "bank") { hook("contest", S, c, "bankFired", { name: was.name }); c.cbIndep = Math.max(0, c.cbIndep - 0.35); c.yld += 1.5; c.cab.bank.loyalty = 85; logEv(S, c.id, "bankFired", {}); }
        // a fired general with ambition and friends in the army
        if (role === "general" && was.ambition > 0.75 && was.loyalty < 20 && rnd(S) < 0.25) {
          c.cab.general.loyalty = 15; c.cab.general.ambition = was.ambition; coupAttempt(S, c);
        }
        return { ok: true };
      }
      case "default": { if (c.defaulted > 0) return { ok: false, why: "have" }; doDefault(S, c, "chose"); return { ok: true }; }
      case "answer": {
        const m = c.matters.find(function (x) { return x.id === a.m; });
        if (!m) return { ok: false, why: "gone" };
        const o = m.opts[a.o | 0];
        if (!o) return { ok: false, why: "opt" };
        c.matters = c.matters.filter(function (x) { return x !== m; });
        const act = JSON.parse(JSON.stringify(o.act)); act.c = c.id;
        if (m.kind === "bill") { c.matters.push(m); }
        const res = apply(S, act);
        // following his advice (the first answer) or not
        const who = c.cab[m.from];
        if (who) who.loyalty += (a.o | 0) === 0 ? 1.5 : -1;
        return res;
      }
      case "backDown": {
        // an ultimatum met: lift what you put on them
        if (!T) return { ok: false, why: "target" };
        delete c.tariffs[T.id]; delete c.embargo[T.id];
        c.sanctions = c.sanctions.filter(function (x) { return x !== T.id; });
        rel(S, c.id, T.id, 25); c.heat.pride = Math.max(0, c.heat.pride - 6); c.approval -= 2;
        logEv(S, c.id, "backedDown", { t: T.id });
        return { ok: true };
      }
      case "resign": { fall(S, c, "resigned"); return { ok: true }; }
      /* THE FIGHT DECIDED IT. In the real building (city/president_storm.js)
         a coup or an attempt on a human president's life is people with
         guns, and who walks out is what happened, not a roll: the page that
         saw it sends this. In a room it travels through the host like every
         other action, so every machine's world agrees. */
      // the men are in the building: the matter waits for the fight, not the clock
      case "stormBegin": {
        const m = c.matters.find(function (x) { return x.id === a.m; });
        if (!m) return { ok: false, why: "gone" };
        m.expires = S.day + 90;
        return { ok: true };
      }
      case "storm": {
        const m = a.m != null ? c.matters.find(function (x) { return x.id === a.m; }) : null;
        if (m) c.matters = c.matters.filter(function (x) { return x !== m; });
        if (c.out) return { ok: false, why: "out" };
        if (a.won) {
          const kind = m ? m.kind : "coup";
          if (kind === "coup") { logEv(S, c.id, "coupFailed", { name: c.cab.general.name }); c.cab.general = newMinister(S, "general", c); c.freedom -= 3; c.rally += 6; }
          else if (kind === "traitor") { logEv(S, c.id, "plotFoiled", { name: c.cab.security.name }); c.cab.security = newMinister(S, "security", c); c.rally += 4; }
          else { logEv(S, c.id, "survived", { by: m && m.data ? m.data.by : -1 }); c.rally += 8; if (m && m.data && m.data.by >= 0) plotFound(S, S.c[m.data.by], c); }
          return { ok: true, survived: true };
        }
        fall(S, c, a.why || (m && m.kind === "coup" ? "coup" : "assassinated"));
        return { ok: true, survived: false };
      }
      case "arrest": {
        // the coup at your door: your security against his soldiers
        const gen = c.cab.general;
        const p = clamp(0.3 + c.budget.security * 0.08 + c.cab.security.loyalty / 200 - gen.ambition * 0.2, 0.05, 0.9);
        if (rnd(S) < p) { logEv(S, c.id, "coupFailed", { name: gen.name }); c.cab.general = newMinister(S, "general", c); c.freedom -= 3; return { ok: true, survived: true }; }
        fall(S, c, "coup"); return { ok: true, survived: false };
      }
      case "defy": {
        const sc = c.cab.security;
        const p = clamp(0.25 + c.cab.general.loyalty / 160 + c.budget.security * 0.03, 0.05, 0.85);
        if (rnd(S) < p) { logEv(S, c.id, "plotFoiled", { name: sc.name }); c.cab.security = newMinister(S, "security", c); return { ok: true, survived: true }; }
        fall(S, c, "assassinated"); return { ok: true, survived: false };
      }
      case "seat": {
        // a human takes (or leaves) a country
        c.human = a.who == null ? null : String(a.who);
        // a president who takes office at the start gets at least a first
        // term's worth of runway before his first vote
        if (c.human != null && S.day < 30 && c.elections) c.nextElection = Math.max(c.nextElection, 540 + (c.id * 37) % 300);
        return { ok: true };
      }
      default: return { ok: false, why: "unknown" };
    }
  }
  function accept(S, X, Y, kind, terms, m) {
    // X accepts Y's offer
    if (kind === "deal") {
      if (X.deals.indexOf(Y.id) < 0) X.deals.push(Y.id);
      if (Y.deals.indexOf(X.id) < 0) Y.deals.push(X.id);
      delete X.tariffs[Y.id]; delete Y.tariffs[X.id];
      rel(S, X.id, Y.id, 12); logEv(S, X.id, "deal", { t: Y.id });
    } else if (kind === "alliance") {
      if (X.allies.indexOf(Y.id) < 0) X.allies.push(Y.id);
      if (Y.allies.indexOf(X.id) < 0) Y.allies.push(X.id);
      rel(S, X.id, Y.id, 15); logEv(S, X.id, "allied", { t: Y.id });
    } else if (kind === "peace") {
      makePeace(S, X.id, Y.id, terms === "status" || terms === "truce" ? terms : "white", m);
    }
    return { ok: true };
  }

  // ============================================================ the day
  function logEv(S, c, k, d) {
    const e = { d: S.day, c: c, k: k, n: (S.evN = (S.evN || 0) + 1) };
    for (const key in d) e[key] = d[key];
    S.log.push(e);
    if (S.log.length > 400) S.log.splice(0, S.log.length - 400);
  }
  function checkOver(S) {
    if (S.over) return;
    const humans = S.c.filter(function (c) { return c.human != null; });
    if (!humans.length) return;
    const inOffice = humans.filter(function (c) { return !c.out && c.alive; });
    if (!inOffice.length) { S.over = { day: S.day, winner: null, why: "all out" }; return; }
    // THE WIN IS THE MAP: every other member of the scenario annexed, or
    // ruled from your capital as your puppet
    for (const h of inOffice) {
      if (!S.c.some(function (o) { return o.alive && o.id !== h.id && o.lord !== h.id; })) { S.over = { day: S.day, winner: h.id, why: "conquest" }; return; }
    }
  }

  function step(S, actions) {
    if (S.over && S.over.final) return S;
    const res = [];
    if (actions) for (const a of actions) res.push(apply(S, a));
    // the market first: the day's trade flows are a scratch rebuilt here (a
    // snapshot never carries them), and the AI reads them
    hook("morning", S);
    marketDay(S);
    // AI presidents act through the same apply()
    const AI = CBZ.presWorld.ai;
    if (AI) for (const c of S.c) if (c.alive && (c.human == null || c.out) && (S.day + c.id) % 7 === 0) AI.turn(S, c, apply);
    for (const c of S.c) if (c.alive) economyDay(S, c);
    hook("war", S);
    puppetsDay(S);
    hook("day", S);
    for (const c of S.c) if (c.alive) { peopleDay(S, c); hook("country", S, c); }
    if (S.day % 7 === 0) {
      GOODS.forEach(function (g, i) { const h = S.PHist[i]; h.push(+S.P[i].toPrecision(5)); if (h.length > 104) h.shift(); });
      // two years of weekly readings per country, for the papers' sparklines
      for (const c of S.c) {
        if (!c.alive) continue;
        const H = c.hist || (c.hist = { y: [], a: [], i: [], g: [], u: [] });
        H.y.push(+c.yld.toFixed(2)); H.a.push(+c.approval.toFixed(1)); H.i.push(+c.infl.toFixed(2)); H.g.push(Math.round(c.gdp)); H.u.push(+c.u.toFixed(2));
        for (const k in H) if (H[k].length > 104) H[k].shift();
      }
    }
    // every part hears what happened today (and what that set off), once
    for (let guard = 0; guard < 6 && (S.heard || 0) < (S.evN || 0); guard++) {
      const from = S.heard || 0; S.heard = S.evN;
      for (const e of S.log.filter(function (x) { return x.n > from; })) hook("heard", S, e);
    }
    S.day++;
    S._res = res;
    return S;
  }

  // ============================================================== views
  function date(day) {
    const st = nationsData().START;
    const d0 = Date.UTC(st.y, st.m - 1, st.d) + day * 86400000;
    const dt = new Date(d0);
    const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate(), text: dt.getUTCDate() + " " + M[dt.getUTCMonth()] + " " + dt.getUTCFullYear() };
  }
  function tradeFlow(S, from, to, good) { return S.flow ? S.flow[GI[good]][to][from] : 0; }
  function worldPrice(S, good) { return S.P[GI[good]] * (1 + ((good === "oil" || good === "gas" || good === "fuel" || good === "grain" || good === "food") ? S.fear : S.fear * 0.3)); }
  function front(S, cid) {
    const out = [];
    for (const p of S.p) {
      if (p.prog > 0 && p.by >= 0) out.push({ p: p.id, by: p.by, prog: p.prog });
    }
    return out;
  }
  function view(S, cid) {
    const c = S.c[cid];
    return {
      c: c, debtGdp: debtRatio(c) * 100, deficitGdp: c.deficit / Math.max(0.02, c.gdp) * 100, spendPct: spendPct(c), admin: ADMIN,
      vote: API.voteShare ? API.voteShare(S, c) : c.approval, strength: strength(c), occupied: occupiedShare(S, c),
    };
  }
  function clone(S) { return JSON.parse(JSON.stringify(S)); }
  function checksum(S) {
    let h = 2166136261 >>> 0;
    const s = JSON.stringify([S.day, S.rng, S.P, S.c.map(function (c) { return [c.gdp, c.approval, c.debt, c.div]; }), S.p.map(function (p) { return p.ctl; })]);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }

  // what a decision comes back as, and when: every part files its own echoes here (shocks.js reads them out)
  function later(S, c, days, k, d) {
    const e = Object.assign({ c: c.id, k: k, day: S.day, due: S.day + Math.round(days) }, d || {});
    (S.echo || (S.echo = [])).push(e);
    return e;
  }
  const API = {
    use: use, later: later, hook: hook,
    _: { clamp: clamp, fin: fin, rnd: rnd, rel: rel, logEv: logEv, addMatter: addMatter, startWar: startWar, makePeace: makePeace, callToArms: callToArms, capitulate: capitulate,
      fall: fall, newMinister: newMinister, obey: obey, setCtl: setCtl, transfer: transfer, personName: personName, hashStr: hashStr, ruleRate: ruleRate, blueWater: blueWater, landingFor: landingFor,
      milBn: milBn, checkAlive: checkAlive, bailout: bailout, accept: accept, sourceOf: sourceOf, worldReacts: worldReacts, plotFound: plotFound, airStrike: airStrike, coupAttempt: coupAttempt, doDefault: doDefault, toTake: toTake, divTarget: divTarget, pick: pick, goodsIndex: goodsIndex, spendPct: spendPct },
    loanSize: loanSize, create: create, geo: geo, step: step, apply: apply, clone: clone, view: view, date: date,
    tradeFlow: tradeFlow, worldPrice: worldPrice, front: front, checksum: checksum,
    GOODS: GOODS, GI: GI, RAW: RAW, MADE: MADE, BUDGET: BUDGET, ADMIN: ADMIN, ROLES: ROLES, ROLE_TITLE: ROLE_TITLE,
    reach: reach, neighbours: neighbours, strength: strength, occupiedShare: occupiedShare, bestTarget: bestTarget, realm: realm, idx: idx,
    scen: scenOf, universe: universe,
    biggestCity: biggestCity, debtRatio: debtRatio, topImport: topImport, rnd: rnd,
    ai: (CBZ.presWorld && CBZ.presWorld.ai) || CBZ.presWorldAI || null,
    ask: ask, _matter: addMatter, official: official,
  };
  CBZ.presWorld = API;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
    // node (the tools): the parts come with it; a page lists them itself (city/president_game.js FILES)
    if (typeof require === "function") ["./shocks.js", "./war.js", "./talks.js", "./home.js", "./doors.js"].forEach(function (f) { require(f); });
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
