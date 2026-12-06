#!/usr/bin/env node
/* tools/phone-numbers.mjs — WHAT EACH PLACE COSTS A PHONE, as one small file
   the phone report reads (.harness/presets/layout3d3-phone.numbers.json).

   It folds tools/speed.mjs --places runs (see tools/phone-places.js) into
   that file, one slot per build:
     b0   the tree before the first layout wave
     m    main as the third wave found it (both waves merged)
     me   this build (the third wave merged, the phone trims in)
   A run given replaces its slot; a slot not given keeps what the file had.

     node tools/phone-numbers.mjs --main <run.json> --now <run.json>
     node tools/phone-numbers.mjs --b0 <run.json> --b0main <run.json>   (the before-the-waves run and
                                                                          the main run taken beside it)
     [--file <numbers.json>]   default: .harness/presets/layout3d3-phone.numbers.json

   FRAME TIMES only compare inside one session: the shared Mac ran the first
   pair of runs at load 33-56 and a later main run at 11-17, and the same
   build's frames moved 30% between them. So `me` and `m` should come from
   runs taken back to back, and `b0` (measured beside an older main run,
   --b0main) is scaled place by place by main's own ratio between that older
   run and the current one: what before-the-waves would read now. Draw
   calls, triangles and memory do not move with the load and are not scaled.
   MEMORY per place is the session so far after a forced garbage collection
   (places are visited in the same order on every build), not the place alone. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const FILE = path.resolve(opt("--file") || path.join(ROOT, ".harness/presets/layout3d3-phone.numbers.json"));
const read = (f) => JSON.parse(fs.readFileSync(path.resolve(f), "utf8"));

const N = fs.existsSync(FILE) ? read(FILE) : {};
N.runs = N.runs || {}; N.boot = N.boot || {}; N.places = N.places || {};

// one place's numbers from a run's play spot
const sum = (L, re, col) => (L || []).filter((x) => re.test(x[0])).reduce((a, x) => a + x[col], 0);
function placeNums(o) {
  if (!o) return null;
  const d = o.drawn;
  return {
    calls: o.calls ? Math.round(o.calls.med) : null,
    tris: o.tris ? Math.round(o.tris.med / 1000) : null,                     // thousands
    ms: o.frame ? +o.frame.med.toFixed(1) : null,                            // the frame a player gets: max(CPU, GPU), median
    gpu: o.gpu ? +o.gpu.med.toFixed(1) : null,
    live: o.mem && o.mem.livePhone != null ? Math.round(o.mem.livePhone) : null,   // MB after a forced GC
    mb: o.mem && o.mem.phone != null ? Math.round(o.mem.phone) : null,       // MB as it stood
    arr: o.settle ? Math.round(o.settle.worstFrame) : null,                  // the worst frame while the place built
    arrBy: o.settle ? o.settle.worstBy || null : null,
    sea: +sum(o.updaters, /sea_craft\.js/, 3).toFixed(1),                    // ms a frame in the sea-animal updaters
    crowd: d ? sum(d.byTop, /city-ped-instances/, 1) : null,                 // draw calls of the instanced crowd
    lifts: d ? sum(d.byNear, /lift landing|lift-(leafs|buttons|lanterns)/, 1) : null,
    flags: d ? sum(d.byNear, /flagstaff/, 1) : null,
    safes: d ? sum(d.byNear, /> safe-/, 1) : null,                         // the shops' safes (city/bank.js citySafe)
    cars: o.people ? o.people.cars : null,
    probe: o.probe || null, info: o.info || null, spot: o.spot || null,
  };
}
function spotsOf(run) {
  const out = {};
  for (const m of Object.keys(run.detail || {})) {
    const r = run.detail[m] && run.detail[m][0];
    if (r && r.play && r.play.spots) for (const [s, o] of Object.entries(r.play.spots)) out[m + "/" + s] = o;
  }
  return out;
}
function bootOf(run, m) {
  const r = run.detail && run.detail[m] && run.detail[m][0], st = r && r.mem && r.mem.steady;
  return st ? { live: st.livePhone != null ? Math.round(st.livePhone) : null, heap: Math.round(st.liveHeap != null ? st.liveHeap : st.heap),
    gpu: Math.round(st.gpu), peak: r.mem.boot ? Math.round(r.mem.boot.phone) : null } : null;
}
function runMeta(run, f) {
  return { file: path.basename(f), commit: run.commit ? String(run.commit).replace(/\s*\(.*\)\s*$/, "") : null, at: run.at || null, device: run.device || null,
    load: run.uptimeStart ? run.uptimeStart.load1 : null, wallS: run.toolWallS || null };
}
function put(slot, f) {
  const run = read(f), S = spotsOf(run);
  N.runs[slot] = runMeta(run, f);
  for (const k of Object.keys(N.places)) if (N.places[k]) N.places[k][slot] = null;
  for (const [k, o] of Object.entries(S)) (N.places[k] = N.places[k] || {})[slot] = placeNums(o);
  for (const m of Object.keys(run.detail || {})) (N.boot[m] = N.boot[m] || {})[slot] = bootOf(run, m);
  console.log(`${slot}: ${Object.keys(S).length} places from ${path.basename(f)} (commit ${run.commit || "?"}, load ${N.runs[slot].load})`);
}

const given = { b0: opt("--b0"), b0main: opt("--b0main"), m: opt("--main"), me: opt("--now") };
if (!Object.values(given).some(Boolean)) { console.error("give at least one run: --main / --now / --b0 --b0main"); process.exit(2); }
for (const slot of ["b0", "b0main", "m", "me"]) if (given[slot]) put(slot, given[slot]);

// before-the-waves frame time, read at the current main run's machine load
for (const [k, p] of Object.entries(N.places)) {
  const b = p.b0;
  if (!b) continue;
  if (b.msRaw == null) b.msRaw = b.ms;
  const base = p.b0main, now = p.m;
  b.ms = base && now && base.ms && now.ms && b.msRaw != null ? +(b.msRaw * now.ms / base.ms).toFixed(1) : b.msRaw;
  b.scaled = !!(base && now && base.ms && now.ms);
}
N.note = "Written by tools/phone-numbers.mjs from tools/speed.mjs --device phone --places tools/phone-places.js runs. b0: before the layout waves; m: main as the third wave found it; me: this build. ms is the median frame (max of CPU and GPU) on the test Mac at the phone's settings; b0's is scaled to the m run's machine load (b0main: the main run taken beside it). live: MB in use after a forced GC, the session so far.";
fs.writeFileSync(FILE, JSON.stringify(N, null, 1) + "\n");
const row = (v) => v ? `${String(v.calls).padStart(4)}c ${String(v.tris).padStart(5)}k ${String(v.ms).padStart(5)}ms live ${String(v.live).padStart(4)} arr ${String(v.arr).padStart(5)}` : "-".padEnd(38);
for (const [k, p] of Object.entries(N.places)) console.log(k.padEnd(22), ["b0", "m", "me"].map((s) => `${s} ${row(p[s])}`).join(" | "));
console.log("wrote " + path.relative(process.cwd(), FILE));
