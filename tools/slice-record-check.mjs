#!/usr/bin/env node
/* tools/slice-record-check.mjs: DOES THE RECORDING STILL DESCRIBE THE WORLD?

   src/city/slice_manifest.js holds what every landmass builder registers: its
   places and its roads. A normal start does not run the towns the player
   cannot see; it replays their records, and whatever is planned round them (a
   suburb's streets, a road into town) is planned round the RECORDING. When a
   town is redrawn and the recording is not made again, the two disagree: Cape
   Harbor's suburb left out the street down the town's west side, to keep clear
   of an outer street the town had not had for two weeks.

   This runs every builder for its records (no page: one small slice, so hardly
   a building stands) and compares them with the recording, builder by builder.

     nice -n 10 node tools/slice-record-check.mjs            the stale builders
     nice -n 10 node tools/slice-record-check.mjs --all      every builder
     nice -n 10 node tools/slice-record-check.mjs --starts [--against origin/main] [--device phone]
         what a start raises before the player moves, by this recording and by
         another commit's: the builders that run at once and their weight as
         recorded (seconds; builds nothing). The recording decides which
         builders a start may SKIP; how far the city is kept round the player
         is the view distance and does not come from it (citystream.js keepR).

   Exit 1 when any is stale: run tools/city-slice-trace.mjs on the merged tree
   (it needs a browser) and commit src/city/slice_manifest.js.
   Gang City only: Frontier replays nothing (city/worldmap.js), so it has no
   recording to go stale. */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { loadGame, bootCity, ROOT } from "./lib/city-node.mjs";
const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
const readRec = (t) => JSON.parse(/SLICE_MANIFEST = (\{[\s\S]*\});/.exec(t)[1]), FILE = "src/city/slice_manifest.js";
if (argv.includes("--starts")) {
  const dev = arg("--device", "phone"), ref = arg("--against", "origin/main");
  const G = loadGame({ device: dev, search: "seed=90210" }), C = G.CBZ, say = G.print;
  const recs = [[ref, readRec(execFileSync("git", ["show", ref + ":" + FILE], { cwd: ROOT, maxBuffer: 1 << 28 }).toString())], ["here", readRec(fs.readFileSync(ROOT + "/" + FILE, "utf8"))]];
  const ALWAYS = new Set(dev === "phone" ? ["lm:roadrules.js#2", "lm:wildnature.js"] : ["lm:roadrules.js#2", "lm:biome_forest.js", "lm:wildnature.js"]);   // city/worldmap.js SLICE_ALWAYS
  for (const [name, x, z] of [["downtown", 0, -700], ["pilot, Halloran Field", 0, -120], ["Fort Brandt", -3160, -2350], ["Cape Harbor", 490, 3095]]) {
    C.slice = null; C.streamBegin(x, z); const K = (a, b, c, d) => C.sliceKeepsRect(a, b, c, d), out = [];
    for (const [who, M] of recs) {
      // (the rule of city/worldmap.js slicePlan)
      let n = 0, meshes = 0, tris = 0, blind = 0; const run = new Set(), cell = M.cell;
      for (const b of C._landmassBuilders) {
        const key = b.bootKey || "order:" + b.order, r = M.builders[key];
        if (!r) { blind++; run.add(key); continue; }
        const hit = r.terrain || ALWAYS.has(key) || r.wide || (!r.cells.length) || r.cells.some((c) => K(c[0] * cell, (c[0] + 1) * cell, c[1] * cell, (c[1] + 1) * cell)) || (r.data.regions || []).some((g) => g && K(g.minX, g.maxX, g.minZ, g.maxZ));
        if (hit) { n++; run.add(key); meshes += r.meshes || 0; tris += r.tris || 0; }
      }
      out.push({ who, run, line: who.padEnd(12) + (n + blind) + " of " + C._landmassBuilders.length + " builders run at once (" + blind + " because they were never recorded); the recorded ones raise " + meshes + " meshes, " + (tris / 1e6).toFixed(2) + " M triangles" });
    }
    say(name + ", " + dev + ", kept " + Math.round(C.slice.keepR()) + " m round the player"); for (const o of out) say("   " + o.line);
    const [a, b] = out, more = [...b.run].filter((k) => !a.run.has(k)), less = [...a.run].filter((k) => !b.run.has(k));
    say("   " + (more.length || less.length ? "now also at the start: " + (more.join(", ") || "none") + "; no longer: " + (less.join(", ") || "none") : "the same builders"));
  }
  process.exit(0);
}
const G = loadGame({ device: "desktop", search: "stream=0&seed=90210" }), C = G.CBZ, say = G.print;
const q = C.sliceParse(arg("--at", "0,-700,60")); q.view = () => 40; q.keepR = () => q.r + q.view(); C.slice = q;

// each builder's own places and roads, as city/worldmap.js records them
const live = {}, KINDS = ["regions", "roads"];
for (const b of C._landmassBuilders) {
  const fn = b.fn, key = b.bootKey || "order:" + b.order;
  b.fn = function (city) {
    const n = KINDS.map((k) => (city[k] || []).length);
    try { return fn.apply(this, arguments); }
    finally { live[key] = {}; KINDS.forEach((k, i) => { live[key][k] = (city[k] || []).slice(n[i]).map((r) => Object.assign({}, r)); }); }
  };
}
bootCity(G, { origin: "exec", passes: false });

const M = readRec(fs.readFileSync(ROOT + "/" + FILE, "utf8"));
const box = (k, r) => {
  if (k === "regions") return [r.minX, r.maxX, r.minZ, r.maxZ];
  const w = (r.w || r.width || 10) / 2, h = (r.len || 0) / 2;
  return r.vertical ? [r.x - w, r.x + w, r.z - h, r.z + h] : [r.x - h, r.x + h, r.z - w, r.z + w];
};
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1);
let stale = 0, builders = 0; const rows = [];
for (const key of new Set([...Object.keys(M.builders), ...Object.keys(live)])) {
  const was = M.builders[key], now = live[key];
  if (!was || !now) { stale++; rows.push([1e6, key + ": " + (was ? "recorded, no longer built" : "built, never recorded")]); continue; }
  builders++;
  let gone = 0, fresh = 0, total = 0, eg = "";
  for (const k of KINDS) {
    const A = ((was.data || {})[k] || []).map((r) => [box(k, r), r]).filter((e) => e[0].every(Number.isFinite)), B = now[k].map((r) => [box(k, r), r]).filter((e) => e[0].every(Number.isFinite));
    total += B.length;
    const miss = A.filter((a) => !B.some((b) => same(a[0], b[0]))), add = B.filter((b) => !A.some((a) => same(a[0], b[0])));
    gone += miss.length; fresh += add.length;
    if (!eg && (miss.length || add.length)) { const e = (miss[0] || add[0]); eg = (miss.length ? "recorded but gone: " : "not recorded: ") + k.slice(0, -1) + " " + (e[1].name || e[1].owner || e[1].district || "") + " x " + Math.round(e[0][0]) + ".." + Math.round(e[0][1]) + ", z " + Math.round(e[0][2]) + ".." + Math.round(e[0][3]); }
  }
  if (gone + fresh) stale++;
  if (gone + fresh || argv.includes("--all")) rows.push([gone + fresh, (gone + fresh ? "STALE " : "ok    ") + key + ": " + gone + " recorded places and roads are gone, " + fresh + " new, of " + total + (eg ? "; " + eg : "")]);
}
say("recording made " + M.generatedAt + ", " + builders + " builders compared, " + stale + " stale");
for (const r of rows.sort((a, b) => b[0] - a[0])) say("  " + r[1]);
say(stale ? "FAIL  the recording is out of date. Run on the merged tree:  node tools/city-slice-trace.mjs   (needs a browser), then commit src/city/slice_manifest.js"
  : "ok    the recording describes the world as it is built");
process.exit(stale ? 1 : 0);
