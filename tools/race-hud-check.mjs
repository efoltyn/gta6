#!/usr/bin/env node
/* tools/race-hud-check.mjs: the race display (src/ui/race_hud.js) run through pretend races in a browser, 20 seconds.
   The place it paints, the lap it writes and the racers it puts on the map are compared with the race itself; every
   piece stays on the glass, off the thumbs and off its neighbours; after stop() nothing is left. */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(import.meta.url)("playwright");
let bad = 0;
const ok = (name, good, got) => { if (!good) bad++; console.log((good ? "  ok    " : "  FAIL  ") + name + (got == null ? "" : "  (" + got + ")")); };

const TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPE[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
}).listen(0, "127.0.0.1");
await new Promise((go) => server.once("listening", go));

// the page's time is ours, and what is painted on the two canvases is written down
function ours() {
  let T = 0, id = 0; const Q = new Map();
  performance.now = () => T; window.requestAnimationFrame = () => 0;
  window.setTimeout = (f, ms) => { Q.set(++id, [T + (ms || 0), f]); return id; }; window.clearTimeout = (i) => Q.delete(i);
  window.tick = (ms) => { T += ms; for (const [i, [at, f]] of [...Q]) if (at <= T) { Q.delete(i); f(); } };
  const D = CanvasRenderingContext2D.prototype, text = D.fillText, pic = D.drawImage; window.painted = { place: "", map: [] };
  D.fillText = function (t) { if (this.canvas.parentNode && this.canvas.parentNode.className === "rh-place" && /^\d+$/.test(t)) painted.place = +t; return text.apply(this, arguments); };
  D.drawImage = function (i, x, y, w, h) { if (this.canvas.className === "rh-map") { if (!x && !y) painted.map = []; else painted.map.push([x, y, w, h]); } return pic.apply(this, arguments); };
}

// one whole race, frame by frame
function race(kind, n) {
  const F = raceHudFake(kind, { n }), HUD = CBZ.raceHud, $ = (s) => document.querySelector("#raceHud " + s), said = new Set(), W = [];
  const r = { places: new Set(), wrongPlace: 0, wrongLap: 0, off: 0, last: 0, under: 0, frames: 0, said: "" };
  HUD.lights(3, false); r.lamps = document.querySelectorAll(".rh-lamps.on .r").length;
  HUD.lights(5, true); tick(1200); r.dark = !$(".rh-lamps.on");
  for (let t = 0.04; !F.done && t < 200; t += 0.04) {
    tick(51); const q = F.frame(t); if (F.done) break;
    r.places.add(q.place); if (painted.place !== q.place) r.wrongPlace++;
    const lap = Math.min(F.K.laps, Math.max(0, Math.floor(q.m / F.lap)) + 1);
    if (F.K.laps > 1 && $(".rh-lap").textContent !== "LAP" + lap + "/" + F.K.laps) r.wrongLap++;
    if (F.K.laps === 1 && !/^(TO GO\d+ (m|furlongs)|Final furlong)$/.test($(".rh-lap").textContent)) r.wrongLap++;
    if ($(".rh-call strong.on")) said.add($(".rh-call strong").textContent);
    const c = $(".rh-map"), M = painted.map, w = parseFloat(c.style.width), h = parseFloat(c.style.height);
    if (M.length !== F.racers.length || M.some((b) => b[0] < 0 || b[1] < 0 || b[0] + b[2] > w + 0.01 || b[1] + b[3] > h + 0.01)) r.off++;
    if (M.length && M.some((b) => b[2] > M[M.length - 1][2])) r.last++;
    const mid = M.map((b) => [b[0] + b[2] / 2, b[1] + b[3] / 2]); r.under += mid.filter((a, i) => mid.some((b, j) => j > i && Math.hypot(a[0] - b[0], a[1] - b[1]) < 5)).length; r.frames += M.length;
  }
  r.places = r.places.size; r.said = [...said].join(); tick(100); r.home = document.getElementById("raceHud").className; tick(2700); r.table = document.getElementById("raceHud").className;
  r.rows = document.querySelectorAll(".rh-table li").length; r.you = document.querySelectorAll(".rh-table li.you").length; r.want = F.racers.length;
  tick(60000); r.stays = !!HUD.on(); HUD.stop(); tick(60000);
  r.left = getComputedStyle(document.getElementById("raceHud")).display + document.body.classList.contains("race-on") + HUD.on();
  return r;
}

// where everything stands in the thick of a race
function boxes() {
  const F = raceHudFake("car", { word: "Lap does not count" }); tick(4000); F.to(30); tick(60); F.to(30.1);
  const b = (s) => { const q = document.querySelector("#raceHud " + s).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; };
  const map = b(".rh-map"), m = parseFloat(document.querySelector(".rh-map").style.marginTop); // the drawing's own air is not the map
  const disc = parseFloat(getComputedStyle(document.getElementById("raceHud")).getPropertyValue("--rh-pin"));
  const out = { order: [...document.querySelectorAll(".rh-order p:not(.off)")].map((e) => e.getBoundingClientRect()).reduce((a, q) => [Math.min(a[0], q.left), Math.min(a[1], q.top), Math.max(a[2], q.right), Math.max(a[3], q.bottom)], [1e4, 1e4, 0, 0]), clock: b(".rh-clock"), place: b(".rh-place"), map: [map[0] - m, map[1] - m, map[2] + m, map[3] + m], disc }; CBZ.raceHud.stop(); return out;
}

// any track in any box: inside it, not mirrored, long side along the long side
function shapes() {
  let n = 0, seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 300; k++) {
    const a = 60 + rnd() * 900, b = a * (0.2 + rnd() * 0.75), t = rnd() * 6.3, pts = [], W = 90 + rnd() * 300, H = 90 + rnd() * 300, pad = 14;
    for (let i = 0; i < 90; i++) { const u = i / 90 * 6.2832, x = Math.cos(u) * a, z = Math.sin(u) * b * (1 + 0.2 * Math.cos(3 * u)); pts.push([x * Math.cos(t) - z * Math.sin(t) + 900, x * Math.sin(t) + z * Math.cos(t) - 300]); }
    const F = CBZ.raceHud.fit({ pts, closed: true, start: pts[Math.floor(rnd() * 90)] }, W, H, pad), q = pts.map((p) => F.put(p[0], p[1]));
    const area = (P) => P.reduce((s, p, i) => { const o = P[(i + 1) % P.length]; return s + p[0] * o[1] - o[0] * p[1]; }, 0);
    if (F.w > W + 0.01 || F.h > H + 0.01 || q.some((p) => p[0] < pad - 0.01 || p[1] < pad - 0.01 || p[0] > F.w - pad + 0.01 || p[1] > F.h - pad + 0.01) || area(q) * area(pts) <= 0 || (H >= W) !== (F.h >= F.w - 0.01)) n++;
  }
  return n;
}

const browser = await chromium.launch(), url = `http://127.0.0.1:${server.address().port}/tools/race-hud-page.html`;
async function page(w, h, touch) {
  const p = await browser.newPage({ viewport: { width: w, height: h } }); p.on("pageerror", (e) => ok("no error on the page", false, e.message));
  await p.addInitScript(ours); await p.goto(url + (touch ? "?touch=1" : "")); await p.waitForFunction("window.F"); return p;
}
const p = await page(1280, 720, false);
ok("300 made-up tracks lie inside the box they are given", !(await p.evaluate(shapes)));
for (const [kind, n] of [["horse", 10], ["horse", 14], ["dog", 8], ["car", 10], ["sprint", 2]]) {
  const r = await p.evaluate(`(${race})("${kind}", ${n})`), name = kind + " " + n + ": ";
  ok(name + "the place painted is the place run", !r.wrongPlace, r.places + " places seen");
  ok(name + (kind === "car" ? "laps counted, the final one called" : "distance to go"), !r.wrongLap && (kind !== "car" || r.said.includes("FINAL LAP")), r.wrongLap);
  ok(name + "everybody on the map, inside it, you on top", !r.off && !r.last, r.off + ", " + r.last);
  ok(name + "nobody lies under another but in passing", r.under < r.frames * 0.06, (r.under / r.frames * 100).toFixed(1) + "% of the time");
  ok(name + "lamps, the place, the table, then nothing", r.lamps === 3 && r.dark && r.home === "on home" && r.table === "on table" && r.rows === r.want && r.you === 1 && r.stays && r.left === "nonefalsefalse", JSON.stringify([r.home, r.table, r.rows, r.left]));
}
await p.close();
for (const [w, h, touch] of [[1280, 720, false], [1920, 1080, false], [390, 844, true], [375, 667, true], [844, 390, true], [667, 375, true]]) {
  const q = await page(w, h, touch), b = await q.evaluate(boxes), all = [b.clock, b.place, b.map, b.order]; await q.close();
  const hit = (a, c) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3];
  // the pause button; the wheel and the pedals (systems/touch_vehicle.js); the speed on a desktop
  const thumbs = touch ? [[8, 8, 56, 56], [0, h - 170, w, h]] : [[w - 110, h - 140, w, h - 85]];
  ok(`${w}x${h}: on the glass, clear of the controls and of each other`, all.every((a) => a[0] >= 0 && a[1] >= 0 && a[2] <= w && a[3] <= h && !thumbs.some((t) => hit(a, t))) && !all.some((a, i) => all.some((c, j) => j > i && hit(a, c))), JSON.stringify(all.map((a) => a.map(Math.round))));
  ok(`${w}x${h}: the track ${h > 480 ? "stands" : "lies"}`, (b.map[3] - b.map[1] > b.map[2] - b.map[0]) === h > 480);
}
await browser.close(); server.close();
console.log(bad ? `\n${bad} FAILED` : "\nthe race display is right"); process.exit(bad ? 1 : 0);
