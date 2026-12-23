/* ============================================================
   city/nightgoods.js — WHAT IS NOT DELIVERED IS NOT IN THE SHOP. (Frontier)

   Every shelf was full every morning and nobody had ever brought anything. The
   town's van (frontier/town_work.js) carried boxes to a door by day, and there
   was nothing in them.

   NOW THERE IS SOMETHING IN EVERY BOX: one ware of that shop, a few pieces of
   it, the shop's name on the side. And the van drives at night too: at four,
   when nobody else is up, one man alone in the dark at an open van, and then
   the boxes stand at a shut door until the shop opens.

   A BOX THAT IS GONE IS MISSING IN THE SHOP: that ware's shelf is empty and the
   clerk has none, from that moment until the next night's delivery
   (CBZ.shopShort, asked by city/storegoods.js and city/shops.js). Whoever
   needs it buys it elsewhere. Or he brings it back: a keeper with an empty shelf
   pays the full price and does not ask, unless he reads his own name on the box.

   HOW ONE COMES BY IT
     at the door     the boxes stand there, till seven at least
     at the van      its back doors are open while he walks to the shop
     with the van    whoever drives it away has the rest of it in the back
   What one takes is the box itself, in both arms: open it, put it down, stow it,
   carry it back to him (CBZ.loads, src/frontier/goods.js).
   The driver sees what is before him. If he sees you he shouts, and he is a man
   who gets paid by the trip: four in ten come at you, the others drive off and
   ring the police. If he does not, he only finds that there was one more.

   PUBLIC: CBZ.shopShort(lot, name)   that ware did not come to this shop
           CBZ.nightGoods = { near(), take(), bring(lot), sell(lot), job(), short(), step(dt) }
   LOAD: after frontier/town_work.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, F = CBZ && CBZ.frontier, V = F && F.van;
  if (!CBZ || !V || !CBZ.onUpdate) return;
  const g = CBZ.game || (CBZ.game = {}), CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  const FROM = 4, TILL = 5.7, OPEN = 7, WORTH = 220, DEAR = 700, NEXT = 0.958;             // the night run; the boxes go in; $ a box; 0.958 of a day = five in the morning; dearer than DEAR does not stand on a step at night
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, sky = function () { return CBZ.dayTime ? CBZ.dayTime() : (CBZ.dayCount ? CBZ.dayCount() : 0) + ((hour() - 6) / 24 + 1) % 1; };
  const hash = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; }, E = function () { return CBZ.cityEcon; }, PA = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; };
  const night = function (h) { return h >= FROM && h < TILL; };
  F.nightRun = function (h) { return CFG.NIGHT_GOODS !== false && night(h); };                  // (asked by the van: frontier/town_work.js)

  /* ---- what a shop is short of: "shop's name" -> { ware: till when (sky days) }. Kept with the life */
  let mem = null;
  function book() { const d = F.data || (F.mem0 = F.mem0 || {}); if (d !== mem) mem = d; return d.short || (d.short = {}); }
  const nameOf = function (lot) { return (lot && lot.building && lot.building.name) || ""; };
  function shopShort(lot, ware) { const B = mem && mem.short; if (!B) return false; const q = B[nameOf(lot)]; return !!(q && q[ware] > sky()); }
  function gone(shop, ware) {
    const t = sky(), d = Math.floor(t), B = book(), q = B[shop] || (B[shop] = {}); q[ware] = (t - d > 0.85 ? d + 1 : d) + NEXT; for (const k in B) for (const w in B[k]) if (B[k][w] <= t) delete B[k][w];
    const l = shopOf(shop); if (l && CBZ.storeGoodsSync) CBZ.storeGoodsSync(l);
  }
  function shopOf(name) { for (const T of F.towns || []) { const l = T && T.shops && T.shops.find(function (q) { return q.building && q.building.name === name; }); if (l) return l; } return null; }

  /* ---- the run that is on: what is in each box */
  let J = null; const DOORS = [];                          // DOORS: { shop, kind, boxes, t } what stands at a door and has not been taken in
  function pack(kind, n, seed) {
    const e = E(), L = (kind !== "jewelry" && e && e.stockFor ? e.stockFor(kind) || [] : []).filter(function (w) { return e.ITEMS[w] && e.buyPrice(w) > 0 && e.buyPrice(w) <= DEAR; }), out = []; if (!L.length) return out;
    let i = Math.floor(hash(seed, n, 0x6a1) * L.length); const step = 1 + Math.floor(hash(seed, n, 0x6a2) * Math.max(1, L.length - 1));
    for (let k = 0; k < n; k++) { const w = L[i % L.length]; i += step; out.push({ w: w, q: Math.max(1, Math.min(8, Math.round(WORTH / e.buyPrice(w)))) }); } return out;
  }
  function watch() {
    const c = V.car, j = V.job;
    if (V.phase && j && c && !c._noCargo && (!J || J.car !== c)) { if (J) shut(); J = { shop: j.name, kind: j.lot && j.lot.pick && j.lot.pick.shopKind, car: c, miss: 0, door: { shop: j.name, boxes: [], t: 0 } }; c._cargo = pack(J.kind, V.trips, Math.round(j.x) + V.n * 7); c._cargoFor = j.name; if (!c._cargo.length) { c._noCargo = true; J = null; return; } }
    if (!J) return; if (!V.phase) { shut(); return; }
    // he lifts one out: the next that is still there
    if (V.box && !V.box.userData.goods) { const q = c._cargo.shift(); if (q) V.box.userData.goods = q; }
    stands();
    // he counts: he knows how many he loaded
    if (J.miss && !J.told && V.man && !V.man.dead && V.phase === "carry" && !V.leg && hyp(V.man.pos, back(c)) < 1.6) { J.told = true; F.speak(V.man, "There was one more. I know there was.", 3); }
  }
  function stands() { for (const b of V.stack) if (b.userData.goods && J.door.boxes.indexOf(b) < 0) J.door.boxes.push(b); }
  // this round is over: what stands at the door goes on standing there
  // (and what he takes away again because he was robbed never came)
  function shut() { stands(); if (J.robbed || V.why === "he is dead") for (const q of J.car._cargo || []) gone(J.shop, q.w); if (J.door.boxes.length) DOORS.push(J.door); J = null; }
  const back = function (c) { const h = c.heading || 0; return { x: c.pos.x - Math.sin(h) * 3.1, z: c.pos.z - Math.cos(h) * 3.1 }; };

  /* ---- where you stand: a box at a door, or the open back of a van */
  const T = { x: 0, y: 0, z: 0, box: null, door: null, car: null }, TAKEN = [];              // TAKEN: vans somebody drove away
  function near() {
    const P = CBZ.player, p = P && P.pos; T.box = T.car = T.door = null; if (!p || P.dead || P.driving || CBZ.cashBags && CBZ.cashBags.full && CBZ.cashBags.full()) return null; let bd = 1.5;
    for (const d of J ? DOORS.concat([J.door]) : DOORS) if (d.boxes.length) { const b = d.boxes[d.boxes.length - 1], q = b.position, e = hyp(q, p); if (e < bd) { bd = e; T.box = b; T.door = d; T.x = q.x; T.y = q.y + 0.2; T.z = q.z; } }
    if (!T.box) for (const c of [V.car, V.left && V.left.car].concat(TAKEN)) if (c && !c.dead && c._cargo && c._cargo.length && Math.abs(c.v || 0) < 0.4 && !(c === V.car && /go|away/.test(V.phase))) { const q = back(c), e = hyp(q, p); if (e < bd + 0.4) { bd = e; T.car = c; T.x = q.x; T.y = (c.pos.y || 0) + 1.1; T.z = q.z; } }
    return T.box || T.car ? T : null;
  }
  function sees(m, p) {
    if (!m || m.dead || m.ko > 0 || !m.pos) return false; const dx = p.x - m.pos.x, dz = p.z - m.pos.z, d = Math.hypot(dx, dz); if (d > 18) return false;
    const y = m.group && m.group.rotation ? m.group.rotation.y : 0; if (d > 2.2 && (Math.sin(y) * dx + Math.cos(y) * dz) / (d || 1) < 0.1) return false;               // (behind his back)
    return !(CBZ.wallBetween && CBZ.wallBetween(m.pos.x, m.pos.z, p.x, p.z, (p.y || 0) + 1.3));
  }
  function take() {
    const t = near(); if (!t) return null; const p = CBZ.player.pos, box = t.box, c = t.car, shop = box ? t.door.shop : c._cargoFor, q = box ? box.userData.goods : c._cargo.pop(); if (!q) return null;
    if (box) { t.door.boxes.pop(); const i = V.stack.indexOf(box); if (i >= 0) V.stack.splice(i, 1); if (box.parent) box.parent.remove(box); }
    else if (J && c === V.car) { J.miss++; V.trips--; }                                         // (one round less for him)
    // it is a box, and it is in his arms: he opens it, or puts it in his car (src/frontier/goods.js)
    const L = CBZ.loads, held = L && L.put(p.x, p.y || 0, p.z, { w: q.w, q: q.q, how: "carton", mine: true }); if (held) L.pickup(held); else E().add(q.w, q.q);
    if (CBZ.sfx) safe(function () { CBZ.sfx("pickup"); }, 0); gone(shop, q.w); const own = mem; (own.lifted || (own.lifted = {}))[shop + "|" + q.w] = Math.floor(sky()) + 1;
    if (!held && CBZ.city && CBZ.city.note) CBZ.city.note(q.q > 1 ? q.q + " x " + q.w + "." : q.w + ".", 2.6);
    // whoever saw it: the driver first, he is standing there
    const him = V.phase && V.man && (box || c === V.car) && sees(V.man, p) ? V.man : null; let how = "nobody saw it";
    if (him) {
      if (J) J.robbed = true; const fight = hash(him.pos.x + V.n, him.pos.z, 0x6a3) < 0.4; how = fight ? "he comes at you" : "he drives off and rings the police";
      F.speak(him, fight ? "Put that down! PUT IT DOWN!" : "Hey! Leave that! I'm calling somebody!", 3); if (CBZ.cityCrime) CBZ.cityCrime(60, { x: p.x, z: p.z, type: "theft", instant: true });
      if (fight) { him.controlled = false; him.rage = PA(); him.state = "fight"; } else if (V.phase === "carry") { V.trips = V.trip; if (!V.leg) V.phase = "last"; }
      if (CBZ.nightRadio && CBZ.nightRadio.tell) CBZ.nightRadio.tell("goods:" + shop, ["Somebody robbed the delivery for " + shop + ".", "The driver saw him."]);
    } else if (CBZ.cityCrime) CBZ.cityCrime(12, { x: p.x, z: p.z, type: "theft" });                        // (a passer-by may have: city/wanted.js)
    return { shop: shop, ware: q.w, n: q.q, how: how };
  }

  /* ---- back to him: the shop is short of it and you have it, in your pockets or still in its box */
  function boxOf(lot, w) {
    const L = CBZ.loads, d = lot.building && lot.building.door; if (!L || !d) return null;
    return L.all().find(function (b) { return b.goods && b.goods.w === w && !b.dead && !b.car && !b.by && (b === L.carried() || !b.carried && hyp(b, d) < 17); }) || null;
  }
  function bring(lot) {
    const B = mem && mem.short && mem.short[nameOf(lot)], e = E(); if (!B || !e || !e.count) return null;
    for (const w in B) { const b = B[w] > sky() && boxOf(lot, w); if (b) return { w: w, n: b.goods.q || 1, pay: Math.round(e.buyPrice(w) * (b.goods.q || 1)), box: b }; }
    for (const w in B) if (B[w] > sky() && e.count(w) > 0) { const n = Math.min(8, e.count(w)); return { w: w, n: n, pay: Math.round(e.buyPrice(w) * n) }; } return null;
  }
  function sell(lot) {
    const o = bring(lot), e = E(); if (!o) return null; const name = nameOf(lot), day = Math.floor(sky()), his = mem.lifted && mem.lifted[name + "|" + o.w] >= day - 1, asked = mem.asked || (mem.asked = {});
    if (his && asked[name] !== day && hash(o.n + name.length, day, 0x6a4) < 0.35) { asked[name] = day; if (CBZ.cityCrime) CBZ.cityCrime(60, { x: CBZ.player.pos.x, z: CBZ.player.pos.z, type: "theft", instant: true }); return { w: o.w, n: 0, pay: 0, line: "That's my name on the box." }; }      // (it is his)
    if (asked[name] === day) return { w: o.w, n: 0, pay: 0, line: "Get out of my shop." };
    if (o.box) CBZ.loads.gone(o.box); else if (!e.take(o.w, o.n)) return null; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(o.pay); if (CBZ.sfx) CBZ.sfx("coin"); delete mem.short[name][o.w]; if (CBZ.storeGoodsSync) CBZ.storeGoodsSync(lot);
    return { w: o.w, n: o.n, pay: o.pay, line: "I was out of it. I won't ask." };
  }

  // the van is somebody else's now: what the driver had not carried yet stands in the back of it, box by box
  function intoBack(c) {
    const L = CBZ.loads; if (!L) return false; let all = true;
    while (c._cargo.length) { const q = c._cargo[0], b = L.put(c.pos.x, (c.pos.y || 0) + 0.6, c.pos.z, { w: q.w, q: q.q, how: "carton" }); if (!b) { all = false; break; } if (!L.hand(b, c, L.place(c), 0)) { L.gone(b); all = false; break; } c._cargo.shift(); }
    return all;
  }
  let acc = 0, wired = false, fresh = false;
  function step(dt) {
    if ((acc += dt || 0) < 0.2) return; const d = acc; acc = 0; if (g.mode !== "city") return; const h = hour(); book(); wire();
    if (!night(h)) fresh = false; else if (!fresh) { fresh = true; V.last = ""; if (F.visit) F.visit.last = ""; }          // (a new night: a village with two shops had none left that nobody had been to)
    if (night(h) && !V.phase && V.wait > 5) V.wait = 5;                                         // (the night is short)
    // somebody has the van: the rest of it is his, and the shop goes without
    if (J && (J.car.stolen || J.car.dead || J.car.player)) { const c = J.car; if (V.box && V.box.userData.goods) c._cargo.push(V.box.userData.goods); for (const q of c._cargo) gone(J.shop, q.w); if (!c.dead && !intoBack(c)) { TAKEN.push(c); if (TAKEN.length > 3) TAKEN.shift(); } shut(); }
    else watch();
    // at seven the shop has them in, by day a minute after; never before your eyes
    for (let i = DOORS.length - 1; i >= 0; i--) {
      const o = DOORS[i]; o.t += d; if (!o.boxes.length) { DOORS.splice(i, 1); continue; } const b = o.boxes[0].position; if (h >= 20 || h < OPEN || o.t < 60 || CBZ.leave && CBZ.leave.unseen && !CBZ.leave.unseen({ x: b.x, y: b.y, z: b.z })) continue;
      for (const q of o.boxes) { if (q.parent) q.parent.remove(q); const k = V.stack.indexOf(q); if (k >= 0) V.stack.splice(k, 1); } DOORS.splice(i, 1);
    }
    for (let i = TAKEN.length - 1; i >= 0; i--) if (TAKEN[i].dead || !TAKEN[i]._cargo.length || (CBZ.cityCars && CBZ.cityCars.indexOf(TAKEN[i]) < 0)) TAKEN.splice(i, 1);
  }
  // the van begins its next round: what stands at the last door stays there (frontier/town_work.js)
  F.keepBoxes = function (stack) { const keep = J ? DOORS.concat([J.door]) : DOORS; for (const b of stack) if (!keep.some(function (o) { return o.boxes.indexOf(b) >= 0; }) && b.parent) b.parent.remove(b); };
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "zone-goods-box", kind: "goodsbox", prio: 10, driving: false, find: near, options: [{ id: "goods-take", slot: "e", bad: true, label: function (t) { return t && t.car ? "Take a box out" : "Take the box"; }, onSelect: function () { take(); } }] });
    // (and by the thumb: the guard of the shop stands there too, and the bar offered to tackle him. In a fight it is his)
    (CBZ.dockWords = CBZ.dockWords || []).push(function () { const t = (CBZ.player && CBZ.player._fighting || 0) > 0 ? null : near(); return t ? { name: "For " + (t.box ? t.door.shop : t.car._cargoFor), set: [{ id: "goods-take", label: t.car ? "Take a box out" : "Take the box", fn: function () { take(); } }] } : null; });
    if (I.describe) I.describe("goodsbox", function (t) { return { label: "For " + (t.box ? t.door.shop : t.car._cargoFor), note: t.car ? t.car._cargo.length + (t.car._cargo.length === 1 ? " box left" : " boxes left") : "" }; });
  }
  CBZ.onUpdate(41.84, step);
  CBZ.shopShort = shopShort;
  CBZ.nightGoods = { near: near, take: take, bring: bring, sell: sell, step: step, job: function () { return J; }, doors: function () { return DOORS; }, short: function () { return book(); } };
})();
