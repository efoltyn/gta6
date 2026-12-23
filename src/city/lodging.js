/* ============================================================
   city/lodging.js — A ROOM FOR THE NIGHT AT A TOWN'S BOARDING HOUSE.

   Coyote Wells' BOARDING HOUSE traded as a diner: its recipe gave it no
   trade and no word of its name was one, so the town generator made it a
   food counter in an empty hall. It is a lodging house now (trade
   "lodging"): city/towngen.js plans the building the way city/house_plan.js
   plans an inn (a corridor from the street door, the office by the door with
   its counter in a hatch onto the corridor, rooms to let off both sides on
   every floor, each with its own shower room, a stair), the house fit-out
   furnishes it, and the landlady stands behind the hatch. This file is what
   she does for you:

     A room for the night $35   the best room is yours until noon tomorrow.
                                She says its number. Its bed is yours
                                tonight (city/propuse.js bedOwned asks
                                CBZ.cityLodgingBedMine), so a night in it is
                                a full rest and you wake there after a death
                                (city/realestate.js cityHomeSlept).
     Coffee / Sandwich          over the hatch (city/economy.js
                                SHOP_STOCK.lodging, city/shops.js's rows)

   A MOTEL (city/motel.js) rents the same way over its own counter, and there a
   room is worth its price:
     the cheap one  $30   at the far end. One kick opens the door, the wall is
                          thin and somebody is up behind it: most nights you wake
                          half rested, some nights with the door open and money
                          gone.
     the good one   $85   by the office. A chain on the door, the clerk is awake
                          and rings before anybody gets to you. You wake rested.
   What you paid is what the night is asked about (city/nightstreet.js rules.night
   `grade`). The room is yours until noon, its door opens to you
   and to nobody else without a boot, the map marks it, and its bed is a full
   night's rest. The clerk will not let you a room somebody is holed up in
   (city/chase.js), and says so in his own way.

   API: CBZ.cityLodgingDesk(b)       where the landlady stands (towngen.js)
        CBZ.cityLodgingMotelBed(bed) is this motel bed yours tonight
        CBZ.cityMotelRoomFree(lot, grade)   a let room nobody has (of that kind), or null
        CBZ.cityMotelRent(lot, grade)       take one for the night (the desk's own row)
        CBZ.cityLodgingRoom()        the motel room you have now: { lot, grade, door, walk, nx, nz } or null
        CBZ.cityLodgingBedMine(bed)  is this bed in the room you rented
        CBZ.cityLodgingRental()      the live rental { lot, room, until } or null
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const RATE0 = 35, rate = function () { return CBZ.cityInn ? CBZ.cityInn.rate(RATE0) : RATE0; }, MOTEL = { cheap: 30, good: 85 };
  // in a war the motels are full of people from the border (city/refugees.js): the cheap room is one family's, the good one costs double
  const crowded = function () { return !!(CBZ.refugees && CBZ.refugees.full()); }, ask = function (k) { return (MOTEL[k] || MOTEL.cheap) * (crowded() ? 2 : 1); };
  const NOON = 0.25;                     // dayPhase of noon (core/daynight.js: sunrise is 0)
  const R = { lot: null, room: null, until: 0, plan: null, motel: null, grade: null };

  function dayNow() { return CBZ.dayTime ? CBZ.dayTime() : 0; }
  // noon tomorrow, or the day after if tomorrow's noon is under six hours off
  function checkout() {
    const t = dayNow(), d = Math.floor(t), ph = t - d;
    let until = d + NOON + (ph < NOON ? 0 : 1);
    if (until - t < 0.25) until += 1;
    return until;
  }
  function planOf(lot) { const b = lot && lot.building; return (b && b._house && b._house.use === "inn") ? b._house : null; }
  /* ---- A MOTEL'S ROOMS. The building is streamed, so a room is known by its
     NUMBER and looked up in whatever stands there now. `held` is a room
     somebody has who is not you: { label, by } (city/chase.js). */
  function motelOf(lot) { const b = lot && lot.building, M = b && b.motelOf; return M && M.group && M.group.parent ? M : null; }
  function letRoom(lot, label) { const M = motelOf(lot); return M ? M.lets.filter(function (r) { return r.label === label; })[0] || null : null; }
  CBZ.cityMotelRoomFree = function (lot, grade) {
    const M = motelOf(lot);
    if (!M) return null;
    const mine = R.motel && R.lot === lot && live() ? R.motel : null;
    for (const r of M.lets) if ((!grade || r.grade === grade) && !(r.grade === "cheap" && crowded()) && r.label !== mine && !(lot._held && lot._held[r.label])) return r;
    return null;
  };
  CBZ.cityMotelHold = function (lot, label, by) { if (lot) (lot._held || (lot._held = {}))[label] = by || null; };
  CBZ.cityLodgingMotelBed = function (bed) { const L = live(); return !!(L && L.motel && bed && bed.lot === L.lot && bed.motelBed === L.motel); };
  // is the chain on: it is, when somebody is in there (an empty room has nobody to put it on)
  CBZ.cityMotelChained = function (d) { const r = d && d.chain && d.motelRoom, lot = r && r.site; return !!(lot && lot._held && lot._held[r.label]); };
  CBZ.cityLodgingRoom = function () {
    const L = live(), r = L && L.motel ? letRoom(L.lot, L.motel) : null;
    return L && L.motel ? { lot: L.lot, label: L.motel, grade: L.grade, door: r ? r.door : null, walk: r ? r.walk : null, nx: r ? r.nx : 0, nz: r ? r.nz : 0 } : null;
  };
  /* YOUR CAR IN THE BAY BEFORE THE DOOR says somebody is in, to whoever tries doors (city/motelcaller.js, city/roomsafe.js) and to
     whoever knows the car and is after you (city/nightstreet.js). It cuts both ways. */
  CBZ.cityLodgingCarFront = function () {
    const L = live(), r = L && L.motel ? letRoom(L.lot, L.motel) : null, C = CBZ.cityCars || []; if (!r || !r.walk) return null;
    for (let i = 0; i < C.length; i++) {
      const c = C[i]; if (!c || c.dead || c.player || !c.pos || !(c._playerLeft || c.owned)) continue;
      const dx = c.pos.x - r.walk.x, dz = c.pos.z - r.walk.z, f = dx * r.nx + dz * r.nz; if (f > 0.5 && f < 8.5 && Math.abs(dx * r.nz - dz * r.nx) < 3.2) return c;
    }
    return null;
  };
  // the lock knows who paid: said again whenever the building comes back
  let lockT = 0;
  function tendLock(dt) {
    if ((lockT -= dt) > 0) return;
    lockT = 1;
    if (!R.motel) return;
    const lot = R.lot, label = R.motel, r = letRoom(lot, label), ok = !!live();
    if (r && r.door) r.door.playerTenant = ok;
  }
  function live() {
    if (!R.lot) return null;
    if (R.motel) {
      if (dayNow() <= R.until && !R.lot.demolished) return R;
      const r = letRoom(R.lot, R.motel);
      if (r && r.door) r.door.playerTenant = false;
      R.lot = null; R.motel = null; R.room = null;
      return null;
    }
    const plan = planOf(R.lot);
    const A = CBZ.city && CBZ.city.arena;
    const here = !!A && ((A.lots || []).indexOf(R.lot) >= 0 || (A.shopLots || []).indexOf(R.lot) >= 0);
    if (dayNow() > R.until || R.lot.demolished || !plan || plan !== R.plan || !here) { R.lot = null; R.room = null; R.plan = null; return null; }
    return R;
  }
  const _v = new THREE.Vector3();
  // the shell's world matrix, its ancestors first (a town root built this
  // frame has not composed its own yet)
  function grp(b) {
    const g = b && b.group;
    if (!g || !g.worldToLocal) return null;
    try { if (g.updateWorldMatrix) g.updateWorldMatrix(true, false); else g.updateMatrixWorld(true); } catch (e) { return null; }
    return g;
  }
  // building-local (x, y, z) of a world point
  function toLocal(b, x, y, z) {
    _v.set(x, y || 0, z);
    const g = grp(b);
    if (g) g.worldToLocal(_v);
    else { _v.x -= b.ox || 0; _v.z -= b.oz || 0; }
    return _v;
  }
  function toWorld(b, x, y, z) {
    _v.set(x, y || 0, z);
    const g = grp(b);
    if (g) g.localToWorld(_v);
    else { _v.x += b.ox || 0; _v.z += b.oz || 0; }
    return { x: _v.x, y: _v.y, z: _v.z };
  }

  /* WHERE THE LANDLADY STANDS: behind the office counter (city/fitout_house.js
     R_office stands it 0.3 m off the corridor wall, centred 0.31 m short of the
     hatch's middle; its flap is at the far end), facing the corridor. */
  CBZ.cityLodgingDesk = function (b) {
    const plan = b && b._house;
    if (!plan || plan.use !== "inn" || !plan.floors || !plan.floors[0]) return null;
    let off = null;
    for (const r of plan.floors[0].rooms) if (r.type === "office") { off = r; break; }
    const hatch = off && off.doors ? off.doors.filter(function (d) { return d.hatch; })[0] : null;
    if (!hatch) return null;
    const sd = off.sd || 1, F = plan.F;
    const tSpine = sd > 0 ? off.t0 : off.t1;               // the office's corridor wall
    const p = F.P(hatch.a - 0.31, tSpine + sd * 1.15);
    const w = toWorld(b, p.x, plan.tops[0], p.z);
    return { x: w.x, z: w.z, face: F.yaw(0, -sd) };
  };

  // the room she lets: the best one the plan picked (house_plan.js marks it
  // `master`), else the first room upstairs, else any
  function roomToLet(plan) {
    let best = null, up = null, any = null;
    for (const fl of plan.floors) for (const r of fl.rooms) {
      if (r.type !== "guest") continue;
      if (r.master && !best) best = r;
      if (r.k > 0 && !up) up = r;
      if (!any) any = r;
    }
    return best || up || any;
  }
  CBZ.cityLodgingLets = roomToLet;                             // the landlady's spare room: nobody else sleeps in it (city/fitout_house.js)
  function inRoom(plan, b, r, bed) {
    const p = toLocal(b, bed.x, bed.y, bed.z), F = plan.F;
    const d = F.dOf(p.x, p.z), t = F.tOf(p.x, p.z);
    const y0 = plan.tops[r.k] - 0.4, y1 = plan.tops[r.k + 1] != null ? plan.tops[r.k + 1] - 0.2 : y0 + 3.4;
    return d > r.d0 - 0.15 && d < r.d1 + 0.15 && t > Math.min(r.t0, r.t1) - 0.15 && t < Math.max(r.t0, r.t1) + 0.15 && p.y > y0 && p.y < y1;
  }
  CBZ.cityLodgingBedMine = function (bed) {
    const L = live();
    if (!L || !bed || L.motel) return false;
    const b = L.lot.building;
    return !!(b && inRoom(L.plan, b, L.room, bed));
  };
  CBZ.cityLodgingRental = function () { const L = live(); return L ? { lot: L.lot, room: L.room, until: L.until } : null; };

  function say(v, line) { if (CBZ.citySay && v && !v.dead) { try { CBZ.citySay(v, line, "#ffffff", 3.2); } catch (e) {} } }
  function fmt$(n) { return "$" + Math.round(n); }
  function where(r) { return r.k > 0 ? "Top of the stairs" : "Down the hall"; }
  function rent(v, lot) {
    const plan = planOf(lot);
    const r = plan ? roomToLet(plan) : null;
    if (!r) { say(v, "We're full up tonight."); return; }
    if (!CBZ.city || !CBZ.city.spend || !CBZ.city.spend(rate())) { say(v, fmt$(rate()) + " a night. Come back when you have it."); return; }
    v.cash = (v.cash | 0) + rate();
    if (CBZ.sfx) CBZ.sfx("coin");
    R.lot = lot; R.room = r; R.plan = plan; R.motel = null; R.until = checkout();
    if (CBZ.landlady) CBZ.landlady.night(v, lot, rate());
    say(v, "Room " + (r.n || "") + ". " + where(r) + (CBZ.cityInn && !CBZ.cityInn.late() ? ". It's yours till noon, and I lock up at eleven." : ". It's yours till noon."));      // (city/innhour.js ; she says it, and no note says it after her)
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  function rentMotel(v, lot, grade) {
    const r = CBZ.cityMotelRoomFree(lot, grade), rate = ask(r ? r.grade : grade);
    if (!r) { say(v, crowded() ? "Nothing left. They sleep three to a bed." : "Nothing tonight. They're taken."); return; }
    if (!CBZ.city || !CBZ.city.spend || !CBZ.city.spend(rate)) { say(v, fmt$(rate) + " a night, up front."); return; }
    // over the counter and into the drawer, like any other guest's
    if (!(CBZ.cityTill && CBZ.cityTill.sale(lot, { amt: rate, name: "Room " + r.label, you: true }))) v.cash = (v.cash | 0) + rate;
    if (CBZ.sfx) CBZ.sfx("coin");
    if (R.motel) { const was = letRoom(R.lot, R.motel); if (was && was.door) was.door.playerTenant = false; }
    R.lot = lot; R.motel = r.label; R.grade = r.grade; R.room = { n: r.label, k: 0 }; R.plan = null; R.until = checkout();
    if (r.door) r.door.playerTenant = true;
    say(v, r.grade === "good" ? "Room " + r.label + ", next to me. Put the chain on. I'm up all night." : "Room " + r.label + ", the far end. It's cheap. You'll hear why.");
    if (CBZ.landlady) CBZ.landlady.night(v, lot, rate);          // (the third night in a row of them he has something to say)
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint && r.walk) { try { CBZ.fullMap.setWaypoint(r.walk.x, r.walk.z, "Room " + r.label, { exact: true }); } catch (e) {} }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  CBZ.cityLodgingRate = rate;                              // (what she asks at this hour: city/innhour.js, by the thumb)
  CBZ.cityLodgingRent = function (v, lot) { rent(v, lot); const L = live(); return !!(L && L.lot === lot); };       // (the landlady's own row: tools/inn-page.js)
  CBZ.cityMotelRent = function (lot, grade) { const v = lot && lot.building && lot.building.vendor; if (v) rentMotel(v, lot, grade); const L = live(); return !!(L && L.motel && L.lot === lot); };

  // the landlady's own rows (city/shops.js asks every registered file)
  let wired = false;
  function wire() {
    if (wired || !CBZ.cityCounterAsk) return;
    wired = true;
    CBZ.cityCounterAsk(function (v, lot, kind, add) {
      if (kind === "motel") {
        if (!motelOf(lot)) return;
        const L = live();
        if (L && L.lot === lot) add("lodging-room", "Your room, " + L.motel, function (vv) { say(vv, "Room " + L.motel + ", along the walk."); });
        else for (const k of ["good", "cheap"]) if (CBZ.cityMotelRoomFree(lot, k)) add("lodging-" + k, (k === "good" ? "Room by the office " : "The cheap room ") + fmt$(ask(k)), function (vv) { rentMotel(vv, lot, k); });
        return;
      }
      if (kind !== "lodging" || !planOf(lot)) return;
      const L = live();
      if (L && L.lot === lot) { add("lodging-room", "Your room, " + (L.room.n || ""), function (vv) { say(vv, "Room " + (L.room.n || "") + ". " + where(L.room) + "."); }); return; }
      add("lodging-room", "A room for the night " + fmt$(rate()), function (vv) { rent(vv, lot); });
    });
  }
  /* BY THE THUMB, as at the landlady's hatch (city/innhour.js): on a phone the two rooms were a tap on the
     clerk and a wheel, and at dusk that is where a man stands who does not know there is one. */
  let near = null, nearN = 0;
  function clerk() {
    const P = CBZ.player, A = CBZ.city && CBZ.city.arena; if (!A || !P || !P.pos || P.driving || P.dead || CBZ.game && CBZ.game.mode !== "city") return null;
    if (nearN-- <= 0) { nearN = 12; near = null; for (const l of A.shopLots || []) { const v = l && l.kind === "motel" && l.building && l.building.vendor; if (v && !v.dead && v.pos && Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z) < 5) { near = l; break; } } }
    const v = near && near.building && near.building.vendor; if (!v || v.dead || v.ko > 0 || v.rage || v.surrender || !v.pos) return null;
    const dx = v.pos.x - P.pos.x, dz = v.pos.z - P.pos.z, d = Math.hypot(dx, dz), y = CBZ.cam ? CBZ.cam.yaw : 0;
    return d < 3.2 && Math.abs((v.pos.y || 0) - (P.pos.y || 0)) < 1.5 && (-Math.sin(y) * dx - Math.cos(y) * dz) / (d || 1) > 0.45 ? v : null;
  }
  (CBZ.dockWords = CBZ.dockWords || []).push(function () {
    const v = clerk(), lot = near; if (!v || !motelOf(lot)) return null; const L = live(); if (L && L.lot === lot) return null;
    const set = []; for (const k of ["good", "cheap"]) if (CBZ.cityMotelRoomFree(lot, k)) set.push({ id: "motel-" + k, label: (k === "good" ? "By the office, " : "The cheap one, ") + fmt$(ask(k)), fn: function () { rentMotel(v, lot, k); } });
    return set.length ? { name: v.nameKnown ? v.name || "" : "", set: set } : null;
  });
  if (CBZ.onUpdate) CBZ.onUpdate(38.6, function (dt) { if (!wired) wire(); if (R.motel) tendLock(dt || 0.016); });
  // a new run lets nothing
  CBZ.cityLodgingReset = function () { R.lot = null; R.room = null; R.plan = null; R.motel = null; R.grade = null; R.until = 0; };
})();
