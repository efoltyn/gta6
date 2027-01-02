/* ============================================================
   city/realestate.js — A HOUSE YOU BUY, AS A PLACE.

   OWNER: "Improve the logic to buy a house." and "No dashboards are needed.
   Everything can be existing in the world."

   The deeds, the prices and the mortgages are city/zillow.js's ledger. The
   board in the yard of a house that is up for sale is city/plots.js's. This file is everything a
   house IS once those two exist, and there is no menu in it:

   THE DOOR. A house that is not yours is locked. The board in its yard has a
   lockbox (the agent has the key to the ones without a board): take the key
   (E at the sign) and the front door, and every room
   door behind it, opens for you while you look round. Buy it and the key
   is yours for good (a real key in your pockets, city/keys.js); your crew
   and your tenants walk in and out, nobody else does.

   THE AGENT. Keystone Realty's keeper is a person with a book of houses.
   Ask him and he tells you one, out loud: what it is, where it is, what it
   costs. Dearer / Cheaper turns the page; See it puts the key in your hand
   and the house on your map; Buy closes it there and then; Finance and Rent
   are on his wheel. Businesses are the other half of his book: a shop or an
   office has no board outside, so he and the phone are where it is sold.
   He is the one who sells the penthouse its hangar.

   BY THE WEEK. Whoever cannot buy takes it for the week, the first one paid on
   the step: everything below is his as well while he pays. The woman who shows
   it, and who comes when he does not, is city/landlady.js.

   THE HOUSE, WHEN IT IS YOURS. Each thing in its own place in the house's
   floor plan (city/house_plan.js spot(): the house says where), solid:
     the safe      in the main bedroom's closet (the study, in a house with
                   one). Cash goes in and comes out by hand (and the duffels
                   city/cashstore.js always kept there)
     the gun rack  on a wall the house keeps clear for it. The gun in your
                   hands goes on a peg, where you can see it; take one down
                   and it is in your hands
     the wardrobe  the main bedroom's own. Change into the next thing you own
   A flat in a tower has them in the flat, on its own floor, by its bed.
   WHAT YOU OWN, AT THE AGENT. He sells a place for you (it is also sold by
   standing its FOR SALE sign back up: city/plots.js) and takes what the bank
   is owed on it; so does the bank's own counter.
   The bed is the house's own bed (city/propuse.js): sleeping in a bed you
   own is the full night (healed, fed, rested, wounds dressed, the heat off
   you) and makes that house the one you wake up in.
   The car is in the drive. Leave a car you own on your driveway and it is
   there when you come back, today or after a reload; drive it away and the
   drive is empty. Nothing is "stored" and nothing is "retrieved".

   (This file used to be two screens: the realtor's numbered list of five
   homes, and a "safehouse menu" on your own front door with Sleep, Deposit,
   Store car and Pull car as rows. Both are deleted, with the rented room
   that had no room.)

   Exposes: CBZ.cityHome { isHouse, hasKey, view, buy, sold, spot, stash,
   cars, market }, CBZ.cityHomeSpot, CBZ.cityHomeKey, CBZ.cityHomeSlept,
   CBZ.cityRealtyLive, CBZ.cityHomeMenu (the shop counter's "Homes" row: the
   agent starts talking), CBZ.cityHomeSerialize / cityHomeRestore /
   cityRealEstateReset (city/worldstate.js's save seam, unchanged).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const C = () => CBZ.CITY || {};

  function money(n) { n = Math.round(+n); if (!isFinite(n)) n = 0; return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US"); }
  function Z() { return CBZ.cityZillow || null; }
  function arena() { return CBZ.city && CBZ.city.arena; }
  function inCity() { return g && g.mode === "city"; }
  function sfx(n) { if (CBZ.sfx) { try { CBZ.sfx(n); } catch (e) {} } }
  function say(p, line, secs) {
    if (!p || p.dead || !line || !CBZ.citySay) return false;
    try { return !!CBZ.citySay(p, line, "#ffffff", secs || 3.2); } catch (e) { return false; }
  }
  function pick(a, salt) { return a[Math.abs((salt | 0)) % a.length]; }
  let T = 0;                                    // this file's clock, seconds

  /* ---- THE LOT ---------------------------------------------------------------
     Everything is read off the lot record: its key, whether it is a house,
     which way it faces. No coordinates. */
  function lotKey(lot) { return Math.round(lot.cx) + "," + Math.round(lot.cz); }
  function homeOf(lot) { return lot && lot.building && lot.building.home; }
  // one household behind one front door (a town house, a street house): that
  // door is the home's door. A tower's street door is a lobby everybody uses.
  function isHouse(lot) {
    const b = lot && lot.building;
    if (!b || !b.home || lot.demolished) return false;
    return lot.kind === "home" || b.name === "House" || (b.storeys | 0) <= 2;
  }
  function owns(lot) { return !!(CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)); }
  function renting(lot) { const z = Z(); return !!(z && z.isRentingLot && z.isRentingLot(lot)); }
  function nameOf(lot) { const z = Z(); return (z && z.nameOfLot && z.nameOfLot(lot)) || (lot.building && lot.building.name) || "the house"; }
  function addressOf(lot) { const z = Z(), rec = z && z.listingForLot ? z.listingForLot(lot) : null; return (rec && rec.address) || ""; }
  function rectOf(lot) {
    const b = lot.building || {};
    const cx = b.ox != null ? b.ox : (b.x != null ? b.x : lot.cx), cz = b.oz != null ? b.oz : (b.z != null ? b.z : lot.cz);
    return { cx: cx, cz: cz, hw: (b.w || lot.w || 16) / 2, hd: (b.d || lot.d || 16) / 2 };
  }
  // the front wall at the door: out of the house (ox, oz), along the wall
  // (tx, tz). city/playergang.js publishes the same read; this is it again
  // only because this file loads first.
  function front(lot) {
    if (CBZ.cityLotFront) return CBZ.cityLotFront(lot);
    const b = lot && lot.building, d = b && b.door; if (!d) return null;
    const r = rectOf(lot), dx = d.x - r.cx, dz = d.z - r.cz;
    let ox = 0, oz = 0, fx, fz;
    if (Math.abs(dx) / r.hw > Math.abs(dz) / r.hd) { ox = dx < 0 ? -1 : 1; fx = r.cx + ox * r.hw; fz = d.z; }
    else { oz = dz < 0 ? -1 : 1; fx = d.x; fz = r.cz + oz * r.hd; }
    return { x: fx, z: fz, ox: ox, oz: oz, tx: -oz, tz: ox, lot: lot };
  }
  function floorY(x, z) { if (CBZ.floorAt) { try { const y = +CBZ.floorAt(x, z); return isFinite(y) ? y : 0; } catch (e) {} } return 0; }

  /* ============================================================
     1. THE KEY AND THE DOOR
     ============================================================ */
  function keyId(lot) { return "home:" + lotKey(lot); }
  function viewing(lot) { const v = g.cityViewing; return !!(v && v.k === lotKey(lot) && T < v.until); }
  // he lives there: bought, or by the week and the lock not changed on him (city/landlady.js)
  function lives(lot) { if (!lot) return false; if (owns(lot)) return true; const z = Z(), L = z && z.leaseOf ? z.leaseOf(lot) : null; return !!L && L.shut == null; }
  function hasKey(lot) { return !!lot && (lives(lot) || viewing(lot)); }
  CBZ.cityHomeKey = hasKey; CBZ.cityHomeLives = lives;
  // the tag on the key: the house's name, or its street when the name is just
  // "House" (never the street NUMBER: the ledger hashes one until the house
  // is built and reads the real plate after, and a key must not change name)
  function keyLabel(lot) {
    const n = nameOf(lot), street = addressOf(lot).replace(/^\d+\s+/, "");
    const plain = !n || /^(house|apartments)$/i.test(n);
    return "Key to " + (plain ? "the house" + (street ? " on " + street : "") : n + (street ? ", " + street : ""));
  }
  function grantKey(lot) {
    const K = CBZ.cityKeys;
    if (!K || !K.grant) return;
    try { if (!K.has(keyId(lot))) K.grant(keyId(lot), keyLabel(lot)); } catch (e) {}
  }
  function dropKey(lot) { const K = CBZ.cityKeys; if (K && K.take) { try { K.take(keyId(lot)); } catch (e) {} } }
  // out of one, into the other: what lies in the safe and hangs on the rack comes along; with nowhere to go, into your pockets
  // (`kept`: somebody else has them now; she is told what there is)
  function moveOut(from, to, kept) {
    const S = stashes()[lotKey(from)] || {}, bags = CBZ.cashStore && CBZ.cashStore.homeMove ? CBZ.cashStore.homeMove(from, to) : 0; dropKey(from); if (vis && vis.lot === from) dropVis();
    delete stashes()[lotKey(from)]; const n = Math.floor(S.cash || 0) + bags, arms = (S.guns || []).slice(); if (kept) { commit(); return { cash: n, guns: arms }; }
    if (to) { const T2 = stashOf(to); T2.cash += n; while (arms.length && T2.guns.length < 6) T2.guns.push(arms.shift()); } else if (n > 0 && CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n);
    if (CBZ.unlockWeapon) for (const id of arms) { try { CBZ.unlockWeapon(id, {}); } catch (e) {} }
    commit(); return { cash: n, guns: (S.guns || []).slice() };
  }
  // the sign's lockbox: the house is open to you for a while
  const VIEW_SECS = 480;
  function view(lot, by) {
    if (!lot || hasKey(lot)) return false;
    g.cityViewing = { k: lotKey(lot), until: T + VIEW_SECS };
    sfx("pickup");
    const z = Z(), up = !!(z && z.onMarket && z.onMarket(lot));
    if (by) say(by, up ? "Take the key. Our board's out front, you can't miss it." : "Here's the key. Have a look round, then come and tell me.");
    if (CBZ.interactions && CBZ.interactions.refresh) { try { CBZ.interactions.refresh(); } catch (e) {} }
    return true;
  }
  // every house there is right now: the town and city lots, and the metro
  // suburbs' houses standing real round the player (city/house_metro.js)
  function houseLots(A) {
    const base = A.homeLots || [], MH = CBZ.metroHomes;
    const live = MH && MH.live ? MH.live() : null;
    const sub = MH && MH.saleLots ? MH.saleLots() : null;
    const built = CBZ.homes ? CBZ.homes.standing().filter(function (e) { return e.b && e.b.home && e.q.p >= 1 && !e.ruin; }).map(function (e) { return e.lot; }) : [];
    if ((!live || !live.length) && (!sub || !sub.length) && !built.length) return base;
    const out = base.concat(built), seen = new Set();
    for (const e of live || []) if (e.lot && !seen.has(e.lot)) { seen.add(e.lot); out.push(e.lot); }
    for (const l of sub || []) if (!seen.has(l)) { seen.add(l); out.push(l); }
    return out;
  }
  // a house on the market keeps its door shut to you until you hold a key
  function lockTick() {
    const A = arena(), P = CBZ.player; if (!A || !P || !P.pos) return;
    for (const lot of houseLots(A)) {
      const b = lot.building; if (!b || !b.doors || !isHouse(lot)) continue;
      const dx = lot.cx - P.pos.x, dz = lot.cz - P.pos.z;
      if (dx * dx + dz * dz > 120 * 120) continue;
      for (const dr of b.doors) if (dr && !dr._homeLot) { dr._homeLot = lot; dr._playerLock = doorLocked; }
    }
    const v = g.cityViewing;
    if (v && T >= v.until) g.cityViewing = null;
    for (const h of ownedHomes()) if (h.lot && isHouse(h.lot)) grantKey(h.lot);
  }
  // (a shop whose man has been called up is locked the same way and opens the same way: city/warcalled.js)
  function doorLocked(dr) { if (dr && (dr._calledUp || dr._shopNight)) return !!(dr._playerLock && dr._playerLock(dr)); const lot = dr && dr._homeLot; return !!lot && !lot.demolished && !dr._kicked && !hasKey(lot); }
  // a locked door that is not yours can still be opened the other way: it is
  // loud, it is a burglary, and the door stays broken
  function kickIn(dr) {
    if (!dr || !doorLocked(dr)) return;
    dr._kicked = true; dr.open = true; dr.hold = 2.5;
    sfx("door_open");
    if (CBZ.cityAlarm) { try { CBZ.cityAlarm(dr.wx, dr.wz, 22, 0.7, CBZ.city && CBZ.city.playerActor); } catch (e) {} }
    if (CBZ.cityCrime) { try { CBZ.cityCrime(40, { x: dr.wx, z: dr.wz, type: "burglary" }); } catch (e) {} }
    if (dr._shopNight && CBZ.shopNight) CBZ.shopNight.broken(CBZ.shopNight.lotOf(dr), "door");      // (who hears that: city/shopnight.js)
  }
  /* ============================================================
     2. BUYING IT. One function, whoever you are standing in front of: the
        sign (city/plots.js) or the agent. The money is zillow's to move.
     ============================================================ */
  // (the sign in the yard says SOLD for a minute and comes down: city/plots.js)
  function sold(lot) { const Pl = CBZ.cityPlots; return !!(Pl && Pl.isSold && Pl.isSold(lot)); }
  function armPenthouse(lot) {
    const h = homeOf(lot);
    if (!h || !(h.id === "penthouse" || h.flagship === true)) return;
    g.cityOwnsPenthouse = true; g.cityOwnsHeli = true;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  function buy(lot, how, by) {
    const z = Z(); if (!z || !lot) return false;
    if (owns(lot)) { if (by) say(by, "That one's already yours."); return false; }
    const price = z.buyPriceForLot ? z.buyPriceForLot(lot) : null;
    const have = (g.cash || 0) + (g.cityBank || 0);
    if (how === "finance") {
      const fq = z.financeQuoteForLot ? z.financeQuoteForLot(lot) : null;
      if (!fq || fq.approved === false) { if (by) say(by, "The bank won't carry it. " + ((fq && fq.reason) || "Not this one.")); return false; }
      if (have < fq.down) { if (by) say(by, "You'd need " + money(fq.down) + " down."); sfx("empty"); return false; }
      z.financeByLot(lot);
    } else if (how === "rent") {
      if (!z.rentByLot) return false;
      const had = z.leases ? z.leases() : [];
      z.rentByLot(lot);
      if (renting(lot)) {
        g.cityViewing = null; grantKey(lot); spotCache.delete(lot); for (const l of had) if (l !== lot && !renting(l)) moveOut(l, lot);
        if (by && isAgent(by)) say(by, "That's the first week. Here's the key. The landlady comes for the rest.");
        if (CBZ.interactions && CBZ.interactions.refresh) { try { CBZ.interactions.refresh(); } catch (e) {} }
        return true;
      }
      if (by) say(by, (z.lastMessage && z.lastMessage()) || "Not that one.");
      return false;
    } else {
      if (price == null) return false;
      if (have < price) { if (by) say(by, pick(["You're short. It's " + money(price) + ".", money(price) + ". Come back when you have it, or ask me about the bank."], price)); sfx("empty"); return false; }
      z.buyByLot(lot);
    }
    if (!owns(lot)) { if (by) say(by, (z.lastMessage && z.lastMessage()) || "The sale didn't close."); return false; }
    // IT IS YOURS: the key, the sign, the house you wake up in if you had none
    g.cityViewing = null;
    grantKey(lot);
    armPenthouse(lot);
    spotCache.delete(lot);
    if (CBZ.cityPlots) { try { if (CBZ.cityPlots.sync) CBZ.cityPlots.sync(); if (CBZ.cityPlots.markSold) CBZ.cityPlots.markSold(lot); } catch (e) {} }
    if (by) say(by, pick(["Congratulations. It's yours. Here are the keys.", "Done. The keys. Enjoy the place."], lot.cx));
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.interactions && CBZ.interactions.refresh) { try { CBZ.interactions.refresh(); } catch (e) {} }
    return true;
  }

  /* ============================================================
     3. THE AGENT. The keeper of the realty office (a real person: the lot's
        own vendor, city/peds.js), with a book.
     ============================================================ */
  function isAgent(p) { return !!(p && !p.dead && p.vendor && p.vendor.building && p.vendor.building.realtor && !p.vendor.demolished && p.pos); }
  // every home there is to buy, cheapest first; or every business (biz)
  function market(biz) {
    const A = arena(), z = Z(); if (!A || !z || !z.canBuyLot) return [];
    const out = [];
    if (biz) {
      for (const rec of z.listings() || []) if (rec.category === "commercial" && rec.legal && !rec.lot.demolished && z.canBuyLot(rec.lot)) out.push({ lot: rec.lot, price: z.buyPriceForLot(rec.lot) });
    }
    else for (const lot of houseLots(A)) {
      if (!homeOf(lot) || lot.demolished || !z.canBuyLot(lot)) continue;
      const p = z.buyPriceForLot(lot);
      if (p != null) out.push({ lot: lot, price: p });
    }
    out.sort(function (a, b) { return a.price - b.price; });
    return out;
  }
  function whereWords(from, lot) {
    const dx = lot.cx - from.x, dz = lot.cz - from.z, d = Math.hypot(dx, dz);
    const ns = dz < 0 ? "north" : "south", ew = dx < 0 ? "west" : "east";
    const dir = Math.abs(dx) > Math.abs(dz) * 1.8 ? ew : Math.abs(dz) > Math.abs(dx) * 1.8 ? ns : ns + ew;
    const far = d < 120 ? "a short walk " : d < 500 ? "a few blocks " : d < 1500 ? "a drive " : "a long drive ";
    return far + dir;
  }
  function placeWords(lot) {
    if (typeof lot.town === "string" && lot.town) return lot.town;
    const zn = CBZ.cityZoneAt ? CBZ.cityZoneAt(lot.cx, lot.cz) : null;
    return zn && zn.name ? zn.name : "";
  }
  function describe(m, from) {
    const lot = m.lot, h = homeOf(lot), b = lot.building;
    const bits = [], z = Z(), F = z && z.facts ? z.facts(lot) : null;
    if (!h) bits.push((b && b.storeys > 1 ? b.storeys + " storeys, " : "") + (F ? F.sqft.toLocaleString("en-US") + " square feet" : "a going concern"));
    else { const beds = (F && F.beds) || h.beds || 1; bits.push(beds > 1 ? beds + " bedrooms" : "one bedroom"); }
    if (!h) { /* what it is, its name says */ }
    else if (isHouse(lot)) { bits.push("its own front door"); if (standOf(lot)) bits.push("a drive"); }
    else if (b && b.storeys) bits.push("top of a " + b.storeys + " storey block");
    const place = placeWords(lot), addr = addressOf(lot);
    const what = bits.join(", ") + ", " + whereWords(from, lot);
    return nameOf(lot) + (addr ? ", " + addr : "") + (place && addr.indexOf(place) < 0 ? ", " + place : "") + ". " +
      what.charAt(0).toUpperCase() + what.slice(1) + ". " + money(m.price) + ".";
  }
  function pitchOf(p) { const s = p && p._pitch; return s && T < s.until && s.list.length ? s : null; }
  function tell(p) {
    const s = pitchOf(p); if (!s) return;
    s.until = T + 90;
    say(p, describe(s.list[s.i], p.pos), 5.5);
  }
  function startPitch(p, biz) {
    const list = market(biz);
    if (!list.length) { say(p, "Nothing on the books today. Come back."); return; }
    // open the book at the best house you could close on today
    const have = (g.cash || 0) + (g.cityBank || 0);
    let i = 0;
    for (let k = 0; k < list.length; k++) if (list[k].price <= have) i = k;
    p._own = null;
    p._pitch = { list: list, i: i, until: T + 90, biz: !!biz };
    tell(p);
  }
  function turn(p, d) {
    const s = pitchOf(p); if (!s) return;
    // the book is re-read (a house may have sold, a price may have moved)
    const cur = s.list[s.i].lot;
    s.list = market(s.biz);
    let i = s.list.findIndex(function (m) { return m.lot === cur; });
    if (i < 0) i = Math.min(s.i, s.list.length - 1);
    s.i = Math.max(0, Math.min(s.list.length - 1, i + d));
    if (!s.list.length) { p._pitch = null; say(p, "That was the last of them."); return; }
    tell(p);
  }
  function pitchLot(p) { const s = pitchOf(p); return s ? s.list[s.i].lot : null; }
  function hangarPrice() {
    const home = g.cityHome && homeOf(g.cityHome.lot);
    return (home && home.hangarPrice) || (((C().homes || []).find(function (x) { return x.id === "penthouse"; }) || {}).hangarPrice) || 1200000;
  }
  function buyHangar(p) {
    if (!g.cityOwnsPenthouse || g.cityOwnsHangar) return;
    const cost = hangarPrice();
    if ((g.cash || 0) + (g.cityBank || 0) < cost) { say(p, "The deck hangar is " + money(cost) + ". You're not there yet."); sfx("empty"); return; }
    let owe = cost; const fromCash = Math.min(g.cash || 0, owe); g.cash -= fromCash; owe -= fromCash; if (owe > 0) g.cityBank = (g.cityBank || 0) - owe;
    g.cityOwnsHangar = true;
    CBZ.city.addRespect(40);
    sfx("coin");
    say(p, "The hangar's yours. It's the deck under the tower.");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // the office is staffed and this file is talking: the counter's text menu
  // stands aside (city/interact.js richModuleLive)
  CBZ.cityRealtyLive = function (lot) { return !!(lot && lot.building && lot.building.realtor && CBZ.interactions); };
  // the shop counter's "Homes" row (city/shops.js): the agent starts talking
  CBZ.cityHomeMenu = function () {
    if (CBZ.cityCloseShop) { try { CBZ.cityCloseShop(); } catch (e) {} }
    const P = CBZ.player; if (!P || !P.pos) return;
    let best = null, bd = 14;
    for (const p of CBZ.cityPeds || []) { if (!isAgent(p)) continue; const d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z); if (d < bd) { bd = d; best = p; } }
    if (best) { startPitch(best); if (hangPitch) hangPitch(best); }
  };
  let hangPitch = null;     // (wire() sets it: what he can be asked about the house he named)

  /* ============================================================
     4. THE HALL OF A HOUSE YOU OWN: the safe, the gun rack, the wardrobe.
        Each stands against a side wall of the hall behind the front door,
        clear of the walkway, at a place read off the door.
     ============================================================ */
  // how far the hall runs sideways from the door's own line before something
  // solid (the building's own colliders: a wall, or furniture already there)
  function wallDist(lot, f, inn, sign) {
    const cols = lot.building && lot.building.colliders;
    if (!cols || !cols.length) return null;
    const px = f.x - f.ox * inn, pz = f.z - f.oz * inn;
    const dx = f.tx * sign, dz = f.tz * sign;
    let best = null;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.y0 != null && c.y0 > 1.3) continue;
      if (c.y1 != null && c.y1 < 0.9) continue;
      let d;
      if (dx !== 0) { if (pz < c.minZ - 0.05 || pz > c.maxZ + 0.05) continue; d = dx > 0 ? c.minX - px : px - c.maxX; }
      else { if (px < c.minX - 0.05 || px > c.maxX + 0.05) continue; d = dz > 0 ? c.minZ - pz : pz - c.maxZ; }
      if (d < 0.6 || d > 4.5) continue;
      if (best == null || d < best) best = d;
    }
    return best;
  }
  const spotCache = new WeakMap();
  function spots(lot) {
    const b0 = lot.building;
    const built = (b0 && b0.colliders && b0.colliders.length ? "b" : "") + (b0 && (b0._house || b0._flat) ? "h" : "") + (b0 && b0.group ? "g" : "");
    const hit = spotCache.get(lot);
    if (hit && hit.built === built) return hit.s;
    /* THE HOUSE SAYS WHERE (city/house_plan.js): the safe in the bedroom
       closet or the study, the rack on a wall kept clear for it, the wardrobe
       in the main bedroom; in a tower, clear wall in the flat itself, on its
       own floor. Each spot carries its floor height (y). What follows is the
       fallback for a home with no plan yet: the hall behind the door. */
    const HK = CBZ.cityHouse;
    if (HK && HK.spot) {
      let a = null, r = null, w = null;
      try { a = HK.spot(lot, "safe"); r = HK.spot(lot, "rack"); w = HK.spot(lot, "wardrobe"); } catch (e) { a = r = w = null; }
      if (a && r && w) { const sp = { safe: a, rack: r, wardrobe: w }; spotCache.set(lot, { built: built, s: sp }); return sp; }
    }
    const f = front(lot); if (!f) return null;
    const ix = -f.ox, iz = -f.oz;                        // into the house
    const at = function (inn, lat, back) {
      return { x: f.x + ix * inn + f.tx * lat, z: f.z + iz * inn + f.tz * lat, fx: f.tx * back, fz: f.tz * back };
    };
    // each thing's back is on the wall: its place is the wall less its depth
    const side = function (inn, sign, depth) { const d = wallDist(lot, f, inn, sign); return sign * Math.max(0.75, (d != null ? d : 1.6) - depth); };
    // one wall takes the wardrobe (by the door) and the safe (further in); the
    // rack hangs on the other, near the door, clear of whatever the hall
    // already has on its walls deeper in
    const s = { safe: at(2.5, side(2.5, 1, 0.36), 1), rack: at(1.25, side(1.25, -1, 0.31), -1), wardrobe: at(0.95, side(0.95, 1, 0.32), 1) };
    spotCache.set(lot, { built: built, s: s });
    return s;
  }
  // (fx, fz) points from the room INTO the wall the thing has its back to
  CBZ.cityHomeSpot = function (lot, what) { const s = lot ? spots(lot) : null; return s ? s[what || "safe"] : null; };

  function stashes() { return g.cityHomeStash || (g.cityHomeStash = {}); }
  function stashOf(lot) { const S = stashes(), k = lotKey(lot); return S[k] || (S[k] = { cash: 0, guns: [] }); }
  // (the whole book of the city is read for it, and three finders ask twelve times a second: what he owns is looked up twice)
  let homes = [], homesT = -1;
  function ownedHomes() {
    if (T - homesT < 0.5 && T >= homesT && homesT >= 0) return homes;
    homesT = T;
    try { homes = CBZ.cityRealtyOwnedHomes ? (CBZ.cityRealtyOwnedHomes() || []) : []; } catch (e) { homes = []; }
    return homes;
  }
  // the home of yours you are in or at: measured off its walls (a flat's things
  // are up in the flat, not by the street door)
  function homeNear(x, z, r) {
    let best = null, bd = r * r;
    for (const h of ownedHomes()) {
      const lot = h.lot; if (!lot || lot.demolished) continue;
      const q = rectOf(lot);
      const dx = Math.max(0, Math.abs(x - q.cx) - q.hw), dz = Math.max(0, Math.abs(z - q.cz) - q.hd);
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = lot; }
    }
    return best;
  }
  function spotY(p) { return p && p.y != null ? p.y : floorY(p.x, p.z); }

  // ---- what you see: built for the one owned house you are at ----
  const cm = function (c) { return CBZ.cmat ? CBZ.cmat(c) : new THREE.MeshLambertMaterial({ color: c }); };
  const box = function (w, h, d) { return CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d); };
  let vis = null;            // { lot, grp, rack, sig }
  function gunMesh(id) {
    let m = null;
    try { m = CBZ.buildActorWeapon ? CBZ.buildActorWeapon(id) : null; } catch (e) { m = null; }
    if (!m) { m = new THREE.Mesh(box(0.5, 0.1, 0.05), cm(0x24272c)); return m; }
    const sc = (CBZ.weaponWorldScale && CBZ.weaponWorldScale((m.userData && m.userData.weaponId) || id)) || 1;
    m.scale.setScalar(sc);
    return m;
  }
  function fillRack(lot) {
    if (!vis || !vis.rack) return;
    const R = vis.rack;
    for (let i = R.children.length - 1; i >= 0; i--) if (R.children[i].userData && R.children[i].userData.gun) R.remove(R.children[i]);
    const guns = stashOf(lot).guns;
    for (let i = 0; i < guns.length && i < 6; i++) {
      const m = gunMesh(guns[i]);
      m.userData.gun = true;
      // two columns of three pegs; a gun lies along the board, muzzle to one side
      const col = i % 2, row = (i / 2) | 0;
      m.position.set(-0.36 + col * 0.72, 1.55 - row * 0.34, 0.07);
      m.rotation.set(0, Math.PI / 2, 0);
      R.add(m);
    }
    vis.sig = guns.join(",");
  }
  function buildVis(lot) {
    dropVis();
    const A = arena(), s = spots(lot); if (!A || !A.root || !s) return;
    const grp = new THREE.Group(); grp.userData.transient = true;
    const wood = cm(0x6b4a2e), woodD = cm(0x4a3220), steel = cm(0x2b2f35), brass = cm(0xb89a4a);
    // EACH IS SOLID. A thing with its back on a wall: `wide` along the wall,
    // from the wall `d0`..`d1` out into the room (its place is 0.31 m off it)
    const cols = [];
    const solid = function (sp, wide, d0, d1, ya, yb) {
      const cx = sp.x + sp.fx * (0.31 - (d0 + d1) / 2), cz = sp.z + sp.fz * (0.31 - (d0 + d1) / 2);
      const hx = Math.abs(sp.fx) > 0.5 ? (d1 - d0) / 2 : wide / 2, hz = Math.abs(sp.fx) > 0.5 ? wide / 2 : (d1 - d0) / 2;
      // (a house on a skewed street: the box turned with the wall it is on)
      const c = sp.yaw && CBZ.orientedCollider ? CBZ.orientedCollider(cx, cz, wide / 2, (d1 - d0) / 2, Math.atan2(sp.fx, sp.fz), ya, yb)
        : { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, y0: ya, y1: yb };
      c.ref = grp; c.noStep = true; c.homeFixture = true;
      if (CBZ.colliderAdd) CBZ.colliderAdd(c); else if (CBZ.colliders) { CBZ.colliders.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
      cols.push(c);
    };
    const yR = spotY(s.rack), yS = spotY(s.safe), yW = spotY(s.wardrobe);
    solid(s.rack, 1.56, 0, 0.14, yR + 0.7, yR + 1.95);
    solid(s.safe, 0.64, 0, 0.6, yS, yS + 0.82);
    // the gun rack: a board on the wall with pegs
    const rk = new THREE.Group();
    rk.position.set(s.rack.x - s.rack.fx * 0.02, yR, s.rack.z - s.rack.fz * 0.02);
    rk.rotation.y = Math.atan2(-s.rack.fx, -s.rack.fz);
    const board = new THREE.Mesh(box(1.5, 1.15, 0.04), wood); board.position.set(0, 1.3, -0.28); rk.add(board);
    const rail = new THREE.Mesh(box(1.56, 0.06, 0.07), woodD); rail.position.set(0, 1.9, -0.27); rk.add(rail);
    for (let i = 0; i < 6; i++) {
      const col = i % 2, row = (i / 2) | 0;
      for (const dx of [-0.2, 0.2]) {
        const peg = new THREE.Mesh(box(0.025, 0.025, 0.12), steel);
        peg.position.set(-0.36 + col * 0.72 + dx, 1.5 - row * 0.34, -0.2); rk.add(peg);
      }
    }
    const pegs = new THREE.Group(); pegs.position.set(0, 0, -0.26); rk.add(pegs);
    grp.add(rk);
    // the wardrobe: two doors, a plinth, a rail of hangers showing at the top.
    // (A house with a floor plan has its own in the main bedroom, the
    // fit-out's, solid already: `drawn`. This one is a flat's.)
    if (!s.wardrobe.drawn) {
      const wd = new THREE.Group();
      wd.position.set(s.wardrobe.x + s.wardrobe.fx * 0.02, yW, s.wardrobe.z + s.wardrobe.fz * 0.02);
      wd.rotation.y = Math.atan2(-s.wardrobe.fx, -s.wardrobe.fz);
      const carc = new THREE.Mesh(box(1.1, 2.0, 0.55), woodD); carc.position.set(0, 1.03, -0.02); carc.castShadow = true; wd.add(carc);
      for (const sx of [-1, 1]) {
        const door = new THREE.Mesh(box(0.52, 1.86, 0.03), wood); door.position.set(sx * 0.27, 1.05, 0.27); wd.add(door);
        const knob = new THREE.Mesh(box(0.025, 0.12, 0.03), brass); knob.position.set(sx * 0.05, 1.05, 0.295); wd.add(knob);
      }
      const plinth = new THREE.Mesh(box(1.14, 0.06, 0.58), steel); plinth.position.set(0, 0.03, -0.02); wd.add(plinth);
      grp.add(wd);
      solid(s.wardrobe, 1.12, 0, 0.6, yW, yW + 2.04);
    }
    A.root.add(grp);
    vis = { lot: lot, grp: grp, rack: pegs, sig: null, cols: cols, spots: s };
    fillRack(lot);
  }
  function dropVis() {
    if (vis && vis.grp && vis.grp.parent) vis.grp.parent.remove(vis.grp);
    if (vis && vis.cols) for (const c of vis.cols) {
      if (CBZ.colliderRemove) { try { CBZ.colliderRemove(c); } catch (e) {} }
      else if (CBZ.colliders) { const i = CBZ.colliders.indexOf(c); if (i >= 0) { CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    }
    vis = null;
  }

  // ---- what you do ----
  function gunsOn() { return (CBZ.weaponInventory || []).filter(function (id) { return id && id !== "fists" && id !== "fist" && id !== "hands"; }); }
  function gunName(id) {
    try { const W = CBZ.WEAPONS || CBZ.weaponData; const w = W && W[id]; if (w && w.name) return w.name; } catch (e) {}
    return String(id || "gun").replace(/^\w/, function (c) { return c.toUpperCase(); });
  }
  function heldGun() { const id = CBZ.currentWeaponId; return id && gunsOn().indexOf(id) >= 0 && !g.cityHolstered ? id : (gunsOn()[0] || null); }
  function rackPut(lot) {
    const id = heldGun(), S = stashOf(lot);
    if (!id || !CBZ.lockWeapon || S.guns.length >= 6) return false;
    if (!CBZ.lockWeapon(id)) return false;
    S.guns.push(id);
    sfx("pickup"); fillRack(lot); commit();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  function rackTakeAt(lot, i) {
    const S = stashOf(lot);
    if (!S.guns[i] || !CBZ.unlockWeapon) return false;
    const id = S.guns.splice(i, 1)[0];
    CBZ.unlockWeapon(id, { select: true });
    sfx("pickup"); fillRack(lot); commit();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  // by hand, at the safe itself (city/roomsafe.js); with nobody standing at it, the books
  const homeSafe = function (lot) { return CBZ.cashStore && CBZ.cashStore.homeSafe ? CBZ.cashStore.homeSafe(lot) : null; };
  function cashIn(lot) {
    const n = Math.floor(g.cash || 0), S = homeSafe(lot);
    if (n >= 1 && S && S.put(n)) return true;
    if (n < 1 || !(CBZ.city && CBZ.city.spend && CBZ.city.spend(n))) return false;
    stashOf(lot).cash += n; delete stashOf(lot).hit; sfx("coin"); commit();
    return true;
  }
  function cashOut(lot) {
    const S = stashOf(lot), n = Math.floor(S.cash || 0), K = homeSafe(lot);
    if (n < 1) return false;
    if (K && K.take()) return true;
    S.cash = 0;
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); else g.cash = (g.cash || 0) + n;
    sfx("coin"); commit();
    return true;
  }
  const hitWords = function (H) { return (H.cash > 0 ? money(H.cash) : "") + (H.cash > 0 && H.guns.length ? " and " : "") + (H.guns.length ? "the " + H.guns.join(", the ") : ""); };
  function lookAt(lot) {
    const S = stashOf(lot), H = S.hit; if (!H) return; delete S.hit; sfx("empty"); commit();
    const w = H.saw ? (CBZ.cityPeds || []).filter(function (p) { return p && !p.dead && p.name === H.by && p.pos; })[0] : null;
    if (w && CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(w.pos.x, w.pos.z, w.name); } catch (e) {} }
  }
  // what hangs in the wardrobe: what you own (and your gang's colours, when you have a gang)
  function wardrobeIds() {
    const own = g.cityOutfitsOwned || (g.cityOutfitsOwned = { street: true });
    // what you take off hangs in the wardrobe: the clothes on your back are yours
    if (g.cityOutfitId && g.cityOutfitId.indexOf("gang:") !== 0 && !own[g.cityOutfitId]) own[g.cityOutfitId] = true;
    const ids = Object.keys(own).filter(function (k) { return own[k]; });
    if (ids.indexOf("street") < 0) ids.unshift("street");
    if (g.playerGang && g.playerGang.founded && ids.indexOf("gang:player") < 0) ids.push("gang:player");
    return ids;
  }
  function wardrobeWear(id) {
    if (!CBZ.cityWearOutfit) return false;
    let ok = false; try { ok = CBZ.cityWearOutfit(id, { silent: true }); } catch (e) { ok = false; }
    if (ok) sfx("pickup");
    return ok;
  }
  function wardrobeHas() {
    const own = g.cityOutfitsOwned || {};
    let n = 0; for (const k in own) if (own[k]) n++;
    if (!own.street) n++;
    if (g.cityOutfitId && g.cityOutfitId.indexOf("gang:") !== 0 && !own[g.cityOutfitId]) n++;
    if (g.playerGang && g.playerGang.founded && !own["gang:player"]) n++;
    return n >= 2;
  }
  function commit() { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }

  /* ============================================================
     5. THE NIGHT. city/propuse.js lies you down and skips to morning; in a
        bed you own it calls this. Full health, fed, rested, wounds dressed,
        the heat bled off you while you were off the street, and this is the
        house you wake up in from now on.
     ============================================================ */
  CBZ.cityHomeSlept = function (lot) {
    const P = CBZ.player; if (!P || !lot) return false;
    const stars = g.wanted | 0;
    P.hp = P.maxHp || 100;
    P.stamina = P.maxStamina || 100;
    g.hunger = 100; g.tired = 0;
    if (CBZ.cityHealWounds) { try { CBZ.cityHealWounds(); } catch (e) {} }
    if (CBZ.city && CBZ.city.addHeat && (g.heat || 0) > 0) {
      const before = g.heat || 0;
      const sh = (CBZ.CITY && CBZ.CITY.starHeat) || [];
      const cut = stars <= 2 ? before : Math.max(before - (sh[Math.max(0, stars - 2)] || 0), before * 0.45);
      CBZ.city.addHeat(-cut);
    }
    const z = Z();
    if (homeOf(lot) && (!g.cityHome || g.cityHome.lot !== lot) && z && z.setHomeByLot && owns(lot)) z.setHomeByLot(lot);
    const d = lot.building && lot.building.door;
    if (d) g.citySpawnPoint = { x: d.x, z: d.z };
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    commit();
    return true;
  };

  /* ============================================================
     6. THE CAR IN THE DRIVE. A car you own, left standing on the driveway of
        a house you own, belongs there: g.cityGarage carries it (model, paint,
        every mod, and which house) and it is put back on the drive when you
        come home to an empty one, today or after a reload. Drive it off and
        the record goes with it.
     ============================================================ */
  // where a car stands at this house: the lot's own driveway
  function standOf(lot) {
    const b = lot && lot.building; if (!b) return null;
    if (b.garage && isFinite(b.garage.x)) return { x: b.garage.x, z: b.garage.z, heading: b.garage.heading || 0 };
    const f = front(lot);
    if (!f || !isFinite(b.driveAt)) return null;
    // the drive's centre along the street (city/house_yard.js plan), 4 m out
    // from the garage wing's face, nose to the garage
    const lat = (lot.cx + f.tx * b.driveAt - f.x) * f.tx + (lot.cz + f.tz * b.driveAt - f.z) * f.tz;
    return { x: f.x + f.tx * lat + f.ox * 4.2, z: f.z + f.tz * lat + f.oz * 4.2, heading: Math.atan2(-f.ox, -f.oz) };
  }
  function carCap(lot) {
    const h = homeOf(lot); if (!standOf(lot)) return 0;
    const gs = lot.building.garage && lot.building.garage.stands;
    return gs && gs.length ? Math.min(lot.building.garage.bays || 2, gs.length) : Math.max(1, Math.min(2, (h && h.garage) | 0));
  }
  function standN(lot, n) {
    // a lot that says where each of its cars stands (city/house_yard.js: side
    // by side before a double garage, nose to tail on a single drive)
    const gs = lot && lot.building && lot.building.garage && lot.building.garage.stands;
    if (gs && gs[n] && isFinite(gs[n].x)) return { x: gs[n].x, z: gs[n].z, heading: gs[n].heading || 0 };
    const s = standOf(lot); if (!s || !n) return s;
    // the second car stands behind the first, toward the street
    return { x: s.x - Math.sin(s.heading) * 5.6 * n, z: s.z - Math.cos(s.heading) * 5.6 * n, heading: s.heading };
  }
  const live = new Map();                    // garage record -> the car in the world
  function garage() { return g.cityGarage || (g.cityGarage = []); }
  // On the waterfront a tied boat can be inside the driveway capture radius.
  // Keep both the live hull and old garage entries out of road parking.
  function marineRecord(r) {
    return r.marine || r.berthId || (r.name && CBZ.cityBerth?.isMarine?.(r.name));
  }
  function carsOf(lot) { const k = lotKey(lot); return garage().filter(function (r) { return r && typeof r === "object" && r.lot === k && !marineRecord(r); }); }
  function recOfCar(car) { for (const [r, c] of live) if (c === car) return r; return null; }
  function carGone(car) { return !car || car.dead || !CBZ.cityCars || CBZ.cityCars.indexOf(car) < 0; }
  /* The wager is between the two people at the wheels. Equal cash goes out of
     BOTH pockets on acceptance. A pink slip always refers to a specific body,
     never "a car of this model" (the garage can hold several). */
  let bet = null, handover = null, serial = 0;
  function streetValue(c) {
    if (!c?.model || !c.pos || c.dead || c._scrapped || c._exploded || c._husk || c._wrecked || c._onFire ||
        c._flooded || c._heldBy || c._onLift || c._custodyUnit || c.police || c._emg || c._emergency || c._patrolCar || c._cruiser || c._military || c._raceCar || c._driveby ||
        c._naval || c._yoursErrand || c._netNid || c._netOwned || c.airClass || c._streetHandover || c._carBomb ||
        c.engineHp != null && c.engineHp <= 0 || !Number.isFinite(c.pos.x + c.pos.z) ||
        !CBZ.cityCars?.includes(c)) return 0;
    const model = CBZ.cityEcon?.CARS?.find(m => m.name === c.model.name);
    if (!model || model.livery || model.body === "boat" || c.model.body !== model.body) return 0;
    const condition = CBZ.cityVehicleCondition?.(c)?.pct ?? 1;
    return condition > .35 ? Math.round(model.value * condition) : 0;
  }
  function streetQuote(a, b, driver) {
    const none = {cash:0, pink:false};
    if (!inCity() || CBZ.net?.guest?.() || bet || handover || !a || !b || a === b || !CBZ.player?.driving || CBZ.player._vehicle !== a ||
        !a.player || CBZ.cityPaxAboard?.(a) || !b.ai || b.player || b.owned || b.stolen || b._drvOut ||
        b._showroomRec || b._propParked || b._lockupRec || b.occ?.jacked || b.npcWanted > 0 ||
        !driver || driver !== b.npcDriver || driver.dead || driver.child || driver.hostage || driver.restraint ||
        driver.ko > 0 || driver.kind === "cop" || driver._gone || driver._occCar && driver._occCar !== b) return none;
    const av = streetValue(a), bv = streetValue(b), low = Math.min(av,bv);
    if (!(low > 0)) return none;
    // No bank overdraft, no made-up sponsor money. Leave the driver some
    // pocket cash. Round down so the offered number is always payable.
    const limit = Math.min(g.cash, driver.cash * .7, Math.max(25, low * .025), 5000);
    const step = limit >= 1000 ? 100 : limit >= 100 ? 25 : 5;
    const cash = Number.isFinite(limit) && limit >= 5 ? Math.floor(limit / step) * step : 0;
    const pink = !!(a.owned && !a.stolen && !a.hot && !a._lockupRec?.hot &&
      (!a._showroomRec || a._showroomBought) &&
      !b.hot && !b._streetOwner && Math.max(av,bv) <= low * 3);
    return {cash, pink};
  }
  function streetOpen(a, b, driver, kind, quotedAmount) {
    const q = streetQuote(a,b,driver);
    if (kind === "pink" ? !q.pink : kind !== "cash" || !q.cash || quotedAmount !== q.cash) return null;
    const cash = kind === "cash" ? q.cash : 0;
    const ticket = Object.freeze({kind, cash, playerCar:a, rivalCar:b, driver});
    const world = CBZ.cityWorldEnsure();
    bet = {ticket, world, aModel:a.model, bModel:b.model};
    if (cash) {
      driver.cash -= cash;
      if (!CBZ.city.spend(cash)) { driver.cash += cash; bet = null; return null; }
    }
    return ticket;
  }
  function forgetTitle(rec) {
    const gar = garage(), i = gar.indexOf(rec);
    if (i >= 0) gar.splice(i,1);
    const body = live.get(rec);
    if (body && rec.streetId) body._streetTitle = null;
    live.delete(rec);
  }
  function streetSnapshot(r,c) {
    if (!c?.pos || !Number.isFinite(c.pos.x + c.pos.z)) return;
    r.street = {x:c.pos.x, y:c.pos.y || 0, z:c.pos.z, heading:c.heading || 0};
    r.color = c.color;
    if (c.mods) { try { r.mods = JSON.parse(JSON.stringify(c.mods)); } catch (e) {} }
    else delete r.mods;
    if (CBZ.carWreck && !c._shed) CBZ.carWreck.keep(c,r);
  }
  // A repeated network adoption may replace the records while leaving
  // their physical cars in the arena. Reconnect by title, never by model.
  function rebindStreetTitles(records) {
    for (const r of live.keys()) if (r.street) live.delete(r);
    for (const r of records || []) if (r?.streetId && r.street) {
      const c = CBZ.cityCars?.find(c => c._streetTitle === r.streetId);
      if (c) live.set(r,c);
    }
  }
  function recordStreetTitles() {
    for (const [r,c] of live) if (r.street) {
      // A sale, a total loss or a move into a lockup retires the curb title.
      if (c.dead || c._scrapped || !c.owned || c._lockupRec) forgetTitle(r);
      else if (carGone(c)) { if (c.nid) forgetTitle(r); else live.delete(r); }
      else streetSnapshot(r,c);
    }
  }
  function restoreStreetTitles(P) {
    for (const r of garage()) {
      const s = r?.street;
      if (!s || live.has(r) || !CBZ.citySpawnOwnedCar || !Number.isFinite(s.x + s.z) ||
          Math.hypot(P.pos.x-s.x, P.pos.z-s.z) > 145) continue;
      const model = CBZ.cityEcon?.CARS?.find(m=>m.name === r.name);
      if (!model || CBZ.cityCars.some(c => !c.dead && c.pos &&
          (model.single && c.model?.name === r.name || Math.hypot(c.pos.x-s.x,c.pos.z-s.z)<3))) continue;
      const c = CBZ.citySpawnOwnedCar(s.x, s.z, r.name);
      if (!c) continue;
      c.pos.y = s.y || 0; c.heading = s.heading || 0;
      c.group.rotation.y = c.heading;
      if (r.color != null) CBZ.cityRecolorCar?.(c,r.color);
      CBZ.cityRestoreCarMods?.(c,r);
      if (r.wreck) CBZ.carWreck?.put(c,r.wreck);
      c._streetTitle = r.streetId;
      live.set(r,c);
    }
  }
  function finishHandover() {
    if (!handover) return;
    const {car:c, won} = handover, P = CBZ.player;
    const gone = carGone(c);
    // The two driving models brake in their regular physics step. No forced
    // exit while airborne, sliding or at speed, even if the player holds gas.
    if (!gone && (c.player || c.ai) && (c._offGround || Math.abs(c.v) > .6 || Math.hypot(c.vx||0,c.vz||0) > .8)) return;
    handover = null;
    c._streetHandover = false;
    if (gone) { commit(); return; }
    if (won) {
      for (const p of CBZ.carOccupantsReal(c)) CBZ.carOccupantStepOut(c,p,{state:"walk", stumble:false, leaveOpen:false});
      if (c.npcDriver) CBZ.cityNpcLeaveCar(c);
      c.ai = false; c.road = null; c._routeDrive = null; c.turning = false; c.reckless = false;
      c.v = c.vx = c.vz = 0; c._playerLeft = true;
      const map = CBZ.fullMap;
      if (map?.setWaypoint && !map.waypoint?.("city") && !map.picking?.() && !map.launcherContext?.())
        map.setWaypoint(c.pos.x, c.pos.z, c.model.name, {exact:true});
    } else if (P?._vehicle === c && c.player) CBZ.cityExitVehicle();
    commit();
  }
  function streetSettle(ticket,result) {
    if (!bet || bet.ticket !== ticket || !["win","loss","void"].includes(result)) return null;
    const held = bet;
    bet = null; // consume before any wallet, animation, save or UI callbacks
    if (held.world !== g.cityWorld) return null;
    const {playerCar:a,rivalCar:b,driver,kind,cash} = ticket;
    const invalid = CBZ.net?.guest?.() || a._netOwned || a._netNid || b._netOwned || b._netNid || b.model !== held.bModel || a.model !== held.aModel || b.owned || b.stolen ||
      b.player || carGone(b) || driver.dead || driver._gone || b.npcDriver !== driver;
    if (invalid || (result === "win" && (carGone(a) || !a.player || CBZ.player._vehicle !== a ||
        kind === "pink" && (a.stolen || !a.owned || b._onFire || b._husk || b._scrapped)))) result = "void";
    let car = null;
    if (cash) {
      if (result !== "win" && !driver._gone) driver.cash += result === "loss" ? 2 * cash : cash;
      if (result !== "loss") CBZ.city.addCash(result === "win" ? 2 * cash : cash);
    } else if (result !== "void") {
      const won = result === "win";
      car = won ? b : a;
      if (won) {
        car.owned = true; car.stolen = false;
        car._streetTitle = Date.now().toString(36) + "." + (++serial).toString(36);
        const r = {name:car.model.name, streetId:car._streetTitle};
        car._wreckSig = null;
        streetSnapshot(r,car);
        garage().push(r); live.set(r,car);
      } else {
        const r = recOfCar(car);
        if (r) forgetTitle(r);
        car.owned = false; car.stolen = false; car._persist = false;
        car._streetOwner = driver.name || true;
        if (car._lockupRec) CBZ.cityStorage?.release?.(car._lockupRec);
      }
      handover = {car,won}; car._streetHandover = true;
      finishHandover();
    }
    if (!car || handover) commit();
    return {result, kind, cash:result === "win" ? cash : result === "loss" && cash ? -cash : 0, car};
  }
  // A reload cannot restart the live race. The saved cash is the spendable
  // balance, with just this character's stake alongside it until settlement.
  function resumeStakes(w) {
    if (bet) {
      const {driver, rivalCar, cash} = bet.ticket;
      if (cash && !driver._gone && rivalCar.npcDriver === driver) driver.cash += cash;
      bet = null;
    }
    if (handover) { handover.car._streetHandover = false; handover = null; }
    if (Number.isSafeInteger(w.streetEscrow) && w.streetEscrow > 0 && w.streetEscrow <= 5000)
      w.cash = (w.cash || 0) + w.streetEscrow;
    delete w.streetEscrow;
    rebindStreetTitles(w.cityGarage);
  }
  CBZ.streetStakes = {
    quote:streetQuote, open:streetOpen, settle:streetSettle, resume:resumeStakes,
    escrow:w => bet?.world === w ? bet.ticket.cash : 0,
  };

  function driveTick() {
    const P = CBZ.player; if (!P || !P.pos || !CBZ.cityCars) return;
    const gar = garage();
    restoreStreetTitles(P);
    // an old save's garage held bare cars with no house: they are at home
    if (g.cityHome && g.cityHome.lot && carCap(g.cityHome.lot)) {
      const hk = lotKey(g.cityHome.lot);
      for (let i = 0; i < gar.length; i++) {
        let r = gar[i];
        if (typeof r === "string") r = gar[i] = { name: r };
        if (r && !r.street && !r.lot && !r.key && !marineRecord(r) && carsOf(g.cityHome.lot).length < carCap(g.cityHome.lot)) r.lot = hk;
      }
    }
    for (const h of ownedHomes()) {
      const lot = h.lot, cap = lot ? carCap(lot) : 0;
      if (!cap) continue;
      const st = standOf(lot);
      const dP = Math.hypot(st.x - P.pos.x, st.z - P.pos.z);
      if (dP > 170) continue;
      const recs = carsOf(lot);
      // a car that was here and is being driven away is no longer here
      for (const r of recs) {
        const c = live.get(r);
        if (!c) continue;
        if (carGone(c)) { live.delete(r); continue; }                 // the world dropped it: it comes back
        if (Math.hypot(c.pos.x - st.x, c.pos.z - st.z) > 22) {         // you took it
          live.delete(r); const i = gar.indexOf(r); if (i >= 0) gar.splice(i, 1); commit();
        } else if (CBZ.carWreck && CBZ.carWreck.keep(c, r)) commit();         // shot at on the drive, or mended there: it is kept as it is
      }
      // a car you own, left standing on the drive, stays
      if (carsOf(lot).length < cap) {
        for (const c of CBZ.cityCars) {
          if (!c || c.dead || !(c.owned || c.stolen) || c.ai || !c.pos || c === P._vehicle || c.airClass || c._streetHandover) continue;
          const title = recOfCar(c); if (title && !title.street) continue;
          if (Math.abs(c.v || 0) > 0.4) continue;
          if (Math.hypot(c.pos.x - st.x, c.pos.z - st.z) > 7.5) continue;
          if (c._boatKey || c._berthId || CBZ.isMarineHull?.(c)) continue;
          if (title) forgetTitle(title);
          const rec = { name: c.model ? c.model.name : "Sedan", lot: lotKey(lot) };
          if (c.color != null) rec.color = c.color;
          if (c.mods) { try { rec.mods = JSON.parse(JSON.stringify(c.mods)); } catch (e) {} }
          if (CBZ.carWreck) { c._wreckSig = null; CBZ.carWreck.keep(c, rec); }
          gar.push(rec); live.set(rec, c); commit();
          if (carsOf(lot).length >= cap) break;
        }
      }
      // the drive is empty and the house has a car: it is on the drive
      if (dP < 140) {
        const now = carsOf(lot);
        for (let n = 0; n < now.length; n++) {
          const r = now[n];
          if (live.get(r) || !CBZ.citySpawnOwnedCar) continue;
          const sp = standN(lot, n);
          let blocked = false;
          for (const c of CBZ.cityCars) if (c && !c.dead && c.pos && Math.hypot(c.pos.x - sp.x, c.pos.z - sp.z) < 3.2) { blocked = true; break; }
          if (blocked) continue;
          // put out where nobody is looking: a car does not appear on a drive you are watching
          if (CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(sp.x, sp.z, { minDistance: 18 })) continue;
          let car = null;
          try { car = CBZ.citySpawnOwnedCar(sp.x, sp.z, r.name); } catch (e) { car = null; }
          if (!car) continue;
          car.heading = sp.heading; car.v = 0; car.ai = false;
          if (car.pos) { car.pos.x = sp.x; car.pos.z = sp.z; }
          if (car.group) { car.group.position.x = sp.x; car.group.position.z = sp.z; car.group.rotation.y = sp.heading; }
          if (CBZ.cityRestoreCarMods) { try { CBZ.cityRestoreCarMods(car, r); } catch (e) {} }
          if (r.wreck && CBZ.carWreck) CBZ.carWreck.put(car, r.wreck);                // (a night in the garage mends nothing)
          live.set(r, car);
        }
      }
    }
  }

  /* ============================================================
     7. THE VERBS (city/interactions.js), wired once the registry is up.
     ============================================================ */
  let wired = false;
  function wire() {
    const I = CBZ.interactions;
    if (wired || !I || !I.registerZone || !I.register) return;
    wired = true;
    // what is said prints as written, and what leads on hangs its own words (city/interactions.js `next`)
    const kept = function (raw) { return function (t, c) { const s0 = typeof raw === "function" ? raw(t, c) : raw; const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s0); return s0; }; };
    const w = function (id, label, fn, nx) { return { id: id, label: kept(label), fn: fn, next: nx, say: true }; };
    // one target object per thing: the card's hysteresis compares identity
    const tgt = { safe: { pos: { x: 0, y: 0.6, z: 0 } }, rack: { pos: { x: 0, y: 1.4, z: 0 } }, wardrobe: { pos: { x: 0, y: 1.2, z: 0 } } };
    const finder = function (what, reach) {
      return function (px, pz, ctx) {
        const lot = homeNear(px, pz, 3); if (!lot) return null;
        const s = spots(lot); if (!s) return null;
        const p = s[what];
        if (Math.hypot(p.x - px, p.z - pz) > reach) return null;
        // on the floor it stands on (the study's safe is not the bedroom's above it)
        const y = spotY(p), py = ctx && ctx.pos ? ctx.pos.y : (CBZ.player && CBZ.player.pos ? CBZ.player.pos.y : y);
        if (py < y - 1.0 || py > y + 1.9) return null;
        const t = tgt[what]; t.x = t.pos.x = p.x; t.z = t.pos.z = p.z; t.lot = lot;
        if (what === "wardrobe" && !t._iopts && CBZ.hiding) t._iopts = [CBZ.hiding.option];
        t.pos.y = y + (what === "safe" ? 0.6 : 1.3);
        return t;
      };
    };
    const bags = function (t) {
      const CS = CBZ.cashStore;
      if (!CS) return null;
      const h = (CS.homeForLot && t.lot) ? CS.homeForLot(t.lot) : (CS.homeAt ? CS.homeAt(t.x, t.z, t.pos && t.pos.y != null ? t.pos.y - 0.6 : null) : null);
      if (!h) return null;
      const st = CS.homeStored(h.id);
      const car = CS.homeCarBags ? CS.homeCarBags(h) : { count: 0, value: 0 };
      const net = st.value - Math.round((st.stained || 0) * (CS.STAINED_FEE || 0.3));
      return { h: h, st: st, car: car, net: net };
    };
    // three words at the most, always; one leads to the next, and no word that only says "the rest"
    const own = function (id, prio, label, canShow, run, nx, slot) {
      const o = { id: id, prio: prio, campaignSafe: true, say: true, label: kept(label), canShow: canShow, onSelect: run || function () {} };
      if (nx) o.next = nx; if (slot) o.slot = slot; return o;
    };
    const room = function (t) { const b = bags(t); return !!(b && b.st.bags < b.st.cap); };
    // the safe: Look (when it was forced) / Unload car (only with the car there and something in it) / Open -> Put in / Take out / Bag -> Deposit / Cash out / Take a bag
    const bagSet = function (t) {
      const b = bags(t); if (!b || b.st.bags <= 0) return [];
      const L = [];
      if (b.net > 0) { L.push(w("home-safe-bank", "Deposit " + money(b.net), function () { CBZ.cashStore.homeBank(b.h); })); L.push(w("home-safe-cashout", "Cash out " + money(b.net), function () { CBZ.cashStore.homeCashOut(b.h); })); }
      L.push(w("home-safe-bag", "Take a bag", function () { CBZ.cashStore.homePull(b.h); }));
      return L;
    };
    const openSet = function (t) {
      const L = [], K = homeSafe(t.lot); if (K && K.busy()) return L;
      if (Math.floor(g.cash || 0) >= 1) L.push(w("home-safe-in", "Put in " + money(Math.floor(g.cash || 0)), function () { cashIn(t.lot); }));
      if (stashOf(t.lot).cash >= 1) L.push(w("home-safe-out", "Take out " + money(stashOf(t.lot).cash), function () { cashOut(t.lot); }));
      const b = bags(t); if (b && b.st.bags > 0) L.push(w("home-safe-bags", "Bag", null, function () { return bagSet(t); }));
      return L;
    };
    I.registerZone({
      id: "home-safe", thumb: true, kind: "homesafe", radius: 2.4, prio: 9, driving: false, find: finder("safe", 2.4),
      options: [
        own("home-safe-look", 15, "Look", function (t) { return !!stashOf(t.lot).hit; }, function (t) { lookAt(t.lot); }, null, "e"),
        own("home-safe-unload-car", 14, function (t) { const b = bags(t); return "Unload car " + (b ? money(b.car.value) : ""); },
          function (t) { const b = bags(t); return !!(b && b.car.count > 0 && b.st.bags < b.st.cap); }, function (t) { const b = bags(t); if (b) CBZ.cashStore.unloadHomeCar(b.h); }, null, "e"),
        own("home-safe-open", 5, "Open", function (t) { return openSet(t).length > 0; }, null, openSet, "e"),
      ],
    });
    // the gun rack: Put up (the gun in your hands) / Take (the one gun, or the guns that hang there, the last three)
    const rackSet = function (t) {
      const G = stashOf(t.lot).guns, L = [];
      for (let i = G.length - 1; i >= 0 && L.length < 3; i--) (function (i) { L.push(w("home-rack-take-" + i, "Take the " + gunName(G[i]), function () { rackTakeAt(t.lot, i); }, function () { return stashOf(t.lot).guns.length > 1 ? rackSet(t) : []; })); })(i);
      return L;
    };
    I.registerZone({
      id: "home-rack", thumb: "armed", kind: "homerack", radius: 2.2, prio: 9, driving: false, find: finder("rack", 2.2),
      options: [
        own("home-rack-put", 5, function () { return "Put up the " + gunName(heldGun()); }, function (t) { return !!heldGun() && stashOf(t.lot).guns.length < 6; }, function (t) { rackPut(t.lot); }, null, "e"),
        own("home-rack-take", 5, function (t) { const G = stashOf(t.lot).guns; return G.length === 1 ? "Take the " + gunName(G[0]) : "Take"; },
          function (t) { return stashOf(t.lot).guns.length > 0; }, function (t) { if (stashOf(t.lot).guns.length === 1) rackTakeAt(t.lot, 0); },
          function (t) { return stashOf(t.lot).guns.length > 1 ? rackSet(t) : []; }, "e"),
      ],
    });
    // the wardrobe: Change leads to what hangs there (three, the ones after what you wear)
    const fitsSet = function () {
      const cat = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : {}, ids = wardrobeIds(), cur = ids.indexOf(g.cityOutfitId || "street"), L = [];
      for (let k = 1; k < ids.length && L.length < 3; k++) (function (id) { L.push(w("home-wardrobe-" + id, (cat[id] && cat[id].name) || id, function () { wardrobeWear(id); })); })(ids[(cur + k + ids.length) % ids.length]);
      return L;
    };
    I.registerZone({
      id: "home-wardrobe", thumb: true, kind: "homewardrobe", radius: 2.2, prio: 9, driving: false, find: finder("wardrobe", 2.2),
      options: [
        own("home-wardrobe-change", 5, "Change", wardrobeHas, null, fitsSet, "e"),
      ],
    });
    if (I.describe) {
      I.describe("homesafe", function (t) {
        const c = stashOf(t.lot).cash, H = stashOf(t.lot).hit;
        const b = bags(t);
        const bits = [];
        if (H) bits.push("forced, " + hitWords(H) + " gone");
        if (b && b.st.bags > 0) bits.push(b.st.bags + "/" + b.st.cap + " bags (" + money(b.st.value) + ")");
        if (c >= 1) bits.push(money(c) + " cash");
        if (b && b.car.count > 0) bits.push(b.car.count + " in car outside");
        return { label: "Home Safe", note: bits.length ? bits.join(" · ") : "empty" };
      });
      I.describe("homerack", function (t) { const n = stashOf(t.lot).guns.length; return { label: "Gun rack", note: n ? n + (n === 1 ? " gun" : " guns") : "empty" }; });
      I.describe("homewardrobe", function () { return { label: "", note: "" }; });
    }

    // ---- the agent: ONE WORD LEADS TO THE NEXT (city/interactions.js `next`). Three words at the most, always.
    //   Homes -> See it / Dearer / Cheaper (the house is named in what he says) -> Buy / Finance / Rent once the key is in your hand
    //   My homes (only when you own one) -> which one (names, nearest first) -> Sell / Pay off / Pay half;  Sell -> Accept / Reject
    //   Businesses -> the same words (Show me puts it on the map: there is no key to a shop)
    //   Hangar when the penthouse is yours and the hangar is not
    const fin = function (l) { const z = Z(), fq = l && z && z.financeQuoteForLot ? z.financeQuoteForLot(l) : null; return fq && fq.approved !== false ? fq : null; };
    const rentOf = function (l) { const z = Z(); return l && z && z.rentEstimateForLot ? z.rentEstimateForLot(l) : null; };
    hangPitch = function (p) { if (I.then) I.then(p, pitchSet(p), {}); };
    // what stands on the agent's tongue about the house he named (and, once you hold its key, how you take it)
    function pitchSet(p) {
      const s = pitchOf(p), l = s && pitchLot(p); if (!s || !l) return [];
      if (hasKey(l) || s.shown === l) {
        const L = [w("home-buy", "Buy " + money(s.list[s.i].price), function (q) { if (buy(l, "cash", q)) q._pitch = null; })], f = fin(l), r = s.biz ? null : rentOf(l);
        if (f) L.push(w("home-finance", "Finance " + money(f.down) + " down", function (q) { if (buy(l, "finance", q)) q._pitch = null; }));
        if (r != null) L.push(w("home-rent", "Rent, " + money(r) + " a week", function (q) { if (buy(l, "rent", q)) q._pitch = null; }));
        return L;
      }
      const L = [w("home-see", s.biz ? "Show me" : "See it", function (q) {
        const d = l.building && l.building.door;
        if (s.biz) { s.shown = l; say(q, "It's on your map. They're open in the daytime, walk in like anybody."); }
        else if (!view(l, q)) return;
        if (d && CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(d.x, d.z, nameOf(l)); } catch (e) {} }
      }, pitchSet)];
      if (s.i < s.list.length - 1) L.push(w("home-dearer", "Dearer", function (q) { turn(q, 1); }, pitchSet));
      if (s.i > 0) L.push(w("home-cheaper", "Cheaper", function (q) { turn(q, -1); }, pitchSet));
      return L;
    }
    // your own places, nearest first: names, three at the most (with more than three, asking again names the next three)
    function ownNames(p) {
      const s = ownPitch(p); if (!s) return [];
      const P = CBZ.player && CBZ.player.pos, n = s.list.length, per = 3;
      const order = s.list.map(function (m, i) { return { m: m, i: i, d: P ? Math.hypot(m.lot.cx - P.x, m.lot.cz - P.z) : 0 }; }).sort(function (a, b) { return a.d - b.d; });
      const page = (s.page | 0) * per % Math.max(1, n), L = [];
      for (let k = 0; k < per && k < n; k++) {
        const e = order[(page + k) % n], addr = addressOf(e.m.lot), nm = nameOf(e.m.lot), plain = !nm || /^(house|apartments|the house)$/i.test(nm);
        L.push(w("own-pick" + e.i, plain ? (addr || nm) : nm, function (q) { const s2 = ownPitch(q); if (!s2) return; s2.i = e.i; s2.sure = null; s2.chosen = true; tellOwn(q); }, ownActs));
      }
      return L;
    }
    function ownActs(p) {
      const s = ownPitch(p), m = ownCur(p); if (!s || !m) return [];
      if (!s.chosen && s.list.length > 1) return ownNames(p);
      const L = [], have = (g.cash || 0) + (g.cityBank || 0);
      if (m.price != null) L.push(w("own-sell", "Sell " + money(m.price), function (q) { sellOwn(q); }, sellAsk));
      if (m.owe > 0 && have >= m.owe) L.push(w("own-payoff", "Pay off " + money(m.owe), function (q) { payOwn(q, 1); }, ownActs));
      if (m.owe > 0 && have >= Math.round(m.owe * 0.5)) L.push(w("own-payhalf", "Pay " + money(Math.round(m.owe * 0.5)), function (q) { payOwn(q, 0.5); }, ownActs));
      return L;
    }
    // (he has named the price: the offer stands alone)
    function sellAsk(p) {
      const s = ownPitch(p), m = ownCur(p); if (!s || !m || s.sure !== m.lot) return ownActs(p);
      return [w("own-accept", "Accept", function (q) { sellOwn(q); }, function (q) { const s2 = ownPitch(q); return s2 && s2.list.length > 1 ? (s2.chosen = false, ownNames(q)) : []; }),
              w("own-reject", "Reject", function (q) { const s2 = ownPitch(q); if (s2) s2.sure = null; say(q, "As you like."); }, ownActs)];
    }
    // the first words
    const agentIds = function (p) {
      if (!isAgent(p)) return [];
      const L = ["home-ask"];
      if (ownedList().length > 0) L.push("own-ask");
      L.push(g.cityOwnsPenthouse && !g.cityOwnsHangar ? "home-hangar" : "biz-ask");
      return L;
    };
    const A = function (id, prio, label, run, nx) {
      const o = { id: id, prio: prio, campaignSafe: true, forceYes: true, say: true, label: kept(label), canShow: function (p) { return agentIds(p).indexOf(id) >= 0; }, onSelect: run };
      if (nx) o.next = nx;
      I.register("ped:vendor", o);
    };
    A("home-ask", 74, "Homes", function (p) { const s = pitchOf(p); if (!s || s.biz) startPitch(p); else tell(p); }, pitchSet);
    A("biz-ask", 71, "Businesses", function (p) { const s = pitchOf(p); if (!s || !s.biz) startPitch(p, true); else tell(p); }, pitchSet);
    A("own-ask", 72, "My homes", function (p) { const s = ownPitch(p); if (s && !s.chosen && s.list.length > 3) { s.page = (s.page | 0) + 1; s.until = T + 90; } else startOwn(p); }, function (p) { return ownActs(p); });
    A("home-hangar", 70, function () { return "Buy hangar " + money(hangarPrice()); }, buyHangar);
    // ---- the bank's own counter takes a mortgage payment too ----
    const isBanker = function (p) {
      const v = p && !p.dead && p.vendor; const b = v && v.building;
      return !!(b && !v.demolished && (v.kind === "bank" || (b.shop && b.shop.kind === "bank")));
    };
    const owedMost = function () { let best = null; for (const m of ownedList()) if (m.owe > 0 && (!best || m.owe > best.owe)) best = m; return best; };
    const payBank = function (p, frac) {
      const m = owedMost(), z = Z(); if (!m || !z || !z.payMortgageByLot) return;
      const msg = z.payMortgageByLot(m.lot, frac);
      sfx("coin"); say(p, typeof msg === "string" && msg ? msg : "That's come off what you owe.");
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    };
    // ONE word at the bank's counter: what is owed on the house, and how much of it
    I.register("ped:vendor", { id: "bank-mortgage", prio: 40, campaignSafe: true, forceYes: true, say: true, label: kept("Mortgage"),
      canShow: function (p) { const m = isBanker(p) && owedMost(); return !!m && (g.cash || 0) + (g.cityBank || 0) >= Math.round(m.owe * 0.5); },
      onSelect: function () {},
      next: function () {
        const m = owedMost(); if (!m) return [];
        const have = (g.cash || 0) + (g.cityBank || 0), L = [];
        if (have >= m.owe) L.push(w("bank-mortgage-off", "Pay off " + money(m.owe), function (q) { payBank(q, 1); }));
        L.push(w("bank-mortgage-half", "Pay " + money(Math.round(m.owe * 0.5)), function (q) { payBank(q, 0.5); }));
        return L;
      } });
  }

  /* ---- WHAT YOU OWN, AT THE AGENT -------------------------------------------
     The same book, your pages: he tells you one of your properties (what he
     can get for it today, what the bank is owed on it) and sells it on your
     word, said twice. (It used to be the Sell row of a panel on the lot's
     address post.) */
  function ownedList() {
    const z = Z(); if (!z || !z.ownedLots) return [];
    const out = [];
    let L = []; try { L = z.ownedLots() || []; } catch (e) { L = []; }
    for (const lot of L) {
      if (!lot) continue;
      const mt = z.mortgageForLot ? z.mortgageForLot(lot) : null;
      out.push({ lot: lot, price: z.sellPriceForLot ? z.sellPriceForLot(lot) : null, owe: mt && mt.balance > 0 ? Math.round(mt.balance) : 0 });
    }
    return out;
  }
  function ownPitch(p) { const s = p && p._own; return s && T < s.until && s.list.length ? s : null; }
  function ownCur(p) { const s = ownPitch(p); return s ? s.list[Math.min(s.i, s.list.length - 1)] : null; }
  function tellOwn(p) {
    const s = ownPitch(p), m = ownCur(p); if (!s || !m) return;
    s.until = T + 90;
    const addr = addressOf(m.lot);
    say(p, nameOf(m.lot) + (addr ? ", " + addr : "") + ". " + (m.price != null ? "I can get you " + money(m.price) + " for it today." : "") +
      (m.owe > 0 ? " The bank is owed " + money(m.owe) + " on it." : ""), 5.5);
  }
  function startOwn(p) {
    const list = ownedList();
    if (!list.length) { say(p, "You don't own anything I can sell."); return; }
    p._pitch = null;
    p._own = { list: list, i: 0, until: T + 90, sure: null, chosen: list.length === 1, page: 0 };
    if (list.length === 1) tellOwn(p); else say(p, "You have " + list.length + " places with me. Which one?");
  }
  function sellOwn(p) {
    const s = ownPitch(p), m = ownCur(p), z = Z(); if (!s || !m || !z || !z.sellByLot) return;
    if (s.sure !== m.lot) { s.sure = m.lot; s.until = T + 30; say(p, "Sell " + nameOf(m.lot) + " for " + money(m.price) + "? Say the word and it's done."); return; }
    const lot = m.lot;
    let ok = false; try { ok = !!z.sellByLot(lot); } catch (e) { ok = false; }
    if (!ok) { say(p, (z.lastMessage && z.lastMessage()) || "I can't sell that one."); s.sure = null; return; }
    sfx("coin");
    if (isHouse(lot)) dropKey(lot);
    if (CBZ.cityPlots) { try { if (CBZ.cityPlots.sync) CBZ.cityPlots.sync(); if (CBZ.cityPlots.markSold) CBZ.cityPlots.markSold(lot); } catch (e) {} }
    say(p, pick(["Sold. The money's yours.", "Done. It's off your hands, the money's in."], lot.cx));
    s.list = ownedList(); s.i = 0; s.sure = null;
    if (!s.list.length) p._own = null;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    commit();
  }
  function payOwn(p, frac) {
    const m = ownCur(p), z = Z(); if (!m || !z || !z.payMortgageByLot) return;
    const msg = z.payMortgageByLot(m.lot, frac);
    sfx("coin");
    say(p, typeof msg === "string" && msg ? msg : "That's come off what you owe.");
    const s = ownPitch(p); if (s) { s.list = ownedList(); s.i = Math.min(s.i, Math.max(0, s.list.length - 1)); }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  /* ============================================================
     8. THE TICK
     ============================================================ */
  let slow = 0, lockT = 0;
  CBZ.onUpdate(40.8, function (dt) {
    if (!inCity()) { if (vis) dropVis(); return; }
    T += dt || 0;
    if (handover) finishHandover();
    wire();
    lockT -= dt || 0;
    if (lockT <= 0) { lockT = 0.7; lockTick(); }
    slow -= dt || 0;
    if (slow > 0) return;
    slow = 1;
    const P = CBZ.player;
    if (!P || !P.pos || g.state !== "playing") return;
    // the hall of the owned house you are at
    const lot = homeNear(P.pos.x, P.pos.z, 45);
    if (lot) {
      if (!vis || vis.lot !== lot || vis.grp.parent !== (arena() && arena().root) || vis.spots !== spots(lot)) buildVis(lot);
      else if (vis.sig !== stashOf(lot).guns.join(",")) fillRack(lot);
    } else if (vis) dropVis();
    driveTick();
  });

  // the property-empire economy tick (zillow owns the portfolio data): rent
  // in, tax and mortgage out, on the engine clock
  CBZ.onUpdate(38.4, function (dt) {
    if (g.mode !== "city") return;
    if (CBZ.cityZillowTick) CBZ.cityZillowTick(dt);
  });

  /* ============================================================
     9. THE SAVE SEAM (city/worldstate.js calls these three; unchanged
        names). The descriptor it stores now carries the safes and racks too.
     ============================================================ */
  CBZ.cityHomeSerialize = function () {
    recordStreetTitles();
    const out = {};
    if (g.cityHome && g.cityHome.lot) {
      const lot = g.cityHome.lot, door = lot.building && lot.building.door;
      out.tier = g.cityHome.tier; out.id = g.cityHome.id; out.name = g.cityHome.name;
      out.doorX = door ? door.x : null; out.doorZ = door ? door.z : null;
      out.home = true;
    }
    const S = g.cityHomeStash || {};
    const st = {};
    let any = false;
    for (const k in S) { const s = S[k]; if (s && ((s.cash | 0) > 0 || (s.guns && s.guns.length) || s.hit)) { st[k] = { cash: Math.round(s.cash || 0), guns: (s.guns || []).slice(0, 6) }; if (s.hit) st[k].hit = s.hit; any = true; } }
    if (any) out.stash = st;
    // what is on the door of each flat of yours (city/homedoor.js)
    const K = g.cityHomeLock || {}; for (const k in K) if (K[k] | 0) { (out.locks || (out.locks = {}))[k] = K[k] | 0; any = true; }
    // and who in the flats has met you (city/neighbours.js)
    const Q = g.cityNeighbours || {}; for (const k in Q) if (Q[k] && (Q[k].t || Q[k].gone || Q[k].left || Q[k].owes || Q[k].met)) { (out.met || (out.met = {}))[k] = Object.assign({}, Q[k]); any = true; }
    return (out.home || any) ? out : null;
  };
  CBZ.cityHomeRestore = function (desc) {
    if (!desc) return false;
    if (desc.stash && typeof desc.stash === "object") {
      g.cityHomeStash = {};
      for (const k in desc.stash) { const s = desc.stash[k] || {}; g.cityHomeStash[k] = { cash: Math.max(0, +s.cash || 0), guns: Array.isArray(s.guns) ? s.guns.slice(0, 6) : [] }; if (s.hit && Array.isArray(s.hit.guns)) g.cityHomeStash[k].hit = s.hit; }
    }
    g.cityHomeLock = desc.locks && typeof desc.locks === "object" ? Object.assign({}, desc.locks) : g.cityHomeLock || {};
    g.cityNeighbours = desc.met && typeof desc.met === "object" ? JSON.parse(JSON.stringify(desc.met)) : g.cityNeighbours || {};
    if (desc.home === false || (desc.home == null && desc.id == null && desc.tier == null)) return true;
    const A = arena(), pool = A ? houseLots(A) : null;
    if (!pool || !pool.length) { pendingHome = desc; return false; }
    let best = null, bestD = Infinity;
    for (const lot of pool) {
      const h = homeOf(lot);
      if (!h || (desc.id != null && h.id !== desc.id)) continue;
      const door = lot.building.door;
      const d = (door && desc.doorX != null) ? Math.hypot(door.x - desc.doorX, door.z - desc.doorZ) : 0;
      if (d < bestD) { bestD = d; best = lot; }
    }
    // (a metro suburb's house is a long way from any town lot: one that far
    // off is not the one the save means, it is not registered yet)
    if (best && desc.doorX != null && bestD > 30 && !(CBZ.metroHomes && CBZ.metroHomes.registered && CBZ.metroHomes.registered())) { pendingHome = desc; best = null; }
    if (!best) for (const lot of pool) { const h = homeOf(lot); if (h && h.tier === desc.tier && desc.doorX == null) { best = lot; break; } }
    if (!best) { pendingHome = desc; return false; }
    pendingHome = null;
    best.building.home.owned = true;
    g.cityHome = { lot: best, tier: desc.tier, id: desc.id, name: desc.name };
    g.citySpawnPoint = g.citySpawnPoint || { x: best.building.door.x, z: best.building.door.z };
    armPenthouse(best);
    return true;
  };
  // the house the save says you live in may be a metro suburb's, whose lot
  // exists once house_metro.js has put the suburb on the market: it asks again
  let pendingHome = null;
  CBZ.cityHomeRetry = function () { if (pendingHome) { const d = pendingHome; pendingHome = null; CBZ.cityHomeRestore(Object.assign({}, d, { stash: null })); } };
  CBZ.cityRealEstateReset = function () {
    if (bet) streetSettle(bet.ticket,"void");
    if (handover) handover.car._streetHandover = false;
    handover = null;
    g.cityHome = null; g.cityGarage = [];           // (where he wakes up is the save's: city/origins.js beginRun has just read it)
    g.cityOwnsPenthouse = false; g.cityOwnsHeli = false; g.cityOwnsHangar = false;
    g.cityHomeStash = {}; g.cityHomeLock = {}; g.cityNeighbours = {}; if (CBZ.cityNeighbours) CBZ.cityNeighbours.reset(); g.cityViewing = null;
    live.clear(); dropVis();
    const A = arena();
    if (A && A.homeLots) for (const l of A.homeLots) if (l.building && l.building.home) l.building.home.owned = false;
    // the metro suburbs' houses too, and they read the save again on their next tick
    const MH = CBZ.metroHomes;
    if (MH && MH.ownedLots) { for (const l of MH.ownedLots()) if (l.home) l.home.owned = false; if (MH.rehydrate) MH.rehydrate(); }
    // mode.js's reset() calls this AFTER the ledger was re-pointed at the
    // current character, so re-hydrate from it here (the one place guaranteed
    // to run after both the wipe above and the ledger swap)
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
    if (w) {
      g.cityGarage = Array.isArray(w.cityGarage) ? w.cityGarage.slice() : [];
      rebindStreetTitles(g.cityGarage);
      g.cityOwnsPenthouse = !!w.cityOwnsPenthouse;
      g.cityOwnsHeli = !!w.cityOwnsHeli;
      g.cityOwnsHangar = !!w.cityOwnsHangar;
      g.cityOwnsJet = !!w.cityOwnsJet;
      if (w.cityHome) CBZ.cityHomeRestore(w.cityHome);
    }
  };

  CBZ.cityHome = {
    isHouse: isHouse, hasKey: hasKey, lives: lives, view: view, buy: buy, sold: sold, moveOut: moveOut, all: ownedHomes, kickIn: kickIn,
    spot: function (lot, what) { return CBZ.cityHomeSpot(lot, what); },
    stash: function (lot) { return stashOf(lot); },
    stand: standOf,
    cars: function (lot) { return carsOf(lot).map(function (r) { return { name: r.name, here: !!live.get(r) }; }); },
    /* THE DRIVES, for a car brought home (city/assistant.js, the Carvana
       delivery): every house you own that has one, its free stands, and the
       cars standing on it (the record, and the body when it is out). */
    drives: function () {
      const out = [];
      for (const h of ownedHomes()) {
        const lot = h.lot, cap = lot ? carCap(lot) : 0;
        if (!cap) continue;
        const used = carsOf(lot).length, stands = [];
        for (let n = 0; n < cap; n++) stands.push(standN(lot, n));
        out.push({ lot: lot, key: lotKey(lot), cap: cap, used: used, free: Math.max(0, cap - used), stands: stands, name: (homeOf(lot) && homeOf(lot).name) || "home" });
      }
      return out;
    },
    driveCars: function () {
      const out = [];
      for (const h of ownedHomes()) {
        const lot = h.lot; if (!lot || !carCap(lot)) continue;
        for (const r of carsOf(lot)) {
          const c = live.get(r);
          out.push({ rec: r, car: c && !carGone(c) ? c : null, lot: lot, name: r.name, color: r.color, mods: r.mods, stand: standOf(lot) });
        }
      }
      return out;
    },
    // the car leaves the drive (driven off by somebody else): the record goes
    leaveDrive: function (rec) {
      const gar = garage(), i = gar.indexOf(rec);
      if (i < 0) return false;
      gar.splice(i, 1); live.delete(rec); commit();
      return true;
    },
    // a car that lives on this drive from now on (it is put out when you are near)
    keepOnDrive: function (lot, spec) {
      if (!lot || !spec || !spec.name || marineRecord(spec) || carsOf(lot).length >= carCap(lot)) return false;
      const rec = { name: spec.name, lot: lotKey(lot) };
      if (spec.color != null) rec.color = spec.color;
      if (spec.mods) rec.mods = spec.mods;
      garage().push(rec); commit();
      return true;
    },
    market: market,
    // what the agent would say about a house from where you stand (a read)
    describe: function (lot, from) { const z = Z(); return describe({ lot: lot, price: z.buyPriceForLot(lot) }, from || CBZ.player.pos); },
  };
})();
