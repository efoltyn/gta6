/* ============================================================
   city/homedoor.js: YOUR OWN FLAT AT NIGHT, AND THE DOOR YOU CHOSE FOR IT.
   (Gang City, Frontier)

   Owner: "cool things at motels and apartments once sleeping is needed, because
   nighttime is dark and you can get robbed, beat up, killed, attacked."

   A flat you own or rent in a block has a door on a corridor (city/interior_
   programs.js, the unit city/house_plan.js planned). Whoever is after you used to
   stand at the street door while you slept eleven floors up. Now it is the same
   night as in a motel (city/motelcaller.js, the same people): they come up, they
   knock at your door, and what happens next is mostly that door.

     as it came    three kicks, or a pick and nine seconds
     a deadbolt    six, and a pick takes twenty
     a steel door  nobody gets through it with a boot or a pick. The police have
                   a ram, and need a while

   Both are bought at a hardware store and fitted at the door ("Fit the deadbolt").
   A door that was forced has lost what was on it.

   API  CBZ.cityHomeDoor
     room(lot)     { lot, label, grade: "home", level, rec } | null   (null: no such flat, or not yours)
     level(lot)    0 as it came | 1 deadbolt | 2 steel
     offer(door)   what you carry that fits this door: "Deadbolt" | "Steel Door" | ""
     fit(door)     fit it
     broken(lot)   somebody came through it
     word(door)    what is on it, for the card
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.game) return;
  const g = CBZ.game, GOODS = ["", "Deadbolt", "Steel Door"];
  const keyOf = function (lot) { return Math.round(lot.cx) + "," + Math.round(lot.cz); };
  const locks = function () { return g.cityHomeLock || (g.cityHomeLock = {}); };
  const level = function (lot) { return lot ? locks()[keyOf(lot)] | 0 : 0; };
  const mine = function (lot) { return !!(lot && ((CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) || (CBZ.cityHomeKey && CBZ.cityHomeKey(lot)))); };
  function save() { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }

  /* the flat as a night caller knows it: a point in the doorway, the way out of
     it, and the rooms he looks in, one after the other (motelcaller.js reads
     them in the room's own metres: across the door, and out of it) */
  function record(lot) {
    const b = lot && lot.building, plan = b && b._flat, U = plan && plan.unit; if (!U || !plan.F || !CBZ.cityUnitDoors) return null;
    const c = plan._night; if (c && c.door && CBZ.cityUnitDoors.on(b, U.y, 1).indexOf(c.door) >= 0) return c;
    const d = CBZ.cityUnitDoors.on(b, U.y, 1).filter(function (q) { return q.id === U.id; })[0]; if (!d) return null;
    const F = plan.F, ox = d.ox || 0, oz = d.oz || 0, nx = -U.inX, nz = -U.inZ, o = F.P(0, 0), x = o.x + ox, z = o.z + oz, gy = d.floorY;
    const rm = function (q) { const dx = q.x + ox - x, dz = q.z + oz - z; return [dx * nz - dz * nx, dx * nx + dz * nz]; };
    const R = plan.floors[0].rooms, mid = function (r) { return rm(F.P((r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2)); }, size = function (r) { return (r.d1 - r.d0) * (r.t1 - r.t0); };
    const beds = R.filter(function (r) { return /^(bed|studio)$/.test(r.type); }), wet = R.filter(function (r) { return /^(bath|ensuite|wc)$/.test(r.type); });
    const day = R.filter(function (r) { return !/^(bed|studio|bath|ensuite|wc|store|foyer|lobby|corridor)$/.test(r.type); }).sort(function (a, e) { return size(e) - size(a); }).slice(0, 1);
    const rec = { flat: true, label: U.label || "", x: x, z: z, gy: gy, nx: nx, nz: nz, door: d, site: lot, out: [[0, 0.75], [0.95, 0.85], [-0.95, 0.85]], sill: [0, -0.9], look: day.concat(beds, wet).map(mid) };
    rec.walk = { x: x + nx * 0.75, z: z + nz * 0.75 };
    rec.inside = function (q) { const y = q.y || 0; return y > gy - 0.8 && y < gy + 2.8 && q.x > U.x0 + ox - 0.05 && q.x < U.x1 + ox + 0.05 && q.z > U.z0 + oz - 0.05 && q.z < U.z1 + oz + 0.05; };
    plan._night = rec; return rec;
  }
  function room(lot) {
    if (!lot || !mine(lot)) return null;
    const rec = record(lot); return rec ? { lot: lot, label: rec.label, grade: "home", level: level(lot), rec: rec } : null;
  }
  // the door of a flat of yours -> its lot
  function lotOf(d) {
    if (!d || !d.isHomeUnit && !d.playerTenant) return null;
    const A = CBZ.city && CBZ.city.arena, L = (A && A.homeLots) || []; if (d._homeLot && !d._homeLot.demolished) return mine(d._homeLot) ? d._homeLot : null;
    for (let i = 0; i < L.length; i++) { const b = L[i] && L[i].building, u = b && b._flat && b._flat.unit; if (u && u.id === d.id) { d._homeLot = L[i]; return mine(L[i]) ? L[i] : null; } }
    return null;
  }
  function offer(d) {
    const lot = lotOf(d), E = CBZ.cityEcon; if (!lot || !E || !E.count) return "";
    const now = level(lot); for (let i = 2; i > now; i--) if (E.count(GOODS[i]) > 0) return GOODS[i];
    return "";
  }
  function fit(d) {
    const what = offer(d), lot = lotOf(d); if (!what) return false;
    if (!CBZ.cityEcon.take || CBZ.cityEcon.take(what, 1) === false) return false;
    locks()[keyOf(lot)] = GOODS.indexOf(what); d.forced = false; d.kicks = 0; if (CBZ.sfx) CBZ.sfx("rack"); save();
    if (CBZ.city && CBZ.city.note) CBZ.city.note(what === "Deadbolt" ? "A finger's width of steel in the frame." : "It shuts like a safe.", 2.4);
    return true;
  }
  // somebody came through it: the bolt is torn out, a steel door hangs from its frame
  function broken(lot) { const k = lot && keyOf(lot); if (k && locks()[k]) { delete locks()[k]; save(); } }
  CBZ.cityHomeDoor = { room: room, level: level, offer: offer, fit: fit, broken: broken, lotOf: lotOf, word: function (d) { const lot = lotOf(d); return lot ? ["", "Deadbolt", "Steel door"][level(lot)] : ""; } };
})();
