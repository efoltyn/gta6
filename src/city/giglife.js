/* ============================================================
   city/giglife.js — THE VISIBLE GIG ECONOMY (couriers & cabs that DRIVE).

   WHY-first: the city already has couriers, delivery drivers and cab
   drivers in its job table (aigoals.js CITY_JOBS) — but they just walked
   to a storefront door and "clocked in" at a black box. A courier whose
   whole job is to MOVE THINGS that never moves is a lie the player can
   see through. This module gives them a felt, in-world WHY they're on the
   road: a courier carries a VISIBLE package from a shop to someone's
   door; a cab carries a VISIBLE FARE from a stand to a destination. Money
   changes hands at the dropoff. That is the economy you can WATCH happen —
   and (via gigfleet.js) it is how a player-owned gig company's employees
   appear on the street earning the boss money.

   This file owns three things, all feature-detected and headless/MP-safe:

     1) GIG ANCHOR PAIRS — at city build it registers work-anchors
        (worldmap.js CBZ.registerWorkAnchor) so the SAME anchor system the
        biome workers use also describes "where a gig starts / ends":
          • kind 'gig-pickup' at FOOD/SHOP lots (role 'courier' at a store
            counter, role 'cabstand' at transit/gas) — where a run BEGINS.
          • kind 'gig-drop'   at RESIDENTIAL/OFFICE lots — where it ENDS.
        These are pure data points; aigoals.js' goGigRun routes a driver
        pickup→dropoff across them.

     2) THE GIG CAR — an ordinary cityMakeCar with car.npcDriver set. It
        starts at the kerb by the door (assistant.js cityKerbSpot) and is
        driven to the kerb by the other one along the lanes (vehicles.js
        cityRouteDrive), like every car somebody drives somewhere. It used to
        start where the driver stood, a step inside the shop, and head for a
        spot a step inside the next one as the crow flies: downtown every run
        there is goes through houses, 3.8 of them, 59 of 163 metres indoors,
        and with nobody within 180 m no wall counted. It carries a visible
        prop: a package box (courier) or a seated live passenger actor (cab).
        Concurrency is hard-capped so the streets never fill with gig cars.

     3) HELPERS FOR gigfleet.js — cityGigClaimPickup / cityGigNearestDrop /
        cityGigSpawnCar / cityGigReturnCar + cap query, so a company can
        spawn its own liveried drivers onto the same machinery.

   Runs its loop at onUpdate order 36.5 — AFTER aigoals @33 (which sets the
   goal + spawns the car) and BEFORE vehicles.js @37 (which drives it). City
   mode only; defers entirely when not in city / no arena.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const now = () => CBZ.now || 0;

  // independent deterministic PRNG (never touch peds.js / aigoals.js streams)
  let _s = 90217;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }

  function inCity() { return g && g.mode === "city"; }
  function noSim() { return CBZ.net && CBZ.net.noSim && CBZ.net.noSim(); }  // MP guest: host owns sim
  function arena() { return CBZ.city && CBZ.city.arena; }

  // ============================================================
  //  CONCURRENCY CAP — gig cars are expensive (a real car + a driven loop)
  //  and the WHY is "a run you can WATCH", not "gridlock". Keep it to a
  //  handful citywide; respects the spirit of vehicles.js' npcDrivers>=3
  //  carjack cap (we can't read that private counter, so we cap our own
  //  pool — the two are independent kinds of NPC driver). The cap RIDES the
  //  LIVE quality tier (lo 2 → hi 6) and is read at every check, so the
  //  pause-menu slider takes effect immediately.
  // ============================================================
  const GIG_CAR_MAX = () => Math.round(CBZ.qScale ? CBZ.qScale(2, 6) : 3);
  let _gigCars = [];                  // live gig cars we own (bounded by GIG_CAR_MAX)

  function activeGigCars() {
    // prune dead/ejected first so the count is honest
    for (let i = _gigCars.length - 1; i >= 0; i--) {
      const c = _gigCars[i];
      if (!c || c.dead || !c.group || !c.group.parent || c.npcDriver == null) { if (c && (c._gigFare || c._gigProp)) CBZ.cityGigReturnCar(c, false); else _gigCars.splice(i, 1); }
    }
    return _gigCars.length;
  }
  CBZ.cityGigCount = activeGigCars;   // gigfleet.js reads this for HUD / dispatch budget
  CBZ.cityGigCap = function () { return GIG_CAR_MAX(); };

  // ============================================================
  //  GIG ANCHORS — registered at city build into CBZ.cityWorkAnchors.
  //  These are a SEPARATE kind from the biome anchors (officejobs.js'
  //  cityClaimWorkAnchor keys off CITY_JOBS[job].anchor, which the gig jobs
  //  don't set), so we own claim/release ourselves below — no collision.
  // ------------------------------------------------------------
  //  PICKUP lots: where a gig BEGINS. food/shop counters for couriers, a
  //  transit/gas curb for cabs (a cab stand). DROP lots: where it ENDS —
  //  someone's home or an office tower. We tag each anchor record with
  //  .gig 'pickup'|'drop' + .role so the helpers + goGigRun can filter fast.
  // ============================================================
  const PICKUP_KINDS = ["food", "electronics", "hardware", "clothing", "pawn", "gas", "transit", "pharmacy"];
  const CABSTAND_KINDS = ["transit", "gas", "casino", "bar"];
  const DROP_SHOP_KINDS = ["office", "bank", "cityhall", "realtor"];  // office-side dropoffs (shopLots)

  let _pickups = [], _drops = [];     // cached refs into cityWorkAnchors (for the helpers)

  function regAnchor(rec) {
    if (!CBZ.registerWorkAnchor) return null;
    const a = CBZ.registerWorkAnchor(rec);
    return a;
  }

  // register the gig anchor pairs from the live arena's lots. Called from the
  // landmass builder (after lots exist) AND idempotently re-checked each driver
  // tick if the arena swapped under us without a rebuild (defensive).
  function buildGigAnchors(A) {
    _pickups = []; _drops = [];
    if (!A) return;
    const shop = A.shopLots || [], homes = A.homeLots || [];
    // ---- PICKUPS (couriers at stores, cabs at stands) ----
    for (let i = 0; i < shop.length; i++) {
      const l = shop[i];
      if (!l || !l.building || !l.building.door) continue;
      const d = l.building.door, isCab = CABSTAND_KINDS.indexOf(l.kind) >= 0, isPick = PICKUP_KINDS.indexOf(l.kind) >= 0;
      if (!isCab && !isPick) continue;
      const a = regAnchor({
        biome: "city", kind: "gig-pickup", x: d.x, z: d.z,
        role: isCab ? "cabstand" : "courier",
        gig: "pickup", lotKind: l.kind, cap: 4, lot: l,
        // a curb spot just off the door so the car has somewhere to pull up
        spots: [{ x: d.x, z: d.z }],
      });
      if (a) _pickups.push(a);
    }
    // ---- DROPOFFS (homes + office towers) ----
    for (let i = 0; i < homes.length; i++) {
      const l = homes[i];
      const dx = (l.building && l.building.door) ? l.building.door.x : l.cx;
      const dz = (l.building && l.building.door) ? l.building.door.z : l.cz;
      if (dx == null) continue;
      const a = regAnchor({ biome: "city", kind: "gig-drop", x: dx, z: dz, role: "resident", gig: "drop", cap: 99, lot: l });
      if (a) _drops.push(a);
    }
    for (let i = 0; i < shop.length; i++) {
      const l = shop[i];
      if (!l || DROP_SHOP_KINDS.indexOf(l.kind) < 0) continue;
      const dx = (l.building && l.building.door) ? l.building.door.x : l.cx;
      const dz = (l.building && l.building.door) ? l.building.door.z : l.cz;
      if (dx == null) continue;
      const a = regAnchor({ biome: "city", kind: "gig-drop", x: dx, z: dz, role: "office", gig: "drop", cap: 99, lot: l });
      if (a) _drops.push(a);
    }
  }

  // the live gig-anchor lists, rebuilt lazily if the arena swapped (cityWorkAnchors
  // is wiped + rebuilt per run by cityWorldGeo, so a stale ref can't survive a run,
  // but a re-cache keeps _pickups/_drops pointing at THIS run's records).
  let _seenWA = null;
  function ensureAnchors() {
    const list = CBZ.cityWorkAnchors;
    if (!list) return false;
    if (list !== _seenWA || (!_pickups.length && !_drops.length)) {
      // re-derive our cached views from whatever pickups/drops live in the list now
      _pickups = list.filter((a) => a && a.gig === "pickup");
      _drops = list.filter((a) => a && a.gig === "drop");
      _seenWA = list;
    }
    return _pickups.length > 0 && _drops.length > 0;
  }

  /* THE KERB BY A DOOR. An anchor is a door (and downtown its record is the spot
     a step inside); a car stands in the street before it. Found when it is
     asked for: what is parked there changes. null: no kerb a car can stand at. */
  function kerbBy(a, reach) {
    return CBZ.cityKerbSpot && CBZ.cityRouteDrive ? CBZ.cityKerbSpot(a.x, a.z, { reach: reach || 70, halfW: 1.1, halfL: 2.6 }) : null;
  }

  // ---- public helpers (goGigRun + gigfleet.js consume these) ----------------

  // nearest gig-pickup of the right role for this ped's job, with a free slot.
  // 'cab driver' wants a cabstand; couriers/delivery want a store counter.
  CBZ.cityGigClaimPickup = function (ped) {
    if (!ped || !ensureAnchors()) return null;
    if (ped._gigPickup && _pickups.indexOf(ped._gigPickup) >= 0 &&
        ped._gigPickup.occupants.indexOf(ped) >= 0) return ped._gigPickup;
    const wantCab = ped.job === "cab driver";
    const px = ped.pos ? ped.pos.x : 0, pz = ped.pos ? ped.pos.z : 0;
    let best = null, bd = Infinity;
    for (let i = 0; i < _pickups.length; i++) {
      const a = _pickups[i];
      if (a.lot && a.lot.demolished) continue;      // no counter/curb left to stage at
      const roleOk = wantCab ? (a.role === "cabstand") : (a.role === "courier");
      if (!roleOk) continue;
      if (a.occupants.length >= (a.cap | 0) && a.occupants.indexOf(ped) < 0) continue;
      const dd = (a.x - px) * (a.x - px) + (a.z - pz) * (a.z - pz);
      if (dd < bd) { bd = dd; best = a; }
    }
    // cab fallback: if no dedicated stand, a cab can pick up at any pickup point
    if (!best && wantCab) for (let i = 0; i < _pickups.length; i++) {
      const a = _pickups[i];
      if (a.lot && a.lot.demolished) continue;
      if (a.occupants.length >= (a.cap | 0)) continue;
      const dd = (a.x - px) * (a.x - px) + (a.z - pz) * (a.z - pz);
      if (dd < bd) { bd = dd; best = a; }
    }
    const k = best && kerbBy(best);
    if (!k) return null;
    best.spots[0] = { x: k.x, z: k.z, heading: k.heading };           // (he walks to his car, not into the shop)
    if (best.occupants.indexOf(ped) < 0) best.occupants.push(ped);
    ped._gigPickup = best;
    return best;
  };
  CBZ.cityGigReleasePickup = function (ped) {
    if (!ped) return;
    const a = ped._gigPickup;
    if (a && a.occupants) { const i = a.occupants.indexOf(ped); if (i >= 0) a.occupants.splice(i, 1); }
    ped._gigPickup = null;
  };

  // a dropoff a sensible distance from the pickup (a real run goes SOMEWHERE),
  // weighted toward farther drops so the player actually sees the car travel.
  CBZ.cityGigNearestDrop = function (fromX, fromZ, minDist) {
    if (!ensureAnchors()) return null;
    minDist = minDist || 30;
    let best = null, bestScore = -1;
    for (let i = 0; i < _drops.length; i++) {
      const a = _drops[i];
      if (a.lot && a.lot.demolished) continue;      // no door to drop the package at
      const d = Math.hypot(a.x - fromX, a.z - fromZ);
      if (d < minDist) continue;
      // prefer mid-range drops (visible trip, not a cross-map slog), small jitter
      const score = (1 / (1 + Math.abs(d - 120) / 120)) * (0.7 + rng() * 0.6);
      if (score > bestScore) { bestScore = score; best = a; }
    }
    // if everything's too close, just take the farthest we have
    if (!best) for (let i = 0; i < _drops.length; i++) {
      const a = _drops[i]; if (a.lot && a.lot.demolished) continue;
      const d = Math.hypot(a.x - fromX, a.z - fromZ);
      if (d > bestScore) { bestScore = d; best = a; }
    }
    const k = best && kerbBy(best);
    return k ? { x: k.x, z: k.z, heading: k.heading, lot: best.lot, role: best.role, gig: "drop", door: { x: best.x, z: best.z } } : null;
  };

  // ============================================================
  //  VISIBLE PROPS — the WHY you can SEE. A courier's package rides in the
  //  car (and is shown only when on-screen via the car's own visibility).
  //  A cab fare is a standard city actor attached to the rear seat through
  //  npcLife, not a capsule pretending to be a person. The driver uses the
  //  same attachment contract, so the real driver is visible at the wheel.
  // ============================================================
  let _pkgGeo = null, _pkgMat = null;
  function pkgGeo() { return _pkgGeo || (_pkgGeo = new THREE.BoxGeometry(0.5, 0.45, 0.4)); }
  function pkgMat() { return _pkgMat || (_pkgMat = new THREE.MeshLambertMaterial({ color: 0xb98a4b })); }

  function addPackageProp(car) {
    if (car._gigProp || !car.group) return;
    const m = new THREE.Mesh(pkgGeo(), pkgMat());
    m.position.set(0, 0.95, -0.15);          // on the back seat / parcel shelf
    m.rotation.y = 0.3;
    car.group.add(m);
    car._gigProp = m;
  }
  function safeFareDraft(p, driver) {
    if (!p || p === driver || !CBZ.npcLife || !CBZ.npcLife.draftableCity(p)) return false;
    const P = CBZ.player; if (!P || !P.pos) return true;
    const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d2 = dx * dx + dz * dz;
    if (d2 >= 90 * 90) return true;
    if (d2 < 40 * 40) return false;
    const d = Math.sqrt(d2) || 1, yaw = CBZ.cam ? CBZ.cam.yaw : 0;
    return (dx / d) * -Math.sin(yaw) + (dz / d) * -Math.cos(yaw) < -0.15;
  }
  function addFareActor(car, driver) {
    if (!car || car._gigFare || !car.group || !CBZ.npcLife) return null;
    // THE REAL REAR SEAT of this body, kerb side (vehicles.js
    // carSeatPlacement: floor-rooted, fitted, in the cabin's frame) — not a
    // typed point that floated a full-size fare half out through the roof
    const placement = (CBZ.carSeatPlacement && (CBZ.carSeatPlacement(car, "rearR") || CBZ.carSeatPlacement(car, "shotgun"))) ||
      { parent: car.group, anchor: { x: -0.42, y: 0.55, z: -0.35, yaw: 0, pose: "sit", state: "sit" } };
    const slot = placement.anchor.carSeat;
    if (slot && (slot === "driver" || CBZ.carSeats?.occupant(car, slot))) return null;
    let fare = CBZ.npcLife.claimCity("cabPassenger", placement, function (p) { return safeFareDraft(p, driver); });
    let spawned = false;
    if (!fare) {
      fare = CBZ.npcLife.spawnCity("cabPassenger", Object.assign({ rng: rng }, placement));
      spawned = !!fare;
    }
    if (!fare) return null;
    fare.inCar = car; fare.controlled = true; fare._gigPassenger = true;
    fare._gigFareSpawned = spawned;
    if (slot) CBZ.carSeats?.claim(car, slot, { kind: "npc", ref: fare });
    car._gigFare = fare;
    return fare;
  }
  // Out by his own door (city/boarding.js) and on his feet beside the car; then() once he stands there.
  // Only where nobody sees it, or with no door to go through, he is simply put there.
  function getOut(car, p, id, back, then) {
    const B = CBZ.boarding, seat = B && B.seatById && p._npcAttached && !p.dead && !car.dead ? B.seatById(car, id) : null;
    const beside = function () {
      if (p.dead && p._npcAttached) return;                  // (who died in his seat stays in it)
      if (p._npcAttached) CBZ.npcLife.detach(p, { parent: (arena() && arena().root) || CBZ.scene, state: "walk" });
      const h = car.heading || 0;
      if (car.pos && !p.dead) { p.pos.set(car.pos.x - Math.cos(h) * 1.7 - Math.sin(h) * back, 0, car.pos.z + Math.sin(h) * 1.7 - Math.cos(h) * back); if (p.target) p.target.copy(p.pos); }
    };
    if (seat && !(CBZ.unseen && CBZ.unseen(car.group))) {
      if (!p._cbzSeat) p._cbzSeat = { veh: car, id: seat.id, seat: seat, role: "crew" };
      if (B.alight(p, { onDone: function () { p._cbzSeat = null; if (p._npcAttached) beside(); then(); } })) return;
    }
    p._cbzSeat = null; beside(); then();
  }
  function releaseFareActor(car) {
    const fare = car && car._gigFare;
    if (!fare) return;
    car._gigFare = null;
    const A = arena(), root = (A && A.root) || CBZ.scene, spawned = !!fare._gigFareSpawned;
    fare._gigFareSpawned = false;
    // (a fare made for the ride goes with it only unseen; watched, he gets out and walks off)
    if (spawned && CBZ.npcLife.destroyCity && (!CBZ.leave || CBZ.leave.unseen(car.pos))) { CBZ.carSeats?.releaseRef(car, fare); CBZ.npcLife.destroyCity(fare); return; }
    const a = fare._npcAttached && fare._npcAttached.anchor;
    getOut(car, fare, a && a.carSeat || "rearR", 1.1, function () {
      CBZ.carSeats?.releaseRef(car, fare);
      if (fare.dead) return;
      CBZ.npcLife.release(fare, { parent: root, state: "walk" });
      fare.inCar = null; fare.controlled = false; fare._gigPassenger = false;
      fare.state = "walk"; fare.pause = Math.max(fare.pause || 0, 0.5);
      if (spawned && CBZ.leave) CBZ.leave.go(fare, { tag: "gig-fare", remove: (f) => CBZ.npcLife.destroyCity(f) });
    });
  }
  function clearProp(car) {
    releaseFareActor(car);
    if (car && car._gigProp) {
      const box = car._gigProp, take = () => { if (box.parent) box.parent.remove(box); };
      if (CBZ.unseen) CBZ.unseen(box, take); else take();      // not out of a watched back window
      car._gigProp = null;
    }
  }

  // ============================================================
  //  SPAWN / RETURN a gig car. cityMakeCar gives a real, detailed car; the
  //  driver rides visibly and vehicles.js drives it along the lanes.
  // ============================================================
  CBZ.cityGigSpawnCar = function (ped, dropAnchor, opts) {
    if (!ped || ped.dead || !inCity() || noSim()) return null;
    if (activeGigCars() >= GIG_CAR_MAX()) return null;
    const A = arena(); if (!A || !CBZ.cityMakeCar) return null;
    opts = opts || {};
    const econ = CBZ.cityEcon;
    let model = econ && econ.pickCar ? econ.pickCar(false) : null;
    if (opts.color != null) model = Object.assign({}, model || {}, { color: opts.color });   // company livery
    // at the kerb he walked to, the way that side of the street runs; not under anybody's eyes
    const at = kerbBy(ped.pos, 40);
    if (!at || !dropAnchor || !CBZ.cityRouteDrive || (CBZ.npcMintSafe && !CBZ.npcMintSafe(at.x, at.z, 24))) return null;
    const car = CBZ.cityMakeCar(at.x, at.z, at.heading, Math.abs(Math.cos(at.heading)) > 0.7, model, 0.25);
    if (!car) return null;
    car.ai = true; car.stolen = false; car.owned = false;
    car.baseV = 10 + rng() * 3;
    car._gig = true;
    car._gigKind = (ped.job === "cab driver") ? "cab" : "courier";
    car._gigCompany = opts.company || null;     // gigfleet.js tags employer rides
    // Ride the real driver: controlled so aigoals/peds won't fight us for it,
    // but visibly attached at the wheel instead of hidden while the car moves.
    ped.controlled = true;
    // THE DRIVER'S SEAT, at the wheel (+X, LHD) — the old typed anchor sat him
    // at -X, the passenger side, full size with his head out of the roof,
    // next to the traffic blob vehicles.js had already put at the wheel. This
    // car carries exactly the people this file put in it, so the ambient
    // crew comes out first (gangs.js's drive-by car does the same).
    if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(car);
    // In view he walks over to it and gets in by its door; the loop below waits for him.
    const walks = !!(CBZ.boarding && CBZ.unseen && !CBZ.unseen(ped.group) && CBZ.boarding.board(ped, car, { slot: "driver" }));
    car.npcDriver = ped; car._gigIn = !walks;
    if (!walks) {
      ped.inCar = car;
      const drvSeat = (CBZ.carSeatPlacement && CBZ.carSeatPlacement(car, "driver")) ||
        { parent: car.group, anchor: { x: 0.42, y: 0.55, z: 0.38, yaw: 0, pose: "sit", state: "sit" } };
      if (CBZ.npcLife && CBZ.npcLife.attach(ped, drvSeat.parent, drvSeat.anchor)) {
        if (ped.group) ped.group.visible = true;
      } else if (ped.group) ped.group.visible = false;
    }
    // the visible cargo / fare
    if (car._gigKind === "cab") addFareActor(car, ped); else addPackageProp(car);
    _gigCars.push(car);
    return car;
  };

  // THE RUN IS OVER: the car rolls to its place, the fare and the driver get
  // out by their doors, and it stays at the kerb, a parked car, until nobody
  // sees it go (never a car the player has taken: that one lives on as any other).
  const _ending = [];
  CBZ.cityGigReturnCar = function (car, paid) {
    if (!car) return;
    const i = _gigCars.indexOf(car); if (i >= 0) _gigCars.splice(i, 1);
    car._gig = false; car._gigTarget = null;
    if (!_ending.some((e) => e.car === car)) _ending.push({ car: car, t: 0, out: false });
  };
  function endRun(e, dt) {
    const car = e.car, ped = car.npcDriver, gone = car.dead || car.player || !car.group || !car.group.parent;
    e.t += dt;
    if (e.out) return e.out === 2;
    if (car.player && !car.dead && Math.abs(car.v || 0) > 1) return false;      // (driven off with somebody in the back: he gets out where it stops)
    if (!gone && ped && !ped.dead && car._gigIn && Math.abs(car.v || 0) > 0.5 && e.t < 8) return false;
    clearProp(car);
    car._routeDrive = null;
    if (car.player) return true;                     // (taken with him in it, or after he got out: whoever pulled him out has him)
    car.ai = false; car.v = 0; car.road = null;
    const done = function () {
      e.out = 2;
      if (car.npcDriver === ped) car.npcDriver = null;
      if (ped && !ped.dead) { ped.inCar = null; ped.controlled = false; if (ped.group) ped.group.visible = true; }
      if (!gone) _left.push(car);
    };
    e.out = 1;
    if (!ped) done();
    else if (ped._cbzArc && ped._cbzArc.dir === "in") { CBZ.boarding.alight(ped); done(); }
    else if (ped.inCar === car || ped._npcAttached) getOut(car, ped, "driver", 0, done);
    else done();
    return e.out === 2;
  }
  const _left = [];
  function clearLeft() {
    for (let i = _left.length - 1; i >= 0; i--) {
      const c = _left[i];
      if (!c || c.dead || c.player || c.owned || c.stolen || !c.group || !c.group.parent) { _left.splice(i, 1); continue; }
      if (CBZ.npcMintSafe && !CBZ.npcMintSafe(c.pos.x, c.pos.z, 24)) continue;
      _left.splice(i, 1);
      if (CBZ.carSeats && CBZ.npcLife) { const L = []; CBZ.carSeats.bodies(c, (b) => { L.push(b); }); for (const b of L) CBZ.npcLife.detach(b, { parent: arena().root, state: "dead" }); }      // (who died in it)
      if (CBZ.cityScrapCar) CBZ.cityScrapCar(c);
    }
  }

  // ============================================================
  //  THE LOOP — hand every live gig car its goal and see that it gets there.
  //  goGigRun (aigoals.js) sets/advances car._gigTarget + handles arrival
  //  (pay + cycle); vehicles.js moves the car along the lanes to it. One that
  //  has come no nearer for a minute gives up: the run ends where it stands.
  // ============================================================
  let _leftT = 0;
  CBZ.onUpdate(36.5, function (dt) {
    if (!inCity() || noSim() || !arena()) return;
    if (_left.length && (_leftT -= dt) <= 0) { _leftT = 1.5; clearLeft(); }
    for (let i = _ending.length - 1; i >= 0; i--) if (endRun(_ending[i], dt)) _ending.splice(i, 1);
    for (let i = _gigCars.length - 1; i >= 0; i--) {
      const car = _gigCars[i];
      // self-heal: a gig car that died / lost its driver / got picked up by the
      // player leaves the pool (drop the prop so it doesn't ghost).
      if (!car || car.dead || car.player || !car.group || !car.group.parent) {
        if (car) CBZ.cityGigReturnCar(car, false); else _gigCars.splice(i, 1);
        continue;
      }
      const ped = car.npcDriver;
      if (!car._gigIn) {                             // he is on his way to the door
        if (ped && !ped.dead && ped._cbzArc) continue;
        car._gigIn = !!(ped && ped._cbzSeat && ped._cbzSeat.veh === car);
      }
      if (!ped || ped.dead || ped.inCar !== car) { CBZ.cityGigReturnCar(car, false); continue; }
      const tgt = car._gigTarget;
      if (!tgt) continue;         // aigoals hasn't set a leg yet
      if (car._gigGoal !== tgt) {
        car._gigGoal = tgt; car._gigBest = Infinity; car._gigLate = 0;
        CBZ.cityRouteDrive(car, { mode: "goto", goalX: tgt.x, goalZ: tgt.z, topV: Math.max(9, car.baseV || 10), offRoadTopV: 5.5, allowOffRoad: true, stopDist: 0, dirty: true });
      }
      const d = Math.hypot(tgt.x - car.pos.x, tgt.z - car.pos.z);
      if (d < car._gigBest - 2) { car._gigBest = d; car._gigLate = 0; }
      else if ((car._gigLate += dt) > 60) CBZ.cityGigReturnCar(car, false);
    }
  });

  // ============================================================
  //  BUILD HOOK — register the anchors once the arena's lots exist. We hook
  //  the landmass builder list (runs from CBZ.cityWorldGeo, AFTER buildings
  //  built shop/home lots) at a late order so lots are present; a defensive
  //  re-derive (ensureAnchors) covers any path that builds lots differently.
  // ============================================================
  if (CBZ.addLandmass) {
    CBZ.addLandmass(function (city) {
      buildGigAnchors(city || arena());
    }, 95);   // late: after every island/biome + the base lots are in
  }

  // gigfleet.js convenience: force-(re)build anchors for the live arena (e.g.
  // after a company is founded mid-run). Idempotent + cheap.
  CBZ.cityGigBuildAnchors = function () { buildGigAnchors(arena()); };

  // expose the cached lists (read-only views) for gigfleet.js dispatch logic
  CBZ.cityGigPickups = function () { ensureAnchors(); return _pickups; };
  CBZ.cityGigDrops = function () { ensureAnchors(); return _drops; };
})();
