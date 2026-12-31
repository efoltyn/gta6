#!/usr/bin/env node
/* tools/soak-node.mjs — tools/soak.mjs without a browser: the real game in plain node (tools/lib/city-node.mjs, a
   graphics card that only counts), the same scenes, many times faster. What a browser alone has (audio, DOM, the
   real card, JavaScriptCore) is asked in tools/soak.mjs.
     node --expose-gc --max-old-space-size=6000 tools/soak-node.mjs --scene foot --minutes 30 --out DIR
          [--frontier] [--origin id] [--snap 5,25] [--draw 6] [--dt 0.05] [--device phone] [--eval file.js]
          [--why 1000]   the functions of every script turn with a step longer than that many ms: why.txt */
import fs from "node:fs"; import path from "node:path"; import v8 from "node:v8"; import vm from "node:vm"; import inspector from "node:inspector";
import { loadGame, startRun, ROOT } from "./lib/city-node.mjs";
const argv = process.argv.slice(2), has = (n) => argv.includes("--" + n), opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const OUT = path.resolve(opt("out", "soak-out")), MIN = +opt("minutes", 20), snaps = opt("snap", "").split(",").filter(Boolean).map(Number); fs.mkdirSync(OUT, { recursive: true });
const real = performance.now.bind(performance), print = console.log.bind(console), T0 = real(), log = (...a) => { const s = `[${((real() - T0) / 1000).toFixed(0)}s] ${a.join(" ")}`; print(s); fs.appendFileSync(path.join(OUT, "log.txt"), s + "\n"); };
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} arcTo() {} ellipse() {} quadraticCurveTo() {} bezierCurveTo() {} addPath() {} roundRect() {} };
const G = loadGame({ device: opt("device", "phone"), frontier: has("frontier"), search: "profile=1" + (opt("query") ? "&" + opt("query") : "") });
log("loaded", G.loadErrors.length ? JSON.stringify(G.loadErrors).slice(0, 600) : "");
await startRun(G, { origin: opt("origin", "hustler") });
for (let i = 0; i < 400 && (globalThis.CBZ.cardUp === 1 || CBZ.citySpawnBusy?.()); i++) await G.play(1);
try { while (CBZ.beforePlayStep?.()); } catch (e) { G.errors.push(String(e.stack)); } CBZ.cardUp = 0; CBZ.cardStill = CBZ.cardWarming = false;
log("playing", CBZ.game.state, "peds", CBZ.cityPeds.length);
globalThis.__soak = { live: new Map(), timers: new Set(), every: new Set(), slow: [], t: 0, steps: 0 };
vm.runInThisContext(fs.readFileSync(path.join(ROOT, "tools/soak-scenes.js"), "utf8"), { filename: "soak-scenes.js" });
const S = __soak, seen = new Map();
const errors = () => { for (const e of G.errors.splice(0)) { const k = String(e).replace(/\d+/g, "#").slice(0, 160), q = seen.get(k); if (q) q.n++; else { seen.set(k, { n: 1, s: String(e) }); log("ERROR", String(e).slice(0, 700)); } } };
async function snapshot(name) {
  process.env.MEMSCOPE_LIB = "1"; const { SnapParser } = await import("./memscope.mjs"), p = new SnapParser(); let b = 0; const st = v8.getHeapSnapshot();
  st.setEncoding("latin1"); await new Promise((done, no) => { st.on("data", (c) => { b += c.length; p.push(c); }); st.on("end", done); st.on("error", no); }); p.jsonMB = b / 1048576; await (await import("./soak-snap.mjs")).snapTable(p, path.join(OUT, name)); log("snapshot", name);
}
if (opt("eval")) { globalThis.__play = G.play; const r = await vm.runInThisContext(`(async()=>{${fs.readFileSync(opt("eval"), "utf8")}})()`, { filename: opt("eval") }); print(typeof r === "string" ? r : JSON.stringify(r, null, 1)); errors(); process.exit(0); }
/* who was it: the processor's samples of the turn, kept when it had a long step in it */
const WHY = +opt("why", 0), ses = WHY ? new inspector.Session() : null, post = (m, p) => { let r; ses.post(m, p, (e, v) => { r = v; }); return r; };
if (ses) { ses.connect(); post("Profiler.enable"); post("Profiler.setSamplingInterval", { interval: 2000 }); }
function run(m) {
  if (!ses) return S.run(400, m).t;
  const n = S.slow.length; post("Profiler.start"); const t = S.run(8000, m).t, P = post("Profiler.stop").profile, long = S.slow.slice(n).filter((r) => r[1] > WHY); if (!long.length) return t;
  const N = new Map(P.nodes.map((q) => [q.id, q])), up = new Map(), self = new Map(), own = new Map(), tot = new Map(), add = (M, k, v) => M.set(k, (M.get(k) || 0) + v);
  for (const q of P.nodes) for (const c of q.children || []) up.set(c, q.id);
  P.samples.forEach((s, i) => add(self, s, P.timeDeltas[i] / 1000));
  const nm = (i) => { const f = N.get(i).callFrame; return (f.functionName || "(anon)") + " " + f.url.replace(/^.*\/(src|tools)\//, "") + ":" + (f.lineNumber + 1); };
  for (const [i, ms] of self) { add(own, nm(i), ms); const had = new Set(); for (let c = i; c != null; c = up.get(c)) { const k = nm(c); if (!had.has(k)) { had.add(k); add(tot, k, ms); } } }
  const top = (M, k) => [...M].sort((a, b) => b[1] - a[1]).slice(0, k).map(([w, v]) => v.toFixed(0).padStart(7) + " " + w).join("\n");
  fs.appendFileSync(path.join(OUT, "why.txt"), JSON.stringify(long) + "\nSELF\n" + top(own, 12) + "\nTOTAL\n" + top(tot, 45) + "\n\n"); return t;
}
S.start(opt("scene", "foot"), +opt("draw", 6), +opt("dt", 0.05));
for (let m = 1; m <= MIN; m++) {
  const a = real(); for (;;) { const t = run(m); await G.play(1); errors(); if (t >= m * 60) break; }
  const w = real(); gc(); gc(); const M = process.memoryUsage(), o = Object.assign({ at: m, wall: Math.round((w - a) / 1000), heap: +(M.heapUsed / 1048576).toFixed(1), back: +(M.arrayBuffers / 1048576).toFixed(1) }, S.census());
  fs.appendFileSync(path.join(OUT, "minutes.jsonl"), JSON.stringify(o) + "\n");
  log(`min ${m} (${o.wall}s) heap ${o.heap}+${o.back} scene ${o.scene} geo ${o.geometries} tex ${o.textures} timers ${o.timers} peds ${o.peds} cars ${o.cars} prog ${o.programs} loops ${o.loops} slow ${o.slowN} step ${o.stepMs}ms ${o.note}`);
  if (snaps.includes(m)) await snapshot("snap-" + m);
  fs.writeFileSync(path.join(OUT, "errors.json"), JSON.stringify([...seen.values()], null, 1)); fs.writeFileSync(path.join(OUT, "slow.json"), JSON.stringify(S.slow));
}
process.exit(0);
