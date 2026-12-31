#!/usr/bin/env node
/* tools/soak.mjs — LONG PLAY, AND WHAT IT LEAVES BEHIND.

   Boots Gang City (or Frontier) in Chromium or WebKit, plays one of the scenes
   in tools/soak-scenes.js over and over by CBZ.stepSim, draws every few steps,
   and after every game minute forces a collection and writes one line of
   counts. What climbs while the same loop repeats is a leak. Heap snapshots
   (Chromium) are read by tools/memscope.mjs's analyser.

     node tools/soak.mjs --scene foot --minutes 30 --out DIR
       --engine webkit      JavaScriptCore (heap by $vm)
       --frontier           the other world
       --origin president   the start (default hustler)
       --snap 5,25          heap snapshots at these game minutes
       --draw 8             a picture every n steps (0: none)
       --dt 0.05            the step
       --hold PORT          no scene: answers POST / with a body of page code
       --query a=b          more of the address
*/
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2), has = (n) => argv.includes("--" + n), opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : d; };
const engine = opt("engine", "chromium"), OUT = path.resolve(opt("out", "soak-out")), MIN = +opt("minutes", 20), DRAW = +opt("draw", 8), DT = +opt("dt", 0.05);
const scene = opt("scene", "foot"), origin = opt("origin", "hustler"), snaps = opt("snap", "").split(",").filter(Boolean).map(Number);
fs.mkdirSync(OUT, { recursive: true });
const T0 = Date.now(), log = (...a) => { const s = `[${((Date.now() - T0) / 1000).toFixed(0)}s] ${a.join(" ")}`; console.log(s); fs.appendFileSync(path.join(OUT, "log.txt"), s + "\n"); };

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg" };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(ROOT)) { r.writeHead(403).end(); return; }
  fs.readFile(f, (e, b) => { if (e) r.writeHead(404).end(); else r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }).end(b); });
});
await new Promise((k) => srv.listen(0, "127.0.0.1", k));

const pw = createRequire(import.meta.url)("playwright");
const browser = engine === "webkit" ? await pw.webkit.launch({ env: { ...process.env, JSC_useDollarVM: "1", ...(process.env.SOAK_JSC ? JSON.parse(process.env.SOAK_JSC) : {}) } })
  : await pw.chromium.launch({ args: ["--js-flags=--expose-gc --max-old-space-size=6000", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--enable-precise-memory-info"] });
const page = await browser.newPage({ viewport: { width: 280, height: 606 } });
page.setDefaultTimeout(0);
const errors = new Map();
const err = (s) => { s = String(s).slice(0, 900); const k = s.replace(/\d+/g, "#").slice(0, 200), e = errors.get(k); if (e) e.n++; else { errors.set(k, { n: 1, s }); log("ERROR", s.slice(0, 500)); } };
page.on("pageerror", (e) => err("pageerror " + (e.stack || e)));
page.on("console", (m) => { if (m.type() === "error") err(m.text()); });
page.on("crash", () => { log("PAGE CRASHED"); process.exit(3); });
await page.route((u) => u.hostname !== "127.0.0.1", (r) => r.abort());
await page.addInitScript((pixels) => {
  const S = window.__soak = { live: new Map(), timers: new Set(), every: new Set(), slow: [], t: 0, steps: 0 };
  const add = EventTarget.prototype.addEventListener, cut = EventTarget.prototype.removeEventListener, seen = new WeakMap(), n = S.live;
  const key = (t, k) => (t === window ? "window" : t && t.constructor && t.constructor.name || "?") + ":" + k;
  EventTarget.prototype.addEventListener = function (k, f, o) { if (f) { let m = seen.get(this); if (!m) seen.set(this, m = new Map()); let s = m.get(k); if (!s) m.set(k, s = new Set()); if (!s.has(f)) { s.add(f); const q = key(this, k); n.set(q, (n.get(q) || 0) + 1); } } return add.call(this, k, f, o); };
  EventTarget.prototype.removeEventListener = function (k, f, o) { const s = seen.get(this)?.get(k); if (s && s.delete(f)) { const q = key(this, k); n.set(q, n.get(q) - 1); } return cut.call(this, k, f, o); };
  const st = window.setTimeout, ct = window.clearTimeout, si = window.setInterval, ci = window.clearInterval;
  window.setTimeout = function (f, ms, ...a) { const id = st(typeof f === "function" ? function () { S.timers.delete(id); return f(...a); } : f, ms); S.timers.add(id); return id; };
  window.clearTimeout = function (id) { S.timers.delete(id); return ct(id); };
  window.setInterval = function (f, ms, ...a) { const id = si(f, ms, ...a); S.every.add(id); return id; };
  window.clearInterval = function (id) { S.every.delete(id); return ci(id); };
  // everything is uploaded, linked and bound; only the pixels are not filled, which without a graphics card is nine tenths of the time
  S.pixels = pixels; const G = WebGL2RenderingContext.prototype;
  for (const k of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "drawRangeElements"]) { const f = G[k]; G[k] = function () { if (S.pixels) f.apply(this, arguments); }; }
}, has("pixels"));
const url = `http://127.0.0.1:${srv.address().port}/index.html?mode=city&device=phone${has("frontier") ? "&frontier=1" : ""}${opt("query") ? "&" + opt("query") : ""}`;
await page.goto(url, { waitUntil: "load" });
await page.waitForFunction(() => window.CBZ && CBZ.setCityOrigin && CBZ.startLoop && document.getElementById("playBtn"), null, { polling: 500 });
log("page up");
const cdp = engine === "chromium" ? await page.context().newCDPSession(page) : null;
if (has("hold")) {
  http.createServer((q, r) => { let b = ""; q.on("data", (d) => b += d); q.on("end", async () => {
    try { if (q.url === "/measure") return r.end(JSON.stringify(await measure(), null, 1)); if (q.url === "/shot") { await page.evaluate(() => CBZ.renderFrame()); await page.screenshot({ path: path.join(OUT, "shot.png") }); return r.end("ok"); }
      if (q.url === "/profile") { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); const v = await page.evaluate(`(async()=>{${b}})()`); const { profile } = await cdp.send("Profiler.stop"); return r.end(JSON.stringify(v) + "\n" + profTop(profile)); }
      if (q.url === "/quit") { r.end("bye"); return finish(0); }
      if (q.url === "/reload-scenes") { await page.evaluate(fs.readFileSync(path.join(ROOT, "tools/soak-scenes.js"), "utf8")); return r.end("ok"); }
      const v = await page.evaluate(`(async()=>{${b}})()`); r.end(typeof v === "string" ? v : JSON.stringify(v, null, 1) || "undefined"); } catch (e) { r.end("THROWN " + (e.stack || e)); } }); }).listen(+opt("hold"), "127.0.0.1");
  log("holding on " + opt("hold"));
}
await page.evaluate((o) => { CBZ.setCityOrigin(o); setTimeout(() => document.getElementById("playBtn").click(), 0); }, origin);
// (its first whole frame is made: the rest of the loading screen waits for a picture that is cheap, which never comes without a graphics card)
await page.waitForFunction(() => CBZ.game.state === "playing" && (CBZ.cardUp === 2 && !CBZ.citySpawnBusy?.() || !CBZ.cardUp), null, { polling: 500 });
await page.evaluate(() => { CBZ.loopHold = true; CBZ.cardWarming = false; try { while (CBZ.beforePlayStep && CBZ.beforePlayStep()); } catch (e) { console.error(e); } CBZ.beforePlayDrop?.(); CBZ.cardUp = 0; CBZ.cardStill = false; CBZ.loadScreen.done?.(); });
log("playing");
await page.evaluate(fs.readFileSync(path.join(ROOT, "tools/soak-scenes.js"), "utf8"));

const COUNT = ["THREE.Object3D", "THREE.BufferGeometry", "THREE.BufferAttribute", "THREE.Material", "THREE.Texture", "Map", "Set", "Float32Array", "HTMLCanvasElement", "Node", "AudioNode", "WebGLBuffer", "WebGLTexture", "WebGLVertexArrayObject"];
function profTop(P, n = 45) {
  const by = new Map(), N = new Map(P.nodes.map((q) => [q.id, q])), up = new Map(); for (const q of P.nodes) for (const c of q.children || []) up.set(c, q.id);
  const self = new Map(); P.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + (P.timeDeltas[i] || 0))); let all = 0; const tot = new Map();
  const nm = (q) => { const f = q.callFrame; return (f.functionName || "(anon)") + " " + f.url.replace(/^.*\/src\//, "").replace(/\?.*/, "") + ":" + (f.lineNumber + 1); };
  for (const [id, t] of self) { all += t; const k = nm(N.get(id)); by.set(k, (by.get(k) || 0) + t); const seen = new Set(); for (let c = id; c != null; c = up.get(c)) { const m = nm(N.get(c)); if (!seen.has(m)) { seen.add(m); tot.set(m, (tot.get(m) || 0) + t); } } }
  const f = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, t]) => `${(t / 1000).toFixed(0).padStart(7)} ms ${(100 * t / all).toFixed(1).padStart(5)}%  ${k}`).join("\n");
  return "SELF\n" + f(by) + "\nTOTAL\n" + f(tot);
}
async function measure() {
  const o = { at: +(await page.evaluate(() => __soak.t / 60)).toFixed(2), wall: Math.round((Date.now() - T0) / 1000) };
  if (cdp) {
    await cdp.send("HeapProfiler.collectGarbage");
    const h = await cdp.send("Runtime.getHeapUsage"); o.heap = +(h.usedSize / 1048576).toFixed(1); o.back = +((h.backingStorageSize || 0) / 1048576).toFixed(1);
    for (const c of COUNT) try {
      const p = await cdp.send("Runtime.evaluate", { expression: c + ".prototype", objectGroup: "q" }), l = await cdp.send("Runtime.queryObjects", { prototypeObjectId: p.result.objectId, objectGroup: "q" });
      const n = await cdp.send("Runtime.callFunctionOn", { objectId: l.objects.objectId, functionDeclaration: "function(){return this.length}", returnByValue: true }); o[c.replace("THREE.", "")] = n.result.value;
    } catch (e) {}
    await cdp.send("Runtime.releaseObjectGroup", { objectGroup: "q" });
  }
  Object.assign(o, await page.evaluate(() => __soak.census()));
  return o;
}
async function snapshot(name) {
  process.env.MEMSCOPE_LIB = "1";
  const { SnapParser } = await import("./memscope.mjs"), p = new SnapParser(); let b = 0;
  const f = (m) => { b += m.chunk.length; p.push(m.chunk); }; cdp.on("HeapProfiler.addHeapSnapshotChunk", f);
  await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false }); cdp.off("HeapProfiler.addHeapSnapshotChunk", f); p.jsonMB = b / 1048576;
  const { snapTable } = await import("./soak-snap.mjs"); const f2 = path.join(OUT, name); await snapTable(p, f2); log("snapshot", name);
}
const finish = async (code) => { fs.writeFileSync(path.join(OUT, "errors.json"), JSON.stringify([...errors.values()], null, 1)); await browser.close(); srv.close(); process.exit(code); };

if (!has("hold")) {
  await page.evaluate(([s, d, dt]) => __soak.start(s, d, dt), [scene, DRAW, DT]);
  const rows = path.join(OUT, "minutes.jsonl"); let first = null, minute = 0;
  while (minute < MIN) {
    minute++;
    for (;;) { const r = await page.evaluate((m) => __soak.run(2500, m), minute); if (r.t >= minute * 60) break; }
    const o = await measure(); fs.appendFileSync(rows, JSON.stringify(o) + "\n"); first = first || o;
    log(`min ${o.at} heap ${o.heap ?? "?"}+${o.back ?? "?"} obj ${o.Object3D} geo ${o.geometries}/${o.BufferGeometry} tex ${o.textures} prog ${o.programs} loops ${o.loops} slow ${o.slowN} ${o.note}`);
    if (cdp && snaps.includes(minute)) await snapshot("snap-" + minute);
    fs.writeFileSync(path.join(OUT, "errors.json"), JSON.stringify([...errors.values()], null, 1));
  }
  fs.writeFileSync(path.join(OUT, "slow.json"), JSON.stringify(await page.evaluate(() => __soak.slow), null, 0));
  await finish(0);
}
