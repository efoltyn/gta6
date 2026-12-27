#!/usr/bin/env node
/* tools/frontier-crews-check.mjs — EVERY FRONTIER TOWN HAS A CREW, AND KEEPS IT.

   The real survey (src/frontier/world.js, places.js, life.js) lays out the crew
   houses and the real city/gangs.js seats, wakes, benches, saves and restores
   the crews, in one plain-Node vm.

     sites   one house a town, off the road, the survey lots, the motel and the sea
     seats   every crew has a home; a far one is a list, not bodies
     wake    walk into town and they are standing, out of sight, boss and all
     sleep   leave, and they are a list again: the dead stay dead
     save    ranks, bosses and the men on the list survive a reload
     older   a save from before the towns had crews does not wipe them out
     reach   nobody marches to a war in another town
     gang    with no crewBenchM (Gang City) everybody stands at the load

   Usage: node tools/frontier-crews-check.mjs   (V=1 prints every pass) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
const ok = (c, n, i) => { if (c) { passes++; if (process.env.V) console.log("  ok   " + n + (i ? "  (" + i + ")" : "")); } else { fails++; console.log("  FAIL " + n + (i ? "  (" + i + ")" : "")); } };

const THREE_SRC = new vm.Script(fs.readFileSync(path.join(ROOT, "src/vendor/three.r187.js"), "utf8"), { filename: "three.r187.js" });
function world(opt = {}) {
  const sb = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Symbol, Error, Promise, Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, parseFloat, parseInt, isFinite, isNaN, setTimeout, clearTimeout, URLSearchParams, performance: { now: () => 0 } };
  sb.window = sb.self = sb; sb.location = { search: "?mode=city&frontier=1&seed=90210" }; sb.addEventListener = () => {};
  const st = {}; sb.localStorage = { getItem: (k) => st[k] || null, setItem: (k, v) => { st[k] = v; }, removeItem() {} };
  sb.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, getContext: () => null }), addEventListener() {} };
  vm.createContext(sb);
  Object.assign(sb, { Float64Array, Int8Array, Int16Array, Uint8ClampedArray, ArrayBuffer, DataView, TextDecoder, TextEncoder });
  THREE_SRC.runInContext(sb);
  const ups = [], A = { root: new sb.THREE.Group(), lots: [], shopLots: [], abandonedLots: [], roads: [], regions: [], center: { x: 0, z: -700 } };
  const C = sb.CBZ = { FRONTIER: true, CONFIG: {}, CITY: { aggro: {}, gangPerTurf: [2, 4] }, game: { mode: "city", state: "playing", cityWorld: {} }, player: { pos: { x: 0, y: 0, z: -700 } }, colliders: [], city: { arena: A, note() {}, big() {} },
    steps: f => (...a) => { for (const _ of f(...a)) {} }, onUpdate: (k, f) => ups.push([k, f]), onThird: (k, f) => ups.push([k, f]), onUpdateSorted() {}, onAlways() {}, cityPeds: [], cityCars: [], cityDrops: [], cityMakeBuilding: () => null, cityWorldCommit() {}, cityWorldCollect: () => ({}) };
  const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
  load("src/core/seed.js");
  const cfg = fs.readFileSync(path.join(ROOT, "src/config.js"), "utf8"), i = cfg.indexOf("    gangs: ["), j = cfg.indexOf("\n    ],", i);
  C.CITY.gangs = vm.runInContext("[" + cfg.slice(i + "    gangs: [".length, j) + "\n]", sb);
  C.cityMakePed = (x, z, rng, o) => Object.assign({ pos: { x, y: 0, z }, target: { set() {} }, group: new sb.THREE.Group(), hp: o.hp || 100, name: "x" }, o);
  C.cityDespawnPed = (p) => { const k = C.cityPeds.indexOf(p); if (k >= 0) C.cityPeds.splice(k, 1); p._gone = true; };
  load("src/city/gangs.js");
  load("src/world/mountain_carve.js"); load("src/frontier/world.js"); load("src/frontier/places.js"); load("src/frontier/life.js");
  if (opt.gangCity) C.CITY.crewBenchM = undefined;
  const F = C.frontier;
  F.places.forEach(([n, x, z], k) => F.towns.push({ id: k, x, z, name: n }));
  for (const [x, z] of [[-130, -78], [130, -28], [-130, 78], [130, 78]]) { const l = { cx: x, cz: z - 700, w: 30, d: 30, kind: "abandoned", building: { name: "Gang Hideout", door: { x, z: z - 708, nx: 0, nz: 1 }, abandoned: true, owner: {}, stash: null } }; A.lots.push(l); A.abandonedLots.push(l); }
  F.crewHouses(A);
  C.spawnCityGangs();
  ups.sort((a, b) => a[0] - b[0]);
  const W = { C, F, A, at(x, z) { C.player.pos.x = x; C.player.pos.z = z; }, run(s) { for (let k = 0; k < s * 10; k++) for (const [, f] of ups) f(0.1); }, crewOf: (t) => C.cityGangs.filter((x) => x.turf.includes(F.towns[t].crewLot))[0] };
  return W;
}
const live = (g) => g.members.filter((m) => !m.dead).length, list = (g) => (g.bench || []).reduce((n, b) => n + b.ranks.length + (b.boss ? 1 : 0), 0);

{ // ---- sites
  const { F } = world();
  for (const t of F.towns.slice(1)) {
    const c = F.crewLots.filter((q) => q.town === t.id)[0];
    ok(!!c, "sites: " + t.name + " has a crew house"); if (!c) continue;
    const road = F.routes.some(([a, b, u, v]) => Math.max(Math.min(a, u) - 11 - c.x - 10, c.x - 10 - Math.max(a, u) - 11, Math.min(b, v) - 11 - c.z - 10, c.z - 10 - Math.max(b, v) - 11) < 0);
    ok(!road && F.coast(c.x, c.z) > 20 && F.height(c.x, c.z) < 0.05, "sites: " + t.name + "'s is off the road, dry and level");
    ok(!F.motels.some((m) => Math.abs(m.x - c.x) < 25 && Math.abs(m.z - c.z) < 25) && !F.plots.some((p) => Math.abs(p.x - c.x) < 34 && Math.abs(p.z - c.z) < 34), "sites: " + t.name + "'s is on nobody else's ground");
  }
}
{ // ---- seats, wake, sleep
  const W = world(), { C, F } = W;
  ok(C.cityGangs.length === 13 && C.cityGangs.every((x) => x.turf.length), "seats: all thirteen crews have a home", C.cityGangs.length + "");
  ok(F.towns.slice(1).every((t) => W.crewOf(t.id)), "seats: every town has one");
  const g = W.crewOf(8);
  ok(live(g) === 0 && list(g) >= 3 && g.bossName && g.hq, "seats: a far crew is a list", g.name + ", " + list(g) + " on it");
  const n0 = list(g); W.at(F.towns[8].x, F.towns[8].z); W.run(3);
  ok(list(g) === 0 && live(g) === n0 && g.boss && g.boss.isBoss && !g.boss.dead, "wake: walk into town and they are standing", live(g) + " men, " + (g.boss && g.boss.name));
  const h = g.turf[0]; ok(g.members.every((m) => Math.hypot(m.pos.x - h.cx, m.pos.z - h.cz) < 25), "wake: at their own house");
  const dead = g.members.filter((m) => m !== g.boss)[0]; dead.dead = true; const name = g.boss.name;
  W.at(0, -700); W.run(4); ok(live(g) === 0 && list(g) === n0 - 1 && !g.boss, "sleep: gone home when you leave, less the man you killed", list(g) + " of " + n0);
  W.at(F.towns[8].x, F.towns[8].z); W.run(3); ok(g.boss && g.boss.name === name && live(g) === n0 - 1, "sleep: and back with the same boss");
  g.members[1].rage = { pos: { x: F.towns[8].x, y: 0, z: F.towns[8].z }, hp: 100 }; W.at(0, -700); W.run(4); ok(live(g) === 1, "sleep: a man in a fight is left to it");
}
{ // ---- save
  const W = world(), { C, F } = W, g = W.crewOf(8); W.at(F.towns[8].x, F.towns[8].z); W.run(3); for (const m of g.members.slice(1, 3)) m.dead = true; W.at(0, -700); W.run(4);
  const want = C.cityGangs.map((x) => [x.id, live(x) + list(x), x.bossName]), blob = JSON.parse(JSON.stringify(C.cityGangsSerialize()));
  ok(blob.gangs.every((r) => !r.absorbed && r.bossAlive), "save: nobody unvisited is written down as wiped out");
  const W2 = world(); W2.C.cityGangsApply(blob); const got = W2.C.cityGangs.map((x) => [x.id, live(x) + list(x), x.bossName]);
  ok(JSON.stringify(got) === JSON.stringify(want), "save: every crew comes back as it was", got.map((x) => x[1]).join(",") + " against " + want.map((x) => x[1]).join(","));
}
{ // ---- a save from before the towns had crews
  const W = world(), blob = { v: 1, seed: W.C.WORLD_SEED >>> 0, gangs: W.C.CITY.gangs.map((d, k) => (k < 4 ? { id: d.id, name: d.name, treasury: 100, rosterCap: 3, recruitPool: 2, bossAlive: true, bossName: "Old Boss", turf: [k], roster: { lt: 1, soldier: 1 } } : { id: d.id, absorbed: true, turf: [], roster: {} })) };
  W.C.cityGangsApply(blob);
  ok(W.C.cityGangs.length === 13 && W.F.towns.slice(1).every((t) => W.crewOf(t.id)), "older: every town still has its crew", W.C.cityGangs.length + " crews");
  const taken = JSON.parse(JSON.stringify(blob)); taken.towns = 1; const W3 = world(); W3.C.cityGangsApply(taken);
  ok(W3.C.cityGangs.length === 4, "older: but a crew you did take over stays taken");
}
{ // ---- reach
  const W = world(), a = W.C.cityGangs[0], b = W.crewOf(8); W.run(1);
  ok(W.C.cityStartGangWar(a, b, { free: true }) === 0, "reach: Juniper does not walk to Red Bluff to fight");
  const c = a.center, near = a.turf.some((l) => Math.hypot(l.cx - c.x, l.cz - c.z) < 60); ok(near, "reach: a crew with houses in two towns is centred on one of them");
}
{ // ---- Gang City
  const W = world({ gangCity: true }); ok(W.C.cityGangs.every((x) => live(x) > 0 && list(x) === 0), "gang: with no bench distance everybody stands at the load"); W.at(9000, 9000); W.run(5); ok(W.C.cityGangs.every((x) => list(x) === 0), "gang: and nobody is ever put on a list");
}
console.log("\n  " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
