#!/usr/bin/env node
/* tools/street-holes-check.mjs: NO SUBURB STREET STOPS IN GRASS AND GOES ON.

   Every straight street of every planned city and suburb ring (city/metro.js),
   as the ground draws it: its pieces, junctions, ramps and bridges end to end.
   What is missing between them must be something that is really there: the
   carriageway that crosses it, a freeway, a compound, the river.

     nice -n 10 node tools/street-holes-check.mjs [--root <tree>] [--show n]
   Exit 1 when a street has a hole. */
import { loadGame, bootCity, ROOT } from "./lib/city-node.mjs";
const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
const G = loadGame({ device: "desktop", root: arg("--root", ROOT), search: "seed=90210&stream=0" }), C = G.CBZ, say = G.print;
// (every builder for real, one small slice: the roads as they are, not as recorded)
const q = C.sliceParse("0,-700,60"); q.view = () => 40; q.keepR = () => q.r + q.view(); C.slice = q;
// (each plan's solve, caught as it is made: what the tiles draw from it is freed later)
const solves = [], was = C.metroGround.solve;
C.metroGround.solve = function (P) { const S = was.apply(this, arguments); if (!solves.some((e) => e.S === S)) solves.push({ P, S, pieces: S.pieces.slice() }); return S; };
bootCity(G, { origin: "exec", passes: false });
const RJ = 6 + 0.1;      // metro_ground.js: a junction reaches this far past the street it meets
let bad = 0, metres = 0, streets = 0; const rows = [];
for (const { P, S, pieces } of solves) {
  const roads = C.city.arena.roads.filter((r) => r && !r.metro && !r.elevated && isFinite(r.x) && r.len > 0);
  for (const s of S.streets) {
    streets++;
    const have = pieces.filter((p) => p.s === s).map((p) => [p.a0, p.a1]);
    for (const n of s.nodes) have.push([n.pos - n.hc - RJ, n.pos + n.hc + RJ]);
    for (const o of s.ovs) have.push([o.lo, o.hi]);
    for (const b of S.bridges || []) if (b.s === s) have.push([b.a0 - 2, b.a1 + 2]);
    const across = (minX, maxX, minZ, maxZ) => (s.axis === "x" ? s.at + s.h > minX && s.at - s.h < maxX : s.at + s.h > minZ && s.at - s.h < maxZ), along = (minX, maxX, minZ, maxZ) => (s.axis === "x" ? [minZ, maxZ] : [minX, maxX]);
    for (const r of S.excl) if (!(r.c && r.c.grade) && across(r.minX, r.maxX, r.minZ, r.maxZ)) have.push(along(r.minX, r.maxX, r.minZ, r.maxZ));
    for (const r of roads) { const w = (r.w || r.width || 12) / 2, q = r.vertical ? [r.x - w, r.x + w, r.z - r.len / 2, r.z + r.len / 2] : [r.x - r.len / 2, r.x + r.len / 2, r.z - w, r.z + w]; if (across(...q)) have.push(along(...q)); }
    if (P.river) for (let a = s.a0; a < s.a1; a += 4) { const x = s.axis === "x" ? s.at : a, z = s.axis === "x" ? a : s.at; if (P.riverDist(x, z) < P.river.half + 24) have.push([a - 2, a + 6]); }
    have.sort((p, q) => p[0] - q[0]);
    let at = s.a0; const holes = [];
    for (const [p, q] of have) { if (p > at + 0.5) holes.push([at, Math.min(p, s.a1)]); at = Math.max(at, q); if (at >= s.a1) break; }
    if (at < s.a1 - 0.5) holes.push([at, s.a1]);
    for (const h of holes) if (h[1] - h[0] > 1) { bad++; metres += h[1] - h[0]; const m = (h[0] + h[1]) / 2; rows.push([h[1] - h[0], P.id + " " + s.k + " street " + (s.axis === "x" ? "x " : "z ") + Math.round(s.at) + ": " + (h[1] - h[0]).toFixed(0) + " m of grass at " + (s.axis === "x" ? Math.round(s.at) + "," + Math.round(m) : Math.round(m) + "," + Math.round(s.at))]); }
  }
}
say((bad ? "FAIL  " : "ok    ") + bad + " holes, " + Math.round(metres) + " m of street missing, in " + streets + " straight streets of " + solves.map((e) => e.P.id).join(", "));
for (const r of rows.sort((a, b) => b[0] - a[0]).slice(0, +arg("--show", 16))) say("        " + r[1]);
process.exit(bad || !streets ? 1 : 0);
