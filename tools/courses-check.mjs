#!/usr/bin/env node
/* tools/courses-check.mjs [gang|frontier]: the two racing venues (src/city/course_kit.js, course_horse.js, course_dog.js) in
   both games' real worlds, built in node, no browser. The lap closes and is as long as it says, headings run the race's way
   round, every gate stands on the track at every distance and nothing solid stands on the way, and no road, lot, water or
   anyone else's wall lies in a venue's box. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const world = process.argv[2];
if (!world) {
  const run = w => new Promise(go => { let out = ""; const t = Date.now(), k = spawn(process.execPath, ["--max-old-space-size=5000", fileURLToPath(import.meta.url), w]); k.stdout.on("data", d => out += d); k.stderr.on("data", d => out += d); k.on("close", c => { console.log(out + "        " + ((Date.now() - t) / 1000).toFixed(0) + " s"); go(c); }); });
  const bad = process.argv.includes("--one") ? [await run("gang"), await run("frontier")] : await Promise.all(["gang", "frontier"].map(run)); console.log(bad.some(Boolean) ? "FAILED" : "ok"); process.exit(bad.some(Boolean) ? 1 : 0);
}

const { loadGame, bootCity } = await import("./lib/city-node.mjs");
let bad = 0; const G = loadGame({ device: "desktop", frontier: world === "frontier", search: "seed=90210" }), CBZ = G.CBZ, say = G.print, hyp = Math.hypot, ok = (good, s) => { if (!good) bad++; say((good ? "  ok    " : "  FAIL  ") + s); };
bootCity(G, { spawn: { x: 0, z: -120 } }); const A = CBZ.city.arena; say(world === "frontier" ? "FRONTIER" : "GANG CITY");
{ const L = G.errors.concat(G.loadErrors).map(e => String(e.stack || e.message || e)).filter(e => /course|racing\.js/i.test(e)); ok(!L.length, "no exception from a venue" + (L.length ? ": " + L[0].slice(0, 300) : "")); }
// is there a wall within r of a place (a diagonal one is tried as it lies, not by the box round it)
let HERE = []; const wall = (x, z, r, skip) => { for (const c of HERE) { if (x < c.minX - r || x > c.maxX + r || z < c.minZ - r || z > c.maxZ + r || c.y0 > 2.5 || skip && skip.includes(c)) continue; if (c.yaw != null) { const dx = x - c.cx, dz = z - c.cz, k = Math.cos(c.yaw), n = Math.sin(c.yaw); if (Math.abs(dx * k - dz * n) > c.hw + r || Math.abs(dx * n + dz * k) > c.hd + r) continue; } return c; } return null; };
for (const id of ["horse", "dog"]) {
  const C = CBZ.courses && CBZ.courses[id]; if (!C) { ok(false, id + ": not there"); continue; }
  const B = C.box; HERE = CBZ.colliders.filter(c => c.maxX > B.minX && c.minX < B.maxX && c.maxZ > B.minZ && c.minZ < B.maxZ); const p = {}, q = {}, n = 480; say(" " + C.name + "  x " + Math.round(B.minX) + ".." + Math.round(B.maxX) + "  z " + Math.round(B.minZ) + ".." + Math.round(B.maxZ));
  C.at(0, 2, p); C.at(C.lap, 2, q); ok(hyp(p.x - q.x, p.z - q.z) < 0.01, "at(lap) is at(0)");
  let len = 0, turn = 0, worst = 0, out = 0, jump = 0; for (let i = 0; i < n; i++) { const a = C.at(i / n * C.lap, 0, {}), b = C.at((i + 1) / n * C.lap, 0, {}), m = C.at((i + 0.5) / n * C.lap, 0, {}), dx = b.x - a.x, dz = b.z - a.z, l = hyp(dx, dz); len += l; worst = Math.max(worst, 1 - (dx * Math.cos(m.heading) + dz * Math.sin(m.heading)) / l); const t = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)); turn += t; jump = Math.max(jump, Math.abs(b.y - a.y)); for (const d of [0, C.width]) { const e = C.at(i / n * C.lap, d, {}); if (e.x < B.minX || e.x > B.maxX || e.z < B.minZ || e.z > B.maxZ) out++; } }
  ok(Math.abs(len - C.lap) < C.lap * 0.002, "a lap is " + C.lap.toFixed(1) + " m (walked " + len.toFixed(1) + ")"); ok(worst < 0.002, "headings lie along the track"); ok(Math.abs(Math.abs(turn) - 2 * Math.PI) < 0.01 && turn < 0, "once round, to the left"); ok(jump < 0.2 && !out, "level enough, and inside the box");
  { const a = C.at(C.lap * 0.1, 0, {}), b = C.at(C.lap * 0.1, C.width, {}); ok(Math.abs(hyp(a.x - b.x, a.z - b.z) - C.width) < 0.01, "width " + C.width + " m"); }
  // every distance: the posts on the track, side by side, a way free of walls from there to the finish
  for (const D of C.distances) {
    C.gate.place(D.id); const P = Array.from({ length: C.gate.stalls }, (_, i) => C.gate.post(i, {})), on = P.every(o => o.d > 0 && o.d < C.width), side = P.every((o, i) => !i || Math.abs(hyp(o.x - P[i - 1].x, o.z - P[i - 1].z) - C.laneW) < 0.05), a = C.at(D.gateS, P[0].d, {}), run = (D.laps - 1) * C.lap + (C.lap - D.gateS);
    let hit = null; for (let s = 6; s < Math.min(run, C.lap) && !hit; s += 1.5) for (const d of [P[0].d, C.width / 2, P[P.length - 1].d]) { C.at(D.gateS + s, d, q); if (wall(q.x, q.z, 0.3, C._c.gate.cols)) { hit = Math.round(D.gateS + s) + " m, " + d.toFixed(1) + " m out"; break; } }
    ok(on && side && hyp(a.x - P[0].x, a.z - P[0].z) < 4 && Math.abs(run - D.m) < 6 && !hit, D.name + ": " + P.length + " stalls on the track, " + Math.round(run) + " m to run" + (hit ? ", BLOCKED at " + hit : ""));
  }
  const way = C.paddock && C.paddock.way && C.paddock.way(); if (way && id === "horse") { let hit = null; for (let i = 1; i < way.length; i++) for (let k = 0; k <= 20; k++) { const x = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * k / 20, z = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * k / 20; if (wall(x, z, 0.4)) hit = [i, k]; } ok(!hit, "the way from the paddock to the track is open" + (hit ? " (not at " + hit + ")" : "")); }
  // the near half stands, and a hand reaches every clerk from the public's side (as city/interactions.js asks it)
  { const k = C._c, cols = k.site.cols.length; let err = ""; try { const J = k.raise(); while (!J.next().done); } catch (e) { err = String(e.stack || e).slice(0, 300); } ok(!err, "the near half stands up" + (err ? ": " + err : "")); const W = k.staff.filter(w => w.on), shut = W.filter(w => CBZ.wallBetween(w.wx + Math.sin(w.yaw) * 1.6, w.wz + Math.cos(w.yaw) * 1.6, w.wx, w.wz, w.y + 1.25, { slotOver: w.y + 0.7 })); ok(W.length && !shut.length, W.length + " clerks within reach" + (shut.length ? ", but not " + shut.map(w => w.job + " " + (w.window || "")) : "")); }
  // whose ground it is
  const own = new Set(C._c.site.cols), over = (a, pad) => a.maxX > B.minX - pad && a.minX < B.maxX + pad && a.maxZ > B.minZ - pad && a.minZ < B.maxZ + pad, alien = CBZ.colliders.filter(c => !own.has(c) && over(c, 0) && !/course/.test(String(c.ref || "")));
  ok(!alien.length, "nobody else's walls in it" + (alien.length ? ": " + alien.length + ", first at " + Math.round(alien[0].minX) + "," + Math.round(alien[0].minZ) : ""));
  const road = (A.roads || []).filter(r => r.venueSite !== "racecourse").filter(r => { const w = (r.w || 10) / 2, l = (r.len || 0) / 2; return over(r.vertical ? { minX: r.x - w, maxX: r.x + w, minZ: r.z - l, maxZ: r.z + l } : { minX: r.x - l, maxX: r.x + l, minZ: r.z - w, maxZ: r.z + w }, 0); }); ok(!road.length, "no road through it" + (road.length ? ": " + road.map(r => r.name || r.district) : ""));
  const F = CBZ.frontier; if (CBZ.FRONTIER) { const R = (F.routes || []).filter(([a, b, u, v]) => over({ minX: Math.min(a, u) - 8, maxX: Math.max(a, u) + 8, minZ: Math.min(b, v) - 8, maxZ: Math.max(b, v) + 8 }, -14)); ok(!R.length, "no highway through it" + (R.length ? ": " + JSON.stringify(R) : "")); const N = (F.reserved || []).filter(r => r.kind !== "course" && over({ minX: r.x - (r.hx || r.r), maxX: r.x + (r.hx || r.r), minZ: r.z - (r.hz || r.r), maxZ: r.z + (r.hz || r.r) }, 0)).map(r => r.id || r.name); ok(!N.length, "no reserved ground under it" + (N.length ? ": " + N : "")); const M = (F.mesaPlan || []).filter(m => over({ minX: m.x - m.a, maxX: m.x + m.a, minZ: m.z - m.a, maxZ: m.z + m.a }, 0)).map(m => m.id), T = (F.towns || []).filter(t => over({ minX: t.x - 200, maxX: t.x + 200, minZ: t.z - 200, maxZ: t.z + 200 }, 0)).map(t => t.name); ok(!M.length && !T.length, "no mesa, no town within 200 m" + (M.length + T.length ? ": " + M.concat(T) : "")); }
  const lots = (A.lots || []).concat(A.annex && A.annex.lots || []).filter(l => over({ minX: l.cx - l.w / 2, maxX: l.cx + l.w / 2, minZ: l.cz - l.d / 2, maxZ: l.cz + l.d / 2 }, 2)); ok(!lots.length, "no lot in it" + (lots.length ? ": " + lots.map(l => l.building && l.building.name || l.kind) : ""));
  let lo = 9, hi = -9, wet = 0; const sea = CBZ.cityWaterAt; for (let x = B.minX; x <= B.maxX; x += 9) for (let z = B.minZ; z <= B.maxZ; z += 9) { const h = CBZ.cityGroundHeightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); if (!sea || sea(x, z)) wet++; } ok(lo > -0.5 && hi < 2.5 && !wet, "dry and level: " + lo.toFixed(2) + ".." + hi.toFixed(2) + " m");
  const L = (A.venues || []).find(l => l.course === id); ok(L && L.building.name === C.name, "on the map as " + (L && L.building.name) + ", " + (L && L.kind));
}
process.exit(bad ? 1 : 0);
