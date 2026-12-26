/* ============================================================
   city/boatyard.js — THE BROKERAGE: buying, owning and anchoring a boat.

   OWNER WANT: "YACHTS to be buildable and buyable."

   THE STATE OF PLAY BEFORE THIS FILE
   ----------------------------------
   There was NO boat purchase path anywhere in the game. The only boats in the
   world were three free hulls moored in the east-harbour gap that you jack.
   wealth.js used to "sell" a $4,000,000 Superyacht — a boolean in g.cityLuxury
   with no mesh, no spawn and no net-worth contribution. That catalog is GONE
   (see the NO-FICTION NOTE at wealth.js:346-359, which deleted the whole
   LUXURY[] array); CLAUDE.md:329 still cites it and is stale.

   THE RULE THIS FILE OBEYS: **if you can buy it, it has a hull.** The dealer's
   catalog is DERIVED from CBZ.marineHulls (WP-2's hull registry). If that
   registry is not loaded, the brokerage sells exactly ONE boat — the runabout
   that playercars.js makeBoat() actually renders — because that is the only
   hull that exists. We never list a yacht we cannot float.

   WHAT IS *NOT* NEW HERE (the point of the block law)
   ---------------------------------------------------
   · The transaction is zillow.js's buy()/financeBuy() shape, not a 7th buy
     pattern: charge cash-then-bank for the outright sale, and 20% down + the
     REAL loan engine (CBZ.cityBankLoan, purpose "auto") for the financed one.
     If the loan engine is absent, financing is simply unavailable — we do NOT
     author a second amortization ledger.
   · Ownership persists with ZERO new save schema. A bought boat is a
     `g.cityGarage` record (`{name, marine:true, key, berthId, ...}`).
     worldstate.js commit() already mirrors g.cityGarage and w.assets.vehicles
     every ~5s, and economy.js holdingsWorth() already loops g.cityGarage,
     resolves carByName() and adds value*0.85 to NET WORTH. Both work for free.
   · The hull spawns through CBZ.citySpawnOwnedCar — the one owned-vehicle
     spawn path — with marina.js's CBZ.cityBerth choosing the water.
   · Boarding needs nothing: boats are CBZ.cityCars records, so they already
     ride the "vehicle" interaction layer and inherit Get in / Boost it /
     Step out from interact.js:1119.

   WHAT *IS* NEW (and had to be)
   -----------------------------
   · A BERTH — a water-side retrieval spot. Every garage spot in the game is on
     land; a retrieved boat would spawn beached. marina.js owns the registry;
     this file owns which berth is YOURS.
   · RUNNING COSTS. Research §H: a boat costs ~10% of its purchase price per
     year, and berth fees are charged per foot of LOA. Buying is the entry fee,
     HOLDING is the sink. Wired into wealth.js's EXISTING passive tick — no
     parallel timer. Arrears accrue; we never repossess (see RISKS below).
   · ANCHORING. Cheap and credible (§I): swing circle = depth x scope, a slow
     heading spring into the current, and a drag check only when load crosses a
     threshold. No chain simulation, ever.

   FLAGS (one-line revert each; config.js is off-limits so they live here):
     CBZ.CONFIG.BOAT_DEALER  (true) — the brokerage and ownership
     CBZ.CONFIG.BOAT_UPKEEP  (true) — daily berth fees / running costs
     CBZ.CONFIG.BOAT_ANCHOR  (true) — the anchor verb and swing circle

   Exposes: CBZ.boatOwned, CBZ.boatBuy, CBZ.boatBerth, CBZ.boatFleet,
            CBZ.cityBoatyard, CBZ.cityOpenBoatyard, CBZ.cityBoatUpkeepTick,
            CBZ.boatAnchorToggle, CBZ.boatAnchored.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const C = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (C.BOAT_DEALER == null) C.BOAT_DEALER = true;
  if (C.BOAT_UPKEEP == null) C.BOAT_UPKEEP = true;
  if (C.BOAT_ANCHOR == null) C.BOAT_ANCHOR = true;

  const M_PER_FT = 0.3048;
  const UPKEEP_YEAR_FRAC = 0.10;     // §H: running costs ~10% of price per year
  const BERTH_PER_FT_DAY = 1.25;     // §H: berth fees are charged per foot of LOA
  const SELL_FRAC = 0.70;            // brokerage takes its cut on the way out
  const DOWN_FRAC = 0.20;            // zillow.js's financeBuy convention

  function money(n) { n = Math.round(n || 0); return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString(); }
  function note(m, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(m, s); }
  function big(m) { if (CBZ.city && CBZ.city.big) CBZ.city.big(m); }
  function sfx(n) { if (CBZ.sfx) { try { CBZ.sfx(n); } catch (e) {} } }
  function econ() { return CBZ.cityEcon || null; }
  function bankLoan() { return CBZ.cityBankLoan || null; }
  function commit() { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }

  // cash first, then bank — the chargeCashThenBank convention shared by
  // zillow.js charge(), realestate.js buyHangar(), wealth.js and storage.js.
  function canAfford(amt) { return ((g.cash || 0) + (g.cityBank || 0)) >= amt; }
  function charge(amt) {
    amt = Math.round(amt);
    if (!canAfford(amt)) return false;
    let owe = amt; const fromCash = Math.min(g.cash || 0, owe);
    g.cash = (g.cash || 0) - fromCash; owe -= fromCash;
    if (owe > 0) g.cityBank = Math.max(0, (g.cityBank || 0) - owe);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    commit();
    return true;
  }

  /* ============================================================
     1) THE CATALOG — derived from WP-2's hull registry.
     ------------------------------------------------------------
     Every entry MUST resolve to a model the game can actually build. We bridge
     each hull into economy.js's SPECIAL_VEHICLES (a LIVE array reference on
     CBZ.cityEcon — the contract says PUSH, never edit economy.js) so that:
       · CBZ.citySpawnOwnedCar(x, z, name) can build it,
       · carByName(name) resolves for economy.js holdingsWorth() — which is
         what makes a bought boat show up in NET WORTH with no new code,
       · playercars.js inferStyle()/marineHulls.styleFor() picks its mesh.
     Nothing random draws from SPECIAL_VEHICLES, so pushing is determinism-safe
     (the car-hull harness only validates CARS).
     ============================================================ */
  // Fictional marques, in the register of the existing fleet (Falcone / Bison /
  // Voltra / Adler / Kotori / Vitesse). Used only to NAME hulls WP-2 registered
  // without a label, and to price a hull that shipped without one.
  const PRICE_BANDS = [
    // [maxLOA, low, high]  — research §H, USD
    [3.9, 8000, 22000],          // jetski / PWC
    [5.2, 30000, 150000],        // RIB / tender
    [8.0, 30000, 120000],        // runabout / bowrider
    [12.5, 150000, 1200000],     // centre console
    [17.0, 1500000, 4000000],    // sport cruiser
    [24.0, 5000000, 12000000],   // flybridge yacht
    [1e9, 12000000, 30000000],   // entry superyacht
  ];
  function priceForLoa(loa) {
    for (const b of PRICE_BANDS) {
      if (loa <= b[0]) {
        const t = Math.max(0, Math.min(1, loa / b[0]));      // where in the band she sits
        return Math.round((b[1] + (b[2] - b[1]) * t) / 500) * 500;
      }
    }
    return 25000000;
  }

  let _catalog = null, _catalogSolo = false;
  function catalog() {
    // Rebuild once if WP-2's hull registry showed up after we fell back to the
    // single runabout (script order / lazy load) — otherwise the yard would be
    // stuck selling one boat forever.
    if (_catalog && _catalogSolo && CBZ.marineHulls && CBZ.marineHulls.list) _catalog = null;
    if (_catalog) return _catalog;
    // Never CACHE a catalog built before economy.js is live — bridgeModel()
    // would strike every hull and the yard would be permanently empty.
    if (!econ() || !econ().carByName) return [];
    const out = [];
    const R = CBZ.marineHulls;
    if (R && R.list) {
      try {
        for (const rec of R.list()) {
          // water_hulls.js records carry the authored `hull` block AND a
          // derived `spec`; read either so we survive a shape change.
          const h = rec && (rec.hull || rec.spec);
          if (!h || !isFinite(h.loa)) continue;
          const loa = +h.loa || 6.2, beam = +h.beam || 2.1;
          out.push({
            key: rec.key, label: rec.label || rec.key, military: !!rec.military,
            loa: loa, beam: beam, draft: +h.draft || 0.5,
            topKts: +h.topKts || 0, massT: +h.massT || 0,
            price: Math.round(+rec.price || priceForLoa(loa)),
            // water_hulls.js already publishes rec.model as the economy
            // catalog name (it pushes them into SPECIAL_VEHICLES itself), so
            // take it directly — bridgeModel() only has to fill gaps.
            model: rec.model || null,
          });
        }
      } catch (e) {}
    }
    if (!out.length) {
      // NO REGISTRY -> ONE HULL. playercars.js makeBoat() is a 6.2m x 2.1m
      // runabout and it is the only marine mesh that exists. Selling a "yacht"
      // here would be exactly the stat fiction this repo just deleted.
      const m = econ() && econ().carByName ? econ().carByName("Speedboat") : null;
      out.push({
        key: "runabout", label: "Speedboat", loa: 6.2, beam: 2.1, draft: 0.5,
        topKts: 45, massT: 1.6, price: m && m.value ? m.value : 15000, model: "Speedboat",
        soloFallback: true,
      });
    }
    out.sort(function (a, b) { return a.price - b.price; });
    _catalogSolo = out.length === 1 && !!out[0].soloFallback;
    _catalog = out;
    // Bridge EVERY entry into the economy catalog up front, not lazily at the
    // moment of sale: SPECIAL_VEHICLES is a shared live array and it must end
    // up the same length and order on every client, not depend on what this
    // player happened to browse. Nothing random draws from it, so pushing is
    // determinism-safe (the car-hull harness only validates CARS).
    // A hull we CANNOT build is struck from the list — we never take money for
    // something with no mesh. That is the stat-fiction rule, enforced.
    for (let i = out.length - 1; i >= 0; i--) if (!bridgeModel(out[i])) out.splice(i, 1);
    return out;
  }

  // STRICT model resolution. economy.js:1155's carByName() ends `|| CARS[0]`:
  // it NEVER returns null — an unknown name comes back as an arbitrary ROAD
  // CAR. Every `if (carByName(x))` guard is therefore unconditionally true, and
  // that is not a style nit: it is the path where the yard takes $24M for a
  // superyacht, hands the name to citySpawnOwnedCar(), and floats you a
  // hatchback. Money gone, no hull — precisely the stat fiction this repo
  // banned. So we only ever accept a resolution that is genuinely the thing we
  // asked for: the same name back, or at least a marine hull (which covers
  // economy.js's CAR_NAME_ALIASES mapping an old string onto a real boat).
  function resolveModel(name) {
    const e = econ();
    if (!e || !e.carByName || !name) return null;
    let m = null;
    try { m = e.carByName(name); } catch (err) { return null; }
    if (!m) return null;
    if (m.name === name) return m;
    if (m.body === "boat" || m.detailStyle === "boat") return m;
    return null;                       // carByName fell through to CARS[0]
  }

  // Make sure a catalog entry has a model NAME that carByName() resolves.
  // Returns the name, or null if we truly cannot build it (then it is not for
  // sale — we never take money for something with no hull).
  function bridgeModel(entry) {
    const e = econ();
    if (!e || !e.carByName) return null;
    // A model name water_hulls.js gave us still has to RESOLVE — if its
    // economy push was flagged off (CBZ.CONFIG.BOAT_ECONOMY) the name is real
    // but carByName() knows nothing about it, and we would spawn a random car.
    if (entry.model && resolveModel(entry.model)) return entry.model;
    if (entry.model) entry.model = null;
    // 1) WP-2 may already have registered it under its label or key.
    for (const cand of [entry.label, entry.key]) {
      if (!cand) continue;
      const m = resolveModel(cand);
      if (m && (m.body === "boat" || m.detailStyle === "boat")) { entry.model = m.name || cand; return entry.model; }
    }
    // 2) Otherwise bridge it into SPECIAL_VEHICLES ourselves (push, never edit).
    const SV = e.SPECIAL_VEHICLES;
    if (Array.isArray(SV)) {
      const name = entry.label;
      if (name && !resolveModel(name)) {
        SV.push({
          name: name, value: entry.price, rarity: 0.5,
          color: 0xeceff2, s: 1.0,
          body: "boat", detailStyle: "boat", designStyle: entry.key || "speedboat",
        });
      }
      if (resolveModel(name)) { entry.model = name; return name; }
    }
    // 3) Last resort: the one hull we know exists.
    if (resolveModel("Speedboat")) { entry.model = "Speedboat"; return "Speedboat"; }
    return null;
  }

  function entryByKey(k) { for (const e of catalog()) if (e.key === k) return e; return null; }
  function entryByModel(name) {
    for (const e of catalog()) { if (e.model === name || e.label === name) return e; }
    return null;
  }

  /* ============================================================
     2) OWNERSHIP — a boat IS a g.cityGarage record. Zero new save schema.
     ------------------------------------------------------------
     { name, marine:true, key, label, price, berthId, boughtAt, arrears }
     worldstate.js commit() does `w.cityGarage = g.cityGarage.slice()` — a
     shallow copy, so every extra field above survives the JSON round-trip, and
     hydrate hands it straight back. Nothing else has to know boats exist.
     ============================================================ */
  function garage() { g.cityGarage = g.cityGarage || []; return g.cityGarage; }
  function fleet() {
    return garage().filter(function (r) { return r && typeof r === "object" && r.marine; });
  }
  function owned(key) {
    for (const r of fleet()) if (r.key === key) return r;
    return null;
  }
  function ownedByModel(name) {
    for (const r of fleet()) if (r.name === name) return r;
    return null;
  }
  // The live hull for an owned record, if it is currently in the world.
  function liveHull(rec) {
    if (!rec || !CBZ.cityCars) return null;
    for (const c of CBZ.cityCars) {
      if (c && !c.dead && c._boatKey === rec.key) return c;
    }
    return null;
  }

  /* ---- the berth: where YOUR boat sits ---------------------------------- */
  function B() { return CBZ.cityBerth || null; }
  function berthOf(rec) {
    const b = B(); if (!b || !rec) return null;
    const spec = entryByKey(rec.key);
    const berth = b.forHull({ ...spec, ...rec });
    if (!berth || !b.claim(berth, rec.key)) return null;
    if (rec.berthId !== berth.id) {
      const old = rec.berthId && b.byId(rec.berthId);
      if (old && old.claim === rec.key) b.release(old);
      rec.berthId = berth.id; commit();
    }
    return berth;
  }
  // consumed by marina.js's citySpawnOwnedCar wrapper: a boat you OWN goes
  // back to ITS berth, not to whatever slot is empty.
  function berthForModel(modelName) {
    const rec = ownedByModel(modelName);
    return rec ? berthOf(rec) : null;
  }

  /* ---- putting a hull in the water -------------------------------------- */
  // INVARIANT: at most ONE live hull per owned record. This is what stops the
  // duplication exploit if some other system (e.g. realestate.js retrieveCar,
  // which pops the LAST g.cityGarage entry and cannot know it is a boat) tries
  // to "retrieve" a boat that is already floating.
  function deliver(rec, opts) {
    if (!rec) return null;
    // Make sure the SPECIAL_VEHICLES bridge is installed BEFORE we ask
    // citySpawnOwnedCar for this model: after a reload the fleet comes back
    // from the save but nothing has touched the catalog yet, and an
    // unresolvable name would hand us a random CAR hull for a yacht.
    catalog();
    const live = liveHull(rec);
    if (live) {
      if (opts && opts.mark && CBZ.fullMap && CBZ.fullMap.setWaypoint) CBZ.fullMap.setWaypoint(live.pos.x, live.pos.z, rec.label || rec.name);
      return live;
    }
    const berth = berthOf(rec);
    const b = B();
    let car = null;
    if (berth && b && b.spawn) car = b.spawn(berth, rec.name, { key: rec.key });
    else if (!b && CBZ.citySpawnOwnedCar) car = CBZ.citySpawnOwnedCar(0, 0, rec.name);
    if (!car) return null;
    car._boatKey = rec.key;
    if (car.model?.naval) { car._naval = car.model.naval; car._hullSpec = CBZ.marineHulls.spec(car._naval); }
    if (berth?.kind === "private") car._anchor = { ...berthPoint(berth), heading: berth.heading };
    car._boatRec = rec;                 // reconcile() reads this back (see below)
    car.owned = true; car.stolen = false; car.ai = false;
    if (rec.color != null) car.color = rec.color;
    if (opts && opts.mark && CBZ.fullMap && CBZ.fullMap.setWaypoint) CBZ.fullMap.setWaypoint(car.pos.x, car.pos.z, rec.label || rec.name);
    return car;
  }

  // SELF-HEAL. realestate.js retrieveCar() does `g.cityGarage.pop()` with no
  // idea a boat might be in there; if it pops one, the record would vanish and
  // the player would lose a paid-for asset. We re-insert any owned key whose
  // record went missing while its hull is still afloat. Cheap, and it makes
  // losing a boat to an unrelated menu press impossible.
  function reconcile() {
    if (!CBZ.cityCars) return;
    for (const c of CBZ.cityCars) {
      if (!c || c.dead || !c._boatRec) continue;
      if (garage().indexOf(c._boatRec) < 0) { garage().push(c._boatRec); commit(); }
    }
  }

  /* ============================================================
     3) THE TRANSACTION — zillow.js's buy() / financeBuy(), reused.
     ============================================================ */
  function priceOf(entry) { return Math.round(entry.price); }

  function record(entry, modelName, paid) {
    return {
      name: modelName,                 // what carByName()/citySpawnOwnedCar() resolve
      marine: true,
      key: entry.key,
      label: entry.label,
      price: priceOf(entry),
      loa: entry.loa, beam: entry.beam,
      berthId: null,
      boughtAt: paid,
      arrears: 0,
    };
  }

  function finish(rec, entry, headline) {
    garage().push(rec);
    const car = deliver(rec, { mark: true });
    if (car) car._boatRec = rec;
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(Math.max(1, Math.min(40, Math.round(rec.price / 250000) + 2)));
    big(headline);
    const berth = berthOf(rec);
    note(rec.label + " is in the water at " + (berth ? (berth.label || berth.id) : "the marina") + ". Upkeep runs " + money(dailyCost(rec)) + "/day.", 4.2);
    sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    commit();
  }

  function canDeliver(entry) {
    if (B() && B().forHull(entry)) return true;
    flash("No safe berth for that hull.", "bad");
    return false;
  }

  function buy(key) {
    if (C.BOAT_DEALER === false) return false;
    const entry = entryByKey(key);
    if (!entry) { flash("That hull isn't on the books.", "bad"); return false; }
    if (owned(key)) { flash("You already own the " + entry.label + ".", "bad"); return false; }
    const modelName = bridgeModel(entry);
    if (!modelName) { flash("The yard can't put that hull in the water yet.", "bad"); return false; }
    const price = priceOf(entry);
    if (!canAfford(price)) {
      flash("Need " + money(price) + " cash + bank to close. Try financing.", "bad");
      note("Need " + money(price) + " to close on the " + entry.label + ".", 2.4); sfx("empty");
      return false;
    }
    if (!canDeliver(entry) || !charge(price)) return false;
    finish(record(entry, modelName, price), entry, "Bought the " + entry.label);
    return true;
  }

  // FINANCED BUY — zillow.js financeBuy()'s shape: 20% down out of pocket, the
  // remainder underwritten by the REAL loan engine (bank.js, purpose "auto",
  // which owns rate/term/amortization/auto-pay against g.cityLoans). If the
  // engine is not wired we do NOT fall back to a hand-rolled ledger — that
  // would be exactly the parallel bookkeeping the block law forbids. The yard
  // just says it's a cash sale today.
  function financeBuy(key) {
    if (C.BOAT_DEALER === false) return false;
    const entry = entryByKey(key);
    if (!entry) return false;
    if (owned(key)) { flash("You already own the " + entry.label + ".", "bad"); return false; }
    const bl = bankLoan();
    if (!bl || !bl.offer || !bl.take) { flash("No marine finance desk today, cash sale only.", "bad"); return false; }
    const modelName = bridgeModel(entry);
    if (!modelName) { flash("The yard can't put that hull in the water yet.", "bad"); return false; }
    const price = priceOf(entry);
    const down = Math.round(price * DOWN_FRAC / 500) * 500;
    const principal = Math.max(0, price - down);
    if (!canAfford(down)) { flash("Need " + money(down) + " down to finance.", "bad"); sfx("empty"); return false; }
    const offer = bl.offer("auto", principal, { kind: "auto", value: price, down: down, vessel: entry.key, loa: entry.loa });
    if (!offer || !offer.approved) {
      const why = (offer && offer.reason) ? offer.reason : "the bank declined the marine loan";
      flash("Declined, " + why + ".", "bad"); note("Marine finance declined: " + why + ".", 2.4); sfx("empty");
      return false;
    }
    if (!canDeliver(entry) || !charge(down)) return false;
    const loanId = bl.take(offer);
    if (loanId == null) {
      // The engine took the down but could not book the note. Refund the down
      // rather than hand over a boat we did not finance — no silent free hull,
      // no silent lost cash.
      g.cash = (g.cash || 0) + down;
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      flash("The note wouldn't book, your deposit is back.", "bad"); commit();
      return false;
    }
    const rec = record(entry, modelName, down);
    rec.loanId = loanId;
    finish(rec, entry, "Financed the " + entry.label);
    note(money(down) + " down, " + money(offer.principal != null ? offer.principal : principal) + " on the note.", 3);
    return true;
  }

  function sell(key) {
    const rec = owned(key);
    if (!rec) return false;
    const back = Math.round(rec.price * SELL_FRAC);
    const live = liveHull(rec);
    if (live) {
      if (CBZ.player && CBZ.player._vehicle === live && CBZ.cityExitVehicle) CBZ.cityExitVehicle();
      if (live.group && live.group.parent) live.group.parent.remove(live.group);
      if (CBZ.cityCars) { const i = CBZ.cityCars.indexOf(live); if (i >= 0) CBZ.cityCars.splice(i, 1); }
      live._boatRec = null;                       // so reconcile() can't resurrect it
    }
    const b = B(); if (b && rec.berthId && b.byId(rec.berthId)?.claim === rec.key) b.release(rec.berthId);
    const gi = garage().indexOf(rec); if (gi >= 0) garage().splice(gi, 1);
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(back);
    big("Sold the " + rec.label + ": " + money(back));
    if (rec.loanId != null) note("The note on her is still yours. The bank doesn't care who owns the hull.", 3);
    sfx("coin"); commit();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }

  /* ============================================================
     4) RUNNING COSTS — the sink. Wired into wealth.js's EXISTING tick.
     ------------------------------------------------------------
     §H: running costs ~10% of purchase price per YEAR; berth fees per FOOT of
     LOA. Charged once per PACE day (CBZ.paceDay, 150 real s) so it is a felt rhythm,
     not a per-frame drip. Insufficient funds accrue ARREARS — we never seize
     the boat (see RISKS in the report).
     ============================================================ */
  function berthFeeOf(rec) { return Math.round((rec.loa || 6.2) / M_PER_FT * BERTH_PER_FT_DAY); }
  function dailyCost(rec) {
    const running = (rec.price || 0) * UPKEEP_YEAR_FRAC / 365;
    return Math.max(berthFeeOf(rec), Math.round(running));
  }
  function fleetDaily() { let s = 0; for (const r of fleet()) s += dailyCost(r); return Math.round(s); }
  function totalArrears() { let s = 0; for (const r of fleet()) s += (r.arrears || 0); return Math.round(s); }

  let _lastDay = null, _arrearNag = 0;
  // Called from wealth.js's onUpdate(41) passive tick — NOT a parallel timer.
  function upkeepTick(dt) {
    if (C.BOAT_UPKEEP === false) return;
    const f = fleet(); if (!f.length) { _lastDay = null; return; }
    const day = CBZ.paceDay ? CBZ.paceDay() : null;
    if (day == null) return;
    if (_lastDay == null) { _lastDay = day; return; }
    if (day <= _lastDay) { if (day < _lastDay) _lastDay = day; return; }   // a reset day rolls back cleanly
    const days = Math.min(7, day - _lastDay);                              // never bill a whole skipped week
    _lastDay = day;
    let billed = 0, unpaid = 0;
    for (const r of f) {
      const due = dailyCost(r) * days + (r.arrears || 0);
      if (charge(due)) { r.arrears = 0; billed += due; }
      else { r.arrears = Math.round(due); unpaid += due; }
    }
    if (billed > 0) note("Harbour dues: " + money(billed) + " for " + f.length + " berth" + (f.length === 1 ? "" : "s") + ".", 2.2);
    if (unpaid > 0) {
      _arrearNag -= 1;
      if (_arrearNag <= 0) { _arrearNag = 3; note("The harbourmaster wants " + money(totalArrears()) + " in back dues.", 3); }
    }
    commit();
  }
  function payArrears() {
    const owe = totalArrears();
    if (owe <= 0) { note("You're square with the harbourmaster.", 1.8); return false; }
    if (!charge(owe)) { flash("Need " + money(owe) + " to clear the dues.", "bad"); sfx("empty"); return false; }
    for (const r of fleet()) r.arrears = 0;
    flash("Back dues cleared, " + money(owe) + ".", "ok"); sfx("coin"); commit();
    return true;
  }

  /* ============================================================
     5) ANCHORING (§I) — swing circle, heading spring, rare drag check.
     ------------------------------------------------------------
     NO chain simulation. radius = depth x scope (5:1 is the fine constant;
     4:1 calm, 7:1 rough), the hull is constrained inside it, and the heading
     resolves into the current with a slow spring. Med-mooring is the same
     line-attachment logic rotated 90 degrees, so there is no special case.
     ============================================================ */
  const SCOPE_CALM = 4, SCOPE_NORM = 5, SCOPE_ROUGH = 7;
  function isMarineCar(car) {
    if (!car) return false;
    if (car._hullSpec) return true;
    if (car._playerCarFeel && car._playerCarFeel.marine) return true;
    return !!(car.model && (car.model.body === "boat" || car.model.detailStyle === "boat"));
  }
  function anchored(car) { return !!(car && car._anchor); }

  function berthPoint(b) { return { x: b.x, z: b.z, tied: true }; }
  function nearHome(car) {
    if (!car?.owned || !car._boatRec || !CBZ.frontier?.homeSlip) return null;
    return CBZ.frontier.homeSlip(car._boatRec, car);
  }
  function anchorToggle(car) {
    if (C.BOAT_ANCHOR === false) return false;
    car = car || (CBZ.player && CBZ.player._vehicle);
    if (!isMarineCar(car)) return false;
    if (car._anchor) {
      const tied = car._anchor.tied;
      car._anchor = null;
      if (car._anchorLight) { if (car._anchorLight.parent) car._anchorLight.parent.remove(car._anchorLight); car._anchorLight = null; }
      note(tied ? "Lines clear." : "Anchor up, you have way on.", 1.8);
      return true;
    }
    const slip = nearHome(car);
    if (slip) {
      const rec = car._boatRec, b = B();
      if (!b.claim(slip, rec.key)) return false;
      const old = rec.berthId && b.byId(rec.berthId);
      if (old && old !== slip && old.claim === rec.key) b.release(old);
      rec.berthId = car._berthId = slip.id;
      slip.occupant = car;
      car._anchor = { ...berthPoint(slip), heading: Math.cos(car.heading || 0) < 0 ? Math.PI : 0 };
      car.v = car.vx = car.vz = 0;
      commit(); note("Moored at " + slip.label + ".", 1.8);
      return true;
    }
    const x = car.pos.x, z = car.pos.z;
    if (!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z))) { note("Nothing to anchor into here.", 1.6); return false; }
    const depth = CBZ.cityWaterDepthAt ? Math.max(1.2, CBZ.cityWaterDepthAt(x, z)) : 4;
    if (depth > 45) { note("Too deep to anchor, you'd never get the rode back.", 2.2); return false; }
    // rough water wants more scope. The swell amplitude is the cheapest proxy
    // we have for "how rough is it" and it costs one call.
    let rough = 0;
    if (CBZ.waterWaveHeight) { try { rough = Math.abs(CBZ.waterWaveHeight(x, z)); } catch (e) {} }
    const scope = rough > 0.55 ? SCOPE_ROUGH : (rough < 0.18 ? SCOPE_CALM : SCOPE_NORM);
    // HOLDING GROUND as a hidden per-area quality (sand/mud good, rock poor).
    // Position-hashed so the same patch of seabed always holds the same.
    const hold = 0.35 + (CBZ.hash01 ? CBZ.hash01(Math.round(x / 12) * 12, Math.round(z / 12) * 12, 9001) : 0.5) * 0.6;
    car._anchor = {
      x: x, z: z, depth: depth, scope: scope,
      radius: Math.max(6, Math.min(70, depth * scope)),
      hold: hold, dragT: 0, drags: 0,
    };
    car.v = 0; car.vx = 0; car.vz = 0;
    // COLREGs: at anchor you show ONE all-round white light and no running
    // lights. We only add the anchor light (touching the hull's existing
    // navigation lights is WP-2's mesh, not ours).
    // It stands at the hull's HIGHEST point (the masthead / wheelhouse roof),
    // measured from the hull's own geometry, as a short staff with an
    // all-round lens and cap. It was a bare white ball at a fixed 2.6 m,
    // which floated in mid-air over every runabout and sat inside the
    // wheelhouse of every yacht, glowing at full strength at noon.
    if (window.THREE && car.group && !car._anchorLight) {
      let top = 2.2, lx = 0, lz = 0.2;
      try {
        car.group.updateMatrixWorld(true);
        const inv = new THREE.Matrix4().copy(car.group.matrixWorld).invert();
        const bb = new THREE.Box3(), tmp = new THREE.Box3();
        car.group.traverse(function (o) {
          if (!o.isMesh || !o.geometry || o === car.group) return;
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
          bb.union(tmp);
        });
        if (!bb.isEmpty()) { top = bb.max.y; lx = (bb.min.x + bb.max.x) / 2; lz = bb.min.z + (bb.max.z - bb.min.z) * 0.45; }
      } catch (e) {}
      const L = new THREE.Group();
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.45, 6), new THREE.MeshLambertMaterial({ color: 0x2c3035 }));
      staff.position.y = 0.225; L.add(staff);
      const lensM = new THREE.MeshLambertMaterial({ color: 0xf4f2ea, emissive: 0xfff6dc, emissiveIntensity: 0.15 });
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10), lensM);
      lens.position.y = 0.5; L.add(lens);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 10), new THREE.MeshLambertMaterial({ color: 0x2c3035 }));
      cap.position.y = 0.565; L.add(cap);
      L.position.set(lx, top, lz);
      L.userData.lensMat = lensM;
      car.group.add(L); car._anchorLight = L;
    }
    note("Anchor down, " + Math.round(depth) + "m, " + scope + ":1 scope, " + Math.round(car._anchor.radius) + "m swing.", 3);
    return true;
  }

  const _cur = { x: 0, z: 0 };
  if (CBZ.onUpdate) CBZ.onUpdate(11.6, function (dt) {
    if (C.BOAT_ANCHOR === false || g.mode !== "city" || !CBZ.cityCars) return;
    const t = CBZ.waterClock ? CBZ.waterClock() : (CBZ.now || 0);
    for (const car of CBZ.cityCars) {
      const a = car && car._anchor; if (!a) continue;
      // the anchor light is a lamp: dim by day, lit at night
      if (car._anchorLight && car._anchorLight.userData.lensMat) {
        car._anchorLight.userData.lensMat.emissiveIntensity = 0.15 + 1.05 * Math.max(0, Math.min(1, CBZ.nightAmount || 0));
      }
      if (car.dead) { car._anchor = null; continue; }
      // Alongside, ease the lines tight and let buoyancy retain heave and
      // roll. Free swinging here would carry the hull through the piles.
      if (a.tied) {
        const t = 1 - Math.exp(-dt * 4), e = a.heading - (car.heading || 0);
        car.pos.x += (a.x - car.pos.x) * t;
        car.pos.z += (a.z - car.pos.z) * t;
        car.heading = (car.heading || 0) + Math.atan2(Math.sin(e), Math.cos(e)) * t;
        car.v = car.vx = car.vz = 0;
        if (car.group) { car.group.position.x = car.pos.x; car.group.position.z = car.pos.z; car.group.rotation.y = car.heading; }
        continue;
      }
      // the set: current (+ a slow synthetic wind that shares the same field)
      let cx = 0, cz = 0;
      if (CBZ.waterField && CBZ.waterField.currentAt) {
        const c = CBZ.waterField.currentAt(car.pos.x, car.pos.z, t, _cur);
        if (c) { cx = c.x || 0; cz = c.z || 0; }
      }
      const setMag = Math.hypot(cx, cz);

      // 1) SWING CIRCLE — constrain the hull inside radius, and kill the
      //    outward component of its velocity so it does not fight the rode.
      const dx = car.pos.x - a.x, dz = car.pos.z - a.z;
      const d = Math.hypot(dx, dz);
      const load = a.radius > 0 ? d / a.radius : 0;
      if (d > a.radius) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        car.pos.x = a.x + nx * a.radius;
        car.pos.z = a.z + nz * a.radius;
        const out = (car.vx || 0) * nx + (car.vz || 0) * nz;
        if (out > 0) { car.vx -= out * nx; car.vz -= out * nz; }
        car.v *= 0.72;
        if (car.group) { car.group.position.x = car.pos.x; car.group.position.z = car.pos.z; }
      }
      // 2) LIE TO THE SET — a boat at anchor points into the current. Slow
      //    spring; the hull yaws around lazily, it does not snap.
      if (setMag > 0.02) {
        const want = Math.atan2(-cx, -cz);          // forward = (sin h, cos h)
        let e = want - (car.heading || 0);
        while (e > Math.PI) e -= Math.PI * 2;
        while (e < -Math.PI) e += Math.PI * 2;
        car.heading = (car.heading || 0) + e * Math.min(1, 0.45 * dt);
        if (car.group) car.group.rotation.y = car.heading;
      }
      // 3) DRAG CHECK — only when load crosses a threshold, and only every few
      //    seconds. On failure the anchor point WALKS downstream; it does not
      //    let go. Never a continuous simulation.
      a.dragT -= dt;
      if (load > 0.92 && setMag > 0.35 && a.dragT <= 0) {
        a.dragT = 6;
        const risk = (load - 0.9) * 2.4 * setMag * (1 - a.hold);
        const roll = CBZ.hash01 ? CBZ.hash01(a.x + a.drags * 7.3, a.z - a.drags * 4.1, 9002) : 0.5;
        if (roll < risk) {
          a.drags++;
          const m = setMag || 1;
          a.x += (cx / m) * 3.5; a.z += (cz / m) * 3.5;
          if (a.drags === 1 || a.drags % 3 === 0) note("She's dragging, the anchor is walking.", 2.2);
        }
      }
      // player sync: the drive loop already wrote P.pos this frame, so mirror
      // only what we changed. Y stays owned by water_buoyancy.js (38.5).
      if (car.player && CBZ.player && CBZ.player.pos) {
        CBZ.player.pos.x = car.pos.x; CBZ.player.pos.z = car.pos.z;
        if (CBZ.playerChar && CBZ.playerChar.group) {
          CBZ.playerChar.group.position.x = car.pos.x;
          CBZ.playerChar.group.position.z = car.pos.z;
        }
      }
    }
  });

  /* ============================================================
     6) THE SALES DESK — an interaction ZONE at the brokerage.
     ------------------------------------------------------------
     A dealer is a genuine multi-option menu, so it legitimately gets a card
     (HUD doctrine: the killfeed is the only popup; rich info lives in a panel;
     single-verb RIDES stay silent — and boarding a boat needs nothing from us,
     interact.js:1119 already owns it).
     ============================================================ */
  let _zoneWired = false;

  /* THE BROKER IS A PERSON. -----------------------------------------------
     "Talk to the broker" has, for this file's whole life, pointed at a desk
     with NOBODY BEHIND IT — a verb naming a man who does not exist, which is
     the same class of lie as a work anchor no job routes to.

     He is not invented here. marina.js's authored population ALREADY stands a
     `yacht broker` two metres from this desk (city/marina.js's populate():
     QX-6.5, BZ+DEAL_Z+6); this file simply never knew. So the post ADOPTS that
     body — contracts.js's binding law, "the generator picks the verb, the
     WORLD supplies the specifics" — and only mints one if the marina is absent
     or its broker is gone. Either way there is exactly one broker.

     And if you shoot him, the desk is SHUT. That is not a punishment bolted
     on; it is what "talk to the broker" has to mean once the broker is real.
     ---------------------------------------------------------------------- */
  let brokerPost = null;
  function deskPoint() { return (CBZ.cityMarina && CBZ.cityMarina.desk) ? CBZ.cityMarina.desk() : null; }
  function brokerBody() {
    const p = brokerPost;
    const b = p && p.ped;
    return (b && !b.dead) ? b : null;
  }
  function findMarinaBroker() {
    const d = deskPoint();
    const peds = CBZ.cityPeds;
    if (!d || !peds) return null;
    for (let i = 0; i < peds.length; i++) {
      const a = peds[i];
      if (!a || a.dead) continue;
      if (a._marinaRole !== "broker" && a.job !== "yacht broker") continue;
      const dx = a.pos.x - d.x, dz = a.pos.z - d.z;
      if (dx * dx + dz * dz < 12 * 12) return a;
    }
    return null;
  }
  function wireBroker() {
    if (brokerPost || !CBZ.cityStaffPost || !CBZ.cityStaffVenue) return;
    const d = deskPoint();
    if (!d) return;                       // no marina in this world: no brokerage
    CBZ.cityStaffVenue("boatyard", { stations: 1, note: "the sales desk" });
    brokerPost = CBZ.cityStaffPost({
      venue: "boatyard", id: "boatyard:broker", job: "yacht broker", archetype: "professional",
      x: d.x, z: CBZ.frontier ? d.z : d.z - 1.4, face: 0, pose: CBZ.frontier ? null : "table",
      // (Frontier has two harbours and one firm: he stands in the hut that is nearer to you, half a map from the other)
      at: CBZ.frontier ? function () { return deskPoint() || d; } : null,
      adopt: findMarinaBroker,
      opts: { wealth: 0.95, aggr: 0.04 },
    });
  }

  function deskTarget(px, pz) {
    if (C.BOAT_DEALER === false) return null;
    const d = deskPoint();
    if (!d) return null;
    const dx = d.x - px, dz = d.z - pz;
    if (dx * dx + dz * dz > 5.0 * 5.0) return null;
    return { x: d.x, z: d.z, name: "Cassaline Marine" };
  }
  // The driver's own vehicle is reached through Q. Touch exposes the same
  // orders above the exit button. Choosing a course never dispatches it.
  function atNavalHelm(c) {
    const p = CBZ.player;
    return !!(c && !c.dead && p?.driving && p._vehicle === c && !p.dead &&
      c.model?.naval && !c._navalMission && !CBZ.cityPaxAboard?.(c));
  }
  function navalOffer(c) {
    return atNavalHelm(c) && CBZ.navalLanding?.offer?.(c);
  }
  function navalOrders(c) {
    const offer = navalOffer(c), I = CBZ.interactions;
    if (!offer) return;
    const menu = (set, name) => {
      // Re-select the helm before the next step. A stationary driver may
      // still have eight cached interaction scans that predate this order.
      if (!CBZ.touchMode) I.choose({ t: c, kind: "vehicle:inside", layers: ["vehicle:inside"], d: 0 });
      I.then(c, set, { name, seat: true, armed: true, reach: 12, secs: 12 });
    };
    const cancel = { id: "naval-cancel", label: "Cancel" };
    function course(label, defend) {
      return { id: defend ? "naval-defense" : "naval-attack", label: asIs(label), head: true, fn: function () {
        if (!navalOffer(c)) return;
        menu([cancel, { id: "naval-confirm", label: "Confirm", harm: true, fn: function () {
          const live = navalOffer(c);
          if (live && (defend ? live.defenseLabel : live.attackLabel) === label) CBZ.navalLanding.begin(c, defend);
        } }], label);
      } };
    }
    menu([course(offer.attackLabel, false), course(offer.defenseLabel, true), cancel], "Naval orders");
  }
  function navalWords() {
    const c = CBZ.player?._vehicle;
    if (!atNavalHelm(c)) return null;
    const set = CBZ.navalCargoWords?.(c) || [];
    if (navalOffer(c)) set.push({ id: "naval-orders", label: asIs("Naval orders"), fn: () => navalOrders(c) });
    return set.length ? { name: c.model.name, set } : null;
  }
  navalWords.seated = true;
  (CBZ.dockWords = CBZ.dockWords || []).push(navalWords);

  function wireZone() {
    if (_zoneWired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    _zoneWired = true;
    const I = CBZ.interactions;
    // (what the broker does for you: BROKER_ASKS below. On his desk E asks,
    //  hold E is the second thing, the wheel is all of it; on the man himself
    //  the same asks are I J K L.)
    I.registerZone({
      id: "boatyard-desk", thumb: true, near: 3.4, kind: "boatbroker", radius: 5.0,
      find: deskTarget,
      options: BROKER_ASKS.map(function (a, i) {
        const o = { id: "boatyard-" + a.id, prio: 30 - i, forceYes: true, campaignSafe: true,
          label: function () { return asIs(a.label()); }, canShow: function () { return manned() && a.show(); }, onSelect: function () { a.run(); } };
        if (a.key === "e") o.slot = "e";
        else if (a.key === "hold") { o.slot = "e"; o.hold = true; }
        else o.wheel = true;
        return o;
      }),
    });
    if (I.describe) I.describe("boatbroker", function () {
      const manned = !brokerPost || !!brokerBody();
      return {
        label: "Cassaline Marine",
        note: manned ? "Brokerage & yard, hulls in the water, sea trials on request"
                     : "Desk unmanned, nobody left to sell you a boat",
      };
    });
    I.register("vehicle:inside", {
      id: "naval-orders", slot: "i", thumb: true, prio: 48, head: true, label: () => asIs("Naval orders"),
      canShow: c => !!navalOffer(c), onSelect: navalOrders,
    });
    // ANCHOR: the verb belongs to whoever is at the helm, jacked hull or not.
    I.register("vehicle:inside", {
      id: "boat-anchor", slot: "k",
      canShow: function (car, ctx) {
        if (C.BOAT_ANCHOR === false) return false;
        return !!(ctx && ctx.driving && ctx.vehicle === car && isMarineCar(car));
      },
      label: function (car) { return anchored(car) ? "Cast off" : nearHome(car) ? "Moor at home" : "Anchor"; },
      onSelect: function (car) { anchorToggle(car); },
    });
  }
  // 14.7 also re-tries the broker: marina.js builds at landmass order 66, so
  // its desk does not exist while this file is parsing, and a world rebuild
  // moves it. Both are one cheap null check per frame until they land.
  if (CBZ.onUpdate) CBZ.onUpdate(14.7, function () {
    if (!_zoneWired) wireZone();
    if (!brokerPost) wireBroker();
  });

  /* ============================================================
     7) THE BROKER'S PITCH — there is no listing screen.
        You ask the man about boats and he tells you ONE hull: what she is,
        how long, how fast, what she costs. Your answers are on him and on his
        desk: Buy her, Finance her, Something bigger, Something smaller.
        Walking off is no.
        Your own boats: he hands you the yard's sheet on them (city/paper.js:
        berth, what each costs a day, what is overdue) and will have one
        brought round, sell one, or take the dues.
        (This was a two-tab HTML panel, "[B] brokerage, [F] your fleet", with
        numbered rows.)
     ============================================================ */
  function kts(n) { return n ? Math.round(n) + " knots" : ""; }
  function ft(m) { return Math.round(m / M_PER_FT) + " feet"; }
  function asIs(s) { const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; }
  function brokerSay(text, secs) {
    const b = brokerBody();
    if (b && CBZ.citySay) { try { CBZ.citySay(b, text, null, { secs: secs || 3.2, force: true }); return true; } catch (e) {} }
    return false;
  }
  function flash(msg) { if (!brokerSay(msg)) note(msg, 2.4); }
  function manned() { return !brokerPost || !!brokerBody(); }
  const PITCH = { i: -1, t: -1e9 };
  function pitchLive() {
    if (PITCH.i < 0 || (CBZ.now || 0) - PITCH.t > 40000) return null;
    const d = deskPoint(), P = CBZ.player;
    if (d && P && P.pos && Math.hypot(P.pos.x - d.x, P.pos.z - d.z) > 9) { PITCH.i = -1; return null; }
    const list = catalog();
    return list.length ? list[PITCH.i % list.length] : null;
  }
  function pitchSay(e) {
    const have = owned(e.key);
    const bits = [ft(e.loa), kts(e.topKts)].filter(Boolean).join(", ");
    brokerSay(have ? "The " + e.label + ". She's yours already, at her berth." : "The " + e.label + ". " + bits + ". " + money(priceOf(e)) + " and she's in the water today.", 4);
  }
  function pitchStart() {
    const list = catalog();
    if (!list.length) { brokerSay("Nothing on the books this week."); return; }
    PITCH.i = 0; PITCH.t = CBZ.now || 0;
    pitchSay(list[0]);
  }
  // the next hull up the yard's list (dir 1: bigger) or down it (dir -1)
  function pitchNext(dir) {
    const list = catalog();
    if (list.length < 2) { brokerSay("She's the only hull in the yard."); return; }
    const k = PITCH.i + (dir < 0 ? -1 : 1);
    if (k < 0) { brokerSay("That's the smallest thing I sell."); return; }
    if (k >= list.length) { brokerSay("Nothing bigger than her on this coast."); return; }
    PITCH.i = k; PITCH.t = CBZ.now || 0;
    pitchSay(list[PITCH.i]);
  }
  function downOf(e) { return Math.round(priceOf(e) * DOWN_FRAC / 500) * 500; }
  function locate(rec) {
    const car = deliver(rec, { mark: true });
    if (car) { car._boatRec = rec; flash((rec.label || rec.name) + " is at her berth. I've marked it for you."); }
    else flash("There's no water free to put her in.");
  }
  // the yard's sheet on what you keep here
  function fleetPaper() {
    const K = CBZ.cityPaper, f = fleet();
    if (!f.length) { brokerSay("You don't keep a boat with us yet."); return; }
    brokerSay(totalArrears() > 0 ? "You're " + money(totalArrears()) + " behind on the dues." : "All paid up. " + money(fleetDaily()) + " a day for the lot.", 3.4);
    if (!K) return;
    const lines = [{ cols: ["HULL", "BERTH", "A DAY"], head: true }];
    for (const r of f) lines.push({ cols: [r.label || r.name, r.berthId || (liveHull(r) ? "afloat" : "laid up"), money(dailyCost(r))] });
    lines.push({ gap: 12 });
    lines.push({ k: "BERTHS AND UPKEEP", v: money(fleetDaily()) + " a day", big: true });
    if (totalArrears() > 0) lines.push({ k: "OVERDUE", v: money(totalArrears()) });
    K.show({ key: "fleet", org: "Cassaline Marine", title: "YOUR ACCOUNT", ink: "#1f4258", colw: [0.5, 0.25, 0.25], lines: lines,
      foot: "Hulls in arrears are held at the yard." });
  }
  // what you can say to the broker, best first
  const BROKER_ASKS = [
    { id: "buy", key: "e", label: function () { const e = pitchLive(); return "Buy " + money(e ? priceOf(e) : 0); },
      show: function () { const e = pitchLive(); return !!e && !owned(e.key); }, run: function () { const e = pitchLive(); if (e && buy(e.key)) PITCH.i = -1; } },
    { id: "ask", key: "e", label: function () { return "Ask about boats"; }, show: function () { return !pitchLive(); }, run: pitchStart },
    { id: "naval", key: "hold", label: () => "Military boats", show: () => !pitchLive() && catalog().some(e => e.military),
      run: function () {
        const list = catalog();
        const rows = list.filter(e => e.military).map(e => ({ id: "broker-" + e.key, say: true, label: asIs(e.label), fn: () => {
          PITCH.i = list.indexOf(e); PITCH.t = CBZ.now || 0; pitchSay(e);
        } }));
        CBZ.interactions.then(brokerBody() || deskPoint(), rows, { name: "Military boats", reach: 7 });
      } },
    { id: "next", key: "hold", label: function () { return "Show bigger"; }, show: function () { return !!pitchLive(); }, run: function () { pitchNext(1); } },
    { id: "prev", key: "wheel", label: function () { return "Show smaller"; }, show: function () { return !!pitchLive() && PITCH.i > 0; }, run: function () { pitchNext(-1); } },
    { id: "finance", key: "wheel", label: function () { const e = pitchLive(); return "Finance " + money(e ? downOf(e) : 0); },
      show: function () { const e = pitchLive(); return !!e && !owned(e.key) && !!bankLoan() && downOf(e) >= 1000; }, run: function () { const e = pitchLive(); if (e && financeBuy(e.key)) PITCH.i = -1; } },
    { id: "mine", key: "wheel", label: function () { return "See my boats"; }, show: function () { return fleet().length > 0; }, run: fleetPaper },
    { id: "dues", key: "wheel", label: function () { return "Pay dues " + money(totalArrears()); }, show: function () { return totalArrears() > 0; }, run: payArrears },
  ];
  for (let n = 0; n < 4; n++) {
    BROKER_ASKS.push({ id: "out" + n, key: "wheel", label: function () { const r = fleet()[n]; return r ? (liveHull(r) ? "Find " : "Fetch ") + (r.label || r.name) : ""; },
      show: function () { return !!fleet()[n]; }, run: function () { const r = fleet()[n]; if (r) locate(r); } });
    BROKER_ASKS.push({ id: "sell" + n, key: "wheel", label: function () { const r = fleet()[n]; return r ? "Sell " + (r.label || r.name) + " " + money(Math.round(r.price * SELL_FRAC)) : ""; },
      show: function () { return !!fleet()[n]; }, run: function () { const r = fleet()[n]; if (r) sell(r.key); } });
  }
  // the same asks on the man himself (a person's options are I J K L)
  function giveBrokerVerbs() {
    const I = CBZ.interactions, b = brokerBody();
    if (!b || b._boatVerbs || !I || !I.registerFor) return;
    b._boatVerbs = true;
    BROKER_ASKS.forEach(function (a, i) {
      I.registerFor(b, { id: "broker-" + a.id, prio: 90 - i, forceYes: true, campaignSafe: true,
        label: function () { return asIs(a.label()); }, canShow: function () { return a.show(); }, onSelect: function () { a.run(); } });
    });
  }
  CBZ.cityOpenBoatyard = function () { return false; };     // (there is no listing screen)

  /* ============================================================
     8) HOUSEKEEPING — reconcile owned records once in a while (cheap), and
        drop cached catalog/berth state on a world rebuild.
     ============================================================ */
  let _recT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(41.5, function (dt) {
    if (g.mode !== "city") return;
    _recT -= dt;
    if (_recT > 0) return;
    _recT = 4;
    catalog();      // idempotent; installs the SPECIAL_VEHICLES bridge early
    reconcile();
    giveBrokerVerbs();
  });
  CBZ.cityBoatyardReset = function () { _catalog = null; _lastDay = null; };

  /* ============================================================
     PUBLIC SURFACE — the contract's interface [E]
     ============================================================ */
  CBZ.boatOwned = function (key) { return owned(key); };
  CBZ.boatBuy = function (key) { return buy(key); };
  CBZ.boatBerth = function (key) {
    const rec = owned(key); if (!rec) return null;
    const b = berthOf(rec); if (!b) return null;
    return { x: b.x, z: b.z, heading: b.heading || 0, id: b.id };
  };
  CBZ.boatFleet = function () { return fleet().slice(); };
  CBZ.boatAnchorToggle = anchorToggle;
  CBZ.boatAnchored = anchored;
  CBZ.cityBoatUpkeepTick = upkeepTick;

  CBZ.cityBoatyard = {
    catalog: catalog, buy: buy, financeBuy: financeBuy, sell: sell,
    fleet: fleet, owned: owned, deliver: deliver, locate: locate,
    berthForModel: berthForModel, berthOf: berthOf,
    dailyCost: dailyCost, fleetDaily: fleetDaily, arrears: totalArrears, payArrears: payArrears,
    upkeepTick: upkeepTick, anchorToggle: anchorToggle, anchored: anchored,
    pitch: function () { return pitchLive(); }, asks: BROKER_ASKS,
  };
})();
