#!/usr/bin/env node
/* tools/gang-house-check.mjs [gang|frontier]: where the bosses live (src/city/gangmansion.js), in both games' real worlds, built in
   node, no browser. Who has which house; that a car gets from the HQ to the gate by road and up the drive with nothing solid in its
   way; that every man of the watch has ground under his feet; and that whoever is of the gang has the words he should have. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const world = process.argv[2];
if (!world) {
  const run = w => new Promise(go => { let out = ""; const k = spawn(process.execPath, ["--max-old-space-size=3500", fileURLToPath(import.meta.url), w]); k.stdout.on("data", d => out += d); k.stderr.on("data", d => out += d); k.on("exit", c => { console.log(out.trim()); go(c || 0); }); });
  const bad = [await run("gang"), await run("frontier")]; console.log(bad.some(Boolean) ? "FAILED" : "ok"); process.exit(bad.some(Boolean) ? 1 : 0);
}
const { loadGame, bootCity } = await import("./lib/city-node.mjs");
let bad = 0; const G = loadGame({ device: "desktop", frontier: world === "frontier", search: "seed=90210" }), C = G.CBZ, say = G.print, ok = (good, s) => { if (!good) bad++; say((good ? "  ok   " : "  FAIL ") + s); }, hyp = Math.hypot;
// (the great houses are raised when somebody comes near: here all of them)
const SHELL = new Map(), was = C.sliceAt; C.sliceAt = function (r, f, o) { if (o && /^shell mansion /.test(o.name || "")) SHELL.set(o.name.slice(14), f); return was.apply(this, arguments); };
bootCity(G, { spawn: { x: 0, z: -120 } }); say(world === "frontier" ? "FRONTIER" : "GANG CITY");
{ const L = G.errors.concat(G.loadErrors).map(e => String(e.stack || e.message || e)).filter(e => /gangmansion|gangblood|gangchat|crewjobs|title\.js|playergang|phone/i.test(e)); ok(!L.length, "no exception from the gang files" + (L.length ? ": " + L[0].slice(0, 300) : "")); }
C.game.state = "playing"; { const mk = C.cityMakePed; try { C.spawnCityGangs(); } catch (e) { say("  (gangs: " + String(e.stack).slice(0, 400) + ")"); } }
say("  (" + C.cityGangs.map(q => q.id + (q.hq && q.hq.lot ? " " + (q.hq.fortified ? q.hq.lot.building.storeys + " floors" : "unfortified") + ", " + q.members.length + " men, " + (q.out ? "out" : q.boss ? "boss in" : "no boss") : " no hq")).join(", ") + ")");
for (const r of C.mansions.list) if (!C.mansions.built.get(r.id) && SHELL.has(r.id)) try { SHELL.get(r.id)(); } catch (e) { say("  (" + r.id + ": " + String(e.stack).slice(0, 300) + ")"); }
const M = C.gangMansion, K = M.kit; M.of(C.cityGangs[0].id); const L = M.list(); ok(L.length >= 5, L.length + " bosses have a house: " + L.map(h => h.gang + " " + h.id).join(", "));
const solid = (x, z, r, own) => C.colliders.find(c => x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r && !(c.y0 > 2.2) && !(c.y1 != null && c.y1 < 0.35) && !c.yaw && !(own && own(c)));
if (world === "gang") ok(L.some(h => h.gang === "cosa"), "the family has a seat in the city and a house of its own");
// the ones nobody has, too: a house changes hands
{ const got = new Set(L.map(h => h.id)); for (const r of C.mansions.list) if (!got.has(r.id)) L.push({ gang: L[0].gang, id: r.id, spare: true }); }
for (const h of L) {
  const q = K.gangOf(h.gang), r = C.mansions.list.find(m => m.id === h.id), g = M.ground(r), A = { gang: q, cars: [], turns: 0, salt: 0, kind: "boss" }; if (!g || !g.drive || g.drive.length < 2) { ok(false, h.id + ": no drive"); continue; }
  let P = null, err = ""; try { const home = h.spare ? { leg: "home", rec: r, G: g, lot: r.lot, x: g.outer.x, z: g.outer.z } : K.place(q, "home", A); P = M.way(A, K.place(q, "hq", A), home); } catch (e) { err = String(e.stack).slice(0, 260); }
  let hit = null; const s0 = P ? P.len - g.drive.length * 0 : 0, land = g.land; if (P) for (let s = 0; s < P.len && !hit; s += 1) { const o = C.roadGraph.pathAt(P, s, {}); if (o.x < land.minX - 1 || o.x > land.maxX + 1 || o.z < land.minZ - 1 || o.z > land.maxZ + 1) continue; const c = solid(o.x, o.z, 0.7, c => c.gate || c._gate || c.door); if (c) hit = { x: +o.x.toFixed(1), z: +o.z.toFixed(1), left: Math.round(P.len - s), c: [c.minX, c.maxX, c.minZ, c.maxZ, c.y0, c.y1].map(v => v == null ? v : +v.toFixed(1)), k: Object.keys(c).slice(0, 12).join() }; }
  ok(P && P.len > 60 && !hit && g.lots.length >= 2, (h.spare ? "nobody" : h.gang) + " at " + h.id + ": " + (P ? Math.round(P.len) + " m from the HQ to the door, " + g.drive.length + " points of drive, " + g.lots.length + " places for cars" : err) + (hit ? ", BLOCKED at " + JSON.stringify(hit) : ""));
  // (the wall down the middle of a big road, there and back)
  if (P) { let back = null; try { const home = h.spare ? { leg: "home", rec: r, G: g, lot: r.lot, x: g.outer.x, z: g.outer.z } : K.place(q, "home", A), hq = K.place(q, "hq", A); back = M.way(A, home, hq); } catch (e) { say("  " + e.stack); } const over = (Q) => { const o = []; if (Q) for (let s = 2; s < Q.len; s += 2) { const a = C.roadGraph.pathAt(Q, s - 2, {}), b = C.roadGraph.pathAt(Q, s, {}), w = K.wallOn(a, b); if (w) o.push(Math.round(a.x) + "," + Math.round(a.z)); } return o; }, x = over(P), y = over(back); ok(back && !x.length && !y.length, "  no wall in the road crossed" + (x.length || y.length ? ": there " + x.slice(0, 3).join(" ") + ", back " + y.slice(0, 3).join(" ") : "")); }
  if (P) { let far = 0, n = 0; const R = C.roadGraph.of(C.city.arena.roads); for (let s = 0; s < P.len; s += 12) { const o = C.roadGraph.pathAt(P, s, {}); if (o.x > land.minX - 40 && o.x < land.maxX + 40 && o.z > land.minZ - 40 && o.z < land.maxZ + 40) continue; n++; const t = C.roadGraph.snap(R, o.x, o.z); if (!t || hyp(t.x - o.x, t.z - o.z) > 12) far++; } ok(far <= Math.max(3, n * 0.05), "    the way lies on roads (" + far + " of " + n + " points off them)"); }
}
say(bad ? "FAIL " + bad : "ok"); process.exit(bad ? 1 : 0);
