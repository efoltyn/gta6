// AN ARMORED TRUCK'S MONEY, FROM THE TRUCK INTO THE ACCOUNT (src/city/armored.js, bank.js).   node tools/brinks-check.mjs [city|frontier]
import { presWorld } from "./lib/pres-world.mjs";
const fr = process.argv[2] !== "city", { W, C, sim, until, ok, end } = await presWorld("street", "desktop", fr), A = C.cityArmored, P = C.player, g = C.game;
const banks = () => C.city.arena.lots.filter((l) => l.building && l.building.door && l.building.shop && l.building.shop.kind === "bank" && !l.demolished); ok(banks().length > 0, "there are banks", banks().length);
const b = banks()[0].building.door, go = (x, z) => P.pos.set(x, C.groundAt(x, z, 2), z); go(b.x + (b.nx || 0) * 40, b.z + (b.nz || 0) * 40); await sim(2);
for (let i = 0; i < 20 && !A.trucks().length; i++) { A.spawn(); await sim(0.2); } const t = A.trucks()[0]; ok(!!t, "a truck");
const near = (t, d) => go(t.pos.x - Math.sin(t.heading || 0) * d, t.pos.z - Math.cos(t.heading || 0) * d);
near(t, 5); P._invuln = 1; const keep = () => { P.hp = Math.max(P.hp, 100); g.wanted = 0; }; ok(!A.keyed(t), "nobody has its keys yet");
const h = t.heading || 0; t.v = 0; go(t.pos.x + Math.cos(h) * 1.75 + Math.sin(h) * 0.5, t.pos.z - Math.sin(h) * 1.75 + Math.cos(h) * 0.5); await sim(0.1); t.v = 0; C.cityEnterVehicle(t); await until(8, () => (keep(), P.driving)); ok(P.driving && P._vehicle === t, "he takes it", P.driving); await sim(0.5); ok(A.keyed(t), "and has the keys");
t.v = 0; C.cityExitVehicle(); await until(6, () => (keep(), !P.driving)); await sim(4); t.v = 0; near(t, 4.2); await sim(0.3);
ok(!!A.unlock(t), "he goes to its back"); ok(await until(15, () => (keep(), t.v = 0, t.armoredCracked)), "and unlocks it", t.armoredCracked); await sim(1.5);
const B = A.back(); ok(!!B && B.stock && B.stock.left > 0, "there is money in it", B && B.stock && B.stock.left); const q = B.stock.left; near(t, 4); const J = A.take(B, P); ok(!!J, "he packs it");
ok(await until(60, () => (keep(), t.v = 0, B.stock.left < q && (!B.job || B.job.done))), "a bag of it", [q, B.stock.left]); const lies = C.cashBags.onYou() || C.cashBags.nearest(P.pos.x, P.pos.z, 4); if (lies && !C.cashBags.onYou()) { C.cashBags.pickup(lies); await until(8, () => (keep(), C.cashBags.onYou())); } const bag = C.cashBags.onYou(); ok(!!bag && bag.amount > 0, "he has it with him", bag && bag.amount);
const w = C.fullMap.waypoint(); ok(!!w && banks().some((l) => Math.hypot(l.building.door.x - w.x, l.building.door.z - w.z) < 2), "the nearest bank is on his map", w);
C.fullMap.clearWaypoint(); const amt = bag ? bag.amount : 0, acc = g.cityBank | 0;
C.advanceClock((((11 - C.citySunHour()) % 24 + 24) % 24) / 24); go(w ? w.x : b.x, w ? w.z : b.z); ok(await until(25, () => (keep(), C.cityPeds.some((p) => !p.dead && p._venueStaff === "bank" && /teller/i.test(p.job || "")))), "a teller is at the window"); 
const T = C.cityPeds.filter((p) => !p.dead && p._venueStaff === "bank" && /teller/i.test(p.job || "")).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0];
let O = null; if (T) for (const kind of ["ped:civ", "ped:vendor", "ped"]) { const L = C.interactions.allOf({ t: T, kind, layers: [kind, "ped"] }) || []; O = O || L.find((o) => o.id === "teller-deposit"); } ok(!!O, "she takes deposits", T && T.kind);
if (O) O.onSelect(T); if (C.cashBags.onYou() && O && O.next) { const L = typeof O.next === "function" ? O.next(T) : O.next; const x = L && L.find((o) => /^Bag/.test(typeof o.label === "function" ? o.label(T) : o.label)); if (x) (x.fn || x.onSelect)(T); }
ok((g.cityBank | 0) - acc === amt && amt > 0, "the bag is paid in: it is in the account", [acc, g.cityBank, amt]); ok(!C.cashBags.onYou(), "and he has it no more");
end("brinks-check " + (fr ? "frontier" : "city"));
