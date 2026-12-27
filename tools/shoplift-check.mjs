#!/usr/bin/env node
/* tools/shoplift-check.mjs — STEALING FROM A SHOP, AND TURNING IT INTO MONEY.

   The real city/shopfloor.js (the one theft ledger every shop keeps), shops.js
   (tills, safes, what a counter buys) and economy.js in one vm. It takes goods
   to the door of a shop in one Frontier town and sells them there and in the
   next one:

     lift      walk out with it: it is yours, it is hot, and it is a crime; the
               clerk who saw you is an eyewitness, an empty shop is not
     warn      heading for the door in front of him, he says so first
     pay       paid for, it is nobody's business
     sell      the pawnbroker in that town knows, and pays under half; one town
               over he has not heard, once it has cooled; wanted, they all know
     safe      with nobody at the counter the drop safe can be opened: it pays
               what the shop really had, once, and the shop is that much poorer

   Usage: node tools/shoplift-check.mjs   (V=1 prints every pass) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
const ok = (c, n, i) => { if (c) { passes++; if (process.env.V) console.log("  ok   " + n + (i ? "  (" + i + ")" : "")); } else { fails++; console.log("  FAIL " + n + (i ? "  (" + i + ")" : "")); } };
const sb = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Symbol, Error, Float32Array, Uint8Array, Uint32Array, parseFloat, parseInt, isFinite, isNaN, setTimeout, clearTimeout, URLSearchParams, THREE: new Proxy({}, { get: () => class {} }) };
sb.window = sb; sb.location = { search: "?seed=90210" }; sb.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
sb.document = { createElement: () => ({ style: {}, getContext: () => null }), getElementById: () => null, addEventListener() {} };
vm.createContext(sb);
const crimes = [], says = [], zones = [], ups = [], g = { mode: "city", state: "playing", cash: 100, wanted: 0, cityInv: {} };
let day = 0.27;
const C = sb.CBZ = { CONFIG: {}, CITY: {}, game: g, now: 1000, player: { pos: { x: 0, y: 0, z: 0 } }, onUpdate: (k, f) => ups.push(f), onAlways() {}, onThirdDriving: (k, f) => ups.push(f), dayTime: () => day, hourSeconds: () => 120, PACE_DAY_SECONDS: 150, citySunHour: () => (day * 24 + 6) % 24,
  city: { arena: { shopLots: [], lots: [] }, note() {}, big() {}, addCash: (n) => { g.cash += n; }, addRespect() {}, spend: (n) => (g.cash >= n ? ((g.cash -= n), true) : false) },
  cityCrime: (sev, o) => crimes.push(Object.assign({ sev }, o)), voice: { say: (b, t) => (says.push(t), true) }, clearLineOfFire: () => true, cityPeds: [], colliders: [],
  interactions: new Proxy({ registerZone: (z) => zones.push(z) }, { get: (t, k) => (k in t ? t[k] : () => {}) }) };
for (const f of ["core/seed", "city/economy", "city/shops", "city/shopfloor"]) vm.runInContext(fs.readFileSync(path.join(ROOT, "src/" + f + ".js"), "utf8"), sb, { filename: f });
const E = C.cityEcon, SF = C.shopFloor;
for (const f of ups) { try { f(0.016); } catch (e) {} }          // (the counters wire their verbs on the first tick)
const shop = (kind, town, x) => { const l = { cx: x, cz: 0, w: 14, d: 14, kind, town, building: { name: kind, shop: { kind }, vendorSpot: { x, z: -4, face: 0 } } }; l.building.vendor = { vendor: l, pos: { x, y: 0, z: -4 }, group: { rotation: { y: 0 } }, hp: 100 }; C.city.arena.shopLots.push(l); return l; };
const store = shop("electronics", "Red Bluff", 0), near = shop("pawn", "Red Bluff", 100), far = shop("pawn", "Iron Pass", 200), junk = shop("pawn", null, 300);
const till = (lot) => SF.till({ clerk: SF.cityClerk(lot), where: C.cityPlaceKey(lot), inStore: (x, z) => Math.abs(x - lot.cx) < 7 && Math.abs(z) < 7, nearDoor: (x, z) => z > 4.5 });
const item = (name) => ({ name, price: E.buyPrice(name), onPay: () => E.add(name, 1), onSteal: () => E.add(name, 1), onReturn() {} });
const at = (x, z) => { C.player.pos.x = x; C.player.pos.z = z; }, wait = (s) => { C.now += s * 1000; };
const row = (lot) => { C._k = (C._k || 0) + 1; wait(0.5); const r = C.cityCounterRows(lot.building.vendor).filter((q) => q.id === "sell")[0]; return r ? +r.label.replace(/[^0-9]/g, "") : 0; };

// ---- lift, warn
const T = till(store), N = "Laptop"; at(0, 0); T.hold(item(N)); T.tick(0.1);
ok(!crimes.length && E.count(N) === 0, "lift: in your hand in the shop it is nobody's yet");
at(0, 5.5); T.tick(0.1); ok(says.includes("shoplift") && !crimes.length, "warn: heading for the door, he says so first", says.join());
at(0, 9); T.tick(0.1); ok(E.count(N) === 1 && crimes.length === 1 && crimes[0].instant === true && C.cityHotCount(N) === 1, "lift: out of the door it is yours, hot, and he saw you", JSON.stringify(crimes[0]));
crimes.length = 0; store.building.vendor.dead = true; const T2 = till(store); at(0, 0); T2.hold(item("Camera")); at(0, 9); T2.tick(0.1);
ok(crimes.length === 1 && !crimes[0].instant, "lift: with nobody at the counter there is no eyewitness", JSON.stringify(crimes[0])); store.building.vendor.dead = false;
// ---- pay
crimes.length = 0; g.cash = 5000; const T3 = till(store); at(0, 0); T3.hold(item("Speakers")); ok(T3.pay() && E.count("Speakers") === 1 && C.cityHotCount("Speakers") === 0, "pay: paid for, it is not hot"); at(0, 9); T3.tick(0.1); ok(!crimes.length, "pay: and nobody calls anybody"); E.take("Speakers", 1);
// ---- sell
E.take("Camera", E.count("Camera")); const clean = E.sellPrice(N, "pawn");
ok(row(near) < clean * 0.5 && row(far) < clean * 0.5, "sell: minutes old, everybody has heard", "$" + row(near) + " and $" + row(far) + " of $" + clean);
wait(120); const a = row(near), b = row(far); ok(a < clean * 0.5 && b === clean, "sell: later, only the town it came from", "$" + a + " here, $" + b + " one town over");
g.wanted = 2; ok(row(far) < clean * 0.5, "sell: with the police after you, nobody pays clean money"); g.wanted = 0;
ok(row(junk) === clean, "sell: Gang City's own broker is another town to Red Bluff");
// ---- who buys what (a motel desk offered $48,603 for the valuables in your pocket)
{ const had = Object.assign({}, g.cityInv); for (const k of Object.keys(g.cityInv)) delete g.cityInv[k]; E.add("Tennis Bracelet", 1); E.add("Flat TV", 1); let x = 600; const buys = (k) => row(shop(k, "Red Bluff", (x += 40)));
  const no = ["motel", "food", "bar", "barber", "hardware", "gas"].filter((k) => buys(k) > 0); ok(!no.length, "buys: nobody at a desk, a bar or a pump deals in jewellery and televisions", no.join(", ") || "none of six");
  const J = E.sellPrice("Tennis Bracelet", "jewelry"), T = E.sellPrice("Flat TV", "electronics"); ok(buys("jewelry") === J && buys("electronics") === T && buys("pawn") > J, "buys: a jeweller takes the bracelet, an electronics shop the set, a pawnbroker both", "$" + J + ", $" + T);
  for (const k of Object.keys(g.cityInv)) delete g.cityInv[k]; Object.assign(g.cityInv, had); }
// ---- safe
{ const z = zones.filter((q) => q.id === "shop-counter-open")[0], opt = z && z.options.filter((o) => o.id === "till-safe")[0], hw = shop("hardware", "Red Bluff", 400); at(400, -3);
  ok(z && !z.find(400, -3), "safe: with the clerk standing there it is not offered"); hw.building.vendor = null; const t = z && z.find(400, -3), held = C.cityTill.holds(hw, { point: "safe" }).amount;
  ok(t && opt.canShow(t) && held > 0, "safe: nobody there, it is", opt && t && opt.label(t)); if (t) { const c0 = g.cash; C.cityTakeToHands = null; opt.onSelect(t); ok(C.cityTill.holds(hw, { point: "safe" }).amount === 0 && !opt.canShow(t), "safe: emptied once, and it is empty", "$" + held + ", you have $" + (g.cash - c0) + " more"); } }
console.log("\n  " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
