#!/usr/bin/env node
/* tools/frame-cost.mjs: WHAT ONE PICTURE COSTS IN SCRIPT, SCENE BY SCENE, ON A PHONE FOUR TIMES SLOWER.

     node tools/frame-cost.mjs [--frontier] [--scenes office,rally] [--throttle 4] [--root ../other/checkout]
                               [--out DIR] [--port 18800] [--hold] [--desktop] [--noprof]

   index.html as it ships in Chromium, phone profile. The game draws (three walks the scene, sorts,
   sets its uniforms) but every gl.draw* and clear is empty, so a software rasteriser hides nothing:
   what is timed is script. Each requestAnimationFrame callback is one row; the CPU profile is cut at
   the same clock, so the dearest frames are told by what ran IN them, not by an average.
   One world, the scenes in order: "first" means first in this world.
   --hold keeps it open: curl -s localhost:PORT/eval --data '<js>'; /scene/<name>; /prof/<seconds>; /rate/<n>; /calls/<seconds>; /noprof; /quit
   Two versions are compared by running both at once (PERF-NOTES.md): one after the other differs by a fifth. */
import http from "node:http";
import { createRequire } from "node:module";
import { createReadStream, statSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : process.argv[i + 1] == null || process.argv[i + 1].startsWith("--") ? true : process.argv[i + 1]; };
const ROOT = path.resolve(arg("root", path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")));
const PORT = +arg("port", 18800), FRONTIER = !!arg("frontier", false), RATE = +arg("throttle", 4), OUT = arg("out", ""), PROF = !arg("noprof", false), DEV = arg("desktop", false) ? "desktop" : "phone";
let chromium; for (const at of ["playwright", "/opt/node-tools/node_modules/playwright"]) try { ({ chromium } = require(at)); break; } catch {}
const t00 = performance.now(), log = (...a) => console.log(((performance.now() - t00) / 1000).toFixed(1).padStart(6), ...a), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2" };
const files = http.createServer((q, s) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); let st;
  try { if (!f.startsWith(ROOT)) throw 0; st = statSync(f); if (!st.isFile()) throw 0; } catch { s.writeHead(404); return s.end(); }
  s.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "content-length": st.size, "cache-control": "no-cache" }); createReadStream(f).pipe(s);
});
await new Promise((r) => files.listen(PORT + 1, "127.0.0.1", r));

// ---- in the page, before anything of the game --------------------------------------------------------------
const PAGE = `(() => {
  const G = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (k) { const c = G.apply(this, arguments);
    if (c && /webgl/.test(k) && !c.__quiet) { c.__quiet = 1; for (const n of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements", "clear", "clearBufferfv", "blitFramebuffer"]) if (c[n]) c[n] = function () {}; }
    return c; };
  const F = window.__F = { rows: [], on: false }, R = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => R((t) => { const a = performance.now(); try { fn(t); } finally { if (F.on && fn.name === "loop") F.rows.push([a, performance.now() - a]); } });
  F.mark = function __calib() { const a = performance.now(); while (performance.now() - a < 40); return a; };
})()`;
const HELP = `(() => {
  const C = CBZ, P = C.player, X = window.__X = {};
  X.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  X.at = (x, z, y) => { C.seatExit && C.seatExit(); P.pos.set(x, y != null ? y : (C.floorAt(x, z) || .1), z); P.vy = 0; };
  X.keep = () => { if (X.kept) return; X.kept = 1; C.onAlways(999, () => { if (!X.mortal && !P.dead) P.hp = P.maxHp || 100; if (X.each) X.each(); if (X.spin) C.cam.yaw += X.spin * Math.min(.05, C.wallDt || .016); }); };
  X.house = (min, far) => { let b = null, bd = 1e9; const from = X.home || P.pos; for (const r of C.airspace.records()) { const L = r.lot; if (!L || L.demolished || !L.building || !L.building.door) continue; const d = Math.hypot(r.cx - from.x, r.cz - from.z); if (d < (far || 1e9) && d > (min || 0) && d < bd) { bd = d; b = L; } } return b; };
  X.keep(); return 1; })()`;

/* A scene: before() sets it up unmeasured, then settle ms, then run() is measured for ms.  All in the page. */
const GANG = { x: 0, z: 0 };
const S = {
  office: { settle: 6000, ms: 8000, before: `X.home = { x: P.pos.x, z: P.pos.z }; X.spin = .5`, after: `X.spin = 0` },
  // (a crowd at the gate and his own people across from it: about 135 within 120 m)
  rally: { settle: 24000, ms: 12000, before: `X.at(773, -769); C.presidentPublic._gate.start({ here: true }); C.address.rally("mansion", { own: true }); X.spin = .7`, after: `X.spin = 0` },
  rallystill: { settle: 3000, ms: 8000, before: `X.at(773, -769)` },
  street: { settle: 9000, ms: 12000, before: `X.at(X.down.x, X.down.z); X.spin = .5`, after: `X.spin = 0` },
  shot: { settle: 2500, ms: 6000, before: `C.cityGiveWeapon && C.cityGiveWeapon("Glock 19", 200); X.spin = 0`, run: `C.fpsFire(true); await X.wait(900); C.fpsFire(false); await X.wait(1200); C.fpsFire(true); await X.wait(900); C.fpsFire(false)` },
  panic: { settle: 2000, ms: 9000, run: `C.cityGunshot && C.cityGunshot(P.pos.x, P.pos.z, C.city.playerActor, 60); C.cityPanic(P.pos.x, P.pos.z, 4, C.city.playerActor)` },
  explosion: { settle: 2500, ms: 9000, run: `const d = X.dir(14); C.detonate(d.x, null, d.z, "rpg", {}); await X.wait(3500); const e = X.dir(20); C.detonate(e.x, null, e.z, "grenade", {})` },
  police: { settle: 1000, ms: 25000, run: `C.game.heat = 400; C.game.wanted = 3; C.cityCrime(200, { type: "murder", x: P.pos.x, z: P.pos.z, instant: true })`, after: `C.cityWantedReset()` },
  drive: { settle: 2500, ms: 30000, before: `await X.car()`, run: `X.go(27)`, after: `X.each = null` },
  crash: { settle: 500, ms: 9000, run: `X.ram()`, after: `X.each = null; C.keys.w = false; C.seatExit && C.seatExit()` },
  building: { settle: 8000, ms: 12000, before: `X.enterFrom()`, run: `X.enter()`, after: `X.each = null` },
  death: { settle: 6000, ms: 9000, before: `X.at(X.down.x, X.down.z)`, run: `X.mortal = 1; C.cityKillPlayer("shot dead", { fromX: P.pos.x + 4, fromZ: P.pos.z })` },
  respawn: { settle: 0, ms: 14000, run: `C.cityRespawnNow()`, after: `X.mortal = 0` },
};
const MOVES = `(() => { const C = CBZ, P = C.player, X = __X;
  X.dir = (d) => { const f = new THREE.Vector3(); C.camera.getWorldDirection(f); const l = Math.hypot(f.x, f.z) || 1; return { x: P.pos.x + f.x / l * d, z: P.pos.z + f.z / l * d }; };
  // the thickest street: the pavement with most people and houses round it
  X.find = () => { let best = null, bn = -1; const R = C.airspace.records(); for (const p of C.cityPeds) { if (p.dead || !p.pos) continue; if (C.frontier ? Math.hypot(p.pos.x - 773, p.pos.z + 769) < 400 : 0) continue; let n = 0; for (const q of C.cityPeds) if (Math.abs(q.pos.x - p.pos.x) < 60 && Math.abs(q.pos.z - p.pos.z) < 60) n++; let h = 0; for (const r of R) if (Math.abs(r.cx - p.pos.x) < 120 && Math.abs(r.cz - p.pos.z) < 120) h++; const s = Math.min(n, 60) + h * 2; if (s > bn) { bn = s; best = { x: p.pos.x, z: p.pos.z, n, h }; } } return X.down = best; };
  X.car = async () => { let b = null, bd = 1e9; for (let k = 0; k < 40 && !b; k++) { for (const c of C.cityCars) { if (c.dead || c.player || !c.pos || c.boat || c.air || c.kind === "boat") continue; const d = Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z); if (d < bd) { bd = d; b = c; } } if (!b) await X.wait(500); } X.ride = b; if (b) { C.seatExit && C.seatExit(); C.cityEnterVehicle(b, { instant: true }); } return bd; };
  // along the longest road there is near here, at v m/s, his own wheel left alone: position on rails, everything else the game's
  X.go = (v) => { const A = C.city.arena, r0 = (A.roads || []).filter((r) => r && r.len > 60), c = X.ride; if (!c) return "no car"; let cur = null, bd = 1e9; for (const r of r0) { const h = r.len / 2, dx = r.vertical ? Math.abs(c.pos.x - r.x) : Math.max(0, Math.abs(c.pos.x - r.x) - h), dz = r.vertical ? Math.max(0, Math.abs(c.pos.z - r.z) - h) : Math.abs(c.pos.z - r.z), d = dx + dz - Math.min(400, r.len) * .3; if (d < bd) { bd = d; cur = r; } }
    let s = 1, T = performance.now(), q = cur.vertical ? c.pos.z : c.pos.x; const h = cur.len / 2 - 8; s = q > (cur.vertical ? cur.z : cur.x) ? -1 : 1; X.road = cur;
    X.each = () => { const n = performance.now(), dt = Math.min(.1, (n - T) / 1000); T = n; if (!P.driving) return; q += s * v * dt; const m = cur.vertical ? cur.z : cur.x; if (q > m + h) s = -1; if (q < m - h) s = 1; if (cur.vertical) { c.pos.x = cur.x + 2.2 * -s; c.pos.z = q; c.heading = s > 0 ? 0 : Math.PI; } else { c.pos.z = cur.z + 2.2 * s; c.pos.x = q; c.heading = s > 0 ? Math.PI / 2 : -Math.PI / 2; } c.speed = v; C.cam.yaw = Math.atan2(cur.vertical ? 0 : -s, cur.vertical ? -s : 0); }; return cur.len; };
  X.ram = () => { const c = X.ride; if (!c || !P.driving) return "not driving"; X.each = null; let b = null, bd = 1e9; for (const r of C.airspace.records()) { if (!r.lot || r.lot.demolished || Math.abs(r.yaw || 0) > .02) continue; const d = Math.hypot(r.cx - c.pos.x, r.cz - c.pos.z); if (d < bd) { bd = d; b = r; } } const x = b.cx, z = b.cz - b.hd - 30; c.pos.x = x; c.pos.z = z; c.pos.y = C.floorAt(x, z) || 0; c.heading = 0; c.speed = 26; C.keys.w = true; let n = 0; X.each = () => { if (n++ < 40 && c.pos.z < b.cz - b.hd - 4) { c.speed = 26; c.heading = 0; } }; return [b.cx, b.cz]; };
  X.enterFrom = () => { const L = X.house(60, 1500), b = L && L.building; X.L = L; if (!L) return "no house"; const d = b.door, n = d.nx != null ? [d.nx, d.nz] : [Math.sign(d.x - (b.ox != null ? b.ox : L.cx)) , 0]; X.D = { x: d.x, z: d.z, nx: n[0], nz: n[1] }; X.at(d.x + n[0] * 14, d.z + n[1] * 14); C.cam.yaw = Math.atan2(n[0], n[1]); return X.D; };
  X.enter = () => { const D = X.D; if (!D) return; let k = 14, T = performance.now(); X.each = () => { const n = performance.now(); k -= Math.min(.1, (n - T) / 1000) * 3.2; T = n; if (k < -5) return; const x = D.x + D.nx * k, z = D.z + D.nz * k; P.pos.x = x; P.pos.z = z; }; };
  return 1; })()`;

// ---- the player --------------------------------------------------------------------------------------------
const b = await chromium.launch({ headless: true, args: ["--mute-audio", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--js-flags=--expose-gc"] });
const x = await b.newContext(DEV === "phone" ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" } : { viewport: { width: 1280, height: 720 } });
await x.route((u) => u.hostname !== "127.0.0.1", (r) => r.abort());
const p = await x.newPage(), errors = new Map(), err = (m) => errors.set(m, (errors.get(m) || 0) + 1);
p.on("pageerror", (e) => err("page: " + String(e.stack || e).slice(0, 300)));
p.on("console", (m) => { if (m.type() === "error" && !/404|favicon|WebGL|GL Driver|ERR_FAILED/.test(m.text())) err(m.text().slice(0, 300)); });
await p.addInitScript(PAGE);
await p.goto(`http://127.0.0.1:${PORT + 1}/index.html?mode=city&seed=90210&cfg_PAUSE_ON_HIDDEN=0${DEV === "phone" ? "&device=phone" : ""}${FRONTIER ? "&frontier=1" : ""}${arg("query", "") ? "&" + arg("query", "") : ""}`, { waitUntil: "commit" });
await p.waitForFunction("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", null, { timeout: 300000, polling: 300 });
log("page ready", await p.evaluate("CBZ.deviceClass"));
await p.evaluate((o) => { if (o) CBZ.setCityOrigin(o); document.getElementById("playBtn").click(); }, arg("origin", FRONTIER ? "president" : ""));
await p.waitForFunction("CBZ.game.state === 'playing' && !CBZ.loadScreen.up() && !CBZ.cardUp", null, { timeout: 600000, polling: 500 });
log("playing");
const ev = (js) => p.evaluate(`(async () => { const C = CBZ, P = C.player, X = window.__X; ${js} })()`);
await p.evaluate(HELP); await p.evaluate(MOVES);
const cdp = await x.newCDPSession(p); await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: +arg("interval", 1000) });
let prof = PROF; const slow = (rate) => cdp.send("Emulation.setCPUThrottlingRate", { rate }); await slow(RATE);

const name = (q) => (q.callFrame.functionName || "(anon)") + " " + q.callFrame.url.replace(/^.*?\/src\//, "").replace(/\?.*/, "") + ":" + (q.callFrame.lineNumber + 1);
const pct = (a, f) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : 0, f1 = (v) => v.toFixed(1).padStart(7);
let OFF = null;                                        // the profiler's clock less the page's, µs (the same for good: read once)
async function measured(what, run, ms) {
  let R = null, a0 = 0;
  await p.evaluate("__F.rows = [], __F.on = true, 0");
  if (prof) { await cdp.send("Profiler.start"); a0 = await p.evaluate("__F.mark()"); }
  const t = performance.now(); if (run) { const r = await ev(run); if (r != null) log("  ", JSON.stringify(r)); }
  await sleep(Math.max(0, ms - (performance.now() - t)));
  const rows = await p.evaluate("(__F.on = false, __F.rows)"); if (prof) R = (await cdp.send("Profiler.stop")).profile;
  const w = rows.map((r) => r[1]).sort((m, n) => m - n), sum = { scene: what, frames: w.length, p50: pct(w, .5), p95: pct(w, .95), p99: pct(w, .99), max: w.at(-1) || 0, mean: w.reduce((m, n) => m + n, 0) / (w.length || 1), over50: w.filter((v) => v > 50).length / (w.length || 1), over100: w.filter((v) => v > 100).length };
  let text = `== ${what}: ${sum.frames} frames  p50 ${f1(sum.p50)}  p95 ${f1(sum.p95)}  p99 ${f1(sum.p99)}  max ${f1(sum.max)}  mean ${f1(sum.mean)}  >50ms ${(sum.over50 * 100).toFixed(1)}%  >100ms ${sum.over100}\n`;
  if (R) {
    const N = new Map(R.nodes.map((q) => [q.id, q])), up = new Map(); for (const q of R.nodes) for (const c of q.children || []) up.set(c, q.id);
    const paths = new Map(), pathOf = (id) => { let q = paths.get(id); if (!q) { q = []; for (let n = id; n != null; n = up.get(n)) q.unshift(name(N.get(n))); paths.set(id, q); } return q; };
    let T = R.startTime, cal = null; const at = []; R.samples.forEach((id, i) => { T += R.timeDeltas[i]; at.push(T); if (OFF == null && cal == null && pathOf(id).some((k) => k.includes("__calib"))) cal = T; });
    if (OFF == null) OFF = cal - a0 * 1000; const off = OFF, own = new Map(), all = new Map(), job = new Map(), jobOf = (q) => { let i = q.length - 1; while (i >= 0 && !q[i].includes("core/loop.js")) i--; return i < 0 ? q.at(-1) : i === q.length - 1 ? q[i] : q[i + 1]; }, fr = rows.map((r) => ({ a: r[0] * 1000 + off, b: (r[0] + r[1]) * 1000 + off, d: r[1], c: new Map(), own: new Map(), job: new Map() })); let k = 0;
    for (let i = 0; i < at.length; i++) { while (k < fr.length && at[i] > fr[k].b) k++; if (k >= fr.length) break; const f = fr[k]; if (at[i] < f.a) continue; const dt = Math.min((R.timeDeltas[i + 1] || 0), f.b - at[i]) / 1000, q = pathOf(R.samples[i]), me = q.at(-1), jb = jobOf(q); job.set(jb, (job.get(jb) || 0) + dt); f.job.set(jb, (f.job.get(jb) || 0) + dt); own.set(me, (own.get(me) || 0) + dt); f.own.set(me, (f.own.get(me) || 0) + dt); for (const n of new Set(q)) { all.set(n, (all.get(n) || 0) + dt); f.c.set(n, (f.c.get(n) || 0) + dt); } }
    const top = (m, n, by) => [...m].filter(([q]) => !/^\(root\)|loop\.js|^\(anon\) :1$/.test(q)).sort((q, r) => r[1] - q[1]).slice(0, n).map(([q, v]) => (v / by).toFixed(2).padStart(9) + "  " + q).join("\n");
    text += "-- by updater, ms a frame\n" + top(job, 60, w.length) + "\n-- own time, ms a frame\n" + top(own, 45, w.length) + "\n-- with all it calls\n" + top(all, 90, w.length) + "\n";
    const norm = new Map([...all].map(([q, v]) => [q, v / w.length]));
    for (const f of [...fr].sort((q, r) => r.d - q.d).slice(0, 7)) text += `-- a frame of ${f.d.toFixed(0)} ms (at ${((f.a - fr[0].a) / 1e6).toFixed(1)} s): its updaters\n` + top(f.job, 9, 1) + "\n   over the usual\n" + top(new Map([...f.c].map(([q, v]) => [q, v - (norm.get(q) || 0)])), 22, 1) + "\n";
  }
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(path.join(OUT, what + ".txt"), text); writeFileSync(path.join(OUT, what + ".json"), JSON.stringify({ ...sum, off: OFF, rows })); if (R) writeFileSync(path.join(OUT, what + ".cpuprofile"), JSON.stringify(R)); }
  console.log(text.split("\n").slice(0, OUT ? 13 : 1e9).join("\n")); return text;
}
// how often each function is called in a frame: a count is the same on every machine
async function calls(secs) {
  await cdp.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false }); await p.evaluate("__F.rows = [], __F.on = true, 0"); await cdp.send("Profiler.takePreciseCoverage");
  await sleep(secs * 1000); const n = await p.evaluate("(__F.on = false, __F.rows.length)"), { result } = await cdp.send("Profiler.takePreciseCoverage"); await cdp.send("Profiler.stopPreciseCoverage"); const all = [];
  for (const f of result) { const file = f.url.replace(/^.*?\/src\//, "").replace(/\?.*/, ""); let src = null; for (const q of f.functions) { const c = q.ranges[0].count; if (c < n * 20) continue; if (src == null) try { src = (await cdp.send("Runtime.evaluate", { expression: `fetch(${JSON.stringify(f.url)}).then((r) => r.text())`, awaitPromise: true, returnByValue: true })).result.value || ""; } catch { src = ""; } all.push([c / n, q.functionName || "(anon)", file + ":" + (src.slice(0, q.ranges[0].startOffset).split("\n").length)]); } }
  return n + " frames, calls a frame\n" + all.sort((a, b) => b[0] - a[0]).slice(0, 220).map(([c, m, w]) => c.toFixed(0).padStart(8) + "  " + m + " " + w).join("\n") + "\n";
}
async function scene(n) {
  const s = S[n]; if (!s) return "no scene " + n;
  try { await ev("if (!X.down) X.find()"); if (s.before) { const r = await ev(s.before); if (r != null) log("  ", JSON.stringify(r)); } await sleep(s.settle);
    const t = await measured(n, s.run, s.ms); if (s.after) await ev(s.after); return t; } catch (e) { log(n, "FAILED", String(e).slice(0, 300)); return String(e); }
}
await sleep(+arg("rest", 15) * 1000);
log("down", JSON.stringify(await ev("return X.find()")));
const want = arg("scenes", FRONTIER ? "office,rally,rallystill,panic,shot,explosion,street,drive,crash,building,police,death,respawn" : "street,shot,panic,explosion,drive,crash,building,police,death,respawn");
if (want !== "none") for (const n of String(want).split(",")) { log("scene", n); await scene(n); }
const tail = () => { for (const [m, n] of errors) console.log("ERROR x" + n + " " + m); };
tail();
if (arg("hold", false)) {
  http.createServer((q, s) => { let d = ""; q.on("data", (c) => d += c); q.on("end", async () => { try {
    if (q.url === "/quit") { s.end("bye\n"); await b.close(); process.exit(0); }
    if (q.url.startsWith("/scene/")) return s.end(await scene(q.url.slice(7)));
    if (q.url.startsWith("/prof/")) return s.end(await measured("prof", d, +q.url.slice(6) * 1000));
    if (q.url.startsWith("/calls/")) return s.end(await calls(+q.url.slice(7)));
    if (q.url.startsWith("/rate/")) { await slow(+q.url.slice(6)); return s.end("ok\n"); }
    if (q.url.startsWith("/noprof")) { prof = false; return s.end("ok\n"); }
    if (q.url === "/errors") return s.end([...errors].map(([m, n]) => n + " " + m).join("\n") + "\n");
    const r = await ev(/\breturn\b/.test(d) ? d : "return (" + d + ")"); s.end((typeof r === "string" ? r : JSON.stringify(r)) + "\n"); } catch (e) { s.end("ERR " + e + "\n"); } }); }).listen(PORT, "127.0.0.1", () => log("open on " + PORT));
} else { await b.close(); process.exit(0); }
