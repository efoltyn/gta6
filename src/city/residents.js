/* ============================================================
   city/residents.js: WHO LIVES THERE. (Gang City, Frontier)

   Every home of the world with the people in it, as numbers: no bodies, no
   lists in the save. Who lives behind a door is a function of the door (the
   same name city/neighbours.js gives the tenant of a flat), so the man in 4B
   of a town he has never been to has a name before the town is built, and
   keeps it after.

   THE DEAD STAY DEAD. What has killed people is kept as what it was (a bomb of
   such a size, there, that hour): whoever it killed is asked, not listed. One
   who was killed by himself is kept by name. (w.fallen, w.graves)

     CBZ.residents
       homes()               [{ id, kind, x, z, n, bx, bz, floor, u, town }]
       who(home, i)          { id, name, gender }
       alive(home, i)        and living
       empty(x, z)           a house whose people are all dead
       lost(id)              the flat or house with that id has nobody left
       fall(x, z, R, o, tell) a charge kills whoever is in within R; o.fireR: a nuclear bomb of that fireball.
                             -> { dead, hurt, out, population, names, town }, or tell() gets it some frames on
       down(b, o)            a building has come down on whoever was in
       died(id, name)        one of them, by himself
       passer(x, z, k, g)    somebody of this town who is out in the street now
   Children live there too and are never counted among the dead.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.game) return;
  const F = CBZ.frontier || null;
  const H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; };
  const str = function (s) { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; };
  const NOFLAT = /^(bank|jewelry|hospital|security|carlot|chop|gas|gym|lodging|casino|club|drugs|stripclub|cityhall|police)$/;

  // ---------------------------------------------------------------- the homes
  let HOMES = [], of = null, ln = -1, metros = -1; const AT = new Map(), IDS = new Map();
  const cell = function (x, z) { return Math.round(x) + "," + Math.round(z); };
  function add(h) { if (IDS.has(h.id)) return; h.s = str(h.id) % 100003; IDS.set(h.id, h); HOMES.push(h); const k = cell(h.bx, h.bz), a = AT.get(k); if (a) a.push(h); else AT.set(k, [h]); }
  // one adult, or two
  const pair = function (id) { return H(str(id) % 9973, 3, 0x51a) < 0.55 ? 2 : 1; };
  function house(x, z, town) { const id = "house:" + x + "," + z; add({ id: id, kind: "house", x: x, z: z, bx: x, bz: z, n: pair(id), town: town }); }
  /* a block: flats on every storey over the hall or the shop, two or more a storey. One in seven stands empty.
     (their ids are the doors': city/interior_programs.js) */
  function block(x, z, w, d, st, ground, town) {
    const per = Math.max(2, Math.min(12, Math.round(w * d / 85)));
    for (let k = ground; k < st; k++) for (let n = 0; n < per; n++) {
      const id = "apt:" + Math.round(x) + "_" + Math.round(z) + ":" + k + ":" + n; if (H(str(id) % 9973, 5, 0x51b) < 0.14) continue;
      add({ id: id, kind: "flat", x: x, z: z, bx: x, bz: z, n: pair(id), floor: k, u: n, town: town });
    }
  }
  function over(x, z, town) { const id = "over:" + Math.round(x) + "_" + Math.round(z); add({ id: id, kind: "over", x: x, z: z, bx: x, bz: z, n: pair(id), town: town }); }
  function lot(l, town) {
    const b = l.building; if (!b || !(b.w > 0 && b.d > 0) || b.park) return;
    const x = Number.isFinite(b.ox) ? b.ox : l.cx, z = Number.isFinite(b.oz) ? b.oz : l.cz, st = b.storeys | 0 || 1;
    if (b.home || b.resBlock || b._house || l.kind === "home") { if (st >= 3 && !(b._house && b._house.use === "house")) block(x, z, b.w, b.d, st, 1, town); else house(x, z, town); }
    else if ((b.shop || b.vendorSpot) && st > 1 && st < 4 && !NOFLAT.test(l.kind || "")) over(x, z, town);
  }
  /* Written down a few at a time as soon as the city stands (a planned city has nine thousand buildings), and to
     the end at once when somebody asks before that. */
  let work = null;
  function build() { start(); if (work) { while (!work.next().done); work = null; } return HOMES; }
  if (CBZ.onUpdate) { let t = 0; CBZ.onUpdate(41.96, function (dt) { if (CBZ.game.mode !== "city") return; if (work) { if (work.next().done) work = null; } else if ((t += dt || 0) > 3) { t = 0; start(); } }); }
  function start() {
    const A = CBZ.city && CBZ.city.arena; if (!A) return;
    const X = A.annex || {}, L = [A.lots, A.homeLots, X.lots, X.homeLots]; let n = 0; for (const a of L) if (Array.isArray(a)) n += a.length;
    const M = CBZ.metroCities || []; let m = 0; for (const c of M) m += c && c.plan && c.plan.bldgs ? c.plan.bldgs.length : 0;
    if (of === A && ln === n && metros === m) return;
    of = A; ln = n; metros = m; HOMES = []; AT.clear(); IDS.clear(); work = write(L, M);
  }
  function* write(L, M) {
    let k = 0; const some = function () { return ++k % 120 === 0; };
    // Frontier's towns off their plans: a town is there before it is built
    const R = [];
    if (F && F.layoutOf) for (let i = 0; i < (F.places || []).length; i++) {
      const p = F.places[i], lay = F.layoutOf(i); if (!lay) continue; yield; const r = lay.rect; R.push(r);
      for (const l of lay.lots) { const st = l.pick.storeys | 0 || 1; if (l.pick.lotKind === "home") { if (st >= 3) block(l.cx, l.cz, l.w, l.d, st, 1, p[0]); else house(l.cx, l.cz, p[0]); } else if (st > 1 && st < 4 && !NOFLAT.test(l.pick.shopKind || "")) over(l.cx, l.cz, p[0]); }
    }
    const near = function (x, z) { if (!F || !F.places) return null; let b = null, bd = 420; for (const p of F.places) { const d = Math.hypot(p[1] - x, p[2] - z); if (d < bd) { bd = d; b = p[0]; } } return b; };
    const seen = new Set();
    for (const a of L) if (Array.isArray(a)) for (const l of a) {
      if (!l || seen.has(l)) continue; seen.add(l); if (R.some(function (r) { return l.cx > r.minX && l.cx < r.maxX && l.cz > r.minZ && l.cz < r.maxZ; })) continue;
      lot(l, near(l.cx, l.cz)); if (some()) yield;
    }
    // the planned cities: one row a building (n: everybody in it)
    for (const c of M) { const P = c && c.plan; if (!P || !P.bldgs) continue; for (let i = 0; i < P.bldgs.length; i++) {
      if (some()) yield; const b = P.bldgs[i];
      const fa = (b.w || 0) * (b.d || 0) * (b.st || 1), u = b.type === "house" ? 1 : b.type === "row" ? (b.st >= 3 ? 2 : 1) : b.type === "apt" ? Math.round(fa / 85) : b.type === "tower" ? Math.round(fa * 0.35 / 95) : 0; if (!u) continue;
      add({ id: b.type === "house" ? "house:" + b.x + "," + b.z : "metro:" + c.name + ":" + (b.id != null ? b.id : "i" + i), kind: b.type === "house" ? "house" : "metro", x: b.x, z: b.z, bx: b.x, bz: b.z, n: b.type === "house" ? pair("house:" + b.x + "," + b.z) : Math.max(1, Math.round(u * 1.55)), town: c.name }); } }
  }

  // ---------------------------------------------------------------- the people
  function who(h, i) {
    const pairNo = i >> 1, id = pairNo ? h.id + "#" + pairNo : h.id, U = { id: id, n: h.u | 0, floor: (h.floor | 0) + pairNo };
    const NB = CBZ.cityNeighbours, a = NB ? NB.who(h.bx, h.bz, U) : { name: null, gender: "m" }; if (!(i & 1)) return { id: h.id, name: a.name, gender: a.gender };
    // (the other one has the same surname: city/neighbours.js couple())
    const g = a.gender === "f" ? "m" : "f"; let nm = null; try { nm = CBZ.cityMintName && CBZ.seedStream ? CBZ.cityMintName(CBZ.seedStream("tenant:" + id + ":other"), g) : null; } catch (e) { nm = null; }
    return { id: h.id, name: nm && a.name ? nm.split(" ")[0] + " " + String(a.name).split(" ").pop() : nm, gender: g };
  }
  // is he in at that hour. Two in three have work and are out by day; an evening in six is spent somewhere else
  function inAt(h, i, hr, day) {
    const a = H(h.s, i, 0x51c), s = 7 + 2.5 * H(h.s, i, 0x51d), e = s + 8.5 + 1.5 * H(h.s, i, 0x51e);
    if (a < 0.65 && hr > s && hr < e) return false; if (hr > 18.5 && hr < 23 && H(h.s + (day | 0) * 1.3, i, 0x51f) < 0.17) return false; return true;
  }
  const today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };

  // ---------------------------------------------------------------- the dead
  const mem = {};
  function book() { let w = null; try { w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; } catch (e) { w = null; } w = w || mem; if (!Array.isArray(w.fallen)) w.fallen = []; if (!w.graves) w.graves = {}; return w; }
  const lethal = function (e, d) { return e.k === "n" ? (CBZ.nukeLethalAt ? CBZ.nukeLethalAt(d, e.f) : d < e.r ? 1 : 0) : d < e.r ? 1 : 0; };
  function hit(e, h, i) {
    if (e.k === "b") return Math.abs(h.bx - e.x) < 1.5 && Math.abs(h.bz - e.z) < 1.5 && inAt(h, i, e.h, e.d);
    const d = Math.hypot(h.x - e.x, h.z - e.z); if (d > e.r) return false;
    if (e.k === "c" && !inAt(h, i, e.h, e.d)) return false;      // (a charge kills whoever is in; under a nuclear bomb the whole town is)
    if (h.kind === "metro") return i < Math.round(h.n * lethal(e, d));      // (hundreds in one building: a share of them, not a roll each)
    return H(h.s + i * 1.7, e.s, 0x520) < lethal(e, d);
  }
  function alive(h, i, W) { W = W || book(); const g = W.graves[h.id]; if (g && g.indexOf(i) >= 0) return false; for (const e of W.fallen) if (hit(e, h, i)) return false; return true; }
  const left = function (h) { const W = book(); let n = 0; for (let i = 0; i < h.n; i++) if (alive(h, i, W)) n++; return n; };
  const lostAt = new Map(); let lostSig = "", lostOf = null;
  const none = function (h) { const W = book(), sig = (W.fn | 0) + ":" + (W.gn | 0); if (sig === "0:0") return false; if (sig !== lostSig || lostOf !== W) { lostSig = sig; lostOf = W; lostAt.clear(); } let v = lostAt.get(h.id); if (v == null) lostAt.set(h.id, v = left(h) === 0); return v; };
  const quiet = function () { const W = book(); return !W.fn && !W.gn; };      // (nobody has died: nothing to look up)
  function empty(x, z) { if (quiet()) return false; build(); const a = AT.get(cell(x, z)); return !!a && a.length === 1 && a[0].kind !== "metro" && none(a[0]); }
  function lost(id) { if (quiet()) return false; build(); const h = IDS.get(id); return !!h && none(h); }
  function bury(h, i) { const W = book(), g = W.graves[h.id] || (W.graves[h.id] = []); if (g.indexOf(i) < 0) { g.push(i); W.gn = (W.gn | 0) + 1; } }
  function died(id, name) { build(); const h = IDS.get(id); if (!h) return false; for (let i = 0; i < h.n; i++) if (who(h, i).name === name) { bury(h, i); return true; } return false; }

  /* whoever of a home has a body just now is not asked here: the blast finds the body. (home id -> names) */
  function bodies() { const m = new Map(), L = CBZ.fitoutTenants ? CBZ.fitoutTenants() : []; for (const p of L) { const id = p && p._home && p._home.id; if (id) { const a = m.get(id); if (a) a.push(p.name); else m.set(id, [p.name]); } } return m; }
  /* What it killed is written down at once (e); who that was, how many and their names is read off the homes, and a
     homes' list of nine thousand is read over some frames (jobs, below). So only what came BEFORE it is asked. */
  function reap(e, L) { const it = reapSteps(e, L); let q = it.next(); while (!q.done) q = it.next(); return q.value; }
  function* reapSteps(e, L) {
    const now = book(), W = { graves: now.graves, fallen: now.fallen.slice() }; let seen = 0; now.fallen.push(e); if (now.fallen.length > 200) now.fallen.shift();
    const B = bodies(), met = CBZ.game.cityNeighbours || {}, top = [], hr = e.h, day = e.d; let dead = 0, hurt = 0, out = 0, population = 0, town = null, td = 1e18; const by = {};
    const downs = W.fallen.filter(function (o) { return o.k === "b"; }); let away = null;      // (of twenty-four people, how many are out at this hour)
    const note = function (h, i, d) {
      const q = { h: h, i: i, d: d, rank: met[h.id] && met[h.id].met ? 4 : 0 }, z = top[top.length - 1];
      if (top.length < 6 || q.rank > z.rank || q.rank === z.rank && d < z.d) { top.push(q); top.sort(function (a, b) { return b.rank - a.rank || a.d - b.d; }); if (top.length > 6) top.pop(); }
    };
    for (const h of L) {
      if (++seen % 16 === 0) yield;
      const d = Math.hypot(h.x - e.x, h.z - e.z); if (d < td) { td = d; town = h.town; }
      population += h.n; const has = B.get(h.id); if (e.k === "c" && (has || h.kind === "flat" || h.kind === "metro")) continue;      // (a charge in a hall is not the whole block; and who is seen in there is hit as a body)
      if (h.kind === "metro" && e.k === "n" && !W.graves[h.id] && !downs.some(function (o) { return Math.abs(h.bx - o.x) < 1.5 && Math.abs(h.bz - o.z) < 1.5; })) {
        let was = 0; for (const o of W.fallen) if (o.k === "n") { const q = Math.hypot(h.x - o.x, h.z - o.z); if (q <= o.r) was = Math.max(was, Math.round(h.n * lethal(o, q))); }
        const all = Math.max(was, Math.round(h.n * lethal(e, d))), k = all - was;
        if (away == null) { away = 0; for (let i = 0; i < 24; i++) if (!inAt(h, i, hr, day)) away++; }
        dead += k; out += k * away / 24; hurt += Math.round((h.n - all) * 0.5); if (k) { by[h.town] = (by[h.town] | 0) + k; note(h, was, d); }
        continue;
      }
      for (let i = 0; i < h.n; i++) {
        if (!hit(e, h, i)) { if (e.k === "n" && H(h.s + i * 2.3, e.s, 0x522) < 0.5 && alive(h, i, W)) hurt++; continue; }
        if (!alive(h, i, W)) continue; if (has && has.indexOf(who(h, i).name) >= 0) continue;
        dead++; if (h.town) by[h.town] = (by[h.town] | 0) + 1; if (!inAt(h, i, hr, day)) out++;
        note(h, i, d);
      }
    }
    if (!dead) { const i = now.fallen.indexOf(e); if (i >= 0) now.fallen.splice(i, 1); }
    let bt = null; for (const k in by) if (!bt || by[k] > by[bt]) bt = k;
    return { dead: dead, hurt: hurt, out: Math.round(out), population: population, town: nowNamed(bt || town), names: top.map(function (q) { return { name: who(q.h, q.i).name, rank: q.rank }; }).filter(function (q) { return q.name; }) };
  }
  // (a town may have been given another name since: frontier/land.js rename)
  function nowNamed(t) { const i = F && F.places ? F.places.findIndex(function (p) { return p[0] === t; }) : -1, q = i >= 0 && F.towns && F.towns[i]; return q && q.name || t; }
  const round = function (n) { return Math.round(n * 10) / 10; };
  const under = function (x, z, R) { return HOMES.filter(function (h) { return Math.abs(h.x - x) <= R && Math.abs(h.z - z) <= R; }); };
  // (tell: a big one. It is called when everybody has been found, some frames from now)
  const jobs = [];
  if (CBZ.onAlways) CBZ.onAlways(41.97, function () {
    const j = jobs[0]; if (!j) return; if (j.W !== book()) { jobs.shift(); return; }
    if (work) { if (work.next().done) work = null; return; }
    if (!j.it) { j.it = reapSteps(j.e, under(j.e.x, j.e.z, j.e.r)); return; }
    const t = performance.now(); let q; do q = j.it.next(); while (!q.done && performance.now() - t < 2); if (q.done) { jobs.shift(); j.tell(q.value); }
  });
  function fall(x, z, R, o, tell) {
    o = o || {}; const e = { k: o.fireR > 0 ? "n" : "c", x: round(x), z: round(z), r: round(R), s: (book().fn = (book().fn | 0) + 1), h: round(hour()), d: today() }; if (o.fireR > 0) e.f = o.fireR;
    if (tell) { start(); jobs.push({ e: e, W: book(), tell: tell }); return null; }
    build(); return reap(e, under(x, z, R));
  }
  /* a building came down on them */
  function down(b, o) {
    if (!b) return null; build(); const x = Number.isFinite(b.ox) ? b.ox : b.x, z = Number.isFinite(b.oz) ? b.oz : b.z, L = AT.get(cell(x, z)); if (!L) return null;
    const W = book(); W.fn = (W.fn | 0) + 1;
    const r = reap({ k: "b", x: round(x), z: round(z), h: round(hour()), d: today() }, L);
    if (r.dead && CBZ.cityRoll) CBZ.cityRoll({ cause: "collapse", x: x, z: z, n: r.dead, names: r.names, byPlayer: !!(o && o.byPlayer), place: r.town });
    return r;
  }
  /* SOMEBODY IN THE STREET is somebody of this town. k: any number that is his alone */
  const taken = new Set(); let here = null;
  function passer(x, z, k, gender) {
    const L = build(); let t = null, bd = 1e18; if (here && here.L === L && Math.hypot(here.x - x, here.z - z) < 60) { t = here.t; bd = here.bd; } else for (let i = 0; i < L.length; i += 3) { const d = (L[i].x - x) * (L[i].x - x) + (L[i].z - z) * (L[i].z - z); if (d < bd) { bd = d; t = L[i].town; } }
    here = { L: L, x: x, z: z, t: t, bd: bd };
    if (bd > 9e6 || !L.length) return null; const W = book(), hr = hour(), day = today(), from = Math.floor(H(k, 11, 0x521) * L.length);
    for (let pass = 0; pass < 2; pass++) for (let q = 0; q < L.length; q++) {
      const h = L[(from + q) % L.length]; if (h.town !== t || h.kind === "metro" && q > 400) continue;
      for (let i = 0; i < Math.min(h.n, 8); i++) { const key = h.id + "|" + i; if (taken.has(key) || !pass && inAt(h, i, hr, day) || !alive(h, i, W)) continue; const w = who(h, i); if (gender && w.gender !== gender) continue; if (taken.size > 3000) taken.clear(); taken.add(key); return { id: h.id, i: i, name: w.name, gender: w.gender, bury: function () { bury(h, i); } }; }
    }
    return null;
  }
  CBZ.residents = { homes: build, who: who, inAt: inAt, alive: alive, left: left, empty: empty, lost: lost, fall: fall, down: down, died: died, passer: passer, at: function (x, z) { build(); return AT.get(cell(x, z)) || []; }, byId: function (id) { build(); return IDS.get(id) || null; } };
})();
