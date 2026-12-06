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

   API: CBZ.cityLodgingDesk(b)       where the landlady stands (towngen.js)
        CBZ.cityLodgingBedMine(bed)  is this bed in the room you rented
        CBZ.cityLodgingRental()      the live rental { lot, room, until } or null
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const RATE = 35;
  const NOON = 0.25;                     // dayPhase of noon (core/daynight.js: sunrise is 0)
  const R = { lot: null, room: null, until: 0, plan: null };

  function dayNow() { return CBZ.dayTime ? CBZ.dayTime() : 0; }
  // noon tomorrow, or the day after if tomorrow's noon is under six hours off
  function checkout() {
    const t = dayNow(), d = Math.floor(t), ph = t - d;
    let until = d + NOON + (ph < NOON ? 0 : 1);
    if (until - t < 0.25) until += 1;
    return until;
  }
  function planOf(lot) { const b = lot && lot.building; return (b && b._house && b._house.use === "inn") ? b._house : null; }
  function live() {
    if (!R.lot) return null;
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
  function inRoom(plan, b, r, bed) {
    const p = toLocal(b, bed.x, bed.y, bed.z), F = plan.F;
    const d = F.dOf(p.x, p.z), t = F.tOf(p.x, p.z);
    const y0 = plan.tops[r.k] - 0.4, y1 = plan.tops[r.k + 1] != null ? plan.tops[r.k + 1] - 0.2 : y0 + 3.4;
    return d > r.d0 - 0.15 && d < r.d1 + 0.15 && t > Math.min(r.t0, r.t1) - 0.15 && t < Math.max(r.t0, r.t1) + 0.15 && p.y > y0 && p.y < y1;
  }
  CBZ.cityLodgingBedMine = function (bed) {
    const L = live();
    if (!L || !bed) return false;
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
    if (!CBZ.city || !CBZ.city.spend || !CBZ.city.spend(RATE)) { say(v, fmt$(RATE) + " a night. Come back when you have it."); return; }
    v.cash = (v.cash | 0) + RATE;
    if (CBZ.sfx) CBZ.sfx("coin");
    R.lot = lot; R.room = r; R.plan = plan; R.until = checkout();
    say(v, "Room " + (r.n || "") + ". " + where(r) + ". Checkout's noon.");
    if (CBZ.city.note) CBZ.city.note("Room " + (r.n || "") + " is yours until noon. Sleep in its bed.", 3.0);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // the landlady's own rows (city/shops.js asks every registered file)
  let wired = false;
  function wire() {
    if (wired || !CBZ.cityCounterAsk) return;
    wired = true;
    CBZ.cityCounterAsk(function (v, lot, kind, add) {
      if (kind !== "lodging" || !planOf(lot)) return;
      const L = live();
      if (L && L.lot === lot) { add("lodging-room", "Your room, " + (L.room.n || ""), function (vv) { say(vv, "Room " + (L.room.n || "") + ". " + where(L.room) + "."); }); return; }
      add("lodging-room", "A room for the night " + fmt$(RATE), function (vv) { rent(vv, lot); });
    });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.6, function () { if (!wired) wire(); });
  // a new run lets nothing
  CBZ.cityLodgingReset = function () { R.lot = null; R.room = null; R.plan = null; R.until = 0; };
})();
