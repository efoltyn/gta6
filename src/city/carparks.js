/* ============================================================
   city/carparks.js — A CAR PARK HAS CARS IN IT.

   WHAT WAS WRONG. Every surface car park outside downtown was painted and
   empty: the metro planner's mall and stadium lots (hundreds of metres of
   stall lines round Kingsport's and Karvel's malls, big-box stores, strip
   malls and stadiums), the airport's long-stay lot and the ground deck of its
   multi-storey. Not one car in thousands of bays, at noon, beside the busiest
   buildings in the region: a car park sized for nobody.

   WHAT THIS IS. One registry of real stalls (centre, heading, which way the
   door is) that any builder fills by calling CBZ.carParks.register(), and one
   streamer that parks REAL cars in them (CBZ.cityAddParkedCar: enterable,
   stealable, solid, instanced past 35 m and LOD'd like every parked car) when
   the eye comes near a lot, and takes the untouched ones away again when it
   leaves. A lot fills the way a real one does: densest in the rows nearest
   the entrance, thinning toward the far end, with gaps; front-in mostly, a
   few backed in; ordinary cars mostly and the odd exotic; every car in the
   paint street cars wear (vehicles.js streetPaint), not its catalogue colour.

   Sources registered here:
     - every car park a metro city paints (metro_ground.js: its solve's lots
       and the blocks a lot fills), with the same stall grid it paints (bands
       of two 5.4 m rows on a 7.4 m aisle, 2.7 m bays), and its door on the
       side facing the building it serves;
   and by their builders:
     - the airport's surface lot and its multi-storey's ground deck
       (island_airport.js).

   Cost. A lot is filled only while the eye is within FILL_IN of it, capped per
   lot and in total, and spawned a few cars a tick. Past FILL_OUT the cars still
   standing in their bays are scrapped; a car anyone moved, damaged, took or
   left behind is the world's from then on and is never touched.
   ?cfg_CAR_PARK_FILL=0 turns it all off.

   Exposes CBZ.carParks { register, stallsOfLot, audit }.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.CAR_PARK_FILL == null) CFG.CAR_PARK_FILL = true;

  // metres from the eye to the lot's edge, and real cars at once (per lot: 6 %
  // of a big lot's bays, within LOT_CAP..LOT_CAP_MAX; and in all). A phone
  // fills only the lots it can see through its fog, with fewer cars.
  // MEASURED (desktop, 1180x700, an aerial over Kingsport's mall lot with two
  // lots filled, ~140 cars): +1.6 M triangles, +530 draw calls; a street-level
  // view of a downtown street: no change.
  const PHONE = !!CBZ.isMobileDevice;
  const FILL_IN = PHONE ? 140 : 200, FILL_OUT = PHONE ? 200 : 300;
  const LOT_CAP = PHONE ? 25 : 45, LOT_CAP_MAX = PHONE ? 40 : 65, TOTAL_CAP = PHONE ? 80 : 130;
  const PER_TICK = 3;                    // cars spawned per tick (0.25 s): smooth fill with no driving stutter

  const hash = function (x, z, s) {
    if (CBZ.hash01) return CBZ.hash01(x, z, s);
    const v = Math.sin(x * 12.9898 + z * 78.233 + s * 37.719) * 43758.5453;
    return v - Math.floor(v);
  };

  // ---------------------------------------------------------------- registry
  const lots = [];
  /* rec: { id, stalls: [{ x, z, h, y?, model? }], door: { x, z } | null, cap?, fill?(dn, stall) }
     h is the heading the car faces (this game's forward is (sin h, cos h));
     y the deck a stall stands on in a multi-storey (omitted: the ground). */
  function register(rec) {
    if (!rec || !rec.stalls || !rec.stalls.length) return null;
    for (const L of lots) if (L.id === rec.id) return L;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const s of rec.stalls) { if (s.x < x0) x0 = s.x; if (s.x > x1) x1 = s.x; if (s.z < z0) z0 = s.z; if (s.z > z1) z1 = s.z; }
    const door = rec.door || { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    let far = 1;
    for (const s of rec.stalls) far = Math.max(far, Math.hypot(s.x - door.x, s.z - door.z));
    // which bays are taken: a position hash against an occupancy that falls
    // off from the door (near rows ~90 %, the far end ~5 %), nearest first
    const occ = rec.fill || function (dn) { return 0.05 + 0.85 * Math.pow(1 - dn, 1.7); };
    const pick = [];
    for (const s of rec.stalls) {
      const dn = Math.hypot(s.x - door.x, s.z - door.z) / far;
      if (hash(s.x + (s.y || 0) * 7.1, s.z, 0x7c1) < occ(dn, s)) pick.push({ s: s, dn: dn + (s.y || 0) * 0.02 });
    }
    // a lot with more taken bays than the cap keeps the same spread, thinned
    // evenly (not the nearest N: that left one dense blob by the door in an
    // otherwise empty sea), and fills nearest the door first
    const cap = rec.cap || Math.min(LOT_CAP_MAX, Math.max(LOT_CAP, Math.round(rec.stalls.length * 0.06)));
    let keep = pick;
    if (pick.length > cap) {
      const k = cap / pick.length;
      keep = pick.filter(function (p) { return hash(p.s.x + (p.s.y || 0) * 7.1, p.s.z, 0x7c6) < k; });
    }
    keep.sort(function (a, b) { return a.dn - b.dn; });
    const L = {
      id: rec.id, x0: x0 - 3, x1: x1 + 3, z0: z0 - 3, z1: z1 + 3, door: door, bays: rec.stalls.length,
      pick: keep.slice(0, cap).map(function (p) { return p.s; }),
      on: false, todo: [], wait: 0, cars: [], root: null, kind: rec.kind || "lot",
    };
    lots.push(L);
    return L;
  }

  // ---------------------------------------------------------------- the streamer
  const _eye = new THREE.Vector3();
  function eye() {
    const cam = CBZ.camera || (CBZ.game && CBZ.game.camera);
    if (cam && cam.getWorldPosition) return cam.getWorldPosition(_eye);
    const P = CBZ.player;
    return P && P.pos ? _eye.set(P.pos.x, P.pos.y || 0, P.pos.z) : null;
  }
  function rectDist(L, x, z) {
    const dx = x < L.x0 ? L.x0 - x : x > L.x1 ? x - L.x1 : 0;
    const dz = z < L.z0 ? L.z0 - z : z > L.z1 ? z - L.z1 : 0;
    return Math.hypot(dx, dz);
  }
  let live = 0;
  function untouched(c, s) {
    if (!c || c.dead || c.player || c.owned || c.stolen || c._playerLeft || c.abandoned || c._wrecked) return false;
    if (CBZ.cashBags && CBZ.cashBags.inVehicle && CBZ.cashBags.inVehicle(c).length > 0) return false;
    if (c.crumple || (c.engineHp != null && c.engineHp < 100) || c.occ && (c.occ.rigs || c.occ.jacked)) return false;
    return Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < 1.5;
  }
  // no car comes into a bay or leaves one while somebody can see it (core/sight.js)
  const ASKS = 8;                        // bays asked about per tick (it casts rays)
  function hidden(s) { return !CBZ.unseen || CBZ.unseen({ x: s.x, y: s.y, z: s.z, r: 2.4, h: 1.6 }); }
  function release(L) {
    for (let n = Math.min(ASKS, L.cars.length); n > 0; n--) {
      const e = L.cars.shift();
      if (untouched(e.c, e.s) && CBZ.cityScrapCar) {
        if (!hidden(e.bay)) { L.cars.push(e); continue; }              // (he sees it: it stays, asked again)
        try { CBZ.cityScrapCar(e.c); } catch (err) {}
        L.todo.push(e.bay);
      }
      live--;
    }
    if (live < 0) live = 0;
    if (!L.cars.length) L.on = false;
  }
  function park(L, s) {
    const hx = s.x + (s.y || 0) * 7.1;                              // (a deck above is another bay)
    const own = s.model || null;                                     // a bay that is a certain car's (city/buses.js), square in it
    const m = own || (CBZ.cityParkedModelAt ? CBZ.cityParkedModelAt(hx, s.z) : null);   // (vehicles.js: weighted the way cars are owned)
    if (!own && m && m.livery) return;                                       // a taxi waits on a rank, not in a bay
    // most drive in nose first; one in seven backed in
    const h = own ? s.h : s.h + (hash(hx, s.z, 0x7c3) < 0.14 ? Math.PI : 0) + (hash(hx, s.z, 0x7c4) - 0.5) * 0.06;
    const j = own ? 0 : (hash(hx, s.z, 0x7c5) - 0.5) * 0.24;                 // a little off the bay's centreline
    const x = s.x + Math.cos(s.h) * j, z = s.z - Math.sin(s.h) * j;
    let c = null;
    try { c = CBZ.cityAddParkedCar(x, z, h, own ? { model: own, color: own.color } : m ? { modelName: m.name } : {}); } catch (e) { c = null; }
    if (!c) return;
    c._carPark = L.id;
    if (s.y != null && s.y > 0.5) {
      // an upper deck: seated on its slab the way a showroom's upper-floor
      // car is (vehicles.js spawnIndoorCars), not dropped to the ground
      c._indoorCar = true; c._indoorKind = "carpark"; c._indoorFloorY = s.y; c._noParkReclaim = true;
      c.pos.y = s.y; c._terrY = s.y;
      if (c.group) c.group.position.y = s.y;
    }
    L.cars.push({ c: c, s: { x: x, z: z }, bay: s });
    live++;
  }
  let _t = 0;
  function tick(dt) {
    const g = CBZ.game;
    if (!CFG.CAR_PARK_FILL || !g || g.mode !== "city" || g.state !== "playing") return;
    if (!CBZ.city || !CBZ.city.arena || !CBZ.cityAddParkedCar || !lots.length) return;
    _t -= dt || 0.016;
    if (_t > 0) return;
    _t = 0.25;
    const root = CBZ.city.arena.root;
    const E = eye(); if (!E) return;
    // a rebuilt world: every lot starts again (cityAddParkedCar purged the old fixtures)
    for (const L of lots) if (L.on && L.root !== root) { L.cars.length = 0; L.on = false; }
    live = 0;
    for (const L of lots) live += L.cars.length;
    let best = null, bd = 1e9;
    const alt = Math.max(0, E.y || 0);
    for (const L of lots) {
      const dh = rectDist(L, E.x, E.z);
      const d = alt > 40 ? Math.hypot(dh, alt) : dh;
      if (L.on && d > FILL_OUT) { release(L); continue; }
      if (!L.on && d < FILL_IN) { L.on = true; L.root = root; L.todo = L.pick.slice(); L.wait = 0; }
      if (L.wait > 0) L.wait -= 0.25;
      else if (L.on && L.todo.length && d < bd) { bd = d; best = L; }
    }
    if (!best) return;
    const P = CBZ.player;
    const budget = (P && P.driving && Math.abs(P.speed || 0) > 10) ? 1 : PER_TICK;
    let put = 0;
    for (let n = Math.min(ASKS, best.todo.length); n > 0 && put < budget && live < TOTAL_CAP; n--) {
      const s = best.todo.shift();
      if (!hidden(s)) { best.todo.push(s); continue; }                   // (in view: later)
      park(best, s); put++;
    }
    if (!put) best.wait = 1;                                             // (all in view: another lot's turn)
  }
  if (CBZ.onUpdate) CBZ.onUpdate(55.47, tick);

  // ---------------------------------------------------------------- metro lots
  /* The stall grid metro_ground.js paints in a plan.parking "lot": across the
     short side, bands of [row 5.4][aisle 7.4][row 5.4] every 18.6 m from 0.8 m
     in; along the long side, bay lines every 2.7 m from 3 m in. A car in the
     first row of a band faces away from the aisle (-across), in the second
     row (+across). */
  function stallsOfLot(r) {
    const alongX = (r.x1 - r.x0) >= (r.z1 - r.z0);
    const L0 = alongX ? r.x0 : r.z0, L1 = alongX ? r.x1 : r.z1, S0 = alongX ? r.z0 : r.x0, S1 = alongX ? r.z1 : r.x1;
    const out = [];
    const headOf = function (sgn) { return alongX ? (sgn > 0 ? 0 : Math.PI) : (sgn > 0 ? Math.PI / 2 : -Math.PI / 2); };
    for (let s = S0 + 0.8; s + 18.2 <= S1 - 0.5; s += 18.6) {
      for (const row of [[s + 2.7, -1], [s + 15.5, 1]]) {
        for (let l = L0 + 3; l + 2.7 <= L1 - 3 + 1e-6; l += 2.7) {
          const a = l + 1.35;
          out.push(alongX ? { x: a, z: row[0], h: headOf(row[1]) } : { x: row[0], z: a, h: headOf(row[1]) });
        }
      }
    }
    return out;
  }
  function metroLots() {
    for (const M of CBZ.metroCities || []) {
      const P = M.plan, S = M.solve;
      if (!P || !S) continue;
      const B = P.bldgs || [];
      // the rects metro_ground.js actually paints stalls in: the lots as the
      // solve clipped them to their pad / block / the rail, and the blocks a
      // lot fills whole (their inner edge, 0.3 m in)
      const rects = [];
      for (const l of S.lots || []) if (l.kind === "lot") rects.push(l);
      for (const b of S.blocks || []) if (b.lotAll) rects.push({ x0: b.x0 + b.sw + 0.3, x1: b.x1 - b.sw - 0.3, z0: b.z0 + b.sw + 0.3, z1: b.z1 - b.sw - 0.3 });
      rects.forEach(function (r, i) {
        const st = stallsOfLot(r); if (!st.length) return;
        // the building it serves: the nearest one to the lot's middle; the
        // door is the point of the lot nearest that building
        const mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2;
        let b = null, bd = 1e9;
        for (const q of B) { const d = Math.hypot(q.x - mx, q.z - mz); if (d < bd) { bd = d; b = q; } }
        const door = b ? { x: Math.max(r.x0, Math.min(r.x1, b.x)), z: Math.max(r.z0, Math.min(r.z1, b.z)) } : null;
        register({ id: M.id + ":lot" + i, stalls: st, door: door });
      });
    }
  }
  if (CBZ.addLandmass) CBZ.addLandmass(function () { try { metroLots(); } catch (e) { console.error("[carparks] metro", e); } }, 45);

  CBZ.carParks = {
    register: register,
    stallsOfLot: stallsOfLot,
    audit: function () {
      return { lots: lots.length, stalls: lots.reduce(function (n, L) { return n + L.bays; }, 0),
        picked: lots.reduce(function (n, L) { return n + L.pick.length; }, 0), on: lots.filter(function (L) { return L.on; }).map(function (L) { return L.id; }), live: live,
        filled: lots.filter(function (L) { return L.cars.length; }).map(function (L) { return [L.id, L.cars.length]; }) };
    },
    lots: lots,
  };
})();
