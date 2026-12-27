#!/usr/bin/env node
/* tools/frontier-motels-check.mjs — A MOTEL IN EVERY FRONTIER TOWN.

   Owner (2026-12-21): "I want you to add in the motels from Gang City." There
   was one, on Juniper's grid. This lays out the real survey (src/frontier/
   world.js, places.js, life.js in one vm) and stands every motel with the real
   city/motel.js on the vendored three:

     sites     every town has one, and there are some on the open highway;
               none stands on a road, a survey lot, a landmark or in the sea,
               the ground under it is level, and its court opens to a road
     trade     its lot is a shop from the first minute: a till, a counter, a
               door the clerk's side of which is inside the building
     rooms     two rooms are let: their door is hung and is locked, you can
               walk from the court through it to the bed, and nothing else
     map       CBZ.frontier.destinations() offers every one

   Usage: node tools/frontier-motels-check.mjs   (V=1 prints every pass) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { steps, stepped } from "./lib/steps-stub.mjs";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
const ok = (c, n, i) => { if (c) { passes++; if (process.env.V) console.log("  ok   " + n + (i ? "  (" + i + ")" : "")); } else { fails++; console.log("  FAIL " + n + (i ? "  (" + i + ")" : "")); } };
const ctx2d = new Proxy({}, { get: (t, k) => (/Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : k === "measureText" ? () => ({ width: 10 }) : k === "getImageData" || k === "createImageData" ? (a, b, w, h) => ({ data: new Uint8ClampedArray(((w || a) | 0) * ((h || b) | 0) * 4) }) : k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
const sb = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Symbol, Error, Promise, Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray, ArrayBuffer, DataView, parseFloat, parseInt, isFinite, isNaN, setTimeout, clearTimeout, URLSearchParams, TextDecoder, TextEncoder, performance: { now: () => 0 } };
sb.window = sb.self = sb.globalThis = sb; sb.location = { search: "?mode=city&frontier=1&seed=90210" }; sb.addEventListener = () => {};
const store = {}; sb.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem() {} };
sb.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d }), addEventListener() {} };
vm.createContext(sb);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
load("src/vendor/three.r187.js");
const doors = [], beds = [];
const A = { root: new sb.THREE.Group(), lots: [], shopLots: [], roads: [], regions: [], center: { x: 0, z: -700 } };
const C = sb.CBZ = { steps, stepped, pacer: () => () => false, FRONTIER: true, CONFIG: {}, CITY: {}, game: { mode: "city", state: "playing" }, player: { pos: { x: 0, y: 0, z: 0 } }, colliders: [], platforms: [], city: { arena: A },
  onUpdate() {}, onUpdateSorted() {}, onAlways() {}, cityPeds: [],
  cityUnitDoors: { add: (d) => { d.open = false; doors.push(d); return d; }, remove() {} }, propRegisterBed: (x, y, z, hx, hz, len, top, kind, lot) => { const b = { x, y, z, lot }; beds.push(b); return b; } };
load("src/core/seed.js"); load("src/city/airport_kit.js"); load("src/city/motel.js");
load("src/world/mountain_carve.js"); load("src/frontier/world.js"); load("src/frontier/towns.js"); load("src/frontier/places.js"); load("src/frontier/life.js");
const F = C.frontier;
F.places.forEach(([n, x, z], i) => F.towns.push({ id: i, x, z, name: n }));
F.lodgings(A);
const S = F.motels, overlap = (a, b, m) => Math.abs(a.x - b.x) < a.h + b.h + m && Math.abs(a.z - b.z) < a.h + b.h + m;

for (const t of F.towns.slice(1)) ok(S.some((m) => m.town === t.id), "sites: " + t.name + " has a motel");
ok(S.filter((m) => m.town == null).length >= 4, "sites: motels on the open highway", S.filter((m) => m.town == null).map((m) => m.name).join(", "));
ok(new Set(S.map((m) => m.name)).size === S.length, "sites: no two share a name");
for (const m of S) {
  const cor = [-15, 0, 15].flatMap((a) => [-15, 0, 15].map((b) => [m.x + a, m.z + b]));
  const onRoad = cor.some(([x, z]) => F.routes.some(([a, b, u, v]) => Math.max(Math.min(a, u) - 11 - x, x - Math.max(a, u) - 11, Math.min(b, v) - 11 - z, z - Math.max(b, v) - 11) < 0));
  ok(!onRoad, "sites: " + m.name + " is off the carriageway");
  const fx = m.x + m.nx * 37, fz = m.z + m.nz * 37;
  if (m.street) {
    const plan = F.layoutOf(m.town);
    const street = plan.records.find(q => q.name === m.street && !q.vertical && Math.abs(q.x-m.x) < q.len/2+1);
    const end = m.z + m.nz * (15 + 11.5);
    ok(street && Math.abs(street.z-end) < street.w/2, "sites: " + m.name + " driveway meets its island street");
    ok(plan.lots.every(q => Math.abs(q.cx-m.x) > q.w/2+15 || Math.abs(q.cz-m.z) > q.d/2+15), "sites: " + m.name + " clear of infill");
  } else ok(F.routes.some(([a, b, u, v]) => Math.max(Math.min(a, u) - fx, fx - Math.max(a, u), Math.min(b, v) - fz, fz - Math.max(b, v)) <= 0.5), "sites: " + m.name + "'s court opens to the road");
  ok(!F.plots.some((p) => Math.abs(p.x - m.x) < 24 + 15 && Math.abs(p.z - m.z) < 24 + 15), "sites: " + m.name + " is on nobody's lot");
  ok(cor.every(([x, z]) => F.coast(x, z) > 20), "sites: " + m.name + " is dry");
  const hs = cor.map(([x, z]) => F.height(x, z)); ok(Math.max(...hs) - Math.min(...hs) < 0.05, "sites: " + m.name + " stands on level ground", Math.max(...hs).toFixed(2) + " m");
  const t = m.town != null && F.towns[m.town];
  if (t) { ok(Math.max(Math.abs(m.x - t.x), Math.abs(m.z - t.z)) - 15 > 57, "sites: " + m.name + " is clear of the last street"); ok(Math.hypot(m.x - t.x, m.z - t.z) < 130, "sites: " + m.name + " is a walk from the middle of " + t.name); }
}
// against each other, the government and the fort
for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (overlap({ x: S[i].x, z: S[i].z, h: 15 }, { x: S[j].x, z: S[j].z, h: 15 }, 4)) ok(false, "sites: " + S[i].name + " and " + S[j].name + " overlap");

const all = C.cityMotels();
ok(all.length === S.length && all.every((m) => m.M), "trade: every motel stands", all.length + " of " + S.length);
for (const { lot, M, name } of all) {
  const b = lot.building, inR = (p) => Math.abs(p.x - lot.cx) < lot.w / 2 && Math.abs(p.z - lot.cz) < lot.d / 2;
  ok(A.shopLots.includes(lot) && lot.kind === "motel" && b.shop && b.vendorSpot && inR(b.vendorSpot) && inR(b.counterFront), "trade: " + name + " is a shop with a counter");
  // a man at the counter is on the public side of it: nothing solid from the street door to it
  const solids = M.cols.filter((c) => c.y1 > M.gy + 0.6 && c.y0 < M.gy + 1.5 && !c.door);
  const hit = (x, z, r) => solids.some((c) => x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r);
  const walk = (pts, r) => { for (let i = 1; i < pts.length; i++) for (let k = 0; k <= 40; k++) { const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k / 40, z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k / 40; if (hit(x, z, r)) return { x: +(x - lot.cx).toFixed(2), z: +(z - lot.cz).toFixed(2) }; } return null; };
  const w1 = walk([M.office.door, M.office.inside, b.counterFront], 0.25); ok(!w1, "trade: " + name + "'s counter can be walked up to", w1 && "stopped at " + JSON.stringify(w1));
  ok(!hit(b.vendorSpot.x, b.vendorSpot.z, 0.22), "trade: " + name + "'s clerk stands clear behind it");
  ok(M.lets.length === 2, "rooms: " + name + " lets two", M.lets.map((r) => r.label).join(" and "));
  for (const r of M.lets) {
    ok(r.door && r.door.id && !r.door.free, "rooms: " + name + " " + r.label + " has a door with a lock");
    const w = walk([r.walk, r.step, r.hide], 0.25); ok(!w, "rooms: " + name + " " + r.label + " can be walked into", w && "stopped at " + JSON.stringify(w));
    ok(beds.some((q) => q.motelBed === r.label && q.lot === lot && Math.hypot(q.x - r.step.x, q.z - r.step.z) < 5), "rooms: " + name + " " + r.label + " has a bed");
  }
}
const dest = F.destinations().filter((d) => d.kind === "motel");
ok(dest.length === S.length && dest.every((d) => d.label), "map: every motel is a destination", dest.length + "");
console.log("\n  " + passes + " passed, " + fails + " failed   (" + S.map((m) => m.name + (m.town == null ? " (road)" : "")).join(", ") + ")");
process.exit(fails ? 1 : 0);
