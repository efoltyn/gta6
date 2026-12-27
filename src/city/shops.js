/* ============================================================
   city/shops.js — WHAT A COUNTER IS: the one way goods change hands, what
   you can ask the person behind it, and the cash a shop holds (CBZ.cityTill).

   THE MENU IS GONE (2026-11-22). Every counter in Gang City used to open one
   panel: a numbered price list, lettered services, a bulk multiplier, a
   closet. The owner: "No dashboards are needed. Everything can be existing
   in the world." So a shop is its room. Its goods stand on its shelves, its
   racks and under its glass and you pick them up (city/storegoods.js,
   gunstore.js, jewelry.js, pawnshop.js, clothingstore.js, dealership.js),
   you pay the person behind the counter (CBZ.shopFloor.till), and walking
   out with them unpaid is a theft. What is left to ask a clerk is asked OF
   the clerk: the rows below are options on him in the city's one
   interaction card (city/interactions.js), nothing else.

     acquire / CBZ.cityShopAcquire   the one path a bought or pocketed unit
                                     takes into your bag, your hands, onto
                                     your body
     counterRows(v)                  what this clerk can do for you: the
                                     trade's service (a doctor patches you,
                                     a trainer trains you, a barber cuts
                                     your hair, a bartender pours), anything
                                     he keeps behind the counter and hands
                                     over, what he will buy off you, a price
                                     talked down, a civic desk's business
                                     (city/civic.js), and work
     CBZ.cityTill                    the ledger: a register, a drop safe, a
                                     vault are balances, and a take moves one
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const g = CBZ.game;

  // ---- WHAT YOU WEAR. The outfit is economy.js's slotted model (g.cityOutfit):
  // a wearable EQUIPS into its slot, a new top replaces the old one, and your
  // drip is whatever is on you (CBZ.cityPlayerDrip, the bouncer's read).
  function isWorn(name) { return CBZ.cityIsEquipped ? !!CBZ.cityIsEquipped(name) : false; }
  function equipItem(name) { return CBZ.cityEquip ? !!CBZ.cityEquip(name) : false; }
  function slotOf(name) {
    if (CBZ.cityEcon && CBZ.cityEcon.slotOf) return CBZ.cityEcon.slotOf(name);
    const it = CBZ.cityEcon && CBZ.cityEcon.ITEMS[name];
    return it && it.tag === "wearable" ? (it.slot || null) : null;
  }
  function wornInSlot(slot) {
    const o = (CBZ.cityEcon && CBZ.cityEcon.outfit) ? CBZ.cityEcon.outfit() : (g.cityOutfit || {});
    return (o && o[slot]) || "";
  }
  function look() {
    g.cityLook = g.cityLook || { hair: "Default", outfit: "Streetwear", swagger: 0 };
    return g.cityLook;
  }
  function playerDrip() {
    if (CBZ.cityPlayerDrip) return CBZ.cityPlayerDrip() | 0;
    if (CBZ.cityEcon && CBZ.cityEcon.drip) return CBZ.cityEcon.drip() | 0;
    return 0;
  }
  CBZ.cityLook = look;

  function fmt$(n) { return "$" + (n | 0); }
  // a store where what you buy goes straight on you
  function isBoutique(kind) { return kind === "clothing" || kind === "boutique" || kind === "jewelry" || kind === "barber" || kind === "eyewear"; }

  // ---- what a counter BUYS off you -------------------------------------------
  const JEWELS = /omega|rolex|patek|piguet|mille|cartier|watch|bracelet|necklace|tiara|\bring\b|chain|diamond|earring|gold bar/i;
  const GADGETS = /phone|laptop|tablet|\btv\b|camera|console|boombox|speakers|headphones/i;
  function sellable(kind) {
    const inv = g.cityInv || {}, econ = CBZ.cityEcon, out = [];
    for (const k in inv) {
      const it = econ.ITEMS[k]; if (!it) continue;
      // don't offer to sell something you're currently WEARING (flex stays on)
      if ((kind === "jewelry" || kind === "pawn") && isWorn(k) && inv[k] <= 1) continue;
      // pawn buys anything; jewelry buys wearables; others buy their own tags.
      // A GROCER/DINER BUYS YOUR GAME: wild meat and a fresh catch are tag
      // "food" (city/wildlife.js: they are things you EAT), so a hunter can
      // sell a boar's meat where venison goes. `wild` keeps it to what you
      // harvested; the counter does not buy back your half-eaten burger.
      const ok = kind === "pawn" || (kind === "jewelry" && (it.tag === "wearable" || it.tag === "jewelry")) ||
        // (valuables go to people who deal in them. EVERY counter bought every
        //  valuable: a motel desk with $278 in its drawer offered $48,603)
        (it.tag === "valuable" && ((kind === "jewelry" && JEWELS.test(k)) || (kind === "electronics" && GADGETS.test(k)))) ||
        ((kind === "food" || kind === "store") && it.tag === "food" && it.wild);
      if (ok) out.push({ name: k, n: inv[k] });
    }
    return out;
  }
  // what this counter gives for n of a thing: goods he knows are stolen go at the
  // hot price. (The one-tap row paid clean money for anything, so there was no
  // reason to carry it a town over, or to haggle at a pawnbroker's glass.)
  function pays(name, n, kind, lot) {
    const each = CBZ.cityEcon.sellPrice(name, kind);
    if (CBZ.cityResaleQuote) return CBZ.cityResaleQuote(name, n, CBZ.cityPlaceKey(lot), each).total;
    const rec = CBZ.cityHotNewest && CBZ.cityHotKnown ? CBZ.cityHotNewest(name) : null;
    const hot = rec && CBZ.cityHotKnown(rec, CBZ.cityPlaceKey(lot)) ? Math.min(n, CBZ.cityHotCount(name)) : 0;
    return each * (n - hot) + Math.max(1, Math.round(each * (CBZ.cityHotCut || 1))) * hot;
  }
  function sellTotal(kind, lot) { let t = 0; for (const s of sellable(kind)) { const n = isWorn(s.name) ? Math.max(0, s.n - 1) : s.n; if (n > 0) t += pays(s.name, n, kind, lot); } return t; }
  function sellAll(kind, lot) {
    const econ = CBZ.cityEcon; let got = 0, n = 0, rep = 0;
    // the single fattest piece in the batch gets the headline when it is a score
    let jackpotItem = null, jackpotEach = 0;
    for (const s of sellable(kind)) {
      // never sell the last copy of something you're flexing
      let sellN = s.n; if (isWorn(s.name)) sellN = Math.max(0, s.n - 1);
      if (sellN <= 0) continue;
      const each = econ.sellPrice(s.name, kind);
      const q = CBZ.cityResaleQuote?.(s.name, sellN, CBZ.cityPlaceKey(lot), each);
      const sum = q ? q.total : pays(s.name, sellN, kind, lot);
      if (!econ.take(s.name, sellN)) continue;
      if (q?.used) CBZ.cityHotDrop(s.name, q.used);
      got += sum; n += sellN;
      const p = Math.round(sum / sellN);
      if (p > jackpotEach) { jackpotEach = p; jackpotItem = s.name; }
      if (["valuable","wearable","jewelry"].includes(econ.ITEMS[s.name].tag)) rep += sellN;
    }
    if (got > 0) {
      if (rep) econ.bumpFenceRep?.(rep);
      CBZ.city.addCash(got); if (CBZ.sfx) CBZ.sfx("coin");
      CBZ.cityBlingPlayerDirty?.(); CBZ.cityWorldCommit?.();
      if (jackpotItem && jackpotEach >= 50000 && CBZ.city.big) {
        CBZ.city.note(fmt$(jackpotEach) + " received, pawn sale: " + jackpotItem + ".", 2.4, { from: "Liberty Bank", app: "bank" });
        if (n > 1) CBZ.city.note("…plus the rest of the haul · " + fmt$(got) + " total.", 2);
      } else {
        CBZ.city.note("Sold " + n + " for " + fmt$(got), 1.8);
      }
    }
    return got;
  }

  // ---- buying -------------------------------------------------------------
  //  ONE ACQUIRE PATH. A unit off a shelf (city/storegoods.js), a thing handed
  //  over a counter (counterRows below) and a pocketed one all land through
  //  this: the same money, the same bag, the same equip-on-buy for a wearable.
  //  `free` is "no money moves here" (pocketed, or already rung up at the
  //  shop's till: `bought`).
  function acquire(lot, it, n, each, free, bought) {
    const econ = CBZ.cityEcon, meta = econ.ITEMS[it];
    if (!meta || !CBZ.city) return false;
    const kind = (lot && lot.kind) || "";
    const total = each * n;
    if (!free) {
      if (!CBZ.city.spend(total)) {
        CBZ.city.note("Can't afford " + (n > 1 ? n + "× " : "") + it + " (" + fmt$(total) + ")", 1.6);
        return false;
      }
      // E7: Ironclad Arms books half of every player gun-store purchase as
      // real revenue (sim/corporations.js's creditRevenue).
      if (kind === "guns" && CBZ.corps && CBZ.corps.creditRevenue) CBZ.corps.creditRevenue("ironclad", total * 0.5);
      if (CBZ.sfx) CBZ.sfx("coin");
    }
    const trade = CBZ.shopTrade ? CBZ.shopTrade(lot) : null;
    if (kind === "food" && meta.heal && !(trade && trade.bag)) {
      // YOU BUY FOOD, THEN YOU EAT IT: the counter hands you the goods and you
      // eat ONE through the one eat path (city/hunger.js: chew beat, sfx,
      // note); the rest ride in your bag.
      econ.add(it, n);
      const ate = CBZ.cityEat ? CBZ.cityEat(it) : false;
      if (n > 1) CBZ.city.note((n - (ate ? 1 : 0)) + "× " + it + " in the bag", 1.4);
      else if (!ate) CBZ.city.note("Bought " + it, 1.4);
    }
    else if (meta.gun || meta.melee) { econ.add(it, 1); CBZ.cityGiveWeapon(it); }
    else if (meta.rounds) { CBZ.cityAddAmmo(meta.rounds * n); CBZ.city.note("+" + (meta.rounds * n) + " ammo", 1.4); }
    else if (meta.armor) {
      const kit = meta.kit || "softVest";
      if (CBZ.cityArmorUpgrade?.(kit) && CBZ.cityEquipArmor(kit)) {
        CBZ.city.note(it + " on · " + Math.round(CBZ.player._armor) + " armor", 1.6);
      } else {
        econ.add(it, 1);
        CBZ.city.note("Spare " + it + " in the bag", 1.6);
      }
    }
    else if ((meta.tag === "clothing" || meta.tag === "western") && meta.visualId && CBZ.cityGrantItem) {
      // A small town's counter gives the same wardrobe entry as a city rack.
      econ.add(it, n);
      if (CBZ.cityGrantItem(meta.visualId) && CBZ.cityWear?.(meta.visualId)) {
        CBZ.city.note("Wearing " + it, 1.4);
      } else CBZ.city.note(it + " in the bag", 1.4);
    }
    else if (meta.tag === "wearable") {
      // OWN it first, THEN wear it: a boutique / jeweller / barber counter puts
      // the piece on you, so it counts toward your drip at once.
      econ.add(it, n);
      if (isBoutique(kind)) equip(it);
      else CBZ.city.note((free && !bought ? "Pocketed " : "Bought ") + (n > 1 ? n + "× " : "") + it, 1.4);
    }
    else { econ.add(it, n); CBZ.city.note((free && !bought ? "Pocketed " : "Bought ") + (n > 1 ? n + "× " : "") + it, 1.4); }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  /* THE SHELF'S DOOR INTO THIS FILE (city/storegoods.js). opts.free: no money
     moves here (pocketed, or already rung up at the shop's till: opts.bought).
     Returns true only if it actually happened. */
  CBZ.cityShopAcquire = function (lot, name, n, opts) {
    const meta = CBZ.cityEcon && CBZ.cityEcon.ITEMS[name];
    if (!meta || !CBZ.city || !lot) return false;
    const single = !!(meta.gun || meta.melee || meta.armor);
    const cnt = single ? 1 : Math.max(1, n | 0);
    const free = !!(opts && opts.free);
    return acquire(lot, name, cnt, free ? 0 : CBZ.cityEcon.buyPrice(name), free, !!(opts && opts.bought));
  };

  // Put a wearable you OWN onto your body via the shared outfit model
  // (CBZ.cityEquip fills its slot, replacing whatever's there). Respect is
  // given ONCE per piece; crossing the club's rope by dressing is a moment.
  function equip(name) {
    const meta = CBZ.cityEcon.ITEMS[name]; if (!meta || meta.tag !== "wearable") return;
    if (isWorn(name)) return;
    const before = playerDrip();
    const slot = slotOf(name);
    const replaced = slot ? wornInSlot(slot) : "";
    if (!equipItem(name)) { CBZ.city.note("Bought " + name + ".", 1.4); return; }
    const after = playerDrip();
    g.cityDripRewarded = g.cityDripRewarded || {};
    if (!g.cityDripRewarded[name] && meta.drip) { CBZ.city.addRespect(meta.drip); g.cityDripRewarded[name] = true; }
    const CLUB = (CBZ.CITY && CBZ.CITY.CLUB_DRIP) || 30, VIP = (CBZ.CITY && CBZ.CITY.VIP_DRIP) || 70;
    if (before < CLUB && after >= CLUB && after < VIP && CBZ.city.big) CBZ.city.big("That fit turns heads, the Velvet's rope would open for you.");
    else if (before < VIP && after >= VIP && CBZ.city.big) CBZ.city.big("Dressed like money, the Velvet's elite lounge would wave you up.");
    else CBZ.city.note("Now wearing " + name + (replaced ? " (over " + replaced + ")" : "") + ".", 1.8);
  }

  // ============================================================
  //  THE TILL LEDGER — A TAKE IS A TRANSFER, NOT A ROLL.   [CBZ.cityTill]
  // ------------------------------------------------------------
  //  OWNER, 2026-07-29: "i hate ransoms and robberies with dumb hardcoded
  //  limit — imagine what a dumb thing that is to reality".
  //
  //  What this file used to do: a per-kind magic constant, a district
  //  multiplier, a 0.7-1.3x roll, and CBZ.city.addCash — which MINTS the
  //  money. Rob the same bar ten times in a row and it paid ten times. A
  //  casino always had exactly $2,200 in it. The one honest line in the file
  //  was the corps.robOutlet() call: somebody already knew the answer,
  //  implemented it for one chain, and left the rest printing money.
  //
  //  THE LAW NOW: what you get is what the place ACTUALLY HAS at that
  //  moment; it comes OUT of a real balance; and the place is poorer
  //  afterwards until it earns it back. Rob the drawer and it is EMPTY —
  //  come back in ten minutes and there is nothing. The emptiness IS the
  //  cooldown; there is no timer.
  //
  //  WHERE THE MONEY COMES FROM (the non-minting close). sim/npcecon.js's
  //  hourly pass already DEDUCTS consumer spending from the cohort wallets
  //  (`row.wallet -= food+goods+ent+fuel+luxury+guns`) and publishes it as
  //  CBZ.npcEcon.lastSpend[district][category] — real dollars per game hour
  //  that have already left somebody. A register is simply WHERE THOSE
  //  DOLLARS PHYSICALLY SIT before they are banked. So a shop's takings are
  //  its SHARE of its own district's category spend:
  //
  //      flow($/hr) = lastSpend[dk][cat] · weight(lot) / Σ weight(dk, cat)
  //
  //  The sum of every till in the world therefore cannot exceed what the
  //  city actually spent. The money printer is closed by ARITHMETIC.
  //
  //  THE DRAWER MOVES BY THE SALE (owner, 2026-12-21: "their cash register
  //  just fills up $1 at a time, very unrealistically"). The takings used to
  //  be a smooth integral of the trading curve read on demand, so the number
  //  beside "Take" crept. A shop's day is a list of SALES now (dayBook): a
  //  basket of things this trade stocks, at their prices, at a minute the
  //  trading curve chose. The drawer is the shift's change float plus what has
  //  been rung up since the last drop. It is still nobody's per-frame work: a
  //  day's list is dealt once, the first time somebody asks about that shop on
  //  that day, from the seed, and a balance is two binary searches.
  //  Taking money is an entry in the same book, so a dollar robbed out of the
  //  drawer is a dollar the drop safe never gets. (It used to get it anyway:
  //  a diner robbed every twenty minutes paid out six times what it sold.)
  //  Where somebody can see the counter, city/customers.js attends the shop
  //  and the only sales are the ones a person walks in and pays for.
  //
  //  THE LADDER (the gun-room gradient, applied to money — see CLAUDE.md's
  //  WHY CONSTITUTION, LAW 1): three cash points, same arithmetic, three
  //  clear cycles, each harder to reach than the last.
  //    register — the drawer. Cleared into the safe every ~2 h. Pocket money,
  //               and it is EMPTY at 4 a.m. because the shop was shut.
  //    safe     — the drop safe. Holds every drop since the deposit run
  //               (1-3 game days, per-lot hash). 6-18× the drawer.
  //    vault    — a bank branch / a casino count room. Weekly cycle.
  //
  //  CALIBRATION, so this is neither a printer nor pointless. The degrade
  //  path (no cohort sim yet) is anchored so that a shop at AVERAGE trade
  //  holds exactly what the old constant used to hold: TRADE_PER_M_HOUR was
  //  SOLVED from `TILL.food = 120` (see its comment). Nothing got richer on
  //  average — the money was REDISTRIBUTED across the clock and the map.
  //  What changed is that a busy uptown bar at 01:00 and a barber at dawn
  //  stopped being the same number, which is the entire point: that
  //  difference is a reason to move through the world.
  // ============================================================
  if (CBZ.CONFIG.TILL_IS_BALANCE == null) CBZ.CONFIG.TILL_IS_BALANCE = true;
  if (CBZ.CONFIG.TILL_SAFE_POINTS == null) CBZ.CONFIG.TILL_SAFE_POINTS = true;
  if (CBZ.CONFIG.TILL_HIT_MEMORY == null) CBZ.CONFIG.TILL_HIT_MEMORY = true;
  // ONE bank in the world is not a branch — see vaultTierOf() / reserveHolds().
  // Off → every bank is an ordinary branch and the numbers are byte-identical
  // to what shipped.
  if (CBZ.CONFIG.TILL_RESERVE_VAULT == null) CBZ.CONFIG.TILL_RESERVE_VAULT = true;

  // LEGACY — the flat per-kind drawer. It is no longer the law: it survives
  // ONLY as (a) the membership test for "does this counter have a register at
  // all" and (b) the last-resort amount when neither the cohort sim nor the
  // catalog can answer. Flip TILL_IS_BALANCE off and this is the whole model
  // again, byte-for-byte.
  const TILL = {
    food: 120, gas: 160, electronics: 600, pharmacy: 380, jewelry: 1400, clothing: 220,
    pawn: 400, hardware: 140, drugs: 500, gym: 90, barber: 70, bar: 350,
    casino: 2200, security: 300, lodging: 180, motel: 260,
    guns: 480, store: 240, eyewear: 260, transit: 180,
    paintball: 180, arena: 420, raceway: 360, racepark: 480,
  };
  // an office with a counter: a sheriff's desk is a "security" shell and has no till (city/trades.js)
  function isDesk(lot) { const t = lot && CBZ.shopTrade ? CBZ.shopTrade(lot) : null; return !!(t && t.desk); }
  function canRobTill(kind, lot) {
    // banks/realtors/services-only counters and vehicle lots don't have a
    // stick-up-able register here (a bank's money is its tellers' drawers and
    // its vault, city/bank.js).
    if (kind === "bank" || kind === "realtor" || kind === "carlot" || kind === "chop") return false;
    return TILL[kind] != null && !isDesk(lot);
  }

  // ---- the clock: HOURS SINCE MIDNIGHT, monotonic, read straight off the sky -
  // WORLD TIME: a till is "the day's takings so far" and the shutters follow
  // the sky's hours, so this IS the sky calendar: core/daynight.js's
  // CBZ.dayTime() (days since boot, 0 = sunrise) in hours. The city day is a
  // 48-minute GTA day now; nothing here types a day length.
  //
  // It used to be a private copy (`const T_DAY_SECS = 150`) advanced by
  // CBZ.now — which is MILLISECONDS, so the till clock ran 1000x fast — and
  // before that `CBZ.now * T_HPS` from load, which gave a fresh world empty
  // drawers. Reading the sky directly fixes both: a world that boots at 09:00
  // has ALREADY TRADED ALL MORNING, sleep/wait skips move the tills with the
  // sun, and there is no second clock to drift. Monotonic: only a deliberate
  // rewind of the sky (a preset / tool setting dayPhase back) re-anchors it.
  let _lastH = -1;
  function absH() {
    const h = (CBZ.dayTime ? CBZ.dayTime() : 0) * 24 + 6;
    if (h >= _lastH || h < _lastH - 1) _lastH = h;    // tiny backward jitter never reverses time
    return _lastH;
  }
  // exposed so a world rebuild can re-anchor deliberately.
  function tillClockReset() { _lastH = -1; }

  // ---- the TRADING CURVE ---------------------------------------------------
  // Footfall through the day, per trade CLASS (never per kind — a new trade is
  // a row in TRADE below, never a new curve). Each class is a shutter window
  // plus gaussian humps; the humps are the real shape of retail footfall
  // (a lunch/dinner double for food, an after-work peak for shops, a late
  // peak for bars, commute humps for fuel). The window is what empties a
  // drawer overnight — no closing code, no "empty the till" pass: outside the
  // window the curve is ZERO, so the integral is zero, so the drawer is empty.
  const BINS = 96, BW = 24 / BINS;
  const CURVES = {
    retail: { win: [7, 21], base: 0.10, humps: [[12, 1.00, 2.6], [17, 1.15, 2.2]] },
    meal:   { win: [6, 23], base: 0.08, humps: [[8, 0.55, 1.0], [12.5, 1.35, 1.1], [19, 1.05, 1.4]] },
    night:  { win: [9, 4], base: 0.06, humps: [[22, 1.00, 2.0], [1.5, 1.25, 2.2]] },
    flow:   { win: [0, 24], base: 0.35, humps: [[8, 0.80, 1.2], [17.5, 0.90, 1.4]] },
  };
  /* WHEN A TRADE IS OPEN: [from, till], till past midnight as a small number; null = it never shuts. ONE TABLE, for
     the sales book below, the locked door and the dark window (city/shopnight.js), the keeper behind his counter
     (city/peds.js) and the people who walk there (CBZ.shopHours: aigoals.js, src/frontier/town_walks.js). Three things
     used to say it, a list of eight kinds, the trading curve and nightfall, and the door said nothing: every shop of
     the city stood lit and open at four in the morning with nobody in it. */
  const HOURS = {
    food: [6, 23], bar: [9, 4], drugs: [9, 4], casino: [9, 5], store: [7, 22], pharmacy: [8, 21], hardware: [7, 19],
    clothing: [9, 20], electronics: [9, 20], jewelry: [10, 19], guns: [9, 20], security: [8, 20], pawn: [9, 20],
    barber: [9, 19], eyewear: [9, 19], gym: [6, 22], chop: [9, 4], carlot: [9, 20], bank: [8, 18], realtor: [9, 18], cityhall: [7, 21],
    paintball: [10, 21], raceway: [9, 21], racepark: [9, 21], arena: [9, 4],
    gas: null, hospital: null, motel: null, lodging: null, transit: null,
  };
  // the houses that keep hours of their own, by the name over the door (the Frontier towns: src/frontier/town_walks.js)
  const HOURS_OF = {
    "AUTOMAT": null, "NIGHT SHIFT CAFE": null, "HOT PLATE": null, "LONG HAUL DINER": null,
    "GATE NEWS & TOBACCO": [7.5, 19], "THE HIRING HALL": [12, 2], "VISITING HOURS DINER": [6, 21],
  };
  const LAW = CBZ.LAW_SIGN || /\b(sheriff|police|marshal)\b/i;      // (city/trades.js)
  const has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  /* ONE SHOP A TOWN STAYS OPEN ALL NIGHT. Where a filling station stands it is that; where none does, and in every
     quarter of the capital, it is one of the kitchens (or the chemist), always the same one. */
  const _owl = { of: null, n: -1, set: new Set() };
  function allNight(lot) {
    const A = CBZ.city && CBZ.city.arena, L = A && A.shopLots; if (!L) return false;
    if (_owl.of !== A || _owl.n !== L.length) {
      _owl.of = A; _owl.n = L.length; _owl.set.clear(); const T = new Map();
      for (const l of L) {
        if (!l || !l.building || l.demolished) continue;
        const k = typeof l.town === "string" && l.town || "city:" + tillDistrict(l), q = T.get(k) || { lit: false, b: null, r: 9 }; T.set(k, q);
        if (l.town && l.kind === "gas" || has(HOURS_OF, l.building.name) && HOURS_OF[l.building.name] === null) { q.lit = true; continue; }
        const t = CBZ.shopTrade ? CBZ.shopTrade(l) : null; if (t && t.bag && t.id !== "grocer") continue;      // (no fishmonger sells all night)
        const r = (l.kind === "food" ? 0 : l.kind === "pharmacy" || l.kind === "store" ? 1 : 9) + h01(l, SALT.owl);
        if (r < q.r) { q.r = r; q.b = l; }
      }
      for (const q of T.values()) if (!q.lit && q.b) _owl.set.add(q.b);
    }
    return _owl.set.has(lot);
  }
  // [from, till] | null (never shuts) | undefined (no trade of ours). `lot`, if you have it, for the ones that stay open
  function hoursOf(kind, name, lot) {
    if (name && has(HOURS_OF, name)) return HOURS_OF[name];
    if (kind === "security" && name && LAW.test(name)) return null;
    const t = CBZ.shopTradeOf ? CBZ.shopTradeOf(kind, name) : null; if (t && t.hours !== undefined) return t.hours;
    if (lot && allNight(lot)) return null;
    return has(HOURS, kind) ? HOURS[kind] : undefined;
  }
  function lotHours(lot) { return hoursOf(lot.kind, lot.building && lot.building.name, lot); }
  CBZ.shopHours = hoursOf;
  const _cum = {};
  // cum[i] = ∫ curve dh from midnight to hour i·BW, normalised so a whole day
  // integrates to exactly 24 — i.e. the curve's mean is 1 and `flow` is
  // honestly "$ per AVERAGE trading hour".
  // `win`: the hours of this very shop (lotHours); without it the class's own. Nothing is sold behind a locked door.
  function curveTable(cls, win) {
    const spec = CURVES[cls] || CURVES.retail;
    if (win === null) win = [0, 24];
    const wo = win ? win[0] : spec.win[0], wc = win ? win[1] : spec.win[1], key = win ? cls + wo + "-" + wc : cls;
    if (_cum[key]) return _cum[key];
    const open = (h) => (wo < wc ? (h >= wo && h < wc) : (h >= wo || h < wc));
    const v = new Array(BINS); let tot = 0;
    for (let i = 0; i < BINS; i++) {
      const h = (i + 0.5) * BW;
      if (!open(h)) { v[i] = 0; continue; }
      let y = spec.base;
      for (let j = 0; j < spec.humps.length; j++) {
        const hp = spec.humps[j];
        for (let k = -1; k <= 1; k++) {          // wrap the gaussian across midnight
          const d = (h + k * 24) - hp[0];
          y += hp[1] * Math.exp(-(d * d) / (2 * hp[2] * hp[2]));
        }
      }
      v[i] = y; tot += y;
    }
    const mean = tot / BINS;
    const cum = new Array(BINS + 1); cum[0] = 0;
    for (let i = 0; i < BINS; i++) cum[i + 1] = cum[i] + (mean > 0 ? v[i] / mean : 1) * BW;
    _cum[key] = cum;
    return cum;
  }
  // ∫ of the trading curve between two ABSOLUTE game hours, in average-trading
  // hours. Exact across day boundaries (the daily integral is exactly 24, so
  // whole days are a multiply). Multiply by flow$/hr to get dollars.
  function curveInteg(cls, a0, a1) {
    if (!(a1 > a0)) return 0;
    if (a1 - a0 > 24 * 90) a0 = a1 - 24 * 90;   // numeric guard: a world left running for a season
    const cum = curveTable(cls);
    // absH() is already hours-since-midnight, so hour-of-day is a modulus and
    // no phase term is needed (nor wanted — see the clock's header).
    const F = function (a) {
      const d = Math.floor(a / 24), r = a - d * 24;
      const t = r / BW, i = Math.min(BINS - 1, Math.max(0, Math.floor(t)));
      return d * 24 + cum[i] + (cum[i + 1] - cum[i]) * (t - i);
    };
    return F(a1) - F(a0);
  }

  // ---- what a trade IS: its money category and its trading rhythm ----------
  // `cat` is the sim/npcecon.js spend category the dollars come out of; `cls`
  // is the curve. ADDING A TRADE IS A ROW.
  const TRADE = {
    food: { cat: "food", cls: "meal" },       bar: { cat: "food", cls: "night" },
    gas: { cat: "fuel", cls: "flow" },        drugs: { cat: "goods", cls: "night" },
    casino: { cat: "luxury", cls: "night" },  jewelry: { cat: "luxury", cls: "retail" },
    guns: { cat: "guns", cls: "retail" },     security: { cat: "guns", cls: "retail" },
    electronics: { cat: "goods", cls: "retail" }, clothing: { cat: "goods", cls: "retail" },
    pharmacy: { cat: "goods", cls: "retail" },
    hardware: { cat: "goods", cls: "retail" }, pawn: { cat: "goods", cls: "retail" },
    barber: { cat: "goods", cls: "retail" },  gym: { cat: "goods", cls: "retail" },
    store: { cat: "goods", cls: "retail" },   eyewear: { cat: "goods", cls: "retail" },
    transit: { cat: "goods", cls: "flow" },   lodging: { cat: "goods", cls: "flow" }, motel: { cat: "goods", cls: "flow" },
    paintball: { cat: "goods", cls: "retail" }, arena: { cat: "goods", cls: "night" },
    raceway: { cat: "goods", cls: "retail" }, racepark: { cat: "goods", cls: "retail" },
    chop: { cat: "goods", cls: "night" },     carlot: { cat: "luxury", cls: "retail" },
    hospital: { cat: "goods", cls: "flow" },  bank: { cat: "goods", cls: "retail" },
    realtor: { cat: "goods", cls: "retail" },
  };
  CBZ.shopTables = { HOURS: HOURS, TILL: TILL, TRADE: TRADE };      // (city/venues.js files its trades' rows)

  // ---- THE TICKET: what one sale at this counter is worth ------------------
  // Real data, not a table: the mean LIVE price of the stock this trade
  // actually sells (cityEcon.stockFor + buyPrice, which already tracks
  // sim/market.js's category prices). Where the product is a SERVICE the
  // ticket is the price THIS FILE already charges for it — never a new
  // number. Cached with a stamp because it is used as a relative weight and
  // market drift mostly cancels in the ratio.
  let _tickT = -1e9; const _tick = {};
  // a shop's own book: its trade by the sign where it has one (a liquor store's
  // sale is not a grocer's), else its kind
  function bookKey(kind, lot) { const t = lot && CBZ.shopTrade ? CBZ.shopTrade(lot) : null; return t ? kind + ":" + t.id : kind; }
  function ticketOf(kind, lot) {
    if (_sNow() - _tickT > 30) { for (const k in _tick) delete _tick[k]; _tickT = _sNow(); }
    const key = bookKey(kind, lot);
    if (_tick[key] != null) return _tick[key];
    const E = CBZ.cityEcon;
    let t = 0;
    // (a barber's trade is the chair, whatever stands on his shelf)
    if (kind === "barber" && CBZ.barber) { let s = 0; const C = CBZ.barber.cuts(); for (const h of C) s += h.cost; t = s / C.length; }   // = $45.7
    else if (E && E.stockFor && E.buyPrice) {
      const list = E.stockFor(kind, lot) || [];
      let s = 0, n = 0;
      for (let i = 0; i < list.length; i++) { const p = E.buyPrice(list[i]) || 0; if (p > 0) { s += p; n++; } }
      if (n) t = s / n;
    }
    if (!(t > 0)) {
      // service counters, priced off what this game already charges:
      if (kind === "gym") t = 100;               // train()
      else if (kind === "hospital") t = 200;          // healFull()
      // a bar is a marked-up drink: the mark-up IS the trade (≈3× off-licence).
      else if (kind === "bar") t = (E && E.buyPrice ? E.buyPrice("Soda") : 3) * 3;
      else if (kind === "casino") t = 40;             // an average hand/spin at the felt
    }
    if (!(t > 0)) t = 25;                             // a counter with no catalog at all
    _tick[key] = t;
    return t;
  }

  // CASH SHARE — the fraction of this trade's takings that is physically in a
  // drawer rather than on a card. Real payments data: cash is ~40-50% of
  // small-ticket food/bar/street trade, ~20-25% of general retail and
  // effectively nil on big-ticket goods (a $6,000 watch is a card). It falls
  // out of the TICKET, so it is one curve and not thirteen numbers:
  //      cashShare = 0.55 / (1 + ticket/40)
  //      $8 → 0.46   ·   $46 → 0.26   ·   $600 → 0.034   ·   $2500 → 0.009
  // This is why a diner's drawer beats a jeweller's drawer while the
  // jeweller's CASE is the real score — and why the game did not need to be
  // told that separately: jewelry.js's cases already hold the real items.
  function cashShare(ticket) { return 0.55 / (1 + Math.max(0, ticket) / 40); }

  function tillDistrict(lot) {
    if (lot._tillDk) return lot._tillDk;
    const E = CBZ.cityEcon;
    const dk = (E && E.districtAt) ? E.districtAt(lot.cx || 0, lot.cz || 0) : "downtown";
    return (lot._tillDk = dk || "downtown");
  }
  // throughput scales with COUNTER LENGTH, and counter length with the square
  // root of floor area for a similarly-shaped shop.
  function frontage(lot) { return Math.sqrt(Math.max(9, (lot.w || 12) * (lot.d || 12))); }
  // How big a slice of ONE trade this particular premises is. Only ever
  // compared against other shops of the SAME kind (the casino cage's share of
  // the house's win), because frontage × ticket is not commensurable across
  // trades — see the capacity note in buildDemand() for what that cost.
  function tradeWeight(lot) {
    const T = TRADE[lot.kind]; if (!T) return 0;
    return frontage(lot) * ticketOf(lot.kind, lot);
  }

  // ---- WHAT THE COHORT SIM ACTUALLY KNOWS ----------------------------------
  // The first gate run on a live world proved this half was wrong, and the
  // reason is a UNITS mistake worth stating plainly so it is never repeated:
  //
  //   sim/npcecon.js's cohort rows are seeded from CBZ.cityPopulation().alive,
  //   which peds.js builds as `CITY.peds + CITY.crowd + 200` — the number of
  //   BODIES THE ENGINE RENDERS (1,000), not a city's headcount. Meanwhile
  //   `denom` sums every shop the GENERATOR built, and the generator authors a
  //   city's worth of storefronts. Dividing a 1,000-person sample's spend
  //   across a whole city's shops gives each one a fraction of the truth, and
  //   because `S > 0` won unconditionally the poorer path took over the
  //   instant npcecon ticked once.
  //
  // Scaling S by a population factor would work but requires GUESSING the
  // real headcount, and any error in that guess lands straight on the money.
  // So: use each half for the thing it actually measures.
  //
  //   THE COUNTER'S OWN PHYSICS KNOWS THE SCALE  (calibrated to TILL.food=120)
  //   THE COHORT SIM KNOWS THE SHAPE             (which district and which
  //                                               trade the money is going to)
  //
  // leanOf(dk) is a LOCATION QUOTIENT — this district's share of the city's
  // consumer spend divided by its share of the city's retail capacity:
  //
  //      lean = (S_d / ΣS) / (P_d / ΣP)
  //
  // It is DIMENSIONLESS, so the sample-vs-city population problem cancels out
  // entirely and can never come back. And it is provably neutral: weighting
  // each district by its own capacity share gives
  // Σ (P_d/ΣP)·lean_d = Σ S_d/ΣS = 1 EXACTLY, so the citywide mean multiplier
  // is 1.00, the calibration to the shipped constant survives untouched, and
  // every district gets a real, sim-driven lean.
  //
  // TWO CHOICES HERE ARE LOAD-BEARING AND BOTH WERE MISTAKES ON THE FIRST
  // ATTEMPT — a harness that finally exercised this branch caught them:
  //
  //  • THE CAPACITY MEASURE IS THE GROSS TRADE FLOW, NOT `tradeWeight`.
  //    tradeWeight is frontage × TICKET, which is a fine splitter WITHIN a
  //    category (comparable prices) and meaningless ACROSS one: a jeweller
  //    weighs ~800× a diner purely because a Rolex costs more than a burger,
  //    so it swallowed the whole normaliser and threw every other quotient
  //    into the hundreds. grossOf() is dollars-per-hour of trade — the same
  //    unit on both sides of the ratio, which is what makes it a quotient at
  //    all. It is also compared GROSS to GROSS: `S` is total spend, so the
  //    cash share must be applied AFTER, once, or the index would shove cash
  //    into a jeweller's drawer precisely where cash does not go.
  //
  //  • IT IS PER-DISTRICT, NOT PER-CATEGORY. The cohort sim genuinely knows
  //    how much money a district has right now — that is the whole
  //    circulation chain, and it is what makes robbery bite. It does NOT
  //    reliably know the category mix, because npcecon's propensity table and
  //    the shop generator's kind distribution were authored years apart and
  //    never reconciled: a per-category index reads the DISAGREEMENT between
  //    two tables as if it were demand. Category is left entirely to the
  //    physics, which actually knows about it (ticket → basket size →
  //    cashShare). Districts hold a broad mix of shops, so this index is
  //    stable near 1.
  //
  // The circulation chain VI.4 asked for still works, which is the whole
  // reason the cohort seam exists: strip-mine a district → its cohort wallets
  // fall → its S falls → its lean falls → its tills genuinely hold less.
  // Now it works at ANY population scale.
  let _dmT = -1e9, _dm = null, _dmHi = 0, _dmLo = 0;
  function buildDemand() {
    if (_dm && _sNow() - _dmT <= 20) return;
    _dmT = _sNow(); _dm = null; _dmHi = 0; _dmLo = 0;
    const NE = CBZ.npcEcon, LS = NE && NE.lastSpend;
    if (!LS) return;                                  // no cohort sim → pure physics
    const A = CBZ.city && CBZ.city.arena, lots = (A && A.shopLots) || [];
    // capacity per district, in dollars of gross trade per average hour
    const P = {}; let pAll = 0;
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || L.demolished || !L.kind || !TRADE[L.kind]) continue;
      const d = tillDistrict(L), gr = grossOf(L);
      P[d] = (P[d] || 0) + gr; pAll += gr;
    }
    if (!(pAll > 0)) return;
    // Sum S over EXACTLY the districts that have shops, so the neutrality
    // proof holds: money in a district with nowhere to spend it must not leak
    // into the normaliser. Categories with no shop anywhere are excluded for
    // the same reason.
    const cats = {};
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || L.demolished || !L.kind || !TRADE[L.kind]) continue;
      cats[TRADE[L.kind].cat] = 1;
    }
    const S = {}; let sAll = 0;
    for (const dk in P) {
      const sp = LS[dk]; if (!sp) continue;
      let s = 0; for (const cat in cats) s += (sp[cat] || 0);
      S[dk] = s; sAll += s;
    }
    if (!(sAll > 0)) return;
    const out = {};
    for (const dk in P) {
      // a district the sim has nothing to say about keeps the physics answer
      const q = S[dk] > 0 ? (S[dk] / sAll) / (P[dk] / pAll) : 1;
      out[dk] = q;
      if (q > _dmHi) _dmHi = q;
      if (_dmLo === 0 || q < _dmLo) _dmLo = q;
    }
    _dm = out;
  }
  function demandOf(dk) {
    buildDemand();
    if (!_dm) return 0;                               // 0 == "the sim isn't answering"
    const q = _dm[dk];
    return q > 0 ? q : 1;
  }

  // TRADE_PER_M_HOUR — the ONE seeded number in the degrade path, and it is
  // SOLVED, not tasted. Requirement: with no cohort sim running, a food shop
  // at AVERAGE trade must hold exactly what the shipped constant held, so
  // this change redistributes money across the clock and the map without
  // inflating it. Working: TILL.food = 120 in a drawer dropped every DROP_H =
  // 2 h ⇒ flow_cash = 60 $/h. cashShare($8 diner ticket) = 0.458 ⇒ flow =
  // 131 $/h. Customers fall as the ticket rises (revenue per m² is far more
  // uniform across trades than ticket size is), so customers ∝ √(REF/ticket)
  // and flow = K·frontage·√(REF·ticket) with REF = $20, an ordinary retail
  // basket in this catalog. A typical 18×14 shop has frontage √252 = 15.9 m,
  // so K = 131 / (15.9·√160) = 0.65 customers per metre of counter per
  // average trading hour — about 10 an hour for that shop. Honest, and
  // deliberately the LOW end, so the cohort-fed path above is the richer one.
  const TRADE_PER_M_HOUR = 0.65, TICKET_REF = 20;
  // flowOf(lot) -> DOLLARS OF CASH per average trading hour that land in this
  // place's drawer. Prefers the real cohort spend; degrades to the physics of
  // the counter itself.
  // grossOf(lot) -> DOLLARS OF TRADE per average trading hour, cash and card
  // together. THE SCALE, and the only place TRADE_PER_M_HOUR is used — K was
  // solved from the shipped TILL.food = 120 (see its comment), so this is the
  // number that keeps the whole change a redistribution rather than an
  // inflation. It must never consult demandOf(): buildDemand() sums it.
  function grossOf(lot) {
    if (!lot || !TRADE[lot.kind]) return 0;
    const dk = tillDistrict(lot), tk = ticketOf(lot.kind, lot);
    const E = CBZ.cityEcon;
    const tier = (E && E.DISTRICTS && E.DISTRICTS[dk]) ? (E.DISTRICTS[dk].tier || 1) : 1;
    return frontage(lot) * TRADE_PER_M_HOUR * Math.sqrt(TICKET_REF * tk) * tier;
  }
  // flowOf(lot) -> DOLLARS OF CASH per average trading hour that land in this
  // place's drawer. gross trade × where the city's money actually is × the
  // fraction of this trade that is paid in notes.
  // nobody behind the counter: the war has its man (city/warcalled.js). Nothing is sold there
  function calledUp(lot) { return !!(CBZ.warCalled && CBZ.warCalled.shut(lot)); }
  function flowOf(lot) {
    if (!lot || !TRADE[lot.kind] || calledUp(lot) || isDesk(lot)) return 0;
    // THE SHAPE: neutral (capacity-weighted mean exactly 1.00) across the
    // world, so it bends the map without moving the total. 0 means the cohort
    // sim has not run yet — pure physics.
    const q = demandOf(tillDistrict(lot));
    return grossOf(lot) * (q > 0 ? q : 1) * cashShare(ticketOf(lot.kind, lot));
  }
  CBZ.cityTillFlow = flowOf;

  // ---- THE SALES BOOK --------------------------------------------------------
  // What people hand notes over for at this counter: the trade's stock at its
  // live price, and the services that are not on a shelf. How often each one is
  // a CASH sale follows the two rules this file already runs on: customers fall
  // as the price rises (the sqrt in grossOf) and cash falls as it rises
  // (cashShare), so a gun shop's drawer is mostly ammunition and now and then a
  // pistol. ADDING A SERVICE IS A ROW.
  const SERVICE = {
    gas: [["Fuel", 20, 3], ["Fuel", 30, 3], ["Fuel", 45, 2], ["Fuel", 60, 1]],
    lodging: [["A room for the night", 35, 4], ["Two nights", 70, 1]],
    motel: [["A room for the night", 45, 4], ["Two nights", 90, 1]],
    gym: [["Day pass", 12, 4], ["A month", 45, 1]], hospital: [["A visit", 60, 2]],
    casino: [["Chips", 40, 2], ["Chips", 100, 2]], transit: [["A fare", 3, 5], ["A day pass", 12, 1]],
    jewelry: [["Watch battery", 12, 1], ["Ring sized", 45, 1]], electronics: [["Phone screen", 60, 1]],
    security: [["A guard for the night", 180, 1]], hardware: [["Keys cut", 8, 2]], pawn: [["A loan paid back", 60, 2], ["A loan paid back", 120, 1]],
    arena: [["A ticket", 25, 4], ["Two tickets", 50, 3]], raceway: [["A ticket", 20, 3]], racepark: [["Track time", 40, 3]], paintball: [["A game", 25, 3]],
  };
  // drinks are not stock either: priced off the bar's own ticket
  function serviceOf(kind, lot) {
    const t = lot && CBZ.shopTrade ? CBZ.shopTrade(lot) : null; if (t && t.id === "spa") return [["A treatment", 60, 4], ["The steam room", 25, 3]];
    if (t && t.id === "bail") return [["A bond's premium", 100, 3], ["A bond's premium", 250, 1]];
    if (t && t.id === "optician") return [["Eyes tested", 25, 2]];
    if (t && (t.id === "books" || t.id === "camera")) return t.id === "camera" ? [["A film developed", 14, 3], ["A portrait", 40, 1]] : [];
    if (t && kind === "hardware") return [];                               // (keys are cut at a hardware shop, not a newsstand)
    if (kind === "bar") { const d = Math.max(4, Math.round(ticketOf("bar"))); return [["A beer", d, 5], ["Two beers", d * 2, 4], ["A round", d * 4, 2], ["Whiskey", d + 4, 3]]; }
    if (kind === "barber" && CBZ.barber) return CBZ.barber.cuts().map(function (h) { return [h.name, h.cost, 3]; });
    return SERVICE[kind] || [];
  }
  function lcg(h) { let v = (h * 4294967296) >>> 0; return function () { v = (v + 0x6D2B79F5) >>> 0; let t = Math.imul(v ^ (v >>> 15), 1 | v); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // the places a hash salt keeps apart. (NUMBERS: core/seed.js reads a salt as
  // an integer, so the strings this file used to pass were all salt 0, and
  // every cycle of a shop turned over in the same minute.)
  const SALT = { drop: 7101, bankN: 7102, bankAt: 7103, vault: 7104, reserve: 7105, owl: 7106, opens: 7107, shuts: 7108, day: 7200 };
  function h01(lot, salt) { return CBZ.hash01 ? CBZ.hash01(lot.cx || 0, lot.cz || 0, salt) : 0.5; }
  // sixty-four baskets this trade sells, equally likely, and what they average.
  // Re-dealt when the sky turns a day, at that day's prices.
  const _bask = {};
  function basketsOf(kind, day, lot) {
    const key = bookKey(kind, lot), B = _bask[key];
    if (B && B.day === day) return B;
    const E = CBZ.cityEcon, goods = [];
    const w = function (p) { return cashShare(p) * Math.sqrt(TICKET_REF / p); };
    for (const name of (E && E.stockFor ? E.stockFor(kind, lot) : []) || []) { const p = Math.round(E.buyPrice(name) || 0); if (p > 0) goods.push({ name: name, price: p, w: w(p) }); }
    for (const r of serviceOf(kind, lot)) goods.push({ name: r[0], price: Math.round(r[1]), w: w(r[1]) * r[2], one: true });
    if (!goods.length) goods.push({ name: "Something small", price: Math.max(3, Math.round(ticketOf(kind, lot))), w: 1, one: true });
    let W = 0; for (const x of goods) W += x.w;
    let kh = 0; for (let i = 0; i < key.length; i++) kh = (kh * 31 + key.charCodeAt(i)) | 0;
    const r = lcg(CBZ.hash01 ? CBZ.hash01(day, kh % 9973, 7300) : 0.5);
    // (stratified: basket i stands at its own 64th of the weight, so the dear
    // things are in the deal exactly as often as their weight says)
    const at = function (u) { let t = u * W; for (const x of goods) { if ((t -= x.w) <= 0) return x; } return goods[goods.length - 1]; };
    const list = []; let sum = 0;
    for (let i = 0; i < 64; i++) {
      const a = at((i + r()) / 64), n = a.one || a.price > 12 ? 1 : 1 + ((r() * 2.6) | 0);
      const basket = { name: a.name, n: n, amt: a.price * n };
      // small things are bought with other small things
      if (!a.one && a.price <= 25) { for (let k = 0; k < 2; k++) { if (r() > 0.55) continue; const b = at(r()); if (b === a || b.one || b.price > 25) continue; basket.amt += b.price; basket.name += " and " + b.name; break; } }
      list.push(basket); sum += basket.amt;
    }
    return (_bask[key] = { day: day, list: list, mean: sum / 64 });
  }
  // the hour of the day by which `u` average-trading hours have passed
  function curveHour(cum, u) {
    let lo = 0, hi = BINS;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= u) lo = m; else hi = m; }
    const c = cum[lo + 1] - cum[lo];
    return (lo + (c > 0 ? (u - cum[lo]) / c : 0)) * BW;
  }
  // dayBook(lot, d) -> { t: [hours], amt: [..], cum: [..], b: [baskets] }, dealt
  // once. The day's takings are the flow the lot has that day; whatever the
  // market does later, a sale that was made stays made.
  const BOOK_DAYS = 9;
  function dayBook(lot, d) {
    const s = cashState(lot), B = s.books || (s.books = new Map());
    let k = B.get(d); const gone = calledUp(lot);
    // (the day he leaves he takes the drawer with him and today's page is torn out; the days before were sold and stay)
    if (k && (!!k.gone === gone || d < Math.floor(absH() / 24))) return k;
    const T = TRADE[lot.kind], cum = curveTable(T ? T.cls : "retail", lotHours(lot)), G = basketsOf(lot.kind, d, lot);
    const r = lcg(CBZ.hash01 ? CBZ.hash01((lot.cx || 0) + d * 0.7, lot.cz || 0, SALT.day + (d % 997)) : 0.5);
    const want = flowOf(lot) * 24 / Math.max(1, G.mean), n = Math.floor(want) + (r() < want % 1 ? 1 : 0);
    k = { t: [], amt: [], cum: [0], b: [], gone: gone };
    for (let i = 0; i < n; i++) {
      const b = G.list[(r() * 64) | 0];
      k.t.push(d * 24 + curveHour(cum, (i + r()) / n * 24)); k.amt.push(b.amt); k.b.push(b); k.cum.push(k.cum[i] + b.amt);
    }
    B.set(d, k);
    if (B.size > BOOK_DAYS) { const now = Math.floor(absH() / 24); for (const q of Array.from(B.keys())) if (q < now - 7 || q > now + 1) B.delete(q); }
    return k;
  }
  function firstAfter(t, a) { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] <= a) lo = m + 1; else hi = m; } return lo; }
  // what the book says was rung up in (a, b]
  function bookSum(lot, a, b) {
    let sum = 0;
    if (!(b > a)) return 0;
    for (let d = Math.floor(a / 24), e = Math.floor(b / 24); d <= e; d++) { const k = dayBook(lot, d); sum += k.cum[firstAfter(k.t, b)] - k.cum[firstAfter(k.t, a)]; }
    return sum;
  }
  // what actually went in: the book, except while the shop was attended, when
  // it is the sales somebody made (city/customers.js)
  function rungUp(lot, a, b) {
    const s = cashState(lot);
    let sum = bookSum(lot, a, b);
    for (const m of s.seen) { const x = Math.max(a, m.a), y = Math.min(b, m.b); if (y > x) sum -= bookSum(lot, x, y); }
    for (const e of s.sold) if (e.t > a && e.t <= b) sum += e.amt;
    return sum;
  }
  // the same, as a list: [{ t, amt, name }]
  function salesOf(lot, a, b) {
    const s = cashState(lot), out = [];
    for (let d = Math.floor(a / 24), e = Math.floor(b / 24); d <= e; d++) {
      const k = dayBook(lot, d);
      for (let i = firstAfter(k.t, a); i < k.t.length && k.t[i] <= b; i++) if (!s.seen.some(function (m) { return k.t[i] > m.a && k.t[i] <= m.b; })) out.push({ t: k.t[i], amt: k.amt[i], name: k.b[i].name });
    }
    for (const e of s.sold) if (e.t > a && e.t <= b) out.push({ t: e.t, amt: e.amt, name: e.name });
    return out.sort(function (x, y) { return x.t - y.t; });
  }
  // the next sale the book has down after `t`: who city/customers.js sends in
  function nextSale(lot, t) {
    for (let d = Math.floor(t / 24), e = d + 2; d < e; d++) { const k = dayBook(lot, d), i = firstAfter(k.t, t); if (i < k.t.length) return { t: k.t[i], amt: k.amt[i], name: k.b[i].name }; }
    return null;
  }
  // attend(lot, true): from now on only sale() puts money in this drawer
  function openSeen(s) { const m = s.seen[s.seen.length - 1]; return m && m.b === Infinity ? m : null; }
  function attend(lot, on) {
    if (!lot || !canRobTill(lot.kind, lot)) return;
    const s = cashState(lot), now = absH(), m = openSeen(s);
    if (on && !m) { tidy(s, now); s.seen.push({ a: now, b: Infinity }); }
    else if (!on && m) m.b = now;
  }
  function attended(lot) { return !!(lot && lot._cash && openSeen(lot._cash)); }
  function sale(lot, o) {
    if (!lot || !o || !(o.amt > 0) || !canRobTill(lot.kind, lot) || (!attended(lot) && !o.you)) return false;     // (o.you: what you hand over yourself is never one of the book's own sales)
    cashState(lot).sold.push({ t: absH(), amt: Math.round(o.amt), name: o.name || "" });
    return true;
  }
  // money put back into a shop (city/racket.js: what a thief was run down for)
  function deposit(lot, n) {
    n = Math.floor(n || 0);
    if (!lot || !(n > 0) || !canRobTill(lot.kind, lot)) return 0;
    cashState(lot).outs.push({ t: absH(), pt: "safe", amt: -n, kept: 0 });
    return n;
  }
  // the entries a bank run has carried off
  function tidy(s, now) {
    const old = now - 24 * 7;
    if (s.sold.length > 40) s.sold = s.sold.filter(function (e) { return e.t > old; });
    if (s.outs.length > 20) s.outs = s.outs.filter(function (e) { return e.t > old; });
    if (s.seen.length > 12) s.seen = s.seen.filter(function (m) { return m.b > old; });
  }

  // ---- the cash points -----------------------------------------------------
  const DROP_H = 2;            // a keeper drops the drawer into the safe ~2-hourly
  const HIT_FADE_DAYS = 3;     // PACE days (core/daynight.js) a shop remembers being stuck up
  // The register and the safe are one book: `sold` is what was rung up while
  // somebody watched, `seen` when that was, `outs` every dollar that left ({t,
  // pt, amt}; a stick-up's `kept` is what the robber did not get, which the
  // shop put in the safe). The vault keeps its own mark: it is not trade.
  function cashState(lot) {
    return lot._cash || (lot._cash = { sold: [], seen: [], outs: [], float: null, floatAt: -1, books: null,
                                       vault: null, vaultTook: 0, vaultMark: -1, hits: 0, hitAt: -1e9, hits0: 0, hitAt0: -1e9 });
  }
  // THE ANTI-FARM RULE, AND IT IS A REAL RETAIL BEHAVIOUR, NOT A COOLDOWN:
  // a shop that has just been robbed starts dropping the drawer more often
  // ("clerk cannot open safe"). Rob it three times and the register holds a
  // quarter as much — so the same target genuinely degrades and you MOVE.
  // It fades over HIT_FADE_DAYS, and the shop card SAYS it is happening, so
  // it is a visible consequence and not a hidden nerf.
  function hitsNow(lot) {
    if (!CBZ.CONFIG.TILL_HIT_MEMORY) return 0;
    const s = cashState(lot);
    if (!(s.hits > 0)) return 0;
    const age = absH() - s.hitAt;
    // GAMEPLAY PACE: the grudge fades over HIT_FADE_DAYS PACE days of real play
    // (3 x 150 s), converted into the sky hours absH() counts in.
    const fadeH = HIT_FADE_DAYS * CBZ.PACE_DAY_SECONDS / CBZ.hourSeconds();
    const f = Math.min(1, 1 - age / fadeH);
    return f > 0 ? s.hits * f : 0;
  }
  /* HOW OFTEN THE DRAWER IS DROPPED in one ordinary shift: 1, or more for a shop
     that has been robbed lately. It is settled when the shift begins, off what
     the shop remembered THEN. (It read the grudge as it stood this second: the
     grudge fades, so the shift's start moved with every read and a robbed drawer
     flickered; and the robbery itself moved it, so the drawer's money dropped
     into a safe you had that moment emptied.) */
  function hitsAt(s, at) {
    const h = s.hitAt <= at ? s.hits : s.hits0, t = s.hitAt <= at ? s.hitAt : s.hitAt0;
    if (!CBZ.CONFIG.TILL_HIT_MEMORY || !(h > 0)) return 0;
    return h * Math.max(0, Math.min(1, 1 - (at - t) / (HIT_FADE_DAYS * CBZ.PACE_DAY_SECONDS / CBZ.hourSeconds())));
  }
  function shiftOf(lot, now) { return boundary(now, DROP_H, h01(lot, SALT.drop)); }
  function dropsPer(lot, now) { return 1 + Math.ceil(hitsAt(cashState(lot), shiftOf(lot, now == null ? absH() : now)) - 0.001); }
  function dropHours(lot, now) { return DROP_H / dropsPer(lot, now); }
  // the deposit run: 1-3 game days, DETERMINISTIC per lot (world data -> hash,
  // never Math.random), with its own phase so the whole city does not bank at
  // the same minute. The safe is fattest right before the pickup: that is a
  // thing you can learn about a place, which is the point.
  function bankHours(lot) { return 24 * (1 + Math.floor(h01(lot, SALT.bankN) * 3)); }
  // most recent scheduled boundary of a cycle, in absolute game hours
  function boundary(now, period, phase) {
    const off = phase * period;
    return Math.floor((now - off) / period) * period + off;
  }
  // when the drawer was last dropped, and when the bank last called
  function shiftStart(lot, now) {
    const b = shiftOf(lot, now), sub = dropHours(lot, now);
    return b + Math.floor((now - b) / sub + 1e-9) * sub;
  }
  function bankStart(lot, now) { return boundary(boundary(now, bankHours(lot), h01(lot, SALT.bankAt)), DROP_H, h01(lot, SALT.drop)); }
  // An entry in the future is the day clock re-anchored under us (a world
  // rebuild, a loaded save): that book belongs to another world.
  function sane(lot, now) {
    const s = cashState(lot), f = function (e) { return e.t <= now + 1e-6; };
    if (s.outs.length && !s.outs.every(f)) s.outs = s.outs.filter(f);
    if (s.sold.length && !s.sold.every(f)) s.sold = s.sold.filter(f);
    if (s.seen.length && s.seen.some(function (m) { return m.a > now + 1e-6; })) s.seen = s.seen.filter(function (m) { return m.a <= now; });
    return s;
  }
  // what the drops of [a, b) left in the safe, less everything taken on the way
  function dropped(lot, s, a, b, now) {
    let v = rungUp(lot, a, b);
    for (const e of s.outs) if (e.t > a && e.t <= now) {
      if (e.pt === "safe") v -= e.amt;
      else if (e.t <= b) v -= e.amt;                    // (what he left behind was dropped with the rest)
      else v += e.kept || 0;                            // secured the moment he ran
    }
    return v;
  }
  // the drop safe before anybody ran it short: every drop since the bank call.
  // A shop robbed of its float owes itself that float across the bank call too.
  function safeRaw(lot, now, s) {
    const a = bankStart(lot, now);
    let owed = 0;
    if (s.outs.length && s.outs[0].t <= a) { const a0 = bankStart(lot, a - 0.01); owed = Math.min(0, dropped(lot, s, a0, a, a)); }
    return owed + dropped(lot, s, a, shiftStart(lot, now), now);
  }
  /* THE CHANGE FLOAT a shift opens on, in fives, held still for the shift (it
     read the live flow, so it crept with the market). It comes out of the
     safe's drops: a shop robbed of its float opens the next one short until it
     has traded it back. */
  function floatOf(lot, now, s) {
    const at = shiftStart(lot, now);
    if (s.floatAt !== at) {
      const full = Math.max(65, 5 * Math.round(Math.max(flowOf(lot) * 1.15, (TILL[lot.kind] || 120) * 0.55) / (1 + (dropsPer(lot, now) - 1) * 0.45) / 5));
      s.floatAt = at;
      s.float = Math.max(0, Math.min(full, full + safeRaw(lot, now, s)));
    }
    return s.float;
  }
  function drawerNow(lot, now, s) {
    const a = shiftStart(lot, now);
    let v = floatOf(lot, now, s) + rungUp(lot, a, now);
    for (const e of s.outs) if (e.pt === "register" && e.t > a) v -= e.amt + (e.kept || 0);
    return v;
  }
  // The safe, as somebody opening it finds it. The drawer can never be below
  // nothing: if the book says it is, the difference is the safe's, so the two
  // always add up to what the shop has.
  function safeNow(lot, now, s) { return safeRaw(lot, now, s) + Math.min(0, drawerNow(lot, now, s)); }
  // window start for the vault: the later of its scheduled clear and the last
  // time somebody emptied it. Its cycle is a QUERY, not a constant: a reserve
  // banks quarterly and a branch weekly (see vaultCycleH / the RESERVE header).
  function vaultStart(lot, now) {
    const s = cashState(lot), sched = boundary(now, vaultCycleH(lot), h01(lot, SALT.vault));
    const robbed = s.vault != null && s.vault <= now ? s.vault : null;
    return robbed == null ? sched : Math.max(robbed, sched);
  }
  // which cash points does this place have?
  function pointsOf(lot) {
    if (!lot) return [];
    if (lot._tillSpec) return [lot._tillSpec.point || "vault"];
    // a demolished storefront is not a business: no trade, no drawer, no safe.
    if (lot.demolished) return [];
    const k = lot.kind;
    if (k === "bank") return ["vault"];
    if (!canRobTill(k, lot)) return [];
    if (!CBZ.CONFIG.TILL_SAFE_POINTS) return ["register"];
    return k === "casino" ? ["register", "safe", "vault"] : ["register", "safe"];
  }

  // A place that is NOT a shop lot: a truck, a stash, a cage. ONE call and it
  // is a first-class take source — holds/take/deplete all work on it and the
  // audit sees it. `amount` may be a number OR a function reading a balance
  // SOMEBODY ELSE owns; pass `drain` alongside it and the take is written
  // back to THEM, so this never keeps a mirror of another module's money
  // (the parallel-bookkeeping trap that killed proptypes.js).
  function declare(src, spec) {
    if (!src || !spec) return src;
    src._tillSpec = {
      name: spec.name || "stash", kind: spec.kind || "stash", point: spec.point || "vault",
      amount: spec.amount, of: spec.of, drain: spec.drain,
      depletes: spec.depletes !== false,
    };
    if (typeof spec.amount === "number") src._tillBal = Math.max(0, spec.amount);
    _audit.declared++;
    return src;
  }
  function specHolds(src) {
    const sp = src._tillSpec;
    let amt = 0;
    if (typeof sp.amount === "function") { try { amt = sp.amount(src) || 0; } catch (e) { amt = 0; } }
    else amt = src._tillBal || 0;
    return Math.max(0, amt);
  }

  const PT_NAME = { register: "the register", safe: "the safe", vault: "the vault" };
  // holds(src, opts) -> what this source ACTUALLY has right now. Never capped
  // by a constant. opts.point picks a cash point ("register" by default, or
  // "best" for the fattest one this place has).
  function holds(src, opts) {
    opts = opts || {};
    const out = { amount: 0, kind: "", name: "", why: "", depletes: true, point: "", of: 0 };
    if (!src) { out.why = "nothing there"; return out; }
    if (src._tillSpec) {
      const sp = src._tillSpec;
      out.kind = sp.kind; out.name = sp.name; out.point = sp.point;
      out.depletes = sp.depletes;
      out.amount = out.of = Math.round(specHolds(src));
      if (!(out.amount > 0)) out.why = "already emptied";
      return out;
    }
    const pts = pointsOf(src);
    if (!pts.length) { out.why = "no cash point here"; return out; }
    let pt = opts.point || "register";
    if (pt === "best" || pts.indexOf(pt) < 0) {
      let best = pts[0], bv = -1;
      for (let i = 0; i < pts.length; i++) { const v = holds(src, { point: pts[i] }).amount; if (v > bv) { bv = v; best = pts[i]; } }
      pt = best;
    }
    out.point = pt;
    out.kind = src.kind || "";
    out.name = (src.building && src.building.name) || PT_NAME[pt];
    if (!CBZ.CONFIG.TILL_IS_BALANCE) {
      // FLAG OFF: the shipped constant, byte-for-byte (district multiplier
      // and all) — one line back to the old world.
      const base = TILL[src.kind] || 100;
      const E = CBZ.cityEcon; let mul = 1;
      if (E && E.playerDistrict) { const dk = E.playerDistrict(); mul = (dk === "uptown" || dk === "island") ? 1.4 : (dk === "projects" ? 0.75 : 1); }
      out.amount = out.of = Math.round(base * mul);
      return out;
    }
    const now = absH(), s = sane(src, now);
    if (pt === "vault") {
      const ws = vaultStart(src, now);
      let hrs = curveInteg("retail", ws, now);
      // An untouched bank vault always holds real working reserves rather than
      // hashing to $0 right after a weekly/quarterly cycle boundary.
      if ((s.vault == null || s.vault > now) && (src.kind === "bank" || src.kind === "casino")) hrs = Math.max(hrs, vaultCycleH(src) * 0.30);
      const amt = vaultAmount(src, hrs, flowOf(src) * Math.max(0, hrs));
      if (s.vaultMark !== ws) { s.vaultTook = 0; s.vaultMark = ws; }
      out.of = Math.round(amt);
      out.amount = Math.max(0, Math.round(amt - s.vaultTook));
    } else out.amount = out.of = Math.max(0, Math.round(pt === "register" ? drawerNow(src, now, s) : safeNow(src, now, s)));
    if (!(out.amount > 0)) {
      out.why = (src.kind && shopShutSoft(src)) ? "shut, the drawer's dropped for the night" : "already emptied";
    }
    return out;
  }
  // shops.js's shopShut() is declared later in the file (registry section);
  // this is the guarded early read so `holds` can explain an empty drawer.
  function shopShutSoft(lot) { try { return shopShut(lot); } catch (e) { return false; } }

  // A BANK BRANCH holds the district's banked business cash. Derived, not
  // typed: it is the sum of what every shop in the district drops into its
  // safe, split across the branches serving that district, over a weekly
  // pickup cycle. Sanity: ~20 shops × ~$60/h cash × 24 h × 7 d ≈ $200k for a
  // single branch — which lands inside the researched $120k-$250k band for a
  // high-street branch's cash vault. The research validates the derivation;
  // it is not the source of the number.
  /* ==========================================================================
     THE RESERVE — WHY ONE VAULT IN THE WORLD HOLDS TENS OF MILLIONS.

     OWNER (2026-08-02): "realistic amounts of money — even 10s or 100s of
     millions can be in these things."

     A BRANCH cannot honestly hold that and this file already proves why: a
     branch vault is the district's banked retail cash over a weekly pickup,
     which lands at $120k-$250k, and that IS what a high-street branch holds.
     Typing a bigger number on a branch would be the exact "dumb hardcoded
     limit" the whole ledger exists to delete.

     But a city does not only have branches. It has ONE cash-processing centre
     — the place the armoured trucks actually drive to, where the notes of the
     whole city sit between the tills and the shredder. That building can
     honestly hold two orders of magnitude more, and the number is still
     DERIVED from this ledger and nothing else.

     THE DERIVATION, and it is checked two independent ways because a number
     this big has to be defensible:

       C = Σ over every district of districtCash(d).cash
           = dollars of PHYSICAL CASH per average trading hour that the
             businesses of this city take in. Every term is already in this
             file and is already bounded by what the cohort sim spent.

       (a) BY CYCLE. A cash centre banks on a quarterly armoured cycle, not a
           weekly one, so it holds C × (24 × 90) average trading hours.
       (b) BY FLOAT. Published US figures: currency in circulation (~$2.3T)
           runs ~2.3x annual CASH retail sales (~$1T), and ~10-13% of currency
           outstanding sits in Reserve Bank + commercial bank vaults rather
           than in wallets and tills. So the vaulted note float is
           C × 8760 × 2.3 × 0.12 = C × 2418.

     (a) gives C × 2160 and (b) gives C × 2418 — within 12% of each other from
     two unrelated anchors, which is the reason to believe either. We take the
     CYCLE form, because it is the one that also has to be true of the refill:
     empty the reserve and it takes a real quarter of the city's whole cash
     intake to fill again. There is no cooldown here, exactly as there is none
     anywhere else in this file — the emptiness IS the cooldown, and at this
     scale the emptiness lasts.

     WHAT THIS DOES *NOT* DO: it does not mint. Every dollar of C already
     passed through a shop's drawer in this model, and the reserve is where
     those dollars physically SIT afterwards. It also scales with the world
     rather than with a constant: a 10x city (GAMEPLAN's scale pillar) has 10x
     the shops, therefore 10x C, therefore a reserve in the hundreds of
     millions — with no number in this file changed. The owner's upper figure
     is a function of the map, not of a literal.
     ========================================================================= */
  const RESERVE_CYCLE_DAYS = 90;
  // which cash cycle a vault runs on, in hours. A branch and a casino count
  // room bank weekly; the reserve banks quarterly.
  function vaultCycleH(lot) {
    return vaultTierOf(lot) === "reserve" ? 24 * RESERVE_CYCLE_DAYS : 24 * 7;
  }
  // WHICH bank is the reserve. Deterministic and derived from the world, never
  // authored: the biggest bank building in the city is its cash centre, ties
  // broken by position hash so a seed always picks the same one. Cached per
  // arena object, so a rebuild re-picks and a demolished reserve is re-elected.
  let _resArena = null, _resLot = null;
  function reserveLot() {
    if (!CBZ.CONFIG.TILL_RESERVE_VAULT) return null;
    const A = CBZ.city && CBZ.city.arena;
    if (!A) return null;
    if (_resArena === A && _resLot && !_resLot.demolished) return _resLot;
    _resArena = A; _resLot = null;
    const lots = A.shopLots || A.lots || [];
    let best = null, bw = -1;
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || L.demolished || L.kind !== "bank" || !L.building) continue;
      // frontage is this file's own size measure; the hash is a stable
      // tie-break, never a re-roll.
      const w = frontage(L) + (CBZ.hash01 ? CBZ.hash01(L.cx, L.cz, SALT.reserve) * 0.5 : 0);
      if (w > bw) { bw = w; best = L; }
    }
    _resLot = best;
    return _resLot;
  }
  // "branch" | "reserve" | "count" | "" — the ONE answer to "what grade of
  // vault is this", so bank.js draws a strongroom or a blast-door cash centre
  // off the same fact the money comes from.
  function vaultTierOf(lot) {
    if (!lot || lot._tillSpec) return "";
    if (lot.kind === "casino") return "count";
    if (lot.kind !== "bank") return "";
    return (CBZ.CONFIG.TILL_RESERVE_VAULT && reserveLot() === lot) ? "reserve" : "branch";
  }
  // C — the city's physical cash intake, dollars per average trading hour.
  // Summed over districts through the SAME districtCash() a branch vault and
  // an armoured truck's load are derived from, so the three can never disagree.
  function cityCashFlow() {
    const A = CBZ.city && CBZ.city.arena, lots = (A && A.shopLots) || [];
    const seen = {};
    let c = 0;
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i]; if (!L || L.demolished || !L.kind) continue;
      const dk = tillDistrict(L);
      if (seen[dk]) continue;
      seen[dk] = 1;
      c += districtCash(dk).cash;
    }
    return c;
  }

  /* IN FRONTIER A TOWN'S BANK IS ITS COUNTRY'S BANK. There is one of it, no branch round the corner and no cash centre
     behind it: what a whole country keeps in notes lies in that one room. Counted as a high-street branch it held $53,000 to
     $174,000 (measured, seed 90210), less than one armoured truck brings it. The rhythm stays the ledger's own (so a vault
     somebody emptied is empty), the scope is the country: $2M to $8M in a town, some $46M in the capital's reserve, a few
     hundred thousand in a casino's cage. */
  const COUNTRY = { branch: 45, reserve: 4, casino: 30 };
  function vaultAmount(lot, hrs, fallback) {
    const n = vaultCash(lot, hrs, fallback);
    if (!CBZ.FRONTIER) return n;
    return n * (lot.kind === "casino" ? COUNTRY.casino : lot.kind !== "bank" ? 1 : vaultTierOf(lot) === "reserve" ? COUNTRY.reserve : COUNTRY.branch);
  }
  function vaultCash(lot, hrs, fallback) {
    if (lot.kind !== "bank" && lot.kind !== "casino") return fallback;
    const A = CBZ.city && CBZ.city.arena, lots = (A && A.shopLots) || [];
    const dk = tillDistrict(lot);
    if (vaultTierOf(lot) === "reserve") {
      // THE CASH CENTRE. `hrs` is already integrated over the quarterly window
      // (vaultCycleH), so this is C × the trading hours actually elapsed since
      // the last pickup — the same arithmetic a branch runs, over a bigger
      // scope and a longer cycle. A reserve you emptied yesterday is empty.
      const c = cityCashFlow();
      if (c > 0) return c * Math.max(0, hrs);
      return fallback;
    }
    if (lot.kind === "casino") {
      // THE CAGE / COUNT ROOM is the money players actually lost in this city:
      // sim/npcecon.js banks every cohort's entertainment spend into entPool,
      // and this casino's share of it is physically in the house.
      const NE = CBZ.npcEcon;
      const pool = (NE && NE.entPool) ? NE.entPool() : 0;
      if (pool > 0) {
        let mine = 0, all = 0;
        for (let i = 0; i < lots.length; i++) { const L = lots[i]; if (!L || L.kind !== "casino" || L.demolished) continue; const w = tradeWeight(L); all += w; if (L === lot) mine = w; }
        if (all > 0) return pool * (mine / all);
      }
      return fallback;
    }
    const dc = districtCash(dk);
    if (!(dc.cash > 0)) return fallback;
    return dc.cash * Math.max(0, hrs) / Math.max(1, dc.branches);
  }
  // districtCash(dk) -> {cash: $/hr of PHYSICAL CASH the businesses in this
  // district take in, branches: how many bank branches serve it}. The one
  // answer to "how much money is moving through this part of town", and the
  // reason a bank vault, an armored truck's load and a district's fatness are
  // three readings of one number instead of three tables.
  let _dcT = -1e9, _dc = {};
  function districtCash(dk) {
    if (_sNow() - _dcT > 20) { _dc = {}; _dcT = _sNow(); }
    if (_dc[dk]) return _dc[dk];
    const A = CBZ.city && CBZ.city.arena, lots = (A && A.shopLots) || [];
    let cash = 0, branches = 0;
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i]; if (!L || L.demolished || !L.kind) continue;
      if (tillDistrict(L) !== dk) continue;
      if (L.kind === "bank") { branches++; continue; }
      cash += flowOf(L);
    }
    return (_dc[dk] = { cash: cash, branches: branches });
  }

  // THE BUSINESS IS POORER. corps.robOutlet was already the one honest line in
  // this file; it now runs for EVERY take, alongside the NPC company that
  // actually owns the lot (city/companies.js's co.cash — the number the phone
  // and the leaderboards already display).
  function books(src, amt, point) {
    if (!(amt > 0) || !src || src._tillSpec) return;
    try { if (CBZ.corps && CBZ.corps.robOutlet) CBZ.corps.robOutlet(src, amt); } catch (e) {}
    try { if (CBZ.cityCompanyRob) CBZ.cityCompanyRob(src, amt); } catch (e) {}
    // THE CAGE IS THE HOUSE'S WIN. sim/npcecon.js banks every cohort's
    // entertainment spend into entPool and vaultAmount() reads this casino's
    // share of it — so taking the count room has to DRAIN the same pool, or
    // the cage would refill itself out of nothing. drainEntPool is the
    // module's own existing writer; we keep no copy of the number.
    if (point === "vault" && src.kind === "casino") {
      try { if (CBZ.npcEcon && CBZ.npcEcon.drainEntPool) CBZ.npcEcon.drainEntPool(amt); } catch (e) {}
    }
  }

  const _audit = { takes: 0, taken: 0, minted: 0, deniedEmpty: 0, declared: 0, legacyFlat: 0 };
  // take(src, opts) -> MOVE money out of a real balance and report what
  // actually moved. It NEVER pays the player: the caller owns where the money
  // goes (a wallet, a loot pile, a mission bag, a crew cut), which is why this
  // is not a 53rd transaction path.
  //   opts: {point, max, frac, dryRun, by}
  function take(src, opts) {
    opts = opts || {};
    const h = holds(src, opts);
    const res = { taken: 0, of: h.of, kind: h.kind, name: h.name, point: h.point, emptied: false, why: h.why };
    let want = h.amount;
    if (opts.frac > 0) want = h.amount * Math.min(1, opts.frac);
    if (opts.max > 0) want = Math.min(want, opts.max);
    want = Math.floor(want);
    if (!(want > 0)) { _audit.deniedEmpty++; res.why = res.why || "empty"; return res; }
    if (opts.dryRun) { res.taken = want; res.emptied = want >= h.amount; return res; }
    // the money-printer detector: with TILL_IS_BALANCE off, `holds` answers
    // from the old flat constant and there is no balance behind the dollars.
    // That is exactly what `minted` counts, and it is pinned at 0.
    if (!CBZ.CONFIG.TILL_IS_BALANCE && !src._tillSpec) _audit.minted++;
    if (src._tillSpec) {
      const sp = src._tillSpec;
      if (typeof sp.drain === "function") { try { sp.drain(want, src); } catch (e) {} }
      else src._tillBal = Math.max(0, (src._tillBal || 0) - want);
    } else {
      const s = cashState(src), now = absH(), robbed = want >= h.amount || opts.rob;
      if (h.point === "vault") {
        // the clear mark moves to NOW and the vault refills at the rate the
        // money really arrives; a partial take is remembered against its cycle
        if (robbed) { s.vault = now; s.vaultTook = 0; s.vaultMark = now; }
        else s.vaultTook += want;
      } else {
        // ROB IT AND IT IS EMPTY. A stick-up clears the point outright even if
        // a resisting clerk only let you reach half of it: what you did not
        // grab, the shop secures the instant you run (out of the drawer into
        // the safe), and the business is billed only for what actually left
        // with you. There is no cooldown anywhere in this file: the emptiness
        // IS the cooldown, and the next customer's money is the first in it.
        // A non-hostile take (a wage, protection) is only the money it took.
        tidy(s, now);
        s.outs.push({ t: now, pt: h.point, amt: want, kept: robbed && h.point === "register" ? h.amount - want : 0 });
      }
      // THE SHOP ONLY REMEMBERS BEING ROBBED. `opts.rob` is what arms the
      // drop-more-often response, so collecting a wage out of the same drawer
      // does not make the keeper start banking hourly.
      if (opts.rob && (h.point === "register" || h.point === "safe")) {
        const h = hitsNow(src);
        if (s.hitAt <= shiftOf(src, now)) { s.hits0 = s.hits; s.hitAt0 = s.hitAt; }      // (what it remembered when this shift began)
        s.hits = Math.min(6, h + 1); s.hitAt = now;
      }
      books(src, want, h.point);
    }
    // A HOSTILE TAKE BY YOUR HAND IS A ROBBERY, whatever was robbed: a
    // register at gunpoint, a drawer nobody is watching, a drop safe, a
    // teller's window, a vault, a truck. They all pass through this line and
    // nowhere else, so this is where city/stickup.js hears of it: the take
    // is hot until you are clear, and the men who were in on it are owed.
    if (opts.by === "player" && (opts.rob || (src._tillSpec && src._tillSpec.kind === "armored")) && CBZ.cityStickup) {
      try { CBZ.cityStickup.took(src, want, h.point); } catch (e) {}
    }
    _audit.takes++; _audit.taken += want;
    res.taken = want; res.emptied = want >= h.amount;
    return res;
  }
  function deplete(src, amount, opts) { return take(src, Object.assign({}, opts || {}, { max: amount })); }

  // tillEstimate(kindOrLot) — kept at its ORIGINAL name and call shape so the
  // ~4 label sites in this file need no rewrite, but it now answers about a
  // PLACE when it is given one. A bare kind (no lot) can only be answered by
  // the legacy flat table, and every such answer is counted by the ratchet.
  function tillEstimate(kindOrLot) {
    if (kindOrLot && typeof kindOrLot === "object") return holds(kindOrLot, { point: "register" }).amount;
    _audit.legacyFlat++;
    const base = TILL[kindOrLot] || 100;
    const E = CBZ.cityEcon; let mul = 1;
    if (E && E.playerDistrict) { const dk = E.playerDistrict(); mul = (dk === "uptown" || dk === "island") ? 1.4 : (dk === "projects" ? 0.75 : 1); }
    return Math.round(base * mul);
  }

  // (does this trade's counter keep a register you can rob: city/interact.js)
  CBZ.cityTillTrade = canRobTill;
  CBZ.cityTill = {
    holds: holds, take: take, deplete: deplete, declare: declare,
    points: pointsOf, flow: flowOf, hits: hitsNow, districtCash: districtCash,
    districtOf: tillDistrict, demand: demandOf, clockReset: tillClockReset,
    now: absH,
    // THE SALES (see THE SALES BOOK): what was sold in (a, b], in hours; what
    // the book has down next; and, for a shop somebody can see, who rings it up
    sales: salesOf, next: nextSale, attend: attend, attended: attended, sale: sale, deposit: deposit,
    // WHAT GRADE OF VAULT THIS IS, and the city-scale number behind it. Read by
    // city/bank.js (a strongroom vs a cash centre — different door, different
    // room, different guard) and city/casino.js (the count room). The MONEY and
    // the ARCHITECTURE come from the same fact, so they can never disagree.
    vaultTier: vaultTierOf,
    reserveLot: reserveLot,
    cityCashFlow: cityCashFlow,
    vaultCycleH: vaultCycleH,
    // "when does this place next get cleared out on its own", in game hours —
    // exposed so a UI can say "bank run in 6 h" instead of inventing a timer.
    nextClear: function (lot, pt) {
      if (!lot || lot._tillSpec) return 0;
      const now = absH();
      if (pt !== "safe" && pt !== "vault") return shiftStart(lot, now) + dropHours(lot) - now;
      const per = pt === "safe" ? bankHours(lot) : vaultCycleH(lot);
      return boundary(now, per, h01(lot, pt === "safe" ? SALT.bankAt : SALT.vault)) + per - now;
    },
  };
  // RATCHET. `minted` is the money-printer detector and is PINNED AT 0: it
  // counts dollars handed out that came from no balance at all (structurally
  // only reachable with TILL_IS_BALANCE off). `legacyFlat` counts answers
  // still produced by the old per-kind constant and may only ever go DOWN —
  // it is 0 in shipped code because every call site now passes a place.
  // `points`, `spread` and `flowSource` are printed BESIDE them so a "fix"
  // that simply stops answering cannot pass: `spread` is the ratio of the
  // fattest to the leanest live register in the world, and a world where
  // every till is the same number reads 1.
  CBZ.cityTillAudit = function () {
    const A = CBZ.city && CBZ.city.arena, lots = (A && A.shopLots) || [];
    let points = 0, hi = 0, live = 0, sim = 0, sum = 0, nonzero = 0;
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i]; if (!L) continue;
      const pts = pointsOf(L); points += pts.length;
      if (pts.indexOf("register") < 0) continue;
      const v = holds(L, { point: "register" }).amount;
      live++; if (v > hi) hi = v;
      if (v > 0) { nonzero++; sum += v; }
      const NE = CBZ.npcEcon, LS = NE && NE.lastSpend;
      if (LS && LS[tillDistrict(L)]) sim++;
    }
    const mean = nonzero > 0 ? sum / nonzero : 0;
    return {
      takes: _audit.takes, taken: Math.round(_audit.taken), minted: _audit.minted,
      deniedEmpty: _audit.deniedEmpty, declared: _audit.declared,
      legacyFlat: _audit.legacyFlat, points: points, registers: live,
      // the fattest live drawer in the world against the mean of the drawers
      // that have anything in them, plus how many are empty right now. A
      // world of identical constants reads spread 1.0 and empty 0; a world
      // with a real clock and a real map does not.
      hi: hi, mean: Math.round(mean), empty: live - nonzero,
      spread: mean > 0 ? +(hi / mean).toFixed(2) : 0,
      // "sim" once sim/npcecon.js has run an hour and the cohort spend is
      // answering; "derived" while the counter's own physics is.
      flowSource: live === 0 ? "none" : (sim >= live ? "sim" : sim > 0 ? "mixed" : "derived"),
      // THE RECONCILIATION, AS A NUMBER. `pathRatio` is the shop-weighted mean
      // of the cohort demand index over the whole world, and the derivation
      // makes it EXACTLY 1.00 — that is the proof the sim half bends the map
      // without moving the total, so the calibration to the shipped constant
      // still holds. **PIN pathRatio AT 1.00 (± 0.01).** If it drifts, the
      // two halves have started disagreeing about scale again, which is the
      // exact fault the first gate run caught.
      pathRatio: pathRatio(),
      // how hard the sim is leaning: the fattest and leanest district+category
      // demand in the world. 1/1 means the sim has nothing to say (or has not
      // ticked). A wide band is a REAL gradient — an under-shopped rich
      // quarter should be fat — so these are reported, never pinned.
      demandHi: +(_dmHi || 0).toFixed(2), demandLo: +(_dmLo || 0).toFixed(2),
      // the ledger's day clock, so a gate can say WHICH HOUR it measured at.
      // A $6 mean at 04:30 is correct; a $6 mean at 13:00 is a bug.
      hour: +(absH() % 24).toFixed(2),
      // THE VAULT LADDER, as numbers, so "tens of millions" is a measurement
      // and not a claim. `cityCashFlow` is C in the RESERVE header; `reserve`
      // is what the cash centre holds RIGHT NOW (it fills over a quarter, so
      // a freshly-built world reads a fraction of `reserveFull`); `branchHi`
      // is the fattest ordinary branch, and the RATIO of the two is the whole
      // point of the tier existing at all. NOT PINNED — measure and record.
      cityCashFlow: Math.round(cityCashFlow()),
      reserve: (function () { const L = reserveLot(); return L ? holds(L, { point: "vault" }).amount : 0; })(),
      reserveFull: Math.round(cityCashFlow() * 24 * RESERVE_CYCLE_DAYS),
      branchHi: (function () {
        const A = CBZ.city && CBZ.city.arena, ls = (A && A.shopLots) || [];
        let hi2 = 0;
        for (let i = 0; i < ls.length; i++) {
          const L = ls[i];
          if (!L || L.kind !== "bank" || L.demolished || vaultTierOf(L) === "reserve") continue;
          const v = holds(L, { point: "vault" }).amount; if (v > hi2) hi2 = v;
        }
        return hi2;
      })(),
      banks: (function () {
        const A = CBZ.city && CBZ.city.arena, ls = (A && A.shopLots) || [];
        let n = 0; for (let i = 0; i < ls.length; i++) if (ls[i] && ls[i].kind === "bank" && !ls[i].demolished) n++;
        return n;
      })(),
    };
  };
  // Σ over every shop of (its district's lean × its own gross trade) ÷ Σ gross
  // — i.e. the world's total cash flow WITH the cohort correction divided by
  // the same total WITHOUT it. Provably 1.00 by construction; recomputed here
  // from the live shop list so it is a CHECK on the derivation rather than a
  // restatement of it. If this is not 1.00 the two halves disagree about
  // scale, which is exactly the fault the first gate run caught.
  function pathRatio() {
    buildDemand();
    if (!_dm) return 1;
    const A = CBZ.city && CBZ.city.arena, lots = (A && A.shopLots) || [];
    let num = 0, den = 0;
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || L.demolished || !L.kind || !TRADE[L.kind]) continue;
      const gr = grossOf(L);
      num += gr * demandOf(tillDistrict(L)); den += gr;
    }
    return den > 0 ? +(num / den).toFixed(3) : 1;
  }
  // REGISTRATION SEAM for city/take.js: we publish a PROVIDER so the shared
  // CBZ.cityTake / cityHolds entry can answer for PLACES without knowing
  // anything about shops — the person half owns bodies and households, this
  // half owns registers, safes, vaults, cages and trucks.
  //
  // `pools(src)` returns records in take.js's OWN pool shape
  // ({id, label, amount, slow, take(n) -> what actually moved}), so wiring the
  // two halves together is three lines inside its collect(), not an adapter.
  // A safe/vault is marked `slow` because emptying one is not a grab — which
  // is exactly the distinction take.js's liquidateSecs already models.
  //
  // If take.js never consults providers, NOTHING BREAKS: every consumer in
  // this wave calls CBZ.cityTill directly and this array is simply unread.
  (CBZ.cityTakeSources = CBZ.cityTakeSources || []).push({
    id: "place",
    owns: function (src) { return !!(src && typeof src === "object" && (src._tillSpec || (src.kind && pointsOf(src).length))); },
    holds: holds, take: take, deplete: deplete, points: pointsOf,
    pools: function (src) {
      const out = [];
      const pts = pointsOf(src);
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i], h = holds(src, { point: pt });
        if (!(h.amount > 0)) continue;
        out.push({
          id: "place:" + pt, label: (h.name || "the place") + " — " + (PT_NAME[pt] || pt),
          amount: h.amount, slow: pt !== "register",
          // deliberately NOT `rob:true` at this seam: a hostile take clears
          // the whole point, and take.js may be assembling one number out of
          // several pools. The conservative debit is never wrong; the
          // robbery flavour stays with the call sites that mean it.
          take: (function (p) { return function (n) { return take(src, { point: p, max: n }).taken; }; })(pt),
        });
      }
      return out;
    },
  });
  // ============================================================
  //  WHAT YOU CAN ASK THE PERSON BEHIND THE COUNTER.
  // ------------------------------------------------------------
  //  These were the lettered rows of the storefront panel. They are the
  //  clerk's own options now (the "ped:vendor" layer of the one interaction
  //  card, registered at the foot of this file): look at him and I J K L are
  //  the first four, the Q wheel the rest. Each is a thing a person behind a
  //  counter does: he says it, he hands it over, his hands do the work.
  // ============================================================
  function vsay(v, text, secs) {
    if (v && !v.dead && CBZ.citySay) { try { CBZ.citySay(v, text, null, { secs: secs || 2.4, force: true }); return true; } catch (e) {} }
    return false;
  }
  function tell(v, text) { if (!vsay(v, text)) CBZ.city.note(text, 2); }
  // HANDED OVER, NOT MINTED: he holds it out, your hand takes it out of his
  // (CBZ.verbs.takeFrom at his wrist), and only then is it yours.
  function handOver(v, kind, then) {
    const V = CBZ.verbs;
    let S = null, done = false;
    const fin = function () { if (done) return; done = true; then(); };
    v._faceT = Math.max(v._faceT || 0, 1.6);
    if (V && V.takeFrom) { try { S = V.takeFrom(CBZ.player, v, { at: "wristR", kind: kind || "box", pose: "grip", dur: 0.55, onTaken: fin }); } catch (e) { S = null; } }
    if (!S) fin();
  }
  // HAGGLING. You work the clerk once a visit; what he gives is off everything
  // he rings up for you (CBZ.shopFloor.till reads the same field) and off what
  // he hands over. Respect and the clothes on your back are the odds.
  const HAGGLE_HOLD = 300;                       // seconds a deal (or a refusal) stands
  function haggleOf(v) {
    const h = v && v._haggle;
    if (!h) return null;
    if ((CBZ.now || 0) / 1000 - h.t > HAGGLE_HOLD) { v._haggle = null; return null; }
    return h;
  }
  function haggle(v) {
    if (haggleOf(v)) return;
    const rep = (g.respect || 0), swag = playerDrip();
    const odds = Math.min(0.85, 0.4 + rep / 800 + swag / 120);
    const roll = Math.random();
    let cut = 0;
    if (roll < odds) cut = Math.min(0.18, 0.05 + Math.random() * 0.13 + Math.min(0.05, swag / 300));
    v._haggle = { cut: cut, t: (CBZ.now || 0) / 1000 };
    if (cut > 0) { if (CBZ.sfx) CBZ.sfx("coin"); vsay(v, "Alright. " + Math.round(cut * 100) + " off, for you. Today."); }
    else if (roll > 0.93 && rep < 40) vsay(v, "You're insulting me. Price is the price.");
    else vsay(v, "Price is the price.");
  }
  function priceAt(v, name) {
    const h = haggleOf(v);
    return Math.max(1, Math.round(CBZ.cityEcon.buyPrice(name) * (1 - (h ? h.cut : 0))));
  }

  // ---- the trades' own services ------------------------------------------------
  function heal(v) {
    const P = CBZ.player;
    const V = CBZ.vitals;
    const hasWounds = (CBZ.woundsCount && CBZ.playerWoundActor && CBZ.woundsCount(CBZ.playerWoundActor) > 0) ||
      (V && (V.bleeding(P) || V.blood(P) < 0.98 || (V.lame && V.lame(P) < 0.99)));
    if ((P.hp || 0) >= (P.maxHp || 100) && !hasWounds) { tell(v, "Nothing wrong with you that I can see."); return; }
    if (!CBZ.city.spend(200)) { tell(v, "It's two hundred to be seen."); return; }
    P.hp = P.maxHp || 100;
    if (V && V.reset) V.reset(P);
    if (CBZ.woundsForget && CBZ.playerWoundActor) CBZ.woundsForget(CBZ.playerWoundActor);
    if (CBZ.goreRestoreBody && CBZ.city && CBZ.city.playerActor) CBZ.goreRestoreBody(CBZ.city.playerActor);
    if (CBZ.sfx) CBZ.sfx("coin");
    v.cash = (v.cash | 0) + 200;
    tell(v, "Hold still. There. You'll live.");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  function train(v) {
    const P = CBZ.player;
    if ((P.maxHp || 100) >= 240) { tell(v, "There's nothing left for me to teach you."); return; }
    if (!CBZ.city.spend(100)) { tell(v, "A session's a hundred."); return; }
    P.maxHp = Math.min(240, (P.maxHp || 100) + 10); P.hp = P.maxHp;
    CBZ.city.addRespect(1);
    if (CBZ.sfx) CBZ.sfx("coin");
    tell(v, "Good work. Same again tomorrow.");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // the fight card is fought at Ironjaw Arena: he points you there
  function fightCard(v) {
    const site = CBZ.arenaFightSite;
    if (site && CBZ.fullMap && CBZ.fullMap.setWaypoint) CBZ.fullMap.setWaypoint(site.x, site.z, site.name);
    tell(v, "Fight nights are out at " + ((site && site.name) || "Ironjaw Arena") + ". Bets are taken ringside.");
  }
  // A ROUND. He pours it and slides it over; you drink it. One is a buzz,
  // several is a stumble (city/drinking.js), and the bar will put you on the
  // floor if you keep ordering.
  function drink(v) {
    if (!CBZ.city.spend(12)) { tell(v, "Twelve a round."); return; }
    if (CBZ.sfx) CBZ.sfx("coin");
    v.cash = (v.cash | 0) + 12;
    handOver(v, "bottle", function () {
      const P = CBZ.player;
      g.hunger = Math.min(100, (g.hunger || 0) + 15);
      P._boost = 12;
      if (P.hp != null && P.maxHp) P.hp = Math.min(P.maxHp, P.hp + 8);
      if (CBZ.cityDrink) CBZ.cityDrink(1);
    });
  }
  // a thing he keeps behind the counter: money to him, the thing out of his hand
  function overCounter(v, lot, name) {
    const price = priceAt(v, name);
    if (!CBZ.city.spend(price)) { tell(v, fmt$(price) + ". You're short."); return; }
    if (CBZ.sfx) CBZ.sfx("coin");
    v.cash = (v.cash | 0) + price;
    handOver(v, "box", function () { acquire(lot, name, 1, 0, true, true); });
  }
  function career(kind) { if (CBZ.cityStartCareer) CBZ.cityStartCareer(kind); }

  /* THE ROWS, for the clerk you are looking at. Built from what his counter
     is: the trade, the stock he keeps behind it (anything his shop sells that
     is not standing on its floor: a dealer's product, a counter's coffee),
     what he buys, the civic desk's business. Memoised per clerk for a moment
     (every option's gate and label asks). */
  const ROW_MAX = 3;
  /* WHAT ELSE A CLERK DOES. A file that gives a counter a job registers one
     function here: fn(v, lot, kind, add) is asked every time the rows are
     built and calls add(id, label, run(v), sub?) for each thing this clerk
     will do for you right now, and gets the row back: `.next` = a function
     giving the rows it leads on to. (This is how the things that used to be
     panels are asked of a person: no file opens a screen from a counter.) */
  const ASKS = CBZ._counterAsks || (CBZ._counterAsks = []);
  CBZ.cityCounterAsk = function (fn) { if (typeof fn === "function" && ASKS.indexOf(fn) < 0) ASKS.push(fn); };
  let _rowsOf = null, _rowsAt = -1, _rows = [];
  // is this lot's floor a flagship file's (its goods are on its own racks)?
  function flagship(lot) {
    switch (lot.kind) {
      case "guns":     return !!(CBZ.cityGunWallLive && CBZ.cityGunWallLive(lot));
      case "jewelry":  return !!(CBZ.cityJewelryLive && CBZ.cityJewelryLive(lot));
      case "pawn":     return !!(CBZ.cityPawnLive && CBZ.cityPawnLive(lot));
      case "clothing": return !!(CBZ.cityClothingLive && CBZ.cityClothingLive(lot));
      default:         return false;
    }
  }
  // does such a room stand this kind of thing out itself?
  function racked(kind, it) {
    switch (kind) {
      case "clothing": return it.tag === "clothing";
      case "guns":     return !!(it.gun || it.armor || it.throwable || it.ordnance || it.tag === "ammo" && it.rounds);
      case "pawn":     return it.tag === "valuable" || !!it.gun;
      default:         return true;
    }
  }
  function counterRows(v) {
    const now = CBZ.now || 0;
    if (v === _rowsOf && now - _rowsAt < 200) return _rows;
    _rowsOf = v; _rowsAt = now;
    const R = _rows = [];
    const lot = v && v.vendor, kind = lot && lot.kind;
    if (!lot || !kind || lot.demolished || v.dead || v._keepFree || v.surrender || v.rage) return R;
    if (shopShutSoft(lot)) return R;
    // a clerk you robbed serves you nothing until it fades (city/social.js)
    if (CBZ.cityVendorRefuses && CBZ.cityVendorRefuses(v)) return R;
    const econ = CBZ.cityEcon;
    // (the authored campaign owns progression while it runs: a counter still
    //  sells and serves, it starts no side job, bet or bout under the contract)
    let owned = false;
    try { owned = !!(CBZ.cityCampaignOwnsMission && CBZ.cityCampaignOwnsMission()); } catch (e) { owned = false; }
    const SIDE = { horses: 1, dogs: 1, card: 1, yard: 1, guard: 1, corner: 1, crew: 1, work: 1 };
    // (what you ask a clerk FOR is not the clerk: the row prints as written, not
    //  cut down to its verb, city/verbword.js)
    const VW = CBZ.cityVerbWord;
    const add = function (id, label, fn, sub) {
      const r = { id: id, label: label, fn: fn, sub: sub || "" };
      if (owned && SIDE[id]) return r;
      if (VW && VW.keep) VW.keep(label);
      R.push(r);
      return r;
    };
    // ---- he has just told you about a job (city/careers.js): your answers
    //      to it are the only things on him until you give one or walk off
    if (CBZ.cityWorkPitch && CBZ.cityWorkPitch(v)) {
      add("work-take", "Accept", function (vv) { CBZ.cityWorkTake(vv); });
      add("work-no", "Reject", function (vv) { CBZ.cityWorkNo(vv); });
      return R;
    }
    const trade = CBZ.shopTrade ? CBZ.shopTrade(lot) : null, desk = !!(trade && trade.desk);
    // ---- the trade
    if (kind === "hospital") add("heal", "Heal " + fmt$(200), heal);
    if (kind === "gym" && !(trade && trade.id === "spa")) add("train", "Train " + fmt$(100), train);
    if (kind === "bar") add("round", "Buy round " + fmt$(12), drink);
    if (kind === "barber" && CBZ.barber) add("haircut", "Haircut", function (vv) { CBZ.barber.ask(vv); });      // (which one is said in the chair: city/barber.js)
    if (kind === "racepark") {
      if (CBZ.derby) CBZ.derby.verbs(v, add);
    }
    if (kind === "gym" && !(trade && trade.id === "spa") || kind === "arena") add("card", "See fights", fightCard);
    // a security firm's desk takes on guards first; its kit is sold after
    if (kind === "security" && !desk) add("guard", "Work as guard", function () { career("security"); });
    if (kind === "realtor" && CBZ.cityHomeMenu && !(CBZ.cityRealtyLive && CBZ.cityRealtyLive(lot))) add("homes", "See homes", function () { CBZ.cityHomeMenu(); });
    // ---- what another file has this clerk do (CBZ.cityCounterAsk above):
    //      the car dealer's trade-in, your own manager's takings and books,
    //      the yacht broker's hulls, the bookmaker's card
    for (let i = 0; i < ASKS.length; i++) {
      try { ASKS[i](v, lot, kind, add); } catch (e) { if (!ASKS[i]._warned) { ASKS[i]._warned = true; console.error("[counter ask]", e); } }
    }
    // ---- the civic desks (city/civic.js keeps its rows next to their logic)
    if (CBZ.civic && CBZ.civic.services) {
      for (const r of CBZ.civic.services(kind)) {
        if (!r || !r.fn && !r.next) continue;
        const parts = String(r.label || "").split(/<span[^>]*>/);
        add("civic-" + r.key, parts[0].trim(), r.fn, parts[1] ? parts[1].replace(/<[^>]+>/g, "").trim() : "").next = r.next;
      }
    }
    // ---- what he keeps behind the counter and hands over
    if (!flagship(lot)) {
      const onFloor = (CBZ.cityGoodsLive && CBZ.cityGoodsLive(lot)) || null;
      const stock = econ.stockFor(kind, lot) || [];
      for (let i = 0; i < stock.length; i++) {
        const name = stock[i];
        if (!econ.ITEMS[name] || (onFloor && onFloor.indexOf(name) >= 0) || (CBZ.shopShort && CBZ.shopShort(lot, name))) continue;
        add("buy-" + name, name + " " + fmt$(priceAt(v, name)), function (vv) { overCounter(vv, lot, name); });
      }
    }
    // a showpiece shop's goods stand in its cases and on its walls: the two cheapest of them he sells you where you stand
    // (whoever came in was offered to protect the jeweller and to work for her, and nothing of hers)
    else {
      // (what he sells and the room has no stand for he keeps under the counter: a ski shop's goggles, a tailor's shoes, a gun shop's knives)
      for (const name of econ.stockFor(kind, lot)) {
        if (!econ.ITEMS[name] || racked(kind, econ.ITEMS[name]) || (CBZ.shopShort && CBZ.shopShort(lot, name))) continue;
        add("buy-" + name, name + " " + fmt$(priceAt(v, name)), function (vv) { overCounter(vv, lot, name); });
      }
      for (const q of floorGoods(lot)) add("buy-" + q.name, q.name + " " + fmt$(q.price), function (vv) { if (q.sell(vv) === false) tell(vv, fmt$(q.price) + ". You're short."); else vsay(vv, "Thank you."); });
    }
    // ---- what he is short of this morning, and you have it (city/nightgoods.js)
    const NG = CBZ.nightGoods, bring = NG && NG.bring ? NG.bring(lot) : null;
    if (bring) add("bring", "Sell " + (bring.n > 1 ? bring.n + " " : "") + bring.w + " " + fmt$(bring.pay), function (vv) { const r = NG.sell(lot); if (r && r.line) vsay(vv, r.line); });
    // ---- crates from another town (Frontier: src/frontier/goods.js)
    if (CBZ.frontier && CBZ.frontier.tradeCounter) CBZ.frontier.tradeCounter(lot, add, vsay);
    // ---- what he buys
    const sell = (kind === "pawn" && CBZ.cityPawnLive && CBZ.cityPawnLive(lot)) || !econ.stockFor(kind, lot).length ? 0 : sellTotal(kind, lot);      // (at a pawn desk that is the desk's: city/pawnshop.js)
    if (sell > 0) add("sell", (kind === "pawn" ? "Fence " : "Sell ") + fmt$(sell), function (vv) { if (sellAll(kind, lot) > 0) vsay(vv, "Pleasure."); });
    // ---- the price, the job, the crew
    // (a jeweller's pieces are priced on their cards: nothing there is rung up to be talked down)
    if (canRobTill(kind, lot) && kind !== "jewelry" && !haggleOf(v) && (econ.stockFor(kind, lot) || []).length) add("haggle", "Haggle", haggle);
    if (kind === "drugs") add("corner", "Work corner", function () { career("dealer"); });
    if (kind === "bar") add("crew", "Night crew", function () { career("pimp"); });
    if (CBZ.cityAskWork && !desk && !presiding()) add("work", "Work", function (vv) { CBZ.cityAskWork(vv); });
    return (_rows = three(kind, R));
  }
  function presiding() { try { return !!(CBZ.presidency && CBZ.presidency.seat && CBZ.presidency.seat()); } catch (e) { return false; } }

  /* THREE WORDS AT THE MOST, AND EACH LEADS ON (owner, 2026-12-23: "I hate the More option. One option leads to another").
     A clerk had up to fourteen rows on him, his whole shelf among them. Now: what he does (Heal, Train, Haircut, Room, Drink),
     what he hands over ("Buy", and then the thing, by its kind when there are many), and what else one wants of a man behind a
     counter ("Work", or "Business" when there is more than that). To talk the price down belongs to buying.
     (`next`: city/interactions.js, ONE WORD LEADS TO THE NEXT) */
  const BUSINESS = { "rk-offer": 1, corner: 1, crew: 1, work: 1, guard: 1 };
  // the catalogue: every word says what is behind it, three at the most behind each. (A new thing in economy.js SHOP_STOCK
  // has its place here too, else it stands under "Things" and the console says so.)
  const SORTS = {
    Drugs: ["Weed", "Pills"],
    Food: {
      Animals: { "": ["Dog Food", "Chicken Feed"], Horses: ["Hay", "Oats", "Dandy Brush"] },
      Drink: { Cold: ["Water", "Soda", "Energy Drink"], Coffee: { "": ["Coffee", "Tea"], Milk: ["Milk", "Milkshake"] }, Liquor: { Beer: ["Beer", "Six-Pack"], "": ["Red Wine"], Spirits: ["Whiskey", "Vodka", "Rum"] } },
      Eat: {
        Meals: { "": ["Sandwich"], Hot: { Fast: ["Burger", "Hotdog", "Pizza Slice"], Plates: { "": ["Supper", "Fried Fish"], Sides: ["Fries", "Pancakes"] }, Bowls: ["Noodle Soup", "Chowder", "Fondue"] }, Mexican: ["Taco", "Burrito"] },
        Snacks: { Bakery: ["Croissant", "Doughnut", "Cherry Pie"], Salty: ["Chips", "Beef Jerky"], Sweets: ["Candy Bar", "Gum", "Gelato"] },
        Groceries: { Fresh: { Fruit: ["Apple", "Banana", "Orange"], Vegetables: ["Tomato", "Corn", "Carrot"] }, Meat: { Meat: ["Steak", "Sausages", "Fresh Meat"], Fish: ["Fresh Fish", "Prawns", "Crab"] },
          Larder: { Dairy: ["Eggs", "Cheese"], "": ["Bread"], Shelf: ["Canned Beans", "Cereal", "Honey"] } } } },
    Wear: {
      Clothes: {
        Casual: { Shirts: { Tees: ["Tee", "Graphic Tee", "White Tee"], Hoodies: ["Hoodie", "Grey Hoodie", "Black Hoodie"], Tracksuits: ["Tracksuit", "Navy Tracksuit", "Red Tracksuit"] }, Trousers: ["Cargo Pants", "Ripped Jeans", "Designer Jeans"],
          Jackets: { Bombers: ["Bomber Jacket", "Black Bomber"], Varsity: ["Varsity Jacket", "Cream Varsity Jacket"], Coats: { Denim: ["Denim Jacket", "Indigo Chore Coat"], Warm: ["Puffer Jacket", "Designer Jacket", "Fur"] } } },
        Smart: {
          Suits: { Tuxedos: ["Evening Tuxedo", "Plum Velvet Tuxedo", "Ivory Peak Tuxedo"], Blazers: { "": ["Navy Blazer", "Charcoal Blazer"], Other: ["Tan Blazer", "Velvet Blazer"] },
            Suits: { Light: ["Sand Linen Suit", "Forest Tweed Suit", "Brown Glen-Check Suit"], Dark: ["Charcoal Suit", "Navy Pinstripe Suit", "Slate Chalk-Stripe Suit"], Best: ["Tailored Suit", "Ivory Waistcoat Suit"] } },
          Shirts: { Shirts: ["White Collared Shirt", "Navy Collared Shirt", "Silk Shirt"], Ties: ["Navy Tie", "Burgundy Tie", "Black Bow Tie"] },
          Dresses: { Evening: ["Black Dress", "Wine Dress"], Summer: ["Gingham Sundress", "Blue Sundress"] } },
        Work: { Trousers: ["Work jeans", "Dark bootcut jeans", "Coveralls"], Shirts: ["Blue snap shirt", "Red plaid snap shirt", "Green plaid snap shirt"], Jackets: ["Denim jacket", "Canvas waistcoat", "Oilskin duster"] } },
      Shoes: { Trainers: ["Sneakers", "Jordans"], Smart: ["Loafers", "Dress Shoes"],
        Boots: { Plain: ["Work boots, square toe", "Ropers", "Stitched boots, blue shaft"], Fancy: ["Wingtip boots, red shaft", "Lone Star boots", "Black boots, inlaid roses"], "": ["Caiman boots"] } },
      Extras: { Hats: { Caps: ["Beanie", "Snapback", "Fedora"], Straw: ["Feed store straw hat", "Palm leaf hat, open crown"],
          Felt: { "": ["Wool felt hat", "Fur felt hat, Gus crease"], Best: ["20X beaver hat, black", "Telescope hat, bone", "100X silverbelly hat"] } }, Glasses: {
        Frames: { Squares: ["Sunglasses","Honey Squares","Onyx Squares"], "Cat eye": ["Rose Cat Eyes","Ivory Cat Eyes"], Ovals: ["Retro Frames","Silver Ovals","Ruby Ovals"] },
        Wire: { Aviators: ["Aviators","Sunset Aviators","Chrome Aviators"], Pilots: ["Designer Shades","Titanium Pilots","Rose Gold Pilots"], Fine: ["Tea Octagons","Smoke Octagons","Gold Aviators"] },
        Sport: { Goggles: ["Ski Goggles","Aurora Goggles","Glacier Goggles"], Wraps: ["Sport Wraps","Ice Wraps"], Racing: ["Carbon Wraps","Flare Wraps"] },
      }, Accessories: { Belts: ["Leather belt", "Tooled belt, silver buckle"], Bandanas: ["Red bandana", "Navy bandana"],
        Jewelry: { Rings: ["Diamond Ring", "Diamond Pinky"], Watches: ["Rolex", "Iced Watch"], Other: { Chains: ["Gold Chain", "Iced Chain"], "": ["Earrings", "Diamond Grill"] } } } } },
    Arms: {
      Guns: { Pistols: { "": ["Pistol", "Kestrel"], Heavy: ["Revolver", "Desert Eagle"] }, "Big guns": { "Machine guns": ["SMG", "Uzi", "LMG"], Rifles: { "": ["Rifle", "Tempest"], Best: ["AK-47", "Ranger", "Sniper"] }, "": ["Shotgun"] },
        Explosives: { Charges: ["C4 Charge", "Proximity Mine", "Car Bomb"], Grenades: { "": ["Grenade"], Smoke: { "": ["Smoke Grenade"], "Red or green": ["Red Smoke", "Green Smoke"], "Violet or yellow": ["Violet Smoke", "Yellow Smoke"] } },
          Launchers: { "": ["Grenade Launcher", "Bazooka"], Rockets: ["Rocket Launcher", "Air-to-Ground Missile"] } } },
      Blades: { "": ["Knife", "Bat"], Swords: ["Machete", "Sword", "Katana"] },
      Armor: { "": ["Body Armor", "Ammo Box"], Guard: ["Baton", "Handcuffs"] } },
    Goods: {
      Health: { Medicine: { "": ["Bandage", "Painkillers"], Kit: ["First Aid Kit", "Medkit"] }, Toiletries: { Hair: ["Comb", "Pomade", "Shampoo"], "": ["Safety Razor"], Skin: ["Sunscreen", "Perfume"] } },
      Hardware: { Tools: { Small: ["Crowbar", "Lockpick", "Work Gloves"], Heavy: { Garden: ["Shovel", "Seed Packet"], "": ["Hatchet", "Pickaxe"] }, Workshop: ["Toolbox", "Power Drill", "Ladder"] },
        Supplies: { Tape: ["Duct Tape", "Zip Ties", "Rope"], Light: ["Flashlight", "Batteries", "Lantern"], Car: ["Motor Oil", "Gas Can"] }, House: { Doors: ["Deadbolt", "Steel Door"], Cloth: ["Carpet", "Wool Blanket", "Printed Cloth"] } },
      Things: {
        Electronics: { Phones: ["Phone", "Burner Phone", "Phone Charger"], Cameras: { "": ["Camera"], Film: ["Film", "Photo Frame"], Drones: ["Scout Drone", "FPV Drone"] },
          Home: { Screens: ["Laptop", "Flat TV", "Game Console"], Sound: ["Boombox", "Speakers"], Guitars: ["Electric Guitar", "Acoustic Guitar"] } },
        Kiosk: { Reading: { News: ["Newspaper", "Magazine", "Comic Book"], Books: ["Paperback", "Hardcover"], Maps: ["Road Map", "Postcard"] }, Smokes: ["Cigarettes", "Cigar", "Lighter"], "": ["Flowers"] },
        Outdoors: { Flying: ["Parachute", "Wingsuit", "Headset"], Water: { "": ["Snowboard"], Sea: ["Life Jacket", "Compass", "Binoculars"], Beach: ["Beach Towel", "Board Wax"] }, Camp: { "": ["Tent", "Backpack"], "By night": ["Sleeping Bag", "Camp Stove"] } } } },
  };
  CBZ.shopSorts = SORTS;
  // a word that leads on is opened at once where its words still have room beside the others
  function fit(L) {
    for (;;) { let k = -1; for (let i = 0; i < L.length; i++) if (L[i]._L && L.length - 1 + L[i]._L.length <= 3 && (k < 0 || L[i]._L.length < L[k]._L.length)) k = i; if (k < 0) return L; L = L.slice(0, k).concat(L[k]._L, L.slice(k + 1)); }
  }
  function lead(id, label, L) { return L.length === 1 ? L[0] : { id: id, label: label, _L: L, next: function () { return L; } }; }
  function branch(T, by) {
    if (Array.isArray(T)) return T.filter(function (n) { return by[n]; }).map(function (n) { const r = by[n]; delete by[n]; return r; });
    let L = [], one = null, n = 0; for (const w in T) { const q = branch(T[w], by); if (!q.length) continue; n++; if (w === "") L = L.concat(q); else { one = q._as || w; L.push(lead("of-" + w, one, q)); } }
    L = fit(L); if (n === 1 && one) L._as = one; return L;               // (goods that are medicine only are called medicine)
  }
  function shelf(goods) {
    if (goods.length <= 3) return goods;
    const by = {}; for (const r of goods) by[r.id.slice(4)] = r; const L = branch(SORTS, by), rest = Object.keys(by);
    if (rest.length) { L.push(lead("of-things", "Things", rest.map(function (n) { return by[n]; }))); told("goods of no kind: " + rest.join(", ")); }
    return L;
  }
  const TOLD = {}; function told(t) { if (!TOLD[t]) { TOLD[t] = 1; console.warn("[counter] " + t); } }
  const GROUP = { bar: "Drink", motel: "Room", lodging: "Room", guns: "Ammo crates" };
  function three(kind, R) {
    const is = function (re) { return R.filter(function (r) { return re.test(r.id); }); }, goods = is(/^buy-/), hag = is(/^haggle$/)[0], biz = R.filter(function (r) { return BUSINESS[r.id]; });
    let own = R.filter(function (r) { return r !== hag && biz.indexOf(r) < 0 && goods.indexOf(r) < 0; }); const pack = function (re, id, label) { const q = own.filter(function (r) { return re.test(r.id); }); if (q.length > 1) own = [lead(id, label, q)].concat(own.filter(function (r) { return q.indexOf(r) < 0; })); };
    if (GROUP[kind]) pack(/^(round|bottles|lodging|crate)/, "of-own", GROUP[kind]);
    pack(/^(sell|bring|goods-sell)/, "of-sell", "Sell");                    // (what he takes off your hands)
    let G = shelf(goods), B = biz;
    // (the price is talked down where one buys; where the goods stand on the floor, to his face)
    if (hag) { if (G.length && G.length < 3) G = G.concat([hag]); else if (!G.length && own.length + (B.length ? 1 : 0) < 3) own = own.concat([hag]); else B = B.concat([hag]); }
    while (own.length > 1 && own.length + (G.length ? 1 : 0) + (B.length ? 1 : 0) > 3 && B.length < 3) B = B.concat([own.pop()]);      // (a gym's fight card)
    const L = fit(own.concat(G.length ? [lead("buy", "Buy", G)] : [], B.length ? [lead("business", "Business", B)] : []));
    if (L.length > 3) told(kind + " has more than three words: " + L.map(function (r) { return r.label; }).join(" | "));
    return L.slice(0, ROW_MAX);
  }
  /* A SHOWPIECE SHOP'S FLOOR, FOR ITS CLERK: each such file (jewelry, gunstore, clothingstore, pawnshop) pushes a function here,
     fn(lot) -> [{ name, price, sell(v) -> false when he is short }] | null. */
  const FLOOR = CBZ.counterGoods || (CBZ.counterGoods = []);
  function floorGoods(lot) {
    let L = []; for (let i = 0; i < FLOOR.length; i++) { let q = null; try { q = FLOOR[i](lot); } catch (e) { console.error("[counter goods]", e); } if (q) L = L.concat(q); }
    const seen = {}; return L.sort(function (a, b) { return a.price - b.price; }).filter(function (q) { return q.price > 0 && !seen[q.name] && (seen[q.name] = 1); }).slice(0, 2);
  }
  CBZ.cityCounterRows = function (v) { const go = function (r) { return { id: r.id, label: r.label, next: r.next ? r.next(v).map(go) : undefined }; }; return counterRows(v).map(go); };
  // (other files' "the shop menu is open" guards: there is no menu to be open)
  CBZ.cityShopOpen = function () { return false; };

  // ---- BREAKING & ENTERING through a shot-out window. buildings.js only
  // reports the route (CBZ.cityWindowEntry fires when the player crosses the
  // wall plane inward through a live opening); the LAW lives here with the
  // rest of the shop crime. WHY: shooting out a pane is the burglar's door —
  // quieter than an armed robbery, but a crime the moment you're inside
  // someone's dark shop. Daylight entry is mere trespass — only matters if
  // somebody sees it (cityCrime's witness gate already handles that).
  CBZ.cityWindowEntry = function (rec) {
    if (!rec || rec._charged) return;          // one charge per opening
    rec._charged = true;
    const P = CBZ.player; if (!P || P.dead) return;
    const A = CBZ.city && CBZ.city.arena; if (!A || !A.lots) return;
    let lot = null;
    for (const l of A.lots) {
      if (l.building && Math.abs(P.pos.x - l.cx) < l.w / 2 + 3 && Math.abs(P.pos.z - l.cz) < l.d / 2 + 3) { lot = l; break; }
    }
    const night = (CBZ.nightAmount || 0) > 0.45 || !!lot && shopShut(lot);
    if (lot && CBZ.shopNight) CBZ.shopNight.broken(lot, "window");
    if (night) {
      CBZ.cityCrime && CBZ.cityCrime(70, { x: P.pos.x, z: P.pos.z, type: "burglary" });
      // a shopfront trips its silent alarm just like the register path
      if (lot && CBZ.cityAlarm) CBZ.cityAlarm(P.pos.x, P.pos.z, 18, 0.7, CBZ.city.playerActor);
    } else {
      CBZ.cityCrime && CBZ.cityCrime(24, { x: P.pos.x, z: P.pos.z, type: "trespass" });
    }
  };

  // ============================================================
  //  THE COUNTER KNOWS WHO'S WORKING IT — registry options (interactions.js).
  //  Every storefront verb below is an OPTION RECORD, not a key listener:
  //  the counter reads the KEEPER's state (alive / at the post / on shift)
  //  and the street reads the WORKER's trade (CBZ.cityJobs class strings),
  //  so a mechanic, a cab driver or a cart vendor is something you can USE,
  //  not just walk past. Worker-only verbs gate on ctx.role (the class
  //  string), never on the ped ref — any actor carrying the trade gets the
  //  same verbs. shops.js loads BEFORE the registry, so registration defers
  //  one tick. All money paths reuse the existing economy (spend/addCash/
  //  buyPrice/sellAll/tillEstimate) — no parallel tills.
  // ============================================================
  const _sNow = () => CBZ.now || 0;
  const _first = (n) => (n || "them").split(" ")[0];
  // WHO IS WORKING: promoted to city/level.js (CBZ.cityPedJob / cityPedJobClass)
  // — role identity is that file's business, and city/roleverbs.js needs the
  // same read to hang a verb on a trade. The old private pair stays underneath
  // as the degrade path, byte-identical to what it always was.
  const _jobOf = (p) => (CBZ.cityPedJob ? CBZ.cityPedJob(p) : ((p && p.job) || ""));

  /* IS THIS SHOP SHUT. The one answer: who has been called up, the state's own offices (city/civic.js), then its
     hours. Its keeper opens a few minutes early and locks up a few minutes late, every one at his own, so a street
     goes dark one window after the other and not all in one second. */
  /* A STORY NEEDS HIM TONIGHT: CBZ.shopStays(lot, who, true) keeps this one shop open past its hours, its keeper behind the
     counter, its light on, until the same `who` says false. (`who`: your file's own word, so that two stories do not shut
     each other's shop.) Nobody opens the shop of a man at the front. */
  const STAYS = new Map();
  CBZ.shopStays = function (lot, who, on) {
    if (!lot || !who) return false; const S = STAYS.get(lot);
    if (on) { if (S) S.add(who); else STAYS.set(lot, new Set([who])); } else if (S && S.delete(who) && !S.size) STAYS.delete(lot);
    return STAYS.has(lot);
  };
  function shopShut(lot) {
    if (!lot) return false;
    if (calledUp(lot)) return true;
    if (STAYS.size && STAYS.has(lot)) return false;
    const h = CBZ.citySunHour ? CBZ.citySunHour() : 12;
    const ch = (CBZ.civic && CBZ.civic.hours) ? CBZ.civic.hours(lot.kind) : null;
    if (ch) return h < ch.open || h >= ch.close;
    const q = lotHours(lot); if (!q) return false;
    const a = q[0] - 0.4 * h01(lot, SALT.opens), z = q[1] + 0.7 * h01(lot, SALT.shuts);
    return !(a < z ? h >= a && h < z : h >= a || h < z);
  }

  /* IS ANYBODY SERVING. A trade's clerk keeps his trade's hours (city/peds.js staffs the counters off this); a
     counter with no trade of ours goes home at nightfall. */
  CBZ.cityShopOpenNow = function (lot) {
    if (!lot || shopShut(lot)) return false;
    if (lotHours(lot) !== undefined || CBZ.civic && CBZ.civic.hours && CBZ.civic.hours(lot.kind)) return true;
    return (CBZ.nightAmount == null ? 0 : CBZ.nightAmount) < 0.5;
  };

  // the QUIET TILL: the keeper's dead or gone and the drawer is just sitting
  // there. Reaching over the counter is petty theft, not a stick-up — the
  // heat is witness-gated (cityCrime without `instant`), so an empty street
  // means a clean grab. You get LESS than the armed version because you are
  // scooping notes with one hand, not making anybody open the drawer — and
  // the old five-minute `_tillSneakT` refill timer is DELETED: the drawer is
  // empty because you emptied it, and it refills at the rate the shop
  // actually trades. That is not a cooldown, it is the balance.
  /* WHAT YOU TOOK IS IN YOUR HANDS: notes in your pocket, or, past what a
     jacket holds, duffels on the floor at your feet that you (and the men
     with you) carry out. One call, CBZ.cashBags.payout, decides which; every
     counter robbery pays through here (the stick-up at gunpoint in
     city/racket.js too) so a fat safe is canvas and a drawer is notes. */
  function toHands(lot, amount) {
    const B = CBZ.cashBags, P = CBZ.player;
    if (!(amount > 0)) return;
    if (B && B.payout && P && P.pos) {
      const vs = lot && lot.building && lot.building.vendorSpot;
      let x = P.pos.x, z = P.pos.z;
      if (vs) { const dx = vs.x - x, dz = vs.z - z, l = Math.hypot(dx, dz) || 1; x += dx / l * 0.7; z += dz / l * 0.7; }
      B.payout(x, P.pos.y || 0, z, amount, { src: lot || null, srcName: (lot && lot.building && lot.building.name) || "the take", spread: 0.7, cap: 6, onFloor: false });
    } else CBZ.city.addCash(amount);
  }
  CBZ.cityTakeToHands = toHands;
  function clerkFree(v, vs) {
    if (!v || v.dead) return true;
    if ((v.ko || 0) > 0 || v.ragdoll || v.surrender || v.poseHandsUp || (v.poseCower || 0) > 0) return true;
    if (v.state === "flee" || v.cuffed || v.restrained) return true;
    if (vs && v.pos && Math.hypot(v.pos.x - vs.x, v.pos.z - vs.z) > 5.5) return true;
    return false;
  }

  /* ==========================================================================
     PHYSICAL CASH REGISTERS  [CBZ.cityRegisters]
     Every shop register (and bank teller drawer) gets a real sliding steel cash
     drawer stocked with 5 compartments of green US dollar stacks, spring bill
     hold-down clips, and 4 front coin cups. Built lazily within 42 m (0 distant
     draw calls). Pop it with [E], hold up the clerk, or shoot the register to
     spring the drawer open and visibly clean out the bills inside.
     ========================================================================== */
  // (a drawer deep in the shop stands before the window shows the shop: city/interiorlight.js THE VEIL)
  const REG_IN = Math.max(42, ((CBZ.roomVeil && CBZ.roomVeil.far) || 0) + 22), REG_OUT = REG_IN + 26;
  const REG_SLIDE = 0.255;          // drawer travel out toward clerk (metres)
  const REG_SITES = [];             // active register site records for current arena
  const KIT_POINTS = [];            // world points published by KIT.till / downtown_rooms
  let _regArena = null, _regScanT = -1, _regMats = null, _regId = 1;

  function regMats() {
    const THREE = window.THREE;
    if (!THREE) return null;
    if (_regMats) return _regMats;
    const mkL = function (hex) { const m = new THREE.MeshLambertMaterial({ color: hex }); m._shared = true; return m; };
    const mkP = function (hex, spec, shin) { const m = new THREE.MeshPhongMaterial({ color: hex, specular: spec || 0x888e96, shininess: shin || 70 }); m._shared = true; return m; };
    _regMats = {
      steel:   mkP(0x1f2328, 0x626872, 48),
      face:    mkP(0x272b31, 0x6a707a, 55),
      tray:    mkL(0x111317),
      div:     mkL(0x1d2026),
      chrome:  mkP(0xc5cbd2, 0xffffff, 110),
      brass:   mkP(0xc5a24a, 0xffe8a4, 95),
      dark:    mkL(0x090a0c),
      paper:   mkL(0xd9d4be),
      bill100: mkL(0x527a57),
      bill50:  mkL(0x57754e),
      bill20:  mkL(0x4a7345),
      bill10:  mkL(0x5e764d),
      bill5:   mkL(0x54704c),
      ink:     mkL(0x274226),
      inkMid:  mkL(0x365934),
      band100: mkL(0xd9a83c),
      band50:  mkL(0x9f4a44),
      band20:  mkL(0xcbb77a),
      silver:  mkP(0xd2d6dc, 0xffffff, 120),
      copper:  mkP(0xb86e3d, 0xf2b586, 85),
    };
    return _regMats;
  }

  function rBox(parent, w, h, d, mat, x, y, z, rx, ry, rz) {
    const THREE = window.THREE;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = false; m.receiveShadow = false;
    parent.add(m);
    return m;
  }
  function rCyl(parent, rt, rb, h, mat, x, y, z, rx, ry, rz, seg) {
    const THREE = window.THREE;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = false; m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  // Build one physical sliding cash drawer in local frame:
  //   origin (0, 0, 0) = center of closed drawer faceplate on clerk side
  //   +Z = direction the drawer slides OUT (toward the clerk)
  //   +Y = up, +X = across counter width
  function buildDrawerRig(rec) {
    const THREE = window.THREE;
    if (!THREE) return null;
    const M = regMats();
    const W = rec.width || 0.40, H = rec.height || 0.10, D = rec.depth || 0.34;
    const root = new THREE.Group();
    root.name = "cash-register-drawer";
    root.position.set(rec.x, rec.y, rec.z);
    root.rotation.y = Math.atan2(rec.outX, rec.outZ);
    root.userData.transient = true;
    root.userData.dynamic = true;
    root.updateMatrixWorld(true);

    const slider = new THREE.Group();
    slider.name = "drawer-slider";
    root.add(slider);

    // ---- Front faceplate + recessed handle + key cylinder lock (always visible) ----
    const fz = 0.008;
    rBox(slider, W - 0.006, H - 0.008, 0.016, M.face, 0, 0, fz);
    rBox(slider, W - 0.022, 0.010, 0.006, M.dark, 0, -H * 0.24, fz + 0.007);               // handle recess
    rBox(slider, 0.115, 0.012, 0.012, M.chrome, 0, -H * 0.22, fz + 0.012);                 // chrome pull lip
    rBox(slider, 0.095, 0.005, 0.004, M.dark, -W * 0.26, H * 0.22, fz + 0.008);            // check/bill drop slot
    rCyl(slider, 0.013, 0.013, 0.008, M.chrome, W * 0.28, H * 0.14, fz + 0.009, Math.PI / 2, 0, 0, 12); // lock bezel
    rCyl(slider, 0.0085, 0.0085, 0.010, M.brass, W * 0.28, H * 0.14, fz + 0.010, Math.PI / 2, 0, 0, 10); // brass plug
    rBox(slider, 0.0025, 0.010, 0.004, M.dark, W * 0.28, H * 0.14, fz + 0.014);            // keyhole

    // ---- Inner sliding till tray (hidden while closed so it never clips behind counter) ----
    const tray = new THREE.Group();
    tray.name = "drawer-tray";
    tray.visible = false;
    slider.add(tray);

    const td = D - 0.03;
    const tw = W - 0.024;
    const th = H - 0.018;
    const floorY = -th / 2 + 0.007;
    const trayZ = -td / 2;

    // outer steel drawer rails + molded dark ABS tray walls & floor
    rBox(tray, tw + 0.008, 0.010, td, M.steel, 0, -th / 2 + 0.002, trayZ);
    rBox(tray, 0.009, th, td, M.steel, -tw / 2, 0, trayZ);
    rBox(tray, 0.009, th, td, M.steel,  tw / 2, 0, trayZ);
    rBox(tray, tw, th, 0.010, M.tray, 0, 0, -td + 0.005);
    rBox(tray, tw - 0.014, 0.006, td - 0.014, M.tray, 0, floorY, trayZ);

    // horizontal divider separating back 5 bill slots from front 4 coin cups
    const coinLen = Math.min(0.105, td * 0.34);
    const splitZ = -coinLen;
    const billLen = td - coinLen - 0.016;
    const billMidZ = splitZ - billLen / 2 - 0.004;
    const coinMidZ = -coinLen / 2;
    rBox(tray, tw - 0.016, th * 0.78, 0.008, M.div, 0, -th * 0.08, splitZ);

    // 4 bill-compartment vertical dividers -> 5 crisp slots
    const nBills = 5;
    const slotW = (tw - 0.020) / nBills;
    for (let i = 1; i < nBills; i++) {
      const dx = -((tw - 0.020) / 2) + i * slotW;
      rBox(tray, 0.006, th * 0.80, billLen, M.div, dx, -th * 0.06, billMidZ);
    }
    // 3 coin-cup vertical dividers -> 4 coin cups
    const nCoins = 4;
    const cupW = (tw - 0.020) / nCoins;
    for (let i = 1; i < nCoins; i++) {
      const dx = -((tw - 0.020) / 2) + i * cupW;
      rBox(tray, 0.006, th * 0.68, coinLen - 0.008, M.div, dx, -th * 0.12, coinMidZ);
    }

    // ---- CASH GROUP: 5 realistic green US dollar stacks + 4 coin piles ----
    const cashGroup = new THREE.Group();
    cashGroup.name = "drawer-cash";
    tray.add(cashGroup);

    const fullClips = new THREE.Group();
    fullClips.name = "clips-full";
    tray.add(fullClips);

    const emptyClips = new THREE.Group();
    emptyClips.name = "clips-empty";
    emptyClips.visible = false;
    tray.add(emptyClips);

    const billMats = [M.bill100, M.bill50, M.bill20, M.bill10, M.bill5];
    const billH = rec.bankDrawer
      ? [0.044, 0.046, 0.050, 0.044, 0.040]
      : [0.028, 0.032, 0.044, 0.038, 0.034];
    const bandMats = [M.band100, M.band50, M.band20, null, null];
    const bw = slotW - 0.011;
    const bl = Math.min(0.156, billLen - 0.014);
    const clipBackZ = -td + 0.016;

    for (let i = 0; i < nBills; i++) {
      const sx = -((tw - 0.020) / 2) + (i + 0.5) * slotW;
      const sh = Math.min(th - 0.014, billH[i]);
      const sy = floorY + 0.003 + sh / 2;
      // pale cream paper ream body (authentic note edges!)
      rBox(cashGroup, bw, sh, bl, M.paper, sx, sy, billMidZ);
      // subtle dark horizontal striation line midway up the ream
      rBox(cashGroup, bw + 0.0008, 0.0025, bl + 0.0008, M.inkMid, sx, sy, billMidZ);
      // printed green US bill top face with crisp pale margin around all 4 sides
      const topY = floorY + 0.003 + sh + 0.0012;
      rBox(cashGroup, bw - 0.005, 0.0022, bl - 0.007, billMats[i], sx, topY, billMidZ);
      // dark engraved inner rectangle border + oval portrait medallion
      rBox(cashGroup, bw - 0.011, 0.0012, bl - 0.016, M.inkMid, sx, topY + 0.0012, billMidZ);
      rBox(cashGroup, bw - 0.016, 0.0012, bl - 0.024, billMats[i], sx, topY + 0.0018, billMidZ);
      rCyl(cashGroup, bw * 0.24, bw * 0.24, 0.0016, M.ink, sx, topY + 0.0022, billMidZ, 0, 0, 0, 10);
      // currency strap on high-denomination stacks ($100, $50, $20 — or all slots in bank teller drawers)
      const bm = rec.bankDrawer ? (bandMats[i] || M.band20) : bandMats[i];
      if (bm) {
        rBox(cashGroup, bw + 0.0018, sh + 0.0035, 0.026, bm, sx, sy + 0.0008, billMidZ);
      }
      // one slightly angled loose top bill on slot 2 & 3 for natural realism
      if (i === 2 || i === 3) {
        rBox(cashGroup, bw - 0.004, 0.0016, bl - 0.006, billMats[i], sx + (i === 2 ? 0.002 : -0.002), topY + 0.0030, billMidZ + 0.004, 0.015, i === 2 ? 0.055 : -0.045, 0);
      }
      // spring bill-weight clip resting ON TOP of bills (full state)
      const clipTopY = topY + 0.005;
      const clipLen = bl * 0.56;
      rBox(fullClips, 0.004, 0.0035, clipLen, M.steel, sx, clipTopY, clipBackZ + clipLen / 2, 0.08, 0, 0);
      rCyl(fullClips, 0.005, 0.005, 0.022, M.chrome, sx, clipTopY - 0.002, clipBackZ + clipLen, 0, 0, Math.PI / 2, 8);
      // lowered spring clip resting on bare black tray floor (empty state!)
      const emptyY = floorY + 0.010;
      rBox(emptyClips, 0.004, 0.0035, clipLen, M.steel, sx, emptyY + 0.004, clipBackZ + clipLen / 2, 0.16, 0, 0);
      rCyl(emptyClips, 0.005, 0.005, 0.022, M.chrome, sx, emptyY, clipBackZ + clipLen, 0, 0, Math.PI / 2, 8);
    }

    // 4 front coin cups: quarters, dimes, nickels, copper pennies
    const coinSpec = [
      { r: 0.012, mat: M.silver, stacks: [[-0.014, -0.010, 0.024], [0.012, 0.008, 0.018], [-0.002, 0.016, 0.014]] },
      { r: 0.009, mat: M.silver, stacks: [[-0.012, 0.005, 0.020], [0.010, -0.009, 0.016], [0.002, 0.014, 0.014]] },
      { r: 0.0105, mat: M.silver, stacks: [[-0.010, -0.008, 0.022], [0.013, 0.006, 0.015]] },
      { r: 0.0095, mat: M.copper, stacks: [[-0.013, 0.006, 0.024], [0.010, -0.008, 0.020], [0.002, 0.012, 0.016]] },
    ];
    for (let i = 0; i < nCoins; i++) {
      const cx = -((tw - 0.020) / 2) + (i + 0.5) * cupW;
      const cs = coinSpec[i];
      for (let j = 0; j < cs.stacks.length; j++) {
        const st = cs.stacks[j];
        rCyl(cashGroup, cs.r, cs.r, st[2], cs.mat, cx + st[0], floorY + 0.003 + st[2] / 2, coinMidZ + st[1], 0, 0, 0, 10);
      }
    }

    rec.mesh = root;
    rec.slider = slider;
    rec.tray = tray;
    rec.cashGroup = cashGroup;
    rec.fullClips = fullClips;
    rec.emptyClips = emptyClips;
    return root;
  }

  function disposeRegMesh(rec) {
    if (!rec || !rec.mesh) return;
    if (rec.mesh.parent) rec.mesh.parent.remove(rec.mesh);
    rec.mesh.traverse(function (o) {
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) o.geometry.dispose();
    });
    rec.mesh = rec.slider = rec.tray = rec.cashGroup = rec.fullClips = rec.emptyClips = null;
  }

  function clearRegisters(keepKit) {
    for (let i = 0; i < REG_SITES.length; i++) disposeRegMesh(REG_SITES[i]);
    REG_SITES.length = 0;
    if (!keepKit) KIT_POINTS.length = 0;
    _regArena = null;
  }

  function regHasCash(rec) {
    if (!rec) return 0;
    if (rec.bankDrawer) {
      try { return holds(rec.bankDrawer, {}).amount || 0; } catch (e) { return 0; }
    }
    if (!rec.lot || !canRobTill(rec.lot.kind, rec.lot)) return 0;
    try { return holds(rec.lot, { point: "register" }).amount || 0; } catch (e) { return 0; }
  }

  function syncRegVisual(rec) {
    if (!rec || !rec.mesh) return;
    const amt = regHasCash(rec);
    const full = amt > 0;
    if (rec.cashGroup) rec.cashGroup.visible = full;
    if (rec.fullClips) rec.fullClips.visible = full;
    if (rec.emptyClips) rec.emptyClips.visible = !full;
    const travel = Math.max(0, rec.slide) * REG_SLIDE;
    if (rec.slider) rec.slider.position.z = travel;
    if (rec.tray) rec.tray.visible = rec.slide > 0.015;
  }

  function findSiteForLot(lot) {
    if (!lot) return null;
    for (let i = 0; i < REG_SITES.length; i++) if (REG_SITES[i].lot === lot) return REG_SITES[i];
    return null;
  }

  function addRegSite(spec) {
    if (!spec || !isFinite(spec.x) || !isFinite(spec.z)) return null;
    const len = Math.hypot(spec.outX || 0, spec.outZ || 0) || 1;
    const ox = (spec.outX || 0) / len, oz = (spec.outZ != null ? spec.outZ : 1) / len;
    const rec = {
      id: "reg" + (_regId++),
      lot: spec.lot || null,
      bankDrawer: spec.bankDrawer || null,
      x: spec.x, y: spec.y, z: spec.z,
      ay: spec.y + 0.08, ar: 0.24,
      outX: ox, outZ: oz,
      width: spec.width || 0.40, height: spec.height || 0.10, depth: spec.depth || 0.34,
      underCounter: !!spec.underCounter,
      open: false, slide: 0, vel: 0,
      mesh: null, slider: null, tray: null, cashGroup: null, fullClips: null, emptyClips: null,
    };
    REG_SITES.push(rec);
    if (spec.lot) spec.lot._regSite = rec;
    if (spec.bankDrawer) spec.bankDrawer._regSite = rec;
    return rec;
  }

  function matchKitPointForLot(lot) {
    if (!lot || !KIT_POINTS.length) return null;
    const b = lot.building;
    const hw = ((b && b.w) || lot.w || 14) / 2 + 2.5;
    const hd = ((b && b.d) || lot.d || 14) / 2 + 2.5;
    const cx = (b && b.ox != null) ? b.ox : lot.cx;
    const cz = (b && b.oz != null) ? b.oz : lot.cz;
    let best = null, bd = 1e9;
    for (let i = 0; i < KIT_POINTS.length; i++) {
      const p = KIT_POINTS[i];
      if (p._claimed && p._claimed !== lot) continue;
      if (Math.abs(p.x - cx) > hw || Math.abs(p.z - cz) > hd) continue;
      const d2 = (p.x - cx) * (p.x - cx) + (p.z - cz) * (p.z - cz);
      if (d2 < bd) { bd = d2; best = p; }
    }
    if (best) best._claimed = lot;
    return best;
  }

  function matchFuelDrawerForLot(lot) {
    if (!lot || lot.kind !== "gas" || !CBZ.fuelStations) return null;
    let best = null, bd = 26 * 26;
    for (let i = 0; i < CBZ.fuelStations.length; i++) {
      const st = CBZ.fuelStations[i];
      if (!st || !st.shopFloor || !st.shopFloor.drawer) continue;
      const dx = st.x - lot.cx, dz = st.z - lot.cz, d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = st.shopFloor.drawer; }
    }
    return best;
  }

  function resolveLotRegister(lot) {
    if (!lot || lot.demolished || !lot.building || !canRobTill(lot.kind, lot)) return null;
    if (lot._regSite && REG_SITES.indexOf(lot._regSite) >= 0) return lot._regSite;
    const b = lot.building;
    // 1. Exact world drawer coordinates stamped by KIT.till / downtown_rooms
    const kp = matchKitPointForLot(lot);
    if (kp) {
      return addRegSite({ lot: lot, x: kp.x, y: kp.y, z: kp.z, outX: kp.outX, outZ: kp.outZ,
        width: kp.width, height: kp.height, depth: kp.depth, underCounter: kp.underCounter });
    }
    // 2. Fuel station POS drawer
    const fd = matchFuelDrawerForLot(lot);
    if (fd) {
      return addRegSite({ lot: lot, x: fd.x, y: fd.y, z: fd.z, outX: fd.outX, outZ: fd.outZ,
        width: fd.width, height: fd.height, depth: fd.depth });
    }
    // 3. Generic shop POS register stamped by buildings.js
    if (b.registerPos) {
      const rp = b.registerPos;
      return addRegSite({ lot: lot, x: rp.x, y: rp.y, z: rp.z, outX: rp.outX, outZ: rp.outZ,
        width: rp.width, height: rp.height, depth: rp.depth });
    }
    // 4. Fallback: infer countertop register just in front of vendorSpot
    if (b.vendorSpot) {
      const vs = b.vendorSpot;
      const fy = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
      const outX = -Math.sin(vs.face || 0), outZ = -Math.cos(vs.face || 0);
      return addRegSite({ lot: lot, x: vs.x - outX * 0.58, y: fy + 1.18, z: vs.z - outZ * 0.58, outX: outX, outZ: outZ });
    }
    return null;
  }

  function alertClerkOnRegister(lot, rx, rz, shot) {
    const b = lot && lot.building, v = b && b.vendor;
    const pa = CBZ.city && CBZ.city.playerActor;
    if (v && !clerkFree(v, b.vendorSpot)) {
      if (shot) {
        if (CBZ.cityScare) { try { CBZ.cityScare(v, CBZ.player, { bias: 0.25 }); } catch (e) {} }
        if (CBZ.citySay) CBZ.citySay(v, "Whoa—don't shoot! Take it!", "#ffb09b", 2.2);
      } else {
        if (v.armed && Math.random() < 0.35) {
          v.rage = pa || null; v.state = "fight"; v.fear = 0;
          if (CBZ.citySay) CBZ.citySay(v, "Hey! Get your hands out of my till!", "#ffb09b", 2.2);
        } else {
          if (CBZ.cityScare) { try { CBZ.cityScare(v, CBZ.player, { bias: 0.3 }); } catch (e) {} }
          if (CBZ.citySay) CBZ.citySay(v, "Hey! That's my register!", "#ffb09b", 2.0);
        }
      }
      if (CBZ.cityAlarm) CBZ.cityAlarm(rx, rz, shot ? 28 : 18, shot ? 1.4 : 1.0, pa);
      if (CBZ.cityCrime) CBZ.cityCrime(shot ? 160 : 75, { instant: !!shot, x: rx, z: rz, type: shot ? "armed-robbery" : "till grab" });
    } else if (shot) {
      if (CBZ.cityAlarm) CBZ.cityAlarm(rx, rz, 24, 1.1, pa);
      if (CBZ.cityCrime) CBZ.cityCrime(90, { x: rx, z: rz, type: "property damage" });
    }
  }

  function isHostDown(lot, b) {
    const bb = b || (lot && lot.building) || null;
    const g0 = bb && bb.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, bb)) return true;
      if (rb && rb !== bb && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (bb && (bb._tornDown || bb.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  const _regHostCache = new WeakMap();
  function findRegHostLot(r) {
    if (!r) return null;
    if (r.lot) return r.lot;
    if (_regHostCache.has(r)) return _regHostCache.get(r);
    const A = CBZ.city && CBZ.city.arena;
    let hit = null;
    if (A) {
      for (const arr of [A.shopLots, A.lots]) {
        if (!arr || hit) continue;
        for (let i = 0; i < arr.length; i++) {
          const L = arr[i], b = L && L.building;
          if (!L || !b) continue;
          const cx = b.ox != null ? b.ox : L.cx, cz = b.oz != null ? b.oz : L.cz;
          const hw = (b.w || L.w || 14) * 0.5 + 1.5, hd = (b.d || L.d || 14) * 0.5 + 1.5;
          if (Math.abs(r.x - cx) <= hw && Math.abs(r.z - cz) <= hd) { hit = L; break; }
        }
      }
    }
    if (hit) _regHostCache.set(r, hit);
    return hit;
  }
  function isRegDown(r) {
    if (!r) return true;
    const hl = findRegHostLot(r);
    return !!(hl && isHostDown(hl, hl.building));
  }

  function popRegister(rec, fromShot) {
    if (!rec || isRegDown(rec)) return false;
    if (!rec.mesh && window.THREE) {
      const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
      if (root) {
        buildDrawerRig(rec);
        if (rec.mesh) root.add(rec.mesh);
      }
    }
    const wasOpen = !!rec.open;
    rec.open = true;
    if (!wasOpen) {
      rec.vel = fromShot ? 10.5 : 7.2;
      if (CBZ.sfx) { try { CBZ.sfx("click"); } catch (e) {} }
      if (rec.lot) alertClerkOnRegister(rec.lot, rec.x, rec.z, !!fromShot);
    }
    syncRegVisual(rec);
    return !wasOpen;
  }

  function grabRegisterCash(rec) {
    if (!rec) return false;
    if (rec.bankDrawer) {
      popRegister(rec, false);
      if (CBZ.cityBankDrawerTake) return CBZ.cityBankDrawerTake(rec.bankDrawer);
      return false;
    }
    const lot = rec.lot;
    if (!lot) return false;
    popRegister(rec, false);
    const finish = function () {
      const r = CBZ.cityTill.take(lot, { point: "register", frac: 1, by: "player", rob: true });
      const d = lot.building && lot.building.door;
      syncRegVisual(rec);
      if (!(r.taken > 0)) {
        CBZ.city.note("Drawer's empty, nothing left in it.", 1.7);
        return;
      }
      toHands(lot, r.taken);
      if (CBZ.sfx) CBZ.sfx("coin");
      if (CBZ.cityCrime) CBZ.cityCrime(55, { x: d ? d.x : rec.x, z: d ? d.z : rec.z, type: "till grab" });
      CBZ.city.note("Cleaned the register · " + fmt$(r.taken) + ".", 2.0);
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    };
    const V = CBZ.verbs;
    if (V && V.pickup && rec.cashGroup && rec.mesh) {
      try { V.pickup(CBZ.player, rec.cashGroup, { pose: "grip", keep: true, onTaken: finish }); return true; } catch (e) {}
    }
    finish();
    return true;
  }

  // Publish an exact register faceplate position from a fixture builder (KIT.till / downtown_rooms)
  CBZ.cityRegisterPoint = function (x, y, z, outX, outZ, opts) {
    if (!isFinite(x) || !isFinite(z)) return;
    opts = opts || {};
    for (let i = 0; i < KIT_POINTS.length; i++) {
      const p = KIT_POINTS[i];
      if (Math.hypot(p.x - x, p.z - z) < 0.4 && Math.abs(p.y - y) < 0.4) return;
    }
    const pt = { x: x, y: y, z: z, outX: outX, outZ: outZ,
      width: opts.width || 0.42, height: opts.height || 0.11, depth: opts.depth || 0.34,
      underCounter: !!opts.underCounter, _claimed: null };
    KIT_POINTS.push(pt);
    // If the lot already had a fallback site, upgrade it to these exact millimeter coords!
    const A = CBZ.city && CBZ.city.arena;
    if (A && A.shopLots) {
      for (let i = 0; i < A.shopLots.length; i++) {
        const lot = A.shopLots[i], b = lot && lot.building;
        if (!b || isHostDown(lot, b) || !canRobTill(lot.kind, lot)) continue;
        const cx = b.ox != null ? b.ox : lot.cx, cz = b.oz != null ? b.oz : lot.cz;
        const hw = (b.w || lot.w || 14) / 2 + 2.5, hd = (b.d || lot.d || 14) / 2 + 2.5;
        if (Math.abs(x - cx) > hw || Math.abs(z - cz) > hd) continue;
        pt._claimed = lot;
        if (lot._regSite) {
          const rs = lot._regSite;
          rs.x = x; rs.y = y; rs.z = z; rs.ay = y + 0.08;
          const l = Math.hypot(outX || 0, outZ || 0) || 1;
          rs.outX = (outX || 0) / l; rs.outZ = (outZ || 0) / l;
          rs.width = pt.width; rs.height = pt.height; rs.depth = pt.depth; rs.underCounter = pt.underCounter;
          if (rs.mesh) {
            disposeRegMesh(rs);
            const root = A.root || CBZ.scene;
            if (root && buildDrawerRig(rs)) { root.add(rs.mesh); syncRegVisual(rs); }
          }
        }
        break;
      }
    }
  };

  CBZ.cityRegisters = {
    list: function () { return REG_SITES.slice(); },
    forLot: function (lot) { return findSiteForLot(lot) || resolveLotRegister(lot); },
    pop: popRegister,
    popForLot: function (lot) {
      const rec = findSiteForLot(lot) || resolveLotRegister(lot);
      if (rec) popRegister(rec, false);
      return rec;
    },
    addBankDrawer: function (dr, x, y, z, outX, outZ) {
      if (!dr || dr._regSite) return dr && dr._regSite;
      return addRegSite({ bankDrawer: dr, x: x, y: y, z: z, outX: outX, outZ: outZ,
        width: 0.44, height: 0.11, depth: 0.34, underCounter: true });
    },
    popBankDrawer: function (dr) {
      if (!dr || !dr._regSite) return false;
      return popRegister(dr._regSite, false);
    },
    // Ray vs active registers: shooting a cash register sparks and springs the drawer open!
    hitRay: function (ox, oy, oz, dx, dy, dz, maxD) {
      if (!REG_SITES.length) return null;
      const limit = maxD != null ? maxD : 60;
      let best = null, bt = limit;
      for (let i = 0; i < REG_SITES.length; i++) {
        const r = REG_SITES[i];
        if (!r.mesh) continue;
        // register center sits slightly behind the faceplate (-out * 0.14)
        const cx = r.x - r.outX * 0.12, cy = r.y + 0.05, cz = r.z - r.outZ * 0.12;
        const vx = cx - ox, vy = cy - oy, vz = cz - oz;
        const proj = vx * dx + vy * dy + vz * dz;
        if (proj < 0.1 || proj > bt) continue;
        const px = ox + dx * proj - cx, py = oy + dy * proj - cy, pz = oz + dz * proj - cz;
        const rad = 0.34;
        if (px * px + py * py + pz * pz <= rad * rad) { bt = proj; best = r; }
      }
      if (!best) return null;
      const hitPt = { x: ox + dx * bt, y: oy + dy * bt, z: oz + dz * bt };
      if (CBZ.bulletImpact) {
        try { CBZ.bulletImpact(hitPt, { x: -dx, y: 0.25, z: -dz }, { kind: "metal", color: 0xffd27a, power: 0.85 }); } catch (e) {}
      }
      const opened = popRegister(best, true);
      if (opened && CBZ.city && CBZ.city.note) {
        const amt = regHasCash(best);
        CBZ.city.note(amt > 0 ? ("Register popped open — " + fmt$(amt) + " inside!") : "Register popped open (empty).", 2.0);
      }
      return best;
    },
    clear: clearRegisters,
  };

  if (CBZ.onUpdate) CBZ.onUpdate(38.55, function (dt) {
    if (!g || g.mode !== "city") { if (REG_SITES.length) clearRegisters(); return; }
    const A = CBZ.cityArenaLive ? CBZ.cityArenaLive() : (CBZ.city && CBZ.city.arena);
    if (!A) return;
    if (A !== _regArena) {
      const first = _regArena === null;
      clearRegisters(first);
      _regArena = A; _regScanT = -1;
    }
    const P = CBZ.player;
    if (!P || !P.pos) return;
    const px = P.pos.x, pz = P.pos.z;

    // Animate spring-popping cash drawers every frame (only active nearby meshes)
    const step = Math.min(0.05, dt || 0.016);
    for (let i = 0; i < REG_SITES.length; i++) {
      const r = REG_SITES[i];
      if (!r.mesh) continue;
      const target = r.open ? 1 : 0;
      if (Math.abs(r.slide - target) > 0.001 || Math.abs(r.vel) > 0.01) {
        const kSpring = r.open ? 95 : 70;
        const damp = r.open ? 11.5 : 13;
        r.vel += ((target - r.slide) * kSpring - r.vel * damp) * step;
        r.slide += r.vel * step;
        if (r.slide < 0) { r.slide = 0; r.vel = 0; }
        if (r.slide > 1.09) { r.slide = 1.09; r.vel *= -0.25; }
        if (Math.abs(r.slide - target) < 0.002 && Math.abs(r.vel) < 0.02) { r.slide = target; r.vel = 0; }
      }
      syncRegVisual(r);
    }

    // Lazy proximity discovery + mesh build/teardown (~3 Hz)
    const tn = (typeof performance !== "undefined" ? performance.now() : Date.now());
    if (tn < _regScanT) return;
    _regScanT = tn + 340;
    const root = A.root || CBZ.scene;
    if (A.shopLots) {
      for (let i = 0; i < A.shopLots.length; i++) {
        const lot = A.shopLots[i];
        if (!lot || isHostDown(lot, lot.building) || !canRobTill(lot.kind, lot)) continue;
        const dx = (lot.cx || 0) - px, dz = (lot.cz || 0) - pz;
        if (dx * dx + dz * dz < (REG_IN + 12) * (REG_IN + 12)) resolveLotRegister(lot);
      }
    }
    if (CBZ.cityBankDrawers) {
      const bds = CBZ.cityBankDrawers();
      for (let i = 0; i < bds.length; i++) {
        const dr = bds[i];
        if (!dr || !dr.drawerPos || (dr._regSite && REG_SITES.indexOf(dr._regSite) >= 0)) continue;
        const dp = dr.drawerPos;
        const dx = dp.x - px, dz = dp.z - pz;
        if (dx * dx + dz * dz < (REG_IN + 12) * (REG_IN + 12)) {
          CBZ.cityRegisters.addBankDrawer(dr, dp.x, dp.y, dp.z, dp.outX, dp.outZ);
        }
      }
    }
    for (let i = REG_SITES.length - 1; i >= 0; i--) {
      const r = REG_SITES[i];
      if (isRegDown(r)) { disposeRegMesh(r); if (r.lot && r.lot._regSite === r) r.lot._regSite = null; REG_SITES.splice(i, 1); continue; }
      const dx = r.x - px, dz = r.z - pz, d2 = dx * dx + dz * dz;
      if (!r.mesh && d2 < REG_IN * REG_IN && root && window.THREE) {
        buildDrawerRig(r);
        if (r.mesh) { root.add(r.mesh); syncRegVisual(r); }
      } else if (r.mesh && d2 > REG_OUT * REG_OUT) {
        disposeRegMesh(r);
      }
    }
  });
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    const refB = realB || b || (lot && lot.building);
    const sameB = function (b1, b2) { return b1 && b2 && (b1 === b2 || (Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05)); };
    for (let i = REG_SITES.length - 1; i >= 0; i--) {
      const r = REG_SITES[i];
      const hl = findRegHostLot(r);
      const hb = hl && hl.building;
      const match = (lot && hl === lot) || (hb && (sameB(hb, b) || sameB(hb, realB))) ||
        (refB && Math.abs(r.x - (refB.ox != null ? refB.ox : (lot ? lot.cx : 0))) <= (refB.w || 16) * 0.5 + 2 &&
          Math.abs(r.z - (refB.oz != null ? refB.oz : (lot ? lot.cz : 0))) <= (refB.d || 16) * 0.5 + 2) ||
        isRegDown(r);
      if (match) {
        disposeRegMesh(r);
        if (r.lot && r.lot._regSite === r) r.lot._regSite = null;
        REG_SITES.splice(i, 1);
      }
    }
  });

  function quietTill(lot) {
    const rec = CBZ.cityRegisters && CBZ.cityRegisters.popForLot ? CBZ.cityRegisters.popForLot(lot) : null;
    const r = CBZ.cityTill.take(lot, { point: "register", frac: 1, by: "player", rob: true });
    if (rec) syncRegVisual(rec);
    const d = lot.building && lot.building.door;
    if (!(r.taken > 0)) {
      CBZ.city.note("Drawer's empty, nothing in it to take.", 1.8);
      return;
    }
    toHands(lot, r.taken);
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityCrime) CBZ.cityCrime(40, { x: d ? d.x : CBZ.player.pos.x, z: d ? d.z : CBZ.player.pos.z, type: "till grab" });
    CBZ.city.note("Cleaned the drawer · " + fmt$(r.taken) + ". Nobody watching.", 2);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // …and the SAFE behind the counter, which is the whole gradient: a drawer is
  // pocket money and the drop safe is a job. It only surfaces on a counter
  // nobody is watching, it takes real time to work, and it is the reason to
  // case a place instead of hitting the first door you pass.
  function crackSafe(lot) {
    const r = CBZ.cityTill.take(lot, { point: "safe", by: "player", rob: true });
    const d = lot.building && lot.building.door;
    const x = d ? d.x : CBZ.player.pos.x, z = d ? d.z : CBZ.player.pos.z;
    if (!(r.taken > 0)) { CBZ.city.note("Safe's already been emptied into the night deposit.", 2); return; }
    toHands(lot, r.taken);
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityCrime) CBZ.cityCrime(150, { x: x, z: z, type: "burglary" });
    if (CBZ.cityAlarm) CBZ.cityAlarm(x, z, 20, 1, CBZ.city.playerActor);
    CBZ.city.addRespect(3);
    CBZ.city.big("Cracked the drop safe: " + fmt$(r.taken));
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // a MECHANIC will only quote on a real wreck close enough to look at —
  // engine health is vehicles.js's master number (engineHp), fire excluded.
  function fixableCar(p) {
    const cars = CBZ.cityCars; if (!cars) return null;
    const P = CBZ.player;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || c.npcDriver || c.engineHp == null || c.engineHp >= 85) continue;
      if (c._onFire) continue;                       // nobody works a burning engine
      const dxp = c.pos.x - p.pos.x, dzp = c.pos.z - p.pos.z;
      if (dxp * dxp + dzp * dzp > 11 * 11) continue;
      const dxP = c.pos.x - P.pos.x, dzP = c.pos.z - P.pos.z;
      if (dxP * dxP + dzP * dzP > 15 * 15) continue;
      return c;
    }
    return null;
  }
  function fixPrice(c) { return Math.round(60 + (100 - Math.max(0, c.engineHp)) * 1.6 * (c.repair || 1)); }

  // NO CAB RIDE. A "cab driver" here is a man on the pavement with no car,
  // and his Ride verb charged a fare and teleported you to the mirror point
  // across the city core: teleport-for-money. Deleted until a cab is a car
  // that drives you on the roads (systems/roadgraph.js routes it).

  // is this counter shut for the night? (interact.js hides Buy on a shut shop)
  CBZ.cityShopShut = shopShutSoft;

  let _regDone = false;
  CBZ.onUpdate(38.5, function () {
    if (_regDone || !CBZ.interactions) return;
    _regDone = true;
    const I = CBZ.interactions;

    // ---- PHYSICAL CASH REGISTER: open the drawer & visibly grab the cash.
    // Available when (a) the clerk is absent/dead/KO'd/fled/hands-up/cowering,
    // (b) the drawer is already popped open (shot open or clerk held up), or
    // (c) you walked directly behind the counter right up to the register. ----
    I.registerFixtures({
      id: "shop-register", kind: "register", prio: 11, driving: false, thumb: true, near: 2.2,
      list: function (ctx, px, pz) {
        if (!REG_SITES.length) return null;
        const py = ctx && ctx.pos ? ctx.pos.y : 0;
        const out = [];
        for (let i = 0; i < REG_SITES.length; i++) {
          const r = REG_SITES[i];
          if (!r || !r.lot || r.bankDrawer || r.lot.demolished) continue;
          if (Math.abs((r.y || 0) - py) > 2.2) continue;
          const dx = px - r.x, dz = pz - r.z, d = Math.hypot(dx, dz);
          if (d > 3.2) continue;
          const b = r.lot.building, v = b && b.vendor;
          const free = clerkFree(v, b && b.vendorSpot);
          const behindCounter = (dx * r.outX + dz * r.outZ) >= 0.05 && d <= 2.1;
          if (!free && !r.open && !behindCounter) continue;
          const amt = regHasCash(r);
          if (r.open && !(amt > 0)) continue;            // visibly open & empty: no verb
          out.push(r);
        }
        return out.length ? out : null;
      },
      reach: function () { return 3.2; },
      dot: function (r) {
        const P = CBZ.player && CBZ.player.pos;
        if (P && Math.hypot(r.x - P.x, r.z - P.z) <= 1.35) return -1;
        return 0.35;
      },
      verbs: [
        { id: "reg-open", slot: "e", prio: 14, bad: true,
          label: "Open register",
          canShow: function (r) { return !r.open; },
          onSelect: function (r) {
            popRegister(r, false);
            const amt = regHasCash(r);
            if (amt > 0) CBZ.city.note("Drawer popped — " + fmt$(amt) + " in bills.", 1.6);
            else CBZ.city.note("Drawer popped open — empty.", 1.6);
          } },
        { id: "reg-take", slot: "e", prio: 15, bad: true,
          label: function (r) { return "Take " + fmt$(regHasCash(r)); },
          canShow: function (r) { return !!r.open && regHasCash(r) > 0; },
          onSelect: function (r) { grabRegisterCash(r); } },
      ],
    });
    I.describe("register", function (r) {
      const nm = (r && r.lot && r.lot.building && r.lot.building.name) || "Cash register";
      const amt = regHasCash(r);
      return {
        label: nm + " register",
        note: r && r.open
          ? (amt > 0 ? (fmt$(amt) + " in the drawer") : "Open · empty")
          : (amt > 0 ? "Cash drawer" : "Closed"),
      };
    });

    // ---- the UNWATCHED DROP SAFE (stores without a physical CBZ.cityStoreSafe) ----
    I.registerZone({
      id: "shop-counter-open", kind: "counter", radius: 4.2, islands: true, thumb: true, near: 2.6,
      find: function (px, pz) {
        const A = CBZ.cityArenaLive ? CBZ.cityArenaLive() : (CBZ.city && CBZ.city.arena); if (!A || !A.shopLots) return null;
        let best = null, bd = 4.2 * 4.2;
        for (let i = 0; i < A.shopLots.length; i++) {
          const lot = A.shopLots[i], b = lot.building;
          if (!b || !b.vendorSpot || lot.demolished) continue;
          const vs = b.vendorSpot;
          const dd = (vs.x - px) * (vs.x - px) + (vs.z - pz) * (vs.z - pz);
          if (dd >= bd) continue;
          if (!clerkFree(b.vendor, vs)) continue;
          bd = dd;
          best = lot._counterTok || (lot._counterTok = { lot, x: vs.x, z: vs.z });
        }
        return best;
      },
      options: [
        // fallback till grab when no physical register site exists (e.g. islands)
        { id: "till-sneak", slot: "e", bad: true,
          label: (t) => { const n = CBZ.cityTill.holds(t.lot, { point: "register" }).amount;
                          return "Rob " + fmt$(n); },
          canShow: (t) => !t.lot._regSite && canRobTill(t.lot.kind, t.lot) && CBZ.cityTill.holds(t.lot, { point: "register" }).amount > 0,
          onSelect: (t) => quietTill(t.lot) },
        // the drop safe behind the counter — the fat one, and it is on the
        // shop's OWN deposit-run clock, so a place you cased is worth more.
        { id: "till-safe", slot: "f", bad: true,
          label: (t) => { const n = CBZ.cityTill.holds(t.lot, { point: "safe" }).amount;
                          return "Crack " + fmt$(n); },
          // (a shop whose drop safe is a real safe in its back room, city/gunstore.js, is cracked there)
          canShow: (t) => CBZ.CONFIG.TILL_SAFE_POINTS && !t.lot._realSafe && !t.lot._safeSite && CBZ.cityTill.points(t.lot).indexOf("safe") >= 0 &&
                          CBZ.cityTill.holds(t.lot, { point: "safe" }).amount > 0,
          onSelect: (t) => crackSafe(t.lot) },
      ],
    });
    I.describe("counter", function (t) {
      // (the airline ticket desk, city/ticketing.js, is a "counter" with no shop
      //  lot behind it: this threw every frame the player stood at it)
      const bld = t.lot && t.lot.building;
      if (!bld) return { label: t.label || t.name || "Counter" };
      const v = bld.vendor;
      return {
        label: bld.name || "Counter",
        note: v && v.dead ? "Register's open, nobody left to watch it" : "Register's open, nobody's watching",
      };
    });

    // THE CLERK'S ROWS (counterRows above): what this counter does for you,
    // as options on the person behind it. One option per row position; each
    // asks the live row list, so a desk whose business changes while you
    // stand at it (a queue being called, a drawer emptied) changes its rows.
    for (let i = 0; i < ROW_MAX; i++) {
      I.register("ped:vendor", {
        id: "counter-row-" + i, prio: 86 - i,          // (his trade comes before the street's verbs about him)
        canShow: (v) => !!v.vendor && !!counterRows(v)[i],
        label: (v) => { const r = counterRows(v)[i]; return r ? r.label : ""; },
        sub: (v) => { const r = counterRows(v)[i]; return r ? r.sub : ""; },
        onSelect: (v) => { const r = counterRows(v)[i]; _rowsAt = -1; if (!r) return; if (r.fn) r.fn(v); if (r.next) I.then(v, r.next(v)); },
      });
    }
    // YOUR trade pays at the counter too: a player working security collects a
    // watch retainer the same way an NPC guard draws a wage. Gated on the role
    // class string — any actor carrying the trade sees the same verb.
    // A WAGE IS PAID OUT OF THE DRAWER. The keeper hands you the retainer out
    // of the register — so a shop that has just been robbed, or has not
    // opened yet, genuinely cannot pay you, and the money that reaches you
    // leaves the shop's balance like any other take. (The old `_sNow() + 600000`
    // was SECONDS being told it was ms, i.e. a ~7-day gate — a once-per-run
    // faucet by accident. Fixing it to the 10 minutes its own comment claims
    // is only safe BECAUSE the pay now comes out of a real balance.)
    const RETAINER = 40;
    I.register("ped:vendor", {
      id: "vendor-retainer", slot: "l", prio: 12, role: "security",
      canShow: (v) => !!v.vendor && !v.dead && _sNow() > (v._retainerT || 0) &&
                      CBZ.cityTill.holds(v.vendor, { point: "register" }).amount >= RETAINER,
      label: () => "Collect " + fmt$(RETAINER),
      onSelect: (v) => {
        const paid = CBZ.cityTill.take(v.vendor, { point: "register", max: RETAINER, by: "player" });
        if (!(paid.taken > 0)) {
          if (CBZ.citySay) CBZ.citySay(v, "Slow day. Drawer's light.", "#cfe6ff", 2.4);
          return;
        }
        v._retainerT = _sNow() + 600;              // seconds — one collection per keeper per 10 min
        CBZ.city.addCash(paid.taken);
        if (CBZ.sfx) CBZ.sfx("coin");
        if (CBZ.citySay) CBZ.citySay(v, "Keep the block quiet, yeah?", "#cfe6ff", 2.2);
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      },
    });

    // ---- WORKERS ON THE STREET: the trades you can flag down ----
    // a mechanic near your beat-up ride quotes a fix on the spot
    I.register("ped:civ", {
      id: "ped-mechanic-fix", slot: "k", prio: 44,
      canShow: (p, ctx) => !ctx.driving && !p.dead && /mechanic/i.test(_jobOf(p)) && !!fixableCar(p),
      label: (p) => { const c = fixableCar(p); return "Fix " + fmt$(c ? fixPrice(c) : 0); },
      onSelect: (p) => {
        const c = fixableCar(p); if (!c) return;
        const price = fixPrice(c);
        if (!CBZ.city.spend(price)) { CBZ.city.note("Repairs run " + fmt$(price) + " · you're short.", 1.6); return; }
        c.engineHp = 100; c._smoking = false; if (c._parts) c._parts.cool = c._parts.oil = c._parts.fuel = 0; if (CBZ.carFluids) CBZ.carFluids.drop(c);       // (a split radiator boils a new engine too)
        p.cash = (p.cash | 0) + price;
        if (CBZ.sfx) CBZ.sfx("coin");
        if (CBZ.citySay) CBZ.citySay(p, "Runs better than it looks. We're square.", "#cfe6ff", 2.2);
        CBZ.city.note("Engine patched, she'll run.", 1.8);
      },
    });
    // a cart vendor sells off the cart — cheap calories without a counter
    I.register("ped:civ", {
      id: "ped-cart-bite", slot: "k", prio: 41,
      canShow: (p) => !p.dead && !p.rage && p.state !== "flee" && _jobOf(p) === "street vendor",
      label: "Buy $8",
      // HANDED OVER, NOT MINTED: he holds it out, your hand takes it out of
      // his (CBZ.verbs.takeFrom at his wrist), and only then is it yours.
      onSelect: (p) => {
        if (!CBZ.city.spend(8)) { if (CBZ.citySay) CBZ.citySay(p, "Eight bucks, pal.", "#cfe6ff", 2); return; }
        p.cash = (p.cash | 0) + 8;
        if (CBZ.sfx) CBZ.sfx("coin");
        p._faceT = Math.max(p._faceT || 0, 1.6);
        if (CBZ.cityDialogue && CBZ.cityDialogue.beat) CBZ.cityDialogue.beat(p, "dlgSeal", 1.0);
        let done = false;
        const eat = function () {
          if (done) return; done = true;
          g.hunger = Math.min(100, (g.hunger || 0) + 30);
          if (CBZ.player.maxHp) CBZ.player.hp = Math.min(CBZ.player.maxHp, (CBZ.player.hp || 0) + 8);
          if (CBZ.citySayTopic) CBZ.citySayTopic(p, "handOver", { force: true });
          else if (CBZ.citySay) CBZ.citySay(p, "Here you go.", "#cfe6ff", 2);
        };
        const V = CBZ.verbs;
        let S = null;
        if (V && V.takeFrom) { try { S = V.takeFrom(CBZ.player, p, { at: "wristR", kind: "cash", pose: "card", dur: 0.55, onTaken: eat }); } catch (e) { S = null; } }
        if (!S) eat();
      },
    });
  });
})();
