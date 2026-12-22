#!/usr/bin/env node
/* tools/town-edge-order-check.mjs: A TOWN IS THE SAME TOWN WHICHEVER IS BUILT
   FIRST, IT OR THE SUBURBS ROUND IT.

   Goldspire, Cape Harbor and Neon Reef stand inside a ring of suburb laid by
   another builder (city/metro.js). A boot inside the town (a save there) raises
   the town first; any other boot replays the town's recorded places and roads,
   lays the ring, and raises the town when the player comes. This does either,
   with a recording it makes itself, and compares every lot of the town.

     T="nice -n 10 node tools/town-edge-order-check.mjs --town capeharbor"
     $T --order first --save first.json
     $T --order last --recording first.json --like first.json

       --save f.json       keep the lots, and what the town's builder registered
       --recording f.json  (--order last) what is replayed before the town stands
       --like f.json       fail unless every lot and site is the same as there
       --keeps f.json      fail if a lot or site there is missing here
       --asbefore          without the line the ring and the town share

   Exit 1 when a lot stands on a street of the ring, or a comparison fails. */
import fs from "node:fs";
import { loadGame, bootCity } from "./lib/city-node.mjs";
const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d), read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const ID = arg("--town", "capeharbor"), ORDER = arg("--order", "first"), R = +arg("--r", 170), REC = arg("--recording", null);
const G = loadGame({ device: "desktop", search: "stream=0&seed=90210" }), C = G.CBZ, say = G.print;
if (ORDER === "last" && !REC) { say("--order last needs --recording (made by --order first --save)"); process.exit(2); }
const at = { goldspire: C.SLICES.goldspire, capeharbor: C.SLICES["cape-harbor"], neonreef: C.SLICES["neon-reef"] }[ID];
if (argv.includes("--asbefore")) delete C.metroRingLand;
const q = C.sliceParse(at.x + "," + at.z + "," + R); q.view = () => 60; q.keepR = () => q.r + q.view(); C.slice = q;

const keyOf = (b) => b.bootKey || "order:" + b.order, KINDS = ["regions", "roads"], plain = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v && typeof v === "object" && v.isObject3D ? undefined : v)));
let town = null, NAME = ID, KEY = null, records = null, ringThen = -1, held = null;
const ring = (c) => ((c || C.city.arena).roads || []).filter((r) => r && r.owner === ID + "-ring").length;
const raise = C.buildTown;
C.buildTown = function (root, cfg) { const t = raise.apply(this, arguments); if (cfg.district === ID && !cfg.planOnly) { town = t; NAME = cfg.name; } return t; };
const rec = REC ? read(REC) : null;
for (const b of C._landmassBuilders) {
  const fn = b.fn, key = keyOf(b);
  if (ORDER === "last" && rec.key === key) {
    b.fn = (city) => {   // city/worldmap.js sliceReplay
      const put = { regions: rec.records.regions.map((r) => C.registerCityRegion(city, Object.assign({}, r))), roads: rec.records.roads.map((r) => Object.assign({}, r)) };
      (city.roads = city.roads || []).push(...put.roads); held = { fn, city, put };
    };
    continue;
  }
  b.fn = function (city) {
    const had = town, n = KINDS.map((k) => (city[k] || []).length), rings = ring(city);
    const r = fn.apply(this, arguments);
    if (town && !had) { KEY = key; ringThen = rings; records = {}; KINDS.forEach((k, i) => { records[k] = (city[k] || []).slice(n[i]).map(plain); }); }
    return r;
  };
}
const A = bootCity(G, { origin: "exec", passes: false });
if (held) {              // core/citystream.js streamQueueBuilder: the replayed copies out, the builder's own in
  for (const k of KINDS) { const drop = new Set(held.put[k]); held.city[k] = Object.assign(held.city[k], {}); for (let i = held.city[k].length - 1; i >= 0; i--) if (drop.has(held.city[k][i])) held.city[k].splice(i, 1); }
  ringThen = ring(held.city); held.fn(held.city); KEY = rec.key;
}
if (!town) { say("FAIL  " + ID + " was never raised"); process.exit(2); }
let on = 0; const lots = town.lots || [], sites = ((C._townEdge || {})[NAME] || {}).sites || [];
const list = lots.map((l) => [l.cx, l.cz, l.w, l.d].map((v) => v.toFixed(1)).join(",") + (l.fringe ? " edge" : "")).concat(sites).sort();
for (const l of lots) for (const r of A.roads) {
  if (r.owner !== ID + "-ring" || r.elevated || r.tunnel) continue;
  const w = (r.w || 10) / 2, x = l.w / 2 + (r.vertical ? w : r.len / 2) - Math.abs(l.cx - r.x), z = l.d / 2 + (r.vertical ? r.len / 2 : w) - Math.abs(l.cz - r.z);
  if (x < 0.4 || z < 0.4) continue;
  on++; say("FAIL  a lot at " + Math.round(l.cx) + "," + Math.round(l.cz) + (l.fringe ? " (edge)" : "") + " is " + Math.min(x, z).toFixed(1) + " m onto the ring's street at " + Math.round(r.x) + "," + Math.round(r.z));
}
say((on ? "FAIL  " : "ok    ") + ID + ", town " + ORDER + " (" + ringThen + " ring streets stood, " + ring() + " in the end): " + lots.length + " lots, " + lots.filter((l) => l.fringe).length + " at the edge, sites " + JSON.stringify(sites) + ", " + on + " on the ring's streets");
if (arg("--save", null)) fs.writeFileSync(arg("--save"), JSON.stringify({ key: KEY, list, records }));
for (const [flag, both] of [["--like", true], ["--keeps", false]]) {
  const f = arg(flag, null); if (!f) continue;
  const o = read(f).list, gone = o.filter((k) => !list.includes(k)), extra = both ? list.filter((k) => !o.includes(k)) : [], good = !gone.length && !extra.length;
  if (!good) on++;
  say((good ? "ok    " + (both ? "the same " + list.length + " lots and sites as " : "everything there is still here: ") : "FAIL  " + gone.length + " gone, " + extra.length + " new (" + gone.concat(extra).slice(0, 6).join(" | ") + ") against ") + f.split("/").pop());
}
if (!ring() || (ORDER === "last" && !ringThen)) { say("FAIL  the ring was not laid " + (ring() ? "before the town" : "") + ": nothing was tested"); process.exit(2); }
process.exit(on ? 1 : 0);
