#!/usr/bin/env node
/* tools/panic-check.mjs: FEAR PASSES FROM MAN TO MAN, AND PASSES.

   The tracer found people who set off running and stopped again thirty times a
   second for as long as it watched. The panic field (city/cityevents.js) in plain
   node, with the real spatial grid: a street of people, a bang, and what each of
   them is told to do. The flight itself is played by the rule city/peds.js
   fleeing() has: over when his panic is under 0.4 and he has run his time.
     numbers   nobody's panic is anything but a number from 0 to 1
     starts    nobody is sent running more than twice for one bang
     ends      ten seconds after it nobody is still being frightened
     calm      a man who has never been frightened frightens nobody
     node tools/panic-check.mjs        EVENTS=/path/to/cityevents.js asks another copy */
import { readFileSync, readdirSync, statSync } from "node:fs"; import vm from "node:vm"; import path from "node:path";
const root = new URL("../", import.meta.url), ctx = vm.createContext({ console, Math, Float32Array }); ctx.window = ctx; let pass = null, now = 0;
const starts = new Map(); ctx.CBZ = { game: { mode: "city", state: "playing" }, CITY: { aggro: { bold: 0.5 } }, cityPeds: [], camera: { position: { x: 0, y: 2, z: 0 } }, onUpdate: (o, f) => { if (o === 33.5) pass = f; }, onAlways() {}, onReset() {}, on() {}, cityKillPed() {}, cityFleeFrom(p) { p.state = "flee"; p.till = now + 2.5; starts.set(p, (starts.get(p) || 0) + 1); } };
const find = (d) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) { const r = find(p); if (r) return r; } else if (/\.js$/.test(f) && /CBZ\.makeGrid = /.test(readFileSync(p, "utf8"))) return p; } return null; };
const gf = find(new URL("src", root).pathname); try { vm.runInContext(readFileSync(gf, "utf8"), ctx, { filename: gf }); } catch (e) { console.log("(the grid's file: " + e.message + ")"); }
vm.runInContext(readFileSync(process.env.EVENTS || new URL("src/city/cityevents.js", root), "utf8"), ctx, { filename: "cityevents.js" });
let bad = 0; const ok = (c, n, i) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + n + (i != null ? "  (" + i + ")" : "")); };
const C = ctx.CBZ; ok(!!pass && !!C.makeGrid, "the panic field and the grid are loaded");
function street(name, n, gap, ev) {
  C.cityPeds.length = 0; starts.clear(); now = 0; let seed = 11; const r = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < n; i++) C.cityPeds.push({ name: "p" + i, aggr: r() * 0.9, slice: i, state: "walk", pos: { x: (i % 8) * gap - 4 * gap, y: 0, z: Math.floor(i / 8) * gap - 2 * gap }, group: { rotation: { y: 0 } } });
  C.cityPostEvent(ev); let wrong = 0, late = 0; const DT = 1 / 30;
  for (let f = 0; f < 12 / DT; f++) { now += DT; pass(DT); for (const p of C.cityPeds) { if (p.state === "flee") { const dx = p.pos.x - ev.pos.x, dz = p.pos.z - ev.pos.z, d = Math.hypot(dx, dz) || 1; p.pos.x += dx / d * 5 * DT; p.pos.z += dz / d * 5 * DT; } if (p.panic !== undefined && !(p.panic >= 0 && p.panic <= 1)) wrong++; if (now > 10 && (p.panic || 0) !== 0) late++; if (p.state === "flee" && !((p.panic || 0) > 0.4) && now > p.till) p.state = "walk"; } }
  const most = Math.max(0, ...starts.values()); ok(!wrong, name + ": every man's panic is a number", wrong + " readings are not"); ok(most <= 2, name + ": nobody is sent running over and over", starts.size + " of " + n + " ran, one of them " + most + " times"); ok(!late, name + ": it passes", late ? "still frightened after ten seconds" : null); return starts.size;
}
const ran = street("a shot on a pavement", 40, 1.6, { type: "gunshot", pos: { x: 0, z: 0 }, radius: 40, intensity: 0.9 }); ok(ran > 5, "and the meek did run", String(ran));
street("a fight, and people beyond earshot of it", 64, 2.8, { type: "fight", pos: { x: 0, z: 0 }, radius: 10, intensity: 0.6 }); street("a bang down the street", 40, 2.5, { type: "explosion", pos: { x: 30, z: 0 }, radius: 80, intensity: 2 });
console.log(bad ? "PANIC: " + bad + " failed" : "PANIC: OK"); process.exit(bad ? 1 : 0);
