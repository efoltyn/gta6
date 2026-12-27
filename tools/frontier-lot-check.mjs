#!/usr/bin/env node
/* tools/frontier-lot-check.mjs — FRONTIER'S LAND LIVES WHERE IT BELONGS.

   The Atlas (a pill at the top of the screen and a dialog holding the land
   market, the builder, a drawn map and the town register) is gone. Each of
   its jobs moved to the system that already does it:
     1. the survey lots are LAND listings in the phone's Zillow, with their
        price, their frontage as the GPS point, and buyable there;
     2. the lot's survey sign carries the verbs (city/interactions.js zone):
        for sale, Buy; yours and bare, Build cabin / apartments / skyscraper;
        built, nothing;
     3. the deed in Zillow offers the same five buildings, and away from the
        lot they set a route there instead;
     4. a town's mayor renames it (text from the platform's own prompt);
     5. CBZ.frontier.destinations() lists towns, lots, homes and landmarks for
        the map.

   Plain Node, no browser: the REAL src/frontier/world.js, places.js, life.js,
   src/city/zillow.js, phone_apps.js and verbword.js in one vm with the
   vendored three r187, a stub arena and a stub interaction registry.

   node tools/frontier-lot-check.mjs   (V=1 prints every pass) */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { steps, stepped } from "./lib/steps-stub.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let passes = 0, fails = 0;
function ok(c, m) { if (c) { passes++; if (process.env.V) console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const src = (rel) => readFileSync(path.join(ROOT, rel), "utf8");

const notes = [], bigs = [];
let waypoint = null, promptAnswer = null;
const zones = [], describes = {};
const hooks = [];
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, WeakSet, Symbol, Error, TypeError, RangeError, Promise, Proxy, Reflect,
  Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray, ArrayBuffer, DataView,
  parseFloat, parseInt, isFinite, isNaN, TextDecoder, TextEncoder, setTimeout, clearTimeout, URLSearchParams };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
ctx.location = { search: "?mode=city&frontier=1" };
const store = {};
ctx.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
ctx.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, exitPointerLock() {} };
ctx.prompt = () => promptAnswer;
vm.createContext(ctx);
vm.runInContext(src("src/vendor/three.r187.js"), ctx, { filename: "three.r187.js" });
vm.runInContext(src("src/city/verbword.js"), ctx, { filename: "verbword.js" });

const A = { root: { add() {} }, elevatorLots: [], lots: [], regions: [], roads: [], center: { x: 0, z: -700 } };
const P = { pos: { x: 0, y: 0, z: -700 }, dead: false };
const g = { mode: "city", state: "playing", cash: 0, cityBank: 0 };
let seed = 1;
const C = Object.assign(ctx.CBZ || (ctx.CBZ = {}), { steps, stepped,
  FRONTIER: true, CONFIG: {}, CITY: {}, game: g, player: P,
  city: { arena: A, note: (s) => notes.push(String(s)), big: (s) => bigs.push(String(s)), addRespect() {}, addCash: (n) => { g.cash += n; } },
  seedStream: () => () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  interactions: {
    registerZone: (z) => { zones.push(z); return z.id; },
    registerFor: (e, o) => { (e._iopts || (e._iopts = [])).push(o); return o.id; },
    describe: (k, fn) => { describes[k] = fn; },
  },
  fullMap: { setWaypoint: (x, z, label) => { waypoint = { x, z, label }; } },
  onUpdateSorted: (o, fn) => hooks.push(fn), onAlways() {}, onUpdate() {},
  cityWorldCommit() {}, cityHudDirty() {}, markCollidersDirty() {},
  cityMakeBuilding: (root, x, z, w, d, n) => ({ storeys: n, w, d, ox: x, oz: z }),
  cityHouse: { furnish() {} }, cityLiftPick() {}, cityLiftBuild() {},
  cityPeds: [], cityMakePed: (x, z, rng, o) => ({ name: o.name, job: o.job, pos: { x, z }, group: {} }),
  cityEcon: { carByName: () => null }, cityMakeCar: () => null,
  govComplexes: [{ cx: -640, cz: -895, def: { name: "Capitol" } }],
});
for (const f of ["src/city/estates.js", "src/city/development.js", "src/world/mountain_carve.js", "src/frontier/world.js", "src/frontier/places.js", "src/frontier/life.js"]) vm.runInContext(src(f), ctx, { filename: f });
const F = C.frontier;
ok(!!F && F.plots.length >= 10, "Frontier loads with its survey (" + (F && F.plots.length) + " lots)");

// ---- 1. the Atlas is gone --------------------------------------------------
const life = src("src/frontier/life.js");
ok(!/ft-open|ft-atlas|KeyU|showModal|<dialog|createElement\(/.test(life), "life.js builds no pill, no dialog, no U key, no DOM");
ok(F.open === undefined && F.pin === undefined, "F.open and F.pin are gone");
ok(!/WORLD LAYERS|ms to build/.test(life), "no build timings shown to players");
ok(/Zillow/.test(life) && !/Atlas/.test(life), "the title says where land is sold, not Atlas");
ok(!/Atlas|press U/.test(src("docs/frontier.md")), "docs/frontier.md no longer sends players to Atlas");

// the world this check stands in: Frontier's towns and a home or two
F.arena = A;
F.towns = F.places.map(([, x, z], i) => ({ id: i, x, z, name: F.name(i) }));
F.homes.push({ cx: -850, cz: -667, building: { name: "Maple Farm", door: { x: -850, z: -674 } } });

// ---- 2. destinations, before the ledger exists ------------------------------
let D = F.destinations();
ok(!A.realty, "listing destinations does not build the ledger early");
ok(D.filter((d) => d.kind === "town").map((d) => d.label).join() === F.towns.map((t) => t.name).join(), "every town is a destination, by its current name");
ok(D.filter((d) => d.kind === "lot").length === F.plots.length, "every survey lot is a destination");
ok(D.some((d) => d.kind === "home" && d.label === "Maple Farm" && d.z === -674), "homes route to their door");
ok(D.some((d) => d.kind === "landmark" && d.label === "Fort Brandt") && D.some((d) => d.kind === "landmark" && d.label === "Capitol"), "Fort Brandt and the government sites are landmarks");
ok(D.every((d) => Number.isFinite(d.x) && Number.isFinite(d.z) && d.label && ["town", "lot", "landmark", "home"].includes(d.kind)), "every destination is {x, z, label, kind}");

// ---- 3. Zillow: the lots are land listings ----------------------------------
for (const f of ["src/city/zillow.js", "src/city/phone_apps.js"]) vm.runInContext(src(f), ctx, { filename: f });
const Z = C.cityZillow, Ap = C.phoneApps;
const [p0, p1, p2] = F.plots;
for (const p of F.plots) {
  const rec = Z.recById(p.id);
  if (!rec) { ok(false, p.id + " is a Zillow listing"); continue; }
  if (p !== p0) continue;
  ok(rec.category === "land" && rec.name === p.label && Z.buyPriceOf(rec) > 0 && Math.abs(Z.buyPriceOf(rec) - p.price) <= 500, p.label + ": land, named, priced by the market (" + Z.buyPriceOf(rec) + " for a " + p.price + " survey)");
  ok(rec.lot.survey === p && rec.lot.building.door.x === p.front.x && rec.lot.building.door.z === p.front.z, "the deed knows its survey and its frontage");
  ok(rec.lot.postAt === p.post, "the owner's address post stands by the sign");
}
ok(F.plots.every((p) => Z.recById(p.id)), "every survey lot is a Zillow listing");
const land = Ap.zillowList("land", "nearest");
const ids = new Set(land.map((it) => it.id));
ok(F.plots.every((p) => ids.has("zl:" + p.id)), "the phone's Land tab lists every survey lot (" + land.length + " rows)");
let it0 = Ap.zillowGet("zl:" + p0.id);
ok(it0.badge === "LAND" && it0.name === p0.label && it0.canBuy && !it0.owned, "a lot reads as buyable land: " + it0.name + " " + it0.price);
ok(it0.x === p0.front.x && it0.z === p0.front.z, "its GPS point is the frontage, not the middle of the lot");
ok(it0.actions === null, "a lot you do not own offers no deed actions");

// ---- 4. the survey sign: buy, then build ------------------------------------
const zone = zones.find((z) => z.id === "frontier-lot");
ok(!!zone && zone.kind === "frontier-lot" && typeof describes["frontier-lot"] === "function", "the survey sign is a registered interaction zone with a card title");
const at = (p) => { P.pos.x = p.sign.x - p.nx * 2; P.pos.z = p.sign.z - p.nz * 2; };
const opts = (t) => zone.options.filter((o) => !o.canShow || o.canShow(t, {}));
const VW = ctx.CBZ.cityVerbWord;
at(p0);
let t = zone.find(P.pos.x, P.pos.z);
ok(t && t.plot === p0 && t.name === p0.label, "standing at the sign finds its lot");
ok(!zone.find(p0.sign.x + 9, p0.sign.z + 9), "nine metres off, nothing");
let o = opts(t);
ok(o.length === 1 && o[0].id === "frontier-lot-buy" && o[0].slot === "e", "for sale: one verb, Buy, on E");
const ask0 = Z.buyPriceOf(p0.id), ask0s = "$" + ask0.toLocaleString("en-US");
ok(VW(o[0].label(t)) === "Buy " + ask0s, "it reads " + VW(o[0].label(t)));
ok(describes["frontier-lot"](t).note === "land for sale, " + ask0s, "the card says what it is and what it costs");
g.cash = 0; notes.length = 0;
o[0].onSelect(t);
ok(!Z.isOwned(p0.id) && notes.includes("Need " + ask0s + " to close."), "no money, no deed (the ledger says what it needs)");
g.cash = ask0;
o[0].onSelect(t);
ok(Z.isOwned(p0.id) && g.cash === 0, "with the money, E buys it through the ledger");
o = opts(t);
ok(o.length===1 && o[0].id==="frontier-lot-build" && o[0].slot==="e", "one Build verb opens the plans");
o=o[0].next(t);
ok(o.map(x=>x.id).join()==="frontier-lot-build-0,frontier-lot-build-1,frontier-lot-build-2,frontier-lot-build-3,frontier-lot-build-4","Build shows all surface options in stable save order");
ok(o.map(x=>x.label).join(" | ")==="Cabin $450 | Apartments $5,500 | Skyscraper $32,000 | Mansion $14,500 | Glass Tower $46,500","exact prices");
g.cash = 100; notes.length = 0;
o[0].fn();
ok(!p0.building && notes.includes("Bring $450 in cash"), "short of cash, nothing is built");
g.cash = 1000;
o[0].fn();
ok(p0.building && p0.building.storeys === 1 && F.data.deeds[0] === 0 && g.cash === 550, "the cabin goes up and the deed remembers it");
ok(opts(t).length === 0, "built: the sign has nothing left to offer");
ok(describes["frontier-lot"](t).note === "yours, 1 floor", "the card says it is yours: " + describes["frontier-lot"](t).note);
it0 = Ap.zillowGet("zl:" + p0.id);
ok(it0.owned && !it0.canBuildHangar && !it0.canBuildGarage, "built on: Zillow no longer offers a hangar or a garage there");
ok(/Juniper East Cabin, 1 floor\./.test(it0.blurb), "the deed says what stands on it: " + it0.blurb);
ok(Array.isArray(it0.actions) && it0.actions.length === 0, "and offers no more buildings");

// ---- 5. Zillow: buy from anywhere, build from the deed -----------------------
P.pos.x = 0; P.pos.z = -700; g.cash = 100000; waypoint = null;
let r = Ap.zillowBuy("zl:" + p1.id);
ok(r.ok && Z.isOwned(p1.id), "the phone buys a lot from anywhere: " + r.msg);
ok(waypoint && waypoint.x === p1.front.x && waypoint.z === p1.front.z, "and routes you to its sign");
let it1 = Ap.zillowGet("zl:" + p1.id);
ok(it1.canBuildHangar, "bare land you own still takes a hangar");
ok(it1.actions && it1.actions.map((a) => a.label).join(" | ") === "Build Cabin ($450) | Build Apartments ($5,500) | Build Skyscraper ($32,000) | Build Mansion ($14,500) | Build Glass Tower ($46,500)", "the deed offers the three buildings: " + (it1.actions || []).map((a) => a.label).join(" | "));
waypoint = null;
r = it1.actions[2].run();
ok(!r.ok && !p1.building && waypoint && waypoint.label === p1.label && waypoint.x === p1.front.x, "away from the lot the button routes there: " + r.msg);
at(p1);
r = Ap.zillowGet("zl:" + p1.id).actions[2].run();
ok(r.ok && p1.building && p1.building.storeys === 24 && g.cash === 100000 - Z.buyPriceOf(p1.id) - 32000, "at the lot the deed builds the skyscraper: " + r.msg);
ok(A.elevatorLots.length === 1, "the tower gets its lift");

// ---- 6. destinations know your land ----------------------------------------
D = F.destinations();
const d0 = D.find((d) => d.kind === "lot" && d.label === p0.label), d1 = D.find((d) => d.kind === "lot" && d.label === p1.label), d2 = D.find((d) => d.kind === "lot" && d.label === p2.label);
ok(d0.owned && d0.built === "Cabin" && d1.owned && d1.built === "Skyscraper", "owned lots say so, with what stands on them");
ok(!d2.owned && !d2.built && d2.x === p2.front.x, "a lot for sale is just a lot, routed to its sign");

// ---- 7. the mayor renames his town ------------------------------------------
P.pos.x = 0; P.pos.z = -700;
F.life();
hooks.forEach((fn) => fn(1 / 60));
const mayor = F.towns[0].mayor;
const verb = mayor && (mayor._iopts || []).find((x) => x.id === "frontier-rename-town");
ok(!!verb, "every mayor carries the rename verb (" + F.towns.filter((t) => t.mayor && t.mayor._iopts).length + " of " + F.towns.length + ")");
ok(verb.canShow(mayor, {}) && VW(verb.label(mayor)) === "Rename Juniper", "in Juniper, its mayor offers: " + VW(verb.label(mayor)));
promptAnswer = null; verb.onSelect(mayor, {});
ok(F.towns[0].name === "Juniper", "a cancelled prompt changes nothing");
promptAnswer = "   "; notes.length = 0; verb.onSelect(mayor, {});
ok(F.towns[0].name === "Juniper" && notes.includes("A town needs a name"), "a blank name is refused");
promptAnswer = "Pine Hollow <b>"; notes.length = 0; verb.onSelect(mayor, {});
ok(F.towns[0].name === "Pine Hollow b" && mayor.job === "Mayor of Pine Hollow b" && notes.includes("Welcome to Pine Hollow b"), "the new name is cleaned and taken: " + F.towns[0].name);
ok(JSON.parse(store.CBZ_FRONTIER_SURVEY_1).names[0] === "Pine Hollow b", "and saved");
ok(VW(verb.label(mayor)) === "Rename Pine Hollow b", "the verb follows the new name");
ok(F.destinations().find((d) => d.kind === "town" && d.x === 0 && d.z === -700).label === "Pine Hollow b", "the map's destination follows it too");
P.pos.x = 400;
ok(!verb.canShow(mayor, {}), "away from the town, no rename");
P.pos.x = 0; mayor.dead = true;
ok(!verb.canShow(mayor, {}), "a dead mayor renames nothing");

console.log((fails ? "FAIL" : "ok") + " frontier-lot-check: " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
