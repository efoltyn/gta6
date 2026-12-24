#!/usr/bin/env node
/* tools/airline-timetable.mjs: THE HOURS OF FRONTIER'S AIRLINERS.
   Tries every stand and every hour for one line after another, so that no two aeroplanes meet on the ground and one at a
   time is on a runway (systems/airline.js uses / clash), and writes what it found into src/frontier/airports.js (SOLVED).
   Run it when an airport, a line or a number of F.airlineNet changes. Under a minute, no browser.
     node tools/airline-timetable.mjs          write it        --dry   only say it */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), FILE = path.join(ROOT, "src/frontier/airports.js"), no = () => {};
const x = { console: { log: no, warn: no, error: no }, Math, Date, performance, URLSearchParams, setTimeout: no, clearTimeout: no, location: { search: "?mode=city&frontier=1" }, localStorage: { getItem: () => null, setItem: no }, document: { createElement: () => ({ getContext: () => null, style: {} }), getElementById: () => null, querySelector: () => null, addEventListener: no }, addEventListener: no };
x.window = x; vm.createContext(x);
const hash = (a, b, s) => { let v = Math.imul(Math.round(a * 16) | 0, 1376312589) ^ Math.imul(Math.round(b * 16) | 0, 1013904223) ^ Math.imul(s | 0, 2246822519); v = Math.imul(v ^ (v >>> 16), 2246822519); return ((v ^ (v >>> 13)) >>> 0) / 4294967296; };
x.CBZ = { FRONTIER: true, CONFIG: {}, CITY: {}, game: { mode: "city", state: "playing" }, _landmassBuilders: [], _cityGroundHeightProviders: [], steps: (g) => g, stepped: function* () {}, hash01: hash, seedStream: () => () => 0.5, onUpdate: no, onAlways: no, addLandmass: no, deviceClass: "desktop", registerCityGroundHeight: no, registerCityRegion: (a, r) => r, player: { pos: { x: 0, y: 0, z: 0 } } };
const run = (f) => { try { vm.runInContext(readFileSync(path.join(ROOT, f), "utf8"), x, { filename: f }); } catch (e) { process.stderr.write(f + ": " + e.message + "\n"); } };
["src/vendor/three.r187.js", "src/systems/roadgraph.js"].forEach(run);
for (const m of readFileSync(path.join(ROOT, "index.html"), "utf8").matchAll(/src="(src\/frontier\/[a-z_]+\.js)/g)) run(m[1]);
["src/systems/airports.js", "src/city/airport_kit.js", "src/systems/airline.js"].forEach(run);
const C = x.CBZ, A = C.airline, F = C.frontier; F.airportRecords(); C.airline.boot();
const defs = F.airlineNet().lines, G = F.airports[0].ap.gates.length, combos = [];
for (let i = 0; i < G ** defs[0].loop.length; i++) combos.push(defs[0].loop.map((_, k) => Math.floor(i / G ** k) % G));      // (every field has as many stands as the first)
const sums = defs.map((d) => Math.max(...combos.map((s) => A.lineUp([{ ...d, stands: s }]).period))), P = Math.max(...sums);
const U = defs.map((d) => combos.map((s) => { const R = A.lineUp([{ ...d, stands: s, phase: 0 }], P); return A.uses(R.lines[0]); })), M = U[0][0].length;
let best = null, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, T0 = Date.now();
// how long nobody stands at one of the fields: the longest such while of the round, all fields together
const empty = (got) => { let sum = 0; for (const a of F.airports) { const on = new Uint8Array(M); for (const g of got) { const u = U[g.i][g.k]; for (let t = 0; t < M; t++) { const q = u[((t - g.s) % M + M) % M]; if (q && q.still && q.ap === a.id) on[t] = 1; } } let run = 0, most = 0; for (let t = 0; t < 2 * M; t++) { run = on[t % M] ? 0 : run + 1; most = Math.max(most, run); } sum += Math.min(most, M); } return sum * 2; };
const secs = 1000 * (+(process.argv.find((a) => a.startsWith("--secs=")) || "--secs=30").slice(7));
while (Date.now() - T0 < secs) {
  const order = defs.map((_, i) => i).sort(() => rnd() - 0.5), got = []; let bad = 0;
  for (const [n, i] of order.entries()) {
    let b = null; const want = Math.round((n + rnd() * 0.6) / defs.length * M);
    for (let q = 0; q < M / 2 && !(b && b.c === 0); q++) { const s = ((want + (q % 2 ? 1 : -1) * Math.ceil(q / 2) * 2) % M + M) % M;
      for (let t = 0; t < 14; t++) { const k = Math.floor(rnd() * combos.length); let c = 0; for (const g of got) { c += A.clash(U[g.i][g.k], U[i][k], s - g.s); if (b && c >= b.c) break; } if (!b || c < b.c) { b = { i, k, s, c }; if (!c) break; } } }
    got.push(b); bad += b.c; if (best && bad > best.bad) break;
  }
  if (got.length === defs.length && (!best || bad <= best.bad)) { const e = empty(got); if (!best || bad < best.bad || e < best.e) best = { bad, e, got: got.sort((a, b) => a.i - b.i) }; }
}
const S = { period: P, phase: best.got.map((g) => g.s * 2), stands: best.got.map((g) => combos[g.k]) };
process.stdout.write(`round ${P} s, ${best.bad} seconds of somebody in somebody's way, ${Math.round(best.e / F.airports.length)} s the longest a field stands empty\n${JSON.stringify(S)}\n`);
if (!process.argv.includes("--dry")) { const s = readFileSync(FILE, "utf8"); writeFileSync(FILE, s.replace(/const SOLVED=.*\/\*@SOLVED@\*\//, () => "const SOLVED=" + JSON.stringify(S) + ";/*@SOLVED@*/")); }
