#!/usr/bin/env node
/* ============================================================
   tools/president-routes-check.mjs — THERE IS A WAY THERE, AND IT GOES
   THROUGH THE DOORS.

   Everybody the President sends for, and the Vice President all day, walks a
   planned way through the Mansion (city/president_office.js houseRoute: the
   storey's own walls, the stairs, the two front doors, the grounds). This
   builds the real estate in a vm (as president-rooms-check does: a few
   seconds, no city, no browser) and asks for every way they use, then walks
   each one as a 0.3 m body against the real colliders: no leg may pass
   through a wall, a sofa or a desk; only doors may be crossed.
     node tools/president-routes-check.mjs [-v]        exit 1 on any failure
   Whether they really arrive on their own feet is president-visit-check.mjs.
   ============================================================ */
import fs from "fs";
import vm from "vm";
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const VERBOSE = process.argv.includes("-v");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Float32Array, Uint16Array, Uint32Array, Int32Array, Uint8Array, Float64Array, ArrayBuffer, Symbol, Error, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise, setTimeout, clearTimeout };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.addEventListener = function () {}; ctx.removeEventListener = function () {};
ctx.performance = { now: () => Date.now() }; ctx.requestAnimationFrame = function () {};
function ctx2d(c) {
  const base = {
    canvas: c,
    getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
    measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createPattern() { return {}; },
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return function () {}; }, set(t, k, v) { t[k] = v; return true; } });
}
ctx.document = {
  createElement() { return { width: 300, height: 150, style: {}, getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } }; },
  getElementById() { return null; }, querySelector() { return null; }, body: { appendChild() {} }, addEventListener() {},
};
ctx.Uint8ClampedArray = Uint8ClampedArray;
vm.createContext(ctx);
function load(rel) { vm.runInContext(fs.readFileSync(ROOT + "/" + rel, "utf8"), ctx, { filename: rel }); }
load("src/vendor/three.r187.js");
const THREE = ctx.THREE;
const matCache = new Map();
const upd = [];
const CBZ = ctx.CBZ = {
  CONFIG: {}, colliders: [], platforms: [], losBlockers: [], game: { mode: "city", state: "playing" },
  cmat(c, o) { o = o || {}; const k = c + "|" + (o.emissive || 0) + "|" + (o.ei || 0); if (!matCache.has(k)) { const m = new THREE.MeshLambertMaterial({ color: c, emissive: o.emissive || 0 }); m._shared = true; matCache.set(k, m); } return matCache.get(k); },
  boxGeom(w, h, d) { return new THREE.BoxGeometry(w, h, d); },
  hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
  onUpdate(o, fn) { upd.push(fn); }, onAlways() {}, _lm: [], addLandmass(fn, order) { this._lm.push({ fn, order }); },
  markCollidersDirty() {}, markPlatformsDirty() {},
};
CBZ.mat = CBZ.cmat; CBZ.cityPools = { add() {} };   // (city/pools.js water: not this check's)
for (const rel of ["src/city/flags.js", "src/systems/solidground.js", "src/systems/physics.js", "src/systems/stairs.js", "src/systems/bodydoors.js", "src/city/buildings_civic.js", "src/city/facade_openings.js", "src/city/buildings.js", "src/city/interior_programs.js",
  "src/city/elevators.js", "src/city/furniture.js", "src/world/roombuild.js", "src/city/govcomplex.js"]) load(rel);

let fails = 0, passes = 0;
const notes = [];
function ok(c, m, extra) { if (c) passes++; else { fails++; console.log("  FAIL " + m); if (extra && extra.length) for (const e of extra.slice(0, VERBOSE ? 40 : 8)) console.log("       " + e); } }

CBZ.registerCityRegion = function (city, r) { (city.regions = city.regions || []).push(r); return r; };
CBZ.registerNoSpawnZone = function () {};
const city = { root: new THREE.Group(), roads: [], lots: [], shopLots: [], regions: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500, center: { x: 0, z: 0 } };
const oe = console.error, errs = []; console.error = (...a) => errs.push(a.map((x) => (x && x.stack ? x.stack.split("\n").slice(0, 3).join(" < ") : String(x))).join(" "));
const ow = console.warn; console.warn = () => {};
CBZ._lm.find((l) => l.order === 42).fn(city);
CBZ.city = { arena: { root: new THREE.Group() } }; CBZ.scene = CBZ.city.arena.root; CBZ.interactions = { registerZone() {}, registerFor() {}, describe() {}, registerFixtures() {} }; CBZ.propRegisterSeat = () => {};
CBZ.player = { pos: new THREE.Vector3(), dead: false }; CBZ.cityPeds = []; CBZ.cityCars = [];
load("src/city/presidency.js"); load("src/city/president_office.js");
try { CBZ.presidency._buildRoom(); } catch (e) { errs.push("sit room " + e.message); }
console.error = oe; console.warn = ow;
ok(!errs.length, "the estate builds", errs);
const O = CBZ.presidentOffice, site = CBZ.govComplexes.find((s) => s.id === "execmansion"), S = site.security, rooms = CBZ.presidentInteriorRooms(), room = (k) => rooms.find((r) => r.key === k);
const ov = room("ovaloffice"), vo = room("vpoffice"), oo = room("outeroffice"), rr = CBZ.presidency.sitRoom(), L = ov.landmarks;
const step = (n) => { const d = S.doors[n]; return { x: d.x - d.nx * 4.6, y: 0.1, z: d.z - d.nz * 4.6 }; };
const P = {
  "your desk": { x: L.presidentialDesk.x - ov.approach.nx * 2.75, y: ov.floorY, z: L.presidentialDesk.z - ov.approach.nz * 2.75 },
  "his office": { x: vo.landmarks.stand.x, y: vo.floorY, z: vo.landmarks.stand.z },
  "the outer office": { x: L.arrivalPortal.x - 3.4, y: ov.floorY, z: L.arrivalPortal.z },
  "the gate": { x: S.gate.arch.x, y: 0, z: S.gate.arch.z - 3.2 },
  "the wing's front step": step("wing"),
  "the Situation Room table": rr && rr.stations && rr.stations[0] ? { x: rr.stations[0].x, y: rr.floorY, z: rr.stations[0].z } : null,
  "the balcony door": { x: site.cx + 1.2, y: site.layout.floorTops[1], z: site.layout.facadeZ - 2.5 },
};
// what a body meets on the way (a door is not a wall: it opens for him)
const front = new Set((CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : []).map((d) => d.col));
function hits(a, b, y) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15)), R = 0.3;
  for (let i = 0; i <= n; i++) {
    const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
    for (const c of CBZ.colliders) {
      if (c._bd || front.has(c) || x < c.minX - R || x > c.maxX + R || z < c.minZ - R || z > c.maxZ + R || (c.y1 != null && c.y1 < y + 0.45) || (c.y0 != null && c.y0 > y + 1.6)) continue;
      if (c.yaw && c.hw != null) { const co = Math.cos(c.yaw), si = Math.sin(c.yaw), dx = x - c.cx, dz = z - c.cz; if (Math.abs(dx * co - dz * si) > c.hw + R || Math.abs(dx * si + dz * co) > c.hd + R) continue; }
      return "at " + x.toFixed(1) + "," + z.toFixed(1) + " y " + y.toFixed(1) + " box " + [c.minX, c.maxX, c.minZ, c.maxZ, c.y0, c.y1].map((v) => (v == null ? "-" : v.toFixed(2))).join(" ");
    }
  }
  return null;
}
const WAYS = [["his office", "the outer office"], ["his office", "your desk"], ["your desk", "his office"], ["the gate", "the outer office"], ["your desk", "the gate"], ["the wing's front step", "the outer office"],
  ["his office", "the Situation Room table"], ["the Situation Room table", "his office"], ["the Situation Room table", "the outer office"], ["his office", "the balcony door"], ["the balcony door", "his office"]];
for (const [f, t] of WAYS) {
  if (!P[f] || !P[t]) { ok(false, f + " -> " + t + ": no such place"); continue; }
  const t0 = Date.now(); let r = null; try { r = O.houseRoute(P[f], P[t]); } catch (e) { ok(false, f + " -> " + t + " threw " + e.stack.split("\n").slice(0, 3).join(" < ")); continue; }
  const ms = Date.now() - t0;
  if (!r) { ok(false, f + " -> " + t + ": no way"); continue; }
  let len = 0, bad = [], prev = P[f], doors = 0;
  for (const w of r) { len += Math.hypot(w.x - prev.x, w.z - prev.z); if (w.door) doors++; if (!w.stair && Math.abs((w.y || 0) - (prev.y || 0)) < 0.35) { const h = hits(prev, w, w.y || 0); if (h) bad.push(h); } prev = w; }
  const e = r[r.length - 1], near = Math.hypot(e.x - P[t].x, e.z - P[t].z) < 0.6 && Math.abs((e.y || 0) - P[t].y) < 0.6;
  ok(near && !bad.length, f + " -> " + t + ": " + len.toFixed(0) + " m, " + r.length + " points, " + doors + " doors, " + ms + " ms" + (near ? "" : " STOPS SHORT"), bad);
  if (VERBOSE) console.log("  " + f + " -> " + t + ": " + len.toFixed(0) + " m, " + doors + " doors, " + ms + " ms\n     " + r.map((w) => (w.door ? "D" : w.stair ? "S" : "") + w.x.toFixed(1) + "," + (w.y || 0).toFixed(1) + "," + w.z.toFixed(1)).join("  "));
}
console.log("PRES-ROUTES: " + (fails ? "FAIL" : "OK") + " " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
