/* ============================================================
   city/landlady.js: A ROOM BY THE WEEK, AND THE WOMAN WHO HAS THE KEYS.
   (Gang City, Frontier)

   Owner: "cool things at motels and apartments once sleeping is needed, because
   at night it is dark and you can get robbed."

   Everything a room of one's own is stood in the game already and nobody led
   there: the smallest home for 2,500 (city/zillow.js), the walk through it before
   he pays, the safe, the rack, the wardrobe (city/realestate.js), the bolt for its
   door (city/homedoor.js), the people next door (city/neighbours.js). Who slept
   for thirty dollars at the motel slept there for ever. This file is only the
   people between the two:

     THE CLERK    the third night he paid for, the man at the desk says what it
                  comes to, and who lets a room for the same money
     THE WALK     she stands at the street door with the key. He goes up and looks
                  round, comes down, takes it by the week, or buys it, or does not
     RENT DAY     the first week is paid on the step, and every seventh day she is at
                  the door for the next. Who keeps money in the bank and is not at
                  home has it drawn there. Tomorrow is an answer, once or twice
     TWO WEEKS    and she says which day she changes the lock. On that day it is
                  changed: the key does not fit, his things are inside, and she stands
                  on the step. Paid, he is back in. A week more, and somebody else has
                  it: his things are with her until he has settled up
     HER SON      if she is dead when the rent is due

   In Frontier it is the same: the nearest home to that motel which is to let, in
   Juniper or in whatever town he sleeps in.

   Saved with the life (w.weekly), the lease itself with the deeds (zillow.js).
   Two looks a second; one person at a time, and only near that door.

   API  CBZ.landlady
     night(clerk, lot, paid)   a night was paid for           (city/lodging.js)
     nameOf(lot)               who lets it, if he lives there by the week
     offer(lot, asked)         she waits for him there: { name, rent } | null   (asked: he wants it though he has a roof, city/phone.js)
     lets(lot)                 may he ring for her here now   (the sign in the yard: city/plots.js)
     state()                   for tools
   Flag: CONFIG.LANDLADY (?cfg_LANDLADY=0)
   LOAD: after city/firstpeople.js (its people), realestate.js, zillow.js, lodging.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.landlady) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.LANDLADY == null) CFG.LANDLADY = true;
  const safe = K.safe, money = K.money, hyp = K.hyp, Z = function () { const z = CBZ.cityZillow; return z && flat() ? withFlat(z) : z; }, H = function () { return CBZ.cityHome; }, E = function () { return CBZ.cityErrand; };
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], dayName = function (d) { return DAYS[((d % 7) + 7) % 7]; };       // (the paper's own: city/agency.js)
  const key = function (l) { return Math.round(l.cx) + "," + Math.round(l.cz); }, me = function () { return CBZ.player; };
  const PER = 7, NIGHTS = 3, FAR = 1600, DEAR = 1200, SHUT = 3;                 // days; paid nights before he says it; m; $ a week he would not be told of; weeks owed when the lock is changed

  function book() { const w = K.ledger(); return w && w.originPlayed ? w.weekly || (w.weekly = { n: 0, sum: 0 }) : null; }
  /* THE TENANT'S OWN ROOM. He has had it since the first minute, and in all his days nobody asked him for a cent: the parcels
     were for nothing. It is let by the week like the others, two hundred dollars, the first of it on the third day; only that
     she has less patience with somebody she does not know: a day after it was due she says when she changes the lock, and on
     the day after that she does. (No deed and no listing: the lease is in w.flat { paid, asked, wrote, shut, hi, first, gone }) */
  const FLAT = 200;
  function flat() { const w = K.ledger(); if (!w || !w.originPlayed || w.origin !== "tenant" || CBZ.frontier) return null; const F = w.flat || (w.flat = { paid: K.day() + 2 }); return F.gone != null ? null : F; }
  let FT = { A: null, at: -1e9, q: null };
  function flatAt() { const A = CBZ.city && CBZ.city.arena, T = (CBZ.now || 0) / 1000; if (FT.A !== A || T - FT.at > 4 || T < FT.at) { FT = { A: A, at: T, q: CBZ.cityTenantFlat ? safe(CBZ.cityTenantFlat, null) : null }; } return FT.q; }
  const flatLot = function () { const q = flat() && flatAt(); return q ? q.lot : null; };
  let ZW = null;
  function withFlat(z) {
    if (ZW && ZW.base === z) return ZW; const D = K.day, it = function () { return flat() || {}; };
    ZW = Object.assign(Object.create(z), { base: z,
      leases: function () { const l = flatLot(), L = z.leases ? z.leases() : []; return l ? [l].concat(L.filter(function (q) { return q !== l; })) : L; },
      leaseOf: function (lot) { const F = flat(); if (!F || !lot || lot !== flatLot()) return z.leaseOf ? z.leaseOf(lot) : null; return { id: "flat", flat: true, lot: lot, rent: FLAT, paid: F.paid, weeks: D() < F.paid ? 0 : Math.floor((D() - F.paid) / PER) + 1, shut: F.shut != null ? F.shut : null, L: F }; },
      payRent: function (id, bank) { if (id !== "flat") return z.payRent(id, bank); const F = it(), n = D() < F.paid ? 0 : Math.floor((D() - F.paid) / PER) + 1, due = n * FLAT; if (!n || (bank ? g.cityBank || 0 : funds()) < due) return 0; const c = bank ? 0 : Math.min(Math.floor(g.cash || 0), due); g.cash = (g.cash || 0) - c; g.cityBank = (g.cityBank || 0) - (due - c); F.paid += n * PER; F.first = F.first || 1; delete F.shut; delete F.asked; delete F.wrote; if (CBZ.sfx) CBZ.sfx("coin"); locks(); K.save(); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return due; },
      shutOut: function (id, on) { if (id !== "flat") return z.shutOut(id, on); const F = it(); if (on) F.shut = D(); else delete F.shut; locks(); K.save(); },
      endRent: function (id) { if (id !== "flat") return z.endRent(id); it().gone = D(); locks(); K.save(); },
      saveLeases: function () { K.save(); if (z.saveLeases) z.saveLeases(); } }); return ZW;
  }
  // his key and his door say the same as the book (the block's doors are hung anew whenever it is laid out again)
  function locks() {
    const w = K.ledger(), F = w && w.origin === "tenant" && w.flat, q = F && flatAt(); if (!q) return; const his = F.gone == null && F.shut == null, id = q.unit.id, KS = CBZ.cityKeys, L = CBZ.cityUnitDoors && CBZ.cityUnitDoors.on ? CBZ.cityUnitDoors.on(q.lot.building, q.unit.y != null ? q.unit.y : q.y, 1) : [];
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) L[i].playerTenant = his; if (KS) safe(function () { if (his && !KS.has(id)) KS.grant(id, (q.unit.label || "Apartment") + " Key"); if (!his && KS.has(id)) KS.take(id); }, 0);
  }
  let AT = { k: "", A: null, l: null };
  function lotAt(k) { const A = CBZ.city && CBZ.city.arena; if (!A) return null; if (AT.k === k && AT.A === A && AT.l && !AT.l.demolished) return AT.l; for (const L of [A.homeLots, A.lots]) for (const l of L || []) if (l && l.building && l.building.home && !l.demolished && key(l) === k) { AT = { k: k, A: A, l: l }; return l; } return null; }
  const roof = function () { const w = K.ledger(); return !!(g.cityHome || Z() && Z().leases && Z().leases().length || w && w.origin === "tenant" && !(w.flat && w.flat.gone != null)); };
  const funds = function () { return Math.floor(g.cash || 0) + Math.floor(g.cityBank || 0); };
  const rentOf = function (lot) { const L = Z().leaseOf(lot); return L ? L.rent : Z().rentEstimateForLot(lot); };
  const post = function (from, text) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "messages", from: from, text: text, priority: 2 }); }, 0); };

  /* ---- WHO LETS IT: one woman to a house, the same one every time; after her, her son */
  const NAMES = new Map();
  function who(lot) {
    const k = key(lot), B = book(), n = B && B.dead && B.dead[k] | 0, id = k + ":" + n; let q = NAMES.get(id); if (q) return q;
    const mint = function (s, sex) { return CBZ.cityMintName && CBZ.seedStream ? safe(function () { return CBZ.cityMintName(CBZ.seedStream("landlady:" + s), sex); }, "") : ""; };
    const full = mint(k, "f") || "Rosa Marek", last = full.split(" ").pop();
    q = n ? { name: (mint(id, "m") || "Peter").split(" ")[0] + " " + last, call: "Mr. " + last, g: "m", age: 33 + n, wears: "denim_jacket", son: true } : { name: full, call: "Mrs. " + last, g: "f", age: 63, wears: "blouse" };
    NAMES.set(id, q); return q;
  }

  /* ---- THE CLERK */
  let SAYS = [];                                                          // { t: seconds after the one before, p, line } | { t, fn }
  function choose(from) {
    const M = H() && H().market ? H().market() : []; let best = null, bs = 1e9;
    for (const m of M) {
      const l = m.lot, b = l.building, r = b && b.door ? Z().rentEstimateForLot(l) : null; if (r == null || r > DEAR) continue;
      const d = Math.hypot(l.cx - from.cx, l.cz - from.cz); if (d > FAR) continue;
      const s = r + d * 0.35 + (b.home.listed ? 0 : 150); if (s < bs) { bs = s; best = l; }          // (what is on the books stands empty)
    }
    return best;
  }
  const spell = function (n) { return n < 20 ? K.num(n).replace(/^./, function (c) { return c.toUpperCase(); }) : String(n); };
  const above = function (lot) { const b = lot.building; return b.home.floorY > 1 && !b._house; }, house = function (lot) { return !!(H() && H().isHouse(lot)) && !above(lot); };      // (Juniper's studio is over a flat of somebody's)
  function place(lot) { const r = Z().listingForLot(lot), b = lot.building, u = String(b.home.unitLabel || b._homeUnit && b._homeUnit.label || "").replace(/^Unit\s+/i, ""); return { at: String(r && r.address || b.name || "").replace(/,\s*$/, ""), up: above(lot) ? ((b.storeys | 0) > 2 ? "Top floor" : "Upstairs") + (u ? ", " + u : "") : "" }; }
  function pin(lot, label) { const d = lot.building.door, F = CBZ.fullMap; if (d && F && F.setWaypoint) safe(function () { F.setWaypoint(d.x, d.z, label); }, 0); }
  function offer(lot, asked) {
    const B = book(), r = lot && Z().rentEstimateForLot(lot); if (!B || r == null) return null;
    B.at = key(lot); B.no = -1; B.want = asked ? 1 : 0; vacate(lot); K.save(); return { name: who(lot).call, rent: r };
  }
  function vacate(lot) { const h = lot.building.home; if (h) h.vacant = true; }                                 // (nobody is brought to live in it: city/fitout_house.js)
  function night(v, lot, paid) {
    const B = book(); if (CFG.LANDLADY === false || !B || !lot) return; B.n = (B.n | 0) + 1; B.sum = (B.sum | 0) + (paid | 0); K.save();
    if (B.n < NIGHTS || (B.n - NIGHTS) % 3 || roof()) return; const l = B.at && lotAt(B.at) || choose(lot), o = l && offer(l); if (!o) return;
    const q = place(l), late = K.hour() >= 19.5, near = Math.hypot(l.cx - lot.cx, l.cz - lot.cz) < 160;
    SAYS = [{ t: 3.6, p: v, line: spell(B.n) + " nights. That's " + money(B.sum) + "." },
      { t: 3, p: v, line: o.name + (near ? " round the corner" : "") + " lets " + (house(l) ? "a house" : "a room") + ". " + money(o.rent) + " a week." },
      { t: 3.6, p: v, line: "With a safe in it. You want one of those." },
      { t: 1.2, fn: function () { post(lot.building.name || "Front desk", q.at + (q.up ? ". " + q.up : "") + ". Ask for " + o.name + (late ? ", she's down there from eight." : ", she's down there till nine.")); pin(l, o.name); } }];
  }

  /* ---- WHAT THE WEEK BRINGS, wherever he is */
  let mailT = 0;
  function mail(dt) {
    if ((mailT -= dt) > 0) return; mailT = 2; const B = book(), z = Z(); if (!B || !z || !z.leases || K.curtain()) return; const d = K.day(), h = K.hour();
    for (const lot of z.leases()) {
      const Q = z.leaseOf(lot), L = Q.L, n = Q.weeks, w = who(lot), due = n * Q.rent; if (Q.flat && flatMail(z, B, lot, Q, w, d, h)) continue; if (!n || L.wrote === n && !(L.shut != null) && !(n === 1 && d > L.paid && L.asked == null)) continue;
      if (L.shut != null) { if (d - L.shut >= PER) letAgain(B, lot, Q, w); continue; }
      // the standing order: he was not at home for her, and there is enough
      if ((n > 1 || d > L.paid && L.asked == null) && (g.cityBank || 0) >= due) { const at = L.paid; if (z.payRent(Q.id, true)) post(w.call, "Your rent came through, " + money(due) + ". Thank you. Next one " + dayName(at) + "."); continue; }
      if (h < 9.5 || L.wrote === n) continue; L.wrote = n;
      if (n >= SHUT) { z.shutOut(Q.id, true); L.asked = null; post(w.call, "I changed the lock today. " + money(due) + " and you have a key again. Your things are still inside."); }
      else if (n === 1) { if ((g.cityBank || 0) < due) post(w.call, (d > L.paid ? "The rent was due on " + dayName(L.paid) + ", " : "It's " + dayName(d) + ". The rent is ") + money(due) + ". I'm at the door till nine."); }
      else post(w.call, "That's two weeks now, " + money(due) + ". On " + dayName(L.paid) + " I change the lock.");
      z.saveLeases();
    }
  }
  function flatMail(z, B, lot, Q, w, d, h) {
    const F = Q.L, n = Q.weeks, due = n * Q.rent, late = d - F.paid; if (!n) return true; if (F.shut != null) { if (d - F.shut >= PER) letAgain(B, lot, Q, w); return true; }
    if (late > 0 && F.asked == null && (g.cityBank || 0) >= due) return false;                     // (the standing order, as with the others)
    if (h < 9.5 || F.wrote === d) return true;
    if (late >= 2 && within(lot)) return true;      // (not while he is in there: when he goes out)
    F.wrote = d;
    if (late >= 2) { z.shutOut("flat", true); F.asked = null; post(w.call, "I changed the lock today. " + money(due) + " and you have a key again. Your things are still inside."); }
    else post(w.call, late ? "The rent was yesterday, " + money(due) + ". Tomorrow I change the lock." : "It's " + dayName(d) + ". The rent is " + money(due) + ". I'm at the door till nine."); K.save(); return true;
  }
  function letAgain(B, lot, Q, w) {
    const X = H().moveOut(lot, null, true) || { cash: 0, guns: [] }; B.box = { k: key(lot), owe: Q.weeks * Q.rent, cash: X.cash, guns: X.guns }; Z().endRent(Q.id); K.save();
    post(w.call, "Somebody else has it now. Your things are with me. Come and settle up.");
  }

  /* ---- AT THE DOOR */
  let S = null, lookT = 0;                                                // { p, lot, why, who, ph, t, q }
  function reason() {
    const z = Z(), B = book(), P = me().pos, h = K.hour(), d = K.day(); if (!B || !z || !z.leases) return null; const near = function (l) { return l && hyp({ x: l.cx, z: l.cz }, P) < 95; };
    for (const l of z.leases()) { if (!near(l)) continue; const Q = z.leaseOf(l); if (Q.shut != null) { if (h >= 7 && h < 23) return { lot: l, why: "shut" }; } else if (Q.weeks > 0 && Q.L.asked !== d && h >= 8 && h < 21) return { lot: l, why: "rent" }; }
    const F = flat(); if (F && !F.hi && h >= 16.5 && h < 21 && near(flatLot())) return { lot: flatLot(), why: "hello" };
    if (h < 8 || h >= 21) return null;
    if (B.box) { const l = lotAt(B.box.k); if (near(l)) return { lot: l, why: "box" }; }
    if (B.at && (B.want || !roof()) && B.no !== d) { const l = lotAt(B.at); if (near(l) && Z().rentEstimateForLot(l) != null) { vacate(l); return { lot: l, why: "show" }; } }
    return null;
  }
  function comes(r) {
    const s = K.beside(r.lot); if (!s) return; const w = who(r.lot);
    const p = K.bring(s.q, s.w, r.lot.building, { k: "landlady", seed: "landlady:" + key(r.lot) + ":" + (w.son ? w.age : 0), name: w.name, gender: w.g, age: w.age, outfit: w.wears, aggr: 0.15, wealth: 0.35 }); if (!p) return;
    p.nameKnown = true; K.keys(p); S = { p: p, lot: r.lot, why: r.why, who: w, ph: "wait", t: 0, q: s.q, mute: 0 };
  }
  const hold = function (ph) { S.ph = ph; S.t = 0; }, talk = function (line) { K.say(S.p, line); }, bye = function (line) { talk(line); hold("bye"); };
  const lease = function () { return Z().leaseOf(S.lot); };
  function opening() {
    const B = book(), Q = lease(), n = Q ? Q.weeks : 0, d = K.day();
    if (S.who.son && !(B.met && B.met[key(S.lot)])) { (B.met || (B.met = {}))[key(S.lot)] = 1; K.save(); S.more = opening(); return "You knew my mother. I do the rooms now."; }
    if (S.why === "show") {
      const r = money(rentOf(S.lot)), b = Z().buyPriceForLot(S.lot); if (S.back) return "Well? " + r + " a week" + (b != null && funds() >= b ? ", or " + money(b) + " and it's yours." : ".");
      S.more = r + " a week, the first one now."; return "You've come about " + (house(S.lot) ? "the house" : "the room") + "? I have the key here.";
    }
    if (S.why === "hello") { S.more = money(FLAT) + " a week. The first of it on " + dayName(flat().paid) + "."; return "You're the new one upstairs. " + S.who.call + ". The house is mine."; }
    if (S.why === "box") return "There's somebody else in it now. Your things are here.";
    if (S.why === "shut") return "I've changed the lock. " + money(n * Q.rent) + " and you're back in.";
    return n > 1 ? "That's two weeks now. " + money(n * Q.rent) + "." : Q.L.asked != null || d > Q.paid ? "It was " + dayName(Q.paid) + ", the rent. " + money(Q.rent) + "." : "It's " + dayName(d) + ". " + money(Q.rent) + ", please.";
  }
  const ANSWERS = {
    hello: function () {
      const F = flat(), end = function (l) { F.hi = 1; K.save(); bye(l); }; if (!F) return [];
      return [{ id: "flat-yes", label: "You'll have it", fn: function () { end("That's what the last one said."); } }, { id: "flat-how", label: "Where do I get two hundred?", fn: function () { end("There's a man on the corner, he gives people parcels to carry."); S.more = "I don't ask what's in them. I ask on " + dayName(F.paid) + "."; } }];
    },
    show: function () {
      const lot = S.lot, r = rentOf(lot), buy = Z().buyPriceForLot(lot), L = [];
      if (!H().hasKey(lot)) L.push({ id: "room-see", label: "Show me", fn: function () { if (!H().view(lot)) return; const q = place(lot); S.shown = true; talk(q.up ? q.up + ". Go up and look. My knees stay here." : "Go in, look round. I'll wait here."); hold("look"); } });
      L.push({ id: "room-take", label: "Take it", fn: function () {
        if (!H().buy(lot, "rent", null)) { talk(money(r) + ". The first week I want up front."); return; }
        const B = book(), Q = lease(); B.at = null; K.save(); bye("Every " + dayName(Q.paid) + ". I come to the door for it."); S.more = "There's a safe in there. Use it. People get robbed."; } });
      if (buy != null && funds() >= buy && H().hasKey(lot)) L.push({ id: "room-buy", label: "Buy it", fn: function () { if (!H().buy(lot, "cash", null)) return; const B = book(); B.at = null; K.save(); bye("Then it's yours. All of it. The key."); S.more = "There's a safe in there. Use it. People get robbed."; } });
      L.push({ id: "room-no", label: "Not today", fn: function () { const B = book(); B.no = K.day(); K.save(); bye("I'm here every day till nine. Until somebody takes it."); } });
      return L;
    },
    rent: function () {
      const Q = lease(), L = []; if (!Q || !Q.weeks) return L; const due = Q.weeks * Q.rent, n = Q.weeks;
      if (funds() >= due) L.push({ id: "rent-pay", label: "Pay " + money(due), fn: function () { const first = Q.flat && !Q.L.first && K.day() === Q.paid; if (!Z().payRent(Q.id)) return; S.p.cash = (S.p.cash | 0) + due; bye(n > 1 ? "There. Was that so hard?" : "Thank you. Next " + dayName(Q.L.paid) + ", then."); if (first) S.more = "You're the first in that room who paid on the day."; } });
      L.push({ id: "rent-later", label: "Tomorrow", fn: function () { const again = Q.L.asked != null; Q.L.asked = K.day(); Z().saveLeases(); bye(Q.flat && K.day() > Q.paid ? "Tomorrow I change the lock. I mean it." : n > 1 ? "On " + dayName(Q.L.paid) + " I change the lock. I mean it." : again ? "You said that yesterday." : "Tomorrow, then. I'll be here."); } });
      if (n === 1) L.push({ id: "rent-out", label: "I'm leaving", fn: function () { H().moveOut(S.lot, null); Z().endRent(Q.id); bye("Leave me the key. You were no trouble."); } });
      return L;
    },
    shut: function () {
      const Q = lease(), L = []; if (!Q || Q.shut == null) return L; const due = Q.weeks * Q.rent;
      if (funds() >= due) L.push({ id: "shut-pay", label: "Pay " + money(due), fn: function () { if (!Z().payRent(Q.id)) return; S.p.cash = (S.p.cash | 0) + due; bye("Here. The new key. Don't make me do that again."); } });
      L.push({ id: "shut-things", label: "My things are in there", fn: function () { talk("And there they stay. Until " + dayName(Q.shut + PER) + "."); S.mute = 0; } }); return L;
    },
    box: function () {
      const B = book(), X = B && B.box; if (!X) return []; const own = Math.min(X.cash, X.owe), rest = X.owe - own;
      if (rest > 0 && funds() < rest) return [{ id: "box-short", label: "What do I owe you?", fn: function () { talk(money(rest) + ". Then you can have them."); } }];
      return [{ id: "box-take", label: rest > 0 ? "Settle up, " + money(rest) : "Give me my things", fn: function () {
        if (rest > 0) { const c = Math.min(g.cash || 0, rest); g.cash -= c; if (rest > c) g.cityBank = Math.max(0, (g.cityBank || 0) - (rest - c)); }
        if (X.cash > own) CBZ.city.addCash(X.cash - own); if (CBZ.unlockWeapon) for (const id of X.guns) safe(function () { CBZ.unlockWeapon(id, {}); }, 0); B.box = null; if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); K.save();
        bye(own > 0 ? "What you owed I took out of it. Here's the rest." : "Here. That's everything."); } }];
    },
  };
  K.TALKS.push({ who: function () { return S && (S.ph === "ask" || S.ph === "look") && K.free() && K.level(S.p) && hyp(S.p.pos, me().pos) < 4.5 ? S.p : null; }, name: function () { return S.who.call; }, set: function () { return ANSWERS[S.why](); } });

  // is he up there
  function within(lot) { const D = CBZ.cityHomeDoor, r = D ? safe(function () { return D.room(lot); }, null) : null, P = me().pos; return r && r.rec && r.rec.inside ? !!r.rec.inside(P) : false; }
  function stands(dt) {
    const p = S.p, P = me(), D = hyp(p.pos, P.pos); S.t += dt; S.mute = Math.max(0, S.mute - dt);
    if (K.gone(p)) { if (p && p.dead) { const B = book(), k = key(S.lot); if (B) { (B.dead || (B.dead = {}))[k] = (B.dead[k] | 0) + 1; if (B.met) delete B.met[k]; if (B.at === k) B.no = K.day(); K.save(); } const Q = lease(); if (Q) { Q.L.asked = K.day(); Z().saveLeases(); } } S = null; return; }
    if (K.upset(p)) { if (S.t > 40 || D > 60) S = null; return; }
    if (D > 120) { if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }, 0); S = null; return; }
    if (S.ph === "bye") { if (S.more && S.t > 3) { const m = S.more; S.more = null; talk(m); S.t = 0; return; } if (S.t > 3.2) { K.off(p); S = null; } return; }
    if (S.ph === "wait" || S.ph === "ask") { const r = reason(); if (!r || r.lot !== S.lot || r.why !== S.why) { if (S.ph === "ask" && S.why === "show" && Z().leaseOf(S.lot)) { K.off(p); S = null; return; } if (!r) { K.off(p); S = null; return; } if (r.lot === S.lot) { S.why = r.why; hold("wait"); } } }
    if (K.going(p, S.q, dt)) return;
    K.stand(p, D < 14 ? P.pos : null);
    if (S.ph === "look") { if (within(S.lot)) S.seen = true; if (S.seen && !within(S.lot) && D < 6 || S.t > 480) { S.back = !!S.seen; hold("wait"); } if (D > 95) S.t += dt; return; }
    if (S.more && S.t > 3) { const m = S.more; S.more = null; talk(m); }
    if (S.ph === "wait") { if (D < 9 && !S.mute && K.free() && K.level(p) && !K.curtain() && !K.wall(p.pos, P.pos, p.pos.y)) { talk(opening()); S.back = false; hold("ask"); } return; }
    // he hears it and walks on: she has asked, and asks again tomorrow
    if (D > 13) { if (S.why === "rent") { const Q = lease(); if (Q) { Q.L.asked = K.day(); Z().saveLeases(); } bye("I'll be here tomorrow, too."); } else { S.mute = 25; hold("wait"); } }
  }

  /* ---- two looks a second */
  let acc = 0, WAS = null, lockT = 0;
  function reset() { FT.at = -1e9; if (S && S.p && !S.p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(S.p); }, 0); S = null; SAYS = []; NAMES.clear(); }
  CBZ.onUpdate(46.65, function (dt) {
    if (CFG.LANDLADY === false || g.mode !== "city") return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; reset(); } if (g.state !== "playing" || !w) return;
    if ((acc += dt) < 0.25) return; const d = acc; acc = 0; if (!me() || !me().pos || me().dead || !E() || !Z() || !H()) return;
    if (SAYS.length && (SAYS[0].t -= d) <= 0) { const s = SAYS.shift(); if (s.fn) s.fn(); else if (s.p && !s.p.dead && hyp(s.p.pos, me().pos) < 14) K.say(s.p, s.line, 3); }
    if ((lockT -= d) <= 0) { lockT = 3; locks(); }
    mail(d); if (S) { stands(d); return; } if ((lookT -= d) > 0) return; lookT = 0.5; if (!K.free()) return; const r = reason(); if (r) comes(r);
  });
  CBZ.landlady = {
    night: night, offer: offer, lets: function (lot) { const B = book(), h = K.hour(); return CFG.LANDLADY !== false && !!(B && lot && h >= 8 && h < 21 && !S && Z() && Z().rentEstimateForLot(lot) != null && lotAt(key(lot)) === lot); }, nameOf: function (lot) { return lot && Z() && Z().leaseOf && Z().leaseOf(lot) ? who(lot).call : null; },
    state: function () { const B = book() || {}; return { nights: B.n | 0, at: B.at || null, box: B.box || null, there: S ? S.why + ":" + S.ph : "", flat: (K.ledger() || {}).flat || null }; },
  };
})();
