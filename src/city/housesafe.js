/* ============================================================
   city/housesafe.js: THE SAFE IN SOMEBODY ELSE'S HOUSE. (Gang City, Frontier)

   Owner: "robbing banks mansions any safe I can fit a realistic amount which is
   millions". A rich man's money stood nowhere: the top suites had a grey box that
   paid a number into your pocket ("THE SAFE. $9,412"), and a mansion had nothing.

   Now a rich house has a steel safe, where its own plan keeps one (city/house_plan.js,
   city/mansions.js: the study, the bedroom closet), and what is in it is what a
   house like that would hold:
     a mansion      three to eight per cent of what it is worth: half a million to
                    five million dollars. A gang boss's house holds the gang's money
     a suite        at the top of a tower, by the tower: 60 to 700 thousand
     a rich house   15 to 90 thousand
     a plain house  a few thousand, a poor one a few hundred
     a flat         three in four, by who lives there (city/fitout_plans.js); a dealer's holds the most
   It is the city's one safe (city/bank.js citySafe): by ear, bar or drill, by a
   charge, or by whoever lives there with a gun on him. The money lies in it in
   bundles, leaves it by hand into a bag, yours or your people's (city/crewbags.js),
   and what you leave behind is still there tomorrow. The owner fills it again in
   ten days.

     CBZ.houseSafes()          those that stand now
     CBZ.houseSafeOf(lot)      what a house like this one holds
     CBZ.houseSafeSites        where a builder put one: { x, y, z, fx, fz (into the
                               wall), b (its building), of, grade }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, NEAR = 34, FAR = 60, REFILL = 10, SITES = CBZ.houseSafeSites || (CBZ.houseSafeSites = []);
  const live = new Map();                                      // key -> { sf, grp, lot, x, z }
  const h01 = function (x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : 0.5; };
  const pace = function () { return CBZ.paceTime ? CBZ.paceTime() : (CBZ.now || 0) / 150; };
  const mine = function (lot) { try { return !!(CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot) || CBZ.zillow && CBZ.zillow.isRentingLot && CBZ.zillow.isRentingLot(lot)); } catch (e) { return false; } };
  // what was taken, and when: { key: [left, at] }, forgotten once it is full again
  const book = function () { const w = g.cityWorld; return w ? w.houseSafes || (w.houseSafes = {}) : {}; };

  function keeps(lot) {
    const b = lot.building, r = h01(lot.cx, lot.cz, 907), H = CBZ.cityHouse; if (!b || !b.home) return null;
    const price = b.home.price || 0, k = function (n, to) { return Math.round(n / to) * to; };
    if (b.mansion || price >= 4e6) return { grade: "office", of: k(Math.max(lot._gang ? 1.4e6 : 4e5, Math.min(5e6, (price || 1.2e7) * (0.03 + 0.05 * r))), 10000) };
    if (!(b._house || b.isHouse) || !H || !H.tier) return null;
    const t = H.tier(lot, b);
    return { grade: "floor", of: t === "rich" ? k(15000 + 75000 * r * r, 500) : t === "mid" ? k(1500 + 8500 * r * r, 100) : k(200 + 1600 * r * r, 20) };
  }
  /* A BOSS'S HOUSE: the safe is where his people's money is (city/gangblood.js). What lies by the desk is part of it, the rest is in here;
     what goes out of here is gone from their treasury, and they know in whose house it was */
  const DESK = 400000, crewOf = function (lot) { const id = lot && lot._gang; return id ? typeof id === "object" ? id : CBZ.cityGangById ? CBZ.cityGangById(id) : null : null; };
  function crewSafe(lot, K) { const q = crewOf(lot); if (!q || q.playerGang || q.id === "player") return null; if (q.houseCash == null) q.houseCash = K.of; return q; }
  CBZ.houseSafeOf = function (lot) { const K = lot && keeps(lot); return K ? K.of : 0; };
  function crewCount(L) {
    const q = L.gang; if (!q) return; const n = Math.max(0, Math.round(CBZ.citySafeState(L.sf).bal)), was = L.had; L.had = n; if (was == null || n >= was) return;
    const v = was - n; q.houseCash = Math.max(0, (q.houseCash || 0) - v); q.treasury = Math.max(0, (q.treasury || 0) - v); L.took = (L.took || 0) + v;
    if (CBZ.gangBlood && CBZ.gangBlood.wrong && L.took >= 20000) { const t = L.took; L.took = 0; CBZ.gangBlood.wrong(q, "stole", t); }
  }
  const keyOf = function (x, z) { return Math.round(x) + "," + Math.round(z); };
  const down = function (b) { return !b || !b.group || !b.group.parent; };

  function stand(key, a, K, lot, b) {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root; if (!root) return;
    if (CBZ.citySafeAt && CBZ.citySafeAt(a.x, a.z, 2.5, a.y)) return;      // (somebody already keeps one there)
    const grp = new THREE.Group(); grp.name = "house-safe"; grp.userData.transient = true; root.add(grp);
    const out = K.grade === "office" ? 0.06 : 0, q = lot ? crewSafe(lot, K) : null, w = q ? [Math.max(0, Math.round((q.houseCash || 0) - DESK)), pace()] : book()[key];
    const sf = CBZ.citySafe({ parent: grp, lx: a.x - a.fx * out, ly: a.y, lz: a.z - a.fz * out, yaw: Math.atan2(-a.fx, -a.fz), gy: 0, floorY: a.y, grade: K.grade, of: K.of, refillDays: q || lot && mine(lot) ? 1e6 : REFILL,
      name: "the safe", id: "house:" + key, was: w && { bal: w[0], t: w[1], openT: w[2] } });
    if (!sf) { root.remove(grp); return; }
    sf.lot = lot || null;
    // who lives here, with his hands up in the same room, says the numbers: he need not be led to it
    sf.keeper = function () {
      for (const p of CBZ.cityPeds || []) {
        if (!p || p.dead || p.companion || !p.pos || !(p.surrender || p.poseHandsUp || p.char && p.char.handsUp)) continue;
        if (Math.hypot(p.pos.x - sf.x, p.pos.z - sf.z) < 7.5 && Math.abs(p.pos.y - sf.y) < 2) return Object.create(p, { _keepBusy: { value: 1 }, pos: { value: { x: sf.x, y: sf.y, z: sf.z } } });
      }
      return null;
    };
    live.set(key, { gang: q, sf: sf, grp: grp, x: a.x, z: a.z, y: a.y, flat: !!a.flat, b: b || null, of: K.of });
  }
  function drop(key) {
    const L = live.get(key); if (!L) return; live.delete(key);
    const s = CBZ.citySafeState(L.sf), B = book(); crewCount(L);
    const left = L.sf.lot && (mine(L.sf.lot) || L.gang && !crewOf(L.sf.lot));
    if (L.gang && !left) delete B[key]; else if (left || s.bal < L.of * 0.995) B[key] = [Math.round(s.bal), +s.t.toFixed(3)].concat(s.openT != null ? [+s.openT.toFixed(3)] : []); else delete B[key];
    CBZ.citySafeDrop(L.sf); if (L.grp.parent) L.grp.parent.remove(L.grp);
  }
  let next = 0;
  CBZ.onUpdate(47.62, function () {
    const t = CBZ.now || 0; if (t < next || !CBZ.citySafeState) return; next = t + 600;
    const P = CBZ.player, A = CBZ.city && CBZ.city.arena;
    if (g.mode !== "city" || !P || !P.pos || !A || !A.lots) { for (const k of Array.from(live.keys())) drop(k); return; }
    const x = P.pos.x, z = P.pos.z, y = P.pos.y || 0;
    for (const L of live.values()) crewCount(L);
    for (const [k, L] of Array.from(live)) if (Math.abs(L.x - x) > FAR || Math.abs(L.z - z) > FAR || L.b && down(L.b) || L.flat && Math.abs(L.y - y) > 9 || L.sf.lot && !L.gang !== !crewOf(L.sf.lot) && !mine(L.sf.lot) && Math.hypot(L.x - x, L.z - z) > 45) {
      // (or a crew has moved in or out since, and nobody stands there to see it. A house that has become yours has what was in it)
      if (!(L.sf.job && !L.sf.job.done)) drop(k); }
    for (const lot of A.lots) {
      const b = lot.building; if (!b || !b.home || lot.demolished || Math.abs(lot.cx - x) > NEAR + (lot.w || 20) / 2 || Math.abs(lot.cz - z) > NEAR + (lot.d || 20) / 2) continue;
      if (!(b.mansion || b._house || b.isHouse) || down(b) || lot._noSafe) continue;
      const key = keyOf(lot.cx, lot.cz); if (live.has(key)) continue; const was = book()[key]; if (mine(lot) && !(was && was[0] > 0)) continue;
      const K = keeps(lot); if (!K) continue;
      let a = null; try { a = CBZ.cityHouse && CBZ.cityHouse.spot ? CBZ.cityHouse.spot(lot, "safe") : null; } catch (e) { a = null; }
      if (a && a.y != null && Math.abs(a.x - x) < NEAR && Math.abs(a.z - z) < NEAR) stand(key, a, K, lot, b);
    }
    for (let i = SITES.length - 1; i >= 0; i--) {
      const s = SITES[i]; if (Math.abs(s.x - x) > NEAR || Math.abs(s.z - z) > NEAR || Math.abs(s.y - y) > 7) continue;
      if (down(s.b)) { SITES.splice(i, 1); continue; }
      const key = keyOf(s.x, s.z) + (s.flat ? "," + Math.round(s.y) : ""); if (!live.has(key)) stand(key, s, s, s.lot || null, s.b);
    }
  });
  CBZ.houseSafes = function () { return Array.from(live, function (q) { const L = q[1]; return { key: q[0], x: L.x, y: L.y, z: L.z, of: L.of, sf: L.sf }; }); };
  CBZ.houseSafes.keeps = keeps;
})();
