/* ============================================================
   city/marina.js — THE MARINA + THE BERTH BLOCK (WP-3)

   OWNER WANT
   ----------
   "I want water to be real, BOATS TO BE LEGIT, YACHTS to be buildable and
   buyable." Today the only boats in the world are three free hulls moored in
   the east-harbour gap (world.js:961-1096) that you jack. There is nowhere to
   BUY one and — more fundamentally — nowhere to PUT one: every storage spot in
   the game (realestate.js's home garage, storage.js's lock-ups) is on LAND, so
   a retrieved boat spawns beached in a car park.

   THIS FILE SHIPS TWO THINGS
   --------------------------
   1) CBZ.cityBerth — THE BLOCK. A water-side vehicle spot. It is the piece the
      repo was missing, and it adopts in ZERO lines at the call site because it
      WRAPS the function everybody already calls:

          CBZ.citySpawnOwnedCar(x, z, modelName)

      If the model is a marine hull and (x,z) is dry ground, the spawn is
      redirected to a real berth on real water. realestate.js retrieveCar(),
      shops.js buyCar() and storage.js retrieveVehicle() become berth-aware
      without one of them changing a character — which is the whole point of
      THE BLOCK LAW (CLAUDE.md): a block must REPLACE code the caller writes
      anyway, never add parallel bookkeeping.

      CBZ.cityBerthAudit() -> the number of marine hulls that still spawned on
      dry ground this run. Pin it at 0 in the math gate; it may only go DOWN.

   2) A REAL MARINA, built on the coast beside the existing east harbour, with
      the geometry a marina actually has (research §G):
        · floating finger pontoons — 0.42m of freeboard, and they RISE AND FALL
          WITH THE SWELL (the first real consumer of WP-1's CBZ.movingPlatform;
          feature-detected, falls back to a static CBZ.platforms entry)
        · berth width = beam + 0.5-1.0m clearance each side; finger length ~40%
          of the berthed boat's LOA; finger width 0.8m
        · a Med-moor superyacht quay (stern-to: a 34m yacht occupies only its
          BEAM of quay, which is exactly how a big hull fits a small harbour)
        · fuel dock on its OWN pontoon near the entrance
        · harbourmaster office, chandlery, yacht-club deck, travel-lift
          gantry over a lift well and an open hardstand yard
        · walkable breakwater caps with a channel
          entrance marked IALA REGION B ("red, right, returning": red cans to
          STARBOARD entering from seaward — this game reads American)
        · cleats every 4m, piles, fenders, mooring lines
        · life: dockhands and liveaboards via CBZ.npcLife.definePopulation —
          the EXISTING shared spawner. No new NPC loop is created here.
        · THE TRADES THAT WERE MISSING (2026-07-27): nine authored bodies stood
          on this quay and not one of them was a captain, a deckhand, a
          mechanic, a fuel attendant or a fisherman — a travel-lift gantry, a
          hardstand yard, a Med-moor superyacht quay and a fuel dock with
          nobody working any of them. Five more jobs are declared against the
          geometry that implies each one and manned by city/citystaff.js only
          inside 170 m. The work anchor was also DEAD (`kind: "work"` matched no
          job in aigoals.js's CITY_JOBS, so the dockhands it exists for could
          never route to it); it is now `kind: "marina"`, which citystaff.js's
          TRADES table registers every waterfront trade against.

   DETERMINISM: this is a world-BUILD path. Every random draw goes through
   CBZ.seedStream("marina") / CBZ.hash01. No Math.random anywhere in build.

   THE HARBOUR WAS A MODEL OF A HARBOUR (2026-08-15)
   -------------------------------------------------
   OWNER: "the marina needs to be a lot bigger."

   It shipped as ONE 68 m dock carrying 13 finger berths, a 3-berth Med quay
   and a 104 m wall of concrete — and, MEASURED at runtime on the shipping
   seed, most of that was standing on grass. The east water it was authored
   against runs 56 m from the quay; the dock ran 71 m, the breakwater 80, and
   the buoyed channel 144. (The buoys were the only piece that checked
   `cityWaterAt` before drawing itself. They silently did not appear, which is
   why nobody ever noticed the rest.)

   The cause was not the numbers, it was that they were NUMBERS: every
   dimension in Part 2 was a literal, and the site probe only ever asked
   whether water existed 46 m east and 40 m either side of the quay — which is
   precisely the smallest box the old marina fits inside. The harbour could
   therefore never grow without somebody re-typing eleven constants and
   re-checking each one by eye against a coastline none of them knew.

   IT IS NOW MEASURED, AND IT IS MEASURED AGAINST A COASTLINE THAT EXISTS.
   Three rays walk out of a searched quay line until they leave navigable
   water, and every dimension below is SOLVED from those three numbers: the
   dock count, the spine length, the quay span, where the Med quay can stand
   without its 34 m hulls lying across the top dock's fingers, and whether this
   basin wants breakwater arms at all. A genuinely small basin gets exactly the
   marina it can hold, and one too small for any of this is REFUSED back to the
   authored layout rather than paved over — see PART 2's site note for why the
   builder had to move from landmass order 66 to 97.5 for any of that to mean
   anything.

   WHAT IT BUYS, on the shipping coastline: the real water beside this city is
   not a bay, it is a ~60 m dredged channel running ~400 m north-south, so the
   marina it can hold is FIVE short finger docks off a 197 m quay rather than
   one long one — which is what every marina in a cut or a river actually looks
   like — with the channel left open at both ends because a mole thrown across
   the only fairway is a wall, not shelter. 20 berths become ~80, every one of
   them verified afloat, and the trots RAMP seaward (small craft by the shore,
   cruisers at the dock head) so a spine is used along its whole length.

   THE BUDGET THAT SIZES IT is not draw calls — every pontoon and every finger
   in the basin is ONE merged mesh — it is systems/platforms_moving.js's
   rigTopAt(), which linearly scans this rig's deck list on every ground query
   while you are aboard. FINGER_BUDGET caps that list; the docks divide it.

   FLAGS (one-line revert each, declared here — config.js is off-limits):
     CBZ.CONFIG.MARINA              (true)  — build the marina at all
     CBZ.CONFIG.MARINA_FLOAT        (true)  — pontoons track the live swell
     CBZ.CONFIG.BOAT_BERTH_REDIRECT (true)  — the citySpawnOwnedCar wrapper
     CBZ.CONFIG.MARINA_BIG          (true)  — the measured basin. OFF restores
                                              the authored 2026-07 dimensions.

   Exposes: CBZ.cityBerth, CBZ.cityBerthAudit, CBZ.cityMarina.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const C = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (C.MARINA == null) C.MARINA = true;
  if (C.MARINA_FLOAT == null) C.MARINA_FLOAT = true;
  if (C.BOAT_BERTH_REDIRECT == null) C.BOAT_BERTH_REDIRECT = true;
  if (C.MARINA_BIG == null) C.MARINA_BIG = true;

  const SEA_Y = (CBZ.SEA_Y != null ? +CBZ.SEA_Y : -0.48);
  const PONTOON_FB = 0.42;                 // floating pontoon freeboard (0.3-0.5m, §G)
  const PONTOON_TOP = SEA_Y + PONTOON_FB;  // mean deck height of every pontoon
  const QUAY_TOP = 0.40;                   // fixed quay — a step-up (physics STEP_UP 0.45)

  function waterAt(x, z) { return !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)); }
  function seaY(x, z) { return CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : SEA_Y; }

  /* ============================================================
     PART 1 — THE BERTH BLOCK  (CBZ.cityBerth)
     ------------------------------------------------------------
     A berth is a water-side parking spot: { id, x, z, heading, loa, beam,
     kind, claim }. Registered by whoever builds water (this file today; a
     future island harbour tomorrow) and consumed by everything that spawns a
     hull. Installed UNCONDITIONALLY — the MARINA flag gates the geometry, not
     the registry, so flipping the marina off still leaves owned boats a place
     to appear (the fallback roadstead anchorage near the east harbour).
     ============================================================ */
  const berths = [];
  let _beached = 0;               // THE RATCHET: marine hulls spawned on dry land
  let _snapDropped = 0;           // DIAGNOSIS: berths silently lost to the snap radius
  let _fallbackDone = false;

  function clearBerths() { berths.length = 0; _fallbackDone = false; _snapDropped = 0; }

  // Register one berth. Water is VERIFIED here (and snapped to the nearest
  // navigable point if the authored coordinate drifted onto a sandbar), so a
  // berth that survives registration is always somewhere a hull can float.
  // THE SNAP RADIUS IS A TRAP AND IT IS NOW COUNTED. 90 m was sized for a
  // finger berth authored a few metres off the quay it belongs to, and for that
  // it is right. But it is SHORTER THAN ONE HULL LENGTH for anything over 90 m,
  // and the failure is silent — a null return, no record, no warning — so a
  // caller registering an offshore anchorage can lose every berth it asked for
  // and read the result as "the feature is off". That is exactly how the
  // superyacht roadstead vanished for a whole merge. A caller that knows it is
  // working at scale passes its own `spec.snap`; everything already in the game
  // keeps 90 and is byte-identical.
  const SNAP_R = 90;
  function registerBerth(spec) {
    if (!spec || !isFinite(spec.x) || !isFinite(spec.z)) return null;
    let x = +spec.x, z = +spec.z;
    if (!waterAt(x, z)) {
      const wf = CBZ.waterField;
      const snap = Math.max(SNAP_R, +spec.snap || 0);
      const near = wf && wf.nearestWater ? wf.nearestWater(x, z, 0.4, snap) : null;
      if (!near) {
        // no water here — drop it, don't lie, but SAY SO.
        _snapDropped++;
        if (window.console) console.warn("[berth] '" + (spec.id || "?") + "' dropped: no water within " + Math.round(snap) + "m of " + (x | 0) + "," + (z | 0));
        return null;
      }
      x = near.x; z = near.z;
    }
    const b = {
      id: spec.id || ("berth-" + berths.length),
      x: x, z: z,
      heading: isFinite(spec.heading) ? +spec.heading : 0,
      loa: +spec.loa || 8, beam: +spec.beam || 3,
      kind: spec.kind || "finger",          // finger | med | alongside | fuel | dealer | anchorage
      label: spec.label || null,
      claim: null,                          // the owner key holding it, or null
      resident: !!spec.resident,            // the marina's own working boats live here
      occupant: null,                       // live car record currently sitting in it
    };
    berths.push(b);
    return b;
  }

  // The safety net: if nothing registered a berth (marina flag off, or the
  // coast moved), park owned hulls on a ROADSTEAD — open-water anchorage just
  // off the east harbour, offset clear of world.js's three free moored boats.
  function ensureFallbackBerths() {
    if (_fallbackDone) return;
    _fallbackDone = true;
    if (berths.length) return;
    const A = (CBZ.city && CBZ.city.arena) || CBZ._settlementArena || null;
    if (!A) return;
    // (Frontier has no marina and no east harbour: its towns' piers, frontier/harbour.js)
    if (CBZ.frontier && CBZ.frontier.berths) { for (const q of CBZ.frontier.berths()) registerBerth(q); return; }
    const cz = A.center ? A.center.z : 0;
    const EEx = A.maxX + 26;                          // the east seawall line (world.js:1010)
    for (let i = 0; i < 4; i++) {
      registerBerth({
        id: "roadstead-" + i, x: EEx + 62 + i * 4, z: cz - 60 + i * 30,
        heading: -Math.PI / 2, loa: 20, beam: 6, kind: "anchorage",
        label: "East Roadstead " + (i + 1),
      });
    }
  }

  function fits(b, loa, beam) {
    if (!loa && !beam) return true;
    return (b.loa + 0.5) >= (loa || 0) && (b.beam + 0.5) >= (beam || 0);
  }
  // A claim may be restored before its hull, or a resident may be in the
  // water before the owner's garage is restored. Both reserve the slip.
  function available(b, key) {
    if (!b || b.resident || (b.claim && b.claim !== key)) return false;
    const c = b.occupant;
    return !c || c.dead || (key && c._boatKey === key) || !(CBZ.cityCars || []).includes(c);
  }
  function isFree(b) { return b.kind !== "private" && available(b, null); }

  // Check the footprint against the same shore field the keel touches.
  // Only called while placing ships or buying a hull. Facing is measured
  // clockwise from +Z. The navigator's bearing is measured from +X.
  function deepEnough(p, loa, beam, draft) {
    const sx = Math.sin(p.heading), sz = Math.cos(p.heading);
    const depth = Math.max(1, (draft || .5) * 1.15 + .25);
    const n = Math.max(2, Math.ceil(loa / 12));
    for (let i = 0; i <= n; i++) for (const side of [-.5, 0, .5]) {
      const t = loa * (i / n - .5), x = p.x + sx * t + sz * beam * side, z = p.z + sz * t - sx * beam * side;
      if (!waterAt(x, z) || (CBZ.citySeaBedDepth && CBZ.citySeaBedDepth(x, z) < depth)) return false;
    }
    return true;
  }

  // Give each anchored hull its own circle, including room to swing with
  // the tide. Never stack a failed offset back onto the centre ship.
  function offshore(origin, spec, need) {
    const { loa, beam } = spec, r = Math.hypot(loa, beam) / 2 + 4;
    const water = CBZ.waterField;
    if (!origin || !water || !water.shoreAt) return null;
    const heading = origin.heading || 0, stride = Math.max(38, r * 1.25);
    const occupied = berths.map(b => ({ x: b.x, z: b.z, r: Math.hypot(b.loa, b.beam) / 2 + r }));
    for (const c of CBZ.cityCars || []) {
      if (!c || c.dead || !c.pos || !(c._hullSpec || c.model && c.model.body === "boat")) continue;
      const dims = c._hullSpec || hullDimsFor(c.model && c.model.name);
      occupied.push({ x: c.pos.x, z: c.pos.z, r: r + Math.hypot(dims.loa || 6.2, dims.beam || 2.1) / 2 });
    }
    for (let i = 0; i <= 36; i++) for (let j = 0; j < (i ? 16 : 1); j++) {
      const a = heading + j * (Math.PI * 3 / 8), x = origin.x + i * stride * Math.sin(a), z = origin.z + i * stride * Math.cos(a);
      if (water.shoreAt(x, z) >= -need || occupied.some(b => (b.x - x) ** 2 + (b.z - z) ** 2 < b.r * b.r)) continue;
      const at = { x, z, heading };
      if (deepEnough(at, loa, beam, spec.draft)) return at;
    }
    return null;
  }

  function usable(b, hull) {
    return available(b, hull.key) && fits(b, hull.loa, hull.beam) &&
      deepEnough(b, hull.loa, hull.beam, hull.draft);
  }
  // Normal slips first. A full marina can offer a surveyed offshore
  // anchorage, never somebody else's berth or the nearest patch of land.
  function forHull(hull) {
    ensureFallbackBerths();
    if (hull.berthId && CBZ.frontier?.homeSlip) {
      const slip = CBZ.frontier.homeSlip(hull);
      if (slip && slip.id === hull.berthId && usable(slip, hull)) return slip;
    }
    const keep = hull.berthId && berthById(hull.berthId);
    if (keep && keep.kind !== "private" && usable(keep, hull)) return keep;
    let best = null, seed = null;
    for (const b of berths) {
      if (b.kind === "private") continue;
      if (hull.key && b.claim === hull.key && usable(b, hull)) return b;
      if (b.kind === "anchorage" && (!seed || b.loa > seed.loa)) seed = b;
      if (best && best.loa * best.beam <= b.loa * b.beam) continue;
      if (usable(b, hull)) best = b;
    }
    if (best) return best;
    const start = seed || berths[0];
    const at = offshore(start, hull, Math.max(12, hull.loa * .5));
    if (!at) return null;
    return registerBerth({ ...at, id: "offshore-" + berths.length,
      loa: hull.loa, beam: hull.beam, kind: "anchorage", label: "Outer anchorage " + (berths.length + 1) });
  }

  function berthList() { ensureFallbackBerths(); return berths.slice(); }
  function berthById(id) { ensureFallbackBerths(); for (const b of berths) if (b.id === id) return b; return null; }

  function nearestBerth(x, z, r) {
    ensureFallbackBerths();
    let best = null, bd = (r || 1e9) * (r || 1e9);
    for (const b of berths) { const dx = b.x - x, dz = b.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = b; } }
    return best;
  }

  // Smallest FREE berth that still fits the hull — a 34m yacht never squats a
  // 4m finger berth, and a jetski never eats the superyacht quay.
  function freeBerth(loa, beam, prefKind) {
    ensureFallbackBerths();
    let best = null;
    for (const b of berths) {
      if (!isFree(b) || !fits(b, loa, beam)) continue;
      if (prefKind && b.kind !== prefKind) continue;
      if (!best || (b.loa * b.beam) < (best.loa * best.beam)) best = b;
    }
    if (!best && prefKind) return freeBerth(loa, beam, null);
    return best;
  }

  function claimBerth(b, key) {
    if (typeof b === "string") b = berthById(b);
    if (!available(b, key)) return null;
    b.claim = key || "player";
    return b;
  }
  function releaseBerth(b) {
    if (typeof b === "string") b = berthById(b);
    if (!b) return false;
    b.claim = null; b.occupant = null;
    return true;
  }

  // Is this model name a marine hull? Three independent oracles, any of which
  // may be absent: WP-2's registry, the economy catalog's body flag, and the
  // legacy name regex playercars.js's inferStyle() already uses.
  function isMarineName(name) {
    if (!name) return false;
    if (CBZ.marineHulls && CBZ.marineHulls.styleFor) {
      try { if (CBZ.marineHulls.styleFor(name, null)) return true; } catch (e) {}
    }
    const econ = CBZ.cityEcon;
    if (econ && econ.carByName) {
      const m = econ.carByName(name);
      if (m && (m.body === "boat" || m.detailStyle === "boat")) return true;
    }
    // STRONG words only. A flat /cruiser/ or /tender/ regex here would turn
    // police.js's "Police Cruiser" (body:"sedan") into a motor yacht — the
    // exact trap water_hulls.js's styleFor() documents. Weak words are left to
    // the two oracles above, which corroborate against the real body flag.
    return /\b(boat|speedboat|jetmax|yacht|dinghy|skiff|trawler|catamaran)\b/i.test(String(name));
  }

  // Spawn an OWNED hull at a berth. Goes through citySpawnOwnedCar (the ONE
  // owned-vehicle spawn path) — we only choose the water and the heading.
  function spawnAtBerth(b, modelName, opts) {
    if (typeof b === "string") b = berthById(b);
    if (!available(b, opts && opts.key) || !CBZ.citySpawnOwnedCar) return null;
    if (opts && opts.key && b.occupant && !b.occupant.dead && b.occupant._boatKey === opts.key && (CBZ.cityCars || []).includes(b.occupant)) return b.occupant;
    if (!waterAt(b.x, b.z)) return null;
    const raw = CBZ.citySpawnOwnedCar._berthOrig || CBZ.citySpawnOwnedCar;
    const car = raw(b.x, b.z, modelName);
    if (!car) return null;
    car.heading = b.heading || 0;
    car.v = 0; car.vx = 0; car.vz = 0; car.baseV = 0; car.road = null; car.ai = false;
    if (car.group) { car.group.position.x = b.x; car.group.position.z = b.z; car.group.rotation.y = car.heading; }
    if (car.pos) { car.pos.x = b.x; car.pos.z = b.z; }
    if (car.pos && !waterAt(car.pos.x, car.pos.z)) _beached++;
    car._berthId = b.id;
    b.occupant = car;
    if (opts && opts.key) { b.claim = opts.key; car._boatKey = opts.key; }
    return car;
  }

  /* ---- THE ONE-LINE ADOPTION: wrap citySpawnOwnedCar ----------------------
     Every existing owned-vehicle spawn in the game funnels through this
     function. Wrapping it (the exact pattern world.js uses on
     CBZ.spawnCityTraffic) makes THREE call sites we are forbidden to edit —
     realestate.js:335 retrieveCar(), shops.js:770 buyCar(), and any future
     one — berth-aware for free. A NON-marine spawn is passed straight through
     untouched: byte-identical behaviour for every car in the game.          */
  function wrapSpawn() {
    if (!CBZ.citySpawnOwnedCar || CBZ.citySpawnOwnedCar._berthWrapped) return !!(CBZ.citySpawnOwnedCar && CBZ.citySpawnOwnedCar._berthWrapped);
    const orig = CBZ.citySpawnOwnedCar;
    const wrapped = function (x, z, modelName) {
      if (C.BOAT_BERTH_REDIRECT !== false && isMarineName(modelName) && !waterAt(x, z)) {
        // Ask the boatyard first — a boat you OWN goes back to ITS berth, not
        // to whatever slot happens to be empty (feature-detected: boatyard.js
        // may not be loaded, or this may be a hull nobody owns).
        let b = null;
        if (CBZ.cityBoatyard && CBZ.cityBoatyard.berthForModel) {
          try { b = CBZ.cityBoatyard.berthForModel(modelName); } catch (e) {}
        }
        if (!b) {
          const hull = hullDimsFor(modelName);
          b = forHull(hull);
        }
        if (b) {
          if (b.occupant && !b.occupant.dead && (CBZ.cityCars || []).includes(b.occupant)) return b.occupant;
          const car = orig(b.x, b.z, modelName);
          if (car) {
            car.heading = b.heading || 0;
            car.v = 0; car.vx = 0; car.vz = 0; car.baseV = 0; car.road = null;
            if (car.group) { car.group.rotation.y = car.heading; }
            if (car.pos && !waterAt(car.pos.x, car.pos.z)) _beached++;
            car._berthId = b.id; b.occupant = car;
          }
          return car;
        }
        // A streamed-out coast may have no valid water yet. Keep the
        // ownership record intact so a subsequent delivery can retry.
        return null;
      }
      return orig(x, z, modelName);
    };
    wrapped._berthWrapped = true;
    wrapped._berthOrig = orig;
    CBZ.citySpawnOwnedCar = wrapped;
    return true;
  }

  // Best-known dimensions for a model name (WP-2's registry if present, else
  // the existing 6.2m x 2.1m runabout — the one hull that exists today).
  function hullDimsFor(name) {
    if (CBZ.marineHulls) {
      try {
        const key = CBZ.marineHulls.styleFor ? CBZ.marineHulls.styleFor(name, null) : null;
        const rec = key && CBZ.marineHulls.get ? CBZ.marineHulls.get(key) : null;
        const h = rec && (rec.hull || rec.spec);
        if (h && isFinite(h.loa)) return { loa: +h.loa, beam: +h.beam || 2.1 };
        const list = CBZ.marineHulls.list ? CBZ.marineHulls.list() : null;
        if (list) for (const r of list) {
          if (!r || (r.label !== name && r.key !== name && r.model !== name)) continue;
          const rh = r.hull || r.spec;
          if (rh && isFinite(rh.loa)) return { loa: +rh.loa, beam: +rh.beam || 2.1 };
        }
      } catch (e) {}
    }
    return { loa: 6.2, beam: 2.1 };
  }

  CBZ.cityBerth = {
    register: registerBerth, list: berthList, byId: berthById, forHull: forHull, offshore: offshore,
    nearest: nearestBerth, free: freeBerth, claim: claimBerth, release: releaseBerth,
    spawn: spawnAtBerth, isMarine: isMarineName, dimsFor: hullDimsFor,
    clear: clearBerths,
    count: function () { ensureFallbackBerths(); return berths.length; },
  };
  // THE RATCHET (CLAUDE.md block law #5). Marine hulls that still spawned on
  // dry ground this run. Pin at 0 in tools/math-gate.mjs; may only go DOWN.
  // SHAPE IS LOAD-BEARING: it returns a NUMBER and the gate pins that number.
  // The snap diagnosis below is deliberately a separate export rather than a
  // field on this, because widening the return type would break the pin.
  CBZ.cityBerthAudit = function () { return _beached | 0; };
  // Berths a caller asked for and silently did not get. Not a ratchet — a
  // DIAGNOSIS. A non-zero reading here means somebody's water-side feature is
  // quietly missing, which is precisely the failure mode that hid the
  // superyacht roadstead. Widening a snap can only ever ADD berths, so it can
  // never push cityBerthAudit() (hulls with NO berth at all) off zero.
  CBZ.cityBerthSnapDropped = function () { return _snapDropped | 0; };

  if (!wrapSpawn() && CBZ.onUpdate) {
    // vehicles.js parses after us in some orders — retry cheaply until it exists.
    CBZ.onUpdate(9.3, function () { if (!CBZ.citySpawnOwnedCar || CBZ.citySpawnOwnedCar._berthWrapped) return; wrapSpawn(); });
  }

  /* ============================================================
     PART 2 — THE MARINA (geometry)
     ============================================================ */
  if (!window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };

  const WOOD_A = 0xb99a6b, WOOD_B = 0xa88a5e, WOOD_DK = 0x6f5a3c;
  const CONCRETE = 0x9aa0a6, CONCRETE_DK = 0x7c8288;
  const PONTOON_C = 0xd6d9dc, CLEAT = 0x2e3238;

  let site = null;                 // the resolved marina descriptor (or null)
  let pontoonGrp = null;           // the floating group (tracks the swell)
  let pontoonRig = null;           // CBZ.movingPlatform handle, if WP-1 is live
  let staticPlats = [];            // fallback platform records we pushed
  let residentSpots = [];          // where the marina's own working hulls moor
  let floatHandles = [];           // CBZ.waterFloat handles (buoys) — released on rebuild

  function marinaRng() {
    if (CBZ.seedStream) return CBZ.seedStream("marina");
    let s = 4242421; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  }

  CBZ.addLandmass && CBZ.addLandmass(CBZ.steps(function* (city) {
    if (C.MARINA === false) return null;
    if (!city || !city.root) return null;
    // a rebuild re-runs this builder — drop stale state before anything else
    clearBerths();
    site = null; pontoonGrp = null; pontoonRig = null;
    staticPlats.length = 0; residentSpots.length = 0;
    for (const h of floatHandles) { try { h.release(); } catch (e) {} }
    floatHandles.length = 0;

    const root = city.root;
    const cz = city.center ? city.center.z : 0;
    const EEx = city.maxX + 26;                 // the east seawall line (world.js)

    /* ---- SITE SELECTION -------------------------------------------------
       It used to be a KEYHOLE, and that is the deepest reason the marina was
       small. One authored basin line (cz-96), then a walk east stopping at the
       FIRST x where four sample points 46 m out were wet. Four points at 46 m
       is the smallest box the 2026-07 marina fitted inside, so the test could
       only ever find a site big enough for the marina that already existed —
       and on the shipping seed it found a 56 m inlet, into which the file then
       laid a 68 m dock, an 80 m breakwater and a buoyed channel out to 144 m.
       Most of that harbour was standing on dry ground. (The buoys were the one
       piece that checked; they simply vanished, which is why nobody noticed.)

       It now SEARCHES. Every candidate quay line in a band of the east coast
       is scored by the basin actually behind it — measured, in metres, by the
       same three rays that go on to size the harbour — and the best basin
       wins. That is what makes the marina bigger: not a larger literal, but
       standing it somewhere that can hold one.

       AND IT ASKS A COASTLINE THAT EXISTS. This builder used to run at
       landmass order 66; city/continent.js publishes `city.mapTerrain` — the
       real signed shoreline — inside its own builder at order 97. Before that
       moment city/waterfield.js's coastAt() falls back to a boot-time rule
       ("outside the arena rect and outside every registered region IS water"),
       which is true for the near-shore harbour the authored site sat in and
       badly false a couple of hundred metres out. A search run against that
       fallback does not find the biggest basin, it finds the biggest LIE — on
       the shipping seed it picked open countryside 300 m from the sea and put
       104 of 112 berths on grass, every one of which passed registerBerth's
       water check at the instant it was made. The builder is now order 97.5:
       after the coastline, before the late passes. city/captain.js (which
       reads this site synchronously) moved with it.

       The exclusions are kept and are still real: the east bridge span
       (world.js keeps |z-cz| < 12 clear) and the three free moored hulls at
       cz-26 / cz+24 / cz+44, all covered by requiring 70 m of separation from
       the city's centre line. If nothing scores, we build NOTHING rather than
       a marina on grass — the berth registry falls back to the roadstead.  */
    function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
    function reachOut(x0, z0, dx, dz, max) {
      let r = 0;
      for (let t = 8; t <= max; t += 4) { if (!waterAt(x0 + dx * t, z0 + dz * t)) break; r = t; }
      return r;
    }
    let BZ = cz - 96, QX = 0, found = false;
    if (C.MARINA_BIG === false) {
      for (let x = EEx + 12; x <= EEx + 140; x += 3) {
        if (waterAt(x + 6, BZ) && waterAt(x + 46, BZ) && waterAt(x + 46, BZ + 40) && waterAt(x + 46, BZ - 40)) { QX = x; found = true; break; }
      }
    } else {
      // COARSE probes here on purpose: this is a search over ~250 candidate
      // sites and the winner is re-measured at full resolution below, so a
      // 12 m stride costs a fifth of the samples and cannot change the answer
      // by more than one stride. Deterministic — pure geometry, no rng.
      function coarse(x0, z0, dx, dz, max) {
        let r = 0;
        for (let t = 12; t <= max; t += 12) { if (!waterAt(x0 + dx * t, z0 + dz * t)) break; r = t; }
        return r;
      }
      let bestScore = 0;
      for (let z = cz - 340; z <= cz + 340; z += 24) {
        if (Math.abs(z - cz) < 70) continue;             // bridge span + the free hulls
        for (let x = EEx + 12; x <= EEx + 200; x += 10) {
          if (!waterAt(x + 8, z)) continue;              // no water at the quay face at all
          const rE = coarse(x, z, 1, 0, 300);
          if (rE < 50) continue;                         // cannot hold a dock worth building
          const mx = x + Math.min(90, rE * 0.45);
          const rN = coarse(mx, z, 0, 1, 420), rS = coarse(mx, z, 0, -1, 420);
          /* A HARBOUR IS BREADTH TIMES LENGTH, and the two caps are NOT the
             same number because the two axes are not the same thing. Breadth
             (east, into the water) is how long ONE dock can be, and past ~140 m
             a longer dock buys nothing this rig can afford to carry. Length
             (along the shore) is how MANY docks there are, and that is where a
             real basin's capacity comes from — so it is capped four times
             higher. The first cut capped them nearly equally at 220/260, which
             quietly told the search that a 220 m-wide bay was worth as much as
             a 400 m-long channel; the shipping coastline is the channel. */
          const score = Math.min(rE, 140) * Math.min(rN + rS, 460);
          if (score > bestScore) { bestScore = score; QX = x; BZ = z; found = true; }
        }
      }
      // …and if the search found nothing at all, fall back to the authored
      // line rather than losing the marina outright.
      if (!found) {
        BZ = cz - 96;
        for (let x = EEx + 12; x <= EEx + 140; x += 3) {
          if (waterAt(x + 6, BZ) && waterAt(x + 46, BZ) && waterAt(x + 46, BZ + 40) && waterAt(x + 46, BZ - 40)) { QX = x; found = true; break; }
        }
      }
    }
    if (!found) return null;

    /* ---- MEASURE THE BASIN, THEN SIZE THE MARINA TO IT ------------------
       Three rays. East along the basin centre line, then north and south at a
       point roughly mid-basin — sampled THERE and not at the quay, because the
       quay stands in the shore notch and would report the notch's width as the
       harbour's. Nothing below is a typed harbour dimension: they are all
       solved off rE/rN/rS against a target and a floor.                     */
    const MAIN_W = 2.4, MAIN_X0 = 3;
    // Fingers this rig may carry. See the header: the cost of a berth is not
    // its geometry (all of them are one merged mesh) but its DECK RECORD, and
    // platforms_moving.js walks that list per ground query while you stand on
    // the dock. 96 is ~5x what the marina had and ~1/35th of the static
    // platform grid the world already carries.
    const FINGER_BUDGET = 96;
    // the authored 2026-07 marina — the degrade path, and the thing
    // MARINA_BIG=false restores
    const LEGACY = {
      mainLen: 68, dockZ: [0], head: false, ramp: false,
      sCap: 8, nCap: 5, legacyIds: true,
      quayZ0: -56, quayZ1: 48, wellZ: -46,
      fuelZ: MAIN_W / 2 + 14, dealZ: -MAIN_W / 2 - 26, dealBerths: 3, dealW: 18,
      medZ: 44, medN: 3, medFaceW: 58, medFaceCx: 30,
      armS: -62, armN: 58, hookS: -14, hookN: 12,
      pileN: 8, pileZS: -34, pileZN: 34, residentCap: 6, arms: true,
    };
    let L = (C.MARINA_BIG === false) ? LEGACY
      : (function measured() {
          const rE = reachOut(QX, BZ, 1, 0, 400);
          const mx = QX + clamp(rE * 0.45, 24, 90);
          const rN = reachOut(mx, BZ, 0, 1, 460);
          const rS = reachOut(mx, BZ, 0, -1, 460);
          /* DOES THIS BASIN WANT BREAKWATERS AT ALL? A mole is shelter, and
             shelter you already have is a WALL. On the shipping coastline the
             best water is a ~60 m dredged channel; an arm reaching 50 m across
             it from the quay leaves under 10 m of fairway, so the thing built
             to protect the harbour would be the thing closing the only way in
             and out of it — for the player's boat, for piracy.js's runners and
             for captain.js's fleet alike. A channel's banks ARE its
             breakwaters, which is why no marina in a river or a cut has any.
             120 m is the width at which arms plus a working fairway plus the
             docks all fit; below it the water is left open.                */
          const wantArms = rE >= 120;
          // What the east margin buys: with arms, the elbow and its hook and a
          // fairway outside them (40); without, just a fairway (20).
          const mainLen = clamp(rE - (wantArms ? 40 : 20), 0, 118);
          // NO FLOOR ON ANY OF THESE THREE. A minimum span is a promise the
          // water has not made: clamping `spanN` up to 52 in a 30 m bay does
          // not widen the bay, it just puts the north breakwater arm 22 m
          // inland. The layout refuses below instead.
          // ALONG THE SHORE IS WHERE THE CAPACITY IS, so these two are capped
          // far higher than the dock length. A marina on a 400 m channel is
          // not one long dock, it is a lot of short ones — which is also what
          // every marina in a river or a dredged cut actually looks like.
          const spanN = clamp(rN - 14, 0, 190);
          const spanS = clamp(rS - 14, 0, 190);
          // WHAT HAS TO FIT ABOVE AND BELOW THE DOCK FIELD, in metres, and why:
          //   north  56  the Med quay stands off the top dock by one 34 m hull
          //              plus that dock's longest finger plus working water —
          //              a superyacht moored stern-to lies ACROSS the basin, and
          //              this is the number that keeps it off the trot.
          //          +18 the north breakwater arm, outside the Med quay with a
          //              working fairway of dolphins behind the face.
          //   south  15  the brokerage's demo dock.
          //          +15 the south breakwater arm outside it.
          const hi = spanN - 74, lo = -spanS + 30;
          // VIABILITY, and it is a REFUSAL, not a clamp. `hi < lo` means the
          // basin cannot hold one dock plus the furniture north and south of
          // it; a 40 m spine means there is no dock worth laying. Returning
          // null hands the whole thing back to the authored layout at the
          // authored site — which is exactly the marina that shipped, so the
          // worst case of this feature is the status quo and never a pontoon
          // on a field.
          if (hi < lo || mainLen < 34) return null;
          const PITCH = 27;                      // dock-to-dock: two trots + fairway
          const n = clamp(Math.floor((hi - lo) / PITCH) + 1, 1, 6);
          const mid = (hi + lo) / 2, span = (n - 1) * PITCH;
          // centred in the band, then held INSIDE it — with one dock the
          // midpoint is the whole band and rounding can still push the row a
          // metre past the edge the Med quay is measured from.
          const base = clamp(mid - span / 2, lo, Math.max(lo, hi - span));
          const dockZ = [];
          for (let i = 0; i < n; i++) dockZ.push(Math.round(base + i * PITCH));
          const fuelZ = dockZ[n - 1] + 16;       // its own pontoon, near the entrance
          const medZ = dockZ[n - 1] + 56;
          const dealZ = dockZ[0] - 15;
          const cap = Math.max(4, Math.floor(FINGER_BUDGET / (n * 2)));
          const bigLoa = 34;
          return {
            mainLen: mainLen, dockZ: dockZ, head: true, ramp: true, arms: wantArms,
            sCap: cap, nCap: cap, legacyIds: false,
            quayZ0: Math.round(dealZ - 12), quayZ1: Math.round(medZ + 6),
            wellZ: Math.round(dealZ - 2),
            fuelZ: fuelZ, dealZ: dealZ,
            dealBerths: 5, dealW: 6 + 5 * 7,
            medZ: medZ,
            // the Med face runs from the quay out along the basin; each hull
            // takes only its BEAM of it, so the count is the face divided by
            // that step and capped where the basin's own arm comes back in.
            medFaceW: Math.round(clamp(mainLen * 0.9, 40, 96)),
            medFaceCx: 0,                        // solved below off medFaceW
            medN: 0,                             // ditto
            armS: Math.round(dealZ - 15), armN: Math.round(medZ + 18),
            hookS: -13, hookN: 13,
            pileN: Math.max(6, Math.round(mainLen / 12)),
            // mooring dolphins down the inner face of each arm — the only two
            // strips of this basin that stay open water once three docks, a
            // fuel pontoon, a demo dock and eight superyachts are in it.
            pileZS: Math.round(dealZ - 15 + 7), pileZN: Math.round(medZ + 18 - 7),
            residentCap: 12, bigLoa: bigLoa,
          };
        })();
    /* THE BASIN SAID NO. `measured()` returns null when the water it walked
       cannot hold the big layout — and then the marina goes back to being
       exactly the marina that shipped, at exactly the site that shipped, which
       is the only honest fallback: the searched site was chosen for SIZE, and
       standing a small marina on it would be picking a spot for a reason that
       no longer applies. If the authored site is not there either, nothing is
       built and CBZ.cityBerth falls back to the roadstead — the same refusal
       this file has always made. */
    if (!L) {
      L = LEGACY;
      found = false;
      BZ = cz - 96;
      for (let x = EEx + 12; x <= EEx + 140; x += 3) {
        if (waterAt(x + 6, BZ) && waterAt(x + 46, BZ) && waterAt(x + 46, BZ + 40) && waterAt(x + 46, BZ - 40)) { QX = x; found = true; break; }
      }
      if (!found) return null;
    }
    if (L.medFaceCx === 0) L.medFaceCx = L.medFaceW / 2 + 1;
    const QUAY_LEN = L.quayZ1 - L.quayZ0;

    const rng = marinaRng();
    // WHO WORKS THIS MARINA, collected as the geometry that implies each job is
    // drawn. Data only — city/citystaff.js mints the bodies when you are near.
    const crewSpots = [];
    const mats = new Map();
    function m(c) { let v = mats.get(c); if (!v) { v = cmat(c); mats.set(c, v); } return v; }
    const BGU = THREE.BufferGeometryUtils;
    function boxGeoAt(x, y, z, w, h, d, ry, rz) {
      const gm = new THREE.BoxGeometry(w, h, d);
      if (rz) gm.rotateZ(rz);
      if (ry) gm.rotateY(ry);
      gm.translate(x, y, z);
      return gm;
    }
    // (the pieces are given away: the list comes back empty, and nothing in here holds a thousand cleats for good)
    function mergeAdd(geoms, material, parent, cast) {
      if (!geoms.length) return null;
      const p = parent || root;
      if (BGU && BGU.mergeBufferGeometries) {
        const mesh = new THREE.Mesh(BGU.mergeBufferGeometries(geoms), material); geoms.length = 0;
        mesh.castShadow = !!cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
        p.add(mesh); return mesh;
      }
      for (const gm of geoms) { const mesh = new THREE.Mesh(gm, material); mesh.castShadow = !!cast; mesh.receiveShadow = true; p.add(mesh); }
      return null;
    }
    /* ---- THE REAL-MATERIAL KIT (de-slop 2026-09-27). The marina was built
       from flat-colour boxes: the quay a grey block, the pontoons pale-grey
       slabs, cleats and bollards little cubes, the buildings a box with a
       darker box for windows. K is airport_kit.js's shared parts library
       (concrete / plaster / timber decking / corrugated steel with metre
       UVs, merged per material); without it everything falls back to the
       old boxes, so nothing here can fail to draw. */
    const K = CBZ.airfieldParts || null;
    // a pontoon float: timber decking with the boards running ACROSS its long axis
    function pgeo(x, y, z, w, h, d) {
      if (!K) return boxGeoAt(x, y, z, w, h, d);
      return K.put(K.boxM(w, h, d, 1, d > w), x, y, z);
    }
    // a horn cleat bolted to a deck at (x, top, z); `alongX` = its bar runs along x
    function cleatAt(x, top, z, alongX) {
      if (!K) return [boxGeoAt(x, top + 0.09, z, alongX ? 0.3 : 0.12, 0.18, alongX ? 0.12 : 0.3)];
      const out = [];
      const ry = alongX ? 0 : Math.PI / 2;
      for (const s2 of [-1, 1]) {
        const leg = K.put(new THREE.BoxGeometry(0.05, 0.07, 0.06), s2 * 0.06, 0.035, 0);
        leg.rotateY(ry); leg.translate(x, top, z); out.push(leg);
        const horn = new THREE.CylinderGeometry(0.014, 0.028, 0.16, 6);
        horn.rotateZ(s2 * Math.PI / 2); horn.translate(s2 * 0.08, 0.085, 0);
        horn.rotateY(ry); horn.translate(x, top, z); out.push(horn);
      }
      return out;
    }
    // a cast-iron mushroom bollard standing on a deck at (x, top, z)
    function bollardAt(x, top, z, big) {
      const k = big ? 1.2 : 1;
      if (!K) return [boxGeoAt(x, top + 0.28 * k, z, 0.34 * k, 0.56 * k, 0.34 * k)];
      return [
        K.put(new THREE.CylinderGeometry(0.26 * k, 0.28 * k, 0.05, 12), x, top + 0.025, z),
        K.put(new THREE.CylinderGeometry(0.15 * k, 0.17 * k, 0.46 * k, 12), x, top + 0.05 + 0.23 * k, z),
        K.put(new THREE.CylinderGeometry(0.23 * k, 0.17 * k, 0.1 * k, 12), x, top + 0.05 + 0.5 * k, z),
      ];
    }
    const concMat = K ? K.concreteMat(0xb0aca3) : null, concDkMat = K ? K.concreteMat(0x96928a) : null;
    function solid(x, z, w, d, ref, y0, y1) {
      const c = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, ref: ref, noCam: true };
      if (y1 != null) { c.y0 = y0 || 0; c.y1 = y1; }
      CBZ.colliders.push(c);
    }
    function plat(minX, maxX, minZ, maxZ, top, ramp) {
      const p = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, top: top };
      if (ramp) p.ramp = ramp;
      CBZ.platforms.push(p); staticPlats.push(p);
      return p;
    }

    yield;
    // =====================================================================
    //  1) THE QUAY — a fixed concrete apron along the landward edge. Every
    //     shore-side building sits on it; the pontoons hang off it.
    // =====================================================================
    const QZ0 = BZ + L.quayZ0, QZ1 = BZ + L.quayZ1;   // quay z-span (solved)
    const QW0 = QX - 20, QW1 = QX + 1;          // quay x-span (land -> water edge)
    // THE LIFT WELL — a notch of OPEN WATER cut into the quay so the travel
    // lift can straddle a hull and pick it out. It is a real hole: the slab is
    // built as three boxes around it and no platform record covers it, so you
    // can fall in. A decorative notch you cannot fall into would be a lie.
    const WELL_Z = BZ + L.wellZ, WELL_HZ = 3.4, WELL_X0 = QX - 12;
    /* THE HARD STAND: where the travel lift sets a hull down, on the quay
       just south of the well (captain.js fences a cradle on it). It stood
       at a fixed BZ - 30 that the solved layout put in open water off the
       quay's south end, with the yacht brokerage over the well beside it.
       The slab runs on south far enough to carry the yard. */
    const YARD = { x: QX - 12, z: WELL_Z - 14.2, hw: 3.6, hd: 7.6 };
    const QS0 = Math.min(QZ0, YARD.z - YARD.hd - 2.5);  // the slab's south end (quay + hard stand)
    {
      // THE QUAY WALL: poured concrete at real texture scale, a lighter
      // precast coping along the water edge, and the dark wet/weed band the
      // tide leaves on its face (it was one flat grey block).
      const slabs = [], coping = [], weed = [];
      function slabBox(x0, x1, z0, z1) {
        const H = QUAY_TOP + 1.4;
        if (K) slabs.push(K.put(K.boxM(x1 - x0, H, z1 - z0, 1), (x0 + x1) / 2, QUAY_TOP - H / 2, (z0 + z1) / 2));
        else {
          const s = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, H, z1 - z0), m(CONCRETE));
          s.position.set((x0 + x1) / 2, QUAY_TOP - H / 2, (z0 + z1) / 2);
          s.receiveShadow = true; root.add(s);
        }
        plat(x0, x1, z0, z1, QUAY_TOP);
        // ...and its MASS. The platform is only the top you stand on; the slab
        // goes down 1.4 m under the water and a swimmer (or a hull) went
        // straight through it. Solid to just under the top, so anyone stepping
        // up from the street (feet + 0.42) still steps up onto it.
        solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, null, QUAY_TOP - H, QUAY_TOP - 0.02);
      }
      slabBox(QW0, QW1, QS0, WELL_Z - WELL_HZ);              // south of the well (and the hard stand)
      slabBox(QW0, QW1, WELL_Z + WELL_HZ, QZ1);              // north of the well
      slabBox(QW0, WELL_X0, WELL_Z - WELL_HZ, WELL_Z + WELL_HZ);  // landward side of it
      if (K) {
        // coping + wet band on the seaward face, either side of the lift well,
        // and round the well's own three faces
        const runs = [[QS0, WELL_Z - WELL_HZ], [WELL_Z + WELL_HZ, QZ1]];
        for (const r of runs) {
          const L = r[1] - r[0], cz = (r[0] + r[1]) / 2;
          coping.push(K.put(K.boxM(0.6, 0.04, L, 1), QW1 - 0.3, QUAY_TOP + 0.015, cz));
          weed.push(K.put(new THREE.BoxGeometry(0.03, 0.75, L), QW1 + 0.016, SEA_Y + 0.1, cz));
        }
        weed.push(K.put(new THREE.BoxGeometry(QW1 - WELL_X0, 0.75, 0.03), (QW1 + WELL_X0) / 2, SEA_Y + 0.1, WELL_Z - WELL_HZ + 0.016));
        weed.push(K.put(new THREE.BoxGeometry(QW1 - WELL_X0, 0.75, 0.03), (QW1 + WELL_X0) / 2, SEA_Y + 0.1, WELL_Z + WELL_HZ - 0.016));
        weed.push(K.put(new THREE.BoxGeometry(0.03, 0.75, WELL_HZ * 2), WELL_X0 + 0.016, SEA_Y + 0.1, WELL_Z));
        K.apart([slabs, coping, weed]);
        K.addMerged(root, slabs, concMat, {});
        K.addMerged(root, coping, K.concreteMat(0xc9c5bc), {});
        K.addMerged(root, weed, cmat(0x39402f), {});
      }

      // fenders on the quay face: hanging cylindrical rubber fenders every
      // 5 m, the load a quay face actually carries (they were 24 cm boxes)
      const fend = [];
      for (let z = QZ0 + 4; z < QZ1 - 4; z += 5) {
        if (Math.abs(z - WELL_Z) < WELL_HZ + 0.5) continue;
        if (K) fend.push(K.put(new THREE.CylinderGeometry(0.17, 0.17, 0.95, 12), QW1 + 0.19, SEA_Y + 0.42, z));
        else fend.push(boxGeoAt(QW1 + 0.12, SEA_Y + 0.30, z, 0.24, 0.62, 0.5));
      }
      mergeAdd(fend, m(0x1d1f22));

      // bollards along the quay edge (every 6m — §G says 3-6m)
      const boll = [];
      for (let z = QZ0 + 3; z < QZ1 - 3; z += 6) {
        if (Math.abs(z - WELL_Z) < WELL_HZ + 0.4) continue;
        boll.push.apply(boll, bollardAt(QW1 - 0.9, QUAY_TOP, z, false));
      }
      mergeAdd(boll, m(CLEAT));
    }

    yield;
    // =====================================================================
    //  2) THE FLOATING PONTOONS — main walkway + finger berths.
    //     Built into ONE group anchored at (QX, 0, BZ) so the whole dock can
    //     be lifted by the live swell in one write. Decks are handed to
    //     CBZ.movingPlatform (WP-1) if it exists; otherwise they are ordinary
    //     static CBZ.platforms entries at the mean waterline — the old
    //     inline value, so adopting the primitive cannot break walking.
    // =====================================================================
    const decks = [];                // LOCAL-space {x,z,w,d,top} for movingPlatform
    const localPlats = [];           // world-space fallback records (built from the same numbers)
    pontoonGrp = new THREE.Group();
    pontoonGrp.position.set(QX, 0, BZ);
    root.add(pontoonGrp);
    const PGX = QX, PGZ = BZ;
    function deck(lx, lz, w, d) {
      decks.push({ x: lx, z: lz, w: w, d: d, top: PONTOON_TOP });
      localPlats.push({ minX: PGX + lx - w / 2, maxX: PGX + lx + w / 2, minZ: PGZ + lz - d / 2, maxZ: PGZ + lz + d / 2, top: PONTOON_TOP });
    }

    const pontGeo = [], cleatGeo = [];
    const MAIN_LEN = L.mainLen;
    const MAIN_X1 = MAIN_X0 + MAIN_LEN;                   // local x

    // ---- the berth ladder. Sized from WP-2's hull registry when it is
    // loaded (so a 14m sport cruiser actually gets a 14m berth), else the
    // standard 3/4/5/6m width bands with the existing 6.2m runabout in mind.
    function hullLadder() {
      const out = [];
      if (CBZ.marineHulls && CBZ.marineHulls.list) {
        try {
          for (const r of CBZ.marineHulls.list()) {
            if (r.military) continue; // The military fleet uses its own outer roadstead.
            const h = r && (r.hull || r.spec);
            if (h && isFinite(h.loa) && isFinite(h.beam)) {
              // The swim steps can extend several metres beyond the waterline.
              let aft = h.loa / 2;
              if (r.deck) for (const d of r.deck.decks) aft = Math.max(aft, -d.z + d.d / 2);
              out.push({ loa: +h.loa, beam: +h.beam, aft: aft, label: r.label || r.key });
            }
          }
        } catch (e) {}
      }
      if (!out.length) {
        out.push({ loa: 3.3, beam: 1.25 }, { loa: 4.5, beam: 2.0 }, { loa: 6.2, beam: 2.1 },
                 { loa: 9.5, beam: 3.0 }, { loa: 14, beam: 4.2 }, { loa: 34, beam: 7.6 });
      }
      out.sort(function (a, b) { return a.loa - b.loa; });
      return out;
    }
    const ladder = hullLadder();
    const small = ladder.filter(function (h) { return h.loa < 8; });
    const mid = ladder.filter(function (h) { return h.loa >= 8 && h.loa < 20; });
    const big = ladder.filter(function (h) { return h.loa >= 20; });
    function sizeAt(list, i, fb) { return list.length ? list[i % list.length] : fb; }
    // A TROT RAMPS SEAWARD. Cycling a size list (`sizeAt`) puts a 3 m dinghy
    // next to a 14 m cruiser next to a 3 m dinghy, which is not how any harbour
    // allocates water and — because berth width follows beam — leaves a long
    // dock only half used before the count cap bites. Ramping instead walks the
    // ladder from the shore end outward: small craft in the shallow inner
    // water, the big stuff at the end where the depth is, and the whole spine
    // consumed. `sizeAt` stays for the legacy layout, which must not move.
    function sizeRamp(list, i, n, fb) {
      if (!list.length) return fb;
      const k = Math.min(list.length - 1, Math.floor(i / Math.max(1, n) * list.length));
      return list[k];
    }
    // berth width = beam + 0.5-1.0m clearance EACH SIDE (§G)
    function clearanceFor(beam) { return Math.max(0.5, Math.min(1.0, beam * 0.18)); }
    function berthWidth(h) { return h.beam + clearanceFor(h.beam) * 2; }
    // finger length ~ 1/3 - 1/2 of LOA (§G); finger width 0.6-1.0m
    function fingerLen(h) { return Math.max(2.0, h.loa * 0.42); }
    const FINGER_W = 0.8;
    // Fingers run north/south. Moor stern-to so each swim platform
    // faces the dock spine and the bow points along its own finger.
    const HEAD_IN = -Math.PI / 2;   // fuel dock alongside
    const occupied = [];
    function slipAt(x, edge, side, h) {
      const stern = (h.aft || h.loa / 2) + 0.29;
      const bow = edge + side * (stern + h.loa / 2);
      const z = edge + side * stern;
      const a = { x0: x - h.beam / 2, x1: x + h.beam / 2,
        z0: Math.min(edge, bow), z1: Math.max(edge, bow) };
      // Both rows use the same fairway. A long boat in one row can
      // exclude the opposing slip or force it down one size.
      if (occupied.some(q => q.x0 < a.x1 && q.x1 > a.x0 && q.z0 < a.z1 + 0.8 && q.z1 > a.z0 - 0.8)) return null;
      if (side > 0 && edge > L.fuelZ - 20 &&
          (bow > L.medZ - 35.8 || (bow > L.fuelZ - 1.65 && a.x1 > MAIN_X1 - (L.head ? 13.4 : 10.4)))) return null;
      if (!waterAt(QX + x, BZ + z) || !waterAt(QX + x, BZ + bow)) return null;
      return { x, z, h, a };
    }

    /* ---- ONE TROT ------------------------------------------------------
       A row of fingers hanging off one side of one dock spine, and the berths
       between them. This is the loop the file used to carry TWICE, inline,
       once per side of the one dock it had; three docks would have made it six
       copies. Every number in it is the same number those two copies used.  */
    function trot(dz, side, pool, cap, fallback, idPrefix, labeller, residents) {
      let cursor = MAIN_X0 + (side < 0 ? 4 : 5), idx = 0;
      const row = [];
      function pick(i) {
        // The residents spawned below are 6.2 m runabouts, not the 3 m
        // jet skis from the bottom of the size ladder.
        if (i < residents) return SMALL_FB;
        return L.ramp ? sizeRamp(pool, i, cap, fallback) : sizeAt(pool, i, fallback);
      }
      while (cursor < MAIN_X1 - (side < 0 ? 5 : 8) && idx < cap) {
        let h = pick(idx), w = berthWidth(h);
        let slip = slipAt(cursor + w / 2, dz + side * MAIN_W / 2, side, h);
        for (let j = ladder.length - 1; !slip && idx >= residents && j >= 0; j--) {
          if (ladder[j].loa >= h.loa) continue;
          h = ladder[j]; w = berthWidth(h);
          slip = slipAt(cursor + w / 2, dz + side * MAIN_W / 2, side, h);
        }
        if (!slip) { cursor += w; idx++; continue; }
        const fl = fingerLen(h);
        occupied.push(slip.a);
        // the finger on the LOW-x edge of this berth
        pontGeo.push(pgeo(cursor, PONTOON_TOP - 0.16, dz + side * (MAIN_W / 2 + fl / 2), FINGER_W, 0.32, fl));
        deck(cursor, dz + side * (MAIN_W / 2 + fl / 2), FINGER_W, fl);
        cleatGeo.push.apply(cleatGeo, cleatAt(cursor, PONTOON_TOP, dz + side * (MAIN_W / 2 + fl - 0.4), false));
        slip.index = idx; row.push(slip);
        cursor += w; idx++;
      }
      // the closing finger — a trot's last berth needs a finger on BOTH sides
      {
        const fl = fingerLen(pick(idx));
        pontGeo.push(pgeo(cursor, PONTOON_TOP - 0.16, dz + side * (MAIN_W / 2 + fl / 2), FINGER_W, 0.32, fl));
        deck(cursor, dz + side * (MAIN_W / 2 + fl / 2), FINGER_W, fl);
      }
      row.forEach(function (b) {
        const i = b.index;
        registerBerth({
          id: idPrefix + i, x: QX + b.x, z: BZ + b.z,
          heading: side > 0 ? 0 : Math.PI, loa: b.h.loa, beam: b.h.beam, kind: "finger",
          label: labeller(i), resident: i < residents,
        });
      });
      return row;
    }

    /* ---- ONE DOCK: a spine, its cleats, and its two trots --------------- */
    const SMALL_FB = { loa: 6.2, beam: 2.1 }, MID_FB = { loa: 9.5, beam: 3.0 };
    const DOCK_LETTER = "ABCDEF";
    L.dockZ.forEach(function (dz, di) {
      // spine
      pontGeo.push(pgeo((MAIN_X0 + MAIN_X1) / 2, PONTOON_TOP - 0.18, dz, MAIN_LEN, 0.36, MAIN_W));
      deck((MAIN_X0 + MAIN_X1) / 2, dz, MAIN_LEN, MAIN_W);
      // cleats every 4m down both edges of the walkway
      for (let x = MAIN_X0 + 2; x < MAIN_X1; x += 4) {
        cleatGeo.push.apply(cleatGeo, cleatAt(x, PONTOON_TOP, dz - MAIN_W / 2 + 0.16, true));
        cleatGeo.push.apply(cleatGeo, cleatAt(x, PONTOON_TOP, dz + MAIN_W / 2 - 0.16, true));
      }
      // WHICH BOATS BERTH WHERE. The inner docks are the small-craft end of
      // the basin and the outer (north, seaward of the fairway) dock carries
      // the sport cruisers, which is both the real allocation and what keeps
      // the deep-draft hulls nearest the channel they leave by.
      const inner = di === 0, outer = di === L.dockZ.length - 1 && L.dockZ.length > 1;
      const sPool = outer ? (mid.length ? mid : small) : small;
      const nPool = inner && L.dockZ.length > 1 ? small : (mid.length ? mid : small);
      const tag = L.legacyIds ? "" : DOCK_LETTER.charAt(di) + " ";
      trot(dz, -1, sPool, L.sCap, SMALL_FB,
        L.legacyIds ? "marina-s" : "marina-" + di + "s",
        function (i) { return L.legacyIds ? ("South Trot " + String.fromCharCode(65 + i)) : ("Dock " + tag + "South " + (i + 1)); },
        // the first two berths on the innermost dock are locals' boats
        inner ? 2 : 0);
      trot(dz, 1, nPool, L.nCap, MID_FB,
        L.legacyIds ? "marina-n" : "marina-" + di + "n",
        function (i) { return L.legacyIds ? ("North Trot " + String.fromCharCode(65 + i)) : ("Dock " + tag + "North " + (i + 1)); },
        inner ? 1 : 0);
    });

    /* ---- THE HEAD WALKWAY. One dock hangs off a brow; three cannot each
       have one, and a marina does not give them one — it runs a walkway along
       the shore end that every dock meets, and lands ONE brow on that. It is
       extended to cover the brow line (local z 0) even when the dock field
       does not reach it, so the ramp off the quay can never end over water. */
    if (L.head) {
      const hz0 = Math.min(L.dockZ[0], 0) - 1.4, hz1 = Math.max(L.dockZ[L.dockZ.length - 1], 0) + 1.4;
      pontGeo.push(pgeo(MAIN_X0, PONTOON_TOP - 0.18, (hz0 + hz1) / 2, MAIN_W, 0.36, hz1 - hz0));
      deck(MAIN_X0, (hz0 + hz1) / 2, MAIN_W, hz1 - hz0);
      for (let z = hz0 + 3; z < hz1 - 2; z += 6) {
        cleatGeo.push.apply(cleatGeo, cleatAt(MAIN_X0 + MAIN_W / 2 - 0.16, PONTOON_TOP, z, false));
      }
    }

    // FUEL DOCK — its own short pontoon near the ENTRANCE (§G), so a boat can
    // fuel without threading the whole basin.
    const FUEL_X = MAIN_X1 - 4, FUEL_Z = L.fuelZ;
    const FUEL_W = L.head ? 18 : 12;
    const FUEL_LINK = L.dockZ[L.dockZ.length - 1] + MAIN_W / 2;   // the dock it hangs off
    pontGeo.push(pgeo(FUEL_X, PONTOON_TOP - 0.18, FUEL_Z, FUEL_W, 0.36, 2.6));
    deck(FUEL_X, FUEL_Z, FUEL_W, 2.6);
    // link the fuel dock to the outermost walkway with a catwalk
    pontGeo.push(pgeo(FUEL_X, PONTOON_TOP - 0.16, (FUEL_LINK + FUEL_Z) / 2, 1.0, 0.32, FUEL_Z - FUEL_LINK));
    deck(FUEL_X, (FUEL_LINK + FUEL_Z) / 2, 1.0, FUEL_Z - FUEL_LINK);

    // DEALER DOCK — the brokerage's own water frontage at the landward end,
    // with demo hulls floating alongside it. boatyard.js reads these berths.
    const DEAL_X = MAIN_X0 + 2, DEAL_Z = L.dealZ;
    const DEAL_W = L.dealW;
    const DEAL_LINK = L.dockZ[0] - MAIN_W / 2;
    pontGeo.push(pgeo(DEAL_X + DEAL_W / 2 - 3, PONTOON_TOP - 0.18, DEAL_Z, DEAL_W, 0.36, 2.6));
    deck(DEAL_X + DEAL_W / 2 - 3, DEAL_Z, DEAL_W, 2.6);
    pontGeo.push(pgeo(DEAL_X, PONTOON_TOP - 0.16, (DEAL_Z + DEAL_LINK) / 2, 1.0, 0.32, DEAL_LINK - DEAL_Z));
    deck(DEAL_X, (DEAL_Z + DEAL_LINK) / 2, 1.0, DEAL_LINK - DEAL_Z);

    // THE FUEL DOCK HAS A PUMP. It was a bare pontoon with an attendant
    // standing on it: a dispenser cabinet with its nozzle holster and a
    // hose reel, at the head of the fuel pontoon (it floats with it).
    const fuelKit = [], fuelDark = [];
    if (K) {
      const fx = FUEL_X - FUEL_W / 2 + 2.2, fz = FUEL_Z + 0.6;
      fuelKit.push(K.put(new THREE.BoxGeometry(0.7, 1.45, 0.5), fx, PONTOON_TOP + 0.725, fz));
      fuelDark.push(K.put(new THREE.BoxGeometry(0.72, 0.14, 0.52), fx, PONTOON_TOP + 1.52, fz));
      fuelDark.push(K.put(new THREE.BoxGeometry(0.4, 0.3, 0.02), fx, PONTOON_TOP + 1.1, fz - 0.26));
      fuelDark.push(K.put(new THREE.BoxGeometry(0.1, 0.22, 0.08), fx + 0.3, PONTOON_TOP + 0.9, fz - 0.28));
      fuelDark.push(K.put(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 14), fx + 1.1, PONTOON_TOP + 0.45, fz, 0, 0, Math.PI / 2));
      fuelKit.push(K.put(new THREE.BoxGeometry(0.1, 0.5, 0.5), fx + 1.1, PONTOON_TOP + 0.25, fz));
      solid(QX + fx, BZ + fz, 0.8, 0.6, null, PONTOON_TOP - 0.4, PONTOON_TOP + 1.6);
    }
    // rubbing strips down both long edges of every float (a timber pontoon's
    // edge is a dark hardwood rub rail, not the side of the decking)
    const rub = [];
    if (K) {
      for (const dp of decks) {
        const alongX = dp.w >= dp.d;
        for (const sg of [-1, 1]) {
          if (alongX) rub.push(K.put(new THREE.BoxGeometry(dp.w - 0.04, 0.16, 0.08), dp.x, PONTOON_TOP - 0.12, dp.z + sg * (dp.d / 2 + 0.03)));
          else rub.push(K.put(new THREE.BoxGeometry(0.08, 0.16, dp.d - 0.04), dp.x + sg * (dp.w / 2 + 0.03), PONTOON_TOP - 0.12, dp.z));
        }
      }
    }
    mergeAdd(pontGeo, K ? K.deckMat() : m(PONTOON_C), pontoonGrp, false);
    mergeAdd(cleatGeo, m(CLEAT), pontoonGrp, false);
    mergeAdd(rub, m(0x3a2c20), pontoonGrp, false);
    if (fuelKit.length) {
      mergeAdd(fuelKit, m(0xd9dde1), pontoonGrp, true);
      mergeAdd(fuelDark, m(0x2a2d31), pontoonGrp, true);
    }

    // the GANGWAY / BROW: a hinged ramp from the fixed quay down to the
    // floating dock. Registered STATIC at the mean waterline — a real brow
    // pivots, and a pivoting ramp is not worth a per-frame platform rewrite.
    plat(QX + 0.6, QX + 3.4, BZ - 1.1, BZ + 1.1, QUAY_TOP, { axis: "x", x0: QX + 0.6, x1: QX + 3.4, y0: QUAY_TOP, y1: PONTOON_TOP });
    {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.12, 2.2), m(0xb8bcc0));
      brow.position.set(QX + 2.0, (QUAY_TOP + PONTOON_TOP) / 2, BZ);
      brow.rotation.z = Math.atan2(PONTOON_TOP - QUAY_TOP, 2.8);
      brow.receiveShadow = true; root.add(brow);
      // an aluminium gangway has handrails and anti-slip cleats across its
      // walking surface; it was a bare tilted plate
      if (K) {
        const al = [];
        const x0 = QX + 0.6, x1 = QX + 3.4, y0 = QUAY_TOP + 0.06, y1 = PONTOON_TOP + 0.06;
        for (const sg of [-1, 1]) {
          const zz = BZ + sg * 1.05;
          al.push(K.member(x0, y0 + 0.95, zz, x1, y1 + 0.95, zz, 0.05));
          al.push(K.member(x0, y0 + 0.5, zz, x1, y1 + 0.5, zz, 0.03));
          for (const t of [0.05, 0.5, 0.95]) {
            const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
            al.push(K.member(px, py, zz, px, py + 0.95, zz, 0.045));
          }
        }
        for (let t = 0.08; t < 0.95; t += 0.1) {
          const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
          al.push(K.put(new THREE.BoxGeometry(0.03, 0.025, 2.0), px, py + 0.012, BZ));
        }
        K.addMerged(root, al, K.steelMat(0xc3c7cb), { cast: true });
      }
    }

    // ---- the two docks that are not trots (world-space registration; the
    // boats do not move with the pontoon, the water carries them —
    // water_buoyancy.js owns their ride) --------------------------------
    registerBerth({ id: "marina-fuel", x: QX + FUEL_X, z: BZ + FUEL_Z + 3.4, heading: HEAD_IN, loa: 16, beam: 5, kind: "fuel", label: "Fuel Dock", resident: true });
    // Size each demo slip to the actual boat selected by the dealer.
    // The old row parked 14 m cruisers broadside at 7 m intervals.
    const demoCatalog = CBZ.cityBoatyard && CBZ.cityBoatyard.catalog ? CBZ.cityBoatyard.catalog() : [];
    const demos = demoCatalog.slice().reverse().filter(h => !h.military && h.loa <= (L.arms ? 8 : 14) &&
      h.model && CBZ.cityEcon && CBZ.cityEcon.carByName(h.model));
    for (let i = 0; i < L.dealBerths; i++) {
      const h = demos[i % demos.length] || SMALL_FB;
      const hull = ladder.find(q => Math.abs(q.loa - h.loa) < 0.01 && Math.abs(q.beam - h.beam) < 0.01) || h;
      // Keep the showcase on the seaward part of the float. The west
      // end abuts the travel lift and can dry out along a curving shore.
      const spacing = Math.min(4.3, DEAL_W / L.dealBerths);
      const x = DEAL_X - 3 + DEAL_W - (L.dealBerths - i - 0.5) * spacing;
      const q = slipAt(x, DEAL_Z - 1.3, -1, hull);
      if (!q) continue;
      occupied.push(q.a);
      const demo = registerBerth({ id: "marina-demo" + i, x: QX + x, z: BZ + q.z, heading: Math.PI,
        loa: hull.loa, beam: hull.beam, kind: "dealer", label: "Demo Berth " + (i + 1), resident: true });
      if (demo) demo.demoModel = h.model;
    }
    // The hulls that must actually FLOAT here: the liveaboards on the inner
    // trots and the brokerage's demo boats (research §H — a dealer is a
    // showroom on the water with demo hulls at its own dock, and you should be
    // able to walk up to them). Read back from the REGISTERED berths so we use
    // the snapped, water-verified coordinates, not the authored ones.
    //
    // CAPPED, and the cap is the point: every one of these is a REAL vehicle
    // rig spawned by cityMakeCar, so "resident" is the one field in this file
    // whose cost scales with metal rather than with merged geometry. A five-fold
    // marina does not get a five-fold fleet moored in it.
    for (const b of berths) {
      if (residentSpots.length >= L.residentCap) break;
      if (b.kind === "dealer" || (b.kind === "finger" && b.resident)) {
        residentSpots.push({ x: b.x, z: b.z, heading: b.heading, berth: b });
      }
    }

    yield;
    // =====================================================================
    //  3) THE MED-MOOR QUAY — the superyacht basin. Stern-to the quay with a
    //     bow line out: a 34m yacht then occupies only its BEAM of quay
    //     (7.6m), which is the ONLY way a hull that long fits a harbour this
    //     small (§G). 6m+ of water here, 3-4m in the rest of the basin.
    // =====================================================================
    const MEDZ = BZ + L.medZ;                   // the quay face the sterns touch
    {
      const FACE_W = L.medFaceW, FACE_CX = QX + L.medFaceCx;
      const face = new THREE.Mesh(K ? K.boxM(FACE_W, QUAY_TOP + 1.8, 5, 1) : new THREE.BoxGeometry(FACE_W, QUAY_TOP + 1.8, 5), K ? concDkMat : m(CONCRETE_DK));
      face.position.set(FACE_CX, QUAY_TOP - (QUAY_TOP + 1.8) / 2, MEDZ + 2.5);
      face.receiveShadow = true; root.add(face);
      plat(FACE_CX - FACE_W / 2, FACE_CX + FACE_W / 2, MEDZ, MEDZ + 5, QUAY_TOP);
      // the face's mass, down to its drawn foot (was a top over open water)
      solid(FACE_CX, MEDZ + 2.5, FACE_W, 5, face, QUAY_TOP - (QUAY_TOP + 1.8), QUAY_TOP - 0.02);

      const bigH = big.length ? big[0] : { loa: 34, beam: 7.6 };
      const step = bigH.beam + 3.0;             // beam + working clearance
      // HOW MANY HULLS THE FACE HOLDS, not how many were typed. The first berth
      // stands 9 m in from the west end (the corner the passerelles and the
      // crew walk past) and the last must still be a full step clear of the
      // east end, so the count is the face length divided by the step.
      const medN = L.medN > 0 ? L.medN
        : Math.max(1, Math.min(8, Math.floor((FACE_W - 12) / step)));
      const boll = [], lines = [];
      for (let i = 0; i < medN; i++) {
        const bx = FACE_CX - FACE_W / 2 + 9 + i * step;
        // A 34 m hull stern-to a quay is not left unattended. The first berth
        // gets its CAPTAIN and its DECKHAND on the quay beside the passerelle;
        // the rest of the row is quiet, which is also how a real superyacht
        // basin looks (one boat working, the others shut up).
        if (i === 0) {
          crewSpots.push({ x: bx - bigH.beam / 2 - 1.6, z: MEDZ + 2.0, face: Math.PI, job: "yacht captain",
            id: "captain", wealth: 0.9, outfit: 0x1d2a44, pose: "foldarms" });
          crewSpots.push({ x: bx + bigH.beam / 2 + 1.4, z: MEDZ + 2.6, face: Math.PI * 0.86, job: "deckhand",
            id: "deckhand", wealth: 0.3, outfit: 0xe8eaec, pose: "table" });
        }
        registerBerth({
          id: "marina-med" + i, x: bx, z: MEDZ - bigH.loa * 0.5 - 1.2,
          heading: Math.PI,                     // bow -z, stern to the quay
          loa: bigH.loa, beam: bigH.beam, kind: "med",
          label: "Superyacht Quay " + (i + 1),
        });
        // the pair of stern bollards + a passerelle stub for each berth
        boll.push.apply(boll, bollardAt(bx - bigH.beam / 2, QUAY_TOP, MEDZ + 0.9, true));
        boll.push.apply(boll, bollardAt(bx + bigH.beam / 2, QUAY_TOP, MEDZ + 0.9, true));
        // stern lines running down to the water (thin angled boxes — the read)
        for (const sgn of [-1, 1]) {
          lines.push(boxGeoAt(bx + sgn * bigH.beam / 2, (QUAY_TOP + SEA_Y) / 2 + 0.1, MEDZ - 0.6, 0.06, 1.8, 0.06, 0, sgn * 0.5));
        }
      }
      mergeAdd(boll, m(CLEAT));
      mergeAdd(lines, m(0x1d1f22));
    }

    yield;
    // =====================================================================
    //  4) SHORE FURNITURE — harbourmaster, chandlery, club terrace,
    //     travel-lift gantry over a lift well, hardstand yard.
    //
    //     PLACED ALONG THE QUAY, NOT AT ITS OLD MIDDLE. Every free-standing
    //     building here used to be BZ + a literal, which was fine while the
    //     quay was 104 m centred on BZ and turns into a huddle at one end the
    //     moment the quay is solved. They now sit at the FRACTIONS of the quay
    //     span they occupied before, so the shore-side row stretches with the
    //     harbour and the legacy layout is unmoved. (The brokerage is not in
    //     here: it belongs to the demo dock and rides with it.)
    // =====================================================================
    function quayAt(t) { return QZ0 + (QZ1 - QZ0) * t; }
    // -- harbourmaster office: two storeys, a window band, a signal mast --
    const HARBOUR_MASTER = { x: QX - 11, z: quayAt(0.6346) };
    /* A TWO-STOREY OFFICE, BUILT LIKE ONE (it was a white box wrapped in a
       blue box for "windows", a slab for a roof, a square stick for a mast
       and a box for a flag). Rendered walls, a plinth, real windows (frame,
       sill, dark pane) on every face, a glazed door to the quay, a parapet
       with its coping, a round signal mast with a yard and a cloth ensign. */
    {
      const hx = HARBOUR_MASTER.x, hz = HARBOUR_MASTER.z, Y = QUAY_TOP;
      if (!K) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(8, 6.2, 6), m(0xe6e8ea));
        body.position.set(hx, Y + 3.1, hz); body.castShadow = true; body.receiveShadow = true; root.add(body);
        solid(hx, hz, 8, 6, body, 0, Y + 6.2);
      } else {
        const wall = [], trim = [], pane = [], dark = [], metal = [], lowGlass = [];
        /* THE GROUND FLOOR IS A ROOM (it was a sealed 8 x 6 x 6.2 m block with
           a glass door painted on its face, and the harbourmaster stood inside
           the solid). The ground-floor walls are built round real openings: the
           door to the quay stands open, the windows are glass, and inside is
           the office: the counter boaters pay their berth at, the harbourmaster's
           desk with the VHF set, the chart table, the berth key board and the
           tide board.
           THE UPPER FLOOR IS A ROOM TOO (it was a closed storey: a solid block
           with dark glass painted on it and no stair). A straight flight runs
           up the north wall from beside the door to the harbourmaster's
           lookout: a watch desk at the windows over the quay with the radar
           repeater and the binoculars, the log, a chart rack, a rail round
           the stair well. */
        const HMK = CBZ.baseFitout && CBZ.baseFitout.job ? CBZ.baseFitout.job(root, function (x, z) { return { x: x, y: 0, z: z }; }, null) : null;
        if (HMK) {
          const pen = HMK.pen, F = HMK.F, ctx = HMK.ctx, P2 = CBZ.baseFitout.props;
          HMK.mat("wall", K.plasterMat(0xece9e2));
          const GH = 3.1, T = 0.22;
          // four ground-floor walls with their openings (window sills 1.0, heads 2.4)
          const winX = [-2.4, 0, 2.4].map(function (a) { return { a: a - 0.65, b: a + 0.65, y0: 1.0, y1: 2.4, solid: true }; });
          const winZ = [-1.4, 1.4].map(function (a) { return { a: a - 0.6, b: a + 0.6, y0: 1.0, y1: 2.4, solid: true }; });
          pen.push(hx, Y, hz - 3 + T / 2, 0); F.wall(pen, ctx, -4, 4, GH, T, winX, "wall"); pen.pop();
          pen.push(hx, Y, hz + 3 - T / 2, 0); F.wall(pen, ctx, -4, 4, GH, T, winX, "wall"); pen.pop();
          pen.push(hx - 4 + T / 2, Y, hz, -Math.PI / 2); F.wall(pen, ctx, -3 + T, 3 - T, GH, T, winZ, "wall"); pen.pop();
          pen.push(hx + 4 - T / 2, Y, hz, -Math.PI / 2);
          F.wall(pen, ctx, -3 + T, 3 - T, GH, T, winZ.concat([{ a: -0.55, b: 0.55, y0: 0, y1: 2.3 }]), "wall");
          pen.pop();
          pen.box("lam", 7.5, 0.02, 5.5, hx, Y + 0.012, hz);                               // the floor
          // THE STAIR'S NUMBERS (office-local x, z): a 1 m lane on the north
          // wall, its foot by the door, 37 degrees up to the west; the well in
          // the upper floor over the part of it a head would hit
          const UY = Y + GH + 0.04, IN = 4 - T, INZ = 3 - T;                                   // the upper floor's top; inner faces
          const SZ = INZ - 0.55, SW = 1.0, X0 = 2.5, RUN = (UY - Y) / Math.tan(37 * Math.PI / 180), X1 = X0 - RUN;
          const WX0 = X1, WX1 = X0 - 1.15 / Math.tan(37 * Math.PI / 180) + 0.15, WZ0 = SZ - SW / 2 - 0.08;
          // the ground floor's ceiling and the upper floor, round the well
          const round = function (y, h, key, extra) {
            const parts = [[-IN, WX0, -INZ, INZ], [WX1, IN, -INZ, INZ], [WX0, WX1, -INZ, WZ0]];
            for (const r of parts) pen.box(key, r[1] - r[0] + (extra || 0), h, r[3] - r[2] + (extra || 0), hx + (r[0] + r[1]) / 2, y, hz + (r[2] + r[3]) / 2);
            return parts;
          };
          round(Y + GH - 0.1, 0.04, "tile");                                               // the ceiling
          const upper = round(Y + GH - 0.02, 0.12, "lam");                                 // the upper floor's slab and boards
          if (CBZ.platforms) for (const r of upper) CBZ.platforms.push({ minX: hx + r[0], maxX: hx + r[1], minZ: hz + r[2], maxZ: hz + r[3], top: UY });
          for (const z of [-1.2, 1.2]) pen.box("lit", 1.2, 0.03, 0.3, hx, Y + GH - 0.135, hz + z);
          // the door, standing open into the room on its hinge (square to the
          // wall: at -PI/2 + 0.25 it hung 14 degrees off shut, across the doorway)
          pen.push(hx + 4 - T - 0.02, Y, hz + 0.55, 0.1);
          pen.box("frame", 1.06, 2.2, 0.05, -0.53, 1.12, 0); pen.box("glass", 0.86, 1.9, 0.052, -0.53, 1.2, 0);
          pen.box("chrome", 0.04, 0.3, 0.06, -0.95, 1.05, 0.03);
          pen.pop();
          // the counter, across the room inside the door: a flap at its end
          pen.push(hx + 1.6, Y, hz - 1.75, Math.PI / 2);
          pen.box("wood", 2.0, 1.05, 0.1, 0, 0.525, 0.22); pen.box("woodD", 2.1, 0.04, 0.42, 0, 1.07, 0.12);
          pen.box("lam", 2.0, 0.03, 0.55, 0, 0.78, -0.1);
          for (const x of [-0.98, 0.98]) pen.box("lam", 0.04, 0.76, 0.5, x, 0.38, -0.1);
          pen.box("paper", 0.3, 0.02, 0.22, 0.4, 1.1, 0.12); pen.box("dark", 0.14, 0.05, 0.2, -0.5, 1.115, 0.12);   // the berth book, the card reader
          pen.solid(ctx, 0, 0.05, 2.1, 0.5, 0, 1.1);
          pen.pop();
          // the harbourmaster's desk on the back wall with the VHF set, and his chair
          pen.push(hx - 3.35, Y, hz - 1.4, -Math.PI / 2);
          P2.radioDesk(pen);
          pen.solid(ctx, 0, 0, 2.2, 0.8, 0, 0.8);
          pen.pop();
          // the chart table: a chart under perspex, the parallel rule, a lamp
          pen.push(hx - 2.5, Y, hz + 1.9, Math.PI);
          pen.box("woodD", 1.6, 0.05, 1.0, 0, 0.92, 0, 0, 0.12);
          pen.add("map", new THREE.PlaneGeometry(1.5, 0.9), 0, 0.95, 0.0, 0, -Math.PI / 2 + 0.12);
          pen.box("woodD", 1.6, 0.85, 0.9, 0, 0.43, -0.02);
          pen.box("chrome", 0.5, 0.01, 0.06, 0.2, 0.97, 0.1, 0.3);
          pen.cyl("dark", 0.02, 0.02, 0.4, -0.65, 1.15, -0.35, 6); pen.box("dark", 0.18, 0.08, 0.1, -0.6, 1.36, -0.3);
          pen.solid(ctx, 0, 0, 1.6, 1.0, 0, 0.95);
          pen.pop();
          // the berth key board and the tide board on the walls, a filing cabinet, the extinguisher and a ring by the door
          pen.push(hx - 0.6, Y, hz - 3 + T, 0);
          pen.box("woodD", 1.0, 0.7, 0.03, 0, 1.6, 0.015);
          for (let i = 0; i < 18; i++) pen.box("brass", 0.02, 0.06, 0.012, -0.4 + (i % 6) * 0.16, 1.82 - ((i / 6) | 0) * 0.2, 0.04);
          pen.pop();
          pen.push(hx - 2.3, Y, hz - 3 + T, 0); P2.noticeBoard(pen, 1.1); pen.pop();
          pen.push(hx - 3.55, Y, hz + 0.3, Math.PI / 2); P2.filing(pen); pen.solid(ctx, 0, 0, 0.5, 0.65, 0, 1.32); pen.pop();
          pen.push(hx + 4 - T, Y, hz + 1.3, -Math.PI / 2); P2.extinguisher(pen); pen.pop();
          pen.push(hx + 4 - T, Y, hz - 1.3, -Math.PI / 2);
          pen.add("red", new THREE.TorusGeometry(0.3, 0.07, 8, 18), 0, 1.6, 0.08);
          pen.pop();
          // ---- THE STAIR: the walk surface (with a soffit nobody walks into),
          // steel stringers, timber treads, a wall rail and a newel post
          if (CBZ.stairs && CBZ.stairs.flight) {
            CBZ.stairs.flight({ bottom: { x: hx + X0, y: Y, z: hz + SZ }, top: { x: hx + X1, y: UY, z: hz + SZ },
              width: SW, overlap: 0.3, underside: true, kind: "stair", owner: "harbour-office" });
          }
          {
            const n = Math.round((UY - Y) / 0.185), rise = (UY - Y) / n, go = RUN / n;
            for (let i = 0; i < n; i++) {
              const xt = X0 - (i + 0.5) * go, yt = Y + (i + 1) * rise;
              pen.box("wood", go + 0.03, 0.04, SW - 0.06, hx + xt, yt - 0.02, hz + SZ);                      // tread
              pen.box("woodD", 0.02, rise, SW - 0.08, hx + X0 - i * go - 0.01, yt - rise / 2, hz + SZ);      // riser
            }
            const L = Math.hypot(RUN, UY - Y), ang = Math.atan2(UY - Y, RUN);
            for (const z of [SZ - SW / 2 + 0.03, SZ + SW / 2 - 0.03]) pen.box("steel", L, 0.24, 0.05, hx + (X0 + X1) / 2, (Y + UY) / 2 - 0.1, hz + z, 0, 0, -ang);   // stringers
            pen.box("steel", L, 0.04, 0.04, hx + (X0 + X1) / 2, (Y + UY) / 2 + 0.88, hz + SZ - SW / 2 + 0.02, 0, 0, -ang);      // the open side's handrail
            for (let i = 0; i <= 4; i++) { const f = i / 4; pen.box("steel", 0.04, 0.9, 0.04, hx + X0 - RUN * f, Y + (UY - Y) * f + 0.45, hz + SZ - SW / 2 + 0.02); }
            pen.box("steel", L, 0.04, 0.04, hx + (X0 + X1) / 2, (Y + UY) / 2 + 0.88, hz + INZ - 0.05, 0, 0, -ang);             // wall rail
          }
          // ---- THE UPPER STOREY: four walls with their windows (glass in real
          // openings, as below), a ceiling with its lights, the room
          const UP = Y + GH;
          pen.push(hx, UP, hz - 3 + T / 2, 0); F.wall(pen, ctx, -4, 4, GH, T, winX, "wall"); pen.pop();
          pen.push(hx, UP, hz + 3 - T / 2, 0); F.wall(pen, ctx, -4, 4, GH, T, winX, "wall"); pen.pop();
          pen.push(hx - 4 + T / 2, UP, hz, -Math.PI / 2); F.wall(pen, ctx, -3 + T, 3 - T, GH, T, winZ, "wall"); pen.pop();
          pen.push(hx + 4 - T / 2, UP, hz, -Math.PI / 2); F.wall(pen, ctx, -3 + T, 3 - T, GH, T, winZ, "wall"); pen.pop();
          pen.box("tile", 7.6, 0.04, 5.6, hx, UP + GH - 0.12, hz);
          for (const z of [-1.2, 0.6]) pen.box("lit", 1.2, 0.03, 0.3, hx - 0.6, UP + GH - 0.155, hz + z);
          // the rail round the well (open at its west end, where the flight arrives)
          pen.box("steel", WX1 - WX0, 0.05, 0.05, hx + (WX0 + WX1) / 2, UY + 1.0, hz + WZ0);
          pen.box("steel", WX1 - WX0, 0.04, 0.04, hx + (WX0 + WX1) / 2, UY + 0.5, hz + WZ0);
          pen.box("steel", 0.05, 0.05, INZ - WZ0, hx + WX1, UY + 1.0, hz + (WZ0 + INZ) / 2);
          for (let i = 0; i <= 3; i++) pen.box("steel", 0.05, 1.0, 0.05, hx + WX0 + 0.15 + (WX1 - WX0 - 0.3) * i / 3, UY + 0.5, hz + WZ0);
          pen.box("steel", 0.05, 1.0, 0.05, hx + WX1, UY + 0.5, hz + INZ - 0.1);
          pen.solid(ctx, hx + (WX0 + WX1) / 2, hz + WZ0, WX1 - WX0, 0.1, UY, UY + 1.05);
          pen.solid(ctx, hx + WX1, hz + (WZ0 + INZ) / 2, 0.1, INZ - WZ0, UY, UY + 1.05);
          // the watch desk at the windows over the quay: the radar repeater,
          // the binoculars on their stand, the log; a chair at it
          pen.push(hx + IN - 0.42, UY, hz - 1.0, Math.PI / 2);
          P2.desk(pen, { w: 2.4, mx: 0.3 });
          pen.box("dark", 0.36, 0.05, 0.26, -0.7, 0.785, -0.05);                                            // the log
          pen.box("paper", 0.32, 0.01, 0.22, -0.7, 0.812, -0.05);
          pen.cyl("dark", 0.045, 0.05, 0.16, -0.25, 0.85, 0.05, 10, 0, Math.PI / 2);                          // binoculars
          pen.cyl("dark", 0.045, 0.05, 0.16, -0.25, 0.85, 0.16, 10, 0, Math.PI / 2);
          pen.solid(ctx, 0, 0, 2.4, 0.8, 0, 0.78);
          pen.pop();
          // a chart rack on the west wall, a wall map over it, a filing cabinet, a coat stand by the stair head
          pen.push(hx - IN + 0.3, UY, hz - 1.2, Math.PI / 2);
          pen.box("woodD", 1.6, 0.9, 0.55, 0, 0.45, 0);
          for (let i = 0; i < 4; i++) pen.box("paper", 1.5, 0.012, 0.5, 0, 0.18 + i * 0.2, 0.02);
          pen.solid(ctx, 0, 0, 1.6, 0.55, 0, 0.9);
          pen.pop();
          pen.push(hx - IN, UY, hz - 1.2, Math.PI / 2); P2.wallMap(pen, 1.4, 0.9); pen.pop();
          pen.push(hx - IN + 0.35, UY, hz + 0.6, Math.PI / 2); P2.filing(pen); pen.solid(ctx, 0, 0, 0.5, 0.65, 0, 1.32); pen.pop();
          pen.cyl("woodD", 0.03, 0.03, 1.75, hx - IN + 0.45, UY + 0.875, hz + 1.4, 6);
          pen.cyl("dark", 0.2, 0.2, 0.03, hx - IN + 0.45, UY + 0.015, hz + 1.4, 10);
          HMK.flush("harbour-office-fitout");
        } else wall.push(K.put(K.boxM(8, 6.2, 6, 1), hx, Y + 3.1, hz));
        if (!HMK) trim.push(K.put(K.boxM(8.1, 0.35, 6.1, 1), hx, Y + 0.175, hz));      // plinth
        else {
          // a plinth round the walls, not a block under the office floor (and not across the door)
          for (const sg of [-1, 1]) trim.push(K.put(K.boxM(8.1, 0.35, 0.3, 1), hx, Y + 0.175, hz + sg * 2.9));
          trim.push(K.put(K.boxM(0.3, 0.35, 5.5, 1), hx - 3.9, Y + 0.175, hz));
          for (const sg of [-1, 1]) trim.push(K.put(K.boxM(0.3, 0.35, 2.15, 1), hx + 3.9, Y + 0.175, hz + sg * 1.68));
        }
        if (!HMK) trim.push(K.put(K.boxM(8.1, 0.12, 6.1, 1), hx, Y + 3.1, hz));        // floor band
        else for (const sg of [-1, 1]) {
          trim.push(K.put(K.boxM(8.1, 0.12, 0.3, 1), hx, Y + 3.1, hz + sg * 2.9));
          trim.push(K.put(K.boxM(0.3, 0.12, 5.5, 1), hx + sg * 3.9, Y + 3.1, hz));
        }
        // parapet + coping
        for (const sg of [-1, 1]) {
          wall.push(K.put(K.boxM(8, 0.6, 0.2, 1), hx, Y + 6.5, hz + sg * 2.9));
          wall.push(K.put(K.boxM(0.2, 0.6, 5.6, 1), hx + sg * 3.9, Y + 6.5, hz));
          trim.push(K.put(K.boxM(8.2, 0.08, 0.3, 1), hx, Y + 6.84, hz + sg * 2.9));
          trim.push(K.put(K.boxM(0.3, 0.08, 5.8, 1), hx + sg * 3.9, Y + 6.84, hz));
        }
        dark.push(K.put(new THREE.BoxGeometry(7.6, 0.05, 5.6), hx, Y + 6.22, hz));        // roof membrane
        // windows: face normal n, centred along the face at offsets, two floors
        function win(cx, cy, cz, nx, nz, w, h) {
          const along = nx !== 0 ? "z" : "x";
          const ox = nx * 0.06, oz = nz * 0.06;
          const W = along === "x" ? w : 0.05, D = along === "x" ? 0.05 : w;
          // a ground-floor window is glass in a real opening now
          (HMK ? lowGlass : pane).push(K.put(new THREE.BoxGeometry(W, h, D), cx + ox - nx * 0.18, cy, cz + oz - nz * 0.18));
          const fw = along === "x" ? w + 0.16 : 0.08, fd = along === "x" ? 0.08 : w + 0.16;
          trim.push(K.put(new THREE.BoxGeometry(fw, 0.08, fd), cx + ox, cy + h / 2 + 0.04, cz + oz));   // head
          trim.push(K.put(new THREE.BoxGeometry(along === "x" ? w + 0.24 : 0.16, 0.06, along === "x" ? 0.16 : w + 0.24), cx + nx * 0.1, cy - h / 2 - 0.03, cz + nz * 0.1));  // sill
          for (const sg of [-1, 1]) {
            const jx = along === "x" ? sg * (w / 2 + 0.04) : 0, jz = along === "x" ? 0 : sg * (w / 2 + 0.04);
            trim.push(K.put(new THREE.BoxGeometry(along === "x" ? 0.08 : 0.08, h, along === "x" ? 0.08 : 0.08), cx + ox + jx, cy, cz + oz + jz));
          }
          // a glazing bar across the middle
          trim.push(K.put(new THREE.BoxGeometry(along === "x" ? w : 0.06, 0.05, along === "x" ? 0.06 : w), cx + ox * 1.1, cy + h * 0.15, cz + oz * 1.1));
        }
        for (const fy of [Y + 1.7, Y + 4.7]) {
          for (const sg of [-1, 1]) {
            for (const ax of [-2.4, 0, 2.4]) win(hx + ax, fy, hz + sg * 3, 0, sg, 1.3, 1.4);
            for (const az of [-1.4, 1.4]) win(hx + sg * 4, fy, hz + az, sg, 0, 1.2, 1.4);
          }
        }
        // the glazed door to the quay (+x face), with a canopy
        // the door's frame is a FRAME round the glass (head + jambs), not a
        // slab laid 5 mm behind the pane fighting it for the same pixels
        if (!HMK) pane.push(K.put(new THREE.BoxGeometry(0.05, 2.2, 1.1), hx + 4.06, Y + 1.1 + 0.35, hz));
        trim.push(K.put(new THREE.BoxGeometry(0.1, 0.1, 1.3), hx + 4.03, Y + 1.1 + 0.35 + 1.15, hz));
        for (const sg of [-1, 1]) trim.push(K.put(new THREE.BoxGeometry(0.1, 2.3, 0.1), hx + 4.03, Y + 1.1 + 0.35 + 0.05, hz + sg * 0.592));      // (8 mm before the wall's own end)
        metal.push(K.put(new THREE.BoxGeometry(1.1, 0.08, 1.8), hx + 4.55, Y + 3.0, hz));
        // signal mast: tapered round spar, a yard, halyards, the ensign
        const mx = hx + 3.4, mz = hz - 2.4, m0 = Y + 6.2;
        metal.push(K.put(new THREE.CylinderGeometry(0.05, 0.08, 5.0, 8), mx, m0 + 2.5, mz));
        metal.push(K.put(new THREE.CylinderGeometry(0.025, 0.035, 1.8, 6), mx, m0 + 3.9, mz, 0, 0, Math.PI / 2));
        metal.push(K.put(new THREE.SphereGeometry(0.08, 8, 6), mx, m0 + 5.05, mz));
        dark.push(K.member(mx + 0.85, m0 + 3.88, mz, mx + 0.85, m0 + 0.6, mz, 0.01));
        dark.push(K.member(mx - 0.85, m0 + 3.88, mz, mx - 0.85, m0 + 0.6, mz, 0.01));
        K.apart([wall, trim, pane, lowGlass, dark, metal]);
        K.addMerged(root, wall, K.plasterMat(0xece9e2), { cast: true });
        K.addMerged(root, trim, cmat(0xd9dadb), { cast: true });
        K.addMerged(root, pane, cmat(0x27323b), {});
        K.addMerged(root, lowGlass, K.glassMat(0.3), {});
        K.addMerged(root, dark, cmat(0x2a2d31), {});
        K.addMerged(root, metal, K.steelMat(0xdfe2e5), { cast: true });
        // the ensign at the masthead: the nation's own flag (city/flags.js)
        if (CBZ.flags) CBZ.flags.hand(root, { x: mx + 0.06, top: m0 + 4.95, z: mz, fly: 1.1, id: CBZ.flags.nationAt(mx, mz) });
        solid(hx, hz, 8, 6, null, HMK ? Y + 2 * 3.1 - 0.06 : 0, Y + 6.9);
      }
    }
    /* -- THE CHANDLERY: a steel shed you walk into. Trapezoidal sheet on a concrete upstand, a pitched roof with its ridge, gutters and
       downpipes, the roller door on the quay face (+x) up in its box; the shop is world/propmodels_works.js "chandlery". -- */
    if (K) {
      const sx = QX - 12, sz = quayAt(0.4615), Y = QUAY_TOP, W = 10, D = 7, EH = 4.0, RH = 1.3, T = 0.14, DH = 3.1;
      const clad = [], roofG = [], trim = [], upst = [], dz0 = sz - 2.5, dz1 = sz + 0.9;      // (the door bay, from dz0 to dz1)
      // the walls: [x, z, w, d], and the piece over the door
      for (const q of [[sx, sz - D / 2 + T / 2, W, T], [sx, sz + D / 2 - T / 2, W, T], [sx - W / 2 + T / 2, sz, T, D - T * 2],
        [sx + W / 2 - T / 2, (sz - D / 2 + T + dz0) / 2, T, dz0 - (sz - D / 2 + T)], [sx + W / 2 - T / 2, (sz + D / 2 - T + dz1) / 2, T, sz + D / 2 - T - dz1]]) {
        upst.push(K.put(K.boxM(q[2] + 0.02, 0.3, q[3] + 0.02, 1), q[0], Y + 0.15, q[1]));
        clad.push(K.put(K.boxM(q[2], EH - 0.3, q[3], 1), q[0], Y + 0.3 + (EH - 0.3) / 2, q[1]));
        solid(q[0], q[1], q[2], q[3], null, 0, Y + EH);
      }
      clad.push(K.put(K.boxM(T, EH - DH, dz1 - dz0, 1), sx + W / 2 - T / 2, Y + (EH + DH) / 2, (dz0 + dz1) / 2));
      solid(sx + W / 2 - T / 2, (dz0 + dz1) / 2, T, dz1 - dz0, null, Y + DH, Y + EH);
      upst.push(K.put(K.boxM(W - T, 0.02, D - T * 2, 1), sx + T / 2, Y + 0.01, sz));                                     // the floor
      // the gables, seen from both sides
      for (const sg of [-1, 1]) for (const inn of [0, 1]) {
        const gg = new THREE.BufferGeometry(), gx = sx + sg * (W / 2 - inn * T), y0 = Y + EH;
        gg.setAttribute("position", new THREE.BufferAttribute(new Float32Array([gx, y0, sz - D / 2, gx, y0, sz + D / 2, gx, y0 + RH, sz]), 3));
        gg.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, D, 0, D / 2, RH]), 2));
        gg.setIndex((sg < 0) !== !!inn ? [0, 1, 2] : [1, 0, 2]); gg.computeVertexNormals(); clad.push(gg);
      }
      // roof: two slopes with a 0.4 m overhang
      const slope = Math.atan2(RH, D / 2), sl = Math.hypot(RH, D / 2) + 0.4;
      for (const sg of [-1, 1]) {
        const r = K.boxM(W + 0.6, 0.08, sl, 1, true);
        r.rotateX(sg * slope); r.translate(sx, Y + EH + RH / 2 - 0.05, sz + sg * (D / 4 + 0.1)); roofG.push(r);
        trim.push(K.put(new THREE.BoxGeometry(W + 0.6, 0.12, 0.14), sx, Y + EH - 0.12, sz + sg * (D / 2 + 0.3)));   // gutter
        trim.push(K.put(new THREE.CylinderGeometry(0.05, 0.05, EH - 0.2, 6), sx + sg * (W / 2 - 0.3), Y + (EH - 0.2) / 2, sz + sg * (D / 2 + 0.3)));
      }
      trim.push(K.put(new THREE.BoxGeometry(W + 0.7, 0.14, 0.3), sx, Y + EH + RH + 0.02, sz));                     // ridge
      // the roller door, up: its box, its guides, the last of the curtain and the bar along its foot
      const ddz = (dz0 + dz1) / 2;
      roofG.push(K.put(K.boxM(0.05, 0.3, dz1 - dz0, 1, true), sx + W / 2 + 0.06, Y + DH + 0.05, ddz));
      trim.push(K.put(new THREE.BoxGeometry(0.45, 0.45, 3.7), sx + W / 2 + 0.2, Y + DH + 0.4, ddz));
      trim.push(K.put(new THREE.BoxGeometry(0.08, 0.08, dz1 - dz0), sx + W / 2 + 0.06, Y + DH - 0.12, ddz));
      for (const sg of [-1, 1]) trim.push(K.put(new THREE.BoxGeometry(0.1, DH, 0.1), sx + W / 2 + 0.06, Y + DH / 2, ddz + sg * 1.75));
      K.apart([upst, clad, roofG, trim]);
      K.addMerged(root, upst, concMat, {});
      K.addMerged(root, clad, K.corrugatedMat(0x8fa3ad), { cast: true });
      K.addMerged(root, roofG, K.corrugatedMat(0xb9bec2), { cast: true });
      K.addMerged(root, trim, cmat(0x4d555c), { cast: true });
      // the shop, for as far as one can see into it
      const shop = new THREE.LOD(), stock = new THREE.Mesh(CBZ.propModel("chandlery"), CBZ.propMaterial()); shop.name = stock.name = "chandlery"; stock.receiveShadow = true;
      shop.position.set(sx, Y + 0.02, sz); shop.addLevel(stock, 0); shop.addLevel(new THREE.Object3D(), CBZ.sightTo ? CBZ.sightTo(2.1) : 300); root.add(shop); shop.updateMatrixWorld(true);
      // reels, shelves, counter, drawers, the crate of buoys, the barrel of oars, the anchor
      for (const q of [[1.15, -2.97, 5.3, 0.6, 2.05], [-0.2, 3.06, 6.7, 0.5, 2.1], [-2.2, -0.9, 0.76, 3.1, 0.99], [-4.62, -1.1, 0.4, 3.6, 2.05], [4.05, 2.15, 1.0, 1.0, 0.7], [-4.35, 2.55, 0.7, 0.7, 2.0], [2.75, 2.35, 0.7, 0.6, 0.7]]) solid(sx + q[0], sz + q[1], q[2], q[3], null, Y, Y + q[4]);
      crewSpots.push({ x: sx - 3.2, z: sz - 0.9, face: Math.PI / 2, job: "shopkeeper", id: "chandler", wealth: 0.4, outfit: 0x24415e, pose: "table" });
    }
    // -- yacht club terrace: a raised, usable deck left deliberately open --
    {
      const tx = QX - 8, tz = quayAt(0.7692), TW = 12, TD = 9, TT = QUAY_TOP + 0.4;
      if (!K) {
        const planks = [];
        for (let x = tx - TW / 2 + 0.6; x < tx + TW / 2; x += 1.1) planks.push(boxGeoAt(x, TT - 0.06, tz, 1.0, 0.12, TD));
        mergeAdd(planks, m(WOOD_A));
      } else {
        /* A CLUB TERRACE: a timber deck (140 mm boards, not 1 m slabs) on a
           skirted frame, a glass-panel balustrade on the three open sides
           (the quay side is where you step up), and tables under parasols. */
        const deckG = [K.put(K.boxM(TW, 0.12, TD, 1, true), tx, TT - 0.06, tz)];
        const skirt = [], rail = [], glassG = [], tables = [], chairs = [];
        for (const sg of [-1, 1]) {
          skirt.push(K.put(K.boxM(TW, TT - QUAY_TOP - 0.1, 0.06, 1), tx, (TT + QUAY_TOP) / 2 - 0.05, tz + sg * TD / 2));
          skirt.push(K.put(K.boxM(0.06, TT - QUAY_TOP - 0.1, TD, 1), tx + sg * TW / 2, (TT + QUAY_TOP) / 2 - 0.05, tz));
        }
        // balustrade: landward (-x) side and the two short ends
        const runs = [[tx - TW / 2, tz - TD / 2, tx - TW / 2, tz + TD / 2], [tx - TW / 2, tz - TD / 2, tx + TW / 2 - 1.6, tz - TD / 2], [tx - TW / 2, tz + TD / 2, tx + TW / 2 - 1.6, tz + TD / 2]];
        for (const r of runs) {
          rail.push(K.member(r[0], TT + 1.0, r[1], r[2], TT + 1.0, r[3], 0.06));
          const L = Math.hypot(r[2] - r[0], r[3] - r[1]), n = Math.max(1, Math.round(L / 1.5));
          for (let i = 0; i <= n; i++) {
            const px = r[0] + (r[2] - r[0]) * i / n, pz = r[1] + (r[3] - r[1]) * i / n;
            rail.push(K.member(px, TT, pz, px, TT + 1.0, pz, 0.068));      // (the glass between them is 5 cm)
          }
          if (CBZ.addBreakableGlass) {
            const dx = Math.abs(r[2] - r[0]), dz = Math.abs(r[3] - r[1]);
            CBZ.addBreakableGlass(root, {
              world: true, x: (r[0] + r[2]) / 2, y: TT + 0.5, z: (r[1] + r[3]) / 2,
              w: Math.max(0.05, dx), h: 0.85, d: Math.max(0.05, dz), solid: true, view: true, maxBayW: 2.2,
            });
          } else {
            glassG.push(K.member(r[0], TT + 0.5, r[1], r[2], TT + 0.5, r[3], 0.02, 0.85));
            solid((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, Math.max(0.1, Math.abs(r[2] - r[0])), Math.max(0.1, Math.abs(r[3] - r[1])), null, TT, TT + 1.05);
          }
        }
        // three tables with four chairs and a parasol each
        for (let i = 0; i < 3; i++) {
          const fx = tx - TW / 2 + 2.5 + i * 3.4, fz = tz + (i % 2 ? 1.6 : -1.4);
          tables.push([fx, TT, fz, i]);
          for (let c = 0; c < 4; c++) {
            const a = c * Math.PI / 2 + 0.3, cx2 = fx + Math.cos(a) * 0.72, cz2 = fz + Math.sin(a) * 0.72;
            chairs.push([cx2, TT, cz2, Math.atan2(fx - cx2, fz - cz2)]);
          }
          solid(fx, fz, 1.0, 1.0, null, TT, TT + 0.78);
        }
        K.apart([deckG, skirt, rail, glassG]);
        K.addMerged(root, deckG, K.deckMat(), {});
        K.addMerged(root, skirt, K.deckMat(0xb09a82), {});
        K.addMerged(root, rail, K.steelMat(0xc8ccd0), { cast: true });
        K.addMerged(root, glassG, K.glassMat(0.3), {});
        CBZ.propPool(root, "bistroTable", null, tables, { cast: true }); CBZ.propPool(root, "bistroChair", null, chairs, { cast: true }); CBZ.propPool(root, "parasol", { hex: 0xd8cfb8 }, tables, { cast: true });
      }
      plat(tx - TW / 2, tx + TW / 2, tz - TD / 2, tz + TD / 2, TT);
    }
    // -- travel-lift gantry straddling the lift well (the well itself is the
    //    hole left in the quay slab above — real open water, no platform) --
    {
      const wx0 = WELL_X0, wx1 = QW1;
      const legs = [], beams = [];
      for (const lx of [wx0 + 1.5, wx1 - 1.5]) for (const lz of [WELL_Z - 4.2, WELL_Z + 4.2]) {
        legs.push(boxGeoAt(lx, QUAY_TOP + 4.2, lz, 0.7, 8.4, 0.7));
        // SOLID: four 8.4 m steel legs standing on the quay you walk along.
        // `boxGeoAt`/`mergeAdd` are DRAW-ONLY in this file (the collider comes
        // from `solid()`), so the biggest machine on the waterfront was a
        // silhouette. Legs only — the beams are 8.7-9.2 m up, over your head.
        solid(lx, lz, 0.7, 0.7, null, QUAY_TOP, QUAY_TOP + 8.4);
      }
      for (const lz of [WELL_Z - 4.2, WELL_Z + 4.2]) beams.push(boxGeoAt((wx0 + wx1) / 2, QUAY_TOP + 8.7, lz, wx1 - wx0 - 1.4, 0.7, 0.8));
      beams.push(boxGeoAt((wx0 + wx1) / 2, QUAY_TOP + 9.2, WELL_Z, 1.4, 0.6, 9.2));
      // the machine a travel lift actually is: cross-braced side frames, a
      // wheel bogie with two tyres at the foot of every leg, hoist blocks on
      // the main beams and flat lifting straps, not 14 cm square rods
      const tyres = [], straps = [];
      for (const lx of [wx0 + 1.5, wx1 - 1.5]) for (const lz of [WELL_Z - 4.2, WELL_Z + 4.2]) {
        legs.push(boxGeoAt(lx, QUAY_TOP + 0.55, lz, 0.9, 0.35, 1.9));
        for (const tz2 of [-0.55, 0.55]) tyres.push(K ? K.put(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 14), lx, QUAY_TOP + 0.42, lz + tz2, 0, 0, Math.PI / 2) : boxGeoAt(lx, QUAY_TOP + 0.42, lz + tz2, 0.32, 0.84, 0.84));
      }
      if (K) for (const lz of [WELL_Z - 4.2, WELL_Z + 4.2]) {
        legs.push(K.member(wx0 + 1.5, QUAY_TOP + 1.2, lz, wx1 - 1.5, QUAY_TOP + 7.8, lz, 0.18));
        for (const sz of [WELL_Z - 2.0, WELL_Z + 2.0]) legs.push(K.put(new THREE.BoxGeometry(0.6, 0.5, 0.4), (wx0 + wx1) / 2, QUAY_TOP + 8.1, sz));
      }
      mergeAdd(legs, m(0x2f6d8f), root, true);
      mergeAdd(beams, m(0x2f6d8f), root, true);
      mergeAdd(tyres, m(0x16181b), root, true);
      const slings = [];
      for (const sz of [WELL_Z - 2.0, WELL_Z + 2.0]) {
        slings.push(boxGeoAt((wx0 + wx1) / 2 - 1.1, QUAY_TOP + 5.9, sz, 0.02, 4.4, 0.22));
        slings.push(boxGeoAt((wx0 + wx1) / 2 + 1.1, QUAY_TOP + 5.9, sz, 0.02, 4.4, 0.22));
      }
      mergeAdd(slings, m(0x2f55a0));
      // A GANTRY DOES NOT LIFT A BOAT BY ITSELF. The lift operator stands at
      // the head of the well where the controls are, watching the slings.
      crewSpots.push({ x: (wx0 + wx1) / 2 - 2.0, z: WELL_Z - 5.6, face: 0, job: "boat mechanic",
        id: "lift", wealth: 0.32, outfit: 0x3a78c9, pose: "foldarms" });
    }
    // -- the brokerage building: the dealer's showroom, glass to the water.
    //    boatyard.js registers its sales desk at deskX/deskZ (exposed below).
    // (clear of the travel lift: the solved layout puts the well 6 m from the
    // demo dock's line, and the showroom stood half over the open well with a
    // gantry leg through its floor; it is moved along the quay until its south
    // wall stands a walkway north of the gantry's legs)
    const SHOW_Z = Math.max(BZ + DEAL_Z + 4, WELL_Z + 12);
    const DESK = { x: QX - 6.5, z: SHOW_Z };
    /* THE SHOWROOM YOU CAN WALK INTO. It was a solid white box with its
       sales desk ENTOMBED inside the box's collider (the desk marker sat
       2.5 m inside a 13 x 11 m solid), a glass slab stuck on one face and a
       blank blue box for a sign. Now: rendered walls on three sides, full
       height glazing with mullions to the water and a door in it, a
       cantilevered roof with a lit soffit, a polished floor, the broker's
       desk (top, modesty panel, monitor, chair) facing the door, and the
       name on the fascia. Colliders are the walls, the glazing either side
       of the door, and the desk. */
    {
      const bx = QX - 9, bz = SHOW_Z, Y = QUAY_TOP;
      const BW = 13, BD = 11, BH = 5.4;
      const DOOR_Z = bz + 2.6, DOOR_W = 2.4;
      if (!K) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(13, 5.4, 11), m(0xf0f2f4));
        body.position.set(bx, Y + 2.7, bz); body.castShadow = true; body.receiveShadow = true; root.add(body);
        solid(bx, bz, 13, 11, body, 0, Y + 5.4);
        const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.9), m(WOOD_DK));
        desk.position.set(DESK.x, Y + 0.5, DESK.z); desk.castShadow = true; root.add(desk);
      } else {
        const wall = [], frame = [], glassG = [], floor = [], lit = [], desk = [], deskTop = [];
        const T = 0.25, xb = bx - BW / 2, xf = bx + BW / 2;
        wall.push(K.put(K.boxM(T, BH, BD, 1), xb + T / 2, Y + BH / 2, bz));
        /* A SHOWROOM IS GLASS ROUND THE CORNER, not a white box with one
           glazed face: each side wall is a rendered pier at the back (the
           office behind the floor) and floor-to-ceiling glass for the rest,
           the same mullion rhythm as the water face. From the yard and the
           quay it reads as the shop it is. Same draws (the kit merges). */
        // (a phone keeps the glass and leaves out the pier, the mullions and
        // the staff door: one pane where the plaster wall was, the same cost)
        const LITE = !!(CBZ.facadeLite && CBZ.facadeLite());
        const PIER = LITE ? 0 : 2.6;
        const useRealGlass = !!CBZ.addBreakableGlass;
        for (const sg of [-1, 1]) {
          const zf = bz + sg * (BD / 2 - T / 2);
          if (PIER > 0) wall.push(K.put(K.boxM(PIER, BH, T, 1), xb + PIER / 2, Y + BH / 2, zf));
          const g0 = xb + Math.max(PIER, T), g1 = xf - 0.1, GL = g1 - g0;
          if (useRealGlass) {
            CBZ.addBreakableGlass(root, {
              world: true, x: (g0 + g1) / 2, y: Y + (BH - 0.6) / 2 + 0.05, z: zf,
              w: GL, h: BH - 0.6, d: 0.06, solid: true, view: true, maxBayW: 2.2, maxBayH: 3.0,
            });
          } else {
            glassG.push(K.put(new THREE.BoxGeometry(GL, BH - 0.6, 0.05), (g0 + g1) / 2, Y + (BH - 0.6) / 2 + 0.05, zf));
          }
          if (LITE) continue;
          const nm = Math.max(1, Math.round(GL / 1.5));
          for (let i = 0; i <= nm; i++) frame.push(K.put(new THREE.BoxGeometry(0.08, BH - 0.5, 0.12), g0 + i * GL / nm, Y + (BH - 0.5) / 2, zf));
          frame.push(K.put(new THREE.BoxGeometry(GL, 0.12, 0.14), (g0 + g1) / 2, Y + 0.06, zf));
          frame.push(K.put(new THREE.BoxGeometry(GL, 0.1, 0.14), (g0 + g1) / 2, Y + BH - 0.5, zf));
        }
        // solid back wall onto the yard side of the quay (no fake glued staff door)
        solid(xb + T / 2, bz, T, BD, null, 0, Y + BH);
        if (useRealGlass) {
          if (PIER > 0) for (const sg of [-1, 1]) solid(xb + PIER / 2, bz + sg * (BD / 2 - T / 2), PIER, T, null, 0, Y + BH);
        } else {
          for (const sg of [-1, 1]) solid(bx, bz + sg * (BD / 2 - T / 2), BW, T, null, 0, Y + BH);
        }
        // the water face: glazing either side of the door, mullions every 1.5 m
        const segs = [[bz - BD / 2 + T, DOOR_Z - DOOR_W / 2], [DOOR_Z + DOOR_W / 2, bz + BD / 2 - T]];
        for (const sgm of segs) {
          const L = sgm[1] - sgm[0], cz = (sgm[0] + sgm[1]) / 2;
          if (useRealGlass) {
            CBZ.addBreakableGlass(root, {
              world: true, x: xf - 0.1, y: Y + (BH - 0.6) / 2 + 0.05, z: cz,
              w: 0.06, h: BH - 0.6, d: L, solid: true, view: true, maxBayW: 2.2, maxBayH: 3.0,
            });
          } else {
            glassG.push(K.put(new THREE.BoxGeometry(0.05, BH - 0.6, L), xf - 0.1, Y + (BH - 0.6) / 2 + 0.05, cz));
            solid(xf - 0.1, cz, 0.2, L, null, 0, Y + BH);
          }
          for (let z = sgm[0]; z <= sgm[1] + 0.01; z += Math.max(0.5, L / Math.max(1, Math.round(L / 1.5)))) frame.push(K.put(new THREE.BoxGeometry(0.12, BH - 0.5, 0.08), xf - 0.1, Y + (BH - 0.5) / 2, z));
        }
        frame.push(K.put(new THREE.BoxGeometry(0.14, 0.12, BD), xf - 0.1, Y + 0.06, bz));
        frame.push(K.put(new THREE.BoxGeometry(0.14, 0.14, DOOR_W + 0.2), xf - 0.1, Y + 2.4, DOOR_Z));
        if (useRealGlass) {
          CBZ.addBreakableGlass(root, {
            world: true, x: xf - 0.1, y: Y + 2.47 + (BH - 2.95) / 2, z: DOOR_Z,
            w: 0.06, h: BH - 2.95, d: DOOR_W, solid: true, view: true, maxBayW: 2.4, maxBayH: 3.0,
          });
        } else {
          glassG.push(K.put(new THREE.BoxGeometry(0.05, BH - 2.95, DOOR_W), xf - 0.1, Y + 2.47 + (BH - 2.95) / 2, DOOR_Z));   // transom
        }
        // roof: slab over the whole plan, cantilevered 1.8 m over the quay
        wall.push(K.put(K.boxM(BW + 1.8, 0.35, BD + 0.4, 1), bx + 0.9, Y + BH + 0.17, bz));
        frame.push(K.put(new THREE.BoxGeometry(0.2, 0.7, BD + 0.5), xf + 1.8, Y + BH + 0.1, bz));      // fascia
        for (let z = bz - BD / 2 + 1.5; z < bz + BD / 2 - 1; z += 2.4) {
          for (const x of [bx - 3.5, bx, bx + 3.5]) lit.push(K.put(new THREE.BoxGeometry(1.2, 0.03, 0.6), x, Y + BH - 0.02, z));
          lit.push(K.put(new THREE.BoxGeometry(0.4, 0.03, 0.4), xf + 0.9, Y + BH - 0.02, z));
        }
        // polished floor inside, just above the quay deck (the quay is the floor)
        floor.push(K.put(new THREE.BoxGeometry(BW - T - 0.2, 0.02, BD - 2 * T), bx + 0.1, Y + 0.012, bz));
        // the sales desk, facing the door
        const dx = DESK.x, dz = DESK.z;
        deskTop.push(K.put(new THREE.BoxGeometry(0.8, 0.05, 2.2), dx, Y + 0.76, dz));
        desk.push(K.put(new THREE.BoxGeometry(0.04, 0.6, 2.1), dx + 0.36, Y + 0.44, dz));
        for (const sg of [-1, 1]) desk.push(K.put(new THREE.BoxGeometry(0.72, 0.74, 0.05), dx, Y + 0.37, dz + sg * 1.05));
        desk.push(K.put(new THREE.BoxGeometry(0.05, 0.36, 0.56), dx - 0.2, Y + 1.0, dz - 0.4));
        desk.push(K.put(new THREE.BoxGeometry(0.2, 0.02, 0.2), dx - 0.2, Y + 0.795, dz - 0.4));
        lit.push(K.put(new THREE.BoxGeometry(0.01, 0.31, 0.5), dx - 0.23, Y + 1.0, dz - 0.4));
        desk.push(K.put(new THREE.BoxGeometry(0.46, 0.06, 0.46), dx - 0.75, Y + 0.48, dz));             // chair seat
        desk.push(K.put(new THREE.BoxGeometry(0.06, 0.5, 0.44), dx - 0.96, Y + 0.78, dz));              // back
        desk.push(K.put(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), dx - 0.75, Y + 0.24, dz));
        solid(dx, dz, 0.8, 2.2, null, 0, Y + 0.8);
        K.apart([wall, frame, glassG, floor, deskTop, desk, lit]);
        K.addMerged(root, wall, K.plasterMat(0xf2f0eb), { cast: true });
        K.addMerged(root, frame, cmat(0x30353b), { cast: true });
        K.addMerged(root, glassG, K.glassMat(0.35), {});
        K.addMerged(root, floor, cmat(0xd9d6cf), {});
        K.addMerged(root, deskTop, cmat(0x2c2a28), {});
        K.addMerged(root, desk, cmat(0x5a4a3a), {});
        K.addMerged(root, lit, K.glow(CBZ.mat(0xfff4dc, { emissive: 0xffecc8, ei: 0.45 }), 0.45, 1.0, root), {});
        if (CBZ.makeLabelSprite) {
          const s2 = CBZ.makeLabelSprite("YACHT SALES", { color: "#f4f6f8", board: "#123a5a" });
          if (s2) { s2.position.set(xf + 1.92, Y + BH + 0.1, bz); s2.rotation.y = Math.PI / 2; s2.scale.set(5.2, 0.62, 1); root.add(s2); }
        }
      }
    }

    // =====================================================================
    //  5) BREAKWATER ARMS + THE CHANNEL — walkable concrete caps hooking in
    //     to leave a 26m entrance. IALA REGION B:
    //     entering from seaward (heading WEST) starboard is the -z side, so
    //     RED goes on the SOUTH head and GREEN on the NORTH head, and the
    //     channel cans repeat the pair. "Red, right, returning."
    // =====================================================================
    const CAP_TOP = 1.6;
    // The arms start clear of the quay's z-ends and reach past the outer end of
    // the docks by one elbow before hooking in — solved off the dock spine, so
    // a longer basin never leaves its own pontoons outside its breakwater.
    const ARM_X0 = QX + 8, ARM_X1 = QX + MAIN_X0 + MAIN_LEN + 9;
    const armour = [];
    function breakwater(z, hookZ) {
      const x0 = ARM_X0, x1 = ARM_X1;
      const hz0 = Math.min(z, hookZ), hz1 = Math.max(z, hookZ);
      // One grounded concrete mole, not a thin cap floating where the deleted
      // cube-riprap used to hide the gap. Its collision is the exact visible
      // body and height, so the arm is solid without becoming an unseen wall.
      const bodyBottom = -1.4, bodyH = CAP_TOP - bodyBottom;
      const body = [];
      body.push(boxGeoAt((x0 + x1) / 2, bodyBottom + bodyH / 2, z, x1 - x0, bodyH, 2.2));
      body.push(boxGeoAt(x1, bodyBottom + bodyH / 2, (hz0 + hz1) / 2, 2.2, bodyH, hz1 - hz0));
      const bodyMesh = mergeAdd(K ? body.map(function (b) { return b; }) : body, K ? concDkMat : m(CONCRETE_DK));
      // ARMOUR STONE along both faces at the waterline (irregular quarried
      // rock, instanced; the cube rip-rap that used to hide the gap was
      // deleted for being cubes, not for being rock)
      if (K) {
        armour.push([x0, z, x1, z], [x1, hz0, x1, hz1]);
        // the stone is solid to a hull and a swimmer: a band each side of
        // each run, out to the far side of the outermost stone (laid 1.55-1.95 m
        // off the run, up to ~1.3 m across: the old 1.4-3.0 m band left their
        // outer halves hollow)
        for (const sg of [-1, 1]) {
          solid((x0 + x1) / 2, z + sg * 2.4, x1 - x0, 2.4, null, bodyBottom, SEA_Y + 0.8);
          solid(x1 + sg * 2.4, (hz0 + hz1) / 2, 2.4, hz1 - hz0, null, bodyBottom, SEA_Y + 0.8);
        }
      }
      solid((x0 + x1) / 2, z, x1 - x0, 2.2, bodyMesh, bodyBottom, CAP_TOP);
      solid(x1, (hz0 + hz1) / 2, 2.2, hz1 - hz0, bodyMesh, bodyBottom, CAP_TOP);
      plat(x0, x1, z - 1.1, z + 1.1, CAP_TOP);
      plat(x1 - 1.1, x1 + 1.1, hz0, hz1, CAP_TOP);
      // A CAP 1.6m above the water is not climbable from a swim (STEP_UP is
      // 0.45m), so the root of each arm gets five concrete steps down to the
      // waterline — you can get out of the sea onto the mole, which is what
      // makes the arms somewhere to go rather than scenery.
      const steps = [], stepSpots = [];
      const NSTEP = 5, RISE = 0.40;                       // each riser < STEP_UP (0.45)
      for (let s = 0; s < NSTEP; s++) {
        const top = SEA_Y + 0.38 + s * RISE;              // -0.10 .. 1.50, then the cap at 1.60
        const sx = x0 - 0.7 - (NSTEP - 1 - s) * 1.2;
        steps.push(boxGeoAt(sx, bodyBottom + (top - bodyBottom) / 2, z, 1.2, top - bodyBottom, 2.0));
        stepSpots.push({ x: sx, top: top });
        plat(sx - 0.6, sx + 0.6, z - 1.0, z + 1.0, top);
      }
      const stepMesh = mergeAdd(steps, K ? concDkMat : m(CONCRETE_DK));
      for (const s of stepSpots) solid(s.x, z, 1.2, 2.0, stepMesh, bodyBottom, s.top);
      return { x1: x1, hookZ: hookZ };
    }
    const southArm = L.arms ? breakwater(BZ + L.armS, BZ + L.hookS) : null;
    const northArm = L.arms ? breakwater(BZ + L.armN, BZ + L.hookN) : null;
    if (K && armour.length && CBZ.surfaceMaps) {
      const pts = [];
      for (const r of armour) {
        const Lr = Math.hypot(r[2] - r[0], r[3] - r[1]), ux = (r[2] - r[0]) / Lr, uz = (r[3] - r[1]) / Lr;
        for (let t = 0.6; t < Lr; t += 1.25) for (const sg of [-1, 1]) {
          const h = CBZ.hash01(r[0] + t, r[1] + sg, 991);
          const x = r[0] + ux * t + (-uz) * sg * (1.55 + h * 0.4), z2 = r[1] + uz * t + ux * sg * (1.55 + h * 0.4);
          if (!waterAt(x, z2)) continue;
          pts.push([x, SEA_Y + 0.05 + h * 0.35, z2, h]);
        }
      }
      if (pts.length) {
        const rg = new THREE.DodecahedronGeometry(0.85, 0);
        const pa = rg.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const k = 0.78 + CBZ.hash01(Math.round(pa.getX(i) * 50), Math.round(pa.getZ(i) * 50) + Math.round(pa.getY(i) * 50) * 7, 992) * 0.4;
          pa.setXYZ(i, pa.getX(i) * k, pa.getY(i) * k * 0.8, pa.getZ(i) * k);
        }
        rg.computeVertexNormals();
        const rm = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95, metalness: 0, envMap: CBZ.ENV || null });
        if (CBZ.surfaceApply) CBZ.surfaceApply(rm, "rock", { repeat: 1.2, roughness: 0.95, metalness: 0 });
        const im = new THREE.InstancedMesh(rg, rm, pts.length);
        const d0 = new THREE.Object3D();
        for (let i = 0; i < pts.length; i++) {
          const q = pts[i];
          d0.position.set(q[0], q[1], q[2]);
          d0.rotation.set(q[3] * 2.1, q[3] * 5.3, q[3] * 1.7);
          const sc = 0.8 + q[3] * 0.55; d0.scale.set(sc, sc * (0.8 + q[3] * 0.3), sc * 1.1);
          d0.updateMatrix(); im.setMatrixAt(i, d0.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = true; im.receiveShadow = true;
        root.add(im);
        // each stone is solid as drawn and its top is somewhere to haul out
        // of the water onto (the bands above only reach the waterline)
        if (CBZ.meshCollider && CBZ.meshCollider.walkTops) {
          const recs = CBZ.meshCollider.fromMesh(im, { ref: null, noCam: true, tag: "marina-armour" });
          CBZ.meshCollider.add(recs);
          CBZ.meshCollider.walkTops(recs);
        }
      }
    }

    // head lights + channel buoys (IALA Region B)
    /* A HARBOUR LIGHT: a tapered tower painted in its IALA colour with a
       white band, a gallery with a rail, and a small lantern (glass, cap,
       vent) whose lamp shows its colour at night. It was a white cylinder
       with a glowing ball sat on top at full strength all day. */
    function navHead(x, z, color, top) {
      const y = top == null ? CAP_TOP : top;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 3.4, 12), m(color));
      col.position.set(x, y + 1.7, z); col.castShadow = true; root.add(col);
      solid(x, z, 1.4, 1.4, col, 0, y + 3.4);
      if (!K) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6),
          new THREE.MeshLambertMaterial({ color: color, emissive: color, emissiveIntensity: 0.9 }));
        lamp.position.set(x, y + 3.7, z); root.add(lamp);
        return;
      }
      const wht = [], drk = [];
      wht.push(K.put(new THREE.CylinderGeometry(0.586, 0.621, 0.6, 12, 1, true), x, y + 1.9, z));          // (1.5 cm outside the tower all the way up: it tapers as the tower does)
      wht.push(K.put(new THREE.CylinderGeometry(0.85, 0.85, 0.08, 14), x, y + 3.44, z));          // gallery
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2;
        drk.push(K.put(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 4), x + Math.cos(a) * 0.8, y + 3.78, z + Math.sin(a) * 0.8));
      }
      drk.push(K.put(new THREE.TorusGeometry(0.8, 0.02, 4, 20), x, y + 4.08, z, 0, Math.PI / 2));
      drk.push(K.put(new THREE.CylinderGeometry(0.26, 0.28, 0.1, 10), x, y + 3.53, z));
      drk.push(K.put(new THREE.ConeGeometry(0.34, 0.3, 10), x, y + 4.33, z));                    // lantern cap
      drk.push(K.put(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6), x, y + 4.6, z));
      K.apart([wht, drk]);
      K.addMerged(root, wht, cmat(0xeef0f2), { cast: true });
      K.addMerged(root, drk, cmat(0x2c3035), { cast: true });
      const lm = K.glow(CBZ.mat(color, { emissive: color, ei: 0.15 }), 0.15, 1.3, root);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.55, 10), lm);
      lamp.position.set(x, y + 3.86, z); root.add(lamp);
    }
    // RED to STARBOARD entering from seaward => the SOUTH head is red.
    // With no arms there are no arm HEADS either, and a harbour with no lights
    // at all is worse than one with them in the second-best place: the pair
    // moves onto the two ends of the quay, which is what marks the limits of a
    // marina lying alongside a channel rather than behind a mole.
    if (L.arms) {
      navHead(southArm.x1, southArm.hookZ, 0xd42f2f);
      navHead(northArm.x1, northArm.hookZ, 0x2fbd57);
    } else {
      navHead(QW1 - 1.2, QS0 + 2.0, 0xd42f2f, QUAY_TOP);
      navHead(QW1 - 1.2, QZ1 - 2.0, 0x2fbd57, QUAY_TOP);
    }
    {
      const cans = [];
      if (L.arms) {
        // the approach channel runs seaward from the harbour mouth, so the cans
        // start outside the arm elbow rather than at a typed x.
        for (let i = 0; i < 3; i++) {
          const bx = ARM_X1 + 12 + i * 26;
          // red CAN to starboard (south side of the channel), green to port
          cans.push({ x: bx, z: BZ + L.hookS + 1 - i * 2, c: 0xd42f2f, can: true });
          cans.push({ x: bx, z: BZ + L.hookN - 1 + i * 2, c: 0x2fbd57, can: false });
        }
      } else {
        // NO MOLE, SO THE MARKS ARE THE FAIRWAY'S. A line of cans down the
        // outboard edge of the dock heads is what keeps a boat running the
        // channel off the ends of five finger docks — the job the arms would
        // otherwise have done by being solid. Each still validates its own
        // water, so a can that would land on the far bank simply is not laid.
        const fx = QX + MAIN_X0 + MAIN_LEN + 7;
        const z0 = BZ + L.dockZ[0] - 18, z1 = BZ + L.dockZ[L.dockZ.length - 1] + 18;
        const n = Math.max(2, Math.round((z1 - z0) / 34));
        for (let i = 0; i <= n; i++) {
          const bz = z0 + (z1 - z0) * (i / n);
          cans.push({ x: fx, z: bz, c: (i % 2) ? 0x2fbd57 : 0xd42f2f, can: !(i % 2) });
        }
      }
      for (const b of cans) {
        if (!waterAt(b.x, b.z)) continue;
        const buoy = new THREE.Group();
        buoy.position.set(b.x, SEA_Y, b.z);
        const mark = new THREE.Mesh(CBZ.propModel("channelBuoy", { can: b.can, n: b.can ? 2 : 1 }), CBZ.propMaterial());
        mark.castShadow = true; buoy.add(mark);
        root.add(buoy);
        // buoys ride the swell like anything else afloat
        if (CBZ.waterFloat) {
          try { const h = CBZ.waterFloat(buoy, { len: 1.4, beam: 1.4, buoy: 1, tilt: 0.5, kind: "buoy" }); if (h && h.release) floatHandles.push(h); } catch (e) {}
        }
      }
    }

    // =====================================================================
    //  6) PILES + MOORING LINES around the basin mouth (the working read)
    // =====================================================================
    {
      const piles = [];
      for (let i = 0; i < L.pileN; i++) {
        const px = QX + 12 + i * 8;
        const pz = BZ + (i % 2 ? L.pileZN : L.pileZS);
        if (!waterAt(px, pz) || occupied.some(a => px - QX > a.x0 - 0.5 && px - QX < a.x1 + 0.5 &&
          pz - BZ > a.z0 - 0.5 && pz - BZ < a.z1 + 0.5)) continue;
        // a driven timber pile is ROUND, with a pale weathered cap
        if (K) {
          piles.push(K.put(K.uvScale(new THREE.CylinderGeometry(0.19, 0.22, 5.2, 10), 1.3, 5.2), px, SEA_Y + 1.4, pz, CBZ.hash01(px, pz, 831) * 0.3));
        } else piles.push(boxGeoAt(px, SEA_Y + 1.4, pz, 0.42, 5.2, 0.42, CBZ.hash01(px, pz, 831) * 0.3));
        // a mooring pile is a driven timber, and a boat that motors THROUGH the
        // piles marking its own channel mouth is the whole reason they read as
        // paint. Full-height (they stand from the seabed up), 0.42 square.
        solid(px, pz, 0.42, 0.42, null);
      }
      mergeAdd(piles, K ? K.woodMat(0x7a6446) : m(WOOD_DK), root, true);
    }

    site = {
      QX: QX, BZ: BZ, quay: { x0: QW0, x1: QW1, z0: QS0, z1: QZ1, top: QUAY_TOP },
      desk: DESK, well: { x: QX - 6, z: WELL_Z },
      yard: YARD, office: HARBOUR_MASTER,
      fuel: { x: QX + FUEL_X, z: BZ + FUEL_Z },
      med: { z: MEDZ }, root: root, group: pontoonGrp,
      decks: decks, localPlats: localPlats,
      layout: L, arms: { x0: ARM_X0, x1: ARM_X1, s: BZ + L.armS, n: BZ + L.armN },
    };

    /* THE CAR PARK AND THE WAY IN. A marina of a hundred berths stood on a
       quay that no road reached: the shore road ran past 40 m away and
       between them was rough grass and sand, so an owner had nowhere to
       leave a car and no lane to drive in by. A marina's landside is a car
       park behind the quay with a lane off the road. It is laid in the strip
       between the nearest road west of the quay and the quay's own edge,
       over the stretch of that strip that is dry the whole way across, as a
       single double-loaded aisle running along the shore, entered from the
       road at its middle. Merged: the slab, the bay lines, the kerbs. */
    site.carPark = null;
    (function marinaCarPark() {
      const BGU = THREE.BufferGeometryUtils;
      if (!BGU || !BGU.mergeBufferGeometries) return;
      const BAY_W = 2.6, BAY_L = 5.4, AISLE = 7, MOD = 2 * BAY_L + AISLE;
      let best = null;
      for (const r of (city.roads || [])) {
        if (!r || !r.vertical || !(r.len > 40)) continue;
        const e = r.x + (r.w || 14) / 2;
        if (e > QW0 - MOD - 4 || e < QW0 - 90) continue;
        if (r.z - r.len / 2 > QZ1 - 30 || r.z + r.len / 2 < QS0 + 30) continue;
        if (!best || e > best.e) best = { r: r, e: e };
      }
      if (!best) return;
      const x0 = best.e + 3, x1 = QW0 - 1.5;
      if (x1 - x0 < MOD + 2) return;
      // the bays sit against the quay side of the strip; the aisle runs N-S
      const xa = x1 - MOD;
      const rz0 = Math.max(QS0, best.r.z - best.r.len / 2), rz1 = Math.min(QZ1, best.r.z + best.r.len / 2);
      let runA = null, cur = null;
      for (let z = rz0; z <= rz1; z += 3) {
        const dry = !waterAt(x0 + 1, z) && !waterAt(xa + 2, z) && !waterAt(x1 - 6, z) && !waterAt((x0 + x1) / 2, z);
        if (dry) { if (!cur) cur = { z0: z, z1: z }; else cur.z1 = z; }
        else if (cur) { if (!runA || cur.z1 - cur.z0 > runA.z1 - runA.z0) runA = cur; cur = null; }
      }
      if (cur && (!runA || cur.z1 - cur.z0 > runA.z1 - runA.z0)) runA = cur;
      if (!runA || runA.z1 - runA.z0 < 30) return;
      const z0 = runA.z0 + 4, z1 = Math.min(runA.z1 - 4, z0 + 120);
      const n = Math.floor((z1 - z0) / BAY_W);
      if (n < 8) return;
      const zc = (z0 + z1) / 2, len = n * BAY_W;
      const zs = zc - len / 2;
      const slab = [], line = [], kerb = [];
      const Y = 0.06;
      // the slab: the two bay rows and the aisle, and the throat to the road
      if (CBZ.registerDrawnGround) CBZ.registerDrawnGround([{ x0: xa, x1: xa + MOD, z0: zc - len / 2 - 3, z1: zc + len / 2 + 3, y: Y }, { x0: Math.min(best.e, xa), x1: Math.max(best.e, xa), z0: zc - AISLE / 2 - 1, z1: zc + AISLE / 2 + 1, y: Y }], { name: "marina car park" });
      slab.push(new THREE.PlaneGeometry(MOD, len + 6).rotateX(-Math.PI / 2).translate(xa + MOD / 2, Y, zc));
      slab.push(new THREE.PlaneGeometry(xa - best.e, AISLE + 2).rotateX(-Math.PI / 2).translate((best.e + xa) / 2, Y, zc));
      for (let k = 0; k <= n; k++) {
        const z = zs + k * BAY_W;
        line.push(new THREE.BoxGeometry(BAY_L - 0.3, 0.015, 0.12).translate(xa + BAY_L / 2, Y + 0.0225, z));
        line.push(new THREE.BoxGeometry(BAY_L - 0.3, 0.015, 0.12).translate(xa + MOD - BAY_L / 2, Y + 0.0225, z));
      }
      // kerbs: the quay side, the two ends, and the road side either side of the throat
      const kb = (cx, cz, sx, sz) => kerb.push(new THREE.BoxGeometry(sx, 0.15, sz).translate(cx, 0.075, cz));
      kb(x1 + 0.15, zc, 0.3, len + 6);
      kb(xa + MOD / 2, zc - len / 2 - 3, MOD, 0.3);
      kb(xa + MOD / 2, zc + len / 2 + 3, MOD, 0.3);
      kb(xa - 0.15, (zc - len / 2 - 3 + zc - AISLE / 2 - 1) / 2, 0.3, len / 2 + 3 - AISLE / 2 - 1);
      kb(xa - 0.15, (zc + len / 2 + 3 + zc + AISLE / 2 + 1) / 2, 0.3, len / 2 + 3 - AISLE / 2 - 1);
      const add = (geos, mt, noCast) => {
        const mesh = new THREE.Mesh(BGU.mergeBufferGeometries(geos), mt);
        mesh.receiveShadow = true; mesh.castShadow = !noCast; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
        mesh.name = "marina-car-park"; root.add(mesh);
        for (const g of geos) g.dispose();
      };
      const lm = CBZ.mat || cmat;
      const lineMat = lm(0xe4e4e0).clone();
      lineMat.polygonOffset = true; lineMat.polygonOffsetFactor = -1; lineMat.polygonOffsetUnits = -4;
      add(slab, lm(0x3e4146), true);
      add(line, lineMat, true);
      add(kerb, lm(0xb6b2a8));
      const slots = [];
      for (let k = 0; k < n; k++) {
        const z = zs + (k + 0.5) * BAY_W;
        slots.push({ x: xa + BAY_L / 2, z: z, heading: Math.PI / 2 });
        slots.push({ x: xa + MOD - BAY_L / 2, z: z, heading: -Math.PI / 2 });
      }
      site.carPark = { x0: best.e, x1: x1, z0: zc - len / 2 - 3, z1: zc + len / 2 + 3, bays: slots.length, slots: slots, roadX: best.r.x };
    })();

    /* THE PUBLIC SLIPWAY. A hundred berths and no way to put a trailered
       boat in the water. A marina's public slipway is a concrete ramp at
       about 1 in 8 off a hard standing beside the road: here, off the nearest
       street north of the basin, on the stretch of shore where the land
       between the street and the water is deep enough for an apron and the
       water off it is open (clear of the basin's breakwater arm). The apron
       holds long bays for a car and its trailer; the ramp runs from the
       apron down under the water between two low walls, grooved across for
       grip; a timber jetty on piles beside it holds a boat while its car is
       parked; a sign at the street. Found from the coast as built (this
       builder runs after the coastline), so a moved shore moves it. */
    site.slipway = null;
    if (CBZ._marinaSlipCarve && CBZ.removeCarving) { CBZ.removeCarving(CBZ._marinaSlipCarve); CBZ._marinaSlipCarve = null; }
    (function marinaSlipway() {
      const BGU = THREE.BufferGeometryUtils;
      if (!BGU || !BGU.mergeBufferGeometries) return;
      let best = null;
      const scan = site.slipwayScan = { roads: 0, tried: 0, shore: 0 };
      for (const r of (city.roads || [])) {
        if (!r || r.vertical || !(r.len > 40)) continue;
        const edge = r.z + (r.w || 14) / 2;                      // the street's shore-side edge
        if (edge > QZ0 || edge < QZ0 - 120) continue;
        scan.roads++;
        const xa = Math.max(r.x - r.len / 2 + 6, QX - 60), xb = Math.min(r.x + r.len / 2 - 6, QX + 260);
        for (let x = xa; x <= xb; x += 3) {
          let zs = null;
          scan.tried++;
          for (let z = edge + 2; z < edge + 60; z += 1) if (waterAt(x, z)) { zs = z; break; }
          if (zs == null || zs - edge < 12) continue;
          scan.shore++;
          // land under the apron (its corners may stand a little over a slanting shore)
          let ok = true;
          for (let z = edge + 2; z < zs - 1.5 && ok; z += 2) for (const dx of (z < zs - 6 ? [-11, -5, 0, 5, 11] : [-4, 0, 4])) if (waterAt(x + dx, z)) ok = false;
          for (let z = zs + 1; z < zs + 20 && ok; z += 2) for (const dx of [-4, 0, 4, 7]) if (!waterAt(x + dx, z)) ok = false;
          if (ok && site.arms && x + 9 > site.arms.x0 - 4 && x - 9 < site.arms.x1 + 4 && site.arms.n > zs && site.arms.n < zs + 26) ok = false;
          if (!ok) continue;
          const score = -Math.abs(zs - edge - 22) - Math.abs(x - QX) * 0.04;
          if (!best || score > best.score) best = { r: r, edge: edge, x: x, zs: zs, score: score };
        }
      }
      if (!best) return;
      const xr = best.x, e0 = best.edge, zs = best.zs, Y = 0.07, SLOPE = 1 / 8;
      // the ramp falls from where the apron ends (it used to start falling
      // 1.5 m under the apron, so the walk surface ran up to 19 cm below the
      // drawn concrete at the head)
      // (and not before the water: the country's plate is drawn to 1.5 m beyond its edge, and grass lay over the ramp's first metres)
      const rz0 = zs + 1, rz1 = zs + 18, yAt = function (z) { return z <= rz0 ? Y : Y - (z - rz0) * SLOPE; };
      const yToe = yAt(rz1), RW = 7;
      const conc = [], line = [], groove = [], timber = [], pile = [], post = [];
      const P = function (w, d, x, z, y) { return new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z); };
      // the apron, from the street's kerb to the head of the ramp
      conc.push(P(26, zs - 1.5 - e0, xr, (e0 + zs - 1.5) / 2, Y), P(RW, rz0 - zs + 1.5, xr, (rz0 + zs - 1.5) / 2, Y));
      if (CBZ.registerDrawnGround) CBZ.registerDrawnGround([{ x0: xr - 13, x1: xr + 13, z0: e0, z1: zs - 1.5, y: Y }], { name: "slipway apron" });
      // the ramp: its sloping deck, the side walls following it down, and the faces under them
      {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute([xr - RW / 2, Y, zs - 1.5, xr + RW / 2, Y, zs - 1.5, xr + RW / 2, yToe, rz1, xr - RW / 2, yToe, rz1], 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals();
        conc.push(g);
        for (let z = rz0 + 0.3; z < rz1 - 0.2; z += 0.6) groove.push(new THREE.BoxGeometry(RW - 0.3, 0.03, 0.09).translate(xr, yAt(z) + 0.012, z));
        for (const sx of [-1, 1]) {
          const x = xr + sx * (RW / 2 + 0.25);
          const w = new THREE.BoxGeometry(0.5, 0.45, rz1 - rz0);
          w.rotateX(Math.atan(SLOPE)); w.translate(x, (Y + yToe) / 2 + 0.2, (rz0 + rz1) / 2);
          conc.push(w);
          conc.push(new THREE.BoxGeometry(0.5, Y + 3.625, rz0 - (zs - 1.5)).translate(x, (Y + 0.425 - 3.2) / 2, (rz0 + zs - 1.5) / 2));       // (level at the head, and down to the bed)
          const f = new THREE.BufferGeometry();
          f.setAttribute("position", new THREE.Float32BufferAttribute([x + sx * 0.25, Y, rz0, x + sx * 0.25, yToe, rz1, x + sx * 0.25, -3.2, rz1, x + sx * 0.25, -3.2, rz0], 3));
          f.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
          f.setIndex(sx > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]); f.computeVertexNormals();
          conc.push(f);
        }
        // the toe's end face
        conc.push(new THREE.BoxGeometry(RW + 1, yToe + 3.2, 0.3).translate(xr, (yToe - 3.2) / 2, rz1 + 0.15));
      }
      // the bays: two car-and-trailer bays (3.6 x 13 m) either side of the ramp's approach
      const bays = [];
      for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) {
        const bx = xr + sx * (5.3 + 1.8 + k * 3.6);
        bays.push({ x: bx, z: e0 + 1 + 6.5 });
        for (const lx of [bx - 1.8, bx + 1.8]) line.push(new THREE.BoxGeometry(0.12, 0.015, 13).translate(lx, Y + 0.0225, e0 + 1 + 6.5));
      }
      line.push(new THREE.BoxGeometry(RW, 0.015, 0.3).translate(xr, Y + 0.0225, rz0));                 // the head of the ramp
      // the jetty on piles beside the ramp, out over the water
      const jx = xr + RW / 2 + 2.2, jz0 = zs - 1.5, jz1 = zs + 17, JY = 0.45;
      timber.push(new THREE.BoxGeometry(2.0, 0.16, jz1 - jz0 - 0.04).translate(jx, JY - 0.095, (jz0 + jz1) / 2));
      for (let z = jz0 + 0.12; z < jz1; z += 0.3) timber.push(new THREE.BoxGeometry(2.2, 0.02, 0.22).translate(jx, JY + 0.01, z));
      for (let z = jz0 + 1; z <= jz1 + 0.01; z += 3) for (const sx of [-1, 1]) {
        pile.push(new THREE.CylinderGeometry(0.14, 0.14, 3.8, 8).translate(jx + sx * 1.05, JY - 2.0, z));
        // a driven pile is solid to anything in the water under the jetty
        solid(jx + sx * 1.05, z, 0.3, 0.3, null, JY - 3.9, JY - 0.1);
      }
      for (const z of [jz0 + 6, jz0 + 12, jz1 - 1]) post.push(new THREE.CylinderGeometry(0.07, 0.09, 0.3, 8).translate(jx + 0.85, JY + 0.15, z));   // cleats
      // the sign at the street
      const sxp = xr - 9, szp = e0 + 0.8;
      for (const dx of [-0.9, 0.9]) post.push(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(sxp + dx, 1.2, szp));
      const add = function (geos, mt, name) {
        if (!geos.length) return null;
        const mesh = new THREE.Mesh(BGU.mergeBufferGeometries(geos), mt);
        mesh.receiveShadow = true; mesh.castShadow = name !== "groove" && name !== "line"; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
        mesh.name = "marina-slipway"; root.add(mesh);
        for (const g of geos) g.dispose();
        return mesh;
      };
      const lm = CBZ.mat || cmat;
      const slipLineMat = lm(0xe4e4e0).clone();
      slipLineMat.polygonOffset = true; slipLineMat.polygonOffsetFactor = -1; slipLineMat.polygonOffsetUnits = -4;
      add(conc, lm(0x6e6b64));
      add(line, slipLineMat, "line");
      add(groove, lm(0x45433f), "groove");
      add(timber, lm(0x6b4a2e));
      add(pile, lm(0x3f3428));
      add(post, lm(0x7d8186));
      // the board: white on blue, PUBLIC SLIPWAY
      {
        const cv = document.createElement("canvas"); cv.width = 256; cv.height = 96;
        const c2 = cv.getContext("2d");
        if (c2) {
          c2.fillStyle = "#1d4f8a"; c2.fillRect(0, 0, 256, 96);
          c2.strokeStyle = "#f2f2ee"; c2.lineWidth = 5; c2.strokeRect(6, 6, 244, 84);
          c2.fillStyle = "#f2f2ee"; c2.font = "bold 30px sans-serif"; c2.textAlign = "center";
          c2.fillText("PUBLIC", 128, 42); c2.fillText("SLIPWAY", 128, 76);
          const tex = new THREE.CanvasTexture(cv);
          tex.colorSpace = THREE.SRGBColorSpace;
          const board = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.75, 0.05), [lm(0x1d4f8a), lm(0x1d4f8a), lm(0x1d4f8a), lm(0x1d4f8a), new THREE.MeshLambertMaterial({ map: tex }), lm(0x1d4f8a)]);
          board.position.set(sxp, 2.05, szp); board.rotation.y = Math.PI;      // faces the street
          board.matrixAutoUpdate = false; board.updateMatrix(); board.name = "marina-slipway-sign";
          root.add(board);
        }
      }
      // walkable: the jetty's deck (the apron is on the ground), the ramp's walls solid
      const plats = (CBZ.platforms = CBZ.platforms || []);
      for (let z = jz0; z < jz1; z += 3) plats.push({ minX: jx - 1.1, maxX: jx + 1.1, minZ: z, maxZ: Math.min(jz1, z + 3), top: JY });
      // ...and the ramp's own deck: one true slope, exactly the drawn quad
      // (where the beach under it falls away faster than the ramp, the ramp
      // still holds you)
      plats.push({ minX: xr - RW / 2, maxX: xr + RW / 2, minZ: zs - 1.5, maxZ: rz0, top: Y });
      plats.push({ minX: xr - RW / 2, maxX: xr + RW / 2, minZ: rz0, maxZ: rz1, top: Y, ramp: { z0: rz0, z1: rz1, y0: Y, y1: yToe } });
      // the side walls, solid as drawn: level at the head, then FALLING WITH
      // THE RAMP all the way to its toe (they used to stop 4 m into the water,
      // and a swimmer passed through the 14 m of wall under the surface)
      if (CBZ.colliders) for (const sx of [-1, 1]) {
        const wx0 = xr + sx * (RW / 2 + 0.25) - 0.25, wx1 = xr + sx * (RW / 2 + 0.25) + 0.25;
        CBZ.colliders.push({ minX: wx0, maxX: wx1, minZ: zs - 1.5, maxZ: rz0, y0: -3.2, y1: Y + 0.45, noCam: true });
        for (let z = rz0; z < rz1 - 1e-6; z += 1.5) {
          CBZ.colliders.push({ minX: wx0, maxX: wx1, minZ: z, maxZ: Math.min(rz1, z + 1.5), y0: -3.2, y1: yAt(z) + 0.45, noCam: true });
        }
      }
      // THE FLOOR FOLLOWS THE RAMP DOWN (systems/solidground.js): a box open to the
      // sky over the ramp whose floor is the ramp's own slope, so a body or a
      // car walks or rolls down it into the water instead of standing on the beach
      if (CBZ.addCarving) {
        site.slipwayCarve = CBZ._marinaSlipCarve = CBZ.addCarving({ kind: "box", cx: xr, cz: (rz0 + rz1) / 2, hw: RW / 2, hd: (rz1 - rz0) / 2, yaw: 0, y0: yToe - 0.5, y1: 40, open: true, dry: false,
          mode: "city", floorFn: function (x, z) { return yAt(z); } });
      }
      // the bays fill with the shared car park filler
      if (CBZ.carParks) CBZ.carParks.register({ id: "marina:slipway", stalls: bays.map(function (b) { return { x: b.x, z: b.z - 3.2, h: 0 }; }), door: { x: xr, z: e0 } });
      site.slipway = { x: xr, z0: e0, zs: zs, ramp: [rz0, rz1], toeY: +yToe.toFixed(2), jetty: { x: jx, z0: jz0, z1: jz1, y: JY }, road: best.r.name || null };
    })();

    // =====================================================================
    //  7) FLOATING: hand the pontoon decks to WP-1's moving-platform
    //     primitive if it exists, else fall back to STATIC platform records
    //     at the mean waterline (exactly the old inline value). Degrade-safe:
    //     adopting the block can never break walking on the dock.
    // =====================================================================
    if (C.MARINA_FLOAT !== false && CBZ.movingPlatform) {
      // Submerged/bumper walls below the deck top stop boats and swimmers from
      // phasing through floating wooden pontoons while letting pedestrians walk
      // seamlessly over the deck top (feetY >= d.top > y1).
      const pontoonWalls = decks.map(function (d) {
        return { x: d.x, z: d.z, w: d.w, d: d.d, y0: -1.4, y1: d.top - 0.14 };
      });
      try { pontoonRig = CBZ.movingPlatform(pontoonGrp, { decks: decks, walls: pontoonWalls, riders: true, yaw: false, camYaw: false }); } catch (e) { pontoonRig = null; }
    }
    if (!pontoonRig) { for (const p of localPlats) { CBZ.platforms.push(p); staticPlats.push(p); } }

    // =====================================================================
    //  8) LIFE — dockhands and liveaboards. REUSED spawner: npcLife's
    //     definePopulation (the same path island_airport/biome_desert use).
    //     No new NPC update loop is created by this file.
    // =====================================================================
    (function populate() {
      const NL = CBZ.npcLife;
      const at = [];
      function person(profile, x, z, opts, role) { at.push({ profile: profile, x: x, z: z, opts: opts || {}, role: role }); }
      // On the quay, tied to the buildings they belong to — a harbourmaster
      // standing where his office USED to be is the same bug as a lot pad
      // drawn where the block used to be.
      const HM = HARBOUR_MASTER, CLUB = quayAt(0.7692);
      person("groundCrew", QX - 4, quayAt(0.577), { kind: "worker", archetype: "laborer", job: "dockhand", outfit: 0xf0a020, wealth: 0.3, aggr: 0.12 }, "dockhand");
      person("groundCrew", QX - 3, quayAt(0.404), { kind: "worker", archetype: "laborer", job: "dockhand", outfit: 0xf0a020, wealth: 0.3, aggr: 0.12 }, "dockhand");
      person("groundCrew", QX - 13, WELL_Z + 2, { kind: "worker", archetype: "laborer", job: "yard hand", outfit: 0x3a78c9, wealth: 0.28, aggr: 0.14 }, "yard");
      person("cityResident", HM.x + 1, HM.z - 2, { kind: "civilian", archetype: "resident", job: "harbourmaster", wealth: 0.55, aggr: 0.08 }, "harbourmaster");
      person("cityResident", QX - 8, CLUB, { kind: "civilian", archetype: "resident", job: "club member", wealth: 0.9, aggr: 0.05 }, "club");
      person("cityResident", QX - 7, CLUB + 2, { kind: "civilian", archetype: "resident", job: "club member", wealth: 0.88, aggr: 0.05 }, "club");
      // liveaboards live ON the docks, so they follow the dock field
      person("cityResident", QX + 6, BZ + L.dockZ[0] - 3, { kind: "civilian", archetype: "resident", job: "liveaboard", wealth: 0.42, aggr: 0.1 }, "liveaboard");
      person("cityResident", QX + 22, BZ + L.dockZ[L.dockZ.length - 1] + 2, { kind: "civilian", archetype: "resident", job: "liveaboard", wealth: 0.44, aggr: 0.1 }, "liveaboard");
      person("cityResident", QX - 6.5, DESK.z + 2, { kind: "civilian", archetype: "resident", job: "yacht broker", wealth: 0.95, aggr: 0.04 }, "broker");

      if (NL && NL.definePopulation) {
        NL.definePopulation("marina-authored", {
          root: root,
          entries: at.map(function (p) {
            return {
              profile: p.profile, placement: { x: p.x, z: p.z, rng: rng }, overrides: p.opts,
              configure: function (a) { a._marinaRole = p.role; },
            };
          }),
        });
      } else if (CBZ.cityMakePed) {
        for (const p of at) {
          const a = CBZ.cityMakePed(p.x, p.z, rng, p.opts);
          if (!a || !a.group) continue;
          root.add(a.group);
          if (CBZ.cityPeds && CBZ.cityPeds.indexOf(a) < 0) CBZ.cityPeds.push(a);
          a._marinaRole = p.role;
        }
      }
    })();

    // A work anchor so the city's existing job brain routes dockhands here —
    // reuse, not a new schedule system.
    //
    // IT WAS DEAD. `kind: "work"` matched NO job in aigoals.js's CITY_JOBS, and
    // an anchor kind nothing routes to is a stat fiction with coordinates: the
    // marina's own dockhands, yard hands and harbourmaster had a label and
    // nowhere to go. The kind is now "marina", which is what citystaff.js's
    // TRADES table registers every waterfront trade against, and `role` names
    // the trade the way every other biome anchor in the game does.
    if (CBZ.registerWorkAnchor) {
      try {
        CBZ.registerWorkAnchor({
          biome: "coast", kind: "marina", role: "dockhand",
          // cap scales with the waterfront: a three-dock basin worked by the
          // same five hands as a one-dock basin is the "geometry with nobody
          // in it" this file was written to stop.
          name: "Marina", x: QX - 4, z: quayAt(0.5), cap: 5 + (L.dockZ.length - 1) * 3,
          home: { x: HARBOUR_MASTER.x + 1, z: HARBOUR_MASTER.z - 2 },   // the harbourmaster's office
          spots: [{ x: QX - 4, z: quayAt(0.577) }, { x: QX - 3, z: quayAt(0.404) },
                  { x: QX - 13, z: WELL_Z + 2 }, { x: QX + 10, z: BZ + L.dockZ[0] }]
            .concat(L.dockZ.slice(1).map(function (dz) { return { x: QX + 10, z: BZ + dz }; })),
        });
      } catch (e) {}
    }

    /* =====================================================================
       9) THE REST OF THE PEOPLE WHO WORK HERE.

       OWNER: "every place should have the people who work there." This marina
       drew a travel-lift gantry, an open hardstand yard, a Med-moor superyacht quay
       and a fuel dock and staffed NONE of them — the authored population above
       is nine bodies standing on the quay, and not one of them is a captain, a
       deckhand or a mechanic. These four are the missing trades, declared
       against the geometry that implies them and manned by city/citystaff.js
       only when you are inside 170 m (a full rig is ~16 draw calls, and this
       basin is 200 m of waterfront you can only stand on one part of).

       They are ordinary peds — killable through the feed, aimable, and every
       ped verb interactions.js already registers works on them.
       ===================================================================== */
    crewSpots.push({ x: QX + FUEL_X - 3.6, z: BZ + FUEL_Z + 0.9, face: -Math.PI / 2, job: "fuel attendant",
      id: "fuel", wealth: 0.26, outfit: 0xe0a93b, pose: "table" });
    // ONE BERTHING MASTER PER DOCK, standing at the head of his own dock where
    // the brow lands. Three docks worked by the original single dock's staff
    // would be the same "geometry with nobody in it" this section exists to
    // stop — and these are lazy: citystaff.js mints them only inside 170 m.
    if (L.dockZ.length > 1) {
      L.dockZ.forEach(function (dz, di) {
        crewSpots.push({ x: QX + MAIN_X0 + 7, z: BZ + dz + (di % 2 ? 1.6 : -1.6),
          face: di % 2 ? Math.PI : 0, job: "dockhand", id: "dock" + di,
          wealth: 0.3, outfit: 0xf0a020, pose: "foldarms" });
      });
    }
    if (CBZ.cityStaffVenue && CBZ.cityStaffPost) {
      // 9 authored bodies + the crew posts + the quay fisherman = the staff.
      CBZ.cityStaffVenue("marina", {
        stations: 10 + crewSpots.length, note: "quay, yard, lift well, fuel dock, superyacht quay, dock heads",
        // the authored population (dockhands, harbourmaster, liveaboards,
        // broker) mans itself through npcLife.definePopulation — count it here
        // so the audit is not told the marina is 9 people short of itself.
        census: function () {
          const peds = CBZ.cityPeds || [];
          let n = 0;
          for (let i = 0; i < peds.length; i++) if (peds[i] && peds[i]._marinaRole && !peds[i].dead) n++;
          return n;
        },
      });
      for (let i = 0; i < crewSpots.length; i++) {
        const s = crewSpots[i];
        CBZ.cityStaffPost({
          venue: "marina", id: "marina:" + s.id, job: s.job,
          archetype: s.job === "yacht captain" ? "professional" : "laborer",
          x: s.x, z: s.z, face: s.face, pose: s.pose,
          opts: { wealth: s.wealth, outfit: s.outfit, aggr: 0.1 },
        });
      }
    }

    // THE WATER IS FISHED. Two stations on geometry that already exists: the
    // quay edge beside the harbourmaster's office and the end of the fuel
    // pontoon. Each validates its own water (city/fishing.js refuses a station
    // whose water point is not water), so if a future coastline moves out from
    // under this marina the stations disappear instead of lying.
    if (CBZ.fishSpotRegister) {
      const qsZ = quayAt(0.7308);
      const quaySpot = CBZ.fishSpotRegister(QX - 2.5, qsZ, {
        name: "Marina Quay", face: Math.PI / 2, y: QUAY_TOP, water: { x: QX + 16, z: qsZ },
      });
      CBZ.fishSpotRegister(QX + FUEL_X + 5.0, BZ + FUEL_Z, {
        name: "Fuel Dock", face: Math.PI / 2, water: { x: QX + FUEL_X + 16, z: BZ + FUEL_Z },
      });
      // THE MOLE. The south breakwater arm is a walkable cap with concrete
      // steps out of the sea at its root and nothing at all to do on it —
      // which is what every real harbour wall in the world has anglers
      // standing on. The station validates its own water like the other two.
      if (L.arms && L.dockZ.length > 1) {
        const armFishX = (ARM_X0 + ARM_X1) / 2;
        CBZ.fishSpotRegister(armFishX, BZ + L.armS + 1.0, {
          name: "South Mole", face: Math.PI / 2, y: CAP_TOP,
          water: { x: armFishX, z: BZ + L.armS + 8 },
        });
      }
      // ...and the man who works one of them. level.js has carried a
      // "Fisherman" title for its whole life with nobody wearing it; this is
      // one of the two bodies that finally do.
      if (quaySpot && CBZ.cityStaffPost) {
        CBZ.cityStaffPost({
          venue: "marina", id: "marina:angler", job: "fisherman", archetype: "laborer",
          x: quaySpot.x - 1.1, z: quaySpot.z, face: quaySpot.face, pose: "table",
          opts: { wealth: 0.22, outfit: 0x4a5232, aggr: 0.08 },
          after: function (ped) { if (CBZ.fishWorkRod) CBZ.fishWorkRod(ped, quaySpot); },
        });
      }
    }

    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return null;
    // ORDER 97.5, NOT 66. See the site-selection note: city/continent.js
    // publishes the real signed shoreline (`city.mapTerrain`) inside its own
    // builder at 97, and before that every water question this file asks is
    // answered by waterfield.js's boot-time fallback rule. A harbour builder
    // that runs first cannot know where the sea is. 97.5 is after the
    // coastline and before the late passes (98 / 98.6 / 99).
  }), 97.5);

  /* ============================================================
     PART 3 — THE MARINA'S OWN HULLS (spawned after traffic)
     ------------------------------------------------------------
     cityMakeCar needs CBZ.city.arena, which mode.js only assigns AFTER
     buildCity() returns — so, exactly like world.js's harbour boats, we hang
     off CBZ.spawnCityTraffic (which also clears cityCars on every run, so the
     marina must re-fire after each respawn or it goes empty).
     ============================================================ */
  // A launched military vessel shares the streamed car body, moving deck,
  // damage and helm paths with a purchased boat. The caller owns its route.
  CBZ.citySpawnNaval = function (key, x, z, heading) {
    const hull = CBZ.marineHulls?.get(key);
    if (!hull?.military || !CBZ.city?.arena || !CBZ.cityMakeCar ||
        !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(heading) || !waterAt(x,z)) return null;
    const m = CBZ.cityEcon?.carByName(hull.model);
    if (m?.naval !== key || m.detailStyle !== key) return null;
    const c = CBZ.cityMakeCar(x, z, heading, false, m, 0, null);
    if (!c) return null;
    c.ai = false; c.road = null; c.v = c.baseV = c.vx = c.vz = 0;
    c._naval = key; c._seaCrewed = true; c._hullSpec = hull.spec;
    return c;
  };

  // Keep the large hulls clear of civilian traffic. Use the surveyed
  // anchorages as a starting point but leave the owner's berths available.
  function navalResidents() {
    if (!CBZ.city?.arena || !CBZ.marineHulls?.get("patrol") || !CBZ.waterField?.shoreAt) return;
    ensureFallbackBerths();
    const port = berths.find(b => b.kind === "anchorage") || berths[0];
    if (!port) return;
    const origin = site ? { x: site.arms.x1 + 42, z: site.arms.n - 20, heading: Math.PI / 2 } : port;
    for (const key of ["patrol", "landing", "cutter"]) {
      const spec = CBZ.marineHulls.spec(key);
      const id = "naval-" + key;
      let b = berthById(id);
      if (!b) {
        const at = offshore(origin, spec, Math.max(12, spec.loa * .65));
        if (!at) continue;
        b = registerBerth({ ...at, id, loa: spec.loa, beam: spec.beam, resident: true,
          kind: "naval", label: CBZ.marineHulls.label(key) });
      }
      if (!b || b.occupant && CBZ.cityCars.includes(b.occupant)) continue;
      const c = CBZ.citySpawnNaval(key, b.x, b.z, b.heading);
      if (!c) continue;
      c._marinaResident = true; c._berthId = b.id; b.occupant = c;
    }
  }
  function spawnResidents() {
    if (!site || !CBZ.cityMakeCar || !CBZ.cityEcon || !CBZ.cityEcon.carByName || !CBZ.city || !CBZ.city.arena) return;
    const fallback = CBZ.cityEcon.carByName("Speedboat");
    if (!fallback) return;
    // The brokerage's DEMO berths show the actual range on offer (§H: a dealer
    // is a showroom on the water with demo hulls at its own dock). We read the
    // yard's catalog for that — feature-detected, and a berth we can't stock
    // just gets the runabout, never an empty slot.
    let cat = null;
    if (CBZ.cityBoatyard && CBZ.cityBoatyard.catalog) { try { cat = CBZ.cityBoatyard.catalog(); } catch (e) {} }
    // Put one actual yacht at the staffed quay. Leave room for purchases
    // and stay within the resident vehicle budget by trading one runabout.
    const free = berths.filter(b => b.kind === "med" && (!b.occupant || b.occupant.dead || !(CBZ.cityCars || []).includes(b.occupant)));
    const spots = residentSpots.slice();
    const slot = spots.findIndex(s => s.berth?.kind === "finger");
    const yacht = CBZ.marineHulls?.get("yacht");
    if (slot >= 0 && free.length > 1 && yacht && CBZ.CONFIG?.SEA_CREW_GUESTS !== false) {
      const b = free[0];
      spots[slot] = { x: b.x, z: b.z, heading: b.heading, berth: b, yacht };
    }
    let demoIdx = 0;
    for (const s of spots) {
      let model = fallback;
      if (s.yacht) model = CBZ.cityEcon.carByName(s.yacht.model);
      else if (s.berth && s.berth.demoModel) model = CBZ.cityEcon.carByName(s.berth.demoModel) || fallback;
      else if (s.berth && s.berth.kind === "dealer" && cat && cat.length) {
        // the range that fits this berth, the big money first, and each demo
        // berth the NEXT boat down it. (It walked the ladder from a start one
        // lower per berth but stopped at the first hull that fit, so when the
        // big yachts did not fit every demo berth got the same cruiser: five
        // identical boats side by side in a showroom.)
        const fit = [];
        for (let k = cat.length - 1; k >= 0; k--) {
          const e = cat[k];
          if (e.loa <= s.berth.loa + 0.5 && e.model) { const mm = CBZ.cityEcon.carByName(e.model); if (mm && fit.indexOf(mm) < 0) fit.push(mm); }
        }
        if (fit.length) model = fit[demoIdx % fit.length];
        demoIdx++;
      }
      const c = CBZ.cityMakeCar(s.x, s.z, s.heading, false, model, 0);
      if (!c) continue;
      c.ai = false; c.v = 0; c.baseV = 0; c.road = null;   // moored — sits still until jacked
      c._marinaResident = true;
      if (s.yacht) { c._marinaParty = true; c._berthId = s.berth.id; }
      if (s.berth) s.berth.occupant = c;
    }
  }
  (function wrapTraffic() {
    function bind() {
      if (!CBZ.spawnCityTraffic || CBZ.spawnCityTraffic._marinaWrapped) return !!(CBZ.spawnCityTraffic && CBZ.spawnCityTraffic._marinaWrapped);
      const orig = CBZ.spawnCityTraffic;
      const w = function (n) { const r = orig(n); try { spawnResidents(); navalResidents(); } catch (e) { console.error("[marina resident]", e); } return r; };
      // carry EVERY existing wrap marker forward (the repo's wrapper doctrine)
      for (const k in orig) { try { w[k] = orig[k]; } catch (e) {} }
      w._marinaWrapped = true;
      CBZ.spawnCityTraffic = w;
      return true;
    }
    if (!bind() && CBZ.onUpdate) CBZ.onUpdate(14.6, function () { if (CBZ.spawnCityTraffic && CBZ.spawnCityTraffic._marinaWrapped) return; bind(); });
  })();

  /* ============================================================
     PART 4 — THE PONTOONS RIDE THE SWELL
     ------------------------------------------------------------
     Priority 9.4 — one frame-write, BEFORE moving platforms (9.5) and
     physics.updatePlayer (10), so a rider standing on the dock is carried by
     the same surface the boats float on. Skipped entirely when the player is
     far away (nobody can tell, and it is free).
     ============================================================ */
  if (CBZ.onUpdate) CBZ.onUpdate(9.4, function () {
    if (!pontoonGrp || !site || C.MARINA_FLOAT === false) return;
    if (g.mode !== "city") return;
    const P = CBZ.player;
    if (P && P.pos) {
      const dx = P.pos.x - site.QX, dz = P.pos.z - site.BZ;
      if (dx * dx + dz * dz > 240 * 240) return;
    }
    const y = seaY(site.QX + 30, site.BZ) - SEA_Y;
    // a pontoon is restrained by its piles: it heaves with the water but does
    // not surf the chop, so damp the target rather than tracking it raw.
    pontoonGrp.position.y += (y - pontoonGrp.position.y) * 0.25;
  });

  // the cars in the marina car park (deferred: a car needs the arena root)
  let carParkRoot = null;
  CBZ.onUpdate && CBZ.onUpdate(55.46, function () {
    if (!site || !site.carPark || !CBZ.city || !CBZ.city.arena || !CBZ.cityAddParkedCar) return;
    if (!CBZ.game || CBZ.game.mode !== "city") return;
    if (carParkRoot === CBZ.city.arena.root) return;
    carParkRoot = CBZ.city.arena.root;
    let made = 0;
    for (const s of site.carPark.slots) {
      if (made >= 14) break;
      if (CBZ.hash01 && CBZ.hash01(s.x, s.z, 0x3a1) > 0.4) continue;
      let c = null;
      try { c = CBZ.cityAddParkedCar(s.x, s.z, s.heading, {}); } catch (e) { c = null; }
      if (c) made++;
    }
  });

  /* ============================================================
     PUBLIC SURFACE
     ============================================================ */
  CBZ.cityMarina = {
    site: function () { return site; },
    exists: function () { return !!site; },
    desk: function () { return site ? site.desk : CBZ.frontier && CBZ.frontier.marinaDesk ? CBZ.frontier.marinaDesk() : null; },
    fuelDock: function () { return site ? site.fuel : null; },
    berths: berthList,
    pontoonRig: function () { return pontoonRig; },
    audit: function () { return CBZ.cityBerthAudit(); },
  };
  /* ---- CBZ.cityMarinaSize() — THE MEASURED HARBOUR, read back LIVE.
     Not a counter a build loop kept: every number here is recovered from the
     registry and the rig that actually exist after the build, so a marina that
     silently stops laying docks cannot keep reporting the size it meant to be.
     `dropped` is cityBerthSnapDropped's reading at this instant — a non-zero
     value is the basin telling you it is smaller than the layout asked for. */
  CBZ.cityMarinaSize = function () {
    const out = { built: !!site, docks: 0, spine: 0, decks: 0,
                  finger: 0, med: 0, dealer: 0, fuel: 0, anchorage: 0,
                  moored: 0, dropped: CBZ.cityBerthSnapDropped() };
    if (site && site.layout) {
      out.docks = site.layout.dockZ.length;
      out.spine = Math.round(site.layout.mainLen);
      out.decks = site.decks ? site.decks.length : 0;
    }
    for (const b of berths) {
      if (out[b.kind] != null) out[b.kind]++;
      if (b.occupant) out.moored++;
    }
    return out;
  };
  CBZ.cityMarinaReset = function () { site = null; pontoonGrp = null; pontoonRig = null; clearBerths(); residentSpots.length = 0; };
})();
