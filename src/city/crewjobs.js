/* ============================================================
   city/crewjobs.js: WHAT YOU CAN TELL A MAN OF YOURS, AND WHAT HE THEN REALLY DOES. (Gang City, Frontier)

   OWNER: "the order button is dumb, it should be order and then after that a steal button and options cars, houses and stores. They
   steal cars and take them to chop shops to sell and then they come to you and bring you money. They can also not bring all your money,
   or they can try and kill you, or they can ask for a promotion. Follow changes to hold. Status gives promote, kick and whack, which
   tells all other members to kill them." and "if a gang member steals a car they text you and you have options sell it or bring it to me".

     Order    Steal | Follow (Hold while he follows) | Status
     Steal    Cars | Houses | Stores          Status    Promote | Kick | Whack

   A JOB is walked and driven by the man himself: to a real car, in it to the chop shop (city/chopshop.js, city/carworth.js: what it
   pays), or into a real house or shop and out of it with the bag; and back to you, on his own feet, with the money in his hand. When it
   is in his hands he writes in the gang's chat (city/gangchat.js) and does what you answer: sell it, or bring it. Where you cannot see
   him and he is far off he is only moved along his way; he never comes or goes in front of you.

   HE IS SOMEBODY  (loyalty: city/gangs.js cityMemberStats) he can be caught, or shot by whose house it was. One who is not paid enough
   keeps some of it: he brings less than he wrote, one day there is a gold watch on his wrist, and another man tells you. One who has
   carried you for a while comes and asks: for a better place, or a bigger share; you accept or reject, and he remembers it. One who has
   had enough of you does not bring the money. He comes for the rest.

     CBZ.crewJobs   menu(ped) -> words    steal(ped, "cars"|"houses"|"stores")   come(peds)   meet(peds|null, spot)   kick(ped)  whack(ped)  promote(ped)
                    raid(gang, men)   list()   busy(ped)
     CBZ.cityGangCut(ped | "player", yourPercent)      what of his work is yours
   LOAD: after city/playergang.js, city/gangmansion.js, city/gangchat.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, M = CBZ && CBZ.gangMansion; if (!M) return;
  const g = CBZ.game, K = M.kit, RG = CBZ.roadGraph, hyp = Math.hypot, H01 = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; };
  const str = K.str, dist = K.dist, unseen = K.unseen, money = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); }, E = function () { return CBZ.cityErrand; };
  const me = function () { return CBZ.player; }, actor = function () { return CBZ.city && CBZ.city.playerActor; }, crew = function () { return CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers() : []; }, mine = function (m) { return !!(CBZ.cityPlayerGangIsMember && CBZ.cityPlayerGangIsMember(m)); };
  const stat = function (m) { return CBZ.cityMemberStats ? CBZ.cityMemberStats(m) : (m.gstat || (m.gstat = { loyalty: 0.6, earned: 0, bodies: 0 })); }, love = function (m, d) { const s = stat(m); s.loyalty = Math.max(0, Math.min(1, s.loyalty + d)); return s.loyalty; };
  const chat = function (who, t, set, o) { return CBZ.gangChat ? CBZ.gangChat.post(who, t, set, o) : null; }, short = function (m) { return String(m && m.name || "He").split(" ")[0]; }, him = function (m) { return m.gender === "f" || m.female ? "her" : "him"; }, he = function (m) { return m.gender === "f" || m.female ? "She" : "He"; };
  const face = function (m) { if (CBZ.cityPedFaceTo && me()) CBZ.cityPedFaceTo(m, me().pos.x, me().pos.z, 1.2); };
  const pick = function (L, m, k) { return L[Math.floor(H01(str(m && m.name || "x"), (CBZ.now || 0) / 700 | 0, k || 3) * L.length) % L.length]; };
  const up = function (m) { return !!(m && !m.dead && !(m.ko > 0) && !m.restraint && !m.surrender); };

  // he goes for him. (One who walks beside you fights whom he was pointed at, and nobody else: city/peds.js companionThreat)
  const sic = function (q, m) { q._sicOn = q.companion ? m : null; q.rage = m; q.state = "fight"; q.alarmed = 6; }, off = function (q, m) { if (q._sicOn === m) q._sicOn = null; if (q.rage === m) q.rage = null; if (q._after) { q._after = false; if (!q._job) q.controlled = false; } };

  // ================================================================ YOUR SHARE
  const cutOf = function (m) { const p = g.playerGang; return m._cut != null ? m._cut : p && p.cut != null ? p.cut : 60; };
  CBZ.cityGangCut = function (who, pct) { const v = Math.max(0, Math.min(100, Math.round(+pct))); if (!isFinite(v)) return null; if (who === "player" || who === (g.playerGang && g.playerGang.id)) { g.playerGang.cut = v; for (const m of crew()) { love(m, (60 - v) * 0.004); delete m._cut; } return v; } const m = who; if (!m || !mine(m)) return null; love(m, (cutOf(m) - v) * 0.006); m._cut = v; return v; };

  /* ================================================================ GETTING THERE
     A step of his way. On his own feet wherever he can be seen or is near you; else he is moved on, as fast as somebody gives him a lift. */
  function* walk(J, x, z, run, near, ok) {
    const m = J.m; let t = 0; for (;;) {
      if (outdoors(J, m, x, z, run)) { yield; continue; }
      if (hyp(m.pos.x - x, m.pos.z - z) < (near || 1.3) || ok && ok()) { E().stand(m); return true; } t += J.dt; const far = dist(m.pos, me().pos) > 110 && K.hidden(m);
      if (far) { const d = hyp(x - m.pos.x, z - m.pos.z), s = Math.min(d, 9 * J.dt), nx = m.pos.x + (x - m.pos.x) / d * s, nz = m.pos.z + (z - m.pos.z) / d * s; if (hyp(nx - me().pos.x, nz - me().pos.z) > 90 || unseen(nx, nz) && hyp(nx - me().pos.x, nz - me().pos.z) > 60) { K.put(m, nx, nz, 0); m.controlled = true; yield; continue; } }
      E().go(m, x, z, !!run); if (t > 90 && K.hidden(m) && unseen(x, z)) { K.put(m, x, z, 0); m.controlled = true; } yield;
    }
  }
  // he is in a house and it is not there that he is going: first out by its door. (the ways along the pavements begin outside)
  function outdoors(J, m, x, z, run) {
    const N = CBZ.cityNav; if (!N || !N.indoorLotAt) return false; if ((J.inT = (J.inT || 0) - J.dt) <= 0) { J.inT = 0.6; const l = N.indoorLotAt(m.pos.x, m.pos.z); J.inL = l && N.indoorLotAt(x, z) !== l ? l : null; if (!J.inL) J.inN = 0; }
    const w = J.inL && E().wayIn(J.inL); if (!w) return false; J.inN = (J.inN || 0) + J.dt; if (J.inN > 10 && K.hidden(m) && unseen(w.out.x, w.out.z)) { K.put(m, w.out.x, w.out.z, 0); m.controlled = true; J.inL = null; J.inT = 0.6; return true; }
    E().through(m, w.out, run ? 2.6 : 1.5, w); return true;
  }
  function* wait(J, s) { while (s > 0) { s -= J.dt; yield; } }
  // out of your sight, somewhere on foot. -> where
  function* away(J, r) {
    const m = J.m, P = me().pos; let a = Math.atan2(m.pos.x - P.x, m.pos.z - P.z), t = 0; for (let i = 0; i < 9; i++) { const q = { x: P.x + Math.sin(a) * r, z: P.z + Math.cos(a) * r }; if ((!CBZ.cityWaterAt || !CBZ.cityWaterAt(q.x, q.z)) && K.clear(q.x, q.z, 0.5)) break; a += 0.7 * (i % 2 ? 1 : -1) * (i + 1); }
    for (;;) { if (outdoors(J, m, P.x + Math.sin(a) * r, P.z + Math.cos(a) * r, true)) { yield; continue; } t += J.dt; const D = dist(m.pos, me().pos); if (D > 55 && K.hidden(m) || D > 150 || t > 80 && K.hidden(m)) return { x: m.pos.x, z: m.pos.z }; const s = Math.sin(a), c = Math.cos(a); E().go(m, P.x + s * (r + t), P.z + c * (r + t), true); if (m._navStuck || t % 12 < J.dt) a += 0.5; yield; }
  }
  // a car along the road, driven while it is near you or in view
  const place = function (lot) { const w = E().wayIn(lot); return { leg: "x", lot: lot, w: w, x: w ? w.out.x : lot.cx, z: w ? w.out.z : lot.cz }; };
  const toYou = function () { const p = me().pos, k = K.edge(p); return { leg: "you", lot: null, w: null, x: p.x, z: p.z, k: { x: k.x - Math.sin(k.h) * K.GAP, z: k.z - Math.cos(k.h) * K.GAP, h: k.h } }; };       // (he stops beside you)
  function* drive(J, to, stop) {
    const c = J.car, T = J.trip = { gang: { id: "player" }, cars: [c], flee: false, P: null, s: 0 }, plan = function () { T.P = M.way(T, null, to, { x: c.pos.x, z: c.pos.z }); T.s = 0; T.on = false; }; plan(); let still = 0, goal = 0, feet = 0, again = 0;
    for (;;) {
      if (c.dead || c._scrapped || c.player) return false;
      // (not at the wheel: he bailed out, or was dragged out of it. The car still there and nobody after him: he gets in again)
      if (J.m.inCar !== c) { if ((feet += J.dt) > 1.5) { if (again++ > 2 || dist(J.m.pos, c.pos) > 25 || J.m.ko > 0 || c.npcDriver && c.npcDriver !== J.m) return false; feet = 0; if (dist(J.m.pos, c.pos) > 3.9) { const d = K.side(c, -2, 0.4); yield* walk(J, d.x, d.z, true, 1.6, function () { return dist(J.m.pos, c.pos) < 3.9; }); } if (T.on) { K.park(c); T.on = false; } yield* getIn(J, J.m, c, "driver"); } else { yield; } continue; } feet = 0;
      if (stop && stop()) { K.park(c); return "stop"; } const P = me().pos, D = dist(c.pos, P), live = D < 230 || !unseen(c.pos.x, c.pos.z);
      if (to.leg === "you" && (goal += J.dt) > 4) { goal = 0; if (hyp(to.x - P.x, to.z - P.z) > 55) { to = toYou(); plan(); } }
      if (live) {
        if (!T.on) { T.s = RG.projectS(T.P, c.pos.x, c.pos.z, 0, T.P.len); K.send(T, 0); T.on = true; still = 0; } const rd = c._routeDrive; if (rd) T.s = rd.s || T.s; const v = Math.abs(c.v || 0), left = T.P.len - T.s; still = v < 0.6 ? still + J.dt : 0;
        if (left < 4 && v < 1.2 || (to.leg === "you" ? D < 16 : left < 45) && still > 8) { K.park(c); return true; } if (still > 25) { still = 0; if (unseen(c.pos.x, c.pos.z)) { const o = RG.pathAt(T.P, T.s + 14); if (unseen(o.x, o.z)) move(c, o); } T.on = false; }
      } else { if (T.on) { K.park(c); T.on = false; } T.s += 13 * J.dt; if (T.s >= T.P.len - 1) { const o = RG.pathAt(T.P, T.P.len); move(c, o); K.park(c); return true; } const o = RG.pathAt(T.P, T.s); if (unseen(o.x, o.z)) move(c, o); else T.s -= 13 * J.dt; }
      yield;
    }
  }
  function move(c, o) { for (const m of c._crewJob && c._crewJob.men || []) if (m.inCar === c && m.pos) { m.pos.x = o.x; m.pos.z = o.z; } c.pos.x = o.x; c.pos.z = o.z; c.heading = o.h; if (c.group) { c.group.position.x = o.x; c.group.position.z = o.z; c.group.rotation.y = o.h; } }
  function* getIn(J, m, c, seat) {
    let done = false; const put = function () { done = true; if (m.dead || c.dead) return; m.controlled = true; if (!c._occFrame && CBZ.cityMaterializeCar) CBZ.cityMaterializeCar(c); CBZ.carOccupancySeat(c, seat, m, { armed: !!m.armed, spawned: false }); if (seat === "driver") c.npcDriver = m; }; E().stand(m); let ok = false; if (!K.hidden(m)) try { ok = !!CBZ.boardingBoard(m, c, seat, put); } catch (e) { ok = false; } if (!ok) put();
    let t = 0; while (!done) { if ((t += J.dt) > 9) put(); yield; }
  }
  const getOut = function (m, c) { K.out({ cars: [c] }, Object.assign(m, { _seat: m._seat || [0, "driver"] })); m._seat = null; };

  // ================================================================ A CAR
  // (by its hue, as people say it: the nearest of eleven swatches called every dusty blue car grey)
  const colour = function (h) {
    const r = h >> 16 & 255, g = h >> 8 & 255, b = h & 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b), s = mx ? d / mx : 0;
    if (mx < 44) return "black"; if (s < 0.2) return mx > 215 ? "white" : mx > 140 ? "silver" : mx > 60 ? "grey" : "black";
    const u = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return u < 14 || u >= 335 ? "red" : u < 70 && s < 0.45 ? "tan" : u < 42 ? (mx > 190 ? "orange" : "brown") : u < 70 ? "yellow" : u < 165 ? "green" : u < 255 ? "blue" : "purple";
  };
  const named = function (c) { return String(c.name || c.model && c.model.name || "car").replace(/^(Bison|Adler|Falcone|[A-Z][a-z]+) (?=\S)/, function (s) { return s; }); };
  const from = function (p) { const z = CBZ.cityZoneAt ? CBZ.cityZoneAt(p.x, p.z) : null; let n = null, d = 90; for (const l of CBZ.city.arena.lots) { const b = l.building, v = b && b.name && !/abandon|derelict|vacant/i.test(b.name) ? hyp(l.cx - p.x, l.cz - p.z) : 1e9; if (v < d) { d = v; n = b.name; } } return n ? "outside " + n : z && z.name ? "in " + z.name : "up the road"; };
  const theft = function (c) { return !!(c && c.pos && !c.dead && !c._scrapped && !c.player && !c.owned && !c.stolen && !c._gangRide && !c._crewJob && !c._indoorCar && !c.npcDriver && !c.police && !c.isPolice && !c._bike && !/motorcycle|bicycle/.test(c.model && c.model.body || c.body || "") && !/bike|enduro|superbike|rally|moped/i.test(c.name || "") && !c._military && !c._aircraft && !c.aircraft && !c.boat && c.group && Math.abs(c.v || 0) < 0.3 && !(CBZ.carOccupied && CBZ.carOccupied(c)) && (c._propParked || c.abandoned || !c.ai) && !/police|patrol|ambulance|fire|army|tank|bus\b|taxi|\bcab\b/i.test((c.name || "") + " " + (c.kind || ""))); };
  const pays = function (c) { try { return Math.max(150, CBZ.chopShop.sheet(c).whole); } catch (e) { return Math.max(150, Math.round((c.model && c.model.value || 6000) * 0.4)); } };
  const shopsOf = function (re) { const o = []; for (const l of CBZ.city.arena.lots.concat(CBZ.city.arena.annex && CBZ.city.arena.annex.lots || [])) { const b = l && l.building; if (b && b.door && !l.demolished && re.test(b.shop && b.shop.kind || l.kind || "")) o.push(l); } return o; };
  const nearest = function (L, p) { return L.sort(function (a, b) { return hyp(a.cx - p.x, a.cz - p.z) - hyp(b.cx - p.x, b.cz - p.z); })[0] || null; };
  function* cars(J) {
    const m = J.m, P = me().pos; let c = null, bs = -1e9; for (const q of CBZ.cityCars || []) { if (!theft(q) || CBZ.roadKeepOutAt && CBZ.roadKeepOutAt(q.pos.x, q.pos.z, 0)) continue; const d = dist(q.pos, m.pos); if (d > 260 || dist(q.pos, P) < 14) continue; const v = Math.log(Math.max(500, q.value || 3000)) * 26 - d * 0.5; if (v > bs) { bs = v; c = q; } }
    if (!c) { // none stands about here: round the corner there is one
      const at = yield* away(J, 70); for (let i = 0; i < 10 && !c; i++) { const a = i * 0.63, k = K.kerb({ x: at.x + Math.sin(a) * 40, z: at.z + Math.cos(a) * 40 }); if (k && unseen(k.x, k.z) && hyp(k.x - P.x, k.z - P.z) > 70 && !(CBZ.cityCars || []).some(function (q) { return q.pos && hyp(q.pos.x - k.x, q.pos.z - k.z) < 6; })) c = CBZ.cityAddParkedCar(k.x, k.z, k.h, {}); }
      if (!c) { chat(m, "Nothing on the street worth taking. I'm coming back."); return yield* back(J, 0); } }
    c._crewJob = J; c._persist = true; J.car = c; const at = from(c.pos), d = K.side(c, -2, 0.4); yield* walk(J, d.x, d.z, true, 1.6, function () { return dist(m.pos, c.pos) < 3.9; });       // (in a row of them the next one's door is in the way)
    if (!theft2(c)) { chat(m, "Somebody was quicker. I'm coming back."); J.car = null; return yield* back(J, 0); }
    if (CBZ.sfxAt && dist(c.pos, me().pos) < 60) CBZ.sfxAt("hit", c.pos.x, c.pos.z, { volume: 0.4 }); yield* getIn(J, m, c, "driver"); if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(m, 26, "gta");
    const pay = pays(c), shop = nearest(shopsOf(/^chop$/i), c.pos); J.value = pay; yield* wait(J, 2.5);
    ask(J, "Got a" + (/^o/.test(colour(c.color != null ? c.color : 0x808080)) ? "n " : " ") + colour(c.color != null ? c.color : 0x808080) + " " + named(c) + " " + at + "." + (shop ? " Shop pays " + money(pay) + "." : ""));
    if (yield* trouble(J, "car")) return; let r = false; const want = function () { return J.answer === "bring"; };
    if (shop && !want()) { r = yield* drive(J, place(shop), want); if (r === true) { let t = J.left; while (t > 0 && !J.answer) { t -= J.dt; yield; } } }
    if (want()) { // to you, and out of it: it is yours, and it is hot
      r = yield* drive(J, toYou()); if (!r) return yield* back(J, 0); getOut(m, c); c.npcDriver = null; c.stolen = true; c._crewJob = null; J.car = null; yield* wait(J, 0.8); yield* near(J, 3); face(m); K.say(m, pick(["She's yours. Don't park it outside a police station.", "Here. It's still warm.", "All yours. I'd change the plates."], m), 3.2); love(m, 0.01); return true;
    }
    if (!r) return yield* back(J, 0); getOut(m, c); c.npcDriver = null; K.LEFT.push({ car: c }); c._crewJob = null; J.car = null; const w = E().wayIn(shop); if (w) yield* walk(J, w.out.x, w.out.z, false); yield* wait(J, 6); J.where = "Shop"; return yield* back(J, pay);
  }
  const theft2 = function (c) { return !c.dead && !c.player && !c.owned && !c.stolen && !c.npcDriver; };

  // ================================================================ A HOUSE, A SHOP
  const GOODS = ["Flat TV", "Gold Chain", "Game Console", "Electric Guitar", "Designer Jacket", "Diamond Ring", "Silk Shirt"], SHELF = { jewelry: "Gold Chain", pawn: "Diamond Ring", electronics: "Game Console", clothing: "Designer Jacket", eyewear: "Designer Shades", shoes: "Dress Shoes" };
  const priceOf = function (n) { const I = CBZ.cityEcon && CBZ.cityEcon.ITEMS; return I && I[n] ? I[n].value || 0 : 200; };
  const called = function (l) { const b = l.building; return l.streetAddress || b && b.name && !/^house|home$/i.test(b.name) ? String(l.streetAddress || b.name).replace(/, [A-Z].*$/, "") : from({ x: l.cx, z: l.cz }); };
  const done = new Map();                                       // (lot -> day: nobody goes twice in a week)
  const worth = function (l) { try { const h = CBZ.cityTill && CBZ.cityTill.holds(l, { point: "register" }); return h ? h.amount || 0 : 0; } catch (e) { return 0; } };       // (nobody robs a shop with an empty drawer)
  function target(m, kind) {
    const A = CBZ.city.arena, D = K.today(), L = []; for (const l of A.lots.concat(A.homeLots || [], A.annex && A.annex.lots || [])) { const b = l && l.building; if (!b || !b.door || l.demolished || l._gang || b.gang || b.playerTurf || CBZ.cityOwnsLot && CBZ.cityOwnsLot(l) || D - (done.has(l) ? done.get(l) : -99) < 7) continue; const home = !!b.home && !b.shop || l.kind === "home"; if (kind === "houses" ? !home : !(b.shop && !/^(chop|bank|police|hospital|cityhall|gas_station_only)$/i.test(b.shop.kind || ""))) continue; const d = hyp(l.cx - m.pos.x, l.cz - m.pos.z); if (d < 900 && d > 12 && (home || worth(l) > 40)) L.push([d - 120 * H01(l.cx, l.cz, D), l]); }
    L.sort(function (a, b) { return a[0] - b[0]; }); for (const q of L.slice(0, 8)) if (E().wayIn(q[1])) return q[1]; return null;
  }
  function* burgle(J) {
    const m = J.m, home = J.kind === "houses", l = target(m, J.kind); if (!l) { yield* away(J, 60); yield* wait(J, 20); chat(m, home ? "Every house round here has somebody in it. I'm coming back." : "No shop here worth it. I'm coming back."); return yield* back(J, 0); }
    done.set(l, K.today()); const w = E().wayIn(l), b = l.building; yield* walk(J, w.out.x, w.out.z, false);
    const through = function* (to) { let t = 0; while (hyp(m.pos.x - to.x, m.pos.z - to.z) > 0.9) { t += J.dt; if (dist(m.pos, me().pos) > 110 && K.hidden(m) || t > 25 && K.hidden(m)) { K.put(m, to.x, to.z, 0); m.controlled = true; break; } E().through(m, to, home ? 1.5 : 2.4, w); yield; } };
    yield* through(w.inside); let cash = 0, item = null; const v = !home && b.vendor || !home && (CBZ.cityPeds || []).find(function (p) { return p && p.vendor && !p.dead && hyp(p.pos.x - l.cx, p.pos.z - l.cz) < Math.max(l.w || 14, l.d || 14) * 0.7; });
    if (home) { yield* wait(J, 16 + 10 * H01(l.cx, l.cz, 0x8a1)); cash = Math.round(120 + 900 * Math.min(1, ((b.home && b.home.price || 200000) / 900000)) * (0.6 + H01(l.cx, K.today(), 0x8a2))); item = GOODS[Math.floor(H01(l.cz, K.today(), 0x8a3) * GOODS.length)]; }
    else { if (v && v.pos) { yield* walk(J, v.pos.x + (w.inside.x - v.pos.x) * 0.25, v.pos.z + (w.inside.z - v.pos.z) * 0.25, false, 2.2); K.say(m, "Open it. Everything in the bag.", 2.6); v.fear = 9; v.alarmed = 8; v.surrender = true; } yield* wait(J, 7); const T = CBZ.cityTill && CBZ.cityTill.take(l, { rob: true }); cash = T && T.taken || 0; item = SHELF[b.shop.kind] || null; if (v) v.surrender = false; }
    if (m.char && CBZ.carry) try { CBZ.carry(m.char, CBZ.carry.model("duffel"), { side: "l", now: true }); } catch (e) {} J.bag = true; if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(m, home ? 24 : 45, home ? "burglary" : "robbery"); if (!home && CBZ.cityTagWitnesses) try { CBZ.cityTagWitnesses(l.cx, l.cz, 40, "robbery", m); } catch (e) {}
    if (yield* trouble(J, home ? "house" : "store")) return; yield* through(w.out); if (!cash && !item) { chat(m, "The drawer at " + called(l) + " was empty. I'm coming back."); return yield* back(J, 0); }
    J.value = cash + (item ? Math.round(priceOf(item) * 0.5) : 0); if (!item) { chat(m, money(cash) + " out of " + called(l) + ". I'm bringing it."); return yield* back(J, cash); }
    ask(J, (home ? "Did the house at " : "Did ") + called(l) + ". " + (cash ? money(cash) + " and a " : "A ") + item.toLowerCase() + "."); yield* away(J, 60); let t = J.left; while (t > 0 && !J.answer) { t -= J.dt; yield; }
    if (J.answer === "bring") { J.item = item; return yield* back(J, cash); } const p = nearest(shopsOf(/^pawn$/i), m.pos); if (p) { const q = E().wayIn(p); if (q) yield* walk(J, q.out.x, q.out.z, false); } yield* wait(J, 8); J.where = p ? "The pawn shop" : "The man"; return yield* back(J, J.value);
  }
  /* WHAT CAN GO WRONG, and only where you are not looking (what goes wrong in front of you, goes wrong by itself). The better he is and
     the less the police look for him, the rarer. */
  function* trouble(J, what) {
    const m = J.m, s = stat(m), n = (g.playerGang.jobs = (g.playerGang.jobs || 0) + 1), r = H01(str(m.name || "") + n, K.today(), 0x8b1), bad = Math.max(0.03, 0.13 - (s.jobs || 0) * 0.01 + (m.npcWanted | 0) * 0.04); if (r > bad || !K.hidden(m) || dist(m.pos, me().pos) < 80) return false; yield* wait(J, 5);
    if (!K.hidden(m)) return false; const o = crew().find(function (q) { return q !== m && up(q); }), where = from(m.pos);
    if (what === "car" || r < bad * 0.55) { // they have him
      const bail = Math.round((900 + 2200 * H01(n, 5, 0x8b2)) / 100) * 100, st = nearest(shopsOf(/^police$/i), m.pos), c = J.car; if (c) { getOut(m, c); c.npcDriver = null; K.LEFT.push({ car: c }); c._crewJob = null; J.car = null; } drop(m); if (st) { const w = E().wayIn(st), q = w ? w.inside : { x: st.cx, z: st.cz }; if (unseen(q.x, q.z)) K.put(m, q.x, q.z, 0); } E().stand(m); J.jail = true; let ans = null;
      chat(m, "They got me " + where + ". Bail is " + money(bail) + ".", [{ id: "bail", label: "Pay " + money(bail) }, { id: "leave", label: "Leave " + him(m) }], { secs: 90, fn: function (k) { ans = k || "leave"; } });
      let t = 100; while (!ans && (t -= J.dt) > 0) yield; if (ans === "bail" && (g.cash || 0) + (g.cityBank || 0) >= bail) { const c1 = Math.min(g.cash || 0, bail); if (c1 > 0) CBZ.city.addCash(-c1); if (bail > c1) g.cityBank -= bail - c1; m.npcWanted = 0; m.npcHeat = 0; love(m, 0.15); chat(m, "I'm out. I won't forget it."); J.jail = false; J.value = 0; yield* back(J, 0); return true; }
      for (const q of crew()) if (q !== m) love(q, -0.05); if (ans === "bail") chat(m, "You don't have it, do you."); J.end = "jail"; return true; }
    drop(m); if (CBZ.cityKillPed) CBZ.cityKillPed(m, { fromX: m.pos.x + 2, fromZ: m.pos.z, byPlayer: false, force: 4 }, "shot"); if (o) chat(o, short(m) + " is dead. Somebody was waiting " + (what === "house" ? "in that house" : "behind the counter") + " with a shotgun."); return true;
  }
  const drop = function (m) { if (m.char && CBZ.carry) try { CBZ.carry(m.char, null, { side: "l", now: true }); } catch (e) {} };
  // he writes, and you say which
  function ask(J, text) { J.answer = null; J.left = 75; const L = [{ id: "sell", label: "Sell it" }, { id: "bring", label: "Bring it to me" }]; chat(J.m, text, L, { secs: 75, fn: function (k) { J.answer = k || "sell"; } }); }

  /* ================================================================ BACK TO YOU, AND THE MONEY
     What he keeps for himself is who he is and how you treat him. He can also have had enough. */
  const greed = function (m) { return Math.max(0, Math.min(0.5, 0.4 * H01(str(m.name || ""), 7, 0x8c1) + (0.62 - stat(m).loyalty) * 0.9 + (cutOf(m) - 60) * 0.008 - 0.18)); };
  function* near(J, r) { const m = J.m; let t = 0; for (;;) { const P = me(), D = dist(m.pos, P.pos); if (D < r && !P.dead) { E().stand(m); return true; } t += J.dt; if (D > 110 && K.hidden(m)) { const a = Math.atan2(m.pos.x - P.pos.x, m.pos.z - P.pos.z); let q = null; for (let i = 0; i < 12 && !q; i++) { const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, s = 62; const e = { x: P.pos.x + Math.sin(b) * s, z: P.pos.z + Math.cos(b) * s }; if (unseen(e.x, e.z) && K.clear(e.x, e.z, 0.5) && !(CBZ.cityWaterAt && CBZ.cityWaterAt(e.x, e.z))) q = e; } if (q) { yield* wait(J, Math.min(60, D / 12)); if (K.hidden(m) && unseen(q.x, q.z)) { K.put(m, q.x, q.z, 0); m.controlled = true; } } else yield* walk(J, P.pos.x, P.pos.z, true, 80); continue; } if (outdoors(J, m, P.pos.x, P.pos.z, false)) { yield; continue; } if (P._aircraft || P.dead) { E().stand(m); yield; continue; } const a = Math.atan2(m.pos.x - P.pos.x, m.pos.z - P.pos.z), k = Math.min(r * 0.6, 2); E().go(m, P.pos.x + Math.sin(a) * k, P.pos.z + Math.cos(a) * k, D > 9); yield; } }
  // money out of his hand into yours: a fold of notes, or, when it is more than that, the bag it is in (city/inventory.js cashBags)
  function hand(m, n) { const B = CBZ.cashBags; if (n >= 10000 && B && B.give) { drop(m); B.give(m, me(), n, n > 1e6 ? "duffel" : "briefcase", {}); return; } CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); }
  function* back(J, n) {
    const m = J.m, s = stat(m); if (!(n > 0) && !J.item) { yield* near(J, 5); return false; }
    // the ones who do not come back with it
    if (n > 1500 && s.loyalty < 0.22 && K.hidden(m) && dist(m.pos, me().pos) > 80 && H01(str(m.name || "") + K.today(), n, 0x8c2) < 0.5) { const o = crew().find(function (q) { return q !== m && up(q); }); drop(m); J.end = "gone"; if (o) setTimeout(function () { chat(o, "Nobody has seen " + short(m) + " since. " + he(m) + " had the money on " + him(m) + "."); }, 40000); return true; }
    if (turned(m)) { yield* near(J, 9); if (dist(m.pos, me().pos) < 12) { drop(m); betray(m); return true; } }
    const k = greed(m), keep = k < 0.06 ? 0 : k, says = Math.round(n * (1 - keep) / 10) * 10; yield* near(J, 2.6); face(m); s.jobs = (s.jobs || 0) + 1; J.did = true;
    const you = Math.round(says * cutOf(m) / 100), his = n - you; m.cash = (m.cash || 0) + Math.max(0, his); s.earned = (s.earned || 0) + Math.max(0, says - you); s.contrib = (s.contrib || 0) + you; if (you > 0) { hand(m, you); m._pgPaidT = undefined; if (CBZ.cityMemberPaid) CBZ.cityMemberPaid(m); }
    if (keep) { m._skim = (m._skim || 0) + n - says; if (m._skim > 1200 && !m._skimWatch && CBZ.wristwatch && m.char) { m._skimWatch = true; try { CBZ.wristwatch.wear(m.char, "gold"); } catch (e) {} } }
    drop(m); if (J.item) { if (CBZ.cityEcon && CBZ.cityEcon.add) CBZ.cityEcon.add(J.item, 1); K.say(m, "The " + J.item.toLowerCase() + "'s yours." + (you ? " And " + money(you) + "." : ""), 3.2); }
    else K.say(m, (keep && J.value === n ? (J.where || "They") + " only gave me " + money(says) + ". " : says > 0 ? (J.where || "It") + (J.where ? " paid " : " was ") + money(says) + ". " : "") + money(you) + " for you.", 3.8); return true;
  }
  // another man has seen it
  function tells() { const L = crew(), t = L.find(function (m) { return m._skim > 700 && !m._told2 && !m.dead; }); if (!t) return; const o = L.find(function (m) { return m !== t && up(m) && stat(m).loyalty > 0.5; }); if (!o || H01(str(t.name || ""), CBZ.now / 60000 | 0, 0x8c3) > 0.25) return; t._told2 = true; if (CBZ.gangChat) CBZ.gangChat.whisper(o, t._skimWatch ? "Look at " + short(t) + "'s wrist. That watch is your money." : short(t) + " is keeping some of it. Just so you know."); }

  /* ---- HE HAS HAD ENOUGH OF YOU. Alone, or with the others who have. */
  const turned = function (m) { const s = stat(m); return s.loyalty < 0.2 && (m._refused || 0) + (m._skim > 0 ? 1 : 0) + ((m.aggr || 0) > 0.7 ? 1 : 0) >= 2 && !(s.fear > 0.6); };
  function betray(m) {
    const with_ = crew().filter(function (q) { return q !== m && up(q) && !q._job && stat(q).loyalty < 0.28 && dist(q.pos, m.pos) < 60; }), A = actor(); K.say(m, pick(["This is my crew now.", "You've had enough out of us.", "Nobody's going to miss you."], m), 3); for (const q of [m].concat(with_)) { out(q); if (!q.armed) { q.armed = true; q.weapon = "Pistol"; q.ammo = 40; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(q); } q.rage = A; q._bloodFor = A; q.state = "fight"; q.alarmed = 9; }      // (_bloodFor: he means to kill you. Without it his pistol stayed on his belt, brain_city.js fistsOnly)
    for (const q of crew()) if (up(q) && dist(q.pos, me().pos) < 60) sic(q, m);
  }
  // out of the gang, on the books and off your back (city/brain_city.js), without a word
  function out(m, line) { m._job = null; if (m._post) m._post = null; if (CBZ.cityDismiss) CBZ.cityDismiss(m, { line: line || "", quiet: !line }); m.controlled = false; }

  /* ================================================================ HE ASKS
     One man, once a day at the most, when he is by you and it is quiet: a better place, or a bigger share. */
  let askDay = -1;
  function asks() {
    const P = me(); if (askDay === K.today() || P.dead || (P._fighting || 0) > 0 || (g.wanted | 0) > 0 || CBZ.cityQuiet && !CBZ.cityQuiet()) return; const h = CBZ.cityHour ? CBZ.cityHour() : 12;
    // (who has had enough does no more jobs for you, so it is not only on his way back from one: some quiet hour he has you to himself)
    for (const m of crew()) if (up(m) && !m._job && !m.rage && !m._cbzSeat && dist(m.pos, P.pos) < 10 && turned(m) && H01(str(m.name || ""), K.today() * 24 + h | 0, 0x8d3) < 0.14) { askDay = K.today(); face(m); betray(m); return; }
    for (const m of crew()) {
      if (!up(m) || m._job || m.rage || dist(m.pos, P.pos) > 14 || m._cbzSeat || m._askAt > K.today()) continue; const s = stat(m), j = s.jobs || 0, worth = j + (s.bodies || 0) * 2 + (s.earned || 0) / 900; if (worth < 3 || H01(str(m.name || ""), K.today() * 24 + h | 0, 0x8d1) > 0.2) continue;
      const share = cutOf(m) > 45 && H01(str(m.name || ""), K.today(), 0x8d2) < 0.5, top = m.rank === "lt"; askDay = K.today(); m._askAt = K.today() + 3; face(m); const more = Math.max(10, 100 - cutOf(m) + 15);
      if (share || top) M.question(m, "I take the risk and you take " + cutOf(m) + " percent. I want " + more + ".", YES, function (k) { if (k === "yes") { CBZ.cityGangCut(m, 100 - more); love(m, 0.08); K.say(m, "That's fair. Thank you.", 2.6); } else no(m, k); });
      else M.question(m, pick(["I've been doing this for you a while now. Make me something.", "The others look at me already. Give me a rank.", j > 3 ? "That's " + j + " jobs. I think I've earned more than this." : "I've earned a better place than this."], m), YES, function (k) { if (k === "yes") promote(m); else no(m, k); });
      return;
    }
  }
  const YES = [{ id: "yes", label: "Accept" }, { id: "no", label: "Reject" }];
  function no(m, k) { m._refused = (m._refused || 0) + 1; love(m, k ? -0.16 : -0.08); K.say(m, k ? pick(["I see.", "I'll remember that.", "Right. Thanks for nothing."], m) : "Forget I asked.", 2.6); }

  // ================================================================ STATUS
  const RANK = { prospect: "Soldier", lookout: "Runner", runner: "Soldier", soldier: "Enforcer", enforcer: "Lieutenant", lt: "Right hand" };
  function promote(m) {
    const sug = RANK[m.rank] || "Soldier", t = CBZ.givenTitle ? CBZ.givenTitle.ask(m, short(m), sug) : sug; if (t == null) return false; if (!t) { CBZ.givenTitle.set(m, sug); } const was = m.rank; if (CBZ.cityPlayerGangPromote) CBZ.cityPlayerGangPromote(m); if (m.rank === was) { love(m, 0.1); K.say(m, "I won't let you down.", 2.4); } if (CBZ.cityPlayerGangStyle) CBZ.cityPlayerGangStyle(m); m._refused = 0; if (CBZ.gangChat) CBZ.gangChat.post("me", short(m) + " is " + (t || sug) + " now."); return true;
  }
  const deserved = function (m) { return (m._skim || 0) > 0 || stat(m).loyalty < 0.25 || !!m._defied; };
  function kick(m, said) { const d = deserved(m), L = crew().filter(function (q) { return q !== m; }); stop(m); out(m, stat(m).loyalty < 0.35 ? "You'll need me before I need you." : "After everything? Fine."); for (const q of L) love(q, d ? 0.01 : -0.05); if (CBZ.gangChat && !said) CBZ.gangChat.post("me", short(m) + " is out."); return true; }
  /* EVERY OTHER MAN GOES FOR HIM: the near ones now, the rest have read it. He runs, or he does not. They remember whether he had it coming. */
  function whack(m, said) {
    const d = deserved(m), L = crew().filter(function (q) { return q !== m && up(q); }), near = L.filter(function (q) { return dist(q.pos, m.pos) < 90 && !q._cbzSeat; }), had = near.filter(function (q) { return stat(q).loyalty >= 0.3 || d; }); if (CBZ.gangChat && !said) CBZ.gangChat.post("me", short(m) + " is done. Whoever sees " + him(m) + ", finish it."); stop(m); out(m); m._whacked = K.today(); m.gang = null; m.faction = null;
    const f = had.sort(function (a, b) { return dist(a.pos, m.pos) - dist(b.pos, m.pos); })[0]; if (f) K.say(f, pick(["Sorry, " + short(m) + ".", "You know why.", "Nothing personal."], f), 2.4); for (const q of had) sic(q, m);
    if ((m.armed && (m.aggr || 0) > 0.55 || !had.length) && !(had.length > 3)) { m.rage = f || actor(); m.state = "fight"; m.alarmed = 9; } else { K.say(m, "No. No! Wait!", 2); m.fear = 10; if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(m, (f || me()).pos.x, (f || me()).pos.z); else m.state = "flee"; }
    HUNT.push({ m: m, t: 180, had: had }); for (const q of L) { const s = stat(q); s.fear = Math.min(1, (s.fear || 0) + (d ? 0.25 : 0.5)); love(q, d ? 0.03 : -0.14); if (!d && s.loyalty < 0.3 && H01(str(q.name || ""), K.today(), 0x8d5) < 0.3) setTimeout(function () { K.say(q, "He never did anything to you.", 3); }, 6000); } return true;
  }
  const HUNT = [];
  function hunt(dt) { for (let i = HUNT.length - 1; i >= 0; i--) { const o = HUNT[i]; o.t -= dt; if (o.m.dead || o.m.culled || o.t <= 0) { if (o.m.dead && !o.said) { const q = crew().find(function (k) { return up(k); }); if (q) chat(q, "It's done."); } for (const q of crew()) off(q, o.m); if (o.slow) o.m.baseSpeed = o.slow; HUNT.splice(i, 1); continue; } let by = null; for (const q of crew()) if (up(q) && !q._job && !q._cbzSeat && dist(q.pos, o.m.pos) < 60) { if (q._sicOn !== o.m && (!q.rage || q.rage === o.m)) sic(q, o.m); if (!by || dist(q.pos, o.m.pos) < dist(by.pos, o.m.pos)) by = q; }
    // (and he keeps running for as long as there is somebody behind him)
    if (by && !o.m.rage && (o.f = (o.f || 0) - dt) <= 0) { o.f = 2; if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(o.m, by.pos.x, by.pos.z); } } }

  // after him on their own legs: he runs, and a man who fights stands where he is. The nearer ones cut him off; he is out of breath before they are.
  let hot = 0; function chase(dt) { if (!HUNT.length || (hot += dt) < 0.12) return; dt = hot; hot = 0; for (const o of HUNT) { const v = o.m; if (v.dead || v.culled) continue; o.run = (o.run || 0) + dt; if (o.run > 9 && !o.slow) { o.slow = v.baseSpeed || 2; v.baseSpeed = o.slow * 0.72; }
    for (const q of o.had) { if (!up(q) || !mine(q) || q._job || q._cbzSeat || q.inCar || q.rage && q.rage !== v) continue; const D = dist(q.pos, v.pos); if (D > 90) { if (q._after) off(q, v); continue; } const reach = q.armed && (!CBZ.brain || !CBZ.brain.perception || CBZ.brain.perception.sees(q, v)) ? 15 : 2.2;
      if (D > (q._after ? reach : reach * 1.5)) { const a = v._mv || {}, k = Math.min(1.2, D / 12); q._after = true; E().go(q, v.pos.x + (a.vx || 0) * k, v.pos.z + (a.vz || 0) * k, true); } else if (q._after) { q._after = false; q.controlled = false; sic(q, v); } } } }

  // ================================================================ THEY COME TO YOU
  function come(L) {
    const P = me().pos, close = [], far = []; for (const m of L || crew()) { if (!up(m)) continue; if (m._job) { if (m._job.kind === "meet") { stop(m); (dist(m.pos, P) < 150 ? close : far).push(m); continue; } if (m._job.kind !== "come" && !m._job.jail) m._job.was = m._job.after = "follow"; continue; } (dist(m.pos, P) < 150 ? close : far).push(m); } if (close.length && CBZ.cityPlayerGangTell) CBZ.cityPlayerGangTell(close, "follow");
    const n = far.length; cars4(far, function (a, G) { start(a, "come", { men: G, was: "follow" }); }); return { close: close.length, far: n };
  }
  // four to a car, those who stand near each other
  function cars4(L, fn) { L.sort(function (a, b) { return a.pos.x - b.pos.x; }); while (L.length) { const a = L.shift(), G = [a]; for (let i = L.length - 1; i >= 0 && G.length < 4; i--) if (dist(L[i].pos, a.pos) < 160) G.push(L.splice(i, 1)[0]); fn(a, G); } }
  /* A SPOT ON THE MAP (city/phone_meet.js). Who is near walks there, the others drive, four to a car; they stand on it till you come, and
     then they are with you. */
  const SPOTS = [];
  function meet(L, at) {
    const V = me()._vehicle, W = (L || crew()).filter(function (m) { return up(m) && !(m._job && m._job.jail) && !(V && m.inCar === V); }); if (!W.length) return { men: 0, cars: 0 }; const by = []; let i = 0;
    for (const q of SPOTS.slice()) { q.men = q.men.filter(function (m) { return W.indexOf(m) < 0; }); if (!q.men.length) SPOTS.splice(SPOTS.indexOf(q), 1); }
    for (const m of W) { if (m._job) stop(m); if (dist(m.pos, at) < 170 || !K.hidden(m)) { const a = i++ * 2.4, r = 1.4 + Math.sqrt(i) * 0.9; CBZ.cityCrewPost(m, "corner", { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r }); } else by.push(m); }
    const n = by.length; cars4(by, function (a, G) { start(a, "meet", { men: G, to: at, was: "corner" }); }); SPOTS.push({ x: at.x, z: at.z, n: at.name || "", men: W, t: 0 }); return { men: W.length, cars: n };
  }
  // the others go where the one in front goes (they used to stand where they were till he was there)
  function* march(J, w, at) {
    for (;;) { const r = w.next(); if (r.done) return r.value; const p = at(); let i = 0; for (const q of J.men) { if (q === J.m || !up(q) || q._job !== J || q.rage && !q.rage.dead) continue; i++; q.controlled = true; if (K.hidden(q) && K.hidden(J.m) && dist(q.pos, J.m.pos) > 60 && dist(J.m.pos, me().pos) > 60) { K.put(q, J.m.pos.x + i * 1.1, J.m.pos.z + 0.8, 0); q.controlled = true; } const a = i * 2.4; if (hyp(q.pos.x - p.x, q.pos.z - p.z) > 5) E().go(q, p.x + Math.cos(a) * 1.8, p.z + Math.sin(a) * 1.8, true); else E().stand(q); } yield; }
  }
  // (nobody who stands about you is gone when you look round: they walk off first, and take the car where you do not see it)
  function* off2(J, to) { const w = walk(J, to.x, to.z, true, 6); let t = 0; for (;;) { const r = w.next(); if (r.done) return true; t += J.dt; if (t > 4 && J.men.every(function (q) { return !up(q) || dist(q.pos, me().pos) > 70 && K.hidden(q); })) return false; yield; } }
  function* drove(J) { J.after = "corner"; J.at = { x: J.to.x, z: J.to.z }; if (yield* march(J, off2(J, J.to), function () { return J.to; })) return true; yield* ride(J, { leg: "x", lot: null, w: null, x: J.to.x, z: J.to.z }); yield* march(J, walk(J, J.to.x, J.to.z, true, 5), function () { return J.to; }); return true; }
  function spots(dt) {
    for (let i = SPOTS.length - 1; i >= 0; i--) { const q = SPOTS[i], L = q.men = q.men.filter(function (m) { return up(m) && mine(m) && (m._job ? m._job.kind === "meet" : m._post && m._post.kind === "corner" && hyp(m._post.x - q.x, m._post.z - q.z) < 14); }); if (!L.length || (q.t += dt) > 1500) { SPOTS.splice(i, 1); continue; }
      const H = L.filter(function (m) { return !m._job && hyp(m.pos.x - q.x, m.pos.z - q.z) < 16; }); if (!H.length) continue; if (hyp(me().pos.x - q.x, me().pos.z - q.z) < 18) { CBZ.cityPlayerGangTell(H, "follow"); K.say(H[0], pick(["Boss.", "We're all here.", "What is it, boss?"], H[0]), 2.4); q.men = L.filter(function (m) { return H.indexOf(m) < 0; }); continue; }
      if (!q.said) { q.said = true; if (hyp(me().pos.x - q.x, me().pos.z - q.z) > 40) chat(H[0], (H.length > 1 ? "We're here." : "I'm here.") + (q.n ? " " + q.n + "." : "")); } }
  }
  /* YOU SEND THEM TO SOMEBODY'S BLOCK. They drive there, get out, and go for whoever of that set stands on it; when nobody does they stay
     on it, and a block is whose men stand on it (city/playergang.js). */
  function raid(q, W) {
    const P = me().pos, T = (q.turf || []).filter(function (l) { return l && !l.demolished && E().wayIn(l); }), lot = nearest(T, P); if (!lot) return 0; const L = W.filter(function (m) { return up(m) && !m._job && !m._cbzSeat; }), n = L.length; if (!n) return 0;
    if (CBZ.cityPlayerSetRelation && !(CBZ.cityAtWar && CBZ.cityAtWar("player", q.id))) CBZ.cityPlayerSetRelation(q.id, "war"); cars4(L, function (a, G) { start(a, "raid", { men: G, lot: lot, foe: q }); }); return n;
  }
  function* war(J) {
    yield* ride(J, place(J.lot)); let quiet = 0, t = 0; const w = E().wayIn(J.lot), foes = function () { return J.foe.members.filter(function (k) { return up(k) && !k.inCar && hyp(k.pos.x - J.lot.cx, k.pos.z - J.lot.cz) < 48 && !k._occupyNoFight; }); };
    while (quiet < 4 && t < 150) { t += J.dt; const F = foes(); quiet = F.length ? 0 : quiet + J.dt; for (const m of J.men) { if (!up(m) || m.rage && !m.rage.dead) continue; const f = F.sort(function (a, b) { return dist(a.pos, m.pos) - dist(b.pos, m.pos); })[0]; if (f) { m.controlled = false; m.rage = f; m.state = "fight"; m.alarmed = 6; if (!f.rage) { f.rage = m; f.state = "fight"; } } } yield; }
    J.after = "corner"; J.at = { x: w ? w.out.x : J.lot.cx, z: w ? w.out.z : J.lot.cz, lot: J.lot }; const l = J.men.find(up); if (l && !J.said) { J.said = true; chat(l, foes().length ? "There are too many of them." : "Nobody left here. We're standing on it."); } return true;
  }
  function* ride(J, to) {
    const m = J.m; let c = null; if (K.hidden(m)) for (const a of [0, 1.6, 3.1, 4.7]) { const k = K.kerb({ x: m.pos.x + Math.sin(a) * 25, z: m.pos.z + Math.cos(a) * 25 }); if (k && unseen(k.x, k.z) && hyp(k.x - me().pos.x, k.z - me().pos.z) > 90) { c = CBZ.cityAddParkedCar(k.x, k.z, k.h, { modelName: "Bison Frontier", color: 0x17181b, force: true }); break; } }
    if (!c) { for (const q of J.men) q.controlled = true; yield* march(J, to ? walk(J, to.x, to.z, true, 6) : near(J, 7), function () { return to || me().pos; }); return true; } if (c._deferred && CBZ.cityMaterializeCar) CBZ.cityMaterializeCar(c); c._persist = true; c._crewJob = J; J.car = c; const S = ["driver", "shotgun", "rearL", "rearR"]; J.men.forEach(function (q, i) { K.free(q); q._seat = [0, S[i]]; q.controlled = true; CBZ.carOccupancySeat(c, S[i], q, { armed: !!q.armed, spawned: false }); if (!i) c.npcDriver = q; });
    yield* drive(J, to || toYou()); c.npcDriver = null; for (const q of J.men) if (!q.dead) { getOut(q, c); yield* wait(J, 0.4); } c._crewJob = null; J.car = null; K.LEFT.push({ car: c }); return true;
  }

  /* ================================================================ A JOB, FROM THE WORD TO THE MONEY */
  const JOBS = [], DO = { cars: cars, houses: burgle, stores: burgle, come: function (J) { return ride(J, null); }, meet: drove, raid: war };
  function start(m, kind, o) { if (!up(m) || m._job || !mine(m)) return null; const J = Object.assign({ m: m, men: [m], kind: kind, dt: 0.1, acc: 0, was: m._post ? m._post.kind : "follow", at: m._post && m._post.x != null ? { x: m._post.x, z: m._post.z, face: m._post.face, lot: m._post.lot } : null }, o || {}); for (const q of J.men) { q._job = J; CBZ.cityCrewPost(q, "job"); q.controlled = true; } J.run = DO[kind](J); JOBS.push(J); return J; }
  function finish(J) { const i = JOBS.indexOf(J); if (i >= 0) JOBS.splice(i, 1); if (J.car) { J.car._crewJob = null; if (J.car.npcDriver === J.m) J.car.npcDriver = null; K.LEFT.push({ car: J.car }); } J.men.forEach(function (m, i) { if (m._job !== J) return; m._job = null; if (m.dead) return; if (m.inCar) { m._seat = m._seat || [0, "driver"]; getOut(m, m.inCar); } drop(m); if (E()) E().stand(m); m.controlled = false; if (J.end) { K.LEFT.push({ man: m }); out(m); return; } if (!mine(m)) return; const k = J.after || (J.was === "job" ? "follow" : J.was), a = k === "follow" ? null : J.at; CBZ.cityCrewPost(m, k, a && J.men.length > 1 ? { x: a.x + Math.cos(i * 1.7) * (1.5 + i), z: a.z + Math.sin(i * 1.7) * (1.5 + i), lot: a.lot } : a); }); }
  function stop(m) { const J = m._job; if (!J) return; if (m.inCar) getOut(m, J.car || m.inCar); finish(J); }
  function steal(m, kind) { const n = JOBS.filter(function (J) { return /^(cars|houses|stores)$/.test(J.kind); }).length; if (n >= 4) { K.say(m, "We're all out already.", 2.4); return null; } if (stat(m).loyalty < 0.15) { m._defied = true; K.say(m, "Do it yourself.", 2.4); return null; } const J = start(m, kind); if (J) K.say(m, pick(kind === "cars" ? ["Give me ten minutes.", "I'll find something nice.", "On it."] : ["I'll write you when I'm out.", "On it.", "Keep your phone on."], m), 2.4); return J; }
  let slow = 0; CBZ.onUpdate(41.96, function (dt) {
    if (g.mode !== "city" || g.state !== "playing" || !g.playerGang || !g.playerGang.founded || !CBZ.city || !CBZ.city.arena || !E() || CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return; dt = Math.min(dt || 0, 0.25);
    for (let i = JOBS.length - 1; i >= 0; i--) { const J = JOBS[i]; if (J.men.length > 1 && !up(J.m)) J.m = J.men.find(function (q) { return up(q) && q._job === J; }) || J.m; const m = J.m; J.acc += dt; if (J.acc < 0.11 + i * 0.004) continue; J.dt = J.acc; J.acc = 0; J.left = Math.max(0, (J.left || 0) - J.dt);
      if (m.dead || m.culled || !mine(m) || m._job !== J) { finish(J); continue; } if (!J.jail && (m.restraint || m.arrested || m.detained)) { J.end = "jail"; finish(J); continue; } if (m.ko > 0) continue; if (m.rage && !m.rage.dead) { m.controlled = false; J.mad = (J.mad || 0) + J.dt; if (J.mad > 40) { m.rage = null; J.mad = 0; } continue; } if (J.mad) { J.mad = 0; m.rage = null; m.state = "walk"; } m.controlled = true;
      let r; try { r = J.run.next(); } catch (e) { console.error("[crew job]", e); r = { done: true }; } if (r.done) finish(J); }
    chase(dt); if ((slow += dt) > 2) { slow = 0; hunt(2); asks(); tells(); spots(2); CBZ.cityGangTruceTick(); }
  });

  // ================================================================ THE WORDS ON HIM
  function menu(m) {
    const P = m._post, follows = !P || P.kind === "follow"; return [
      m._job ? null : { id: "cj-steal", label: "Steal", next: function () { return [["cars", "Cars"], ["houses", "Houses"], ["stores", "Stores"]].map(function (q) { return { id: "cj-" + q[0], label: q[1], fn: function () { steal(m, q[0]); } }; }); } },
      follows ? { id: "cj-hold", label: "Hold", fn: function () { hold(m); } } : { id: "cj-follow", label: "Follow", fn: function () { if (m._job) stop(m); CBZ.cityPlayerGangTell([m], "follow"); } },
      { id: "cj-status", label: "Status", next: function () { return [{ id: "cj-promote", label: "Promote", fn: function () { promote(m); } }, { id: "cj-kick", label: "Kick", bad: true, fn: function () { kick(m); } }, { id: "cj-whack", label: "Whack", bad: true, fn: function () { whack(m); } }]; } }].filter(Boolean);
  }
  // where he stands: at a door he stands guard over it, on open ground it is his corner
  function hold(m) { const d = CBZ.cityCrewDoorSpot && CBZ.cityCrewDoorSpot(m.pos, m); CBZ.cityPlayerGangTell([m], d && hyp(d.x - m.pos.x, d.z - m.pos.z) < 7 ? "door" : "corner"); }
  if (CBZ.interactions && CBZ.interactions.register) CBZ.interactions.register("ped", { id: "crew-order", prio: 72, campaignSafe: true, anyone: true, forceYes: true, head: true, thumb: true, canShow: function (p) { return !!(p && !p.dead && mine(p) && up(p) && !p._cbzSeat && !p.rage); }, label: "Order", next: menu });

  CBZ.crewJobs = { meet: meet, menu: menu, steal: steal, come: come, raid: raid, hold: hold, kick: kick, whack: whack, promote: promote, betray: betray, stop: stop, busy: function (m) { return m && m._job ? m._job.kind : ""; }, list: function () { return JOBS.map(function (J) { return { man: J.m.name, kind: J.kind, value: J.value || 0, answer: J.answer || "", car: J.car ? named(J.car) : "", d: Math.round(dist(J.m.pos, me().pos)), s: J.trip && J.trip.P ? Math.round(J.trip.s) + "/" + Math.round(J.trip.P.len) : "" }; }); }, jobs: JOBS, betray: betray, greed: greed };

  /* ================================================================ WHAT IS AGREED ON  (city/terms.js calls these: whatever two sides say yes to)
     A truce lasts so many days and then it is what it was; a war is a war until somebody ends it. */
  const rec = function (id) { return id && typeof id === "object" ? id : id === "me" ? (CBZ.cityGangs || []).find(function (q) { return q.isPlayer; }) : (CBZ.cityGangs || []).find(function (q) { return q && q.id === id; }) || null; }, isMe = function (id) { return id === "player" || id === "me" || !!(id && id.isPlayer); }, idOf = function (id) { return isMe(id) ? "player" : id && id.id || id; };
  const calm = function (q) { if (!q) return; q.provoke = 0; q.hostility = 0; for (const m of q.members || []) { if (m.hunting) { m.hunting = false; m.raidT = 0; } if (m.rage && (m.rage === actor() || m.rage === me() || mine(m.rage))) { m.rage = null; if (m.state === "fight") m.state = "walk"; } } };
  CBZ.cityGangTruce = function (a, b, days) {
    if (isMe(a) && !isMe(b)) { const c = a; a = b; b = c; } const A = rec(a), B = rec(b); if (!A || !isMe(b) && !B) return false; CBZ.citySetRelation(idOf(a), idOf(b), days ? "neutral" : "ally"); const d = days > 0 ? K.today() + Math.ceil(days) : 0; A.truce = A.truce || {}; A.truce[idOf(b)] = d; A.warWith = null; A.warRemain = 0; if (B && !B.isPlayer) { B.warWith = null; B.warRemain = 0; }
    if (isMe(b)) { calm(A); if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(A.id, 25); if (CBZ.gangBlood && CBZ.gangBlood.settle) CBZ.gangBlood.settle(A.id); for (const m of crew()) if (m.rage && m.rage.gang === A.id) m.rage = null; } return true;
  };
  CBZ.cityGangWar = function (a, b) {
    if (isMe(a) && !isMe(b)) { const c = a; a = b; b = c; } const A = rec(a), B = rec(b); if (!A || !isMe(b) && !B) return false; if (A.truce) delete A.truce[idOf(b)]; if (B && B.truce) delete B.truce[idOf(a)]; CBZ.citySetRelation(idOf(a), idOf(b), "war");
    if (isMe(b)) { if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(A.id, 1); A.hostility = Math.max(A.hostility || 0, 2); } else if (CBZ.cityStartGangWar) CBZ.cityStartGangWar(A, B, { free: true }); return true;
  };
  CBZ.cityGangAlly = function (a, b) { if (!rec(a) && !isMe(a)) return false; CBZ.citySetRelation(idOf(a), idOf(b || "player"), "ally"); if (isMe(b || "player")) { calm(rec(a)); if (CBZ.cityGangSetPlayerFriendly) CBZ.cityGangSetPlayerFriendly(idOf(a), true); } return true; };
  // a block or a house of theirs is somebody else's now
  CBZ.cityGangGive = function (from, what, to) {
    const lot = what && what.cx != null ? what : null, A = rec(from); if (what === "house" || !lot && CBZ.gangMansion.of(idOf(from)) && what === CBZ.gangMansion.of(idOf(from)).id) return !!CBZ.gangMansion.give(idOf(from), isMe(to) ? "player" : idOf(to)); if (!lot) return false;
    if (isMe(from)) { const T = rec(to); return !!(T && CBZ.cityPlayerGangLose && CBZ.cityPlayerGangLose(lot, T)); } if (isMe(to)) return !!(CBZ.cityPlayerGangClaimTurf && CBZ.cityPlayerGangClaimTurf(lot.cx, lot.cz)); const T = rec(to); return !!(T && A && CBZ.cityGangCaptureLot && CBZ.cityGangCaptureLot(T, A, lot) !== false);
  };
  // the day it runs out
  CBZ.cityGangTruceTick = function () { const D = K.today(); for (const q of CBZ.cityGangs || []) if (q && q.truce) for (const k in q.truce) if (q.truce[k] > 0 && D > q.truce[k]) { delete q.truce[k]; if (k === "player" && CBZ.gangChat) { const o = crew().find(up); if (o) chat(o, "The truce with the " + String(q.name).replace(/^the /i, "") + " is over today."); } } };
})();
