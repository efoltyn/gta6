/* ============================================================
   city/homedoor.js: WHERE YOU LIVE, AT NIGHT, AND THE DOOR YOU CHOSE FOR IT.
   (Gang City, Frontier)

   Owner: "cool things at motels and apartments once sleeping is needed, because
   nighttime is dark and you can get robbed, beat up, killed, attacked."

   A flat you own or rent in a block has a door on a corridor (city/interior_
   programs.js, the unit city/house_plan.js planned). Whoever is after you used to
   stand at the street door while you slept eleven floors up. Now it is the same
   night as in a motel (city/motelcaller.js, the same people): they come up, they
   knock at your door, and what happens next is mostly that door.

   ONE DOOR, ONE WAY OF COMING, EVERYWHERE YOU SLEEP UNDER A ROOF OF YOUR OWN:
     a flat        its door on the corridor
     a house       its street door, and at three stars a man at the back door if it
                   has one. They look through the ground floor; upstairs they hear you
     the tenant's  the one room a poor man starts in (city/origins.js)

     as it came    three kicks, or a pick and nine seconds
     a deadbolt    six, and a pick takes twenty
     a steel door  nobody gets through it with a boot or a pick. The police have
                   a ram, and need a while

   Both are bought at a hardware store and fitted at the door ("Fit the deadbolt").
   A door that was forced has lost what was on it.

   API  CBZ.cityHomeDoor
     room(lot)     { lot, label, grade: "home", level, rec } | null   (null: not yours, or nothing there yet)
     unit(lot)     the unit of the block that is yours (its id, storey and door) | null for a house
     storey(door)  a flat of yours on the same storey as this door: its unit | null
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
  // the rooms he looks in, from the points in a plan's own (d, t)
  function framed(o) {
    const nx = o.nx, nz = o.nz, x = o.x, z = o.z, rm = function (p) { const dx = p.x - x, dz = p.z - z; return [dx * nz - dz * nx, dx * nx + dz * nz]; }, w = o.reach || 0.75;
    const rec = { flat: true, label: o.label || "", x: x, z: z, gy: o.gy, nx: nx, nz: nz, door: o.door, site: o.lot, out: [[0, w], [0.95, w + 0.1], [-0.95, w + 0.1]], sill: [0, -0.9], look: o.look.map(rm), inside: o.inside };
    rec.walk = { x: x + nx * w, z: z + nz * w }; rec.rm = rm; return rec;
  }
  /* A HOUSE. Its street door is not one of the corridor kit's (city/buildings.js swings it, for whoever walks into it): `door`
     is a hand on it, with the names a night caller knows a door by */
  function house(lot) {
    const b = lot && lot.building, plan = b && b._house; if (!plan || !plan.F || plan.use === "inn" || plan.use === "flop" || !b.doors) return null;
    const dr = b.doors.filter(function (q) { return q && q.home && !q.back && !q.demolished; })[0]; if (!dr || !isFinite(dr.wx)) return null;
    if (plan._night && plan._night.door.street === dr) return plan._night;
    const a = +b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), ox = b.ox || 0, oz = b.oz || 0, F = plan.F, W = function (d, t) { const p = F.P(d, t); return { x: ox + p.x * c + p.z * s, z: oz - p.x * s + p.z * c }; };
    const gy = (plan.tops ? plan.tops[0] : 0.14) + ((b.group && b.group.position && b.group.position.y) || 0), top = gy + (plan.floors[plan.floors.length - 1].ceil - plan.floors[0].y);
    const G = plan.floors[0].rooms, mid = function (r) { return W((r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2); }, size = function (r) { return (r.d1 - r.d0) * (r.t1 - r.t0); }, some = function (re, n) { return G.filter(function (r) { return re.test(r.type); }).sort(function (q, e) { return size(e) - size(q); }).slice(0, n); };
    const door = { id: "house:" + keyOf(lot), label: "the front door", street: dr, x: dr.wx, z: dr.wz, floorY: gy, col: dr.col, forced: false, kicks: 0, get open() { return !!dr.open; } };
    const rec = framed({ lot: lot, label: (b.home && b.home.name) || b.name || "the house", x: dr.wx, z: dr.wz, nx: -dr.inx, nz: -dr.inz, gy: gy, door: door, reach: 1.3,
      look: some(/^(living|great|studio|flatliv|flatstudio)$/, 1).concat(some(/^(kitchen|dining|mess)$/, 1), some(/^(bed|study)$/, 2), some(/^(bath|wc|ensuite)$/, 1)).map(mid),
      inside: function (q) { const y = q.y || 0; if (y < gy - 0.8 || y > top + 0.6) return false; const dx = q.x - ox, dz = q.z - oz, lx = dx * c - dz * s, lz = dx * s + dz * c; return lx > F.ix0 - 0.05 && lx < F.ix1 + 0.05 && lz > F.iz0 - 0.05 && lz < F.iz1 + 0.05; } });
    rec.house = true; rec.up = plan.floors.length > 1; if (!rec.look.length) rec.look.push([0, -3]);
    const bk = b.doors.filter(function (q) { return q && q.back && isFinite(q.wx); })[0]; if (bk) { rec.back = rec.rm({ x: bk.wx - bk.inx * 1.5, z: bk.wz - bk.inz * 1.5 }); rec.backFace = Math.atan2(bk.inx, bk.inz); }
    plan._night = rec; return rec;
  }
  // the one room of the tenant's start: a unit like any other in the block, and nobody's deed
  function tenantUnit(lot) {
    const b = lot && lot.building, S = b && CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null; if (!S || !S.floors) return null;
    for (const k in S.floors) { const L = S.floors[k].info && S.floors[k].info.units; if (L) for (const U of L) if (U && U.playerTenant && U.plan && U.plan.F) return U; }
    return null;
  }
  // is that spot in the unit: between its own walls, on its own floor
  const within = function (U, d) { const ox = d.ox || 0, oz = d.oz || 0, gy = d.floorY; return function (q) { const y = q.y || 0; return y > gy - 0.8 && y < gy + 2.8 && q.x > U.x0 + ox - 0.05 && q.x < U.x1 + ox + 0.05 && q.z > U.z0 + oz - 0.05 && q.z < U.z1 + oz + 0.05; }; };
  // the same for the flat behind any door of a block (null: that door has no flat of its own)
  function behindDoor(b, d) {
    const S = b && d && CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null; if (!S || !S.floors) return null;
    for (const k in S.floors) { const L = S.floors[k].info && S.floors[k].info.units; if (L) for (const U of L) if (U && U.id === d.id && isFinite(U.x0) && Math.abs(U.y - d.floorY) < 1.4) return within(U, d); }
    return null;
  }
  function tenant(lot) {
    const U = tenantUnit(lot), b = lot && lot.building; if (!U || !CBZ.cityUnitDoors) return null;
    const d = CBZ.cityUnitDoors.on(b, U.y, 1).filter(function (q) { return q.id === U.id; })[0]; if (!d) return null; if (U._night && U._night.door === d) return U._night;
    const pl = U.plan, F = pl.F, ox = d.ox || 0, oz = d.oz || 0, W = function (p) { return { x: p.x + ox, z: p.z + oz }; }, o = W(F.P(0, 0)), gy = d.floorY, L = pl.living || { d0: 1.5, d1: Math.max(3, F.D - 1) };
    const look = [W(F.P((L.d0 + L.d1) / 2, 0))]; if (pl.bed && pl.kind === "onebed") look.push(W(pl.bed)); if (pl.bath) look.push(W(F.P((pl.bath.d0 + pl.bath.d1) / 2, (pl.bath.tWall + pl.bath.tEdge) / 2)));
    return (U._night = framed({ lot: lot, label: U.label, x: o.x, z: o.z, nx: -U.inX, nz: -U.inZ, gy: gy, door: d, look: look, inside: within(U, d) }));
  }
  function unit(lot) { const u = mine(lot) && lot.building && lot.building._flat ? lot.building._flat.unit : null; return u || tenantUnit(lot); }
  const lots = function () { const A = CBZ.city && CBZ.city.arena; return A ? (A.homeLots || []).concat(A.lots || []) : []; };
  function storey(d) { if (!d || !d.b) return null; const L = lots(); for (let i = 0; i < L.length; i++) { const b = L[i] && L[i].building; if (!b || !(d.b === b || b.group && d.b.group === b.group)) continue; const u = unit(L[i]); if (u && Math.abs((u.y || 0) - d.floorY) < 1) return u; } return null; }
  function room(lot) {
    if (!lot) return null;
    const rec = mine(lot) && (record(lot) || house(lot)) || tenant(lot), dr = rec && rec.door;
    // (forced last night: it has been hung again since)
    if (dr && dr.forced && dr.forcedNight !== (CBZ.dayCount ? CBZ.dayCount() | 0 : 0)) { dr.forced = false; dr.kicks = 0; }
    return rec ? { lot: lot, label: rec.label, grade: "home", level: level(lot), rec: rec } : null;
  }
  // the door of a flat of yours -> its lot
  function lotOf(d) {
    if (d && d.street) d = d.street;
    if (!d || !d.isHomeUnit && !d.playerTenant && !d.home) return null;
    if (d._homeLot && !d._homeLot.demolished) return mine(d._homeLot) || d.playerTenant ? d._homeLot : null;       // (a house's street door: city/realestate.js stamps it)
    if (d.home) return null;
    const L = lots(); for (let i = 0; i < L.length; i++) { const u = L[i] && L[i].building ? unit(L[i]) : null; if (u && u.id === d.id) { d._homeLot = L[i]; return L[i]; } }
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
  CBZ.cityHomeDoor = { room: room, behind: behindDoor, unit: unit, storey: storey, level: level, offer: offer, fit: fit, broken: broken, lotOf: lotOf, word: function (d) { const lot = lotOf(d); return lot ? ["", "Deadbolt", "Steel door"][level(lot)] : ""; } };
})();
