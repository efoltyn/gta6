#!/usr/bin/env node
/* tools/frontier-towns-check.mjs — NO TWO FRONTIER TOWNS ARE THE SAME SQUARE.

   Owner (2026-12-22): "random squares identical sized cities". Lays out every
   town src/frontier/towns.js draws, on the real survey, and asks of each:

     whole      everything its author put on a street found a place
     clear      no lot on a street, the highway, the motel, the crew house or
                another lot; every front faces its street and is near it
     level      the ground under every lot, and the mine, is flat
     road       the highway runs on past; the town hangs off it
     itself     its size, its shape, its trades and its skyline are its own,
                and the hills come down to it where they should
     venues     no racing stadium and no fight stadium is built in Frontier

   Usage: node tools/frontier-towns-check.mjs [--draw DIR]   (V=1 prints every pass)
   --draw writes a plan of each drawn town, seen from above, as a PNG. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
const ok = (c, n, i) => { if (c) { passes++; if (process.env.V) console.log("  ok   " + n + (i ? "  (" + i + ")" : "")); } else { fails++; console.log("  FAIL " + n + (i ? "  (" + i + ")" : "")); } };
const sb = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Symbol, Error, Float32Array, parseFloat, parseInt, isFinite, isNaN, URLSearchParams, performance: { now: () => 0 }, THREE: new Proxy({}, { get: () => class { constructor() { this.position = { set() {} }; this.rotation = {}; this.scale = { set() {} }; } } }) };
sb.window = sb; sb.location = { search: "?mode=city&frontier=1&seed=90210" }; sb.localStorage = { getItem: () => null, setItem() {} };
sb.document = { querySelector: () => null, createElement: () => ({ getContext: () => null }) };
vm.createContext(sb);
const src = (f) => fs.readFileSync(path.join(ROOT, f), "utf8"), load = (f) => vm.runInContext(src(f), sb, { filename: f });
const C = sb.CBZ = { FRONTIER: true, CONFIG: {}, CITY: {}, onUpdateSorted() {}, game: {}, player: { pos: { x: 0, z: 0 } } };
load("src/core/seed.js"); load("src/world/mountain_detail.js"); for (const f of ["world", "land", "trees", "towns", "places", "street", "harbour", "hulks", "border", "resort", "dress", "life"]) load("src/frontier/" + f + ".js");
const F = C.frontier; F.motels = F.motelSites(); F.crewLots = F.crewSites();
const drawn = F.places.map((p, i) => ({ i, name: p[0], cx: p[1], cz: p[2], L: F.layoutOf(i) })).filter((t) => t.L);
ok(drawn.length >= 2, "drawn: " + drawn.length + " of " + (F.places.length - 1) + " towns", drawn.map((t) => t.name).join(", "));
const box = (l) => ({ x0: l.cx - l.w / 2, x1: l.cx + l.w / 2, z0: l.cz - l.d / 2, z1: l.cz + l.d / 2 }), num = (r) => { for (const k of ["x0", "x1", "z0", "z1"]) if (!isFinite(r[k])) throw new Error("not a place: " + JSON.stringify(r)); return true; }, hit = (a, b) => num(a) && num(b) && a.x1 > b.x0 && a.x0 < b.x1 && a.z1 > b.z0 && a.z0 < b.z1;
const gap = (r, x, z) => (num(r) && isFinite(x) && isFinite(z)) ? Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)) : (() => { throw new Error("not a place: " + x + ", " + z); })();
const sig = [];
for (const t of drawn) {
  const L = t.L, all = L.lots.concat(L.dead), D = L.def;
  ok(!L.misses.length, "whole: " + t.name + " has everything it was drawn with", L.misses.join(", ") || all.length + " lots");
  let bad = 0; for (const l of all) for (const s of L.lanes) for (const p of s.pts) if (gap(box(l), p[0], p[1]) < s.half + 1) { bad++; break; } ok(!bad, "clear: nothing in " + t.name + " stands on a street", bad + " lots");
  bad = 0; for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) if (hit(box(all[a]), box(all[b]))) bad++; ok(!bad, "clear: no two lots in " + t.name + " overlap", bad + "");
  const others = F.motels.filter((m) => m.town === t.i).map((m) => ({ x0: m.x - 15, x1: m.x + 15, z0: m.z - 15, z1: m.z + 15 })).concat(F.crewLots.filter((m) => m.town === t.i).map((m) => ({ x0: m.x - (m.nx < 0 ? 16 : m.nx ? 7 : 11.4), x1: m.x + (m.nx > 0 ? 16 : m.nx ? 7 : 11.4), z0: m.z - (m.nz < 0 ? 16 : m.nz ? 7 : 11.4), z1: m.z + (m.nz > 0 ? 16 : m.nz ? 7 : 11.4) })), F.routes.map(([a, b, u, v]) => ({ x0: Math.min(a, u) - 13, x1: Math.max(a, u) + 13, z0: Math.min(b, v) - 13, z1: Math.max(b, v) + 13 })), F.plots.map((p) => ({ x0: p.x - 24, x1: p.x + 24, z0: p.z - 24, z1: p.z + 24 })));
  ok(!all.some((l) => others.some((o) => hit(box(l), o))), "clear: " + t.name + " is off the highway, the motel, the crew's house and the survey lots");
  const set = (D.road && D.road.set) || 7, far = (l) => (L.lanes.some((s) => s.name === l.street) ? 16 : Math.max(16, set + 8));      // (a town of forecourts stands its road fronts back by what its author asked, no more)
  ok(all.every((l) => l.laneGap < far(l) && Math.abs(l.door.nx) + Math.abs(l.door.nz) === 1), "clear: every front in " + t.name + " is on its street", Math.max(...all.map((l) => l.laneGap)).toFixed(1) + " m at most");
  const pts = all.flatMap((l) => { const b = box(l); return [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [l.cx, l.cz]]; }); if (D.mine) for (const a of [-14, 0, 14]) pts.push([t.cx + D.mine.x + a, t.cz + D.mine.z + a]);
  const top = Math.max(...pts.map((p) => F.height(p[0], p[1]))); ok(top < 0.12, "level: " + t.name + " stands on flat ground", top.toFixed(2) + " m");
  for (const s of L.lanes.slice(0, 1)) ok(F.routes.some(([a, b, u, v]) => gap({ x0: Math.min(a, u) - 11, x1: Math.max(a, u) + 11, z0: Math.min(b, v) - 11, z1: Math.max(b, v) + 11 }, s.pts[0][0], s.pts[0][1]) < 3), "road: " + t.name + "'s street leaves the highway");
  const w = L.rect.maxX - L.rect.minX, h = L.rect.maxZ - L.rect.minZ, run = L.lanes.reduce((n, s) => n + s.pts.reduce((q, p, k) => q + (k ? Math.hypot(p[0] - s.pts[k - 1][0], p[1] - s.pts[k - 1][1]) : 0), 0), 0);
  let hill = 0; for (let a = 0; a < 24; a++) { const s = L.lanes[0].pts, m = s[(s.length * (a % 6) / 6) | 0]; hill = Math.max(hill, F.height(m[0] + Math.sin(a * 0.262) * 190, m[1] + Math.cos(a * 0.262) * 190)); }
  const kinds = L.lots.filter((l) => l.pick.shopKind).map((l) => l.pick.shopKind);
  sig.push({ name: t.name, w: Math.round(w), h: Math.round(h), lots: all.length, shops: kinds.length, dead: L.dead.length, run: Math.round(run), hill: Math.round(hill), kinds });
}
for (let a = 0; a < sig.length; a++) for (let b = a + 1; b < sig.length; b++) ok(Math.abs(sig[a].w - sig[b].w) > 15 || Math.abs(sig[a].h - sig[b].h) > 15, "itself: " + sig[a].name + " and " + sig[b].name + " are not the same size");
const by = Object.fromEntries(sig.map((s) => [s.name, s]));
if (by["Iron Pass"]) ok(by["Iron Pass"].hill > 60 && by["Iron Pass"].h > by["Iron Pass"].w * 1.1, "itself: Iron Pass runs up a valley with the mountain over it", by["Iron Pass"].hill + " m within 190 m of the street");
if (by["Copper Bend"]) ok(by["Copper Bend"].dead > by["Copper Bend"].shops && by["Copper Bend"].w > by["Copper Bend"].h * 1.5, "itself: Copper Bend is a strip, and more of it is boarded than open", by["Copper Bend"].dead + " boarded, " + by["Copper Bend"].shops + " open");
// the cars standing for sale: each in its own place, off every road, lot and door path, and every model one the catalogue has
sb.THREE = new Proxy({}, { get: () => class { set() { return this; } makeScale() { return this; } } }); load("src/frontier/carlots.js");      // (it plans with no picture: three is only asked for when it builds)
{ const known = new Set([...src("src/city/economy.js").matchAll(/\{ name: "([^"]+)"/g)].map((m) => m[1]));
  for (const t of drawn) { const L = t.L, D = L.def, shops = L.lots.filter((l) => l.pick && l.pick.sale); if (!shops.length) continue;
    const cars = [], bad = []; for (const l of shops) { const sp = F.forecourtSpots(l).slice(0, l.pick.sale.cars.length); if (sp.length < l.pick.sale.cars.length) bad.push(l.pick.name + " has room for " + sp.length + " of " + l.pick.sale.cars.length); for (const p of sp) cars.push(Object.assign({ l }, p)); for (const c of l.pick.sale.cars) if (!known.has(c)) bad.push("no such car: " + c); }
    const cb = (c) => { const s = Math.abs(Math.sin(c.face)) > 0.7; return { x0: c.x - (s ? 2.5 : 1), x1: c.x + (s ? 2.5 : 1), z0: c.z - (s ? 1 : 2.5), z1: c.z + (s ? 1 : 2.5) }; };
    for (const c of cars) { const b = cb(c); if (L.lots.concat(L.dead).some((l) => hit(b, box(l)))) bad.push("a car in a shop at " + (c.x - t.cx).toFixed(0) + "," + (c.z - t.cz).toFixed(0)); if (F.routes.some(([a, e, u, v]) => hit(b, { x0: Math.min(a, u) - 12, x1: Math.max(a, u) + 12, z0: Math.min(e, v) - 12, z1: Math.max(e, v) + 12 }))) bad.push("a car on the highway from " + c.l.pick.name); if (L.lanes.some((s) => s.pts.some((p) => gap(b, p[0], p[1]) < s.half + 0.4))) bad.push("a car on a street from " + c.l.pick.name); if (F.motels.some((m) => hit(b, { x0: m.x - 15, x1: m.x + 15, z0: m.z - 15, z1: m.z + 15 })) || F.crewLots.some((m) => hit(b, { x0: m.x - 12, x1: m.x + 12, z0: m.z - 17, z1: m.z + 17 })) || F.plots.some((m) => hit(b, { x0: m.x - 22, x1: m.x + 22, z0: m.z - 22, z1: m.z + 22 }))) bad.push("a car on somebody else's ground from " + c.l.pick.name); }
    for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) if (hit(cb(cars[a]), cb(cars[b]))) bad.push("two cars in one place at " + cars[a].l.pick.name);
    ok(!bad.length, "for sale: " + t.name + "'s cars each stand in a place of their own", bad.slice(0, 5).join("; ") || cars.length + " cars before " + shops.length + " dealers"); }
  for (const t of drawn) if (t.L.def.auction) { const q = t.L.def.auction, S = F.auctionSize, b = { x0: t.cx + q.x - S.w, x1: t.cx + q.x + S.w, z0: t.cz + q.z - S.d, z1: t.cz + q.z + S.d }; ok(!t.L.lots.concat(t.L.dead).some((l) => hit(b, box(l))) && !t.L.lanes.some((s) => s.pts.some((p) => gap(b, p[0], p[1]) < s.half)) && F.routes.every(([a, e, u, v]) => !hit(b, { x0: Math.min(a, u) - 13, x1: Math.max(a, u) + 13, z0: Math.min(e, v) - 13, z1: Math.max(e, v) + 13 })) && Math.abs(S.slotX(0)) + 2.4 < S.w, "auction: the yard in " + t.name + " is clear, and its row fits inside the fence", S.n + " cars"); } }
// the oil field: level and empty round the flare as far as its light reaches, every part inside the fence, every pump on ground of its own
load("src/frontier/oil.js");
for (const t of drawn) { const q = t.L.def.oil; if (!q) continue; const L = t.L, O = F.oilPlan, X = t.cx + q.x, Z = t.cz + q.z, all = L.lots.concat(L.dead); let hi = 0; for (let r = 0; r <= O.free; r += 5) for (let a = 0; a < 6.28; a += 0.2) hi = Math.max(hi, Math.abs(F.height(X + Math.cos(a) * r, Z + Math.sin(a) * r)));
  ok(hi < 0.01, "oil: the ground is level for " + O.free + " m round the flare in " + t.name, hi.toFixed(3) + " m"); const close = all.filter((l) => gap(box(l), X, Z) < O.free); ok(!close.length, "oil: no building stands in the flare's reach", close.map((l) => l.pick ? l.pick.name : "dead").join(", ") || Math.min(...all.map((l) => gap(box(l), X, Z))).toFixed(0) + " m to the nearest");
  const parts = O.tanks.map((p) => [p[0], p[1], O.tankR]).concat(O.jacks.map((p) => [p[0], p[1], 5]), [[...O.derrick, 8]], O.columns.map((p) => [p[0], p[1], p[2]]), [[O.rack[0], O.rack[1], 10]]), bad = []; for (let a = 0; a < parts.length; a++) { const p = parts[a]; if (Math.max(Math.abs(p[0]), Math.abs(p[1])) + p[2] > O.r - 4) bad.push("outside the fence at " + p); for (let b = a + 1; b < parts.length; b++) if (Math.hypot(p[0] - parts[b][0], p[1] - parts[b][1]) < p[2] + parts[b][2] - 0.01) bad.push(p + " touches " + parts[b]); } ok(!bad.length, "oil: tanks, pumps, derrick and rack each have room", bad.slice(0, 4).join("; "));
  const lost = (L.def.jacks || []).filter(([x, z]) => { const px = t.cx + x, pz = t.cz + z; return all.some((l) => gap(box(l), px, pz) < 4.5) || L.lanes.some((s) => s.pts.some((p) => Math.hypot(p[0] - px, p[1] - pz) < s.half + 4.5)) || F.routes.some(([a, b, u, v]) => gap({ x0: Math.min(a, u) - 11, x1: Math.max(a, u) + 11, z0: Math.min(b, v) - 11, z1: Math.max(b, v) + 11 }, px, pz) < 4.5) || F.motels.some((m) => Math.hypot(m.x - px, m.z - pz) < 21) || F.crewLots.some((m) => Math.hypot(m.x - px, m.z - pz) < 21) || Math.abs(F.height(px, pz)) > 0.3 || F.reservedAt(px, pz, 5); }); ok(!lost.length, "oil: the pumps about town stand clear, on level ground", lost.map((p) => p.slice(0, 2)).join("; ") || (L.def.jacks || []).length + " of them"); }
// the airstrip: level from end to end and beside it, nothing in the way of a wing, every plane and wreck on ground of its own
load("src/frontier/airstrip.js");
for (const t of drawn) { const S = t.L.def.strip; if (!S) continue; const L = t.L, P = F.airPlan, all = L.lots.concat(L.dead), rect = (x0, x1, z0, z1) => ({ x0: t.cx + x0, x1: t.cx + x1, z0: t.cz + z0, z1: t.cz + z1 }), strip = rect(S.x - 14, S.x + 14, S.z0, S.z1); let hi = 0; for (let z = S.z0; z <= S.z1; z += 6) for (let x = S.x - 14; x <= S.x + 14; x += 7) hi = Math.max(hi, Math.abs(F.height(t.cx + x, t.cz + z))); for (const x of P.yard.cols) for (const z of P.yard.rows) hi = Math.max(hi, Math.abs(F.height(t.cx + x, t.cz + z)));
  ok(hi < 0.01 && S.z1 - S.z0 > 300, "airstrip: level, and long enough to learn on, in " + t.name, (S.z1 - S.z0) + " m, " + hi.toFixed(3) + " m off level"); const parts = P.planes.map((p) => ["plane", rect(p[1] - (p[0] === "bizjet" ? 11 : 4.5), p[1] + (p[0] === "bizjet" ? 11 : 4.5), p[2] - (p[0] === "bizjet" ? 10.5 : 5.7), p[2] + (p[0] === "bizjet" ? 10.5 : 5.7))]).concat(P.hangars.map((h) => ["hangar", rect(h[0] - h[3] / 2, h[0] + h[3] / 2, h[1] - h[2] / 2, h[1] + h[2] / 2)]), [["pumps", rect(P.pumps[0] - 1.5, P.pumps[0] + 1.5, P.pumps[1] - 3, P.pumps[1] + 3)], ["hut", rect(P.hut[0] - 3, P.hut[0] + 3, P.hut[1] - 2.5, P.hut[1] + 2.5)]], P.yard.cols.flatMap((x) => P.yard.rows.map((z) => ["wreck", rect(x - P.yard.half, x + P.yard.half, z - P.yard.half, z + P.yard.half)]))), bad = [];
  parts.forEach(([n, r], i) => { if (hit(r, strip)) bad.push(n + " " + i + " on the runway"); if (all.some((l) => hit(r, box(l)))) bad.push(n + " " + i + " in a building"); if (L.lanes.some((s) => s.pts.some((p) => gap(r, p[0], p[1]) < s.half))) bad.push(n + " " + i + " on a street"); for (let j = i + 1; j < parts.length; j++) if (hit(r, parts[j][1])) bad.push(n + " " + i + " into " + parts[j][0] + " " + j); }); ok(!bad.length, "airstrip: planes, hangars and wrecks each have room", bad.slice(0, 5).join("; ") || parts.length + " of them"); const tall = all.filter((l) => hit(box(l), rect(S.x - 22, S.x + 22, S.z0 - 160, S.z1 + 160))); ok(!tall.length, "airstrip: nothing stands under the approach", tall.length + " buildings"); }
// where the pictures are taken from (frontier-towns-page.js): somewhere a man can stand, not in a shack or in the sea
for (const t of drawn) { const V = t.L.def.view || {}, bad = [], O = t.L.def.oil && F.oilPlan, P = t.L.def.strip && F.airPlan; for (const k in V) { const [x, z] = V[k], X = t.cx + x, Z = t.cz + z, sea = F.coast(X, Z), pier = (t.L.def.piers || []).some(([a, b, dx, dz, len, w]) => { const h = (w || 4) / 2; return X >= t.cx + a - (dz ? h : 0) && X <= t.cx + a + dx * len + (dz ? h : 0) && Z >= t.cz + b - (dx ? h : 0) && Z <= t.cz + b + dz * len + (dx ? h : 0); });
    const lot = t.L.lots.concat(t.L.dead).find((l) => gap(box(l), X, Z) < 0.8); if (lot) bad.push(k + " stands in " + (lot.pick ? lot.pick.name : "a dead shop")); if (sea < 2 && !pier) bad.push(k + " stands in the sea (" + sea.toFixed(1) + " m)");
    if (O && [...O.tanks.map((q) => [q[0], q[1], O.tankR]), [...O.derrick, 6], ...O.columns.map((q) => [q[0], q[1], q[2]])].some((q) => Math.hypot(x - t.L.def.oil.x - q[0], z - t.L.def.oil.z - q[1]) < q[2] + 1)) bad.push(k + " stands in the works"); if (P && P.hangars.some((q) => Math.abs(x - q[0]) < q[3] / 2 + 1 && Math.abs(z - q[1]) < q[2] / 2 + 1)) bad.push(k + " stands in a hangar"); }
  ok(!bad.length, "view: every picture of " + t.name + " is taken from open ground", bad.join("; ") || Object.keys(V).length + " places"); }
// the camps: free ground round the fire and the cart, dry and level, and doors enough within reach to go round
for (const t of drawn) for (const [x, z, cx, cz] of t.L.def.camps || []) { const X = t.cx + x, Z = t.cz + z, all = t.L.lots.concat(t.L.dead), bad = []; for (const [px, pz, r, n] of [[X, Z, 5, "the fire"], [X + cx, Z + cz, 1.6, "the cart"]]) { for (const l of all) if (gap(box(l), px, pz) < r) bad.push(n + " is against " + (l.pick ? l.pick.name : "a derelict")); for (const s of t.L.lanes) if (s.pts.some((p) => Math.hypot(p[0] - px, p[1] - pz) < s.half + r)) bad.push(n + " is on " + s.name); if (F.motels.some((m) => Math.hypot(m.x - px, m.z - pz) < 20 + r) || F.crewLots.some((m) => Math.hypot(m.x - px, m.z - pz) < 17 + r)) bad.push(n + " is in somebody's yard"); if (F.coast(px, pz) < 6 || Math.abs(F.height(px, pz)) > 0.05) bad.push(n + " is not on dry level ground"); } const doors = t.L.lots.filter((l) => { const d = Math.hypot(l.door.x - X, l.door.z - Z); return d > 12 && d < 85; }).length; let shelter = 0; for (let k = 0; k < 48 && shelter < 2; k++) { const an = k * 0.31, sx = X + Math.cos(an) * 7, sz = Z + Math.sin(an) * 7; if (all.every((l) => gap(box(l), sx, sz) > 1.9) && t.L.lanes.every((s) => s.pts.every((p) => Math.hypot(p[0] - sx, p[1] - sz) > s.half + 3.5))) { shelter++; k += 12; } } if (shelter < 2) bad.push("no room for two shelters (" + shelter + ")");
  ok(!bad.length && doors >= 3, "camp: " + t.name + " at " + x + ", " + z + " has room, and " + doors + " doors to try", bad.join("; ")); }
// the ground kept for what comes next is still open: no lot, street, motel, crew house or survey lot on it, dry, and far enough from anybody
for (const q of F.reserved) {
  const hit = []; for (const t of drawn) { for (const l of t.L.lots.concat(t.L.dead)) if (Math.hypot(l.cx - q.x, l.cz - q.z) < q.r + Math.max(l.w, l.d) / 2) hit.push(t.name + " lot"); for (const s of t.L.lanes) if (s.pts.some((p) => Math.hypot(p[0] - q.x, p[1] - q.z) < q.r + s.half)) hit.push(t.name + " " + s.name); }
  for (const m of F.motels.concat(F.crewLots, F.plots)) if (Math.hypot(m.x - q.x, m.z - q.z) < q.r + 20) hit.push("a motel, crew house or lot"); if (q.on !== "road" && F.routes.some(([a, b, u, v]) => gap({ x0: Math.min(a, u) - 11, x1: Math.max(a, u) + 11, z0: Math.min(b, v) - 11, z1: Math.max(b, v) + 11 }, q.x, q.z) < q.r)) hit.push("a road");
  if (q.flat) { let hi = 0; for (let r = 0; r <= q.flat; r += 4) for (let a = 0; a < 6.28; a += 0.3) hi = Math.max(hi, Math.abs(F.height(q.x + Math.cos(a) * r, q.z + Math.sin(a) * r))); if (!(hi < 0.01)) hit.push("not level: " + hi.toFixed(2) + " m"); }
  ok(!hit.length && F.coast(q.x, q.z) > q.r, "reserved: " + q.name + " is still open ground", hit.join(", ") || q.r + " m round " + q.x + ", " + q.z);
}
// the surfaces: the shader's twin and the shader read the same numbers, and no street is one colour
const LT = F._landTest, nums = (t) => (t.match(/\d*\.\d+|\d+\.?\d*/g) || []).map(Number).filter((n) => n && n !== 1), glsl = new Set(nums(LT.LAND_GLSL).map((n) => +n.toFixed(4))), js = String(LT.soft), lost = nums(js).filter((n) => n > 2 && n < 1000 && !glsl.has(+n.toFixed(4)) && ![30, 150].includes(n)); ok(lost.length <= 2, "surfaces: the land's formula is the same in the shader and in its JS twin", "only in JS: " + lost.join(", "));
for (const [k, half] of [["snow", 4.8], ["dirt", 3.2], ["trodden", 0], ["gravel", 0], ["slabs", 0], ["lawn", 0], ["setts", 4.4], ["lane", 3.1], ["avenue", 5.6], ["slum", 4.2]]) { let lo = 1e9, hi = 0, sum = 0, n = 0; for (let l = 0; l < 24; l += 0.37) for (let m = -half || -2; m <= (half || 2); m += 0.23) { LT.PAINT[k](m, l, half); const v = (LT.o[0] + LT.o[1] + LT.o[2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; n++; } ok(hi - lo > (k === "lawn" ? 34 : k === "lane" ? 45 : 60) && lo > 5 && hi < 256, "surfaces: " + k + " is not a flat sheet", Math.round(lo) + " to " + Math.round(hi) + ", mean " + Math.round(sum / n)); if (half) ok(LT.PAINT[k](0, 3, half) > 0.95 && LT.PAINT[k](half + (k === "avenue" || k === "slum" ? 3.09 : 1.69), 3, half) < 0.35, "surfaces: " + k + " thins out at its edge"); }
for (const t of drawn) { const def = t.L.def; ok(def.surface && def.woods && (def.life || []).length > 8 && (def.people || []).length > 6, "lived in: " + t.name + " has its ground, its trees, its things and its people", (def.life || []).length + " things, " + (def.people || []).length + " people"); ok((def.life || []).every((q) => typeof q[1] === "string"), "lived in: nothing in " + t.name + " is put down without looking for clear ground"); }
const pk = src("src/core/packages.js"), wl = src("src/frontier/world.js"); ok(/CBZ\.frontier && \(CBZ\.frontier\.level<2 \|\| !\["police","government","military","casino"\]/.test(pk) && !/speedway|arena_|coliseum|raceway/i.test(wl.slice(wl.indexOf("F.prepare="))), "venues: no speedway and no fight stadium");
console.log("\n  " + passes + " passed, " + fails + " failed"); for (const s of sig) console.log("  " + s.name + ": " + s.w + " x " + s.h + " m, " + s.run + " m of street, " + s.lots + " lots (" + s.shops + " open shops, " + s.dead + " boarded), hills to " + s.hill + " m: " + s.kinds.join(", "));

const di = process.argv.indexOf("--draw");
if (di > 0) {
  const { writePng } = await import("./lib/png.mjs"), dir = process.argv[di + 1]; fs.mkdirSync(dir, { recursive: true });
  const want = process.env.ONLY ? process.env.ONLY.split(",") : null;                          // ONLY=4,13 draws those towns
  for (const t of drawn.filter((q) => !want || want.includes(String(q.i)))) {
    const L = t.L, m = 70, x0 = L.rect.minX - m, z0 = L.rect.minZ - m, S = Math.min(2.6, 760 / Math.max(L.rect.maxX - L.rect.minX, L.rect.maxZ - L.rect.minZ)), W = Math.round((L.rect.maxX - L.rect.minX + 2 * m) * S), H = Math.round((L.rect.maxZ - L.rect.minZ + 2 * m) * S), px = new Uint8Array(W * H * 4);
    const put = (i, c) => { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; }, rects = [];
    const add = (b, c) => rects.push([b, c]); for (const l of L.lots) { const b = box(l); add(b, [196, 188, 160]); const s = l.pick.shopKind ? 1 : 3; add({ x0: b.x0 + s, x1: b.x1 - s, z0: b.z0 + s, z1: b.z1 - s }, l.pick.shopKind ? [205, 92, 60] : [92, 110, 130]); }
    for (const l of L.dead) { const b = box(l); add({ x0: b.x0 + 1, x1: b.x1 - 1, z0: b.z0 + 1, z1: b.z1 - 1 }, [70, 62, 52]); }
    for (const q of F.motels) add({ x0: q.x - 15, x1: q.x + 15, z0: q.z - 15, z1: q.z + 15 }, [50, 150, 150]); for (const q of F.crewLots) add({ x0: q.x - 7, x1: q.x + 7, z0: q.z - 7, z1: q.z + 7 }, [150, 40, 90]);
    for (const k in F.MARKS) if (L.def[k]) add({ x0: t.cx + L.def[k].x - 6, x1: t.cx + L.def[k].x + 6, z0: t.cz + L.def[k].z - 6, z1: t.cz + L.def[k].z + 6 }, [20, 20, 20]);
    for (const [a, b, u, v, n] of L.def.piers || []) add({ x0: t.cx + Math.min(a, a + u * n) - 1.6, x1: t.cx + Math.max(a, a + u * n) + 1.6, z0: t.cz + Math.min(b, b + v * n) - 1.6, z1: t.cz + Math.max(b, b + v * n) + 1.6 }, [120, 92, 60]);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = x0 + i / S, z = z0 + j / S, y = F.height(x, z), sh = Math.max(-60, Math.min(60, (F.height(x + 4, z + 4) - y) * 9)); let c = [Math.min(255, 128 + y * 0.7 + sh), Math.min(255, 138 + y * 0.6 + sh), Math.min(255, 104 + y * 0.8 + sh)].map((v) => Math.max(0, v));
      const wet = F.coast(x, z); if (wet < 0) c = [52, 92, 116].map((v) => v * (1 + Math.max(-0.4, wet / 220)));
      if (F.routes.some(([a, b, u, v]) => x > Math.min(a, u) - 10 && x < Math.max(a, u) + 10 && z > Math.min(b, v) - 10 && z < Math.max(b, v) + 10)) c = [58, 60, 64];
      for (const s of L.lanes) for (const p of s.pts) if (Math.abs(p[0] - x) < s.half + 1 && Math.abs(p[1] - z) < s.half + 1 && Math.hypot(p[0] - x, p[1] - z) < s.half) { c = [112, 100, 84]; break; }
      for (const [b, q] of rects) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) c = q; put((j * W + i) * 4, c);
    }
    const f = path.join(dir, t.name.toLowerCase().replace(/ /g, "-") + ".png"); writePng(f, W, H, (i, j) => { const o = (j * W + i) * 4; return [px[o], px[o + 1], px[o + 2]]; }); console.log("  drew " + f + " " + W + "x" + H);
  }
}
process.exit(fails ? 1 : 0);
