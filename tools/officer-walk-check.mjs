#!/usr/bin/env node
/* tools/officer-walk-check.mjs — AN OFFICER WALKS TO HIS PLACE AND STOPS THERE.
   The real steering kernel (city/citynav.js), the real last leg (city/police.js
   lastLeg), the real ray (systems/physics.js is heavy: a box ray stands in), before
   the front of a house: a door, windows, two side walls. He is sent to a post 1.5 m
   from the glass from the sides of the house, from up and down the street, from
   across it; and to one in the open, which always worked.
   Usage: node tools/officer-walk-check.mjs   (V=1 prints every pass) */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); let n = 0, bad = 0;
const ok = (v, name, more) => { if (v) n++; else bad++; if (!v || process.env.V) console.log((v ? "  ok   " : "  FAIL ") + name + (more != null ? "  (" + more + ")" : "")); };
const sb = { console, Math, Date, Object, Array, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Int8Array, Map, Set, WeakMap, Number, String, Infinity, NaN, JSON, isFinite, performance: { now: () => 0 }, setTimeout() {}, setInterval() {}, addEventListener() {}, document: { addEventListener() {}, createElement: () => ({ getContext: () => null, style: {} }) } }; sb.window = sb; vm.createContext(sb);
const C = sb.CBZ = { colliders: [], onUpdate() {}, onAlways() {}, game: { mode: "city" }, CONFIG: {}, CITY: {}, city: { arena: null },
  rayColliders(ox, oy, oz, dx, dy, dz, T) { for (const b of C.colliders) { if (oy < b.y0 || oy > b.y1) continue; let a = 0, e = T; for (const [o, d, lo, hi] of [[ox, dx, b.minX, b.maxX], [oz, dz, b.minZ, b.maxZ]]) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { e = -1; break; } continue; } const u = (lo - o) / d, v = (hi - o) / d; a = Math.max(a, Math.min(u, v)); e = Math.min(e, Math.max(u, v)); } if (a < e) return { t: a }; } return null; } };
vm.runInContext(fs.readFileSync(path.join(ROOT, "src/city/citynav.js"), "utf8"), sb, { filename: "citynav.js" });
const pol = fs.readFileSync(path.join(ROOT, "src/city/police.js"), "utf8"), i = pol.indexOf("const _legHit"), j = pol.indexOf("  function rawStep("); ok(i > 0 && j > i, "police.js has its last leg"); const lastLeg = i > 0 ? vm.runInContext("(function(CBZ){" + pol.slice(i, j) + "; return lastLeg;})(CBZ)", sb) : () => false, used = /contextSteer && gd > 1\.2 && !lastLeg\(c, hx, hz, gd\)/.test(pol); ok(used, "and his step asks it");
const wall = (a, b, c, d) => C.colliders.push({ minX: a, maxX: b, minZ: c, maxZ: d, y0: 0, y1: 4 });
wall(-10, -1.1, -0.2, 0.2); wall(1.1, 10, -0.2, 0.2); wall(-10.2, -9.8, -18, 0.2); wall(9.8, 10.2, -18, 0.2); wall(-10.2, 10.2, -18.2, -17.8);
// one frame of rawStep, without the rig
const walk = (post, from, secs = 25) => { const c = { pos: { x: from[0], y: 0, z: from[1] }, _steerX: 0, _steerZ: 0 }, o = { x: 0, z: 0 }; let far = 0, was = 1e9, turned = 0; for (let f = 0; f < secs * 60; f++) { const dx = post[0] - c.pos.x, dz = post[1] - c.pos.z, d = Math.hypot(dx, dz); if (d <= 0.8) return { t: f / 60, turned }; far = Math.max(far, d); let hx = dx / d, hz = dz / d; if (d > 1.2 && !(used && lastLeg(c, hx, hz, d))) { const px = c._steerX, pz = c._steerZ, q = C.cityNav.contextSteer(c.pos.x, c.pos.z, hx, hz, null, 0, px, pz, o, 1, 0); if (q && (q.x || q.z)) { if (px * q.x + pz * q.z < -0.2) turned++; c._steerX = q.x; c._steerZ = q.z; hx = q.x; hz = q.z; } } else if (d <= 1.2) { c._steerX = c._steerZ = 0; }
    const nx = c.pos.x + hx * 4.6 / 60, nz = c.pos.z + hz * 4.6 / 60; if (!C.colliders.some((b) => nx > b.minX - 0.3 && nx < b.maxX + 0.3 && nz > b.minZ - 0.3 && nz < b.maxZ + 0.3)) { c.pos.x = nx; c.pos.z = nz; } } return { t: null, left: Math.hypot(post[0] - c.pos.x, post[1] - c.pos.z), far, turned }; };
for (const [name, from] of [["the west side", [-12, -9]], ["further back on it", [-13, -8]], ["the east side", [12, -9]], ["further back on that", [13, -8]], ["down the street", [40, 5]], ["up the street", [-60, 5]], ["across the road", [6, 26]], ["a long way off", [40, 30]]])
  for (const px of [-2.3, 2.3]) { const r = walk([px, 1.5], from); ok(r.t != null, "from " + name + " to the " + (px < 0 ? "left" : "right") + " of the door", r.t != null ? r.t.toFixed(1) + " s" : "never: " + r.left.toFixed(0) + " m away at the end"); ok(r.turned <= 2, "and he does not dance on the way", r.turned + " turns"); }
{ const r = walk([30, 40], [-20, 30]); ok(r.t != null, "in the open, as before", r.t && r.t.toFixed(1) + " s"); }
{ // a house between him and it: he keeps the side he picked, and does not flicker (the kernel's own rule still holds)
  const r = walk([0, 14], [0.4, -30], 14); ok(r.turned <= 3, "a house in the way: he picks a side and keeps it", r.turned + " turns"); }
{ // from everywhere round the house. (Behind it he has no way to know the corners: that is a route finder's work, not a step's)
  let all = 0, got = 0, street = 0, sgot = 0; for (let x = -24; x <= 24; x += 4) for (let z = -28; z <= 26; z += 4) { if (x > -12 && x < 12 && z > -20 && z < 2) continue; for (const px of [-2.3, 2.3]) { const r = walk([px, 1.5], [x + 0.3, z + 0.2], 30); all++; if (r.t != null) got++; if (z > -2) { street++; if (r.t != null) sgot++; } } }
  ok(sgot >= street * 0.96, "from anywhere on the street's side he gets there", sgot + " of " + street); ok(got >= all * 0.8, "and from most places behind the house", got + " of " + all); }
console.log("  " + n + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
