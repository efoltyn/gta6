/* ============================================================
   city/frontline.js — THE GROUND WAR IS FOUGHT, IN THE WORLD.

   A WAR HAS A ROAD: the one that really runs from one side's gate to the
   other's (Fort Brandt's gate, the edge of a capital), found once on the
   city's own road graph. The front is a point on it, always on land, pushed
   along it by how the war is going. When war is declared both armies leave
   their gates within a minute and drive that road toward each other in
   column (systems/convoy.js: a marker far away, real hulls near by), and the
   battle begins where they meet. What a side loses it sends for while the
   fight is still on: a second column leaves the same gate. When both have
   moved up, the next battle begins. The battles decide the war: who died
   (one for one off polwar's counted soldiers), who held the ground (the
   front moves by how decisive it was), and how much the country can stand
   (weariness grows with every battle and its dead).

     a war of yours      battle after battle, about four: a small country in
                         twenty minutes, an equal one within the hour
     two other nations   one battle a day, and they wait while you are at war
                         (the battle core has room for two armies)

   THE BATTLE IS FOUGHT BY THE BATTLE CORE, ON THE CITY'S OWN GROUND
   (city/army.js: NPC War's core, sim and unit kit hosted by Gang City). Each
   nation's committed men come out as a FORCE through CBZ.army.spawnForce: its
   soldiers (training and rifles read off the nation's wealth and readiness),
   its vehicles (a rich army rides Bradleys with Abrams in support, a middling
   one Strykers, a poor one technicals), its attack helicopter when it still
   has the airframes. The nation whose ground it is holds; the other attacks
   (CBZ.army.orderForce). Near the player they are full men and machines;
   off-screen the same battle is fought by the core's MID / FAR tiers. Nothing
   is rolled: the dead are the bodies on the ground.

   (This file used to open games/battle.html in an iframe over a frozen city,
   or resolve the day with a headless attrition model. Both are gone: the
   battle is in the world, where the President can drive to it.)

   THE PRESIDENT (Situation Room map, F: Front): the front is marked on his
   map. He goes there like anywhere else, and his own nation's men are on his
   side while the enemy's shoot him.

   EVENTS (CBZ.presidency.emit, read by city/newsroom.js):
     column-left    {warId, side, sideName, n, mine, text}
     army-ordered   {warId, side, order: attack|hold|withdraw, mine}
     battle-started {warId, a, aName, b, bName, where, ground, watched, text}
     battle-ended   {warId, winner, winnerName, loser, loserName, dead:{id:n},
                     where, ground, watched, shift, text}

   PUBLIC: CBZ.frontline = { dayOfBattle, specFor, apply, go, canGo, status,
     order, frontAt, warRoad, campaigns, foughtOn, groundAt, unitsFor }
   LOAD: after city/warroom.js (reads polwar, polity, warroom, presidency
   lazily). polwar.js calls dayOfBattle() from its daily tick.
============================================================ */
(function () {
  "use strict";
  const W0 = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W0.CBZ;
  if (!CBZ || CBZ.frontline) return;

  // ---------------------------------------------------------------- tuning
  const COMMIT_FRAC = 0.12;      // of a nation's soldiers on the line on any one day
  const COMMIT_MIN = 8, COMMIT_MAX = 150, COMMIT_SMALL = 0.4;
  const SHIFT_BASE = 0.04, SHIFT_DECISIVE = 0.12;    // the front moves 4..16 % of the road per battle
  const FATIGUE_FIGHT = 5, FATIGUE_DEAD = 15, FATIGUE_LOSS = 6;   // weariness per battle: fought it, all its men dead in it, lost it
  const HOLD_BACK = 120;         // m of road: the holder digs in this far back from the front point, on its own side
  const ATTACK_BACK = 520;       // m: the attacker forms up this far back and comes across
  const MARCH = 17;              // m/s: a column's road speed when its country is at war (60 km/h; less if its slowest cannot)
  const MUSTER = [22, 34];       // s from the declaration to the first hull through the gate: ours (yours), theirs
  const RESERVE = 0.6;           // at first contact each side sends for this much more of what it brought
  const FATIGUE_MORE = 0.18;     // every battle after the first weighs this much more on a country than the one before it
  const REST = 25;               // s after a battle before anybody moves again
  const REST_SEEN = 120;         // and with you standing there (nobody is cleared away under your eyes)
  const FIGHT_CAP = 360;         // s of contact before the field is called on what is left
  const QUIET_CAP = 300;         // s of attack without contact: nobody found anybody, no ground changes
  const MARCH_CAP = 900;         // s on the road before they fight from wherever they are
  const CLEAR_AFTER = 120;       // s after a war is over before the field is cleared (when nobody is watching)
  const WATCH_R = 450;           // m: the player this close is watching

  function clamp(lo, hi, v) { return v < lo ? lo : v > hi ? hi : v; }
  function PW() { return CBZ.polwar || null; }
  function polGet(id) { return CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; }
  function nameOf(id) { const r = id ? polGet(id) : null; return (r && r.name) || id || ""; }
  // "Kingdom of Kesh" -> "Kesh": the word a soldier would say
  function shortName(id) {
    const n = String(nameOf(id)).replace(/^the\s+/i, "");
    if (!/\s/.test(n)) return n;                     // "The Republic" -> "Republic"
    return n.replace(/^(republic|kingdom|federation|empire|state|union|commonwealth)\s+of\s+/i, "")
      .replace(/\s+(federation|republic|kingdom)$/i, "") || n;
  }
  function day() { return CBZ.worldDay ? CBZ.worldDay() : 0; }
  function emit(evt, payload) {
    const P = CBZ.presidency;
    if (P && typeof P.emit === "function") { try { P.emit(evt, payload); } catch (e) {} }
  }
  function hashStr(s) {
    let h = 2166136261; s = String(s);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }

  /* ============================================================ THE GROUND
     What kind of ground the front is on, for the news ("in the snow"). */
  function groundAt(x, z) {
    const P = CBZ.polity;
    let rec = null;
    try { rec = P && P.of ? P.of(x, z) : null; } catch (e) { rec = null; }
    if (rec && rec.kind === "city") return "city";
    let b = null;
    try { b = CBZ.cityBiomeAt ? CBZ.cityBiomeAt(x, z) : null; } catch (e) { b = null; }
    if (b === "snow") return "snow";
    if (b === "desert") return "dunes";
    if (b === "forest" || b === "farmland" || b === "wilds" || b === "grass") return "grass";
    if (b === "city" || b === "town") return "city";
    return "open ground";
  }
  function placeName(x, z) {
    const P = CBZ.polity; if (!P || !P.of) return null;
    try { const r = P.of(x, z); return r && r.name ? r.name : null; } catch (e) { return null; }
  }
  function nationAt(x, z) {
    const WR = CBZ.warroom;
    if (WR && WR.nationAt) { try { return WR.nationAt(x, z); } catch (e) {} }
    return null;
  }

  /* ============================================================ THE ARMIES
     What a nation sends is read off what it is. Training from wealth and
     readiness (a rich, ready army fields soldiers; a poor one fields men with
     rifles), the rifle from wealth (carbines and optics, or the AK). */
  function tierOf(mil, wealth) {
    const s = 0.55 * wealth + 0.45 * (mil ? mil.readiness : 0.5);
    return s >= 0.72 ? "elite" : s >= 0.5 ? "pro" : "thug";
  }
  function gunsOf(wealth) {
    if (wealth >= 0.8) return "carbine,carbine,lmg,carbine,carbine,sniper,carbine,carbine,glauncher,carbine";
    if (wealth >= 0.5) return "ak47,carbine,ak47,lmg,ak47,ak47,sniper,ak47,carbine,bazooka";
    return "ak47,ak47,ak47,lmg,ak47,smg,ak47,ak47,bazooka,ak47";
  }
  function wealthOf(id) {
    const r = polGet(id);
    if (r && r.wealthLevel != null) return clamp(0, 1, +r.wealthLevel);
    return id === "republic" ? 1 : 0.5;
  }
  function committed(mil) {
    const s = Math.max(0, Math.floor(mil ? mil.soldiers : 0));
    if (s <= 0) return 0;
    // (a country of a few thousand people has no divisions: two men in five of a small army are at the front)
    return Math.min(s, clamp(COMMIT_MIN, COMMIT_MAX, Math.round(s * (s < 400 ? COMMIT_SMALL : COMMIT_FRAC))));
  }
  /* WHAT THE MEN RIDE (src/units/vehicles: real crews and benches). The men
     are the crews and the dismounts: the force's own crew plan seats drivers
     first, then gunners and commanders, then the benches.
       rich (wealth >= 0.8)   a mechanised team: an M2 Bradley (3 crew + 6) per
                              nine men, an M1 Abrams (4 crew) for every three
                              Bradleys, and an AH-64 when the nation still has
                              the airframes (three or more aircraft)
       middling (>= 0.5)      Strykers (2 crew + 9) per eleven men and a Humvee
       poor                   technicals (a pickup with a mounted gun) for a
                              third of the men; the rest walk
     Whoever is left over rides an army truck (2 crew + 16): a column that
     drives five kilometres leaves nobody walking behind it. Capped for the
     frame: six carriers, two tanks, five trucks a side. */
  function unitsFor(id, n, mil, light) {
    const wl = light ? Math.min(0.79, wealthOf(id)) : wealthOf(id);                     // (`light`: no armour without shells)
    const out = [];
    let left = n;
    if (n <= 0) return out;
    const add = function (u, k, seats) { if (k > 0) { out.push(u + "*" + k); left -= k * seats; } };
    if (wl >= 0.8) {
      const nb = Math.min(6, Math.floor(n / 9));
      add("m1_abrams", nb ? Math.min(2, Math.floor(nb / 3) + (n >= 30 ? 1 : 0)) : 0, 4);
      add("bradley_ifv", nb, 9);
      if (mil && mil.planes >= 3 && n >= 20) add("ah64_apache", 1, 2);
      if (left > 0) add("fmtv", Math.min(5, Math.ceil(left / 18)), 18);
    } else if (wl >= 0.5) {
      if (n >= 12) add("hmmwv", 1, 5);
      add("stryker_apc", Math.min(6, Math.ceil(left / 11)), 11);
      if (left > 0) add("fmtv", Math.min(5, Math.ceil(left / 18)), 18);
    } else {
      add("technical", Math.min(6, Math.max(1, Math.round(n / 15))), 5);
      if (left > 0) add("m35_truck", Math.min(5, Math.ceil(left / 18)), 18);
    }
    out.push("men*" + n);
    return out;
  }

  /* ============================================================ THE WAR ROAD
     From gate to gate on the city's own roads (systems/roadgraph.js): found
     once per pair, kept while the map's road list is the same one. `s0` and
     `s1` are where each side's army stands ready: Fort Brandt's apron inside
     its gate, the last house of a capital. */
  const ROADS = Object.create(null);
  function wet(x, z) { try { return !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)); } catch (e) { return false; } }
  function gateOf(id, foe) {
    // Frontier has its own fort and none of the other countries: there is a war there when somebody else has an army in it
    // (CBZ.frontier.armyGate(id) -> {x, z}); without one no road, no quarrel, and nobody marches off the map
    const over = CBZ.landing ? CBZ.landing.gate(id, foe) : undefined; if (over !== undefined) return over;
    const FR = CBZ.frontier; if (FR && FR.on) { const Q = CBZ._militaryBase || CBZ.fortPlanBase; const g = id !== "republic" && FR.armyGate ? FR.armyGate(id) : null; if (id !== "republic") return g ? { x: g.x, z: g.z, base: true } : null; return Q && Q.gate ? { x: Q.gate.x, z: Q.gate.z, base: true } : null; }
    // (the plan's own gate: the fort itself is only built when somebody comes near it)
    const B = CBZ.worldPlan && CBZ.worldPlan.brandt, W = PW(), at = function (q) { return W && W.anchorOf ? W.anchorOf(q) : null; };
    if (id === "republic" && B && isFinite(B.gateX)) {
      const e = foe ? at(foe) : null;                                    // (a coup that holds the fort: the country's army comes from the city)
      if (!e || Math.hypot(e.x - B.gateX, e.z - B.z) > 700) return { x: B.gateX - 90, z: B.z, base: true };
    }
    const a = at(id);
    return a && isFinite(a.x) ? { x: a.x, z: a.z, base: false } : null;
  }
  // along the road from its end until the town it starts in is behind you
  function outOfTown(P, s, dir) {
    const R = CBZ.roadGraph, PO = CBZ.polity, at = function (q) { const p = R.pathAt(P, q); let r = null; try { r = PO && PO.of ? PO.of(p.x, p.z) : null; } catch (e) { r = null; } return r && r.kind === "city" ? r.id : null; };
    const home = at(s);
    if (!home) return s;
    for (let d = 40; d < Math.min(2000, P.len * 0.4); d += 40) if (at(s + dir * d) !== home) return s + dir * (d + 40);
    return s + dir * Math.min(300, P.len * 0.2);
  }
  /* A ROAD THAT BREAKS OFF AND GOES ON A FEW METRES FURTHER (two builders' decks
     that do not quite meet; a capital's streets beside its highway) stops a
     search on the graph; an army drives across. The pieces of the network, and
     every place where the end of one comes within GAP metres of another over dry
     land; then the shortest chain of pieces from gate to gate. */
  const GAP = 160;
  function overGaps(G, g0, g1, route) {
    const R = CBZ.roadGraph, N = G.nx.length, of = new Int32Array(N).fill(-1); let n = 0;
    for (let i = 0; i < N; i++) { if (of[i] >= 0) continue; const Q = [i]; of[i] = n; while (Q.length) { const a = G.adj[Q.pop()]; for (let q = 0; q < a.length; q += 3) if (of[a[q]] < 0) { of[a[q]] = n; Q.push(a[q]); } } n++; }
    const piece = function (si) { return of[G.segs[si].na]; }, links = new Map();
    for (let i = 0; i < G.segs.length; i++) {
      const sg = G.segs[i]; if (sg.r.access === "service") continue;
      for (const e of [[sg.ax, sg.az], [sg.bx, sg.bz]]) for (let j = 0; j < G.segs.length; j++) {
        const o = G.segs[j]; if (piece(j) === piece(i) || o.r.access === "service") continue;
        const t = clamp(0, o.len, (e[0] - o.ax) * o.ux + (e[1] - o.az) * o.uz), x = o.ax + o.ux * t, z = o.az + o.uz * t, d = Math.hypot(e[0] - x, e[1] - z); if (d > GAP) continue;
        let water = false; for (let k = 1; k < 5; k++) if (wet(e[0] + (x - e[0]) * k / 5, e[1] + (z - e[1]) * k / 5)) water = true; if (water) continue;
        for (const k of [[piece(i), piece(j), e[0], e[1], x, z], [piece(j), piece(i), x, z, e[0], e[1]]]) { const id = k[0] + ":" + k[1], h = links.get(id); if (!h || d < h.d) links.set(id, { a: k[0], b: k[1], x0: k[2], z0: k[3], x1: k[4], z1: k[5], d: d }); }
      }
    }
    // from the piece one gate stands on to the piece the other does (each gate: the nearest piece, or one a little further that leads there)
    const near = function (g) { const D = new Map(); for (let j = 0; j < G.segs.length; j++) { const o = G.segs[j], t = clamp(0, o.len, (g.x - o.ax) * o.ux + (g.z - o.az) * o.uz), d = Math.hypot(g.x - o.ax - o.ux * t, g.z - o.az - o.uz * t); if (d < 1800 && o.len > 30) { const h = D.get(piece(j)); if (!h || d < h.d) D.set(piece(j), { d: d, x: o.ax + o.ux * t, z: o.az + o.uz * t }); } } return D; };
    const S0 = near(g0), S1 = near(g1), best = new Map(), Q = [];
    S0.forEach(function (v, k) { best.set(k, { c: v.d * 3, from: null, link: null }); Q.push(k); });
    while (Q.length) { Q.sort(function (a, b) { return best.get(b).c - best.get(a).c; }); const k = Q.pop(), c = best.get(k).c; links.forEach(function (l) { if (l.a !== k) return; const h = best.get(l.b), v = c + 100 + l.d * 5; if (!h || v < h.c) { best.set(l.b, { c: v, from: k, link: l }); if (Q.indexOf(l.b) < 0) Q.push(l.b); } }); }
    let end = null, ec = Infinity; S1.forEach(function (v, k) { const h = best.get(k); if (h && h.c + v.d * 3 < ec) { ec = h.c + v.d * 3; end = k; } });
    if (end == null) return null;
    const chain = []; for (let k = end; best.get(k).link; k = best.get(k).from) chain.unshift(best.get(k).link);
    let at = S0.get(chain.length ? chain[0].a : end); const pts = [];
    for (let i = 0; i <= chain.length; i++) { const l = chain[i], to = l ? { x: l.x0, z: l.z0 } : S1.get(end), L = Math.hypot(to.x - at.x, to.z - at.z) < 2 ? { pts: [at, to] } : route(at, to); if (!L) return null; for (const p of L.pts) pts.push(p); if (l) at = { x: l.x1, z: l.z1 }; }
    return { pts: pts, gaps: chain.map(function (l) { return { x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, d: l.d }; }) };
  }
  function warRoad(a, b) {                                        // (an island's begins at the beach they came ashore on: frontier/landings.js)
    const R = CBZ.roadGraph, A = CBZ.city && CBZ.city.arena, roads = A && A.roads;
    if (!R || !R.route || !roads || !roads.length) return null;
    const key = a + "|" + b, had = ROADS[key];
    if (had && had.roads === roads && had.n === roads.length) return had.P ? had : null;
    const O = ROADS[key] = { roads: roads, n: roads.length, P: null, s0: 0, s1: 0 };
    const g0 = gateOf(a, b), g1 = gateOf(b, a);
    if (!g0 || !g1) { delete ROADS[key]; return null; }              // (no gate YET: the bases are the first frames' work. "No road" was remembered for good)
    const G = R.of(roads), try1 = function (p, q) { let L = null; try { L = R.route(G, p, q); } catch (e) { L = null; } return L && L.ok !== false && L.pts && L.pts.length > 1 ? L : null; };
    let L = try1(g0, g1), gaps = [];
    if (!L) { const Q = overGaps(G, g0, g1, try1); if (Q) { L = Q; gaps = Q.gaps; } }
    if (!L) return null;
    const P = R.path(L.pts, L.pts.map(function (p, i) { return i && i < L.pts.length - 1 ? 30 : 0; }), null);
    if (!P || P.len < 400) return null;
    O.P = P; O.gaps = gaps;
    O.s0 = g0.base ? 0 : outOfTown(P, 0, 1);
    O.s1 = g1.base ? P.len : outOfTown(P, P.len, -1);
    if (O.s1 - O.s0 < 300) { O.s0 = 0; O.s1 = P.len; }
    /* FRONTIER'S WAR IS NOT FOUGHT IN ITS TOWNS. Its road runs six kilometres from fort to fort through half the country;
       the front begins at the crossing and has the miles between Salt Flats and the other gate (src/frontier/fort_adar.js). */
    const FR = CBZ.frontier && CBZ.frontier.on ? CBZ.frontier.front : null; if (FR && (a === "kesh" || b === "kesh")) { const m = R.projectS(P, FR.mid.x, FR.mid.z), f = R.projectS(P, FR.from.x, FR.from.z); O.mid = m; O.lo = f < m ? f : O.s0; O.hi = f < m ? O.s1 : f; }
    return O;
  }
  // nobody fights a battle on a bridge or in the sea: forty metres of land either side of the road
  function dry(P, s) {
    const q = CBZ.roadGraph.pathAt(P, s), rx = Math.cos(q.h) * 40, rz = -Math.sin(q.h) * 40;
    return !wet(q.x, q.z) && !wet(q.x + rx, q.z + rz) && !wet(q.x - rx, q.z - rz);
  }
  function frontS(O, position) {
    const t = clamp(0, 1, position), s = O.mid != null ? (t < 0.5 ? O.mid + (O.lo - O.mid) * (1 - 2 * t) * 0.94 : O.mid + (O.hi - O.mid) * (2 * t - 1) * 0.94) : O.s0 + (O.s1 - O.s0) * (0.06 + 0.88 * t);
    for (let d = 0; d < O.P.len; d += 40) {
      if (s - d >= O.s0 && dry(O.P, s - d)) return s - d;
      if (s + d <= O.s1 && dry(O.P, s + d)) return s + d;
    }
    return s;
  }
  /* WHERE THE FRONT IS for sides a and b at `position` (0 = a has lost, 1 = b
     has). No road between them (an island, a map with none): the line between
     the capitals, on the nearest land. */
  function frontAt(a, b, position) {
    const O = warRoad(a, b), t = clamp(0, 1, position == null ? 0.5 : position);
    if (O) { const q = CBZ.roadGraph.pathAt(O.P, frontS(O, t)); return { x: q.x, z: q.z, road: true }; }
    const p = gateOf(a, b), q = gateOf(b, a);
    if (!p || !q) return null;
    const at = function (k) { return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, road: false }; }, k0 = 0.06 + 0.88 * t;
    for (let d = 0; d < 0.9; d += 0.02) {
      const m = at(Math.max(0.03, k0 - d)), n = at(Math.min(0.97, k0 + d));
      if (!wet(m.x, m.z)) return m;
      if (!wet(n.x, n.z)) return n;
    }
    return at(k0);
  }
  function battlePoint(war) {
    const f = war.fronts && war.fronts[0];
    return frontAt(war.sides[0], war.sides[1], f ? f.position : 0.5) || (f ? { x: f.x, z: f.z } : { x: 0, z: 0 });
  }
  /* A PLACE ON A SIDE'S OWN HALF, `back` metres of road behind the front;
     `gate` = where its army leaves home. */
  function placeOf(war, id, back) {
    const O = warRoad(war.sides[0], war.sides[1]), f = war.fronts && war.fronts[0], home = id === war.sides[0] ? -1 : 1, R = CBZ.roadGraph;
    if (O) {
      const s = back === "gate" ? (home < 0 ? O.s0 : O.s1) : clamp(O.s0, O.s1, frontS(O, f ? f.position : 0.5) + home * back), q = R.pathAt(O.P, s), a = R.pathAt(O.P, clamp(0, O.P.len, s - home * 40));
      return { x: q.x, z: q.z, face: { x: a.x, z: a.z }, s: s };
    }
    const pt = battlePoint(war), g = gateOf(id, home < 0 ? war.sides[1] : war.sides[0]) || { x: pt.x + (hashStr(id) % 2 ? 1000 : -1000), z: pt.z }, dx = g.x - pt.x, dz = g.z - pt.z, l = Math.hypot(dx, dz) || 1, d = back === "gate" ? Math.min(l, 1600) : Math.min(back, l);
    return { x: pt.x + dx / l * d, z: pt.z + dz / l * d, face: pt, s: null };
  }

  /* ============================================================ THE SPEC
     The battle, as data: where, who holds, and each side's men. */
  function specFor(war, d, opts) {
    opts = opts || {};
    const W = PW();
    if (!war || war.ended || !W || !W.militaryOf) return null;
    const ids = war.sides.slice();
    const you = opts.you && ids.indexOf(opts.you) >= 0 ? opts.you : null;
    const redId = you || (ids.indexOf(opts.red) >= 0 ? opts.red : ids[0]), blueId = redId === ids[0] ? ids[1] : ids[0];
    const pt = battlePoint(war);
    const f = war.fronts && war.fronts[0];
    const pos = f ? f.position : 0.5;
    // WHO HOLDS: the nation whose ground it is; else the side the line has
    // been pushed back on; else whoever did not start it
    let holder = nationAt(pt.x, pt.z);
    if (ids.indexOf(holder) < 0) holder = pos > 0.52 ? ids[1] : pos < 0.48 ? ids[0] : (war.aggressor === ids[0] ? ids[1] : ids[0]);
    const side = function (id) {
      const mil = W.militaryOf(id), wl = wealthOf(id), n = committed(mil);
      return { id: id, name: shortName(id), full: nameOf(id), n: n, tier: tierOf(mil, wl), guns: gunsOf(wl), units: unitsFor(id, n, mil) };
    };
    const red = side(redId), blue = side(blueId);
    if (!red.n && !blue.n) return null;
    return {
      v: 2, warId: war.id, day: d, ground: groundAt(pt.x, pt.z), where: placeName(pt.x, pt.z) || null,
      x: Math.round(pt.x), z: Math.round(pt.z),
      hold: holder === redId ? "red" : "blue",
      you: you ? "red" : null,
      red: red, blue: blue,
    };
  }

  /* ============================================================ APPLY
     What the battle did to the war. Dead are polwar's soldiers, one for one
     (and, for the republic, the city's finite headcount — polwar's own
     casualties()). The front moves toward the loser by how decisive it was.
     Each country's weariness grows with the fight, its dead in it and losing it. */
  function apply(war, spec, res) {
    const W = PW();
    if (!war || war.ended || !W || !spec || !res) return null;
    const idOf = function (t) { return spec[t].id; };
    const winT = res.winner === "red" || res.winner === "blue" ? res.winner : null;
    const loseT = winT ? (winT === "red" ? "blue" : "red") : null;
    const out = { dead: {}, winner: winT ? idOf(winT) : null, loser: loseT ? idOf(loseT) : null, shift: 0 };
    ["red", "blue"].forEach(function (t) {
      const id = idOf(t), n = Math.max(0, Math.round(res.dead[t] || 0));
      out.dead[id] = n;
      if (n > 0) {
        if (W.casualties) W.casualties(id, n);
        else { const mil = W.militaryOf(id); mil.soldiers = Math.max(0, mil.soldiers - n); mil.warDead = (mil.warDead || 0) + n; }
      }
      war.fatigue[id] = (war.fatigue[id] || 0) + (1 + FATIGUE_MORE * Math.max(0, (res.nth || 1) - 1)) * (FATIGUE_FIGHT + FATIGUE_DEAD * clamp(0, 1, n / Math.max(1, spec[t].n)) + (t === loseT ? FATIGUE_LOSS : 0));
    });
    const d = spec.day != null ? spec.day : day();
    const where = spec.where || null;
    let text;
    if (winT) {
      const lossW = (res.dead[winT] + (res.fled[winT] || 0)) / Math.max(1, spec[winT].n);
      const lossL = (res.dead[loseT] + (res.fled[loseT] || 0)) / Math.max(1, spec[loseT].n);
      const decisive = clamp(0, 1, (lossL - lossW) * 1.4);
      out.shift = res.left ? GIVE : SHIFT_BASE + SHIFT_DECISIVE * decisive;                 // (who breaks off in time loses a stretch of road, not the field)
      const verb = spec.hold === winT ? "holds" : "takes";
      text = res.left ? spec[loseT].name + " pulls back" + (where ? " from " + where : "") + ", " + (out.dead[idOf(loseT)] | 0) + " of its soldiers killed" : spec[winT].name + " " + verb + " the line" + (where ? " at " + where : "") + ", " +
        (out.dead[idOf(loseT)] | 0) + " " + spec[loseT].name + " dead";
    } else {
      text = "Neither side gains ground" + (where ? " at " + where : "");
    }
    war.log.push({ day: d, kind: "battle", text: text, winner: out.winner, dead: out.dead, ground: spec.ground, watched: !!res.watched });
    emit("battle-ended", {
      warId: war.id, winner: out.winner, winnerName: out.winner ? nameOf(out.winner) : null,
      loser: out.loser, loserName: out.loser ? nameOf(out.loser) : null,
      dead: out.dead, where: where, ground: spec.ground, watched: !!res.watched, shift: out.shift, day: d,
      headline: text, text: text,
    });
    // (in no office he reads it like everybody else)
    if (!you() && war.sides.indexOf(home()) >= 0 && CBZ.cityFeed) CBZ.cityFeed(text + ".", null, { app: "news", from: "City Desk" });
    if (winT && out.shift > 0) {
      if (W.pushFront) W.pushFront(war.id, out.winner, out.shift);
    }
    if (W.exhausted) W.exhausted(war);
    return out;
  }
  function startedText(spec) {
    const a = spec[spec.hold === "red" ? "blue" : "red"], b = spec[spec.hold];
    return a.name + " attacks " + b.name + (spec.where ? " at " + spec.where : " on the front");
  }
  function emitStarted(war, spec, watched) {
    const text = startedText(spec);
    emit("battle-started", {
      warId: war.id, a: spec.red.id, aName: nameOf(spec.red.id), b: spec.blue.id, bName: nameOf(spec.blue.id),
      where: spec.where, ground: spec.ground, watched: !!watched, day: spec.day, headline: text, text: text,
    });
  }

  /* ============================================================ THE CAMPAIGN
     One per war, four phases, looked at once a second:
       muster  the order is out; each army's column forms up on its road and goes
       march   both are on the road (or the men who fought are moving up)
       fight   from contact, or from the attacker reaching his start line, until
               a side is gone or broken, FIGHT_CAP is up, or nobody met anybody
       rest    the field is quiet; then what is left of each side is gathered on
               its hulls (never while you are there to see it) and moves up
     A side's men are its FORCES (CBZ.army handles): the column it left with,
     what is left of it, and whatever it sent for since. */
  const CAMP = Object.create(null);     // warId -> campaign
  const T2 = ["red", "blue"];
  let T = 0;                            // s of play (stops when the game does)
  function you() { return CBZ.warroom && CBZ.warroom.nation ? CBZ.warroom.nation() : null; }
  // whose side he is on: the country he holds, or the one whose rifle he took at the front (city/warvolunteer.js).
  // Anybody else is a man in a car: nobody at the front has anything against him
  function sided() { const V = CBZ.warVolunteer; return you() || (V && V.side ? V.side() : null); }
  function hostileTo(id) {
    const me = sided();
    if (!me) {
      const country = CBZ.factions?.militaryCountry?.();
      const war = country && PW()?.activeWarFor?.(country);
      return war && !war.ended && id !== country && war.sides?.includes(id) ? "always" : "never";
    }
    return id === me ? "never" : "always";
  }
  function home() { const W = CBZ.warroom; return W && W.home ? W.home() : you(); }
  // he has signed and is up there: they do not wait for tomorrow (yours does not either)
  function going(C) { const V = CBZ.warVolunteer; return C.mine || !!(V && V.at && V.at(C.war)) || !!(CBZ.smallWar && CBZ.frontier && CBZ.frontier.on && CBZ.smallWar.near(C.war)); }
  function other(t) { return t === "red" ? "blue" : "red"; }
  function near(x, z, r) { const P = CBZ.player; return !!(P && P.pos && Math.hypot(P.pos.x - x, P.pos.z - z) < (r || WATCH_R)); }
  function moving(F) { return !F.gone && !!F.route; }
  // where a force is: its column's lead on the road, else the middle of its men
  function whereIs(F) {
    const cv = F.driver && F.driver.convoy, m = cv && cv.members && cv.members.find(function (q) { return q.state !== "lost"; });
    if (m) return { x: m.x, z: m.z, h: m.h };
    const st = CBZ.army.status(F);
    return st && st.ready ? { x: st.x, z: st.z, h: F.heading } : { x: F.spec.at.x, z: F.spec.at.z, h: F.heading };
  }
  // what a side has: all of it, or (`there`) only what is not still on the road
  function sum(S, there) {
    const o = { ready: S.forces.length > 0, alive: 0, men: 0, vehicles: 0, dead: 0, fled: 0, routed: 0, contact: false, x: 0, z: 0, n: 0 };
    let w = 0;
    for (let i = 0; i < S.forces.length; i++) {
      const F = S.forces[i], q = CBZ.army.status(F);
      if (!q.ready) { if (!F.gone) o.ready = false; continue; }
      if (there && moving(F)) continue;
      o.n++; o.alive += q.alive; o.vehicles += q.vehicles; o.men += q.men; o.dead += q.killed; o.fled += q.fled; o.routed += q.routed;
      if (q.contact) o.contact = true;
      const at = whereIs(F), k = Math.max(0.01, q.men);        // (where the men are: an empty hull draws nobody)
      o.x += at.x * k; o.z += at.z * k; w += k;
    }
    if (w) { o.x /= w; o.z /= w; }
    return o;
  }
  /* ============================================================ THE ORDER
     What a country tells its army, from whoever commands it (the President at
     his map table; the same door for any other side): a standing order, kept
     until the next one.
       attack    they go for the enemy: as soon as they stand, without waiting
                 for the men on the road; out of a trench if they lie in one
       hold      they dig in where they are and let him come. A weaker enemy
                 does not come: then nobody fights and both countries tire
       withdraw  they break off and give up a stretch of road: the fight is
                 lost, but its men are not. Then they hold
     Returns { ok, line } or { ok: false, why }: what the General says. */
  const GIVE = 0.05;             // of the road given up by a withdrawal
  function metres(war, part) { const O = warRoad(war.sides[0], war.sides[1]); return Math.max(100, Math.round((O ? O.s1 - O.s0 : 3000) * 0.88 * part / 100) * 100); }
  function far(m) { const k = Math.round(m / 100) / 10; return m < 950 ? m + " metres" : k === 1 ? "a kilometre" : k + " kilometres"; }
  function order(warId, id, what) {
    const C = CAMP[warId], t = C && T2.find(function (q) { return C.side[q].id === id; }), A = CBZ.army;
    if (!C || !t || C.war.ended) return { ok: false, why: "We're not at war right now, sir." };
    const S = C.side[t], o = C.side[other(t)], q = sum(S), e = sum(o), f = C.war.fronts[0], back = id === C.war.sides[0] ? f.position : 1 - f.position;
    if (!q.men) return { ok: false, why: C.phase === "muster" ? "They're still loading up at the gate, sir. Give them a minute." : "There's nobody at the front to give that order to, sir." };
    if (what === "withdraw" && back <= GIVE + 0.02) return { ok: false, why: "They can't fall back any farther, sir. The gate's right behind them." };
    if (S.cmd === what && what !== "withdraw" || what === "attack" && C.spec && C.spec.hold !== t) { S.cmd = what; return { ok: false, why: what === "attack" ? "They're already attacking, sir." : "They're already dug in, sir." }; }      // (nothing new for them, but it stands: they do not think better of it)
    const fighting = C.phase === "fight", stand = function (F) { return F.ready && !F.gone && !moving(F); };
    S.cmd = what === "withdraw" ? "hold" : what; S.cmdT = T;
    emit("army-ordered", { warId: warId, side: id, order: what, mine: id === you() });
    if (what === "attack") {
      if (fighting) { C.open = true; S.forces.forEach(function (F) { if (stand(F)) { F._dug = false; A.orderForce(F, { type: "attack", at: { x: e.x, z: e.z } }); } }); }
      else if (C.phase === "rest") C.called = Math.min(C.called, T - REST);
      else reform(C);
      const odds = q.men / Math.max(1, e.men);
      return { ok: true, line: odds < 0.7 ? "With " + q.men + " against " + e.men + "? ... Yes, sir." : fighting ? "They're attacking now, sir." : "They'll attack as soon as they get there, sir. They won't wait for the others." };
    }
    if (what === "hold") {
      if (fighting) S.forces.forEach(function (F) { if (stand(F)) digIn(C, t, F, null, { x: e.x, z: e.z }); });
      else if (C.phase === "march") reform(C);
      return { ok: true, line: e.men && e.men < q.men * WEAK ? "They're digging in, sir. But he's weaker than us, so he may not attack." : "They're digging in, sir. We'll let him come to us." };
    }
    // withdraw
    const m = metres(C.war, GIVE), W = PW();
    if (fighting) { call(C, other(t), true); return { ok: true, line: "Yes, sir, we're pulling them back. " + q.men + " men, and " + far(m) + " of road." }; }
    if (W && W.pushFront) W.pushFront(warId, o.id, GIVE);
    if (!C.war.ended) reform(C);
    return { ok: true, line: "They'll pull back " + far(m) + ", sir, and dig in there." };
  }
  const WEAK = 0.7;              // an enemy with less than this of our men does not come at dug-in ones
  // the front or the roles have changed while they are on the road: everybody to his new place
  function reform(C) {
    if (C.phase === "rest" || C.phase === "fight" || !plan(C)) return;
    T2.forEach(function (t) { C.side[t].forces.forEach(function (F) { if (F.ready && !F.gone) toPlace(C, t, F); }); });
  }
  function toPlace(C, t, F) {
    F._dug = false;
    const holds = C.spec.hold === t, to = placeOf(C.war, C.side[t].id, holds ? HOLD_BACK : ATTACK_BACK), w = whereIs(F), d = Math.hypot(w.x - to.x, w.z - to.z), hulls = CBZ.army.status(F).vehicles > 0;
    if (d > 60 && (moving(F) || hulls)) CBZ.army.orderForce(F, { type: "route", route: wayTo(C, w, to), speed: MARCH, dismount: holds });
    else if (d > 60) CBZ.army.orderForce(F, { type: "move", at: { x: to.x, z: to.z }, face: to.face });
    else if (moving(F)) CBZ.army.orderForce(F, { type: "hold", at: { x: w.x, z: w.z }, face: to.face });
  }

  /* A SAVE IN THE MIDDLE OF A WAR (polwar.js serializeWar). For every force of both
     sides: where it is, the hulls and men still standing, whether it is on its way;
     what each side was told; and the dead of a battle that is not over, who are in
     no book yet. Loaded, they stand where they stood. (Only the country's numbers
     were kept: both armies were back at their gates and marched the whole road again.) */
  function pack(war) {
    const C = CAMP[war.id]; if (!C || C.war !== war) return war.camp || null; if (C.kept) return C.kept;
    const o = { ph: C.phase === "fight" ? "fight" : "march", n: C.battles - (C.phase === "fight" ? 1 : 0), hold: C.spec && C.spec.hold, mine: C.mine }; let some = false;
    T2.forEach(function (t) {
      const S = C.side[t], q = sum(S), w = S.owed || { dead: 0, fled: 0 }, open = C.phase === "fight" && S.base;
      o[t] = { id: S.id, cmd: S.cmd || null, dead: open ? q.dead - S.base.dead : w.dead, fled: open ? q.fled - S.base.fled : w.fled, f: [] };
      S.forces.forEach(function (F) {
        if (F.gone) return; const st = CBZ.army.status(F), at = whereIs(F), go = !st.ready || moving(F), u = st.ready ? (st.men > 0 ? rosterLeft(S.id, [F], st.men, C.phase === "fight" && !go) : []) : F.spec.units.slice();
        if (u.length) { some = true; o[t].f.push([Math.round(at.x), Math.round(at.z), u.join(","), go ? 1 : 0]); }
      });
      if (S.cmd) some = true;
    });
    return some ? o : null;
  }
  function resume(C, k) {
    const O = warRoad(C.war.sides[0], C.war.sides[1]), R = CBZ.roadGraph; C.battles = Math.max(0, k.n | 0);
    T2.forEach(function (t) { const s = [k.red, k.blue].find(function (q) { return q && q.id === C.side[t].id; }), S = C.side[t]; S.kept = s && Array.isArray(s.f) ? s.f : []; if (s && s.cmd) S.cmd = s.cmd; S.owed = s && (s.dead > 0 || s.fled > 0) ? { dead: s.dead | 0, fled: s.fled | 0 } : null; });
    if (!C.side.red.kept.length || !C.side.blue.kept.length || !plan(C)) { T2.forEach(function (t) { C.side[t].kept = null; }); return false; }
    if (k.ph === "fight") { const h = k.hold, id = h && k[h] && k[h].id; if (id) C.spec.hold = C.side.red.id === id ? "red" : "blue"; }          // (who lay in the trench lies in it)
    T2.forEach(function (t) {
      const S = C.side[t], holds = C.spec.hold === t, to = placeOf(C.war, S.id, holds ? HOLD_BACK : ATTACK_BACK);
      S.kept.forEach(function (f) {
        let at = { x: +f[0], z: +f[1] }; const stay = k.ph === "fight" && !f[3];                          // (in a battle: right there; on the road: on the road, and on)
        if (!stay && O) { const p = R.pathAt(O.P, clamp(O.s0, O.s1, R.projectS(O.P, at.x, at.z))); at = { x: p.x, z: p.z }; }
        field(C, t, String(f[2]).split(","), at, stay ? { x: at.x, z: at.z, face: to.face } : to, holds, false);
      });
      S.kept = null;
    });
    C.phase = "march"; C.t = T; return true;
  }
  function begin(war) {
    const me = you(), mine = !!me && war.sides.indexOf(me) >= 0, red = mine ? me : war.sides.indexOf(home()) >= 0 ? home() : war.sides[0], blue = red === war.sides[0] ? war.sides[1] : war.sides[0];
    const C = { war: war, mine: mine, phase: "muster", t: T, spec: null, n: 0, battles: 0, day: null, dayGo: true, called: null, contactT: null, t0: null, watched: false, parked: false, refused: 0,
      side: { red: { id: red, forces: [], due: T + MUSTER[mine ? 0 : 1], sent: null, from: null }, blue: { id: blue, forces: [], due: T + MUSTER[1], sent: null, from: null } } };
    // room for two armies: yours come first, and two other nations wait
    if (mine) { for (const k in CAMP) if (!CAMP[k].mine) park(CAMP[k]); }
    else for (const k in CAMP) if (CAMP[k].mine && !CAMP[k].war.ended) C.parked = true;
    C.kept = war.camp || null; war.camp = null;
    CAMP[war.id] = C;
    return C;
  }
  // a war that was counted stands in the world from now on, where war.camp says; and the way back: what has fallen meanwhile is written down
  function raise(war) { if (!war || war.ended || CAMP[war.id] || !war.camp) return false; const C = begin(war); C.side.red.due = C.side.blue.due = T; return true; }
  function fold(war) {
    const C = war && CAMP[war.id]; if (!C) return; if (C.phase === "fight" && C.spec) T2.forEach(function (t) { const q = sum(C.side[t]), n = Math.max(0, q.dead - C.side[t].base.dead); if (n > 0 && PW().casualties) PW().casualties(C.side[t].id, n); });
    clear(C); delete CAMP[war.id]; war.camp = null;
  }
  function clear(C) { T2.forEach(function (t) { C.side[t].forces.forEach(function (F) { CBZ.army && CBZ.army.disband(F); }); C.side[t].forces = []; C.side[t].sent = null; }); }
  function park(C) { clear(C); C.parked = true; C.phase = "muster"; }
  function again(C, wait) { clear(C); C.phase = "muster"; C.t = T; C.side.red.due = C.side.blue.due = T + wait; }
  // the first hull never appears under your eyes: forty seconds' grace, then it goes anyway
  function seen(C, t) {
    const at = placeOf(C.war, C.side[t].id, "gate");
    if (!near(at.x, at.z, 380) || !CBZ.leave || !CBZ.leave.unseen) return false;
    try { return !CBZ.leave.unseen({ x: at.x, y: CBZ.floorAt ? CBZ.floorAt(at.x, at.z, 80) : 0, z: at.z }) && T < C.side[t].due + (CBZ.landing && CBZ.landing.sea(C.war) ? 1e9 : 40); } catch (e) { return false; }
  }
  // what is left of a side's hulls, as a roster (and the trucks the rest of the men need)
  function rosterLeft(id, forces, men, afoot) {
    const R = CBZ.army.realm, by = Object.create(null), out = []; let seats = 0;
    forces.forEach(function (F) {
      (R && F.rf ? R.units(F.rf) : []).forEach(function (u) { if (u.vehicle && !u.dead && u.def) { by[u.def.id] = (by[u.def.id] || 0) + 1; seats += ((u.def.crew && u.def.crew.length) || 2) + (u.def.passengers || 0); } });
    });
    for (const k in by) out.push(k + "*" + by[k]);
    if (men > seats && !afoot) out.push((wealthOf(id) >= 0.5 ? "fmtv*" : "m35_truck*") + Math.min(5, Math.ceil((men - seats) / 18)));
    if (men > 0) out.push("men*" + men);
    return out;
  }
  // a column finds its own way on the roads; where the war's road has a gap it is told both sides of it
  function wayTo(C, at, to) {
    const O = warRoad(C.war.sides[0], C.war.sides[1]), R = CBZ.roadGraph, out = [];
    if (O && O.gaps.length) { const s0 = R.projectS(O.P, at.x, at.z), s1 = R.projectS(O.P, to.x, to.z); O.gaps.map(function (g) { const p = { s: R.projectS(O.P, g.x0, g.z0), x: g.x0, z: g.z0 }, q = { s: R.projectS(O.P, g.x1, g.z1), x: g.x1, z: g.z1 }; return p.s <= q.s ? [p, q] : [q, p]; }).filter(function (g) { return g[0].s > Math.min(s0, s1) && g[1].s < Math.max(s0, s1); }).sort(function (a, b) { return s0 <= s1 ? a[0].s - b[0].s : b[0].s - a[0].s; }).forEach(function (g) { const k = s0 <= s1 ? g : [g[1], g[0]]; out.push({ x: k[0].x, z: k[0].z }, { x: k[1].x, z: k[1].z }); }); }
    out.push({ x: to.x, z: to.z });
    return out;
  }
  function field(C, t, units, at, to, holds, stage) {
    const S = C.side[t], W = PW(), wl = wealthOf(S.id), far = Math.hypot(to.x - at.x, to.z - at.z) > 60;
    const go = far ? { type: "route", route: wayTo(C, at, to), stage: stage ? "road" : null, from: stage ? { x: at.x, z: at.z } : null, speed: MARCH, dismount: !!holds } : { type: "hold", at: { x: to.x, z: to.z }, face: to.face };
    const F = CBZ.army.spawnForce({
      id: C.war.id + ":" + (++C.n) + ":" + t, side: S.id, nation: S.id, hostile: hostileTo(S.id), name: nameOf(S.id),
      units: units, training: tierOf(W.militaryOf(S.id), wl), gun: gunsOf(wl), at: { x: at.x, z: at.z }, face: at.face || to, order: go,
    });
    S.forces.push(F);
    return F;
  }
  const over_ = function (C, t) { return !!(CBZ.landing && CBZ.landing.sea(C.war) && CBZ.landing.them(C.war) === C.side[t].id); };
  // a column leaves home
  function send(C, t, n) {
    const S = C.side[t], W = PW(), mil = W.militaryOf(S.id), have = sum(S).men;
    n = Math.min(Math.round(n), Math.max(0, Math.floor(mil.soldiers) - have), COMMIT_MAX);
    // out of Fort Brandt with what is in its tanks and bunkers (city/basestores.js). A country at war is brought fuel from
    // elsewhere too: with the fort's all gone a third of the column still drives; without its ammunition no armour does
    const st = S.id === "republic" && (gateOf(S.id, C.side[other(t)].id) || {}).base ? CBZ.fortStores : null, fuel = st ? clamp(0, 1, st.fuel()) : 1, ammo = st ? st.ammo() : 1;
    if (fuel < 1) n = Math.max(Math.min(n, COMMIT_MIN), Math.round(n * (0.35 + 0.65 * fuel)));
    if (n <= 0) return null;
    const holds = C.spec && C.spec.hold === t, F = field(C, t, unitsFor(S.id, n, mil, !(ammo > 0)), placeOf(C.war, S.id, "gate"), placeOf(C.war, S.id, holds ? HOLD_BACK : ATTACK_BACK), holds, true);
    const text = shortName(S.id) + (over_(C, t) ? " lands the rest of its army at Port Dawn" : C.battles ? " sends more soldiers to the front" : (S.id === "republic" ? (fuel < 0.6 ? "'s column leaves Fort Brandt short of fuel" : ammo > 0 ? "'s column leaves Fort Brandt" : "'s column leaves Fort Brandt without its tanks") : "'s army is on the road"));
    emit("column-left", { warId: C.war.id, side: S.id, sideName: nameOf(S.id), n: n, mine: S.id === you(), headline: text, text: text });
    return F;
  }
  // the holder goes to ground where his column stopped: a line across the road, hulls behind it (armyrealm.js cwLayout)
  function digIn(C, t, F, at, face) { const w = at || whereIs(F); F._dug = true; CBZ.army.orderForce(F, { type: "hold", dig: true, at: { x: w.x, z: w.z }, heading: Math.atan2(face.x - w.x, face.z - w.z) }); }
  function plan(C) {
    const s = C.spec = specFor(C.war, day(), { you: C.mine ? C.side.red.id : null, red: C.side.red.id }); if (!s) return s;
    // who was told to hold holds, who was told to attack comes; both holding is settled in march()
    const a = C.side.red.cmd, b = C.side.blue.cmd;
    if (a === "hold" || b === "attack") s.hold = "red"; else if (b === "hold" || a === "attack") s.hold = "blue";
    return s;
  }
  /* THE BATTLE BEGINS. The holder digs in where he is (his place, or the bit of
     road they caught him on); the other goes for him. */
  function engage(C) {
    const A = CBZ.army, h = C.spec.hold, a = other(h);
    C.phase = "fight"; C.t = C.t0 = T; C.contactT = null; C.called = null; C.watched = false; C.open = C.quiet = false; C.battles++;
    const H = sum(C.side[h]), AA = sum(C.side[a]), at = { x: H.x, z: H.z };
    T2.forEach(function (t) { const q = t === h ? H : AA; const w = C.side[t].owed || { dead: 0, fled: 0 };
      // (a battle picked up again after a load: those who fell before it are its dead too)
      C.side[t].owed = null; C.side[t].base = { n: Math.max(1, q.men + w.dead + w.fled), dead: q.dead - w.dead, fled: q.fled - w.fled }; C.spec[t].n = C.side[t].base.n; C.side[t].sent = null; });
    C.spec.x = Math.round(at.x); C.spec.z = Math.round(at.z);
    C.side[h].forces.forEach(function (F) { if (!F._dug || moving(F)) digIn(C, h, F, null, { x: AA.x, z: AA.z }); });
    C.side[a].forces.forEach(function (F) { A.orderForce(F, { type: "attack", at: at }); });
    C.day = C.spec.day;
    emitStarted(C.war, C.spec, near(at.x, at.z));
  }
  function fight(C) {
    const r = sum(C.side.red, true), b = sum(C.side.blue, true), q = { red: r, blue: b }, A = CBZ.army, h = C.spec.hold;
    if (near(C.spec.x, C.spec.z)) C.watched = true;
    if ((r.contact || b.contact) && C.contactT == null) C.contactT = T;
    T2.forEach(function (t) {
      const S = C.side[t];
      if (!S.sent && C.contactT != null && going(C)) { const full = committed(PW().militaryOf(S.id)); S.sent = S.base.n < full * 1.15 && send(C, t, Math.min(S.base.n * RESERVE, full * 1.6 - S.base.n)) || true; }
      // they are here: into it
      if (S.sent && S.sent !== true && S.sent.ready && !moving(S.sent) && !S.sent._in) { S.sent._in = true; const o = sum(C.side[other(t)], true); if (t === h) digIn(C, t, S.sent, null, { x: o.x, z: o.z }); else A.orderForce(S.sent, { type: "attack", at: { x: o.x, z: o.z } }); }
    });
    // nobody met anybody for half a minute: the attacker looks again where they are
    const a = other(h);
    if (r.contact || b.contact) C.lookT = T; else if (T - Math.max(C.lookT || 0, C.t0) > 30 && q[h].men > 0) { C.lookT = T; C.side[a].forces.forEach(function (F) { if (F.ready && !moving(F)) A.orderForce(F, { type: "attack", at: { x: q[h].x, z: q[h].z } }); }); }
    const gone = function (o) { return o.men <= 0 || o.men <= o.routed; }, gr = gone(r), gb = gone(b);
    const fought = C.contactT != null ? T - C.contactT : 0, quiet = C.contactT == null && T - C.t0 > QUIET_CAP;
    if (!(gr || gb || fought > FIGHT_CAP || quiet || C.war.ended)) return;
    // THE CALL: who still stands on the field
    let winner = null;
    if (gr && !gb) winner = "blue";
    else if (gb && !gr) winner = "red";
    else if (!quiet) {
      const fr = (r.men - r.routed) / C.side.red.base.n, fb = (b.men - b.routed) / C.side.blue.base.n;
      winner = Math.abs(fr - fb) > 0.15 ? (fr > fb ? "red" : "blue") : C.open ? null : h;              // nobody broke: the line held (both out in the open: nobody's ground)
    }
    call(C, winner, false);
  }
  // the battle is over: what it did to the war, and where everybody goes. `left`: the loser broke off by order
  function call(C, winner, left) {
    const A = CBZ.army, q = { red: sum(C.side.red, true), blue: sum(C.side.blue, true) };
    const R0 = sum(C.side.red), B0 = sum(C.side.blue);
    const res = { nth: C.battles, left: left, winner: winner, watched: C.watched, dead: { red: R0.dead - C.side.red.base.dead, blue: B0.dead - C.side.blue.base.dead }, fled: { red: R0.fled - C.side.red.base.fled, blue: B0.fled - C.side.blue.base.fled } };
    if (!C.war.ended) apply(C.war, C.spec, res);
    C.phase = "rest"; C.t = C.called = T; C.dayGo = false;
    // the winner keeps the ground, the loser falls back up his own road
    T2.forEach(function (t) {
      const S = C.side[t], o = q[t], home = placeOf(C.war, S.id, "gate"), l = Math.hypot(home.x - o.x, home.z - o.z) || 1, d = Math.min(l, left ? 420 : 220);
      S.forces.forEach(function (F) {
        if (moving(F) || !F.ready) return;
        const w = whereIs(F);
        A.orderForce(F, t === winner || !winner ? { type: "hold", at: { x: w.x, z: w.z } } : { type: "withdraw", at: { x: w.x + (home.x - o.x) / l * d, z: w.z + (home.z - o.z) / l * d } });
      });
    });
  }
  /* AFTERWARDS. What is left gets back on its hulls: one force of exactly the
     men and vehicles still standing, on the road by where they were. Only when
     nobody is there to see it; with you on the field they walk. */
  function gather(C, t) {
    const S = C.side[t], still = S.forces.filter(function (F) { return F.ready && !moving(F); }), q = { forces: still }, o = sum(q), O = warRoad(C.war.sides[0], C.war.sides[1]);
    if (!still.length || near(o.x, o.z, 700) || near(C.spec.x, C.spec.z, 700)) return;
    const men = o.men, units = rosterLeft(S.id, still, men);
    still.forEach(function (F) { CBZ.army.disband(F); });
    S.forces = S.forces.filter(function (F) { return still.indexOf(F) < 0; });
    if (men <= 0) return;
    let at = { x: o.x, z: o.z };
    if (O) { const p = CBZ.roadGraph.pathAt(O.P, clamp(O.s0, O.s1, CBZ.roadGraph.projectS(O.P, o.x, o.z))); at = { x: p.x, z: p.z }; }
    const holds = C.spec.hold === t;
    field(C, t, units, at, placeOf(C.war, S.id, holds ? HOLD_BACK : ATTACK_BACK), holds, false);
  }
  function rest(C) {
    const seenIt = near(C.spec.x, C.spec.z, 700), W = PW();
    if (T - C.called < (seenIt ? REST_SEEN : REST) || !going(C) && !C.dayGo) return;
    const m = { red: committed(W.militaryOf(C.side.red.id)), blue: committed(W.militaryOf(C.side.blue.id)) };
    if (!plan(C) || !m.red || !m.blue) { unopposed(C, m); return; }
    C.phase = "march"; C.t = T;
    T2.forEach(function (t) {
      const S = C.side[t];
      gather(C, t);
      S.forces.forEach(function (F) { if (F.ready) toPlace(C, t, F); });        // (one just gathered has its orders)
      const want = m[t] - S.forces.reduce(function (n, F) { const q = CBZ.army.status(F); return n + (q.ready ? q.men : menOf(F)); }, 0);
      if (want >= 6) send(C, t, want);
    });
  }
  function menOf(F) { const m = /men\*(\d+)/.exec(F.roster || ""); return m ? +m[1] : 0; }
  // an army with nobody left to send has nothing between the enemy and home
  function unopposed(C, m) {
    const W = PW(), loser = !m.red ? C.side.red.id : !m.blue ? C.side.blue.id : null;
    C.t = C.called = T; C.dayGo = false;
    if (!loser) { again(C, 60); return; }
    const winner = loser === C.side.red.id ? C.side.blue.id : C.side.red.id;
    C.war.log.push({ day: day(), kind: "battle", text: nameOf(winner) + " advances unopposed", winner: winner, dead: {} });
    if (W && W.pushFront) W.pushFront(C.war.id, winner, SHIFT_BASE + SHIFT_DECISIVE);
  }
  function march(C) {
    const h = C.spec.hold, a = other(h), HS = C.side[h], AS = C.side[a], H = sum(HS), AA = sum(AS), age = T - C.t;
    // no room on the field (somebody else's fight), or the engine never came up
    if (HS.forces.concat(AS.forces).some(function (F) { return F.gone; })) { C.refused++; again(C, 45); return; }
    if (!H.ready || !AA.ready) { if (age > 120) again(C, 60); return; }
    if (!H.men || !AA.men) { if (age > 30) { C.phase = "rest"; C.called = T - REST; C.dayGo = true; } return; }
    // the holders are up first: they dig in while they wait
    HS.forces.forEach(function (F) { if (F.ready && !F._dug && !moving(F) && T - (F._born || (F._born = T)) > 3) { const p = placeOf(C.war, HS.id, HOLD_BACK); digIn(C, h, F, null, p.face); } });
    const up = AS.forces.every(function (F) { return !moving(F); }), dug = HS.forces.some(function (F) { return !moving(F); });
    /* TOLD TO HOLD, AND THE OTHER IS THE WEAKER: he does not run at men who have dug
       in. Nobody fights; after four minutes both countries are a little more tired
       of it, and they look again. */
    if (HS.cmd === "hold" && AS.cmd !== "attack" && AA.men < H.men * WEAK && !H.contact && !AA.contact) {
      if (up && dug && age > 240) { C.war.sides.forEach(function (q) { C.war.fatigue[q] = (C.war.fatigue[q] || 0) + FATIGUE_FIGHT; }); C.phase = "rest"; C.t = C.called = T; C.dayGo = false; C.quiet = true; if (PW().exhausted) PW().exhausted(C.war); }
      return;
    }
    if (H.contact || AA.contact || up && (dug || age > 240) || age > MARCH_CAP) engage(C);
  }
  function muster(C) {
    if (C.parked) { for (const k in CAMP) if (CAMP[k].mine && !CAMP[k].war.ended) return; C.parked = false; C.side.red.due = C.side.blue.due = T + 30; }
    if (!going(C) && !C.dayGo) return;
    if (!CBZ.army || !CBZ.army.spawnForce || !CBZ.roadGraph) return;
    // (over the sea: nobody is on the road there before the beach is taken, frontier/landings.js)
    if (CBZ.landing && CBZ.landing.first(C.war)) { C.kept = null; return; }
    if (C.kept) { const k = C.kept; C.kept = null; if (resume(C, k)) return; }
    if (!C.side.red.forces.length && !C.side.blue.forces.length && T >= Math.min(C.side.red.due, C.side.blue.due)) {
      const W = PW(), m = { red: committed(W.militaryOf(C.side.red.id)), blue: committed(W.militaryOf(C.side.blue.id)) };
      if (!plan(C) || !m.red || !m.blue) { unopposed(C, m); C.side.red.due = C.side.blue.due = T + 120; return; }
    }
    T2.forEach(function (t) { const S = C.side[t]; if (S.forces.length || T < S.due || !C.spec || seen(C, t)) return; send(C, t, committed(PW().militaryOf(S.id))); });
    if (C.side.red.forces.length && C.side.blue.forces.length) { C.phase = "march"; C.t = T; }
  }
  function over(C) {
    if (C.end == null) { C.end = T; T2.forEach(function (t) { C.side[t].forces.forEach(function (F) { if (F.ready && !F.gone) { const w = whereIs(F); CBZ.army.orderForce(F, { type: "hold", at: { x: w.x, z: w.z } }); } }); }); }
    if (T - C.end < CLEAR_AFTER) return;
    if (T - C.end < 900 && T2.some(function (t) { return C.side[t].forces.some(function (F) { const w = whereIs(F); return near(w.x, w.z); }); })) return;
    clear(C); delete CAMP[C.war.id];
  }
  const STEP = { muster: muster, march: march, fight: fight, rest: rest };
  function step(dt) {
    T += dt;
    const me = you(), W = PW(), war = me && W && W.activeWarFor ? W.activeWarFor(me) : null;
    if (war && !war.ended && (!CAMP[war.id] || !CAMP[war.id].mine || CAMP[war.id].war !== war)) { if (CAMP[war.id]) clear(CAMP[war.id]); begin(war); }      // (you are at war: your army moves; also after a load)
    for (const id in CAMP) {
      const C = CAMP[id];
      if (C.war.ended && C.phase !== "fight") { over(C); continue; }
      if (C.mine && (!me || C.war.sides.indexOf(me) < 0)) C.mine = false;                 // (you no longer hold the country: the war goes on without you, a battle a day)
      T2.forEach(function (t) { const how = hostileTo(C.side[t].id); C.side[t].forces.forEach(function (F) { if (F.spec.hostile !== how && CBZ.army.temper) CBZ.army.temper(F, how); }); });      // (he signed, or went home)
      try { STEP[C.phase](C); } catch (e) { console.error("[frontline]", C.phase, e); again(C, 120); }
    }
  }
  if (CBZ.onUpdate) {
    let acc = 0;
    CBZ.onUpdate(46.41, function (dt) { acc += dt; if (acc < 1) return; const s = acc; acc = 0; step(s); });
  }

  /* ============================================================ THE DAY
     polwar's daily tick: a war nobody here commands fights one battle a day.
     A new life has new wars: a campaign whose war is no longer on the books
     goes with it. */
  function foughtOn(war, d) {
    const L = war && war.log;
    if (!L) return false;
    for (let i = L.length - 1; i >= 0; i--) if (L[i] && L[i].kind === "battle" && L[i].day === d) return true;
    return false;
  }
  function dayOfBattle(war) {
    const W = PW();
    for (const id in CAMP) if (W && W.warOf && W.warOf(id) !== CAMP[id].war) { clear(CAMP[id]); delete CAMP[id]; }
    if (!war || war.ended) return false;
    // (in Frontier a war nobody is near is counted, and real where he is: src/frontier/town_wars.js)
    if (CBZ.smallWar && CBZ.smallWar.takes(war)) return CBZ.smallWar.day(war, day());
    (CAMP[war.id] || begin(war)).dayGo = true;
    return true;
  }

  /* ============================================================ THE FRONT
     The President goes. One verb on the Situation Room map (F: Front): the
     front is marked on his map, and he gets there the way he gets anywhere. */
  function canGo() {
    const me = you(), W = PW();
    if (!me) return { ok: false, why: "You're not in charge of the country." };
    const war = W && W.activeWarFor ? W.activeWarFor(me) : null;
    if (!war || war.ended) return { ok: false, why: "We're not at war." };
    return { ok: true, war: war, campaign: CAMP[war.id] || begin(war) };
  }
  function go() {
    const gt = canGo();
    if (!gt.ok) return gt;
    const C = gt.campaign, fight = C.phase === "fight", pt = fight ? C.spec : battlePoint(gt.war), where = placeName(pt.x, pt.z);
    const M = CBZ.fullMap;
    if (M && M.setWaypoint) { try { M.setWaypoint(pt.x, pt.z, "The front"); } catch (e) {} }
    const what = fight ? "They're fighting now" : C.phase === "muster" ? "The convoy's leaving in a minute" : C.battles ? "They're advancing again" : "Both armies are on the road";
    return { ok: true, why: "", line: "It's on your map, sir. " + what + (where ? ", at " + where : "") + "." };
  }

  /* WHAT A MAP NEEDS: the front, and every body of men, where it is this second. */
  function status() {
    const me = home(), W = PW();
    const war = me && W && W.activeWarFor ? W.activeWarFor(me) : null;
    const C = war ? CAMP[war.id] : null;
    if (!C) return { warId: war ? war.id : null, phase: null, front: war ? battlePoint(war) : null, battle: null, columns: [], battles: 0 };
    const cols = [];
    T2.forEach(function (t) {
      C.side[t].forces.forEach(function (F) {
        const q = CBZ.army.status(F); if (!q.ready || q.gone || q.alive <= 0) return; const w = whereIs(F);
        cols.push({ id: F.id, side: C.side[t].id, mine: C.side[t].id === me, x: w.x, z: w.z, h: w.h, men: q.men, vehicles: q.vehicles, dead: q.killed, moving: moving(F), contact: q.contact });
      });
    });
    const f = C.phase === "fight";
    return { warId: war.id, phase: C.phase, front: battlePoint(war), columns: cols, battles: C.battles, order: C.mine ? C.side.red.cmd || null : null, holds: C.spec ? C.side[C.spec.hold].id === me : null,
      battle: f || C.phase === "rest" && !C.quiet && C.battles && T - C.called < 90 ? { day: C.day, x: C.spec.x, z: C.spec.z, called: !f, secs: Math.round(T - C.t0), red: sum(C.side.red), blue: sum(C.side.blue), had: { red: C.side.red.base.n, blue: C.side.blue.base.n },
        fell: { red: Math.max(0, sum(C.side.red).dead - C.side.red.base.dead), blue: Math.max(0, sum(C.side.blue).dead - C.side.blue.base.dead) } } : null };        // (red is always you)
  }

  CBZ.frontline = {
    dayOfBattle: dayOfBattle, specFor: specFor, apply: apply, canGo: canGo, go: go, status: status,
    pack: pack, sided: sided, groundAt: groundAt, unitsFor: unitsFor, foughtOn: foughtOn, frontAt: frontAt, warRoad: warRoad, placeOf: placeOf, HOLD_BACK: HOLD_BACK, ATTACK_BACK: ATTACK_BACK,
    order: order, campaigns: function () { return CAMP; }, raise: raise, fold: fold, _step: step,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = CBZ.frontline;
})();
