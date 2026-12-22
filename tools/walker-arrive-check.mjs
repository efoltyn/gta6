#!/usr/bin/env node
/* tools/walker-arrive-check.mjs: AN ORDINARY WALKER GETS TO WHERE HE IS GOING.

   Frontier found officers who ran past their post for ever: the steering kernel
   keeps a body two metres off a wall and holds a way once chosen, and a place to
   stand is often nearer to a wall than that (tools/officer-walk-check.mjs). The
   people of the street use the same kernel with their own rule. Here: the real
   kernel (city/citynav.js), the real motor (entities/moves.js) and the steering
   lines of city/peds.js move(), read out of the file, at a walk and at a run, on
   screen and off it, to the places people go: a shop window, a counter by a wall,
   a bench against a front, a cash machine, a bus stop at the kerb, a place in a
   corner, one in the open. From all round, every place 60 walks.
     node tools/walker-arrive-check.mjs      V=1 names every walk that fails      PEDS=/other/peds.js NAV=/other/citynav.js */
import { readFileSync } from "node:fs"; import vm from "node:vm";
const at = (f) => new URL("../" + f, import.meta.url), read = (f, e) => readFileSync(process.env[e] || at(f), "utf8");
const ctx = vm.createContext({ console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, performance: { now: () => 0 }, setTimeout() {}, setInterval() {}, addEventListener() {}, document: { addEventListener() {}, createElement: () => ({ getContext: () => null, style: {} }) } }); ctx.window = ctx;
const C = ctx.CBZ = { colliders: [], onUpdate() {}, onAlways() {}, onReset() {}, game: { mode: "city" }, CONFIG: {}, CITY: {}, city: { arena: null }, now: 0, groundAt: () => 0,
  rayColliders(ox, oy, oz, dx, dy, dz, T) { let best = null; for (const b of C.colliders) { if (oy < b.y0 || oy > b.y1) continue; let a = 0, e = T; for (const [o, d, lo, hi] of [[ox, dx, b.minX, b.maxX], [oz, dz, b.minZ, b.maxZ]]) { if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { e = -1; break; } continue; } const u = (lo - o) / d, v = (hi - o) / d; a = Math.max(a, Math.min(u, v)); e = Math.min(e, Math.max(u, v)); } if (a < e && (!best || a < best.t)) best = { t: a }; } return best; } };
vm.runInContext(read("src/entities/moves.js", "MOVES"), ctx, { filename: "moves.js" }); vm.runInContext(read("src/city/citynav.js", "NAV"), ctx, { filename: "citynav.js" });
const src = read("src/city/peds.js", "PEDS"), a = src.indexOf("    if (!order && !routed && !atDoor && cmdSpd > 0 && dist > 1.2 && CBZ.cityNav"), z = "} else { ped._prevSteerX = 0; ped._prevSteerZ = 0; }", b = src.indexOf(z, a) + z.length;
if (a < 0 || b < a) { console.log("FAIL peds.js's steering is not where it was"); process.exit(1); }
const steer = vm.runInContext("(function (ped, dx, dz, dist, cmdSpd, lod, gx, gz, dt) { const order = null, routed = false, atDoor = false, _ctxOut = { x: 0, z: 0 }; let tx = gx, tz = gz; if (ped._probeT > 0) ped._probeT -= dt;\n" + src.slice(a, b) + "\n return [tx, tz]; })", ctx);
const box = (x0, x1, z0, z1) => C.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: 0, y1: 4 });
box(-10, -1.1, -0.2, 0.2); box(1.1, 10, -0.2, 0.2); box(-10.2, -9.8, -18, 0.2); box(9.8, 10.2, -18, 0.2); box(-10.2, 10.2, -18.2, -17.8);      // a shop: a front with a door, two sides, a back
box(12.5, 20, -6, -5.6); box(12.5, 12.9, -6, 0);                                                                                            // and a corner of the next one
function walk(goal, from, spd, lod, secs) { const p = { pos: { x: from[0], y: 0, z: from[1] }, slice: 1 }, m = C.moves.motor(p), DT = 1 / 30, o = { speed: spd, stop: 0.45, accel: spd > 3 ? 5.5 : 3.6, lod, face: null, strafe: false, leg: false, vffX: 0, vffZ: 0, nbrs: null, nbrN: 0 }; let yaw = Math.atan2(goal[0] - from[0], goal[1] - from[1]), best = 1e9;
  for (let f = 0; f * DT < secs; f++) { const dx = goal[0] - p.pos.x, dz = goal[1] - p.pos.z, d = Math.hypot(dx, dz); best = Math.min(best, d); if (d < 0.75) return { t: f * DT }; const x0 = p.pos.x, z0 = p.pos.z, [tx, tz] = steer(p, dx, dz, d, spd, lod, goal[0], goal[1], DT); C.moves.step(m, p.pos, yaw, tx, tz, o, DT); yaw = m.yaw;
    for (const c of C.colliders) if (p.pos.x > c.minX - 0.3 && p.pos.x < c.maxX + 0.3 && p.pos.z > c.minZ - 0.3 && p.pos.z < c.maxZ + 0.3) { p.pos.x = x0; if (p.pos.x > c.minX - 0.3 && p.pos.x < c.maxX + 0.3 && p.pos.z > c.minZ - 0.3 && p.pos.z < c.maxZ + 0.3) { p.pos.x = x0; p.pos.z = z0; } } }
  return { t: null, best, end: Math.hypot(goal[0] - p.pos.x, goal[1] - p.pos.z) }; }
const G = { "a shop window (1.5 m from the glass)": [-4, 1.7], "a cash machine (0.8 m from the wall)": [4.5, 1.0], "a bench against the front (0.6 m)": [7, 0.8], "round the side, by the wall (1 m)": [-11.2, -6], "in a corner (1.2 m from both)": [14.1, -4.4], "a bus stop at the kerb (4 m)": [0, 4.2], "in the open": [26, 22] };
let bad = 0; for (const name in G) { const g = G[name], N = { walk: [0, 0], run: [0, 0] }, lost = []; for (const [how, spd, lod] of [["walk", 1.35, 0], ["walk", 1.35, 1], ["run", 4.8, 0]]) for (let k = 0; k < 20; k++) { const q = k / 20 * Math.PI * 1.1 - 0.05 * Math.PI, r = 9 + (k * 7) % 13, from = [g[0] + Math.cos(q) * r, Math.max(1.2, g[1]) + Math.abs(Math.sin(q)) * r + 0.4]; const w = walk(g, from, spd, lod, r / spd * 2.2 + 8); N[how][1]++; if (w.t != null) N[how][0]++; else lost.push(how + " from " + from.map((v) => v.toFixed(0)) + ": nearest " + w.best.toFixed(1) + " m, at the end " + w.end.toFixed(0)); }
  const ok = N.walk[0] >= N.walk[1] * 0.95 && N.run[0] >= N.run[1] * 0.95; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name.padEnd(40) + "walking " + N.walk.join(" of ") + ", running " + N.run.join(" of ")); if (process.env.V) for (const l of lost.slice(0, 6)) console.log("       " + l); }
console.log(bad ? "WALKER-ARRIVE: " + bad + " places people do not get to" : "WALKER-ARRIVE: OK"); process.exit(bad ? 1 : 0);
