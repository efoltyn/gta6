/* ============================================================
   warlord/war/age.js — WHAT A CAMPAIGN COSTS (WAR.age)

   sim.js moves armies and settles battles. This is everything that made an
   ancient war long and strange, and it only runs on a map that carries an
   `age` block (218 BC does, the island does not):

     BREAD      an army carries twenty days. On its own land the carts fill up.
                Anywhere else it eats the country it stands on, the country runs
                out, and the harvest is in summer.
     SNOW       four months in which the mountains kill men and the sea is shut.
     ELEPHANTS  worth sixty men each until they are frightened.
     WALLS      a great city whose garrison would only die in the field stays
                inside. You sit down round it: ditch, towers, hunger, fever,
                somebody with a key. Or you go over the wall today.
     SHIPS      whoever has more of them decides who eats in a port and who
                arrives in Africa.
     LOYALTY    towns watch battles. Beat an army badly in front of its allies
                and some of them open their gates to you.
     ORDERS     a republic does not leave its generals alone. The Senate votes,
                a rider brings it, and what you do about it is remembered.
     AIMS       every power wants particular towns, in order.

   Same rules as sim.js: deterministic from (map, seed, orders), G._rand only,
   Node-runnable, and nobody is created. Everything it does is an event the face
   of the war can show.
============================================================ */
(function () {
  "use strict";
  const G0 = typeof window !== "undefined" ? window : globalThis;
  const W = ((G0.CBZ = G0.CBZ || {}).warlord = G0.CBZ.warlord || {});
  const WAR = (W.war = W.war || {});
  const AGE = (WAR.age = WAR.age || {});
  const K = AGE.K = {
    TRAIN: 20,               // days of bread in the carts
    COUNTRY: 0.22,           // soldiers a countryside can feed, per head living on it, before the season
    STRIP: 30,               // days a full load takes to eat a countryside bare
    ELE: 60,                 // men one elephant is worth
    GREAT: 30000,            // people inside walls worth sitting down in front of
    SWING_R: 34,             // tiles over which a lost battle is felt
  };
  const HARVEST = [0.35, 0.35, 0.5, 0.7, 0.9, 1.2, 1.4, 1.4, 1.2, 1, 0.7, 0.45];
  const WINTER = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], SHUT = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1];
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const S = function () { return WAR.sim; };

  AGE.begin = function (G) {
    const M = G.M, D = M.data && M.data.age, n = M.towns.length, nf = M.factions.length;
    G.age = null; if (!D) return;
    const ix = {}, fx = {};
    for (let t = 0; t < n; t++) ix[M.towns[t].id] = t;
    for (let f = 1; f <= nf; f++) fx[M.factions[f - 1].id] = f;
    const A = G.age = {
      D: D, ix: ix, fx: fx, month: M.data.startDate.month - 1, dom: 1,
      eaten: new Float32Array(n), stock: new Float32Array(n), full: new Float32Array(n), great: new Uint8Array(n), water: new Int32Array(n).fill(-1),
      loyal: new Float32Array(n), base: new Float32Array(n), home: Uint8Array.from(G.townOwner),
      ships: new Float32Array(nf + 2), yard: new Float32Array(nf + 2), skill: new Float32Array(nf + 2).fill(1), knows: new Uint8Array(nf + 2),
      sieges: [], court: null, splash: [],
    };
    for (let t = 0; t < n; t++) {
      const T = M.towns[t];
      A.great[t] = T.pop >= K.GREAT || T.capital ? 1 : 0;
      A.full[t] = A.stock[t] = 45 + G._rand() * 45 + (T.pop > 100000 ? 25 : 0);
      A.base[t] = A.loyal[t] = born(G, t);
      if (T.port) A.water[t] = seaBy(M, T);
    }
    for (const k in D.ships || {}) if (fx[k]) A.ships[fx[k]] = A.yard[fx[k]] = D.ships[k];
    for (const k in D.seamen || {}) if (fx[k]) A.skill[fx[k]] = D.seamen[k];
    (D.knows || []).forEach(function (k) { if (fx[k]) A.knows[fx[k]] = 1; });
    for (const a of G.armies) {
      a.food = K.TRAIN; a.eles = (a.name && D.elephants && D.elephants[a.name]) || 0;
      if (a.eles) A.knows[a.owner] = 1;
    }
    const c = G.player && D.court && D.court[M.factions[G.player - 1].id];
    if (c) A.court = { name: c.name, trust: 60, order: null, rider: null, next: 5, kept: 0, missed: 0, last: "" };
  };
  // how much a town loves whoever it started the war with
  function born(G, t) { const T = G.M.towns[t], L = G.age.D.loyal && G.age.D.loyal[T.id]; return T.capital ? 1 : L != null ? L : 0.82; }
  function seaBy(M, T) {
    const x0 = T.tile % M.w, y0 = (T.tile / M.w) | 0; let b = -1, bd = 99;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= M.w || y >= M.h || M.terrain[x + y * M.w] !== 0) continue;
      const d = Math.hypot(dx, dy); if (d < bd) { bd = d; b = x + y * M.w; }
    }
    return b;
  }
  const field = function (a) { return a.home < 0 && !a.rogue && !a.free && !a.dead; };
  const near = function (a, T, r) { return Math.abs(a.x - T.x) <= r && Math.abs(a.y - T.y) <= r; };
  const ours = function (G, f, o) { return !!o && (o === f || S().relation(G, f, o) === "ally"); };
  AGE.winter = function (G) { return !!(G.age && WINTER[G.age.month]); };

  /* ---------------------------------------------------------------- bread
     Called from sim.js upkeep for every army, once a day. `home`: sim says the
     ground is its own or near enough. A march paints the ground it crosses, so
     that alone feeds nobody: the town that country answers to has to be a friend. */
  AGE.eat = function (G, a, home) {
    const A = G.age, M = G.M, t = M.terrain[a.tile];
    if (a.food == null) a.food = K.TRAIN;
    if (a.naval) return true;                                              // the ships carry it
    const c = G.catchOf[a.tile]; let share = 0;
    if (home && c >= 0 && ours(G, a.owner, G.townOwner[c])) { a.food = Math.min(K.TRAIN, a.food + 3); return true; }
    if (c >= 0 && t !== 5) {
      const land = Math.max(1, G.townCatch[c] * K.COUNTRY * (t === 4 ? 0.2 : 1));
      share = Math.min(1.2, land * HARVEST[A.month] * (1 - A.eaten[c]) / Math.max(1, a.men));
      A.eaten[c] = Math.min(1, A.eaten[c] + a.men / land / K.STRIP * (t === 4 ? 0.2 : 1));
    }
    a.food = clamp(a.food + share - (t === 5 ? 1.5 : 1), 0, K.TRAIN);
    return a.food > 0;
  };
  // what the next tile costs in this month
  AGE.slow = function (G, tile) { const t = G.M.terrain[tile]; return WINTER[G.age.month] ? (t === 4 ? 1.8 : t === 0 ? 1 : 1.2) : 1; };

  /* ---------------------------------------------------------------- the high passes */
  function passes(G, a) {
    const cold = WINTER[G.age.month];
    if (G.M.terrain[a.tile] === 4 && !a.battle && (a.order.kind === "move" || a.order.kind === "chase" || !ours(G, a.owner, G.owner[a.tile]))) {
      const dead = a.men * (cold ? 0.02 : 0.007) * (a.food > 0 ? 1 : 1.6);
      a.men -= dead; a.hi = (a.hi || 0) + 1; a.hiDead = (a.hiDead || 0) + dead;
      if (cold) a.org = Math.max(0.2, a.org - 0.05);
      if (a.eles) { const e = Math.min(a.eles, Math.floor(a.eles * (cold ? 0.05 : 0.018) + G._rand())); a.eles -= e; a.hiEle = (a.hiEle || 0) + e; }
    } else if (a.hi) {
      if (a.hi >= 4 && a.hiDead > 150) G.events.push({ type: "pass", army: a.id, owner: a.owner, tile: a.tile, men: Math.round(a.hiDead), eles: a.hiEle || 0, left: a.eles || 0 });
      a.hi = 0; a.hiDead = 0; a.hiEle = 0;
    }
  }

  /* ---------------------------------------------------------------- elephants */
  AGE.weight = function (a) { return (a.eles || 0) * K.ELE; };
  AGE.met = function (G, b) {
    // the first time a people see one coming
    const A = G.age;
    [[b.att, b.def, b.attOwner], [b.def, b.att, b.defOwner]].forEach(function (q) {
      let e = 0; for (const id of q[0]) { const a = S().army(G, id); if (a) e += a.eles || 0; }
      if (!e) return;
      for (const id of q[1]) {
        const a = S().army(G, id); if (!a || a.eles) continue;
        const f = a.rogue || a.free ? 0 : a.owner; if (f && A.knows[f]) continue;
        a.org = Math.max(0.3, a.org - Math.min(0.25, 0.06 + e / 200));
        if (f) { A.knows[f] = 1; G.events.push({ type: "elephants", owner: f, by: q[2], n: e, tile: b.tile }); }
      }
    });
  };
  function amok(G, a) {
    if (!a.battle || a.org > 0.5 || G._rand() > 0.28) return;
    const n = Math.max(1, Math.round(a.eles * 0.5)), dead = Math.min(a.men * 0.12, n * 45);
    a.eles -= n; a.men -= dead; a.org = Math.max(0, a.org - 0.06);
    G.events.push({ type: "amok", army: a.id, owner: a.owner, n: n, men: Math.round(dead), tile: a.tile });
  }

  /* ---------------------------------------------------------------- walls */
  const siegeAt = function (G, t) { const L = G.age.sieges; for (let i = 0; i < L.length; i++) if (L[i].t === t) return L[i]; return null; };
  AGE.siegeAt = function (G, t) { return G.age ? siegeAt(G, t) : null; };
  // does the garrison stay inside instead of marching out to be killed
  AGE.stays = function (G, t, threat) {
    return !!siegeAt(G, t) || (!!G.age.great[t] && G.garrison[t] * 0.8 * 3 < S().strength(G, threat));
  };
  // an army has come to the gate: does it sit down, or is this a town you just walk into
  AGE.gate = function (G, a, t) {
    const A = G.age; if (!A.great[t] || G.garrison[t] < 60) return false;
    let s = siegeAt(G, t);
    if (s && !ours(G, a.owner, s.by)) return false;
    if (!s) {
      s = { t: t, by: a.owner, from: G.townOwner[t], day0: G.day, works: 0, sick: 0, dry: 0, open: false, said: 0 };
      A.sieges.push(s); G.events.push({ type: "siege", town: t, by: a.owner, owner: s.from, army: a.id });
    }
    a.order = { kind: "siege", town: t }; a.path = null; a.mp = 0; a.entrench = 0;
    return true;
  };
  // the wall counts for less with a ramp against it
  AGE.wall = function (G, b) { const s = b.walls && b.town >= 0 ? siegeAt(G, b.town) : null; return s ? 1 - 0.42 * s.works : 1; };
  function rules(G, f, o) {
    const A = G.age; let d = A.ships[o] || 0;
    if (o) for (let e = 1; e < G.ROGUE; e++) if (e !== o && S().relation(G, o, e) === "ally") d += A.ships[e];
    return A.ships[f] * A.skill[f] > d * (A.skill[o] || 1) * 1.15 + 4;
  }
  function sit(G) {
    const A = G.age;
    for (let i = A.sieges.length - 1; i >= 0; i--) {
      const s = A.sieges[i], t = s.t, L = []; let men = 0, busy = false;
      for (const a of G.armies) if (a.order.kind === "siege" && a.order.town === t && !a.dead) { L.push(a); if (a.battle) busy = true; else men += a.men; }
      if (!L.length || G.townOwner[t] !== s.from) {
        A.sieges.splice(i, 1);
        if (G.townOwner[t] === s.from) G.events.push({ type: "lifted", town: t, by: s.by, owner: s.from, days: G.day - s.day0 });
        for (const a of L) if (!a.battle) a.order = { kind: "hold" };
        continue;
      }
      if (busy) continue;
      const days = G.day - s.day0, was = s.works, tell = function (type, men) { G.events.push({ type: type, town: t, by: s.by, owner: s.from, men: Math.round(men || 0) }); };
      s.works = Math.min(1, s.works + clamp(men / (Math.sqrt(G.townPop[t]) * 3000), 0.003, 0.05));
      if (was < 0.5 && s.works >= 0.5) tell("works");
      s.open = A.water[t] >= 0 && !rules(G, s.by, s.from);                 // grain ships still come in
      A.stock[t] -= s.open ? 0.12 : 1;
      if (A.stock[t] <= 0) {
        A.stock[t] = 0; if (!s.dry++) tell("hunger");
        G.garrison[t] *= 0.975; G.townPop[t] *= 0.997;
        if (s.dry > 14 + A.loyal[t] * 14 || G.garrison[t] < 60) { fall(G, s, "starved", L); continue; }
      }
      // fever in the ditches
      if (days > 25 && A.month >= 5 && A.month <= 8) {
        for (const a of L) { const d = a.men * 0.004; a.men -= d; s.sick += d; }
        if (s.sick > 250 && !s.said) { s.said = 1; tell("fever", s.sick); }
      }
      // out of a side gate before dawn, with torches
      if (s.works > 0.15 && G.garrison[t] > men * 0.12 && G._rand() < 0.03) {
        const lost = Math.min(men * 0.05, G.garrison[t] * 0.08); s.works = Math.max(0, s.works - 0.2); G.garrison[t] *= 0.95;
        for (const a of L) a.men -= lost * a.men / Math.max(1, men);
        tell("sortie", lost);
      }
      // somebody inside has a key and a grievance
      if (days > 16 && G._rand() < clamp((0.6 - A.loyal[t]) * 0.05, 0, 0.022)) fall(G, s, "key", L);
    }
  }
  function fall(G, s, how, L) {
    G.events.push({ type: how, town: s.t, by: s.by, owner: s.from, days: G.day - s.day0 });
    const k = G.age.sieges.indexOf(s); if (k >= 0) G.age.sieges.splice(k, 1);
    for (const a of L) a.order = { kind: "hold" };
    S().takeTown(G, s.t, s.by);
  }
  AGE.taken = function (G, t, from, to) {
    const A = G.age, back = to === A.home[t];
    A.stock[t] = Math.max(8, A.stock[t] * 0.5);
    A.base[t] = back ? born(G, t) : 0.62;
    A.loyal[t] = back ? 0.75 : 0.45;
    // whoever walks in eats first
    for (const a of G.armies) if (a.owner === to && a.tile === G.M.towns[t].tile) a.food = K.TRAIN;
  };

  /* ---------------------------------------------------------------- who the towns think will win */
  AGE.after = function (G, b, winner, winners, losers) {
    if (!winner) return;
    const A = G.age, M = G.M, w = winner === "att" ? b.attOwner : b.defOwner, l = winner === "att" ? b.defOwner : b.attOwner;
    const loss = winner === "att" ? b.defLoss : b.attLoss, theirs = winner === "att" ? b.attLoss : b.defLoss, o = A.court && A.court.order;
    if (o && o.k === "beat" && w === G.player && losers.some(function (a) { return a.id === o.army; })) o.met = 1;
    // the animals of a beaten army belong to whoever caught them
    const v = winners.filter(field)[0];
    if (v) for (const a of losers) if (a.eles) { const n = Math.floor(a.eles * 0.4); a.eles -= n * 2; v.eles = (v.eles || 0) + n; }
    if (!l || l >= G.ROGUE || !w || w >= G.ROGUE || loss < 4500 || loss < theirs * 1.15) return;
    if (!losers.some(field)) return;                                       // a garrison is not an army people had hopes of
    const big = Math.min(1.8, loss / 14000), cap = M.factions[l - 1].capital;
    for (let t = 0; t < M.towns.length; t++) {
      if (G.townOwner[t] !== l || t === cap) continue;
      const d = Math.hypot(M.towns[t].x - b.x, M.towns[t].y - b.y); if (d > K.SWING_R) continue;
      A.loyal[t] = Math.max(0, A.loyal[t] - 0.24 * big * (1 - d / K.SWING_R * 0.7));
    }
  };
  function swing(G) {
    const A = G.age, M = G.M, n = M.towns.length;
    let done = false;
    for (let k = 0; k < n; k++) {
      const t = (k + G.day * 13) % n;
      if (A.eaten[t] > 0) A.eaten[t] = Math.max(0, A.eaten[t] - 1 / 260);
      if (A.stock[t] < A.full[t] && !siegeAt(G, t)) A.stock[t] = Math.min(A.full[t], A.stock[t] + 0.5);
      if (A.loyal[t] < A.base[t]) A.loyal[t] = Math.min(A.base[t], A.loyal[t] + 0.0014);
      const o = G.townOwner[t];
      if (done || !o || A.loyal[t] >= 0.24 || t === M.factions[o - 1].capital || G.sallied[t] || siegeAt(G, t)) continue;
      // somebody strong has to be close enough to open the gate to, and nobody close enough to stop it
      const T = M.towns[t]; let to = null, held = false;
      for (const a of G.armies) {
        if (!field(a) || a.naval || !near(a, T, 14)) continue;
        if (ours(G, o, a.owner)) { if (near(a, T, 6)) { held = true; break; } }
        else if (S().hostile(G, o, a.owner) && a.men > G.garrison[t] && (!to || a.men > to.men)) to = a;
      }
      if (held || !to || G._rand() > 0.22) continue;
      done = true;                                                         // one town a day
      const keep = G.garrison[t] * 0.3;
      G.events.push({ type: "defect", town: t, owner: o, to: to.owner });
      S().takeTown(G, t, to.owner); G.garrison[t] = keep; A.loyal[t] = 0.55;
    }
  }

  /* ---------------------------------------------------------------- the sea */
  function sea(G, a) {
    const A = G.age, M = G.M, f = a.owner;
    if (!a.naval) { a.sail = null; return; }
    if (!a.sail) { a.sail = { met: 0 }; G.events.push({ type: "sail", army: a.id, owner: f, tile: a.tile }); }
    if (SHUT[A.month] && G._rand() < 0.045) {
      const d = a.men * (0.04 + 0.12 * G._rand()); a.men -= d; A.ships[f] = Math.max(0, A.ships[f] - 4 - Math.floor(G._rand() * 10));
      if (a.eles) a.eles = Math.floor(a.eles * 0.8);
      G.events.push({ type: "storm", army: a.id, owner: f, men: Math.round(d), tile: a.tile });
    }
    for (let e = 1; e < G.ROGUE; e++) {
      if ((a.sail.met & (1 << e)) || A.ships[e] < 8 || !S().hostile(G, f, e)) continue;
      let p = false; for (let t = 0; t < M.towns.length && !p; t++) p = A.water[t] >= 0 && G.townOwner[t] === e && near(a, M.towns[t], 9);
      if (!p || G._rand() > 0.1 + 0.16 * Math.min(1, A.ships[e] / (A.ships[f] + 1))) continue;
      a.sail.met |= 1 << e;
      const my = Math.min(A.ships[f], 30 + a.men / 300), his = Math.min(A.ships[e], 90);
      const r = (my + 2) * A.skill[f] * (0.7 + 0.6 * G._rand()) / Math.max(1, his * A.skill[e] * (0.7 + 0.6 * G._rand())), won = r >= 1;
      A.ships[f] = Math.max(0, A.ships[f] - my * (won ? 0.14 : 0.45)); A.ships[e] = Math.max(0, A.ships[e] - his * (won ? 0.38 : 0.15));
      let dead = 0;
      if (!won) { dead = a.men * (0.1 + 0.25 * clamp(1 / r - 1, 0, 1)); a.men -= dead; a.org = Math.max(0.3, a.org - 0.25); about(a); }
      A.splash.push({ x: a.x, y: a.y, day: G.day, id: a.id });
      G.events.push({ type: "sea", army: a.id, a: f, b: e, winner: won ? f : e, men: Math.round(dead), tile: a.tile, mine: Math.round(my), theirs: Math.round(his) });
      return;
    }
  }
  // sim's road finder will not start a voyage from open water, so a fleet that turns round goes home the way it came
  function about(a) {
    if (!a.path || a.pi < 1) return;
    a.path = a.path.slice(0, a.pi + 1).reverse(); a.pi = 0; a.aiTarget = null;
    a.order = { kind: "move", to: a.path[a.path.length - 1] };
  }
  function yards(G) {
    const A = G.age, M = G.M, n = new Uint8Array(G.ROGUE + 1);
    for (let t = 0; t < M.towns.length; t++) if (A.water[t] >= 0) n[G.townOwner[t]]++;
    for (let f = 1; f < G.ROGUE; f++) { if (!n[f]) A.ships[f] = 0; else if (A.ships[f] < A.yard[f]) A.ships[f] = Math.min(A.yard[f], A.ships[f] + n[f] / 12); }
    while (A.splash.length && G.day - A.splash[0].day > 2) A.splash.shift();
  }
  // somebody it is at war with owns the water: walk round, over the mountains if need be
  AGE.dry = function (G, f) { for (let e = 1; e < G.ROGUE; e++) if (S().hostile(G, f, e) && G.age.ships[e] > 40 && rules(G, e, f)) return true; return false; };
  // no general of theirs puts men on the water while it is shut
  AGE.wait = function (G, a) {
    if (!SHUT[G.age.month] || !a.path) return false;
    for (let i = a.pi + 1; i < a.path.length; i++) if (!G.M.land[a.path[i]]) return true;
    return false;
  };

  /* ---------------------------------------------------------------- what each of them is after */
  AGE.aim = function (G, f, a) {
    const A = G.age, L = A.D.aims && A.D.aims[G.factions[f].id]; if (!L) return -1;
    let any = null, his = null;
    for (const q of L) { if (!q.army) any = any || q; else if (a && a.name === q.army) his = q; }
    const q = his || any; if (!q) return -1;
    for (const id of q.road) {
      const t = A.ix[id], o = t == null ? f : G.townOwner[t];
      if (o !== f && (!o || S().relation(G, f, o) === "war")) return t;
    }
    return -1;
  };
  // some of them do not know when they are beaten: how few towns it takes before they will ask for terms
  AGE.stubborn = function (G, f) { const L = G.age && G.age.D.stubborn; return (L && L[G.factions[f].id]) || 0; };
  // an enemy army within a few days of the capital, and it cannot be shrugged at
  AGE.alarm = function (G, f) {
    const c = G.M.factions[f - 1].capital; if (c < 0 || G.townOwner[c] !== f) return -1;
    const T = G.M.towns[c];
    for (const a of G.armies) if (field(a) && !a.naval && a.men > 5000 && near(a, T, 13) && S().hostile(G, f, a.owner)) return c;
    return -1;
  };
  /* An AI general in front of a wall. True: he is staying there. */
  AGE.general = function (G, a) {
    const s = siegeAt(G, a.order.town); if (!s) { a.order = { kind: "hold" }; return false; }
    const g = G.garrison[s.t], w = 1.5 * 1.25 * (1 - 0.42 * s.works);
    if (s.works > 0.45 && S().strength(G, a) > g * w * 2.4) { S().storm(G, a); return true; }
    if (a.men < g * 1.05 || (a.food <= 0 && a.org < 0.5)) { a.order = { kind: "hold" }; return false; }
    return true;
  };

  /* ---------------------------------------------------------------- orders from home */
  const largest = function (G, f) { let b = null; for (const a of G.armies) if (a.owner === f && field(a) && (!b || a.men > b.men)) b = a; return b; };
  function write(G) {
    const A = G.age, M = G.M, P = G.player, c = A.court, L = largest(G, P); if (!L) return null;
    const war = function (o) { return !!o && o !== P && S().relation(G, P, o) === "war"; };
    const far = function (q) { return Math.hypot(q.x - L.x, q.y - L.y); };
    // the same thing is never asked for twice running
    const ask = function (k, id, q, extra) {
      if (c.last === k + id) return null; c.last = k + id;
      const o = { k: k, st: "sent", days: Math.round(clamp(far(q) / G.speed * 1.7 + (k === "take" ? 65 : 45), 60, 190)), men: Math.round(clamp(G.factions[P].people * 0.0022, 2500, 11000) / 500) * 500 };
      return Object.assign(o, extra);
    };
    const town = function (k, t) { return t < 0 ? null : ask(k, t, M.towns[t], { town: t }); };
    const pick = function (ok) { let b = -1, bd = 1e9; for (let t = 0; t < M.towns.length; t++) { if (!ok(t)) continue; const d = far(M.towns[t]); if (d < bd) { bd = d; b = t; } } return b; };
    const beat = function () {
      let b = null; for (const a of G.armies) if (field(a) && !a.naval && a.men > 6000 && war(a.owner) && A.home[G.catchOf[a.tile]] === P && (!b || a.men > b.men)) b = a;
      return b && ask("beat", b.id, b, { army: b.id, owner: b.owner, who: b.name });
    };
    return town("relieve", pick(function (t) { return G.townOwner[t] === P && !!siegeAt(G, t); })) || beat() ||
      town("back", pick(function (t) { return A.home[t] === P && war(G.townOwner[t]); })) ||
      town("take", AGE.aim(G, P, L)) || town("take", AGE.aim(G, P, null)) ||
      town("take", pick(function (t) { return war(G.townOwner[t]) && c.last !== "take" + t; }));
  }
  function court(G) {
    const A = G.age, M = G.M, c = A.court, P = G.player; if (!c || !G.factions[P].alive) return;
    const o = c.order, cap = M.factions[P - 1].capital;
    if (c.rider) {                                                         // still on the road
      if (G.day < c.rider.t1) return;
      c.rider = null; o.st = "read"; o.until = G.day + 12; G.events.push({ type: "order", order: o });
    } else if (!o) {
      if (G.day < c.next) return;
      const q = write(G); if (!q) { c.next = G.day + 20; return; }
      const L = largest(G, P), from = cap >= 0 ? M.towns[cap].tile : L.tile, d = Math.hypot(from % M.w - L.x, ((from / M.w) | 0) - L.y);
      c.order = q; c.rider = { path: S().findPath(G, P, from, L.tile, { limit: 9000 }) || [from, L.tile], t0: G.day, t1: G.day + Math.round(clamp(d / 7, 2, 16)) };
    } else if (o.st === "read") { if (G.day > o.until) AGE.answer(G, false); }
    else {
      const mine = o.k === "beat" || G.townOwner[o.town] === P;
      if (mine && (o.k === "beat" ? o.met || !S().army(G, o.army) : o.k !== "relieve" || !siegeAt(G, o.town))) {
        c.order = null; c.trust = Math.min(100, c.trust + 14); c.kept++; c.next = G.day + 25;
        // new men, out of the houses of the capital
        const n = cap >= 0 && G.townOwner[cap] === P ? Math.round(Math.min(o.men, G.townPop[cap] * 0.08)) : 0;
        if (n) { G.townPop[cap] -= n; G.garrison[cap] += n; }
        G.events.push({ type: "kept", order: o, men: n, town: cap });
      } else if (G.day > o.by || (o.k === "relieve" && !mine)) { c.order = null; c.missed++; c.next = G.day + 30; G.events.push({ type: "late", order: o }); lose(G, 18); }
    }
  }
  function lose(G, n) {
    const c = G.age.court; c.trust = Math.max(0, c.trust - n); if (c.trust >= 14) return;
    // they send somebody else to do it, and he has never met these men
    const a = largest(G, G.player), pool = G.age.D.court[G.factions[G.player].id].spare; if (!a) return;
    c.trust = 36; const old = a.name; a.name = pool[(c.missed + G.day) % pool.length]; a.org = Math.max(0.25, a.org - 0.35);
    if (!a.battle && !a.naval) { a.order = { kind: "hold" }; a.path = null; }
    G.events.push({ type: "recall", army: a.id, owner: G.player, old: old, name: a.name, tile: a.tile });
  }
  AGE.answer = function (G, yes) {
    const c = G.age && G.age.court, o = c && c.order; if (!o || o.st !== "read") return false;
    if (yes) { o.st = "sworn"; o.by = G.day + o.days; return true; }
    c.order = null; c.next = G.day + 40; lose(G, 10); return true;
  };
  // towns raise their men faster for a general they believe in
  AGE.zeal = function (G, f) { const c = G.age.court; return c && f === G.player ? 0.7 + c.trust / 200 : 1; };

  /* Every March Rome has two new consuls, and they take the two armies nearest home. */
  function consuls(G) {
    const A = G.age, f = A.fx.rome; if (!A.D.consuls || !f || !G.factions[f].alive || A.month !== 2 || A.dom !== 15) return;
    const L = A.D.consuls[G.date().year], R = G.M.towns[G.M.factions[f - 1].capital]; if (!L) return;
    const C = G.armies.filter(function (a) { return a.owner === f && field(a) && near(a, R, 60); }).sort(function (p, q) { return q.men - p.men; }).slice(0, 2);
    C.forEach(function (a, i) { a.name = L[i]; });
    if (C.length) G.events.push({ type: "consuls", owner: f, names: L.slice(0, C.length) });
  }

  /* What you came for. Rome came for Carthage and the silver of Spain. The day
     those towns are all yours the war you were sent to win is won, whatever
     else is still burning, and you may go home or go on. */
  AGE.goal = function (G) {
    const A = G.age, L = A && G.player && A.D.triumph && A.D.triumph[G.factions[G.player].id]; if (!L) return [];
    return L.map(function (id) { return A.ix[id]; }).filter(function (t) { return t != null; });
  };
  function triumph(G) {
    const A = G.age; if (A.won || !G.player) return;
    const L = AGE.goal(G); if (!L.length || !L.every(function (t) { return G.townOwner[t] === G.player; })) return;
    A.won = G.day; G.events.push({ type: "triumph", owner: G.player });
  }

  /* ================================================================ ONE DAY */
  AGE.day = function (G) {
    const A = G.age, d = G.date(), was = A.month; A.month = d.month - 1; A.dom = d.day;
    if (was !== A.month && (A.month === 11 || A.month === 2)) G.events.push({ type: "season", winter: A.month === 11 });
    for (const a of G.armies) {
      if (a.dead || !field(a)) continue;
      passes(G, a); if (a.eles) amok(G, a); sea(G, a);
    }
    sit(G); swing(G); yards(G); consuls(G); court(G); triumph(G);
  };
})();
