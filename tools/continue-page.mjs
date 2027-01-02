/* IS THE CROWD STANDING WHEN THE CARD LIFTS? In a real page: a President's game is saved, the page is loaded again, Continue is
   pressed, and who stands outside is counted in the frame the loading card goes and for some seconds after it.
     node tools/continue-page.mjs <outdir> [origin] ["index.html?frontier=1"]                  (software rendering: minutes, not seconds) */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
const pw = createRequire(import.meta.url)("playwright"), OUT = process.argv[2], origin = process.argv[3] || "president", file = process.argv[4] || "index.html", ROOT = process.cwd(); fs.mkdirSync(OUT, { recursive: true });
const TYPE = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; return r.end(); } r.setHeader("content-type", TYPE[path.extname(f)] || "application/octet-stream"); r.end(b); }); }).listen(0);
await new Promise((r) => srv.once("listening", r));
const b = await pw.chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio", "--js-flags=--max-old-space-size=6000"] });
const page = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(); page.on("pageerror", (e) => console.log("ERR", String(e).slice(0, 300)));
await page.route("**/*", (r) => r.request().url().includes("127.0.0.1") ? r.continue() : r.abort());
// everything is uploaded and linked; only the pixels are not filled while it loads (without a graphics card that is nine tenths of the time)
await page.addInitScript(() => { const G = WebGL2RenderingContext.prototype; for (const k of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "drawRangeElements"]) { const f = G[k]; G[k] = function () { if (window.__ink) f.apply(this, arguments); }; } });
const shot = async (n) => { await page.evaluate(() => { window.__ink = true; CBZ.renderFrame && CBZ.renderFrame(); }); await page.screenshot({ path: path.join(OUT, n), timeout: 120000 }).catch((e) => console.log("no picture:", n)); await page.evaluate(() => { window.__ink = false; }); };
const T0 = Date.now(), say = (...a) => console.log(Math.round((Date.now() - T0) / 1000) + "s", ...a), url = `http://127.0.0.1:${srv.address().port}/${file}`;
const COUNT = `(() => { const A = CBZ.mob ? CBZ.mob.list() : [], P = CBZ.player.pos; return { crowds: A.map((m) => m.cause + ":" + m.agents + "/" + m.size), bodies: CBZ.mob ? CBZ.mob.bodies() : 0, near: CBZ.cityPeds.filter((p) => p.group && p.group.parent && !p._parked && Math.hypot(p.pos.x - P.x, p.pos.z - P.z) < 60).length, hour: +CBZ.cityHour().toFixed(2) }; })()`;
const WATCH = `window.__lift = null; (function f() { if (CBZ.game.state === "playing" && !CBZ.cardUp && !window.__lift) { window.__lift = { at: performance.now(), c: ${COUNT} }; } else requestAnimationFrame(f); })()`;
const play = async () => { await page.waitForFunction(() => window.CBZ && CBZ.game && document.getElementById("playBtn") && document.getElementById("playBtn").offsetParent, null, { timeout: 240000 }); };
const lifted = async () => { await page.waitForFunction(() => window.__lift, null, { timeout: 600000, polling: 250 }); return page.evaluate(() => window.__lift.c); };
await page.goto(url, { waitUntil: "load" }); await play(); say("menu");
await page.evaluate((o) => { CBZ.game.mode = "city"; CBZ.setCityOrigin(o); }, origin); await page.evaluate(WATCH);
await page.evaluate(() => { setTimeout(() => document.getElementById("playBtn").click(), 0); }); say("new game: card lifts with", JSON.stringify(await lifted()));
await page.evaluate(() => { CBZ.loopHold = true; for (let i = 0; i < 200; i++) CBZ.stepSim(1 / 20); CBZ.loopHold = false; });
const was = await page.evaluate(COUNT); await page.evaluate(() => CBZ.cityContinueSave()); await shot("left.png"); say("left with", JSON.stringify(was));
await page.reload({ waitUntil: "load" }); await play(); await page.evaluate(WATCH); say("button says", await page.evaluate(() => document.getElementById("playBtn").textContent));
await page.evaluate(() => { setTimeout(() => document.getElementById("playBtn").click(), 0); });
const up = await lifted(); await shot("lift.png"); say("continue: card lifts with", JSON.stringify(up));
await page.evaluate(() => { CBZ.loopHold = true; for (let i = 0; i < 100; i++) CBZ.stepSim(1 / 20); CBZ.loopHold = false; }); const then = await page.evaluate(COUNT); await shot("after.png"); say("five seconds later", JSON.stringify(then));
await b.close(); srv.close(); process.exit(0);
