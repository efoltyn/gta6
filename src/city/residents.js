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
       at(h, i, hour, day)   where he is by the clock (below)     here(h, i)  and as far as one can see it from the street
       someone(x, z, o)      one who is out and has no body yet   body(key, ped)  he has one now (null: no more)
       census()              how many people each town has, and what they do at an hour
       unit(bx, bz, U)       the home behind the door of a flat   lease(id, ped)  somebody of the city has taken it
   Children live there too and are never counted among the dead.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.game) return;
  // (asked each time: this file is read long before src/frontier/world.js makes it, and what was kept here was "none")
  const land = function () { return CBZ.frontier || null; };
  const H = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; };
  const str = function (s) { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; };
  const NOFLAT = /^(bank|jewelry|hospital|security|carlot|chop|gas|gym|lodging|casino|club|drugs|stripclub|cityhall|police)$/;

  // ---------------------------------------------------------------- the homes
  let HOMES = [], of = null, ln = -1, metros = -1, AT = new Map(), IDS = new Map(), WORKS = new Map(), T = null;      // (T: the list that is being written, beside the one in use)
  const cell = function (x, z) { return Math.round(x) + "," + Math.round(z); };
  function add(h) { const I = T ? T.IDS : IDS, A = T ? T.AT : AT; if (I.has(h.id)) return; h.s = str(h.id) % 100003; I.set(h.id, h); (T ? T.HOMES : HOMES).push(h); const k = cell(h.bx, h.bz), a = A.get(k); if (a) a.push(h); else A.set(k, [h]); }
  // one adult, or two
  const pair = function (id, town) {
    const profile = land()?.populationOf?.(town);
    return H(str(id) % 9973, 3, 0x51a) < (profile ? profile.pair : 0.55) ? 2 : 1;
  };
  function house(x, z, town) { const id = "house:" + x + "," + z; add({ id: id, kind: "house", x: x, z: z, bx: x, bz: z, n: pair(id, town), town: town }); }
  /* THE HOUSE AS IT WILL STAND. A town's lot is a record from the start and a building when one comes near (city/towngen.js):
     its measures, its storeys, its door and its name are there, and they are all the two planners need, city/res_plan.js
     for a block of flats and city/house_plan.js for whatever lets rooms. Their flats and beds are counted, not guessed. */
  const REAL = new Map();                                    // building -> its real doors, once it stands (unit)
  function shell(l) {
    const b = l.building, w = b.w || l.w, d = b.d || l.d, o = b.door || {}, nx = Math.sign(Math.round(o.nx || 0)), nz = Math.sign(Math.round(o.nz || 0)) || (nx ? 0 : 1), x = at0(b.ox, b.x, l.cx), z = at0(b.oz, b.z, l.cz), st = b.storeys | 0 || 1;
    // (which side the door is on: where its point lies, whichever way its normal was written)
    const s = ((o.x || 0) - x) * nx + ((o.z || 0) - z) * nz < 0 ? -1 : 1, b2 = { name: b.name, w: w, d: d, storeys: st, FH: b.FH || 3.2, wt: b.wt != null ? b.wt : 0.4, ox: x, oz: z, side: b.side, home: b.home, colliders: [], localDoor: { x: nx * s * w / 2, z: nz * s * d / 2, nx: -nx * s, nz: -nz * s }, floorTops: [], hangar: b.hangar, megaDeck: b.megaDeck };
    for (let k = 0; k <= st; k++) b2.floorTops.push(k * b2.FH); return b2;
  }
  const at0 = function (a, b, c) { return Number.isFinite(a) ? a : Number.isFinite(b) ? b : c; };
  // flats from storey `ground` up: somebody in every one that is laid out, in six of seven where nobody knows how many there are
  function* block(l, ground, town, room) {
    const b = l.building, x = at0(b.ox, b.x, l.cx), z = at0(b.oz, b.z, l.cz), st = b.storeys | 0 || 1, L = REAL.get(cell(x, z)); if (L) { L.forEach(function (h) { h.town = town; add(h); }); return; }
    const B = shell(l); if (CBZ.cityStairPlan) try { B.stairPlan = CBZ.cityStairPlan(B) || null; } catch (e) { B.stairPlan = null; }
    for (let k = ground; k < st; k++) {
      let P = null; try { P = CBZ.resPlan ? CBZ.resPlan(B, k) : null; } catch (e) { P = null; }
      const U = P ? P.units.filter(function (u) { return u.kind === "flat"; }) : null, per = U ? U.length : k ? Math.max(1, Math.round(B.w * B.d / 110)) : 0;
      for (let n = 0; n < per; n++) {
        const id = "apt:" + Math.round(x) + "_" + Math.round(z) + ":" + k + ":" + n; let none = H(str(id) % 9973, 5, 0x51b) < 0.14;
        if (U && CBZ.fitoutUnitPlan && !room) try { const q = CBZ.fitoutUnitPlan(Object.assign({ id: id, n: n, floor: k, y: k * B.FH }, U[n]), 0); if (q) none = false; } catch (e) { /* the share, then */ }
        if (!none || room) add({ id: id, kind: room ? "room" : "flat", x: x, z: z, bx: x, bz: z, n: room ? 1 : pair(id, town), floor: k, u: n, town: town });
      }
      yield;
    }
  }
  /* A small house of rooms (city/house_plan.js): an inn's, with somebody who passes through in each; a bunkhouse, two to a room;
     flats of a room or two. The one who lives in it is found by the room: the fit-out asks byId(roomId(...)). */
  const roomId = function (use, x, z, k, i) { return use + ":" + Math.round(x) + "_" + Math.round(z) + ":" + k + ":" + i; };
  function rooms(l, town) {
    const b = l.building, x = at0(b.ox, b.x, l.cx), z = at0(b.oz, b.z, l.cz); let P = b._house || null; if (!P && CBZ.cityHouse) { const B = shell(l); try { P = CBZ.cityHouse.plan(B, Object.assign({}, l, { building: B })); } catch (e) { P = null; } }
    if (!P || !P.floors || P.use === "house" || P.use === "farm") return false; const lets = P.use === "inn" && CBZ.cityLodgingLets ? CBZ.cityLodgingLets(P) : null; let n = 0;
    P.floors.forEach(function (f, k) { f.rooms.forEach(function (q, i) {
      const beds = P.use === "inn" ? (q.type === "guest" && !(lets && lets.n === q.n) ? 1 : 0) : q.type === "bunks" ? 2 : q.type === "cubicle" || q.type === "flatstudio" || q.type === "bed" ? 1 : 0;
      for (let j = 0; j < beds; j++) { n++; add({ id: roomId(P.use === "inn" ? "inn" : "bunk", x, z, k, i + (j ? "." + j : "")), kind: P.use === "inn" ? "room" : "bunk", x: x, z: z, bx: x, bz: z, n: 1, floor: k, u: i, town: town }); }
    }); });
    return n > 0;
  }
  /* A flat that stands (city/fitout_plans.js fitoutTenancy): its own door, its own number. The doors guessed off the plan go */
  // (o.kind "room": a hotel's, an inn's or a motel's, let by the night)
  function unit(bx, bz, U, o) {
    const k = cell(bx, bz), had = IDS.get(U.id), room = !!(o && o.kind === "room"); if (had && had.real) { had.U = U; return had; }
    let L = REAL.get(k), town = had ? had.town : null; if (!L) { REAL.set(k, L = []); const a = AT.get(k) || []; if (a[0]) town = a[0].town; const out = new Set(a); HOMES = HOMES.filter(function (h) { return !out.has(h); }); for (const h of a) IDS.delete(h.id); AT.delete(k); NEAR.length = 0; }
    else if (L[0]) town = L[0].town;
    const h = { id: U.id, kind: o && o.kind || "flat", real: true, U: U, x: bx, z: bz, bx: bx, bz: bz, motel: !!(o && o.motel), n: room ? 1 : pair(U.id, town), floor: U.floor | 0, u: U.n | 0, town: town }; L.push(h); const t = T; T = null; add(h); T = t; return h;
  }
  const NEAR = [];
  function over(x, z, town) { const id = "over:" + Math.round(x) + "_" + Math.round(z); add({ id: id, kind: "over", x: x, z: z, bx: x, bz: z, n: pair(id, town), town: town }); }
  // whose upper floors nobody lives on
  const NONE = /^(bank|gas|cityhall|police)$/;
  function* lot(l, town) {
    const b = l.building; if (!b || b.park || b.abandoned || b.fuelStation || b.motelOf || l.demolished || !((b.w || l.w) > 0 && (b.d || l.d) > 0)) return;
    const x = at0(b.ox, b.x, l.cx), z = at0(b.oz, b.z, l.cz), st = b.storeys | 0 || 1, own = !!l.town;       // (own: a town's lot, city/towngen.js)
    if (b.home || b.resBlock || b._house || l.kind === "home") {
      if (l._gang) return;                                                                          // (a crew has it: city/gangmansion.js)
      if (l.kind === "home" && l.outskirtsId) { house(x, z, town); return; }
      if (st >= (own ? 4 : 3) && !(b._house && b._house.use === "house") && !b.isHouse || st > 1 && /^apartments$/i.test(b.name || "") && !b.isHouse) { yield* block(l, 0, town, /hotel/i.test(b.name || "")); return; }
      if (!own || !rooms(l, town)) house(x, z, town); return;
    }
    if (!(b.shop || b.vendorSpot)) return;
    if (l.kind === "lodging") { if (!rooms(l, town)) over(x, z, town); return; }
    if (own) { if (st > 1 && !NONE.test(l.kind || "")) yield* block(l, 1, town); }
    else if (st > 1 && st < 4 && !NOFLAT.test(l.kind || "")) over(x, z, town);
  }
  /* Written down a few at a time as soon as the city stands (a planned city has nine thousand buildings), and to
     the end at once when somebody asks before that. */
  let work = null, hands = null;
  const next = function () { let q; T = work.T; try { q = work.it.next(); } finally { T = null; } if (q.done) { const t = work.T; work = null; take(t); } return q.done; };
  // the new list is whole: it takes the place of the old one, with every door that is a real one by now
  function take(t) {
    REAL.forEach(function (L, k) { const a = t.AT.get(k); if (!a || a.every(function (h) { return h.real; })) return; const out = new Set(a); t.HOMES = t.HOMES.filter(function (h) { return !out.has(h); }); a.forEach(function (h) { t.IDS.delete(h.id); }); t.AT.set(k, L.slice()); for (const h of L) { h.town = a[0].town; t.IDS.set(h.id, h); t.HOMES.push(h); } });
    HOMES = t.HOMES; AT = t.AT; IDS = t.IDS; WORKS = t.WORKS; SEEN = t.seen; NEAR.length = 0; HABITS.fill(null); hands = staffing(HOMES);
  }
  /* Who works in which shop, looked through once: city/homeward.js asks when one comes near it */
  let STAFF = null;
  function* staffing(L) { const M = new Map(); let k = 0; for (const h of L) { if (h.kind === "metro" || h.kind === "room") continue; for (let i = 0; i < h.n; i++) { const o = busy(h, i) < 0.74 ? workOf(h, i) : null; if (o && o.k) { const a = M.get(o.k); if (!a) M.set(o.k, [[h, i, o]]); else if (a.length < 4) a.push([h, i, o]); } } if (++k % 40 === 0) yield; } STAFF = M; }
  // (behind the loading card, a piece at a time: whoever asks in play finds it whole)
  if (CBZ.beforePlay) CBZ.beforePlay(function* () { start(); let k = 0; while (work) { next(); if (++k % 6 === 0) yield; } while (hands) { if (hands.next().done) hands = null; yield; } });
  function build() { start(); while (work) next(); return HOMES; }
  if (CBZ.onUpdate) { let t = 0; CBZ.onUpdate(41.96, function (dt) {
    if (CBZ.game.mode !== "city") return; if (!work && !hands) { if ((t += dt || 0) > 3) { t = 0; start(); } return; }
    const t0 = performance.now(); do { if (work) next(); else if (hands.next().done) hands = null; } while ((work || hands) && performance.now() - t0 < 1.5);
  }); }
  const NO_TOWNS = [], lengthOf = function (a) { return Array.isArray(a) ? a.length : 0; };
  function start() {
    const A = CBZ.city && CBZ.city.arena; if (!A) return;
    const X = A.annex, len = lengthOf; let n = len(A.lots) + len(A.homeLots); if (X) n += len(X.lots) + len(X.homeLots);
    const M = CBZ.metroCities || NO_TOWNS; let m = 0; for (let i = 0; i < M.length; i++) { const c = M[i]; m += c && c.plan && c.plan.bldgs ? c.plan.bldgs.length : 0; }
    if (of === A && ln === n && metros === m) return;
    const lists = [A.lots, A.homeLots, X && X.lots, X && X.homeLots];
    if (of === A && metros === m && n > ln && !work && SEEN.size && late(lists)) { ln = n; return; }
    of = A; ln = n; metros = m; work = { it: write(lists, M), T: { HOMES: [], AT: new Map(), IDS: new Map(), WORKS: new Map() } };
  }
  function workAt(town, kind, name, x, z, k) { const W = T.WORKS; let a = W.get(town); if (!a) W.set(town, a = []); a.push({ kind: kind, name: name, job: TRADE[kind] || "shop assistant", x: x, z: z, k: k }); }
  function* write(L, M) {
    let k = 0; const some = function () { return ++k % 120 === 0; };
    // (every town's lots are in the list from the start, built or not: a town out there has its people before one has been to it)
    const seen = new Set();
    const cells = new Set(); for (const a of L) if (Array.isArray(a)) for (const l of a) { const b = l && l.building; if (b) cells.add(cell(at0(b.ox, b.x, l.cx), at0(b.oz, b.z, l.cz))); }
    for (const a of L) if (Array.isArray(a)) for (const l of a) {
      if (!l || seen.has(l)) continue; seen.add(l);
      yield* one1(l); if (some()) yield;
    }
    for (const l of seen) if (!l.building) seen.delete(l);      // (nothing was written of it: asked again when more are added)
    T.seen = seen;
    // (flats that stand in a building that is no block by its record)
    REAL.forEach(function (L, k) { if (cells.has(k)) for (const h of L) if (!T.IDS.has(h.id)) { h.town = near(h.bx, h.bz); add(h); } });
    motels();
    // the planned cities: one row a building (n: everybody in it)
    for (const c of M) { const P = c && c.plan; if (!P || !P.bldgs) continue; for (let i = 0; i < P.bldgs.length; i++) {
      if (some()) yield; const b = P.bldgs[i];
      const fa = (b.w || 0) * (b.d || 0) * (b.st || 1), u = b.type === "house" ? 1 : b.type === "row" ? (b.st >= 3 ? 2 : 1) : b.type === "apt" ? Math.round(fa / 85) : b.type === "tower" ? Math.round(fa * 0.35 / 95) : 0; if (!u) continue;
      add({ id: b.type === "house" ? "house:" + b.x + "," + b.z : "metro:" + c.name + ":" + (b.id != null ? b.id : "i" + i), kind: b.type === "house" ? "house" : "metro", x: b.x, z: b.z, bx: b.x, bz: b.z, n: b.type === "house" ? pair("house:" + b.x + "," + b.z) : Math.max(1, Math.round(u * 1.55)), town: c.name }); } }
  }

  // the town a spot lies in or by (the Frontier's), or null
  function near(x, z) { const F = land(); if (!F || !F.places) return null; let b = null, bd = 1e9; F.places.forEach(function (p, i) { const L = F.layoutOf ? F.layoutOf(i) : null, R = L && L.rect, d = R ? Math.hypot(Math.max(R.minX - x, 0, x - R.maxX), Math.max(R.minZ - z, 0, z - R.maxZ)) : Math.max(0, Math.hypot(p[1] - x, p[2] - z) - 160); if (d < bd) { bd = d; b = p[0]; } }); return bd < 260 ? b : null; }
  // one lot: the place to work at that it is, and who lives there
  function* one1(l, late) {
    const town = near(l.cx, l.cz), sb = l.building; if (sb && sb.shop && sb.door) workAt(town, l.kind, sb.name, sb.door.x, sb.door.z, cell(l.cx, l.cz));
    if (late && sb && REAL.has(cell(at0(sb.ox, sb.x, l.cx), at0(sb.oz, sb.z, l.cz)))) return;      // (its real doors are in the list already)
    yield* lot(l, town);
  }
  // who is passing through has a room at the motel (city/motel.js): some of them, each night other ones
  function motels() { if (CBZ.cityMotels) for (const m of CBZ.cityMotels()) { if (REAL.has(cell(m.lot.cx, m.lot.cz))) continue; const n = 6; for (let i = 0; i < n; i++) { const c = m.lot; add({ id: "room:" + Math.round(c.cx) + "_" + Math.round(c.cz) + ":" + i, kind: "room", motel: true, x: c.cx, z: c.cz, bx: c.cx, bz: c.cz, n: 1, u: i, town: near(c.cx, c.cz) }); } } }
  /* LOTS ADDED TO A LIST THAT IS WHOLE (the city raises its venues one at a time, dozens of them, and nearly none has anybody
     in it): only those are written, into the list in use. All thirteen thousand homes were written again beside it for each
     one, in the frame that asked. false: a lot has gone, so all of it again. */
  let SEEN = new Set();
  function late(lists) {
    const all = new Set(), fresh = []; let had = 0;
    for (const a of lists) if (Array.isArray(a)) for (const l of a) { if (!l || all.has(l)) continue; all.add(l); if (SEEN.has(l)) had++; else if (l.building) fresh.push(l); }
    if (had < SEEN.size) return false;
    const homes = HOMES.length; let places = 0, now = 0; WORKS.forEach(function (a) { places += a.length; });
    T = { HOMES: HOMES, AT: AT, IDS: IDS, WORKS: WORKS };      // (the ones in use)
    try { for (const l of fresh) { SEEN.add(l); const it = one1(l, true); while (!it.next().done); } motels(); } finally { T = null; }
    WORKS.forEach(function (a) { now += a.length; });
    if (HOMES.length !== homes || now !== places) { NEAR.length = 0; HABITS.fill(null); CEN = null; hands = staffing(HOMES); }
    return true;
  }

  // ---------------------------------------------------------------- the people
  /* WHO HAS TAKEN THE FLAT (city/housing.js leases the city's named people a storey and a door): he is the one who lives there */
  // (his name is the flat's for good; he himself only as long as he is anywhere: clerks and guards who had long been let go stood here, body and all)
  const LEASE = new Map();
  function lease(id, p) { if (p && p.name) LEASE.set(id, { name: p.name, gender: p.gender, him: new WeakRef(p) }); else LEASE.delete(id); }
  /* WHOSE NAMES THEY HAVE. The towns of the Frontier have each their own share of skins (src/frontier/locals.js), so there the
     name is one of that people; anywhere else null, the whole country's mix. Skin, hair and face then follow the name (face). */
  function kin(h, p) {
    const T = land()?.populationOf?.(h.town), n = Math.floor(H(h.s, p, 0x562) * 65536);
    return T && CBZ.heritageLike ? { id: CBZ.heritageLike(T.skin(H(h.s, p, 0x563)), T.hair(H(h.s, p, 0x564)), n), n: n } : null;
  }
  // (of a flat's id, its second couple "#1": city/neighbours.js asks when it is the first to want a name)
  function people(id) { const q = String(id).split("#"); let h = IDS.get(q[0]); if (!h) { build(); h = IDS.get(q[0]); } return h ? kin(h, q[1] | 0) : null; }
  const of1 = function (key, g, name) { try { return name && CBZ.kinName ? CBZ.kinName(CBZ.seedStream("tenant:" + key), g === "f", name) : null; } catch (e) { return null; } };
  function who(h, i, once) {
    if (i >= 10) { const g = H(h.s, i, 0x551) < 0.5 ? "f" : "m"; return { id: h.id, name: of1(h.id + ":kid" + i, g, who(h, 0).name), gender: g, age: 6 + Math.floor(5 * H(h.s, i, 0x552)) }; }
    const pairNo = i >> 1, her = kin(h, pairNo);
    if (h.kind === "room") h = { id: h.id + ":" + Math.floor(today() / 3), bx: h.bx, bz: h.bz, u: h.u, floor: 0 };      // (three nights, and somebody else has it)
    const L = i ? null : LEASE.get(h.id); if (L) { const p = L.him.deref(); if (p) { L.name = p.name; L.gender = p.gender; } if (L.name) return { id: h.id, name: L.name, gender: L.gender || "m", ped: p }; }
    const id = pairNo ? h.id + "#" + pairNo : h.id, U = { id: id, n: h.u | 0, floor: (h.floor | 0) + pairNo, her: her };
    const NB = CBZ.cityNeighbours, a = NB ? NB.who(h.bx, h.bz, U, once) : { name: null, gender: "m" }; if (!(i & 1)) return { id: h.id, name: a.name, gender: a.gender };
    const g = a.gender === "f" ? "m" : "f"; return { id: h.id, name: of1(id + ":other", g, a.name), gender: g };      // (the same as city/neighbours.js couple())
  }
  /* THE DAY. What he does is asked of the clock and of nothing else: nobody is simulated. The hours are his for good
     (the shop he works in has its own, city/shops.js hoursOf), and the day of the week and the evening change with the day.
       at(h, i)  { in: he is at home, bed: and asleep, eat: and at table, what: "home" "work" "lunch" "out" "way" }
     A day runs from six to six, as the calendar does (core/daynight.js): two in the morning is hour 26 of the day before. */
  const TRADE = { food: "cook", bar: "barkeeper", casino: "dealer", bank: "clerk", clothing: "shop assistant", electronics: "shop assistant", jewelry: "shop assistant", hardware: "shop assistant", pawn: "clerk", guns: "clerk", barber: "barber", pharmacy: "pharmacist", chop: "mechanic", carlot: "car salesman", gas: "fuel hand", hospital: "nurse", gym: "trainer", realtor: "clerk", eyewear: "optician", shoes: "shop assistant", security: "guard", cityhall: "clerk" };
  const HANDS = ["builder", "driver", "cleaner", "electrician", "mechanic", "teacher", "nurse", "carpenter", "plumber", "clerk"].map(function (job) { return { name: null, kind: null, job: job, x: null, z: null }; });
  // (WORKS: town -> the places one can work at. Whoever works in one has the place's own record, and whoever works in none one of HANDS)
  function workOf(h, i) {
    const L = WORKS.get(h.town) || [], q = H(h.s, i, 0x530); if (!L.length || q > 0.62) return HANDS[Math.floor(H(h.s, i, 0x531) * HANDS.length)];
    return L[Math.floor(q / 0.62 * L.length)];
  }
  // does a road go from there to another town (Port Dawn lies on an island)
  const ROAD = new Map();
  function byRoad(t) { if (!land() || !land().routes || !land().places) return true; let v = ROAD.get(t); if (v != null) return v; const p = land().places.find(function (q) { return q[0] === t; }); v = !p || land().routes.some(function (r) { return p[1] > Math.min(r[0], r[2]) - 60 && p[1] < Math.max(r[0], r[2]) + 60 && p[2] > Math.min(r[1], r[3]) - 60 && p[2] < Math.max(r[1], r[3]) + 60; }); ROAD.set(t, v); return v; }
  // (worked out when somebody asks, and kept for the last two thousand who were asked about: it comes out the same every time)
  const HABITS = new Array(2048).fill(null), busy = function (h, i) { return i < 10 ? H(h.s, i * 3 + 1, 0x540) : 1; };
  function habit(h, i) {
    const at = (Math.imul(h.s, 7) + i) & 2047, had = HABITS[at]; if (had && had.h === h && had.i === i && had.town === h.town) return had;
    const r = function (k) { return H(h.s, i * 3 + 1, k); }, u = r(0x540), kid = i >= 10, o = { wake: 6 + 2.2 * r(0x541), bed: 21.6 + 3 * r(0x542), a: 0, b: 0, job: null, night: false, u: r(0x543), h: h, i: i, town: h.town };
    if (kid) { o.wake = 7; o.bed = 20.6 + r(0x542) * 0.8; o.a = 7.8; o.b = 15.1; o.job = "pupil"; }
    else if (u < 0.74) {
      const w = o.work = workOf(h, i), S = w.kind && CBZ.shopHours ? CBZ.shopHours(w.kind, w.name) : null; o.job = w.job; if (w.x == null && byRoad(h.town)) o.by = H(h.s, i, 0x532) < 0.5 ? "car" : "coach";      // (he works in another town: src/frontier/commuters.js)
      if (S === null && w.kind && u < 0.16) { o.a = 21.7; o.b = 30.2; o.night = true; }                       // (a place that never shuts: somebody has the night)
      else if (S && S[0] >= 11) { o.a = S[0] - 0.2; o.b = Math.min(S[1] < S[0] ? S[1] + 24 : S[1], o.a + 9.5); o.bed = Math.max(o.bed, o.b + 0.8); o.wake = Math.min(11, 8 + 2.5 * r(0x544)); }
      else { o.a = S ? Math.max(6.4, S[0] - 0.3) : 6.6 + 2.6 * r(0x544); o.b = o.a + 8.2 + 1.3 * r(0x545); }
      if (!o.night) o.wake = Math.min(o.wake, o.a - 0.9);
    } else o.job = u < 0.86 ? "retired" : null;
    if (o.wake < 5.2) o.wake = 5.2; return (HABITS[at] = o);
  }
  const _at = function (what, inn, bed, eat) { return { in: inn, bed: !!bed, eat: !!eat, what: what }; };
  function at(h, i, hr, d) {
    if (hr == null) hr = hour(); if (d == null) d = today();
    const t = hr < 6 ? hr + 24 : hr, o = habit(h, i), off = (d + 1) % 7 >= 5 && !(o.work && /food|bar|casino|gas|hospital/.test(o.work.kind || "")), e = H(h.s + d * 1.3, i, 0x51f), WAY = 0.25;
    if (h.kind === "room") return t < 9.5 + o.u ? _at("home", true, t < 8 + o.u) : t < 18 + 4 * o.u ? _at("out", false) : _at("home", true, t > 23.2 + o.u);      // (a guest: his bed, and the town)
    if (o.night) {
      if (t >= o.a || t < 6.3) return _at("work", false); if (t < 7.6) return _at("home", true, false, true); if (t < 14.6 + o.u) return _at("home", true, true);
      return e < 0.4 && t > 16 && t < 18.2 ? _at("out", false) : _at("home", true, false, t > 18.6 && t < 19.4);
    }
    if (t < o.wake || t >= o.bed + (off && e < 0.5 ? 0.9 : 0)) return _at("home", true, true);
    if (o.a && !off) {
      if (t > o.a - WAY && t < o.a) return _at("way", false); if (t >= o.a && t < o.b) { const m = (o.a + o.b) / 2; return _at(o.u < 0.6 && i < 10 && t > m - 0.5 && t < m + 0.3 ? "lunch" : "work", false); } if (t >= o.b && t < o.b + WAY) return _at("way", false);
    }
    if (t < o.wake + 0.6) return _at("home", true, false, t > o.wake + 0.2);
    // by day, who has the day to himself: out for something, and back
    if (!o.a || off) { const p = 9.6 + 1.6 * o.u, q = 14.6 + 2 * e; if (t > p && t < p + 1.3 || t > q && t < q + 1.6 + o.u) return _at("out", false); }
    // the evening: supper, and one in four goes out after it
    const s = Math.max(18.1 + 0.7 * o.u, o.b && !off && o.b < 21 ? o.b + 0.5 : 0); if (i < 10 && e < (off ? 0.4 : 0.24) && t > s + 0.9 && t < Math.min(o.bed - 0.5, s + 3 + 1.6 * o.u)) return _at("out", false);
    return _at("home", true, false, t > s && t < s + 0.75);
  }
  const inAt = function (h, i, hr, d) { return at(h, i, hr, d).in; };
  const today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  // the hours of the whole house, for its windows: who is still up tonight goes to bed at, who is up first rises at (of the day that is)
  function bedtime(q) { let b = 0; for (const h of under(q)) for (let i = 0; i < h.n; i++) if (alive(h, i)) { const o = habit(h, i); b = Math.max(b, o.night ? 0 : o.bed); } return b || 22; }
  function rises(q) { let b = 24; for (const h of under(q)) for (let i = 0; i < h.n; i++) if (alive(h, i)) { const o = habit(h, i); if (!o.night) b = Math.min(b, o.wake); } return b < 24 ? b : 7; }

  /* ONE MAN, ONE BODY. Whoever makes a body of somebody says so (the street, his sofa, the way between them), and nobody
     makes a second one while that one is about. */
  const BODY = new Map(), key = function (h, i) { return h.id + "|" + i; };
  const parse = function (k) { const c = String(k).lastIndexOf("|"), h = c > 0 ? IDS.get(k.slice(0, c)) : null; return h ? { h: h, i: +k.slice(c + 1) } : null; };
  function body(k, p) {
    if (p === null) { BODY.delete(k); return null; }
    if (p) { BODY.set(k, p); if (p !== true && typeof p === "object" && p.pos) p._res = k; return p; }
    const q = BODY.get(k);
    if (q && typeof q === "object" && q.pos && (q._res !== k || q.dead || q._parked || !(q._dormant || q.group && q.group.parent))) BODY.delete(k);
    else if (q) return q;
    // A booked resident is unavailable for a new home or street body even
    // after the transport and visiting-room rigs have been unloaded.
    return CBZ.custody?.reserved?.(k) ? true : null;
  }
  // is he at home and up, or in his bed, as far as anybody can know from the street: the clock, unless he is seen somewhere else
  function inNow(h, i, hr) {
    if (!alive(h, i)) return null; const a = at(h, i, hr); if (hr == null) { const p = body(key(h, i)); if (p && p !== true && p.pos) { const near = Math.hypot(p.pos.x - h.bx, p.pos.z - h.bz) < 16; if (!near) return null; if (!a.in) return _at("home", true, false); } else if (p === true) return null; }
    return a.in ? a : null;
  }
  // (the rooms of one small house share its windows: any of them)
  const under = function (h) { return h.kind === "bunk" ? AT.get(cell(h.bx, h.bz)) || [h] : [h]; };
  const one = function (h, f, hr) { const n = h.n; for (let i = 0; i < n; i++) { const a = inNow(h, i, hr); if (a && f(a)) return true; } return false; };
  const some = function (h, f, hr) { const L = under(h); for (let k = 0; k < L.length; k++) if (one(L[k], f, hr)) return true; return false; };
  const homeAt = function (h, hr) { return some(h, function () { return true; }, hr); }, upAt = function (h, hr) { return some(h, function (a) { return !a.bed; }, hr); };
  // the children of a couple: they have rooms and hours, they are never counted among the dead
  const kids = function (h) { if (h.n !== 2 || h.kind !== "house" && h.kind !== "flat") return 0; const u = H(h.s, 9, 0x550); return u < 0.2 ? 1 : u < 0.34 ? 2 : 0; };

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
  // the way in at the door of a motel's room (city/motel.js), as errand.js wayIn says it for a house; street: where one comes in off the road
  function roomWay(h) {
    const l = lotOf(h), M = l && l.building && l.building.motelOf, q = M && M.guestRooms && h.U ? M.guestRooms[h.U.n | 0] : null; if (!q || !q.door) return null;
    return { out: q.walk, door: { x: q.door.x, z: q.door.z }, inside: q.step, counter: null, nx: -q.nx, nz: -q.nz, street: M.mouth || null, key: q.door.id, label: q.label };
  }
  // the house is his own, or stands empty for whoever takes it: nobody else lives there
  function his(h) { const l = lotOf(h), b = l && l.building, m = b && b.home; if (m && (m.owned || m.vacant)) return true; try { return !!(l && CBZ.cityHomeLives && CBZ.cityHomeLives(l)); } catch (e) { return false; } }
  function alive(h, i, W) { if (h.kind === "house" && his(h) || h.kind === "room" && H(h.s, Math.floor(today() / 3), 0x55a) > 0.66) return false; W = W || book();      // (one room in three is free)
    const g = W.graves[h.id], room = h.kind === "room" ? today() - 2 : -1; if (g && g.indexOf(i) >= 0) return false; for (const e of W.fallen) if (e.d >= room && hit(e, h, i)) return false; return true; }
  const left = function (h) { const W = book(); let n = 0; for (let i = 0; i < h.n; i++) if (alive(h, i, W)) n++; return n; };
  const lostAt = new Map(); let lostSig = "", lostOf = null;
  const none = function (h) { const W = book(), sig = (W.fn | 0) + ":" + (W.gn | 0); if (sig === "0:0") return false; if (sig !== lostSig || lostOf !== W) { lostSig = sig; lostOf = W; lostAt.clear(); } let v = lostAt.get(h.id); if (v == null) lostAt.set(h.id, v = left(h) === 0); return v; };
  const quiet = function () { const W = book(); return !W.fn && !W.gn; };      // (nobody has died: nothing to look up)
  function empty(x, z) { if (quiet()) return false; build(); const a = AT.get(cell(x, z)); return !!a && a.length === 1 && a[0].kind !== "metro" && none(a[0]); }
  function lost(id) { if (quiet()) return false; build(); const h = IDS.get(id); return !!h && none(h); }
  function bury(h, i) { const W = book(), g = W.graves[h.id] || (W.graves[h.id] = []); if (g.indexOf(i) < 0) { g.push(i); W.gn = (W.gn | 0) + 1; } }
  function gone(k) { const q = parse(k); if (q && q.i < 10) bury(q.h, q.i); BODY.delete(k); }
  function died(id, name) { build(); const h = IDS.get(id); if (!h) return false; for (let i = 0; i < h.n; i++) if (who(h, i).name === name) { bury(h, i); return true; } return false; }

  /* whoever of a home has a body just now is not asked here: the blast finds the body. (home id -> names) */
  function bodies() {
    const m = new Map(), put = function (id, n) { const a = m.get(id); if (a) a.push(n); else m.set(id, [n]); };
    for (const p of CBZ.fitoutTenants ? CBZ.fitoutTenants() : []) if (p && p._home && p._home.id && !p._res) put(p._home.id, p.name);
    BODY.forEach(function (p, k) { const q = body(k) && p !== true ? parse(k) : null; if (q) put(q.h.id, p.name); }); return m;
  }
  /* What it killed is written down at once (e); who that was, how many and their names is read off the homes, and a
     homes' list of nine thousand is read over some frames (jobs, below). So only what came BEFORE it is asked. */
  /* (every one of the living is asked of every line of it: two hundred lines. The oldest went when one more came, and a
     bomb on a town brings a line for every house that falls after it: the bomb's own line went, and the town it had
     killed was alive again. The oldest house leaves the list now, and its dead are in the graves, each by himself) */
  function thin(W) {
    if (W.fallen.length <= 200) return;
    const k = W.fallen.findIndex(function (o) { return o.k === "b"; }), o = W.fallen.splice(Math.max(0, k), 1)[0];
    if (o.k === "b") for (const h of AT.get(cell(o.x, o.z)) || []) if (h.kind !== "room") for (let i = 0; i < h.n; i++) if (hit(o, h, i)) bury(h, i);      // (an inn has other guests by then)
  }
  function reap(e, L) { const it = reapSteps(e, L); let q = it.next(); while (!q.done) q = it.next(); return q.value; }
  function* reapSteps(e, L) {
    const now = book(), W = { graves: now.graves, fallen: now.fallen.slice() }; let seen = 0; now.fallen.push(e); thin(now);
    const B = bodies(), met = CBZ.game.cityNeighbours || {}, top = [], hr = e.h, day = e.d; let dead = 0, hurt = 0, out = 0, population = 0, town = null, td = 1e18; const by = {};
    const downs = W.fallen.filter(function (o) { return o.k === "b"; }); let away = null;      // (of twenty-four people, how many are out at this hour)
    const note = function (h, i, d) {
      const q = { h: h, i: i, d: d, rank: met[h.id] && met[h.id].met ? 4 : 0 }, z = top[top.length - 1];
      if (top.length < 6 || q.rank > z.rank || q.rank === z.rank && d < z.d) { top.push(q); top.sort(function (a, b) { return b.rank - a.rank || a.d - b.d; }); if (top.length > 6) top.pop(); }
    };
    for (const h of L) {
      if (++seen % 16 === 0) yield;
      const d = Math.hypot(h.x - e.x, h.z - e.z); if (d < td) { td = d; town = h.town; }
      population += h.n; const has = B.get(h.id); if (e.k === "c" && (has || h.kind === "flat" || h.kind === "bunk" || h.kind === "room" || h.kind === "metro")) continue;      // (a charge in a hall is not the whole block; and who is seen in there is hit as a body)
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
  function nowNamed(t) { const i = land() && land().places ? land().places.findIndex(function (p) { return p[0] === t; }) : -1, q = i >= 0 && land().towns && land().towns[i]; return q && q.name || t; }
  const round = function (n) { return Math.round(n * 10) / 10; };
  const within = function (x, z, R) { return HOMES.filter(function (h) { return Math.abs(h.x - x) <= R && Math.abs(h.z - z) <= R; }); };
  // (tell: a big one. It is called when everybody has been found, some frames from now)
  const jobs = [];
  if (CBZ.onAlways) CBZ.onAlways(41.97, function () {
    const j = jobs[0]; if (!j) return; if (j.W !== book()) { jobs.shift(); return; }
    if (work) { next(); return; }
    if (!j.it) { j.it = reapSteps(j.e, within(j.e.x, j.e.z, j.e.r)); return; }
    const t = performance.now(); let q; do q = j.it.next(); while (!q.done && performance.now() - t < 2); if (q.done) { jobs.shift(); j.tell(q.value); }
  });
  function fall(x, z, R, o, tell) {
    o = o || {}; const e = { k: o.fireR > 0 ? "n" : "c", x: round(x), z: round(z), r: round(R), s: (book().fn = (book().fn | 0) + 1), h: round(hour()), d: today() }; if (o.fireR > 0) e.f = o.fireR;
    if (tell) { start(); jobs.push({ e: e, W: book(), tell: tell }); return null; }
    build(); return reap(e, within(x, z, R));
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
  function townAt(x, z) { let t, bd = 9e6; for (let i = 0; i < HOMES.length; i += 3) { const h = HOMES[i], d = (h.x - x) * (h.x - x) + (h.z - z) * (h.z - z); if (d < bd) { bd = d; t = h.town; } } return t; }
  // the homes round a place, one town's (asked again after a while: people move about in it)
  function round_(x, z) {
    build(); for (const q of NEAR) if (q.of === HOMES && Math.hypot(q.x - x, q.z - z) < 60) return q;
    const t = townAt(x, z), L = t === undefined ? [] : HOMES.filter(function (h) { const r = h.kind === "metro" ? 260 : 700; return h.town === t && Math.abs(h.x - x) < r && Math.abs(h.z - z) < r; });
    const q = { of: HOMES, x: x, z: z, L: L, out: null, at: -1e9 }; NEAR.unshift(q); if (NEAR.length > 6) NEAR.pop(); return q;
  }
  const around = function (x, z) { return round_(x, z).L; };
  // (on his way to or from another town, and not on foot: src/frontier/commuters.js)
  const drives = function (h, i, a) { return a.what === "way" && !!(land() && land().commuters) && !!habit(h, i).by; };
  // ...and who of them is out, by the clock (looked up every eight seconds; of a big block, a few)
  function outOf(q) {
    const n = CBZ.now || 0; if (q.out && n - q.at < 8000 && n >= q.at) return q.out; const hr = hour(), d = today(), O = q.out = []; q.at = n;
    const S = Math.max(1, Math.ceil(q.L.length / 420)), from = q.turn = ((q.turn | 0) + 1) % S;      // (a city of three thousand homes: a share of them each time)
    for (let y = from; y < q.L.length; y += S) for (let h = q.L[y], k = 0, m = Math.min(h.n, 6); k < m && O.length < 1500; k++) { const i = h.kind === "metro" ? (k * 37 + h.s) % h.n : k, a = at(h, i, hr, d); if (!a.in && a.what !== "work" && !drives(h, i, a)) O.push([h, i]); }
    return O;
  }
  /* o: { gender, mate: the key of whoever he walks with (his own household first), home: only of this home, any: whether he is out by the clock or not } */
  function someone(x, z, o) {
    o = o || {}; const hr = hour(), d = today(), W = book();
    const ok = function (h, i) { if (body(key(h, i)) || LEASE.has(h.id) && !i || !alive(h, i, W)) return null; const w = who(h, i); return !w.name || o.gender && w.gender !== o.gender ? null : { key: key(h, i), h: h, i: i, name: w.name, gender: w.gender }; };
    const free = function (h, i) { const a = at(h, i, hr, d); return !a.in && a.what !== "work" && !drives(h, i, a) ? ok(h, i) : null; };
    if (o.mate) { const q = parse(o.mate); if (q && q.h.n > 1 && q.h.kind !== "metro") { const m = free(q.h, q.i ^ 1); if (m) return m; } }
    roll = (roll * 16807) % 2147483647;
    if (o.home) { for (let i = 0; i < Math.min(o.home.n, 4); i++) { const m = free(o.home, i); if (m) return m; } return null; }
    const Q = round_(x, z); if (!Q.L.length) return null;
    if (o.any) { for (let q = 0; q < Q.L.length; q++) { const h = Q.L[(roll + q) % Q.L.length], m = ok(h, roll % h.n); if (m) return m; } return null; }
    const O = outOf(Q); for (let q = 0; q < O.length; q++) { const e = O[(roll + q) % O.length], m = ok(e[0], e[1]); if (m) return m; }
    return null;
  }
  let roll = 48271;
  function passer(x, z, k, gender) { const q = someone(x, z, { gender: gender }) || someone(x, z, { gender: gender, any: true }); if (q) q.bury = function () { bury(q.h, q.i); }; return q; }
  /* WHOEVER HAS A PLACE IN TOWN LIVES IN IT: the man behind a counter (over his shop if there is a storey), the clerk, the
     docker on the quay, whoever sits on the same bench every day. Each has one of the houses there, and while he stands at
     his post he is not at home. Vagrants have none. */
  const TAKEN = new Map();                                   // what he is known by -> home id
  const ROOFLESS = /vagrant|drifter|homeless|guest|inmate|prisoner|tourist|visitor|bather|soldier|military/i;
  function settle(p, by, x, z) {
    if (!p || p.dead || !p.name || !/ /.test(p.name) || p._res || p._crowd || p.companion || p.vagrant || ROOFLESS.test((p.job || "") + " " + (p.archetype || ""))) return;
    if (p._leased) { if (!body(p._leased + "|0")) body(p._leased + "|0", p); return; }
    let h = IDS.get(TAKEN.get(by)); if (h && !alive(h, 0)) h = null;
    if (!h) { const L = around(x, z), n = L.length, from = Math.abs(str(by)) % (n || 1); let up_ = null; for (const q of of_(x, z, 14)) if (q.kind === "over" && !LEASE.has(q.id) && alive(q, 0)) up_ = q; h = up_; for (let k = 0; !h && k < n; k++) { const q = L[(from + k) % n]; if ((q.kind === "house" || q.kind === "flat") && !LEASE.has(q.id) && !BODY.has(q.id + "|0") && alive(q, 0)) h = q; } }
    if (!h) return; TAKEN.set(by, h.id); lease(h.id, p); p._leased = h.id; body(h.id + "|0", p);
  }
  const of_ = function (x, z, r) { return around(x, z).filter(function (h) { return Math.hypot(h.x - x, h.z - z) < r; }); };
  let setT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(41.98, function (dt) {
    if ((setT += dt || 0) < 2.5 || work || CBZ.game.mode !== "city") return; setT = 0; for (const k of BODY.keys()) body(k); const P = CBZ.player && CBZ.player.pos, A = CBZ.city && CBZ.city.arena; if (!P || !A || !HOMES.length) return;
    const near = function (x, z) { return Math.abs(x - P.x) < 200 && Math.abs(z - P.z) < 200; };
    for (const l of A.shopLots || []) { const b = l && l.building, v = b && b.vendor; if (v && v.pos && near(l.cx, l.cz)) settle(v, "shop:" + cell(l.cx, l.cz), l.cx, l.cz); }
    for (const p of CBZ.cityStaffPosts ? CBZ.cityStaffPosts() : []) if (p.ped && !p.res && p.venue !== "fitout" && near(p.x, p.z)) settle(p.ped, "post:" + cell(p.x, p.z), p.x, p.z);
  });
  // what he looks like: his skin and hair are his, what he has on is the day's (city/streetlife.js dress)
  // (her: whose child, as the name says; and only for a name of no people the town's own colours)
  const face = function (h, i) { return { her: CBZ.heritageOfName ? CBZ.heritageOfName(who(h, i).name) : null, profile: land()?.populationOf?.(h.town), a: H(h.s, i, 0x560), b: H(h.s, i, 0x561), seed: (h.s * 131 + i * 17 + today() * 7919) | 0 }; };
  // whom he has got to know
  const met = function (k, on) { const W = book(), M = W.met || (W.met = {}); if (on) M[k] = 1; return !!M[k]; };
  // the lot as it stands, and its house door
  let lotsOf = null, lotsN = -1; const LOT = new Map();
  function lotOf(h) {
    const A = CBZ.city && CBZ.city.arena; if (!A) return null; const L = [A.lots, A.homeLots, CBZ.structure && CBZ.structure.extraLots]; let n = 0; for (const a of L) n += a ? a.length : 0;
    if (lotsOf !== A || lotsN !== n) { lotsOf = A; lotsN = n; LOT.clear(); for (const a of L) for (const l of a || []) { const b = l && l.building; if (b) LOT.set(cell(at0(b.ox, b.x, l.cx), at0(b.oz, b.z, l.cz)), l); } }
    const l = LOT.get(cell(h.bx, h.bz)); return l && l.building && !l.building._down && !l.demolished ? l : null;
  }

  /* HOW MANY PEOPLE. One line a town: { town, people, adults, children, guests, homes, soldiers, hours: { 3: { asleep, home,
     work, out }, ... } }. Guests are whoever passes through and has a room that night; soldiers are the country's own book
     and live in its base, beside the others. Counted once a day; the hours of a big town are taken from some two hundred of it. */
  let CEN = null;
  function census() {
    const L = build(), d = today(); if (CEN && CEN.d === d && CEN.of === HOMES && CEN.fn === (book().fn | 0) + (book().gn | 0)) return CEN.list; const W = book(), M = new Map(), F = land();
    for (const h of L) {
      const k = h.town || ""; let t = M.get(k); if (!t) M.set(k, t = { town: h.town ? nowNamed(h.town) : "the country", people: 0, adults: 0, children: 0, guests: 0, homes: 0, soldiers: 0, hours: {}, _: [], at: h.town }); let n = 0;
      if (h.kind === "metro") n = h.n; else for (let i = 0; i < h.n; i++) if (alive(h, i, W)) n++;
      if (h.kind === "room") { t.guests += n; } else { t.adults += n; if (n) { t.homes++; t.children += kids(h); } } if (n) t._.push(h);
    }
    M.forEach(function (t) {
      t.people = t.adults + t.children + t.guests; const S = Math.max(1, Math.ceil(t._.length / 200));
      for (const hr of [3, 8, 12, 16, 19, 22]) { const o = { asleep: 0, home: 0, work: 0, out: 0 }; let n = 0; for (let y = 0; y < t._.length; y += S) { const h = t._[y]; for (let i = 0; i < Math.min(h.n, 4); i++) { const a = at(h, i, hr, d); n++; if (a.bed) o.asleep++; else if (a.in) o.home++; else if (a.what === "work" || a.what === "lunch" || a.what === "way") o.work++; else o.out++; } } for (const k in o) o[k] = Math.round(o[k] / Math.max(1, n) * (t.adults + t.guests)); t.hours[hr] = o; }
      if (F && F.places && CBZ.polwar && CBZ.polwar.militaryOf) { const i = F.places.findIndex(function (p) { return p[0] === t.at; }); if (i >= 0) try { const m = CBZ.polwar.militaryOf(F.realm && F.realm.id ? F.realm.id(i) : F.townId(i)); t.soldiers = m && m.soldiers | 0; } catch (e) { t.soldiers = 0; } }
      delete t._; delete t.at;
    });
    CEN = { d: d, of: HOMES, fn: (W.fn | 0) + (W.gn | 0), list: Array.from(M.values()).sort(function (a, b) { return b.people - a.people; }) }; return CEN.list;
  }
  CBZ.residents = { census: census, homes: build, who: who, at: at, inAt: inAt, alive: alive, left: left, empty: empty, lost: lost, fall: fall, down: down, died: died, gone: gone, passer: passer, someone: someone, around: around,
    of: function (x, z) { build(); return AT.get(cell(x, z)) || []; }, byId: function (id) { build(); return IDS.get(id) || null; }, unit: unit, lease: lease, key: key, parse: parse, body: body, face: face, people: people, met: met, roomId: roomId, staffOf: function (l) { return STAFF && !work ? STAFF.get(cell(l.cx, l.cz)) || [] : null; }, lotOf: lotOf, roomWay: roomWay,
    here: inNow, homeAt: homeAt, upAt: upAt, bedtime: bedtime, rises: rises, kids: kids, job: function (k) { const q = parse(k); return q ? habit(q.h, q.i).job : null; }, work: workOf, hours: habit };
})();
