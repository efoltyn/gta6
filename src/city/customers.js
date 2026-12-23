/* ============================================================
   city/customers.js — THE TRADE YOU CAN SEE.

   Owner (2026-12-21): "businesses just, their cash register just fills up $1
   at a time, very unrealistically."

   city/shops.js keeps a shop's day as a list of sales, and a shop nobody is
   near is settled off that list. Stand where you can see the counter and the
   list stops being the truth: this file ATTENDS the shop (CBZ.cityTill.attend)
   and the only money that goes in the drawer is what somebody walks in and
   hands over. The list still says when the next one is due and what he is
   after (cityTill.next), so a lunch rush is a rush and a gun shop is quiet.

   A CUSTOMER is somebody who was already on the pavement (city/errand.js
   fit): he turns in at the door, looks along the shelves, waits his turn a
   pace behind whoever is being served, stands at the counter while the keeper
   rings it up, and is his own man again outside. What he pays comes out of his
   pocket (he is topped up if he is short: he walked in to buy it). A keeper
   who is dead, held up or gone serves nobody, and a gun out in the shop
   empties it.

   Cost: a scan of the shops every second, and at most five borrowed people
   (three on a phone). Flag: CONFIG.CUSTOMERS (?cfg_CUSTOMERS=0).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.CUSTOMERS == null) CFG.CUSTOMERS = true;
  const PHONE = !!CBZ.isMobileDevice;
  const SEE = 30, KEEP = 40, MAX = PHONE ? 3 : 5, IN_SHOP = PHONE ? 2 : 3, ASK_R = 48, LEAD_S = 16;
  // who is served some other way: a man at a felt table, a car on the hook
  const NOT = { bank: 1, casino: 1, arena: 1, raceway: 1, racepark: 1, paintball: 1, transit: 1, drugs: 1 };

  let _st = null, _s = 0x2c1f;
  function rng() { if (!_st && CBZ.seedStream) { try { _st = CBZ.seedStream("customers"); } catch (e) {} } if (_st) return _st(); _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  const hyp = function (ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); };
  const hourS = function () { return CBZ.hourSeconds ? CBZ.hourSeconds() : 120; };
  const SHOPS = new Map();          // lot -> { lot, way, due, line: [customers] }

  function clerk(lot) {
    const v = lot.building && lot.building.vendor;
    return v && !v.dead && !(v.ko > 0) && !v._keepFree && !v.surrender && !v.poseHandsUp && !v.rage && !v.reportState ? v : null;      // (reportState: he is on the phone to the police)
  }
  function count() { let n = 0; for (const [, S] of SHOPS) n += S.line.length; return n; }
  function open(lot) {
    const way = CBZ.cityErrand.wayIn(lot);
    if (!way) return;
    CBZ.cityTill.attend(lot, true);
    SHOPS.set(lot, { lot: lot, way: way, due: CBZ.cityTill.next(lot, CBZ.cityTill.now()), line: [] });
  }
  function shut(S, scared) {
    CBZ.cityTill.attend(S.lot, false);
    for (const c of S.line) letGo(c, scared ? S : null);
    SHOPS.delete(S.lot);
  }
  function letGo(c, scare) {
    const p = c.ped;
    p._customer = null;
    if (p.dead) return;
    CBZ.cityErrand.free(p);
    if (scare && CBZ.cityFleeFrom) { try { CBZ.cityFleeFrom(p, scare.way.counter.x, scare.way.counter.z); } catch (e) {} }
  }
  function cast(S) {
    let best = null, bd = ASK_R;
    for (const p of CBZ.cityPeds || []) {
      if (!CBZ.cityErrand.fit(p) || p._customer || p._thief || (p._shopT || 0) > (CBZ.now || 0)) continue;
      if (Math.abs((p.pos.y || 0) - (S.lot.building.vendor ? S.lot.building.vendor.pos.y : 0)) > 2) continue;
      const d = hyp(p.pos.x, p.pos.z, S.way.out.x, S.way.out.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // a spot along the shelves: off to one side of the counter, short of it
  function browseAt(S) {
    const w = S.way, s = rng() < 0.5 ? -1 : 1, tx = -w.nz, tz = w.nx, m = 1.2 + rng() * 1.6;
    return { x: (w.inside.x + w.counter.x) / 2 + tx * s * m, z: (w.inside.z + w.counter.z) / 2 + tz * s * m };
  }

  function step(S, c, i, dt) {
    const p = c.ped, w = S.way, E = CBZ.cityErrand;
    c.t += dt; c.all += dt;
    if (p.dead || p.ko > 0 || !p.controlled || c.all > 110) return true;
    const at = function (q, r) { return hyp(p.pos.x, p.pos.z, q.x, q.z) < r; };
    const next = function (ph) { c.phase = ph; c.t = 0; };
    if (c.phase === "come") {
      E.go(p, w.out.x, w.out.z);
      // (somebody is coming out: he waits for him, the doorway is one man wide)
      if (at(w.out, 0.9)) { if (c.t < 40 && S.line.some(function (o) { return o !== c && (o.phase === "out" || o.phase === "leave" && hyp(o.ped.pos.x, o.ped.pos.z, w.inside.x, w.inside.z) < 2); })) E.stand(p); else next("in"); }
    }
    else if (c.phase === "in") { E.through(p, w.inside, 0, w); if (at(w.inside, 0.5) || c.t > 6) next("look"); }
    else if (c.phase === "look") {
      if (c.t < 5 && !at(c.look, 0.7) && !c.there) E.go(p, c.look.x, c.look.z);
      else { if (!c.there) { c.there = true; c.t = 0; c.stay = 2 + rng() * 3.5; } E.stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, c.look.x * 2 - w.counter.x, c.look.z * 2 - w.counter.z, 0.4); if (c.t > c.stay) next("queue"); }
    } else if (c.phase === "queue") {
      // the counter is one man's at a time; the next stands a pace back toward the door
      let ahead = 0; for (const o of S.line) if (o !== c && (o.phase === "pay" || (o.phase === "queue" && o.q < c.q))) ahead++;
      const q = ahead ? E.toward(w.counter, w.inside, 1.1 * ahead) : w.counter;
      E.go(p, q.x, q.z);
      if (at(q, ahead ? 0.8 : 0.65)) { E.stand(p); face(p, S); if (!ahead) next("pay"); }
      else if (c.t > 14 && !ahead) next("pay");
    } else if (c.phase === "pay") {
      E.stand(p); face(p, S);
      const v = clerk(S.lot);
      if (!v) return true;
      if (!c.paid && c.t > 1.6) {
        c.paid = true;
        p.cash = Math.max(p.cash | 0, c.buy.amt);
        if (CBZ.cityTill.sale(S.lot, c.buy)) { p.cash -= c.buy.amt; ring(S); }
      }
      if (c.t > 2.6) next("leave");
    } else if (c.phase === "leave") { E.go(p, w.inside.x, w.inside.z); if (at(w.inside, 0.9) || c.t > 9) next("out"); }
    else if (c.phase === "out") { E.through(p, w.out, 0, w); if (at(w.out, 0.6) || c.t > 6) {
      p._shopT = (CBZ.now || 0) + 120000;
      c.room = c.paid && S.lot.kind === "motel" && CBZ.cityMotelDoorFor ? CBZ.cityMotelDoorFor(S.lot, rng()) : null;
      if (!c.room) return true;
      c.all = 40; next("room");
    } }
    // he has a key in his hand: along the walk to his door, and in, if nobody is watching him do it
    else if (c.phase === "room") {
      if (!c.there2) { E.go(p, c.room.x, c.room.z); if (at(c.room, 0.7)) { c.there2 = true; c.t = 0; } else if (c.t > 30) return true; }
      else { E.stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, c.room.fx, c.room.fz, 0.4); if (c.t > 1.8) { if (CBZ.leave && CBZ.leave.unseen(p.pos)) p.enterT = 30 + rng() * 40; return true; } }
    }
    return false;
  }
  function face(p, S) { const v = S.lot.building.vendor; if (v && CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, v.pos.x, v.pos.z, 0.4); }
  function ring(S) { const P = CBZ.player; if (CBZ.sfx && P && P.pos && hyp(P.pos.x, P.pos.z, S.way.counter.x, S.way.counter.z) < 9) { try { CBZ.sfx("coin", 0.25); } catch (e) {} } }

  let scanT = 0;
  function scan() {
    const P = CBZ.player, A = CBZ.city && CBZ.city.arena;
    const x = P.pos.x, z = P.pos.z;
    for (const [lot, S] of Array.from(SHOPS)) {
      const held = lot.building && lot.building.vendor && (lot.building.vendor.surrender || lot.building.vendor.poseHandsUp || lot.building.vendor.rage);
      if (lot.demolished || hyp(S.way.door.x, S.way.door.z, x, z) > KEEP || !lot.building.vendor || lot.building.vendor.dead) shut(S, false);
      else if (held) shut(S, true);
    }
    const off = function (lot) { return hyp(lot.cx, lot.cz, x, z) - Math.min(lot.w || 14, lot.d || 14) / 2; };
    let best = null, bd = SEE;
    for (const lot of (A && A.shopLots) || []) {
      if (SHOPS.has(lot) || NOT[lot.kind] || lot.demolished || !clerk(lot) || !CBZ.cityTill.points(lot).length) continue;
      const d = off(lot);
      if (d < bd) { bd = d; best = lot; }
    }
    if (!best) return;
    /* THE SHOP YOU ARE AT IS THE ONE THAT IS WATCHED. A town's shops stand
       closer together than KEEP: the two you had passed held on to both places,
       and the one you walked into took its money out of the book with nobody at
       the counter. The farther one gives way. */
    if (SHOPS.size >= (PHONE ? 1 : 2)) {
      let far = null, fd = bd + 5;
      for (const [lot, S] of SHOPS) { const d = off(lot); if (d > fd && !S.line.some(function (c) { return c.phase === "pay"; })) { fd = d; far = S; } }
      if (!far) return;
      shut(far, false);
    }
    open(best);
  }

  CBZ.onUpdate(33.45, function (dt) {
    if (CFG.CUSTOMERS === false || !g || g.mode !== "city" || g.state !== "playing" || !CBZ.player || !CBZ.player.pos || !CBZ.cityErrand || !CBZ.cityTill || !CBZ.cityTill.attend) return;
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
    dt = Math.min(0.1, dt);
    if ((scanT -= dt) <= 0) { scanT = 1; scan(); }
    for (const [, S] of SHOPS) {
      const now = CBZ.cityTill.now();
      if (S.due && (S.due.t - now) * hourS() < LEAD_S) {
        const p = S.line.length < IN_SHOP && count() < MAX ? cast(S) : null;
        /* THE SHOP YOU STAND IN SOLD A FIFTH OF WHAT IT SELLS WITH NOBODY LOOKING: three people cannot buy what sixty
           would, so watching over a shop of yours was the way to have it earn nothing. Small things nobody came for
           are on the next one's list: he is sent for the lunches of the whole workshop. */
        const small = S.due.amt <= 25;
        if (!p && small) { const m = S.miss || (S.miss = { n: 0, amt: 0 }); if (m.n < 4) { m.n++; m.amt += S.due.amt; } }
        else if (p && small && S.miss && S.miss.n) { S.due = { t: S.due.t, amt: S.due.amt + S.miss.amt, name: S.due.name + " and " + S.miss.n + " more" }; S.miss = null; }
        if (p) { p._customer = S; CBZ.cityErrand.hold(p); S.line.push({ ped: p, phase: "come", t: 0, all: 0, q: S.n = (S.n | 0) + 1, buy: { amt: S.due.amt, name: S.due.name }, look: browseAt(S) }); }
        // (nobody about to send in, or no room: that one goes unsold, and the next is asked for)
        S.due = CBZ.cityTill.next(S.lot, Math.max(now, S.due.t));
      }
      for (let i = S.line.length - 1; i >= 0; i--) {
        let done = true;
        try { done = step(S, S.line[i], i, dt); } catch (e) { if (window.console) console.error("[customer]", e); }
        if (done) { const c = S.line[i]; S.line.splice(i, 1); letGo(c, null); }
      }
    }
  });

  CBZ.cityCustomers = {
    at: function (lot) { const S = SHOPS.get(lot); return S ? S.line.slice() : []; },
    shops: function () { return Array.from(SHOPS.keys()); },
    clear: function () { for (const [, S] of Array.from(SHOPS)) shut(S, false); },
  };
})();
