/* ============================================================
   city/zillow.js - the city-wide property + business MARKET (the ledger).

   Every lot in the city has a listing here: shops, residences, parks and
   gang-run derelicts, each with a live value. This file is the ledger and
   the transaction paths; it has NO screen of its own. You buy, finance,
   rent, sell and take over property in the world, through ONE flow:
     city/plots.js       the FOR SALE sign at the curb (buy / finance / take
                         over) and your own lot's address post (value,
                         mortgage, set as home, demolish, sell)
     city/realestate.js  the realtor's home ladder and a residence's door
                         (buy / finance / rent a home, the safehouse)
     city/phone_apps.js  the phone's Zillow app (city/phone.js draws it):
                         listings, buy / finance / sell, GPS, and a deed's
                         own actions (a Frontier survey lot's buildings)
   (The old [Z] DOM marketplace and the realty-office listings wall were
   two more screens over this same ledger; both are deleted.)

   • LEGAL property + businesses are FOR SALE. Buying a business hands you
     its building AND its trade, so it pays you rent / profit every cycle
     (minus property tax). Prices BREATHE with a macro market index AND with
     each district's gang control + heat — a real buy-low / sell-high flip.
   • DISTRICT CONTROL is the gang tie: property in a zone YOUR gang holds is
     cheaper to buy and yields MORE; rivals' zones cost a premium and earn
     less. Buying a district's property pushes your INFLUENCE there (helps the
     takeover), and you can SEIZE a property cheap once you control its zone.
   • ILLEGAL operations (Trap House, chop shop, gang turf) are listed for the
     "who's the biggest" empire ranking but can't be bought on the market —
     take them by force.

   Ownership is per-life (resets each run). A listing's BASE value is computed
   once when the city is built and memoised; the displayed value floats.

   Exposes: CBZ.cityZillow, CBZ.cityZillowReset, CBZ.cityOwnsLot,
            CBZ.cityZillowTick, CBZ.cityRealtyOwnedHomes.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const g = CBZ.game;
  const C = () => CBZ.CITY || {};

  // ---- balance knobs --------------------------------------------------------
  // Keep property as a steady long-term layer. Values and rent should not feel
  // like a slot machine pulsing every few seconds.
  const INCOME_TICK = 45;        // seconds between rent / business-profit payouts
  const TAX_PER_TICK = 0.00045;  // property tax per income tick (fraction of value)
  const SELL_CUT = 0.94;         // simple resale spread
  const YIELD = { residence: 0.0016, commercial: 0.0024, land: 0.0007, illegal: 0 };
  const PORTFOLIO_DRAG = 0.025;
  /* ---- RENT (a home you take BY THE WEEK) -----------------------------------
     It was taken every forty-five seconds: a studio sold for 2,500 cost 640
     dollars a day to rent, nobody asked for it, no save kept the lease, and one
     empty pocket put you out without a word. A week is seven of the sun's days,
     the first is paid on the step, and a person comes for the rest
     (city/landlady.js). Shops and land could be leased too, by a call nobody
     made: that is gone. */
  const WEEK = 7;
  // ---- RENT OUT (NPC tenants in property YOU own) --------------------------
  const TENANT_YIELD = { residence: 0.0032, commercial: 0.0045, land: 0.0012 };
  const VACANCY_BASE = 0;
  // ---- GANG-CONTROL economics (the takeover tie) ---------------------------
  // The whole point of the district chips: property in a zone YOUR gang holds is
  // cheaper to buy AND pays more rent (you run the block — protected, fewer
  // shakedowns); a RIVAL's zone is a premium to buy into and yields less (they
  // bleed you). Neutral is the baseline. Kept modest so the macro market still
  // dominates the price and rows stay legible, but big enough to FEEL the
  // takeover — owning your turf is a real edge, buying into a rival's is a tax.
  const CTRL = {
    mineBuy: 0.85,   minePay: 1.25,    // your turf: ~15% off, +25% yield
    rivalBuy: 1.20,  rivalPay: 0.80,   // rival turf: +20% to buy, −20% yield
    neutralBuy: 1.0, neutralPay: 1.0,
  };

  // the named business magnates who own the city's legit businesses & rentals
  const CORPS = [
    { id: "corp_castellano", name: "Don Castellano", color: 0x5b8bff },
    { id: "corp_vance",      name: "Marla Vance",    color: 0xf2c43d },
    { id: "corp_sterling",   name: "Rico Sterling",  color: 0x9b6bff },
    { id: "corp_okafor",     name: "Ada Okafor",     color: 0x49c46e },
    { id: "corp_petrov",     name: "Yuri Petrov",    color: 0xe88a3c },
    { id: "corp_zhang",      name: "Vivian Zhang",   color: 0x39d0c0 },
  ];
  const PLAYER = { id: "player", name: "You", color: 0x7ed957 };
  const CITYHALL = { id: "city", name: "City of Libertyville", color: 0x8a93a3 };
  const UNDERWORLD = { id: "underworld", name: "Unaffiliated Crew", color: 0xb0606e };

  // base $ value by business trade (× storeys × location × noise, below)
  const COMMERCIAL_BASE = {
    casino: 215000, bank: 130000, jewelry: 72000, carlot: 68000, hospital: 88000, guns: 46000,
    electronics: 40000, pharmacy: 36000, bar: 52000, security: 38000, realtor: 50000, gym: 30000,
    clothing: 28000, pawn: 25000, hardware: 22000, gas: 34000, food: 21000, barber: 17000,
  };
  const ILLEGAL_BASE = { drugs: 60000, chop: 44000 };   // street value of the operation
  const ILLEGAL_KINDS = { drugs: 1, chop: 1, abandoned: 1 };

  const KIND_LABEL = {
    bank: "Bank", jewelry: "Jeweler", carlot: "Auto Dealer", hospital: "Hospital",
    guns: "Gun Store", electronics: "Electronics", pharmacy: "Pharmacy", bar: "Nightclub", security: "Security Firm",
    realtor: "Realty Office", gym: "Gym", clothing: "Boutique", pawn: "Pawn Shop",
    hardware: "Hardware Store", gas: "Gas Station", food: "Diner", barber: "Barber Shop",
    drugs: "Trap House", chop: "Chop Shop", abandoned: "Gang Turf",
    tower: "Residence", park: "Parkland",
  };
  const STREETS = ["Maple Ave", "Oak St", "Sunset Blvd", "Vine St", "Lincoln Way",
    "Industrial Row", "Park Pl", "Harbor Way", "Crest Dr", "Madison Ave", "Dover Ln", "Kingsway"];

  const RES_FLAVOR = ["renovated", "sun-filled", "corner-unit", "loft-style", "park-view", "quiet-street", "modern", "classic"];
  const COM_FLAVOR = ["high-traffic", "established", "turnkey", "flagship", "well-known", "busy-corner"];

  /* ---- WHAT IS NEVER SOLD ---------------------------------------------------
     The public's own buildings and ground: nobody has a price for the
     courthouse, the sheriff's office or the park, on a board, on the phone or
     across the agent's desk. Buying, financing, renting and taking over all
     ask this first. (A sheriff's office is written down as a "security" trade:
     its name says what it is.) */
  const PUBLIC_KINDS = {
    cityhall: 1, cityannex: 1, federal: 1, courthouse: 1, postoffice: 1, dmv: 1, library: 1, museum: 1, school: 1,
    firestation: 1, hospital: 1, police: 1, sheriff: 1, prison: 1, park: 1, transit: 1, station: 1, airport: 1,
    church: 1, chapel: 1, cemetery: 1, monument: 1, memorial: 1, landmark: 1,
  };
  const LAW_NAME = /\b(sheriff|marshal|police|constable|rangers?)\b/i;
  function publicLot(lot) {
    if (!lot) return false;
    const b = lot.building || null, kind = lot.kind || "", trade = (b && b.shop && b.shop.kind) || "";
    if (PUBLIC_KINDS[kind] || PUBLIC_KINDS[trade]) return true;
    if (b && b.owner && (b.owner.type === "city" || b.owner.type === "state")) return true;
    return (kind === "security" || trade === "security" || kind === "cabin") && LAW_NAME.test((b && b.name) || "");
  }

  // ---- per-lot deterministic RNG (stable value/address across opens) ---------
  function lotRng(lot, idx) {
    let s = (((lot.i | 0) + 1) * 73856093) ^ (((lot.j | 0) + 1) * 19349663)
      ^ ((Math.round(lot.cx || 0) + 4096) * 83492791) ^ ((idx + 7) * 2654435761);
    s = s >>> 0;
    return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  }
  function round500(n) { n = +n; if (!isFinite(n)) n = 0; return Math.max(0, Math.round(n / 500) * 500); }
  function round5(n) { n = +n; if (!isFinite(n)) n = 0; return Math.max(0, Math.round(n / 5) * 5); }
  function money(n) { n = Math.round(+n); if (!isFinite(n)) n = 0; return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString(); }
  function corpFor(rnd) { return CORPS[(rnd() * CORPS.length) | 0]; }
  function ownerInfo(id) {
    if (id === "player") return PLAYER;
    if (id === "city") return CITYHALL;
    if (id === "underworld") return UNDERWORLD;
    const c = CORPS.find((x) => x.id === id);
    if (c) return c;
    const gd = (C().gangs || []).find((x) => x.id === id);
    if (gd) {
      const live = (CBZ.cityGangs || []).find((x) => x.id === gd.id);
      return { id: gd.id, name: gd.name + (live && live.bossName ? " — " + live.bossName : ""), color: gd.color };
    }
    // a live gang that isn't in config (e.g. the player gang treated as a gang)
    const live = (CBZ.cityGangs || []).find((x) => x.id === id);
    if (live) return { id, name: live.name || "Crew", color: live.color || 0xb0606e };
    return UNDERWORLD;
  }

  // ---- GANG / DISTRICT CONTROL helpers --------------------------------------
  // Resolve who controls the ZONE a lot sits in (the takeover meta). Returns a
  // gang id ("player" if your gang holds it) or null (neutral / contested).
  function zoneOf(rec) {
    if (!CBZ.cityZoneAt) return null;
    return CBZ.cityZoneAt(rec.lot.cx || 0, rec.lot.cz || 0) || null;
  }
  function zoneOwnerOf(rec) {
    const z = zoneOf(rec);
    if (z) return z.owner || null;
    return CBZ.cityZoneOwner ? CBZ.cityZoneOwner(rec.lot.cx || 0, rec.lot.cz || 0) : null;
  }
  function myGangId() { return (g.playerGang && g.playerGang.founded) ? g.playerGang.id : null; }
  // control class for a listing: "mine" | "rival" | "neutral". Cached per-lot
  // with a short TTL — zone ownership shifts slowly (the takeover director runs
  // on its own clock), so recomputing it every frame for every listing would be
  // wasteful on phones. CBZ.now is ms; refresh the cache ~every 2s.
  let _ctrlAt = -1e9, _ctrlSig = "";
  function controlClass(rec) {
    const now = (CBZ.now != null) ? CBZ.now : 0;
    // bust the cache on a TTL OR whenever the player's gang / its turf changes
    // (founding a gang or claiming a block can flip a district to "yours").
    const pg = g.playerGang;
    const sig = (pg && pg.founded ? pg.id + ":" + (pg.turf ? pg.turf.length : 0) : "-");
    if (now - _ctrlAt > 1500 || sig !== _ctrlSig) {
      _ctrlAt = now; _ctrlSig = sig;
      const r = reg(); if (r) for (const x of r.listings) x._ctrl = null;
    }
    if (rec._ctrl) return rec._ctrl;
    const owner = zoneOwnerOf(rec);
    const mine = myGangId();
    let c = "neutral";
    if (owner) { if ((mine && owner === mine) || owner === "player") c = "mine"; else c = "rival"; }
    rec._ctrl = c;
    return c;
  }
  function ctrlBuyMul(rec) { const c = controlClass(rec); return c === "mine" ? CTRL.mineBuy : c === "rival" ? CTRL.rivalBuy : CTRL.neutralBuy; }
  function ctrlPayMul(rec) { const c = controlClass(rec); return c === "mine" ? CTRL.minePay : c === "rival" ? CTRL.rivalPay : CTRL.neutralPay; }
  // short, glanceable district chip for a row

  function pushInfluence(rec) {
    rec._ctrl = null;
  }

  // ---- build the static registry once, memoised on the arena -----------------
  // A search tries thousands of frontages against the same road network.
  // Keep a local index for that pass only, including the new plots as they
  // are claimed. Use the original exact overlap checks *before* asking for
  // nine water samples and five floor heights on an already occupied site.
  CBZ.cityParcelFilter = function (A, lots, landLots) {
    const cells = new Map();
    const cell = n => Math.floor(n / 96);
    const key = (i, j) => i * 65536 + j;
    const add = (x, z, w, d, road) => {
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(w) || !Number.isFinite(d)) return;
      const box = { x, z, w, d, road };
      for (let i = cell(x - w); i <= cell(x + w); i++) {
        for (let j = cell(z - d); j <= cell(z + d); j++) {
          const k = key(i, j);
          let list = cells.get(k);
          if (!list) cells.set(k, list = []);
          list.push(box);
        }
      }
    };
    for (const r of A.roads || []) {
      const half = (r.w || 14) / 2 + 3, length = (r.len || 100) / 2 + 3;
      add(r.x, r.z, r.vertical ? half : length, r.vertical ? length : half, r);
    }
    for (const q of (CBZ.highwayBoards && CBZ.highwayBoards.list) || []) add(q.x, q.z, 8, 8, null);   // (no board stands on land that is for sale)
    let placed = 0;
    return function (cx, cz, w, d, skipRoad) {
      if (!Number.isFinite(cx) || !Number.isFinite(cz) || !Number.isFinite(w) || !Number.isFinite(d)) return false;
      while (placed < lots.length) {
        const l = lots[placed++];
        add(l.cx, l.cz, (l.w || 24) / 2 + 3, (l.d || 24) / 2 + 3, null);
      }
      const hw = w / 2 + 4, hd = d / 2 + 4;
      for (let i = cell(cx - hw); i <= cell(cx + hw); i++) {
        for (let j = cell(cz - hd); j <= cell(cz + hd); j++) {
          const list = cells.get(key(i, j));
          if (!list) continue;
          for (const b of list) {
            if (b.road && b.road === skipRoad) continue;
            if (Math.abs(cx - b.x) < hw + b.w && Math.abs(cz - b.z) < hd + b.d) return false;
          }
        }
      }
      for (const r of A.regions || []) {
        if (!r || r.kind !== "rect") continue;
        if (r.biome === "airport" || r.biome === "military" || r.biome === "prison" || r.biome === "speedway") {
          if (cx + hw > r.minX - 10 && cx - hw < r.maxX + 10 && cz + hd > r.minZ - 10 && cz - hd < r.maxZ + 10) return false;
        }
      }
      for (const l of landLots) {
        if (Math.abs(cx - l.cx) < hw + l.w / 2 + 12 && Math.abs(cz - l.cz) < hd + l.d / 2 + 12) return false;
      }
      if (CBZ.cityWaterAt) {
        try {
          for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
            if (CBZ.cityWaterAt(cx + sx * hw * 0.85, cz + sz * hd * 0.85)) return false;
          }
        } catch (e) {}
      }
      if (CBZ.floorAt) {
        try {
          const y0 = +CBZ.floorAt(cx, cz);
          if (!isFinite(y0) || y0 < -0.5 || y0 > 35) return false;
          for (const p of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            const yc = +CBZ.floorAt(cx + p[0] * hw * 0.7, cz + p[1] * hd * 0.7);
            if (!isFinite(yc) || Math.abs(yc - y0) > 1.6) return false;
          }
        } catch (e) {}
      }
      return true;
    };
  };
  CBZ.cityClearParcel = function (A, lots, landLots, cx, cz, w, d, skipRoad) {
    return CBZ.cityParcelFilter(A, lots, landLots)(cx, cz, w, d, skipRoad);
  };

  function ensureRegistry() {
    const A = CBZ.city && CBZ.city.arena;
    if (!A) return null;
    if (A.realty) return A.realty;

    const center = A.center || { x: 0, z: 0 };
    // Keep legacy parcel ids stable when the outskirts grow.
    const mainland = A.lots || [];
    const lots = [].concat(mainland.filter(l => !l.outskirtsId), (A.annex && A.annex.lots) || [],
      mainland.filter(l => l.outskirtsId));
    let maxD = 1;
    for (const l of lots) { const d = Math.hypot((l.cx || 0) - center.x, (l.cz || 0) - center.z); if (d > maxD) maxD = d; }

    const listings = [], byId = {};
    lots.forEach((lot, idx) => {
      const rnd = lotRng(lot, idx);
      const b = lot.building || null;
      const kind = lot.kind || (b && b.shop && b.shop.kind) || "land";
      const storeys = Math.max(1, (b && b.storeys) || 1);
      const island = lot.district === "island";
      const dist = Math.hypot((lot.cx || 0) - center.x, (lot.cz || 0) - center.z);
      const loc = 1 + 0.55 * (1 - Math.min(1, dist / maxD));   // 1.0 (edge) .. 1.55 (downtown)
      const noise = 0.9 + rnd() * 0.2;

      let category, legal = true, value = 0, business = null, ownerId, name;

      if (kind === "park") {
        category = "land";
        const area = (lot.w || 30) * (lot.d || 30);
        value = round500((18000 + area * 90) * loc * noise);
        name = "Public Park";
        ownerId = "city";
      } else if (ILLEGAL_KINDS[kind]) {
        category = "illegal"; legal = false;
        if (kind === "abandoned") {
          const st = b && b.stash;
          value = round500((14000 + storeys * 7000 + (st ? st.cash * 6 : 0)) * loc * noise);
          name = "Derelict Block";
          business = { name: "Gang Turf", kind: "abandoned" };
        } else {
          value = round500((ILLEGAL_BASE[kind] || 40000) * (0.85 + storeys * 0.15) * loc * noise);
          name = (b && b.name) || KIND_LABEL[kind] || "Illegal Business";
          business = { name, kind };
        }
        ownerId = "underworld";
      } else if (b && b.shop || COMMERCIAL_BASE[kind] || kind === "gas" || kind === "carlot" || b && !b.home && /^(vacant|office)$/.test(kind)) {      // (an empty shop, a warehouse, a tower of offices: nobody lives there)
        category = "commercial";
        const base = COMMERCIAL_BASE[kind] || 30000;
        value = round500(base * (0.8 + 0.22 * storeys) * loc * noise);
        name = (b && b.name) || KIND_LABEL[kind] || "Business";
        business = { name, kind };
        ownerId = corpFor(rnd).id;
      } else {
        category = "residence";
        const home = b && b.home;
        // LISTED ladder rungs price at (near) their config figure so each LEVEL
        // reads as a clean, distinct number — no slot-machine variance on a buy
        // you're meant to recognise. Filler apartments keep the old estimate.
        if (home && home.listed) value = round500(home.price);
        else if (home && home.price > 0) value = round500(home.price * (0.95 + rnd() * 0.18));
        else value = round500((9000 * storeys + (lot.w || 24) * (lot.d || 24) * 22) * loc * noise);
        name = (home && home.listed && home.name) || (b && b.name) || (island ? "Island Tower" : "Apartments");
        ownerId = corpFor(rnd).id;
      }
      if (!(value > 0)) value = round500(8000 * loc);   // never NaN / zero

      // the number on the building's own door (city/facade_openings.js), so the
      // listing and the brass digits by the front door agree
      const num = (b && b.houseNumber) || (lot.address && lot.address.num) || (100 + (((lot.i | 0) * 17 + (lot.j | 0) * 7 + idx * 3) % 89) * 10);
      // the street its door is on (city/downtown_plan.js lot.address), else a name off the list
      const street = (lot.address && lot.address.street) || STREETS[(idx + (lot.i | 0)) % STREETS.length];
      const addr = lot.streetAddress || num + " " + street + (island ? ", Bay Island" : "");

      // ---- read buildings.js's owner stamp (may be ABSENT on annex lots) ------
      // EVERY building carries lot.building.owner = {type, id, name, buyable}.
      // We surface WHO occupies it and use its `buyable` flag to curate the
      // market: only a meaningful subset is on sale; the rest are owner-occupied
      // (still ranked for the empire board, just not listed FOR SALE). Guard the
      // read — annex lots / parks may not be stamped.
      const stamp = (b && b.owner) || null;
      const occupant = stamp && stamp.name ? stamp.name : null;     // human-readable holder
      const occType = stamp && stamp.type ? stamp.type : null;       // business|landlord|gang|city|player
      // Homes, businesses and land can be bought, and a gang's operation bought
      // out (or taken for 35% on turf you hold). Not the public's own, and not
      // a house whose owner says no (lot.private, until lot.forSale:
      // frontier/renner.js, vane_will.js).
      const isPublic = publicLot(lot);
      if (isPublic) ownerId = "city";
      // Nor beds that go with a post ("Guards' Quarters"), nor a business whose owner says no (city/motel.js).
      const house = b && category === "residence" ? String(b.name || "") : "", hotel = HOTEL.test(house);
      const marketable = !isPublic && (!lot.private || !!lot.forSale) && !QUARTERS.test(house) && !(category === "commercial" && stamp && stamp.type === "business" && stamp.buyable === false);

      const flavor = category === "residence" ? RES_FLAVOR[(rnd() * RES_FLAVOR.length) | 0]
        : category === "commercial" ? COM_FLAVOR[(rnd() * COM_FLAVOR.length) | 0] : "";
      const home = (b && b.home) || null;
      const rec = {
        id: lot.outskirtsId || "p" + idx,
        lot, idx, district: island ? "island" : "downtown",
        kind, category, legal, base: value, value, name, address: addr,
        beds: (home && home.beds) || 0,
        sqft: (home && home.sqft) || 0,
        homeTier: (home && home.tier) || 0,
        homeListed: !!(home && home.listed),
        flagship: !!(home && home.flagship),
        blurb: (home && home.blurb) || "",
        storeys, business, flavor,
        occupant, occType, marketable, isPublic, hotel,
        beta: 0.7 + rnd() * 0.6,            // stable per-lot market "beta"
        initialOwnerId: ownerId, ownerId,
        initialLegal: legal, initialCategory: category,   // restored on per-life reset
        boughtAt: 0,                        // what YOU paid (flip P&L)
        rent: round5(value * (YIELD[category] || 0)),
      };
      listings.push(rec); byId[rec.id] = rec;
    });

    // ---- OPEN BUILDABLE LAND PARCELS (flat clear land great for Hangars/Garages)
    // Discovers clear, dry, flat open land parcels across the map (airport edge,
    // countryside, desert mesa, coastal flats, industrial fringes, plus vacant
    // suburb parcels) so players can buy raw land and immediately build a hangar,
    // garage, helipad, or full compound with zero demolition needed.
    const landLots = [];
    const landOk = CBZ.cityParcelFilter(A, lots, landLots);
    const addLandParcel = function (idKey, name, addr, cx, cz, w, d, price, blurb, side) {
      if (byId[idKey]) return;
      const lot = {
        cx: Math.round(cx), cz: Math.round(cz), w: w, d: d,
        kind: "land", isLandParcel: true, demolished: true, district: "land",
        building: { name: name, kind: "land", park: true, ox: Math.round(cx), oz: Math.round(cz), w: w, d: d },
      };
      if (side != null) { lot.side = side; lot.building.side = side; }
      if (!CBZ.frontier) {
        // The land deed and the roadside board share a destination. It stays
        // outside the building after the parcel is developed.
        const s = side ?? 1, nx = [0,0,-1,1][s], nz = [-1,1,0,0][s];
        const reach = (nx ? w : d)/2 - 1.3;
        const x = lot.cx + nx*reach - nz*9, z = lot.cz + nz*reach + nx*9;
        lot.signAt = {x,z,yaw:Math.atan2(nx,nz)};
        lot.building.door = {x,z};
      }
      const rec = {
        id: idKey, lot: lot, idx: -1, district: "land",
        kind: "land", category: "land", legal: true,
        base: price, value: price, name: name, address: addr,
        beds: 0, sqft: Math.round(w * d * 10.76), homeTier: 0, homeListed: false, flagship: false,
        blurb: blurb || ("Flat " + w + "x" + d + "m buildable land — ready for a Hangar, Garage, or Compound."),
        storeys: 0, business: null, flavor: "Clear graded parcel — build ready",
        occupant: "County Land Trust", occType: "landlord", marketable: true,
        beta: 0.9, initialOwnerId: "city", ownerId: "city",
        initialLegal: true, initialCategory: "land", boughtAt: 0, rent: 0,
      };
      landLots.push(lot);
      listings.push(rec);
      byId[idKey] = rec;
    };
    // Probe clean buildable land parcels around key regions (airfield fringe,
    // east/west/north/south outskirts, desert, farm, coast)
    const airR = (A.regions || []).find(function (r) { return r && r.biome === "airport" && r.kind === "rect"; });
    const seedSpecs = [
      { id: "land_airfield", name: "Airfield Road Hangar Parcel", addr: "100 Runway Access Rd", w: 42, d: 42, price: 95000,
        cx: airR ? airR.maxX + 60 : center.x + 260, cz: airR ? (airR.minZ + airR.maxZ) * 0.5 : center.z + 240,
        blurb: "Wide flat 42x42m aviation parcel beside the airport — ideal for a private Hangar." },
      { id: "land_north_meadow", name: "North Ridge Acreage", addr: "420 North Ridge Rd", w: 42, d: 42, price: 65000,
        cx: center.x - 40, cz: center.z - 260, blurb: "Open 42x42m flat land on the north edge — room for Hangar + Garage." },
      { id: "land_east_flats", name: "Eastside Industrial Pad", addr: "880 Harbor Beltway", w: 36, d: 36, price: 78000,
        cx: center.x + 280, cz: center.z - 40, blurb: "Graded 36x36m commercial-zoned pad ready for garages or a hangar." },
      { id: "land_west_ranch", name: "West Valley Ranch Lot", addr: "1450 West Valley Pkwy", w: 48, d: 48, price: 85000,
        cx: center.x - 320, cz: center.z + 60, blurb: "Huge 48x48m open estate lot — plenty of room for planes, tanks & compound." },
      { id: "land_south_coast", name: "South Bay Flatlands", addr: "210 Coastal Hwy", w: 36, d: 36, price: 110000,
        cx: center.x + 120, cz: center.z + 300, blurb: "Clear coastal 36x36m parcel near the bay — ready to build." },
      { id: "land_desert_mesa", name: "Redrock Desert Airstrip Lot", addr: "770 Mesa Route 9", w: 48, d: 48, price: 52000,
        cx: center.x + 620, cz: center.z - 380, blurb: "Wide-open 48x48m desert floor — affordable private hangar land." },
      { id: "land_country_acres", name: "Countryside Homestead Acres", addr: "305 Cloverfield Ln", w: 48, d: 48, price: 48000,
        cx: center.x - 520, cz: center.z - 420, blurb: "Quiet 48x48m countryside pasture — build a private airstrip hangar & garage." },
      { id: "land_harbor_strip", name: "Portside Logistics Parcel", addr: "640 Docklands Way", w: 36, d: 36, price: 92000,
        cx: center.x - 240, cz: center.z + 280, blurb: "Flat 36x36m portside lot — fast access to roads and runways." },
    ];
    function roadDist(r, px, pz) {
      const hl = r.len / 2;
      const dx = r.vertical ? Math.abs(px - r.x) : Math.max(0, Math.abs(px - r.x) - hl);
      const dz = r.vertical ? Math.max(0, Math.abs(pz - r.z) - hl) : Math.abs(pz - r.z);
      return Math.hypot(dx, dz);
    }
    function roadSideSpot(sp) {
      const minLen = Math.max(sp.w, sp.d) + 18;
      const cands = (A.roads || []).filter(function (r) {
        return r && isFinite(r.x) && isFinite(r.z) && isFinite(r.len) &&
          r.len >= minLen && !r.elevated && !r.ramp && !r.bridge && !r.median &&
          roadDist(r, sp.cx, sp.cz) <= 950;
      }).sort(function (a, b) {
        return roadDist(a, sp.cx, sp.cz) - roadDist(b, sp.cx, sp.cz) ||
          Math.hypot(a.x - sp.cx, a.z - sp.cz) - Math.hypot(b.x - sp.cx, b.z - sp.cz);
      });
      const metros = (CBZ.metroCities || []).concat(CBZ.metroCountryside || []);
      for (let i = 0; i < cands.length; i++) {
        const r = cands[i];
        const limit = r.len / 2 - Math.max(sp.w, sp.d) / 2 - 9;
        if (limit < 0) continue;
        const offset = (r.w || 10) / 2 + 3.5 + (r.vertical ? sp.w : sp.d) / 2;
        const proj = r.vertical ? sp.cz - r.z : sp.cx - r.x;
        const base = Math.max(-limit, Math.min(limit, Math.round(proj / 12) * 12));
        for (let t = 0; t <= limit * 2; t += 12) {
          const offs = t === 0 ? [0] : [t, -t];
          for (let oi = 0; oi < offs.length; oi++) {
            const along = base + offs[oi];
            if (along < -limit || along > limit) continue;
            for (const sign of [-1, 1]) {
              const tx = r.vertical ? r.x + sign * offset : r.x + along;
              const tz = r.vertical ? r.z + along : r.z + sign * offset;
              if (!landOk(tx, tz, sp.w, sp.d, r)) continue;
              if (CBZ.cityGroundHeightAt) {
                let flat = true;
                for (const ux of [-0.4, 0, 0.4]) for (const uz of [-0.4, 0, 0.4]) {
                  if (Math.abs(+CBZ.cityGroundHeightAt(tx + ux * sp.w, tz + uz * sp.d) || 0) > 0.25) flat = false;
                }
                if (!flat) continue;
              }
              if (CBZ.metroPointOpen && metros.length) {
                let open = true;
                for (const m of metros) {
                  const b = m && m.plan && m.plan.bounds;
                  if (b && (tx + sp.w / 2 < b.minX - 4 || tx - sp.w / 2 > b.maxX + 4 || tz + sp.d / 2 < b.minZ - 4 || tz - sp.d / 2 > b.maxZ + 4)) continue;
                  for (const ux of [-0.45, 0, 0.45]) for (const uz of [-0.45, 0, 0.45]) {
                    if (!CBZ.metroPointOpen(m, tx + ux * sp.w, tz + uz * sp.d, 2)) { open = false; break; }
                  }
                  // (a shop's car park, a park, a square and a school's field are open ground, but not for sale)
                  for (const k of ["parking", "parks", "plazas"]) for (const g of (m.plan && m.plan[k]) || [])
                    if (g.x0 < tx + sp.w / 2 && g.x1 > tx - sp.w / 2 && g.z0 < tz + sp.d / 2 && g.z1 > tz - sp.d / 2) open = false;
                  if (!open) break;
                }
                if (!open) continue;
              }
              if ((CBZ.colliders || []).some(c => c.maxX > tx - sp.w / 2 && c.minX < tx + sp.w / 2 && c.maxZ > tz - sp.d / 2 && c.minZ < tz + sp.d / 2)) continue;
              return { x: tx, z: tz, side: r.vertical ? (sign > 0 ? 2 : 3) : (sign > 0 ? 0 : 1) };
            }
          }
        }
      }
      return null;
    }
    if (CBZ.frontier) {
      if (CBZ.frontier.level>=3) for(const p of CBZ.frontier.plots) {
        addLandParcel(p.id,p.label,p.label,p.x,p.z,48,48,p.price,"Surveyed building site",p.side);
        // The deed knows its survey (frontier/life.js: what stands on it, what
        // can be built) and its frontage: GPS stops at the drive, with the board
        // that sells it on one side and the owner's post on the other (city/plots.js).
        const lot = byId[p.id].lot;
        lot.survey = p;
        if (p.front) lot.building.door = { x: p.front.x, z: p.front.z };
        if (p.post) lot.postAt = p.post;
        if (p.sign) lot.signAt = p.sign;
      }
    } else for (let s = 0; s < seedSpecs.length; s++) {
      const sp = seedSpecs[s];
      const spot = roadSideSpot(sp);
      let fx = spot ? spot.x : null, fz = spot ? spot.z : null;
      const side = spot ? spot.side : null;
      // Spiral outward from the target anchor in 28 m steps as fallback if no roadside spot fits
      for (let rad = 0; rad <= 420 && fx == null; rad += 28) {
        const steps = rad === 0 ? 1 : 12;
        for (let k = 0; k < steps; k++) {
          const ang = (k / steps) * Math.PI * 2;
          const tx = sp.cx + Math.cos(ang) * rad, tz = sp.cz + Math.sin(ang) * rad;
          if (landOk(tx, tz, sp.w, sp.d)) { fx = tx; fz = tz; break; }
        }
      }
      if (fx != null) addLandParcel(sp.id, sp.name, sp.addr, fx, fz, sp.w, sp.d, sp.price, sp.blurb, side);
    }

    // lot -> listing, so "is this lot mine" is O(1) for the map, the build
    // gate and the sale signs (it was a linear find over every listing).
    const byLot = new Map();
    for (const rec of listings) byLot.set(rec.lot, rec);
    openMarket(listings);
    A.realty = { listings, byId, byLot, landLots };
    return A.realty;
  }

  /* ---- WHAT IS ON THE MARKET TODAY -------------------------------------------
     Any house can be bought by asking (the agent, the phone). A few are UP FOR
     SALE: those have the agency's board on the lawn (city/plots.js) and their
     picture in its window (city/realtor_office.js). A home that is the only one
     of its name always is, the mansions among them; of a street of the same
     villas about one in three, in a town about one house in six, none next door
     to another. A suburb deals its own (city/house_metro.js). The mark is
     lot.forSale either way. */
  const HOTEL = /\bhotel\b/i, QUARTERS = /\b(quarters|bunkhouse|bunk|staff|barracks)\b/i;       // (a hotel lets its rooms and is nobody's house)
  const SALE_SHARE = 0.16, STREET_SHARE = 0.3, SALE_GAP = 42;
  // a dwelling with its own front door and a lawn or a stoop to stand a board
  // on: not a block of flats, a hotel, or the beds of a post or a works
  function yardHome(lot) {
    const b = lot && lot.building; if (!b || !b.home || lot.demolished) return false;
    if (HOTEL.test(b.name || "") || QUARTERS.test(b.name || "") || /\b(tenement|walk-up|flats|apartments|buildings)\b/i.test(b.name || "")) return false;
    if (lot.outskirtsId) return true;
    const H = CBZ.cityHome, st = b.storeys | 0;
    if (H && H.isHouse && !H.isHouse(lot)) return false;
    return st <= 2 || (st === 3 && (b.w || 0) * (b.d || 0) <= 180);
  }
  function openMarket(listings) {
    const H01 = CBZ.hash01; if (typeof H01 !== "function") return;
    const towns = new Map(), streets = new Map();
    for (const rec of listings) {
      const lot = rec.lot;
      if (rec.category !== "residence" || !rec.marketable || lot.private || lot.metroHome || !yardHome(lot)) continue;
      const named = rec.homeListed || lot.outskirtsId, m = named ? streets : towns, t = named ? rec.name : String(lot.town || lot.district || ""), l = m.get(t);
      if (l) l.push(rec); else m.set(t, [rec]);
    }
    for (const m of [streets, towns]) for (const l of m.values()) {
      const roll = function (r) { return H01(r.lot.cx, r.lot.cz, 0x5a1e); };
      l.sort(function (a, b) { return roll(a) - roll(b); });
      const want = Math.max(1, Math.round(l.length * (m === streets ? STREET_SHARE : SALE_SHARE))), up = [];
      for (const r of l) {
        if (up.length >= want) break;
        if (up.some(function (q) { return Math.hypot(q.lot.cx - r.lot.cx, q.lot.cz - r.lot.cz) < SALE_GAP; })) continue;
        r.lot.forSale = true; up.push(r);
      }
    }
  }
  // has a board of its own: a home or a parcel, up for sale, and not sold
  function onMarket(rec) {
    if (!rec || !canBuy(rec)) return false;
    if (rec.lot.isLandParcel) return true;
    return !!rec.lot.forSale && yardHome(rec.lot);
  }

  /* ---- THE PARTICULARS, once: the phone, the board on the lawn and the card in
     the window all print the same beds, baths and floor area. */
  function factsOf(rec) {
    const lot = rec.lot, b = lot.building || {}, home = homeObj(rec);
    const raised = (lot.survey && lot.survey.building) || lot._raised || null;
    const land = !lot._homeLot && (rec.category === "land" || !!lot.isLandParcel), dwelling = rec.category === "residence" && !land;
    const w = lot.w || b.w || 20, d = lot.d || b.d || 20, storeys = (raised && raised.storeys) || rec.storeys || 1;
    const sqft = rec.sqft || Math.round((w * d * storeys * (dwelling ? 7.2 : 10.76)) / 50) * 50;
    const beds = !dwelling ? 0 : rec.beds || Math.max(1, Math.min(6, Math.round((w * d * storeys) / 145)));
    const baths = !dwelling ? 0 : (home && home.baths) || Math.max(1, Math.ceil(beds * 2 / 3), Math.min(9, Math.round(beds * 0.55 + Math.min(2.5, sqft / 3000))));   // (at least two to every three bedrooms; a house that has been counted says its own)
    const addr = String(rec.address || "").replace(/,\s*$/, "").trim(), name = String(nameOf(rec) || "").trim();
    return { id: rec.id, name: name, address: addr || name, named: !!name && name !== addr && !/^(house|home|apartments?|residence|island tower)\b/i.test(name),
      land: land, beds: beds, baths: baths, sqft: sqft, w: Math.round(w), d: Math.round(d), storeys: storeys,
      price: buyPriceOf(rec), owned: isOwned(rec), up: onMarket(rec) };
  }

  function reg() { return ensureRegistry(); }
  function ownedSet() { return (g.cityRealtyOwned = g.cityRealtyOwned || {}); }
  // (land with a house built on it is that house: city/homes.js)
  function houseOf(rec) { return rec.lot._homeLot || rec.lot; }
  function homeObj(rec) { const l = houseOf(rec); return l.building && l.building.home; }

  // ---- LIVE market value: base × macro index (beta) × district control ------
  function marketIndex() { const i = (CBZ.cityEcon && CBZ.cityEcon.propIndex) ? CBZ.cityEcon.propIndex() : 1; return isFinite(i) && i > 0 ? i : 1; }
  // raw Zestimate before the control/heat tilt (what the macro market says)
  function baseVal(rec) {
    const idx = marketIndex();
    const swing = 1 + (idx - 1) * (rec.beta || 1);
    return round500(((rec.base || rec.value || 0) + (CBZ.homes ? CBZ.homes.worth(rec.lot) : 0)) * Math.max(0.5, swing));
  }
  // displayed value: macro × district-control tilt. A district your gang holds
  // is HOTTER property (worth more once you control it — the flip reward); a
  // rival's district is depressed for you. Clamped so it never runs away.
  function mval(rec) {
    let v = baseVal(rec);
    const c = controlClass(rec);
    if (rec.legal) {
      if (c === "mine") v *= 1.12;          // your turf appreciates (control premium)
      else if (c === "rival") v *= 0.92;    // rival turf is discounted for you
    }
    rec.value = round500(v);
    return rec.value;
  }
  // the PRICE you actually pay to buy (value × your control discount/premium)
  function buyPriceOf(rec) { return round500(mval(rec) * ctrlBuyMul(rec)); }

  // ---- RENT (player renting FROM the market) --------------------------------
  // one lease: { rent: a week, paid: the first day not paid for, shut: the day the lock was changed }
  function rentals() { return (g.cityRentals = g.cityRentals || {}); }
  function isRenting(rec) { return !!rentals()[rec.id]; }
  const today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  // a week of it: seven nights at the motel for the smallest, less than that in proportion for a villa. (A town's plain houses say their own: home.rent)
  function rentFor(rec) { const h = homeObj(rec), v = mval(rec); return h && h.rent > 0 && !h.listed ? h.rent * 4 : round5(Math.min(v, 12000) * 0.08 + Math.max(0, v - 12000) * 0.04); }
  function weeksOwed(L) { const d = today(); return !L || d < L.paid ? 0 : Math.floor((d - L.paid) / WEEK) + 1; }

  // ---- FINANCE / mortgage (financed buys) -----------------------------------
  // A financed property is tracked in g.cityMortgages keyed by listing id. The
  // record is ONE of two shapes depending on whether the dedicated bank loan
  // ENGINE (bank.js → CBZ.cityBankLoan, contract [E]) is loaded:
  //   • LEGACY / self-contained: { balance, orig, rate } — zillow's own
  //     economyTick (below) accrues interest + auto-pays it. Used when bank.js
  //     isn't present (feature-detect), preserving today's behaviour exactly.
  //   • BANK-BACKED: { viaBank:true, loanId, orig, rate } — the loan lives in
  //     g.cityLoans and bank.js owns ALL accrual + auto-pay (its tick runs the
  //     amortization). Zillow keeps only a thin LINK so the property still reads
  //     as FINANCED and its live balance/equity/payoff resolve off the engine.
  // mortgageBalanceOf() is the single resolver both shapes flow through.
  function mortgages() { return (g.cityMortgages = g.cityMortgages || {}); }
  function mortgageOf(rec) { return mortgages()[rec.id] || null; }
  function bankLoan() { return CBZ.cityBankLoan || null; }   // the loan ENGINE, if wired
  // live balance of a property's debt, whichever shape it is. For a bank-backed
  // mortgage we read the engine's ledger; if that loan has been fully paid /
  // closed by bank.js we prune the stale link so the row flips back to OWNED.
  function bankLoanRec(loanId) {
    const bl = bankLoan(); if (!bl || loanId == null) return null;
    const list = (bl.list && bl.list()) || g.cityLoans || [];
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === loanId) return list[i];
    return null;
  }
  function mortgageBalanceOf(rec) {
    const m = mortgageOf(rec); if (!m) return 0;
    if (m.viaBank) {
      const lr = bankLoanRec(m.loanId);
      if (!lr) { delete mortgages()[rec.id]; return 0; }   // engine closed it → property is free & clear
      const bal = +(lr.balance != null ? lr.balance : lr.principal);
      return isFinite(bal) && bal > 0 ? bal : 0;
    }
    return Math.max(0, +m.balance || 0);
  }
  function mortgageRateOf(rec) {
    const m = mortgageOf(rec); if (!m) return FIN().rate;
    if (m.viaBank) { const lr = bankLoanRec(m.loanId); if (lr && isFinite(lr.rate)) return lr.rate; }
    return isFinite(m.rate) ? m.rate : FIN().rate;
  }
  function FIN() { return (CBZ.cityEcon && CBZ.cityEcon.FINANCE) || { minDownFrac: 0.2, rate: 0.06, minPaymentFrac: 0.04, maxLTV: 0.8 }; }
  function equity(rec) { return Math.max(0, mval(rec) - mortgageBalanceOf(rec)); }

  // ---- RENT OUT (NPC tenants in property YOU own) ---------------------------
  function tenants() { return (g.cityTenants = g.cityTenants || {}); }
  // (a house built on a lot has the lot's deed, no word of its own: city/homes.js)
  function isOwned(rec) { const h = rec._built ? null : homeObj(rec); return h ? !!h.owned : !!ownedSet()[rec.id]; }
  function isHome(rec) { return !!(g.cityHome && g.cityHome.lot === rec.lot); }

  function effOwnerId(rec) {
    if (isOwned(rec)) return "player";
    if (!rec.legal) {
      const live = rec.lot.building && rec.lot.building.gang;
      return live || rec.initialOwnerId || "underworld";
    }
    return rec.ownerId;
  }
  // another player of the room has it (net/netland.js): { n: his name }
  function taken(rec) { return CBZ.netLand && rec ? CBZ.netLand.of(rec.lot) : null; }
  function canBuy(rec) { return !!rec && !taken(rec) && !rec.isPublic && rec.marketable !== false && !rec.hotel && !isOwned(rec); }         // (whoever rents it may buy it; a hotel only lets its rooms)
  function canRent(rec) { return !!rec && !taken(rec) && rec.legal && rec.marketable !== false && rec.category === "residence" && !!homeObj(rec) && !isOwned(rec) && !isRenting(rec); }
  function canFinance(rec) { return canBuy(rec) && rec.legal && buyPriceOf(rec) >= 8000; }
  // A side-effect-FREE financing quote for a listing — what the realtor (and the
  // listing panel) preview before you commit. 20% down from FIN(); the rest
  // is the principal. If the bank loan ENGINE is wired we ask it for a pre-qual
  // (a non-binding offer with NO ctx flag so it doesn't book anything) to surface
  // the real rate / per-cycle payment / approval; otherwise we fall back to the
  // self-contained terms. Numbers only — `financeBuy` is the one that transacts.
  function financeQuote(rec) {
    if (!rec || !canFinance(rec)) return null;
    const f = FIN();
    const price = buyPriceOf(rec);
    const down = round500(price * f.minDownFrac);
    const principal = Math.max(0, price - down);
    const q = { price: price, down: down, principal: principal, rate: f.rate, payment: 0, approved: true, reason: "", viaBank: false };
    const bl = bankLoan();
    if (bl && bl.offer) {
      const o = bl.offer("mortgage", principal, { propertyId: rec.id, value: mval(rec), down: down, category: rec.category, kind: rec.kind, quote: true });
      if (o) {
        q.viaBank = true;
        q.approved = !!o.approved;
        if (o.reason) q.reason = o.reason;
        if (isFinite(o.rate)) q.rate = o.rate;
        if (isFinite(o.principal)) q.principal = o.principal;
        if (isFinite(o.payment)) q.payment = o.payment;
        if (isFinite(o.termTicks)) q.termTicks = o.termTicks;
      }
    }
    return q;
  }
  // which RIVAL gang currently HOLDS an illegal op (its live block-owner, else
  // the gang controlling its zone). Returns null if it's your own gang's block
  // (controlClass already grants "mine") or truly unclaimed turf.
  function holdingGangId(rec) {
    const mine = myGangId();
    const live = rec.lot.building && rec.lot.building.gang;
    if (live) return (live === mine || live === "player") ? null : live;
    const z = zoneOwnerOf(rec);
    return (z && z !== "player" && z !== mine) ? z : null;
  }
  const SEIZE_STANDING = 60;   // standing with the holding crew that lets you take over their op
  // An illegal op is takeable (not "off market" forever) only when you've earned
  // it through the takeover meta: you CONTROL its zone (your gang holds the
  // block — muscle it out) OR you're deep in the holding crew's good graces
  // (they hand it to a trusted ally). Otherwise it stays SEIZE-locked: ranked for
  // the empire board, but yours only by force in the world, not at a desk.
  function canSeize(rec) {
    if (rec.legal || rec.isPublic || isOwned(rec) || taken(rec)) return false;
    if (controlClass(rec) === "mine") return true;           // your gang runs this district
    const gid = holdingGangId(rec);
    if (gid && CBZ.cityGangStanding && CBZ.cityGangStanding(gid) >= SEIZE_STANDING) return true;
    return false;
  }
  function seizePrice(rec) { return round500(mval(rec) * 0.35); }

  // ---- transactions ---------------------------------------------------------
  // the last transaction's outcome, in words: the plots/realtor panels show it
  // when a buy they asked for did not close
  let lastMsg = "";
  function flash(msg) { lastMsg = msg; }

  // ---- persistence: mirror the portfolio into the world ledger --------------
  function persist() {
    if (!CBZ.cityWorldEnsure) return;
    const w = CBZ.cityWorldEnsure(); if (!w || !w.assets) return;
    const r = reg(); if (!r) return;
    const list = [];
    for (const rec of r.listings) {
      const owned = isOwned(rec), renting = isRenting(rec);
      if (!owned && !renting) continue;
      const m = mortgageOf(rec), t = tenants()[rec.id], bal = mortgageBalanceOf(rec);
      list.push({
        id: rec.id, name: rec.business ? rec.business.name : rec.name, address: rec.address,
        category: rec.category, kind: rec.kind, value: mval(rec),
        tenure: owned ? (m ? "financed" : "owned") : "rented",
        mortgage: Math.round(bal),
        rentedOut: !!(owned && !isHome(rec) && t && t.occupied),
        isHome: isHome(rec) || (renting && g.cityRentedHome === rec.id),
      });
    }
    w.assets.properties = list;
    /* THE PORTFOLIO ABOVE IS A REPORT, NOT A SAVE — every field in it is a
       formatted display string and nothing ever read one back, so a reload
       handed the deeds back to the corporations. That was survivable while a
       house was only a spawn point; it is not survivable now that a house is
       somewhere you can leave money (city/cashstore.js's floor safe keys its
       bags on rec.id), because the safe would outlive the ownership of the
       building it is in. The ids are what the game actually needs, they are
       deterministic per seed (`p<lotIndex>`), and they are two lines. */
    const own = [];
    for (const id in ownedSet()) if (ownedSet()[id]) own.push(id);
    w.assets.realtyOwned = own;
    // persist mortgages, purchase prices, and seized-to-legal conversions across reloads
    const morts = {}, bought = {}, seizedIds = [];
    for (const id in mortgages()) {
      const m = mortgages()[id];
      if (m && ownedSet()[id]) morts[id] = Object.assign({}, m);
    }
    for (const rec of r.listings) {
      if (!isOwned(rec)) continue;
      if (rec.boughtAt > 0) bought[rec.id] = Math.round(rec.boughtAt);
      if (rec.initialLegal === false && rec.legal) seizedIds.push(rec.id);
    }
    w.assets.realtyMortgages = morts;
    w.assets.realtyBoughtAt = bought;
    w.assets.realtySeized = seizedIds;
    // what each business is holding for you (the manager's envelope)
    const tk = {};
    for (const id in takings()) if (takings()[id] > 0 && ownedSet()[id]) tk[id] = Math.floor(takings()[id]);
    w.assets.takings = tk;
    // the roof you have by the week (no save kept it: a lease was gone with the page)
    const ls = {}; for (const id in rentals()) ls[id] = Object.assign({}, rentals()[id]);
    w.assets.realtyLeases = ls;
  }
  /* …and the other half. Hydration is idempotent and self-validating: an id
     that no longer matches a listing in THIS world is dropped rather than
     resurrected, so a save carried to a different seed cannot hand you a deed
     to a lot that does not exist. */
  let _hydrated = false;
  function hydrateOwned() {
    if (_hydrated) return;
    const r = reg(); if (!r) return;          // no arena yet — try again later
    _hydrated = true;
    if (!CBZ.cityWorldEnsure) return;
    let w = null;
    try { w = CBZ.cityWorldEnsure(); } catch (e) { w = null; }
    const ls = w && w.assets && w.assets.realtyLeases;
    if (ls && typeof ls === "object") for (const id in ls) { const rec = r.byId[id]; if (!rec || isOwned(rec) || !(ls[id].rent > 0) || rentals()[id]) continue; rentals()[id] = Object.assign({}, ls[id]); homeHere(rec); }
    const list = w && w.assets && w.assets.realtyOwned;
    if (!Array.isArray(list)) return;
    const set = ownedSet();
    const bought = (w.assets && w.assets.realtyBoughtAt) || {};
    const seizedSet = new Set((w.assets && Array.isArray(w.assets.realtySeized)) ? w.assets.realtySeized : []);
    for (let i = 0; i < list.length; i++) {
      const rec = r.byId[list[i]];
      if (!rec) continue;
      set[rec.id] = true; rec.ownerId = "player";
      if (bought[rec.id] > 0) rec.boughtAt = bought[rec.id];
      if (seizedSet.has(rec.id)) { rec.legal = true; rec.category = "commercial"; }
      takeResidence(rec);
    }
    const morts = w.assets && w.assets.realtyMortgages;
    if (morts && typeof morts === "object") {
      for (const id in morts) if (set[id] && morts[id]) mortgages()[id] = Object.assign({}, morts[id]);
    }
    const tk = w.assets.takings;
    if (tk && typeof tk === "object") for (const id in tk) if (set[id] && tk[id] > 0) takings()[id] = Math.floor(tk[id]);
  }

  /* WHICH HOUSES ARE YOURS, as PLACES, bought or by the week (`rented`; not one
     whose lock has been changed) — the seam city/cashstore.js consumes
     to put a floor safe inside a home you have without re-deriving
     one word of this file's ownership rules. Doors first (a safe belongs
     inside the threshold), lot centre as the fallback for a lot with no
     stamped door. */
  CBZ.cityRealtyOwnedHomes = function () {
    const r = reg(); if (!r) return [];
    const out = [];
    for (const rec of r.listings) {
      const L = rentals()[rec.id], own = isOwned(rec); if (rec.category !== "residence" || !own && (!L || L.shut != null)) continue;
      const b = houseOf(rec).building, d = (b && b.door) || null;
      out.push({
        id: rec.id, name: nameOf(rec), value: mval(rec),
        tier: rec.homeTier || 0, isHome: isHome(rec) || !own && g.cityRentedHome === rec.id, rented: !own,
        x: d ? d.x : rec.lot.cx, z: d ? d.z : rec.lot.cz,
        cx: rec.lot.cx, cz: rec.lot.cz, lot: rec.lot,
      });
    }
    return out;
  };

  function charge(amt) {
    amt = Math.max(0, Math.round(+amt) || 0);
    if (((g.cash || 0) + (g.cityBank || 0)) < amt) return false;
    let owe = amt; const fromCash = Math.min(g.cash || 0, owe);
    g.cash = (g.cash || 0) - fromCash; owe -= fromCash; if (owe > 0) g.cityBank = (g.cityBank || 0) - owe;
    return true;
  }

  // the flagship mega-tower penthouse (id "penthouse", the one home.flagship lot
  // BLD tags). Match on id (the cross-file handshake), flagship as a fallback.
  function isPenthouseHome(home) { return !!home && (home.id === "penthouse" || home.flagship === true); }
  // it is yours without a price: taken, or handed over (city/gangmansion.js)
  function give(lot) {
    const r = reg(), rec = r && r.listings.find(function (q) { return q.lot === lot; }); if (!rec || isOwned(rec)) return false;
    ownedSet()[rec.id] = true; rec.ownerId = "player"; rec.boughtAt = 0; rec.legal = true; takeResidence(rec); pushInfluence(rec); CBZ.city.addRespect(40); persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true;
  }
  function takeResidence(rec) {
    if (rec.category === "residence" && rec.lot.building && rec.lot.building.home) {
      const home = rec.lot.building.home;
      home.owned = true;
      if (!g.cityHome) setAsHome(rec, true);
      // APEX HOME: buying the penthouse — at the realtor OR straight off the [Z]
      // market — arms your airpower. The missile HELICOPTER comes parked on its
      // rooftop helipad (free with the home; Phase 3 spawns it there). The deck
      // HANGAR (→ F-22) stays a SEPARATE add-on bought at the safehouse menu.
      // Set here (the single buy/finance chokepoint) so both venues agree.
      if (isPenthouseHome(home)) {
        g.cityOwnsPenthouse = true;
        g.cityOwnsHeli = true;
        if (CBZ.city && CBZ.city.big) CBZ.city.big("The missile helicopter is yours, on the pad.");
      }
    }
  }

  // `direct` = an explicit realtor/door purchase (realestate.js routes home buys
  // here so there's ONE source of truth) — it bypasses the curated-market gate
  // because the realtor IS a legitimate sales venue for residences.
  function buy(id, direct) {
    const r = reg(); if (!r) return;
    const rec = r.byId[id]; if (!rec) return;
    if (rec.isPublic) { flash(rec.name + " belongs to the public. It is not for sale."); if (CBZ.sfx) CBZ.sfx("empty"); return; }
    { const o = taken(rec); if (o) { flash(rec.name + " is " + o.n + "'s.", "bad"); if (CBZ.sfx) CBZ.sfx("empty"); return; } }
    if (!rec.legal) {
      if (canSeize(rec)) return seize(id);
      // Direct buy (Zillow phone app / cash buyout): allow buying out illegal
      // properties at full market price and converting them into your empire!
      if (!direct) {
        flash(rec.name + " can only be seized cheaply if you hold the turf, or bought out via Zillow.", "bad");
        CBZ.city.note("Hold turf to seize at 35%, or buy it outright on Zillow.", 2.4); if (CBZ.sfx) CBZ.sfx("empty"); return;
      }
      if (isOwned(rec)) { flash("You already own " + rec.name + ".", "bad"); return; }
      const price = buyPriceOf(rec);
      if (((g.cash || 0) + (g.cityBank || 0)) < price) { flash("Need " + money(price) + " cash + bank to buy out.", "bad"); CBZ.city.note("Need " + money(price) + " to close.", 2); if (CBZ.sfx) CBZ.sfx("empty"); return; }
      charge(price);
      delete mortgages()[rec.id];
      ownedSet()[rec.id] = true; rec.ownerId = "player"; rec.boughtAt = price; rec.legal = true; rec.category = "commercial";
      pushInfluence(rec);
      CBZ.city.addRespect(Math.max(5, Math.min(40, Math.round(price / 8000))));
      flash("Bought out " + rec.name + " for " + money(price), "ok"); CBZ.city.big(rec.name + " is yours.");
      if (CBZ.sfx) CBZ.sfx("coin");
      persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return;
    }
    if (isOwned(rec)) { flash("You already own " + rec.name + ".", "bad"); return; }
    if (rec.lot && rec.lot.private && !rec.lot.forSale) { flash(rec.name + " is not for sale.", "bad"); if (CBZ.sfx) CBZ.sfx("empty"); return; }
    if (rec.marketable === false && !direct) {
      const oc = rec.occupant ? rec.occupant.split(" — ")[0] : "its owner";
      flash(rec.name + " isn't for sale · " + oc + " occupies it.", "bad");
      CBZ.city.note("That property is occupied and off the market.", 2); if (CBZ.sfx) CBZ.sfx("empty"); return;
    }
    if (isRenting(rec)) endRent(id);
    const price = buyPriceOf(rec);
    if (((g.cash || 0) + (g.cityBank || 0)) < price) { flash("Need " + money(price) + " cash + bank to close. Try financing.", "bad"); CBZ.city.note("Need " + money(price) + " to close.", 2); if (CBZ.sfx) CBZ.sfx("empty"); return; }
    charge(price);
    delete mortgages()[rec.id];
    ownedSet()[rec.id] = true; rec.ownerId = "player"; rec.boughtAt = price;
    takeResidence(rec);
    pushInfluence(rec);
    CBZ.city.addRespect(Math.max(1, Math.min(40, Math.round(price / 8000))));
    const headline = (rec.business ? "Acquired " + rec.business.name : "Bought " + rec.name);
    flash(headline + " for " + money(price), "ok"); CBZ.city.big(headline);
    if (CBZ.sfx) CBZ.sfx("coin");
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();

  }

  function seize(id) {
    const r = reg(); if (!r) return;
    const rec = r.byId[id]; if (!rec || !canSeize(rec)) { flash("That operation isn't yours to take over.", "bad"); return; }
    const price = seizePrice(rec);
    if (((g.cash || 0) + (g.cityBank || 0)) < price) { flash("Need " + money(price) + ".", "bad"); if (CBZ.sfx) CBZ.sfx("empty"); return; }
    charge(price);
    ownedSet()[rec.id] = true; rec.ownerId = "player"; rec.boughtAt = price; rec.legal = true; rec.category = "commercial";
    pushInfluence(rec);
    CBZ.city.addRespect(25);
    flash("You took over " + rec.name + " for " + money(price) + ".", "ok");
    CBZ.city.big("You took over " + rec.name);
    if (CBZ.sfx) CBZ.sfx("coin");
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();

  }

  // FINANCED BUY (contract [E] consumer side). 20% down from cash+bank; the
  // REMAINDER is financed. If the bank loan ENGINE is wired we route the loan
  // through it (real underwriting: it may decline, set its own rate/term, and it
  // owns the per-tick amortization + auto-pay against g.cityLoans). If bank.js
  // isn't present we fall back to the self-contained mortgage exactly as before,
  // so financing keeps working today. Either way the property is registered the
  // moment the down clears — the only difference is WHO services the debt.
  function financeBuy(id) {
    const r = reg(); if (!r) return;
    const rec = r.byId[id]; if (!rec) return;
    if (!canFinance(rec)) { flash("Can't finance that.", "bad"); return; }
    const f = FIN();
    const price = buyPriceOf(rec);
    const down = round500(price * f.minDownFrac);
    const principal = Math.max(0, price - down);
    if (((g.cash || 0) + (g.cityBank || 0)) < down) { flash("Need " + money(down) + " down to finance.", "bad"); CBZ.city.note("Need " + money(down) + " down.", 2); if (CBZ.sfx) CBZ.sfx("empty"); return; }

    const bl = bankLoan();
    let mort;   // the record we'll stamp once the down clears
    if (bl && bl.offer && bl.take) {
      // ---- bank.js underwrites the mortgage ----------------------------------
      const offer = bl.offer("mortgage", principal, { propertyId: rec.id, value: mval(rec), down: down, category: rec.category, kind: rec.kind });
      if (!offer || !offer.approved) {
        const why = (offer && offer.reason) ? offer.reason : "the bank declined the mortgage";
        flash("Mortgage declined · " + why + ".", "bad"); CBZ.city.note("Mortgage declined: " + why + ".", 2.4); if (CBZ.sfx) CBZ.sfx("empty"); return;
      }
      charge(down);   // the down comes out of pocket; the engine disburses the rest to escrow
      const loanId = bl.take(offer);
      const bal = +(offer.principal != null ? offer.principal : principal);
      // If the engine couldn't book the loan (no id back), DON'T silently forgive
      // the balance (that'd be a free-house exploit) — keep the debt on Zillow's
      // own books at the offered terms so the player still owes it.
      mort = (loanId != null)
        ? { viaBank: true, loanId: loanId, orig: bal, rate: isFinite(offer.rate) ? offer.rate : f.rate }
        : { balance: bal, orig: bal, rate: isFinite(offer.rate) ? offer.rate : f.rate };
    } else {
      // ---- fallback: self-contained mortgage (legacy, byte-identical) --------
      charge(down);
      mort = { balance: principal, orig: principal, rate: f.rate };
    }
    mortgages()[rec.id] = mort;
    ownedSet()[rec.id] = true; rec.ownerId = "player"; rec.boughtAt = price;
    takeResidence(rec);
    pushInfluence(rec);
    CBZ.city.addRespect(Math.max(1, Math.min(20, Math.round(down / 8000))));
    const owed = mortgageBalanceOf(rec);
    flash("Financed " + (rec.business ? rec.business.name : rec.name) + ": " + money(down) + " down, " + money(owed) + " owed.", "ok");
    CBZ.city.big("Loan approved for " + rec.name);
    if (CBZ.sfx) CBZ.sfx("coin");
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();

  }
  function payMortgage(id, frac) {
    const r = reg(); if (!r) return;
    const rec = r.byId[id]; const m = rec && mortgageOf(rec); if (!m) return;
    const balance = mortgageBalanceOf(rec);
    let pay = frac >= 1 ? balance : round500(balance * frac);
    pay = Math.min(pay, balance);
    if (pay <= 0) return;
    if (((g.cash || 0) + (g.cityBank || 0)) < pay) { flash("Need " + money(pay) + " to pay down.", "bad"); if (CBZ.sfx) CBZ.sfx("empty"); return; }
    if (m.viaBank) {
      // hand the extra principal to the loan engine (it debits cash/bank itself
      // via payExtra); don't double-charge here. Then resolve the live balance.
      const bl = bankLoan();
      if (bl && bl.payExtra) bl.payExtra(m.loanId, pay);
      const left = mortgageBalanceOf(rec);   // re-reads the engine (prunes if closed)
      if (left <= 1 || !mortgageOf(rec)) { delete mortgages()[rec.id]; flash("Mortgage cleared on " + rec.name + ".", "ok"); CBZ.city.big("Your mortgage is paid off."); }
      else flash("Paid " + money(pay) + " toward " + rec.name + ". " + money(left) + " left.", "ok");
      if (CBZ.sfx) CBZ.sfx("coin");
      persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return;
    }
    charge(pay);
    m.balance = Math.max(0, balance - pay);
    if (m.balance <= 1) { delete mortgages()[rec.id]; flash("Mortgage cleared on " + rec.name + ".", "ok"); CBZ.city.big("Your mortgage is paid off."); }
    else flash("Paid " + money(pay) + " toward " + rec.name + ". " + money(m.balance) + " left.", "ok");
    if (CBZ.sfx) CBZ.sfx("coin");
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();

  }

  // where he lives, when he owns nothing: the map's mark, and where he wakes
  function homeHere(rec) {
    if (g.cityHome) return; g.cityRentedHome = rec.id;
    const door = (rec.lot.building && rec.lot.building.door) || { x: rec.lot.cx, z: rec.lot.cz }; if (!g.citySpawnPoint) g.citySpawnPoint = { x: door.x, z: door.z };
  }
  function rent(id) {
    const r = reg(); if (!r) return;
    const rec = r.byId[id]; if (!rec || !canRent(rec)) { flash("That one isn't for rent."); return; }
    const per = rentFor(rec);
    if (!charge(per)) { flash(money(per) + ", the first week up front."); if (CBZ.sfx) CBZ.sfx("empty"); return; }
    for (const k in rentals()) endRent(k);                   // (one roof by the week at a time)
    rentals()[rec.id] = { rent: per, paid: today() + WEEK };
    if (!g.cityHome) g.citySpawnPoint = null; homeHere(rec);
    flash("Taken: " + rec.name + ", " + money(per) + " a week.");
    if (CBZ.sfx) CBZ.sfx("coin");
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // everything he is behind with, in her hand; `bank`: the standing order, only what lies there
  function payRent(id, bank) {
    const L = rentals()[id], n = weeksOwed(L), due = n * (L ? L.rent : 0); if (!(due > 0)) return 0;
    if (bank) { if ((g.cityBank || 0) < due) return 0; g.cityBank -= due; } else if (!charge(due)) return 0;
    L.paid += n * WEEK; delete L.shut; delete L.asked; delete L.wrote; if (CBZ.sfx) CBZ.sfx("coin");
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return due;
  }
  function shutOut(id, on) { const L = rentals()[id]; if (!L) return; if (on) L.shut = today(); else delete L.shut; persist(); }
  function endRent(id) {
    const rec = reg() && reg().byId[id], had = rentals()[id]; if (!had) return;
    delete rentals()[id];
    if (g.cityRentedHome === id) { g.cityRentedHome = null; if (!g.cityHome) g.citySpawnPoint = null; }
    if (rec) flash("Ended your lease on " + rec.name + "."); persist();
  }

  function sell(id) {
    const r = reg(); if (!r) return;
    const rec = r.byId[id]; if (!rec || !isOwned(rec)) return;
    rec.lot._worth = null;                                   // (what stands there this moment, not a second ago: city/homes.js)
    const gross = round500(mval(rec) * SELL_CUT);
    const m = mortgageOf(rec);
    const payoff = Math.round(mortgageBalanceOf(rec));
    const got = Math.max(0, gross - payoff);
    const pl = rec.boughtAt ? gross - rec.boughtAt : 0;      // flip profit/loss vs. what you paid
    // Settle the outstanding debt out of the sale proceeds (not the seller's
    // pocket). For a bank-backed loan, credit the FULL gross then route the
    // payoff through the engine (payExtra debits cash + closes its books), so the
    // net to the player is `got` and g.cityLoans stays consistent. A legacy
    // self-contained mortgage just nets `got` directly (its record is deleted).
    if (m && m.viaBank) {
      const bl = bankLoan();
      CBZ.city.addCash(gross);
      if (payoff > 0 && bl && bl.payExtra) bl.payExtra(m.loanId, payoff);
    } else {
      CBZ.city.addCash(got);
    }
    delete ownedSet()[rec.id];
    delete mortgages()[rec.id];
    delete tenants()[rec.id];
    rec.ownerId = rec.initialOwnerId; rec.boughtAt = 0;
    const sold = homeObj(rec);
    if (sold) {
      // selling the penthouse sells its AIRPOWER with it (chopper + any hangar jet)
      if (isPenthouseHome(sold)) { g.cityOwnsPenthouse = false; g.cityOwnsHeli = false; g.cityOwnsHangar = false; }
      sold.owned = false;
    }
    if (isHome(rec)) { g.cityHome = null; g.citySpawnPoint = null; CBZ.city.note("Sale closed on your place, you\u2019re off the books until you buy again.", 2.6, { from: "Zillow" }); }
    const plTxt = pl ? " (" + (pl >= 0 ? "+" : "") + money(pl) + " flip)" : "";
    const note = payoff > 0 ? "Sold " + rec.name + " for " + money(gross) + " (-" + money(payoff) + " mortgage = +" + money(got) + ")" + plTxt + "." : "Sold " + rec.name + " for " + money(got) + plTxt + ".";
    flash(note, "ok"); CBZ.city.big("Sold " + rec.name + " for " + money(got));
    if (CBZ.sfx) CBZ.sfx("coin");
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty();

  }

  function setAsHome(rec, quiet) {
    if (!rec || !isOwned(rec)) return;
    const b = houseOf(rec).building, home = b && b.home;
    if (!home) { flash("Only a residence can be your home.", "bad"); CBZ.city.note("Only a residence can be your home.", 1.8); return; }
    const movedFrom = (g.cityHome && g.cityHome.lot !== houseOf(rec)) ? g.cityHome.name : null;
    home.owned = true;
    g.cityHome = { lot: houseOf(rec), tier: home.tier, id: home.id, name: home.name };
    g.cityRentedHome = null;
    const door = (b.door || { x: rec.lot.cx, z: rec.lot.cz });
    g.citySpawnPoint = { x: door.x, z: door.z };
    if (!quiet) {
      flash(home.name + " is now your home" + (movedFrom ? "; " + movedFrom + " becomes a rental" : "") + ".", "ok");
      CBZ.city.note(home.name + " is yours now, welcome home.", 2.4, { from: "Zillow" });

    }
  }
  function setHome(id) { const r = reg(); if (r) setAsHome(r.byId[id], false); }

  // ---- empire rankings ("who's the biggest") --------------------------------
  function rankings() {
    const r = reg(); if (!r) return [];
    const tally = {};
    function bump(id, value) {
      const o = tally[id] || (tally[id] = { id, count: 0, value: 0 });
      o.count++; o.value += value;
    }
    for (const rec of r.listings) bump(effOwnerId(rec), mval(rec));
    if (!tally.player) tally.player = { id: "player", count: 0, value: 0 };
    const rows = Object.keys(tally).map((id) => {
      const info = ownerInfo(id);
      return { id, name: info.name, color: info.color, count: tally[id].count, value: tally[id].value, you: id === "player" };
    });
    rows.sort((a, b) => b.value - a.value || b.count - a.count);
    return rows;
  }
  function playerEmpire() {
    const r = reg(); if (!r) return { count: 0, value: 0, equity: 0, debt: 0 };
    let count = 0, value = 0, eq = 0, debt = 0;
    for (const rec of r.listings) if (isOwned(rec)) {
      count++; const v = mval(rec); value += v;
      debt += mortgageBalanceOf(rec);
      eq += equity(rec);
    }
    return { count, value, equity: Math.round(eq), debt: Math.round(debt) };
  }

  /* THE TAKINGS. What a business you own has made since you last came by,
     kept at the business: g.cityTakings {listing id: dollars}. A manager only
     holds so many cycles' worth (TAKINGS_CYCLES) before the rest is "expenses",
     so a business is somewhere you go, not a number that grows by itself. */
  const TAKINGS_CYCLES = 16;
  function takings() { return (g.cityTakings = g.cityTakings || {}); }
  function hasCounter(rec) {
    const b = rec && rec.lot && rec.lot.building;
    return !!(b && b.vendorSpot && rec.category !== "residence" && !rec.lot.demolished);
  }
  function collectTakings(rec) {
    const tk = takings(), n = Math.floor(tk[rec.id] || 0);
    if (n <= 0) return 0;
    tk[rec.id] = 0;
    CBZ.city.addCash(n);
    persist();
    return n;
  }
  function books(rec) {
    const t = tenants()[rec.id];
    return {
      id: rec.id, name: nameOf(rec), address: rec.address || "", kind: rec.kind, value: mval(rec),
      gross: rec._cycleGross || 0, tax: rec._cycleTax != null ? rec._cycleTax : Math.max(0, Math.round(mval(rec) * TAX_PER_TICK)),
      net: rec._cycleNet || 0, takings: Math.floor(takings()[rec.id] || 0), holdsUpTo: Math.max(0, Math.round((rec._cycleNet || 0) * TAKINGS_CYCLES)),
      open: !t || t.occupied !== false, mortgage: Math.round(mortgageBalanceOf(rec)), cycle: INCOME_TICK,
      control: controlClass(rec),
    };
  }

  // ---- the property economy TICK (driven by realestate.js at order 38.4) ----
  let incomeT = INCOME_TICK;
  function economyTick(dt) {
    hydrateOwned();          // one shot, the first tick the arena exists
    incomeT -= dt; if (incomeT > 0) return;
    incomeT = INCOME_TICK;
    const r = reg(); if (!r) return;
    let net = 0, n = 0, vac = 0;
    const held = [];

    for (const rec of r.listings) {
      if (!isOwned(rec)) continue;
      const v = mval(rec);
      // (the rate is the country's it stands in; whoever has an exemption there pays none: city/laws.js)
      const tax = Math.max(0, Math.round(v * TAX_PER_TICK * (CBZ.laws && rec.lot ? CBZ.laws.taxK(rec.lot.cx || 0, rec.lot.cz || 0) : 1)));
      const m = mortgageOf(rec);
      // Self-contained mortgages amortize HERE. Bank-backed loans (viaBank) are
      // serviced by bank.js's own tick (it accrues + auto-pays against
      // g.cityLoans) — touching them here would double-bill, so we skip them and
      // only prune the link if the engine has since closed the loan.
      if (m && m.viaBank) {
        if (mortgageBalanceOf(rec) <= 0) { /* mortgageBalanceOf already pruned it */ }
      } else if (m && m.balance > 0) {
        const interest = Math.round(m.balance * (m.rate / 240));
        m.balance += interest;
        const minPay = Math.min(m.balance, Math.max(interest + 50, Math.round(m.orig * FIN().minPaymentFrac)));
        if (charge(minPay)) m.balance = Math.max(0, m.balance - minPay);
        if (m.balance <= 1) delete mortgages()[rec.id];
      }
      if (isHome(rec)) { net -= tax; continue; }
      // A LOT YOU KNOCKED DOWN HAS NO TENANTS. Nobody leases a unit in a
      // building that is a pad; the land still owes its tax. What a cleared
      // lot earns is what its crew physically brings home (city/compoundcrew.js).
      if (rec.lot.demolished) { net -= tax; continue; }
      n++;
      const t = tenants()[rec.id] || (tenants()[rec.id] = { occupied: true });
      // E4: real vacancies — VACANCY_BASE was a dead 0; a district's cohort
      // wallet stress (sim/npcecon.js, fed by robbery draining that district)
      // now drives it, guarded with the old 0 fallback if npcecon.js/the
      // district lookup is unreachable.
      const vacDk = (CBZ.cityEcon && CBZ.cityEcon.districtAt && rec.lot) ? CBZ.cityEcon.districtAt(rec.lot.cx || 0, rec.lot.cz || 0) : null;
      const vacBase = (CBZ.npcEcon && CBZ.npcEcon.vacancyRate && vacDk) ? CBZ.npcEcon.vacancyRate(vacDk) : VACANCY_BASE;
      const vacChance = vacBase * (rec.category === "commercial" ? 1.2 : 1) * (0.6 + 600 / Math.max(600, v));
      if (Math.random() < vacChance) { t.occupied = false; vac++; }
      else if (!t.occupied) { t.occupied = true; }
      // GANG TIE: income is scaled by who controls the district (your turf pays
      // more, a rival's turf pays less). This makes the takeover feed the wallet.
      // AD TIE (adboard.js): billboards you rent that push THIS business bump
      // its take — owning the skyline literally pays the till.
      const income = t.occupied ? round5(v * (TENANT_YIELD[rec.category] || 0.01) * ctrlPayMul(rec) * (CBZ.cityAdBoost ? CBZ.cityAdBoost(rec) : 1)) : 0;
      // A BUSINESS WITH A COUNTER KEEPS ITS PROFIT UNTIL YOU COME FOR IT: the
      // manager holds the takings and hands them over (city/wealth.js). Rent on
      // everything else is still paid to you each cycle, below.
      if (hasCounter(rec) && income - tax > 0) { held.push(rec); rec._cycleNet = income - tax; rec._cycleGross = income; rec._cycleTax = tax; }
      else { net += income - tax; if (hasCounter(rec)) { rec._cycleNet = income - tax; rec._cycleGross = income; rec._cycleTax = tax; } }
    }
    if (n > 0 && net > 0) net = Math.round(net / (1 + PORTFOLIO_DRAG * n));
    for (const rec of held) {
      const add = Math.round(rec._cycleNet / (1 + PORTFOLIO_DRAG * n));
      const tk = takings();
      tk[rec.id] = Math.min(add * TAKINGS_CYCLES, (tk[rec.id] || 0) + add);
    }

    if (net > 0) { CBZ.city.addCash(net); CBZ.city.note("Portfolio +" + money(net) + " (" + n + " unit" + (n === 1 ? "" : "s") + (vac ? ", " + vac + " vacant" : "") + ")", 2); }
    else if (net < 0) {
      let owe = -net; const fromCash = Math.min(g.cash || 0, owe); g.cash = (g.cash || 0) - fromCash; owe -= fromCash;
      if (owe > 0) g.cityBank = Math.max(0, (g.cityBank || 0) - owe);
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      CBZ.city.note("Property upkeep -" + money(-net), 1.8);
    }

    persist();
  }
  CBZ.cityZillowTick = economyTick;

  // ---- reset per life --------------------------------------------------------
  CBZ.cityZillowReset = function () {
    g.cityRealtyOwned = {};
    _hydrated = false;       // a fresh arena re-reads the ledger

    g.cityRentals = {}; g.cityMortgages = {}; g.cityTenants = {}; g.cityRentedHome = null; g.cityTakings = {};
    // apex-home airpower (penthouse → helicopter; bought hangar → jet) is per-run
    g.cityOwnsPenthouse = false; g.cityOwnsHeli = false; g.cityOwnsHangar = false;
    incomeT = INCOME_TICK;
    if (CBZ.cityEcon && CBZ.cityEcon.initPropMarket) CBZ.cityEcon.initPropMarket();
    const A = CBZ.city && CBZ.city.arena;
    if (A && A.realty) for (const rec of A.realty.listings) {
      rec.ownerId = rec.initialOwnerId; rec.value = rec.base; rec.boughtAt = 0; rec._ctrl = null;
      if (rec.initialLegal != null) rec.legal = rec.initialLegal;          // un-seize: ops go back to the crews
      if (rec.initialCategory != null) rec.category = rec.initialCategory;
    }
    _ctrlAt = -1e9;
  };

  function nameOf(rec) { return rec.business ? rec.business.name : rec.name; }

  CBZ.cityOwnsLot = function (lot) { const rec = recForLot(lot); return rec ? isOwned(rec) : false; };
  function recForLot(lot) { const r = reg(); if (!r || !lot) return null; if (lot._deedLot) lot = lot._deedLot; return (r.byLot && r.byLot.get(lot)) || r.listings.find((x) => x.lot === lot) || null; }

  // total equity in the player's portfolio (consumed by economy.js net worth)
  function portfolioValue() {
    const r = reg(); if (!r) return 0;
    let eq = 0;
    for (const rec of r.listings) if (isOwned(rec)) eq += equity(rec);
    return Math.round(eq);
  }

  function resolveRec(x) {
    if (!x) return null;
    if (typeof x === "string") { const r = reg(); return (r && r.byId[x]) || null; }
    return x;
  }
  function setWaypoint(recOrId) {
    const rec = resolveRec(recOrId);
    if (!rec || !rec.lot) return false;
    const b = rec.lot.building;
    const door = (b && b.door && isFinite(b.door.x) && isFinite(b.door.z)) ? b.door : null;
    // (land for sale: to its board at the road, not to the middle of the field)
    const at = (rec.lot.isLandParcel && !isOwned(rec) && CBZ.cityPlots && CBZ.cityPlots.boardAt && CBZ.cityPlots.boardAt(rec.lot)) || door, x = at ? at.x : rec.lot.cx, z = at ? at.z : rec.lot.cz;
    const lbl = nameOf(rec);
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(x, z, lbl, { exact: true }); } catch (e) {} }
    else if (CBZ.fullMap && CBZ.fullMap.setPin) { try { CBZ.fullMap.setPin(x, z, lbl); } catch (e) {} }
    else if (CBZ.citySetWaypoint) { try { CBZ.citySetWaypoint(x, z, lbl); } catch (e) {} }
    if (CBZ.city && CBZ.city.note) CBZ.city.note("GPS set to " + lbl, 2.4);
    return true;
  }

  // a deed that changes hands without a price: given away, or got in a deal (city/terms.js). What is owed on it goes with it
  function deed(lot, yours) {
    const rec = recForLot(lot); if (!rec || isOwned(rec) === !!yours) return !!rec; const h = homeObj(rec);
    if (yours) { ownedSet()[rec.id] = true; if (h) h.owned = true; rec.ownerId = "player"; rec.boughtAt = 0; }
    else { delete ownedSet()[rec.id]; delete mortgages()[rec.id]; delete tenants()[rec.id]; rec.ownerId = rec.initialOwnerId; rec.boughtAt = 0; if (h) { h.owned = false; if (isPenthouseHome(h)) { g.cityOwnsPenthouse = false; g.cityOwnsHeli = false; g.cityOwnsHangar = false; } } if (isHome(rec)) { g.cityHome = null; g.citySpawnPoint = null; } }
    persist(); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true;
  }
  CBZ.cityZillow = {
    deed: deed,
    buy, give, finance: financeBuy, rent, sell, setHome, seize, rankings, playerEmpire,
    ownsLot: CBZ.cityOwnsLot, listings: () => reg() && reg().listings, portfolioValue,
    landLots: () => (reg() && reg().landLots) || [],
    recById: (id) => { const r = reg(); return (r && r.byId[id]) || null; },
    isOwned: (x) => { const rec = resolveRec(x); return rec ? isOwned(rec) : false; },
    canBuy: (x) => { const rec = resolveRec(x); return rec ? canBuy(rec) : false; },
    buyPriceOf: (x) => { const rec = resolveRec(x); return rec ? buyPriceOf(rec) : 0; },
    canFinance: (x) => { const rec = resolveRec(x); return rec ? canFinance(rec) : false; },
    financeQuote: (x) => { const rec = resolveRec(x); return rec ? financeQuote(rec) : null; },
    setWaypoint: setWaypoint,
    lastMessage: () => lastMsg,
    // OWNED-LOT upkeep for the address-post panel (city/plots.js)
    mortgageForLot: (lot) => { const rec = recForLot(lot); if (!rec || !mortgageOf(rec)) return null; return { balance: mortgageBalanceOf(rec), rate: mortgageRateOf(rec) }; },
    payMortgageByLot: (lot, frac) => { const rec = recForLot(lot); if (rec) payMortgage(rec.id, frac == null ? 1 : frac); return lastMsg; },
    // GANG OPS: an illegal op you have earned (your turf, or the crew trusts
    // you) is taken over at its curb, not bought
    canSeizeLot: (lot) => { const rec = recForLot(lot); return rec ? canSeize(rec) : false; },
    seizePriceForLot: (lot) => { const rec = recForLot(lot); return rec ? seizePrice(rec) : null; },
    seizeByLot: (lot) => { const rec = recForLot(lot); if (rec) seize(rec.id); return rec ? isOwned(rec) : false; },
    isRenting: (id) => { const rec = reg() && reg().byId[id]; return rec ? isRenting(rec) : false; },
    rentByLot: (lot) => { const rec = recForLot(lot); if (rec) rent(rec.id); },
    rentEstimateForLot: (lot) => { const rec = recForLot(lot); return rec && canRent(rec) ? rentFor(rec) : null; },
    isRentingLot: (lot) => { const rec = recForLot(lot); return rec ? isRenting(rec) : false; },
    // the lease on this lot: { id, rent, paid, weeks (owed today), shut } or null, and what is done with it (city/landlady.js)
    leaseOf: (lot) => { const rec = recForLot(lot), L = rec && rentals()[rec.id]; return L ? { id: rec.id, lot: rec.lot, rent: L.rent, paid: L.paid, weeks: weeksOwed(L), shut: L.shut != null ? L.shut : null, L: L } : null; },
    leases: () => { const r = reg(), out = []; if (r) for (const id in rentals()) if (r.byId[id]) out.push(r.byId[id].lot); return out; },
    payRent: (id, bank) => payRent(id, bank), shutOut: (id, on) => shutOut(id, on), endRent: (id) => endRent(id), saveLeases: () => persist(),
    // realestate.js routes home purchases through HERE (single source of truth):
    // registers in g.cityRealtyOwned, mirrors to the world ledger, sets the home.
    buyByLot: (lot) => { const rec = recForLot(lot); if (rec) buy(rec.id, true); return rec ? isOwned(rec) : false; },
    buyPriceForLot: (lot) => { const rec = recForLot(lot); return rec ? buyPriceOf(rec) : null; },
    setHomeByLot: (lot) => { const rec = recForLot(lot); if (rec && isOwned(rec) && homeObj(rec)) setAsHome(rec, true); },
    // FINANCING (contract [E]) — financed buy by lot OR id, single source of truth.
    financeByLot: (lot) => { const rec = recForLot(lot); if (rec) financeBuy(rec.id); return rec ? isOwned(rec) : false; },
    financeQuoteForLot: (lot) => { const rec = recForLot(lot); return rec ? financeQuote(rec) : null; },
    canFinanceLot: (lot) => { const rec = recForLot(lot); return rec ? canFinance(rec) : false; },
    // THE PHYSICAL PROPERTY LAYER (city/plots.js) reads the market through
    // these: the sale sign's price, whether the lot can be bought here, the
    // name/address on the deed, and the sell path.
    listingForLot: (lot) => recForLot(lot),
    // the public's own (never sold); up for sale with a board; its particulars
    isPublic: (lot) => publicLot(lot),
    onMarket: (x) => { const rec = x && x.cx != null ? recForLot(x) : resolveRec(x); return onMarket(rec); },
    facts: (x) => { const rec = x && x.cx != null ? recForLot(x) : resolveRec(x); return rec ? factsOf(rec) : null; },
    canBuyLot: (lot) => { const rec = recForLot(lot); return rec ? canBuy(rec) : false; },
    sellByLot: (lot) => { const rec = recForLot(lot); if (rec && isOwned(rec)) sell(rec.id); return rec ? !isOwned(rec) : false; },
    sellPriceForLot: (lot) => { const rec = recForLot(lot); return rec ? Math.round(mval(rec) * SELL_CUT) : null; },
    nameOfLot: (lot) => { const rec = recForLot(lot); return rec ? nameOf(rec) : null; },
    ownedLots: () => { const r = reg(); if (!r) return []; const out = []; for (const rec of r.listings) if (isOwned(rec)) out.push(rec.lot); return out; },
    // A BUSINESS YOU OWN, AT THE BUSINESS (city/wealth.js: its manager): what
    // it is holding for you, handing it over, and the figures for its books
    takingsForLot: (lot) => { const rec = recForLot(lot); return rec && isOwned(rec) ? Math.floor(takings()[rec.id] || 0) : 0; },
    collectByLot: (lot) => { const rec = recForLot(lot); return rec && isOwned(rec) ? collectTakings(rec) : 0; },
    booksForLot: (lot) => { const rec = recForLot(lot); return rec && isOwned(rec) ? books(rec) : null; },
    ownedBusinesses: () => { const r = reg(); if (!r) return []; const out = []; for (const rec of r.listings) if (isOwned(rec) && hasCounter(rec)) out.push(rec.lot); return out; },
  };

  // The buyable inventory as rows, DERIVED from the live registry (which
  // already folds the config home ladder into listed-residence rows). Default =
  // the listed home LADDER; { commercial:true } adds for-sale businesses,
  // { all:true } every marketable legal lot. Each row carries the cash price and
  // the financing quote. Read-only: probes/presets read it; buying goes through
  // buyByLot / financeByLot like everything else.
  CBZ.cityRealtyListings = function (opts) {
    const r = reg(); if (!r) return [];
    opts = opts || {};
    const rows = [];
    for (const rec of r.listings) {
      if (!rec.legal) continue;
      const home = homeObj(rec);
      const isLadderHome = rec.category === "residence" && rec.homeListed;
      let include = false;
      if (opts.all) include = rec.marketable !== false;
      else if (isLadderHome) include = true;                                  // the ladder is always the core inventory
      else if (opts.commercial && rec.category === "commercial") include = rec.marketable !== false;
      if (!include) continue;
      const price = buyPriceOf(rec);
      rows.push({
        id: rec.id, lot: rec.lot, name: nameOf(rec), address: rec.address,
        category: rec.category, kind: rec.kind,
        value: mval(rec), price: price,
        sqft: rec.sqft || 0, beds: rec.beds || 0, storeys: rec.storeys || 1,
        tier: rec.homeTier || 0, flagship: !!rec.flagship, listedHome: isLadderHome,
        blurb: rec.blurb || "", flavor: rec.flavor || "",
        owned: isOwned(rec), isHome: isHome(rec), renting: isRenting(rec),
        canBuy: canBuy(rec), canFinance: canFinance(rec), canRent: canRent(rec),
        rentPerCycle: canRent(rec) ? rentFor(rec) : null,
        finance: financeQuote(rec),     // {down, principal, rate, payment, approved, reason, viaBank} or null
        zone: (function () { const z = (CBZ.cityZoneAt && rec.lot) ? CBZ.cityZoneAt(rec.lot.cx || 0, rec.lot.cz || 0) : null; return z ? z.name : null; })(),
      });
    }
    rows.sort((a, b) => (a.listedHome === b.listedHome ? 0 : a.listedHome ? -1 : 1)
      || (a.tier - b.tier) || (a.price - b.price) || (a.id < b.id ? -1 : 1));
    return rows;
  };

})();
