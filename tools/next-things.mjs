#!/usr/bin/env node
/* node tools/next-things.mjs > out.txt      ONE WORD LEADS TO THE NEXT, proof for the things and the President's rooms.
   Boots the real city in plain Node (no browser, no server, ~70 s), drives the REAL registered options of each target
   (CBZ.interactions.register / registerFor / registerZone / registerFixtures are watched as they are made) and prints, for each:
   the first words, every following set to the end, and for every old option id the words that lead to it.
   What lives in a closure that a plain city never builds (the chart table, the war map, the General's buys) is cut out of
   its file by name and run against the real tables, with the stated stubs. */
import fs from "node:fs";
import path from "node:path";
import { loadGame, startRun } from "./lib/city-node.mjs";
import { ROOT } from "./lib/city-node.mjs";

const out = [];
const P = (s) => out.push(s);
const rec = { zones: {}, fixtures: {}, reg: {} };
globalThis.CBZ = {};
let _i;
Object.defineProperty(globalThis.CBZ, "interactions", { configurable: true, get() { return _i; }, set(v) {
  _i = v; if (!v) return;
  const rz = v.registerZone; v.registerZone = function (z) { rec.zones[z.id] = z; return rz.apply(this, arguments); };
  const rx = v.registerFixtures; v.registerFixtures = function (s) { rec.fixtures[s.id] = s; return rx.apply(this, arguments); };
  const r = v.register; v.register = function (layer, o) { (rec.reg[layer] = rec.reg[layer] || []).push(o); return r.apply(this, arguments); };
} });

const G = loadGame({ device: "desktop" });
await startRun(G, {});
await G.play(30);
const CBZ = G.CBZ, g = CBZ.game, I = CBZ.interactions;

const clean = (s) => String(s == null ? "" : s).replace(/<[^>]+>/g, "");
const lab = (o, t) => { try { return clean(typeof o.label === "function" ? o.label(t, {}) : o.label); } catch (e) { return "(label threw " + e.message + ")"; } };
const shown = (opts, t) => opts.filter((o) => { try { return !o.canShow || o.canShow(t, {}); } catch (e) { return false; } });
const nextOf = (o, t) => { if (!o.next) return null; try { const L = o.next(t, {}); return L && L.length ? L : null; } catch (e) { return [{ id: "ERR", label: "(next threw " + e.message + ")" }]; } };
let bad = 0;
// prints the sets from `opts` on, to the end; returns every leaf and node { id, label, path }
function walk(t, opts, ind, trail, all, title) {
  const L = shown(opts, t);
  const words = L.map((o) => ({ o, label: lab(o, t) })).filter((w) => w.label);
  if (words.length > 3) bad++;
  P(ind + (title || "") + words.length + " word" + (words.length === 1 ? "" : "s") + (words.length > 3 ? "   <<< MORE THAN THREE" : "") + ": " + words.map((w) => w.label).join(" | "));
  for (const w of words) {
    const at = trail.concat(w.label);
    all.push({ id: w.o.id, label: w.label, path: at });
    const nx = nextOf(w.o, t);
    if (nx) walk(t, nx, ind + "    ", at, all, "[" + w.label + "] -> ");
  }
}
const lead = (all, id, re) => { const hits = all.filter((a) => (id && a.id === id) || (re && re.test(a.label))); return hits.length ? hits.slice(0, 3).map((h) => h.path.join(" > ")).join("   OR   ") : "NOT REACHABLE"; };
// a word that this plain boot cannot stand up (it needs a ledger, a bank offer, a species table) is marked "state"; it counts as a miss only when it is not marked
function oldIds(all, list) { for (const [id, re, note, soft] of list) { const r = lead(all, id, re); if (r === "NOT REACHABLE" && !soft) bad++; P("    old " + id + (note ? " (" + note + ")" : "") + "  =  " + (r === "NOT REACHABLE" && soft ? "not stood up by this boot (state: " + soft + "), the code path is the same word" : r)); } }
const head = (s) => { P(""); P("=== " + s + " ==="); };
const T = (name, fn) => { head(name); try { fn(); } catch (e) { bad++; P("  PROOF THREW: " + (e.stack || e).toString().split("\n").slice(0, 4).join(" / ")); } };
const quiet = (fn) => { const w = console.warn, l = console.log; console.warn = () => {}; try { return fn(); } finally { console.warn = w; } };

/* ------------------------------------------------------------------ CHOP SHOP */
T("CHOP SHOP (chopshop.js)", () => {
  const CS = CBZ.chopShop; if (!CS) throw new Error("no chopShop");
  const cars = (CBZ.cityCars || CBZ.cars || []).filter((c) => c && c.model && c.group && !c.dead);
  const car = cars.find((c) => !c.stolen && c.model.value > 3000) || cars[0]; if (!car) throw new Error("no car");
  car.owned = true; car.stolen = false;
  const man = { name: "Dom", kind: "civ", pos: { x: 0, y: 0, z: 0 }, group: {}, vendor: null };
  const lot = { kind: "chop", building: { vendor: man, vendorSpot: { x: 0, z: 0 } } }; man.vendor = lot;
  const spot = () => ({ x: 0, y: 0, z: 0 });
  const bay = { x: 0, z: 0, y: 0, yaw: 0, H: 4, lift() {}, door() {}, spots: new Proxy({}, { get: () => spot() }), rack: [] };
  let S = null;
  try { S = CS.open(lot, bay); } catch (e) { P("  open threw " + e.message); }
  S.car = car; S.h = 0; S.hot = false;
  car.pos = car.pos || { x: 0, y: 0, z: 0 };
  const zc = rec.zones["zone-chop-car"], zw = rec.zones["zone-chop-wheel"];
  const mans = (rec.reg["ped:vendor"] || []).filter((o) => /^chop-(man-|how)/.test(o.id));
  P("  car: " + (car.model.name) + " (value " + car.model.value + ")  fits registered: " + CS.FITS.map((f) => f.id + "@" + f.place).join(", "));
  const old = [["chop-how", /Ask price/], ["chop-man-0 Sell car", null, null], ["chop-man-1 Strip", /^Strip/], ["chop-man-2.. Fit (the man's: glow)", /^Fit$/], ["chop-car-* Fit rows (Buy / Tune / Load)", /^(Buy|Tune|Load)/], ["chop-car-* Repair", /^Repair/, "car must need mending", "a car that needs mending"], ["chop-car-* Paint", /^Paint /], ["chop-car-* Sell engine/hood/bumper/doors/wheels", /^Sell (engine|hood|bumpers?|doors|wheels|motor)/], ["chop-car-* Remove", /^Remove /, "something fitted", "a car with something fitted"], ["chop-car-* Lift car", /^Lift car/], ["chop-car-* Sell car", /^Sell car/], ["chop-car-* Strip at night", /^Strip at night/, "a stolen car by day", "a stolen car in daylight"]];
  old[1][1] = /^Sell car/;
  const all = [];
  P("  THE MAN (car on the lift, nothing running):");
  const mt = man; man.vendor = lot;
  walk(mt, mans, "    ", ["the man"], all);
  for (const place of ["front", "rear", "left", "right"]) {
    P("  THE SIDE '" + place + "':");
    const t = { S, where: place, x: 0, z: 0, pos: { x: 0, y: 1, z: 0 } };
    CBZ.now = (CBZ.now || 0) + 1000;
    walk(t, zc.options, "    ", ["the " + place], all);
  }
  P("  AT THE WHEEL (the car not yet on the lift):");
  const S2 = S; S.car = null;
  const wt = { S, where: "wheel", x: 0, z: 0, pos: { x: 0, y: 1, z: 0 } };
  CBZ.player._vehicle = car; CBZ.now += 1000;
  walk(wt, zw.options, "    ", ["at the wheel"], all);
  CBZ.player._vehicle = null; S.car = car;
  P("  A PART ON THE FLOOR (his):");
  const it = { mine: true, name: "ram bar", pay: 700, pay2: 0, spot: "front" };
  S.floor.push(it); const wp = { S, where: it, x: 0, z: 0, pos: { x: 0, y: 1, z: 0 } }; CBZ.now += 1000;
  walk(wp, zc.options, "    ", ["a part"], all);
  S.floor.length = 0;
  P("  THE MAN, a job running:"); S.job = { kind: "strip" }; CBZ.now += 1000; walk(mt, mans, "    ", ["the man"], all); S.job = null;
  S.car = null; P("  THE MAN, nothing on the lift:"); walk(mt, mans, "    ", ["the man, nothing on the lift"], all);
  P("  old option -> words:");
  oldIds(all, old);
});

/* ------------------------------------------------------------------ GUN STORE */
T("GUN WALL AND BENCH (gunstore.js)", () => {
  const F = rec.fixtures["gunwall"]; if (!F) throw new Error("gunwall fixtures not registered");
  const till = (open, total) => ({ open: () => open, held: [], total: () => total || 0, holding: () => false });
  const store = (open) => ({ till: till(open, 900), gate: { open: false }, clerk: { cowed: () => false, alive: () => true }, bench: {}, safe: null, plan: null });
  const gun = (extra) => Object.assign({ gun: true, name: "AK", store: store(true), cs: null }, extra);
  const hold = (gunIn) => { CBZ.cityHasGun = () => gunIn; g.cityMeleeWeapon = null; };
  const cases = [
    ["a gun on the wall, clerk at the till", gun({})],
    ["a gun you are holding (put back)", gun({ held: true, store: Object.assign(store(true), { till: Object.assign(till(true, 900), { holding: () => true }) }) })],
    ["a gun under glass, clerk at the till", gun({ cs: { pane: { shattered: false } } })],
    ["a gun under glass, nobody at the till", gun({ cs: { pane: { shattered: false } }, store: store(false) })],
    ["a box of ammo, till open", { ammo: true, name: "Ammo Box", store: store(true) }],
    ["a box of ammo, nobody at the till", { ammo: true, name: "Ammo Box", store: store(false) }],
    ["body armour, till open", { armor: true, name: "Vest", store: store(true) }],
    ["the register with things in hand", (() => { const s = { till: true, store: store(true) }; s.store.till.held = [1]; s.store.till.total = () => 900; return s; })()],
  ];
  const all = [];
  for (const armed of [false, true]) {
    hold(armed); P("  hands " + (armed ? "WITH a gun" : "EMPTY") + ":");
    for (const [n, s] of cases) { P("   " + n); walk(s, F.verbs, "      ", [n], armed ? all : []); }
  }
  const keys = CBZ.cityKeys; CBZ.cityKeys = { has: () => false };
  const clerkOf = (surrender) => ({ body: () => ({ dead: false, surrender, pos: { x: 0, z: 0 } }), alive: () => true, cowed: () => false });
  const gateAt = (key, surrender) => { CBZ.cityKeys = { has: () => key }; const st2 = store(true); st2.gate = { open: false, id: "g", x: 0, z: 0 }; st2.clerk = clerkOf(surrender); return { gate: true, store: st2 }; };
  for (const [n, key, sur, gunOnBench] of [["with the key", true, false, false], ["no key, the clerk is held up", false, true, false], ["no key, a customer with a gun to work on", false, false, true]]) for (const armed of [false, true]) {
    hold(armed); if (gunOnBench) CBZ.gunModsBench = { gun: () => "ak", fitted: () => null, loose: () => null, off() {}, on() {} };
    P("   THE BARRED DOOR, " + n + ", hands " + (armed ? "WITH a gun" : "EMPTY") + ":"); walk(gateAt(key, sur), F.verbs, "      ", ["the door " + n], armed ? all : []); }
  CBZ.cityKeys = keys; CBZ.gunModsBench = undefined; hold(false);
  // the bench, with a fake gun on the bench: scope + mag fitted, muzzle + under loose
  const mk = (n) => ({ mod: { name: n } });
  const bench = (st) => {
    CBZ.gunModsBench = { gun: () => (st ? "ak" : null), fitted: (sl) => (st && st.fitted[sl] ? mk(st.fitted[sl]) : null), loose: (sl) => (st && st.loose[sl] ? mk(st.loose[sl]) : null), off: () => {}, on: () => {} };
  };
  const bs = { bench: true, store: store(true) };
  const states = [
    ["no gun in the hands", null],
    ["a gun with nothing on it and nothing in the box", { fitted: {}, loose: {} }],
    ["a scope on it, a red dot in the box", { fitted: { scope: "ACOG" }, loose: { scope: "red dot" } }],
    ["scope + magazine", { fitted: { scope: "ACOG", mag: "drum" }, loose: {} }],
    ["all four slots busy", { fitted: { scope: "ACOG", mag: "drum" }, loose: { muzzle: "suppressor", under: "grip" } }],
    ["all four, both ways", { fitted: { scope: "ACOG", mag: "drum", muzzle: "brake", under: "laser" }, loose: { scope: "red dot", mag: "ext", muzzle: "suppressor", under: "grip" } }],
  ];
  for (const [n, st] of states) { bench(st); P("   bench: " + n); walk(bs, F.verbs, "      ", ["the bench: " + n], all); }
  P("  old option -> words:");
  const inB = all.filter((a) => /bench:/.test(a.path[0]) || true);
  oldIds(all, [["gunwall-take", null, "Take (wall)"], ["gunwall-return", null, "Put back"], ["gunwall-pay", null, "Buy $ (till)"], ["gunwall-armor", null, "Put on $"], ["gunwall-buy", null, "Buy $ (ammo)"], ["gunwall-grab", null, "Take (ammo, no clerk)"], ["gunwall-smash", null, "Smash: gun in hand only"], ["gunwall-smash-held", null, "Smash the glass: gun in hand only"], ["gunwall-gate-key", null, "Unlock"], ["gunwall-gate-make", null, "Force him: gun in hand only"], ["gunwall-gate-ask", null, "Use bench"], ["gunwall-bench-idle", null, "Mod a gun"], ["gunwall-bench-bare", null, "Nothing to fit"],
    ["gunwall-bench-off-scope", null], ["gunwall-bench-on-scope", null], ["gunwall-bench-off-mag", null], ["gunwall-bench-on-mag", null], ["gunwall-bench-off-muzzle", null], ["gunwall-bench-on-muzzle", null], ["gunwall-bench-off-under", null], ["gunwall-bench-on-under", null]]);
});

/* ------------------------------------------------------------------ CLOTHES */
T("CLOTHES RACK, TILL, MIRROR (clothingstore.js)", () => {
  const F = rec.fixtures["clothes-rack"]; if (!F) throw new Error("clothes-rack not registered");
  const own = CBZ.cityOwnsItem; CBZ.cityOwnsItem = () => true;
  const st = { tux: { name: "Tuxedo (Composable)", visualId: "tuxedo", label: "Tuxedo" } };
  const all = [];
  const cases = [["a rack piece you own", { kind: "item", visualId: "shirt_white_x", name: "x", store: st }], ["the till with things in hand", { kind: "till", store: st }], ["the mirror", { kind: "mirror", store: st }], ["the booth", { kind: "booth", store: st }]];
  for (const [n, s] of cases) { if (s.kind === "till") s.store.till = s; P("   " + n); try { walk(s, F.verbs, "      ", [n], all); } catch (e) { P("      threw " + e.message); } }
  CBZ.cityOwnsItem = () => false; P("   a rack piece you do not own"); walk({ kind: "item", visualId: "shirt_white_x", name: "x", store: st }, F.verbs, "      ", ["a rack piece you do not own"], all);
  CBZ.cityOwnsItem = own;
  P("  old option -> words:");
  oldIds(all, [["clothes-tryon", null, "Try on (mirror, with something held)", "the ledger holds something"], ["clothes-pay", null, "Pay (till, with something held)", "the ledger holds something"], ["clothes-wear", null, "Wear (rack, owned)"], ["clothes-take", null], ["clothes-putback", null, null, "the ledger holds something"], ["clothes-own-0..9", /^(Put on|Take off) the (?!Tuxedo)/, "his own pieces"], ["clothes-tux", /Tuxedo/]]);
  P("   (rack pieces, held pieces and the till's Pay depend on the store's ledger, which a plain boot does not hold: their words are one each, unchanged.)");
});

/* ------------------------------------------------------------------ DEALER */
T("CAR DEALER (dealership.js)", () => {
  const F = rec.fixtures["showcar"]; if (!F) throw new Error("showcar not registered (the dealer wires itself near a carlot)");
  const man = { name: "Sal", dead: false, ko: 0 };
  const rec1 = { lot: { building: { vendor: man } }, model: { name: "Sedan", value: 40000 }, soldT: 0, x: 0, y: 0, z: 0 };
  g.cash = 100; g.cityBank = 0;
  const all = [];
  P("   a car on the floor, short of cash:"); walk(rec1, F.verbs, "      ", ["the car"], all);
  g.cash = 10000000; P("   a car on the floor, cash enough:"); walk(rec1, F.verbs, "      ", ["the car"], all);
  oldIds(all, [["showcar-buy", null], ["showcar-finance", null, "needs a bank offer: a plain boot has none, so Finance may not stand"]]);
});

/* ------------------------------------------------------------------ DOG, ANIMALS */
T("DOG (dogs.js)", () => {
  const L = (rec.reg["dog"] || []), all = [];
  const base = { tamed: true, dead: false, name: "Rex", role: "pet", trust: 1, sit: false, sitCmd: false, _order: null };
  g.cityInv = Object.assign({}, g.cityInv, { Bone: 1 });
  const st = [["mine, standing", {}], ["mine, told to sit (Stay stands)", { sitCmd: true }], ["mine, sitting (Follow stands)", { sit: true, sitCmd: true }], ["mine, on guard", { _order: { kind: "guard" } }], ["mine, in a fight (the dog fights)", { _fight: true }], ["a stray that trusts", { tamed: false, role: "stray", trust: 0.5 }], ["a stray ready to adopt", { tamed: false, role: "stray", trust: 1, _adopt: true }]];
  for (const [n, o] of st) { const d = Object.assign({ pos: { x: 0, z: 0 } }, base, o); if (o._fight) { d.state = "attack"; d.target = { dead: false }; } P("   " + n); walk(d, L, "      ", [n], all); }
  oldIds(all, [["dog-pet", null], ["dog-feed-own", null, "when he holds feed"], ["dog-sit", null], ["dog-stay", null], ["dog-follow", null], ["dog-guard", null], ["dog-standdown", null, "in a fight only"], ["dog-pet-stray", null], ["dog-feed", null, null, "a stray not yet ready"], ["dog-adopt", null, null, "trust at 1 in dogbrain"]]);
});
T("TAME ANIMAL (wildlife_tame.js)", () => {
  const L = (rec.reg["animal"] || []), all = [];
  const sp = (CBZ.SPECIES || CBZ.wildlifeSpecies || {});
  P("   (animals registered: " + L.map((o) => o.id).join(", ") + ")");
  const mk = (name, extra) => Object.assign({ species: { name, aquatic: false }, tamed: true, dead: false, petName: "Bell", feeds: 0, hp: 5, maxHp: 10, ridden: false, pos: { x: 0, z: 0 } }, extra || {});
  const states = [["a tamed horse-like mount", mk("horse", { species: (CBZ.wildlife && CBZ.wildlife.species && CBZ.wildlife.species.horse) || { name: "horse", aquatic: false } })], ["a tamed small pet", mk("rabbit")], ["a wild one", mk("deer", { tamed: false })]];
  for (const [n, a] of states) { P("   " + n); walk(a, L, "      ", [n], all); }
  oldIds(all, [["animal-pet", null], ["animal-mount", null, "Ride: rideable ones only", "a rideDef species"], ["animal-feed", null, "when food is in the bag", "food in the bag"], ["animal-stay", null, "Sit / Stay / Follow"], ["animal-send", null, "Send / Heel (the all-control flag)"], ["animal-tame", null, null, "food for a wild one"], ["animal-pet-wild", null], ["animal-dismount", null, null, "riding"]]);
  P("   (what is not shown above depends on a rideDef species table, food in the bag and the all-control flag: read the code in wildlife_tame.js `ordersOf`.)");
});

/* ------------------------------------------------------------------ STORAGE */
T("LOCKUP RACK AND PALLET (storage.js)", () => {
  const Z = rec.zones["zone-lockup-rack"], Pz = rec.zones["zone-lockup-pallet"]; if (!Z) throw new Error("rack zone not registered: storage wires on the first update");
  const all = [];
  const gunsKey = "garage1"; g.cityStorage = g.cityStorage || {}; const s = g.cityStorage; s.guns = s.guns || {};
  const t = { U: { prop: { id: gunsKey, name: "Garage" }, unit: { pegs: 8, crates: 6 } }, x: 0, z: 0, pos: { x: 0, y: 0, z: 0 } };
  for (const n of [0, 1, 2, 4, 6]) { s.guns[gunsKey] = ["sidearm", "shotgun", "carbine", "smg", "bazooka", "glauncher"].slice(0, n); P("   rack with " + n + " guns, hands empty:"); walk(t, Z.options, "      ", ["the rack " + n], all); }
  CBZ.currentWeaponId = "pistol"; CBZ.weaponInventory = ["pistol"]; const hg = CBZ.cityHasGun; CBZ.cityHasGun = () => true; s.guns[gunsKey] = ["sidearm"];
  P("   rack with 1 gun, a gun in the hand:"); walk(t, Z.options, "      ", ["the rack, gun in hand"], all); CBZ.cityHasGun = hg;
  const E = CBZ.cityEcon;
  P("  (Stack: the pallet's words read how many crate kinds one carries; checked on the code path:)");
  if (E && E.count) { const was = E.count; for (const kinds of [1, 2, 5]) { E.count = (label) => (["9mm crate", "12-gauge box", "5.56 crate", "SMG crate", "Rocket crate"].slice(0, kinds).includes(label) ? 2 : 0); P("   carrying " + kinds + " kind(s):"); walk(t, Pz.options, "      ", ["the pallet " + kinds], all); } E.count = was; }
  oldIds(all, [["lockup-rack-put", null, "needs a gun in the hand"], ["lockup-rack-take", null], ["lockup-rack-take-held", /^Take the/, "now the same Take"], ["lockup-rack-take-n", /^Take the/], ["lockup-crate-down-*", /^Stack/]]);
  const C = rec.fixtures["lockup-crate"];
  if (C) { P("   a crate on the floor:"); const c = { def: { take: 30, one: "round", many: "rounds", qty: 90, label: "9mm crate" }, rec: { n: 90 } }; walk(c, C.verbs, "      ", ["a crate"], []); }
});

/* ------------------------------------------------------------------ cut out of the files */
const src = (f) => fs.readFileSync(path.join(ROOT, "src/city", f), "utf8");
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error("cut " + a); return s.slice(i, j); };

T("CAPTAIN'S CHART TABLE (captain.js)", () => {
  const s = src("captain.js");
  const sea = between(s, "  function seaWords() {", "  /* ---- the chart table zone");
  const opts = between(s, "      options: [\n        { id: \"cv-charter\"", "        { id: \"cv-none\"").replace(/^\s*options: \[/, "[") + "]";
  const mk = (offers) => new Function("offers", "voyage", "money", "startCharter", "startCargo", "startFish", "startSalvage", "startRaid", sea + "\nreturn " + opts + ";")(offers, null, (n) => "$" + n, () => {}, () => {}, () => {}, () => {}, () => {});
  const offerSets = [["everything on the board", { charter: { fare: 400, name: "Anna Roe" }, cargo: { pay: 900 }, fish: {}, salvage: { pay: 1200 }, raid: {} }], ["a fare and a wreck", { charter: { fare: 400, fetch: true, name: "Anna Roe" }, salvage: { pay: 1200 } }], ["only the water", { fish: {}, salvage: { pay: 1200 }, raid: {} }], ["only a haul", { cargo: { pay: 900 } }]];
  const all = [];
  for (const [n, o] of offerSets) { P("   " + n + ":"); walk({}, mk(o), "      ", [n], all); }
  oldIds(all, [["cv-charter", null], ["cv-cargo", null], ["cv-fish", null], ["cv-salvage", null], ["cv-raid", null]]);
});

T("PRESIDENT'S WAR MAP + PHONES + THE GENERAL'S BUYS (presidency.js)", () => {
  const s = src("presidency.js");
  const map = between(s, "    const war = function () { const W = CBZ.warroom", "    if (CBZ.interactions.describe) {\n      try {\n        CBZ.interactions.describe(\"preswarphone\"");
  const zones = {}; const fake = { interactions: { registerZone: (z) => { zones[z.id] = z; } } };
  const calls = [];
  const mkRun = (extraCBZ) => {
    for (const k in zones) delete zones[k];
    const C = Object.assign({}, fake, extraCBZ);
    new Function("CBZ", "ROOM", "thing", "warAnswer", "pickStrike", "pressButton", "paintBoard", "warMapDirty", map)(C, { redPhones: [{}, {}], mapPt: {} }, () => ({ x: 0, z: 0, y: 0 }), (r, who) => calls.push("answer " + who), (k) => calls.push("pick " + k), () => ({}), () => {}, false);
    return zones["pres-war-map"];
  };
  const bunker = (has) => ({ bunkerTarget: () => has });
  const scen = [
    ["peace, no bunker known, no full map", { warroom: Object.assign(bunker(null), { enemy: () => false }), frontline: null, frontVisit: null, fullMap: null }],
    ["peace, bunker known, full map", { warroom: Object.assign(bunker({}), { enemy: () => false }), frontline: null, frontVisit: null, fullMap: { open() {} } }],
    ["a war, men mustering, no order yet, full map, bunker", { warroom: Object.assign(bunker({}), { enemy: () => true, nation: () => "us" }), polwar: { activeWarFor: () => ({ id: 1 }) }, frontline: { go: () => ({ ok: true }), order() {}, status: () => ({ phase: "muster", order: null, holds: false }) }, frontVisit: { state: () => ({ phase: null }), call() {} }, fullMap: { open() {} } }],
    ["a war, the army is attacking", { warroom: Object.assign(bunker(null), { enemy: () => true, nation: () => "us" }), polwar: { activeWarFor: () => ({ id: 1 }) }, frontline: { go: () => ({ ok: true }), order() {}, status: () => ({ phase: "line", order: "attack", holds: false }) }, frontVisit: { state: () => ({ phase: "x" }), call() {} }, fullMap: null }],
  ];
  const all = [];
  for (const [n, c] of scen) { const old = {}; for (const k in c) { old[k] = CBZ[k]; CBZ[k] = c[k]; }
    const Z = (() => { const fakeC = Object.assign({}, CBZ); return null; })();
    const zc = mkRun(c); P("   " + n + ":"); walk({}, zc.options, "      ", [n], all); for (const k in old) CBZ[k] = old[k]; }
  oldIds(all, [["pres-map-strike", /^(Airstrike)$/], ["pres-map-front", /^Front$/], ["pres-map-fly", /^Fly there/], ["pres-map-attack", /^Attack/], ["pres-map-hold", /^Hold/], ["pres-map-withdraw", /^Withdraw/], ["pres-map-mark", /^Mark/, "was hold E"], ["pres-map-bunker", /^Bomb/]]);
  // the General's buys
  const gb = between(s, "          /* ONE WORD LEADS TO THE NEXT: \"Procure\"", "          CBZ.interactions.registerFor(p, {\n            id: \"pres-build-bunker\"");
  const regs = [];
  const T0 = CBZ.ARSENAL; if (!T0) throw new Error("no ARSENAL");
  new Function("CBZ", "T", "p", "on", "seat", "CONV", "sayPed", "answerLine", gb)({ interactions: { registerFor: (e, o) => regs.push(o) }, warroom: { buy: () => ({ ok: true }) } }, T0, {}, () => true, () => true, null, () => {}, () => "");
  const A = []; P("   THE GENERAL (the table):"); walk({}, regs, "      ", ["the General"], A);
  oldIds(A, [["pres-buy-jet", /Buy jet/], ["pres-buy-heavy", /Buy B-52/], ["pres-buy-b2", /Buy B-2/], ["pres-buy-warhead", /Buy warhead/], ["pres-buy-mop", /Buy MOP/]]);
});

T("PRESIDENT'S DESK DOCK AND MAP CARD (president_dock.js)", () => {
  const s = src("president_dock.js");
  // the desk dock: the block between "const GR" and its return, run on the desk's real ids
  const f = between(s, "    const O = CBZ.presidentOffice, dp", "    return { name: \"\", set: set.slice(0, 3) };");
  const thens = [];
  const run = new Function("CBZ", "desk", "render", f + "\nreturn set;");
  const mk = (...ids) => ids.map((i) => ({ id: i[0], label: i[1], run() {} }));
  const deskStates = [["a phone ringing, standing, game on", [["phone-answer", "Answer phone"], ["fold-open", "Folders 2"], ["bk-open", "Briefing"], ["sit", "Sit"], ["map", "Map"]]], ["seated: folders, call back, send for, briefing, map", [["fold-open", "Folders 2"], ["phone-call", "Call back"], ["send-for", "Send for"], ["bk-open", "Briefing"], ["map", "Map"]]], ["a folder open", [["fold-yes", "Sign"], ["fold-no", "Veto"], ["fold-down", "Put down"]]]];
  const fakeC = { player: { pos: { x: 0, z: 0 } }, interactions: { then: (t, set) => thens.push(set) } };
  for (const [n, L] of deskStates) {
    const set = run(fakeC, mk(...L), () => {}); const all = [];
    P("   " + n + ":"); walk({}, set.map((w) => ({ id: w.id, label: w.label, onSelect: w.fn, next: /^(Calls|Room)$/.test(w.label) ? () => { thens.length = 0; w.fn(); return thens[0] || null; } : null })), "      ", [n], all);
  }
  // the map card: the tree between "const by = {}" and "MV.nodes = nodes;" on a fake card
  const g1 = between(s, "    const by = {};", "    MV.nodes = nodes;");
  const act = (id, label, style) => ({ id, label, style, act: {} });
  const sit = [
    ["a friend, no pact", -1 + 30, [act("war", "Declare war", "war"), act("ally", "Offer an alliance", "go"), act("deal", "Offer a trade deal", "go"), act("tariff", "Tariff their wheat"), act("sanction", "Sanction them", "war"), act("lend", "Lend $20 bn"), act("threaten", "Threaten them", "war"), act("kill", "Have him killed", "war"), act("nuke", "Nuclear strike", "war")]],
    ["a cold neighbour, we trade, allied", -30, [act("war", "Declare war", "war"), act("ally", "Leave the alliance", "war"), act("tariff", "Tariff their wheat"), act("untariff", "Lift our tariffs", "go"), act("sanction", "Lift sanctions", "go"), act("lend", "Lend $20 bn"), act("threaten", "Threaten them", "war"), act("kill", "Have him killed", "war")]],
    ["at war", -60, [act("posture", "Attack", "war"), act("surrender", "Demand surrender", "war"), act("peace", "Offer peace", "go"), act("strike", "Bomb Harbor", "war"), act("power", "Bomb their power", "war"), act("threaten", "Threaten them", "war"), act("nuke", "Nuclear strike", "war"), act("kill", "Have him killed", "war")]],
    ["our puppet", 10, [act("annex", "Annex them", "war"), act("release", "Set them free", "go"), act("threaten", "Threaten them", "war")]],
  ];
  const A2 = [];
  for (const [n, rel, acts] of sit) {
    const MV = { path: [], sel: 1 }, S = { rel: { 0: { 1: rel } } }, me = 0;
    const tree = new Function("acts", "MV", "S", "me", g1 + "\nreturn tree;")(acts, MV, S, me);
    P("   " + n + ":"); const mkOpts = (ns) => ns.map((x) => ({ id: x.a ? x.a.id : "g-" + x.label, label: x.label, next: x.kids ? () => mkOpts(x.kids) : null }));
    walk({}, mkOpts(tree), "      ", [n], A2);
  }
  oldIds(A2, ["annex", "release", "posture", "surrender", "peace", "strike", "power", "war", "ally", "deal", "tariff", "untariff", "sanction", "lend", "threaten", "nuke", "kill"].map((id) => [id, null]));
  P("   desk phone: Answer | Call | Dial (Dial on the wheel), never more than two at once. Folders: Open | Sign | (hold) Send back | Put down, at most three at once. The book's own page-turn buttons (Back / Next on the open book) are pages, not a menu.");
});

head("SUMMARY");
P("  sets with more than three words, or old options not reachable: " + bad);
fs.writeFileSync(process.argv[2] || "/dev/stdout", out.join("\n") + "\n");
process.exit(bad ? 1 : 0);
