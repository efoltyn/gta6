#!/usr/bin/env node
/* tools/gpu-ledger.mjs: every live byte on a phone's card, by owner.

     node tools/gpu-ledger.mjs [--world frontier|gang] [--scenes office,rally,town,drive,fly] [--out DIR] [--root TREE]
                               [--query a=b] [--shots] [--turn S] [--travel S] [--land] [--engine chromium|webkit] [--eval FILE]

   WebGL2 is wrapped before any script of the page runs. Each buffer, texture (every level and layer), renderbuffer
   (every sample) and the drawing buffer has a record: its bytes, the call site that made it, the three object it
   belongs to, and what its contents are: all noughts, the same as another live buffer's, an index that has no number over
   65,535. Draw calls are left out between pictures (--shots draws them), so software rendering does not slow the game
   down; everything is uploaded as ever. Also counted: bytes sent, by who sent them, and how many of those were the
   very bytes the card had at that place already.
   --root serves another tree, for a before. JSON in --out. */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; }, has = (k) => argv.includes("--" + k);
const ROOT = path.resolve(opt("root", path.join(path.dirname(fileURLToPath(import.meta.url)), ".."))), OUT = path.resolve(opt("out", "/tmp/gpu-ledger")), WORLD = opt("world", "frontier"), SCENES = opt("scenes", "office,rally,drive,fly").split(","), TURN = +opt("turn", 40);
fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => console.error(((Date.now() - T0) / 1000).toFixed(0) + "s", ...a), T0 = Date.now();
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".glb": "model/gltf-binary", ".woff2": "font/woff2" };
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f);
  // (three says whose picture it is about to send: the one thing a wrapped context cannot see)
  if (/three\.r187\.js$/.test(p)) {
    let s = b.toString(); const n = s.length;
    s = s.replace(/self\.__cbzTexImage\?self\.__cbzTexImage\((\w+)\):\1\.image/g, (m, v) => `(self.__gpuTex=${v},${m})`); if (s.length === n) log("three does not say whose texture it sends");
    b = Buffer.from(s);
  }
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "max-age=9999" }); r.end(b);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));

function preload() {
  Error.stackTraceLimit = 60; const L = self.__gpu = { live: new Map(), sent: new Map(), hash: true, noDraw: true, up: 0, again: 0, gl: null };
  const P = WebGL2RenderingContext.prototype, bound = new Map(), units = []; let unit = 0, rb = null;
  const site = () => { const o = []; for (const l of new Error().stack.split("\n")) { const m = /(?:at )?([\w$.<>]*)[ @(]*.*?\/(src\/[^?:)]+|index\.html)(?:\?[^:)]*)?:(\d+)/.exec(l); if (m && !/vendor\//.test(m[2])) { o.push((m[1] || "?") + "@" + m[2].replace("src/", "") + ":" + m[3]); if (o.length === 4) break; } } return o.join(" < "); };
  const FMT = { 0x93b0: 1, 0x93d0: 1, 0x8229: 1, 0x822b: 2, 0x8051: 3, 0x8058: 4, 0x8c43: 4, 0x8c41: 3, 0x8d62: 2, 0x8056: 2, 0x8057: 2, 0x8059: 4, 0x822d: 2, 0x822f: 4, 0x881b: 6, 0x881a: 8, 0x822e: 4, 0x8230: 8, 0x8815: 12, 0x8814: 16, 0x8c3a: 4, 0x8c3d: 4, 0x8d7c: 4, 0x8d8e: 4, 0x8d76: 8, 0x8d88: 8, 0x8d70: 16, 0x8d82: 16, 0x8235: 4, 0x8236: 4, 0x823b: 8, 0x823c: 8, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x8cad: 8, 0x1908: 4, 0x1907: 4, 0x1909: 1, 0x190a: 2, 0x1903: 1 };
  const NAMES = { 0x93b0: "ASTC", 0x93d0: "ASTC sRGB", 0x8058: "RGBA8", 0x8c43: "SRGB8_A8", 0x881a: "RGBA16F", 0x8814: "RGBA32F", 0x8d70: "RGBA32UI", 0x81a5: "D16", 0x81a6: "D24", 0x8cac: "D32F", 0x88f0: "D24S8", 0x8cad: "D32FS8", 0x8229: "R8", 0x822b: "RG8", 0x822d: "R16F", 0x822f: "RG16F", 0x822e: "R32F", 0x8d62: "RGB565", 0x8056: "RGBA4" };
  const bytesOf = (f) => FMT[f] || (L.odd = (L.odd || "") + " " + f.toString(16), 4);
  const key = (t) => t >= 0x8515 && t <= 0x851a ? 0x8513 : t, tex = (t) => units[unit] && units[unit].get(key(t));
  const view = (d, o, n) => new Uint8Array(d.buffer || d, (d.byteOffset || 0) + (o || 0), n === undefined ? d.byteLength - (o || 0) : n);
  const put = (h, r) => { if (h) { const w = L.live.get(h); if (w && !r.again) r.born = w.born; L.live.set(h, r); } };
  const sent = (n, why, same) => { L.up += n; if (same) L.again += n; let s = L.trace ? site() : null; if (s && /renderer\.js/.test(s)) { const C = self.__cbzCard, T = self.__gpuTex; let o = C && (C.o || C.w), p = ""; if (/tex/.test(why)) { o = T && T._cbzOwner; p = (T && T.name || "") + " "; } for (let i = 0; o && i < 3; i++, o = o.parent) p += (o.name || o.type || "") + "<"; s = p.replace(/\d+/g, "#") + (C && C.g && !/tex/.test(why) ? C.g.type : "") + " " + s.slice(0, 60); }
    if (s) { const e = L.sent.get(why + " " + s) || [0, 0, 0]; e[0] += n; e[1]++; if (same) e[2] += n; L.sent.set(why + " " + s, e); } };
  const who = () => { const C = self.__cbzCard || {}; return { g: C.g ? new WeakRef(C.g) : null, o: C.o ? new WeakRef(C.o) : null, by: C.w ? new WeakRef(C.w) : null }; };
  function wrap(n, f) { const was = P[n]; P[n] = function () { return f.call(this, was, arguments); }; }
  wrap("bindBuffer", function (was, a) { bound.set(a[0], a[1]); return was.apply(this, a); });
  // (an index belongs to the vertex array: whoever binds another has another index bound)
  wrap("bindVertexArray", function (was, a) { const old = bound.get("vao") || null; bound.set("vao", a[0] || null); const m = bound.vaos || (bound.vaos = new Map()); m.set(old, bound.get(0x8893)); bound.set(0x8893, m.get(a[0] || null)); return was.apply(this, a); });
  wrap("bufferData", function (was, a) {
    L.gl = this; const b = bound.get(a[0]), d = a[1], num = typeof d === "number" || !d, n = num ? d || 0 : a[3] !== undefined ? (a[4] || d.length - a[3]) * d.BYTES_PER_ELEMENT : d.byteLength;
    put(b, Object.assign({ kind: "buffer", n: n, target: a[0], usage: a[2], T: num ? "" : d.constructor.name, data: L.hash ? num ? new Uint8Array(n) : view(d, (a[3] || 0) * (d.BYTES_PER_ELEMENT || 1), n).slice() : null, site: site() }, who()));
    if (!num) sent(n, "bufferData"); return was.apply(this, a);
  });
  wrap("bufferSubData", function (was, a) {
    const b = bound.get(a[0]), r = L.live.get(b), d = a[2], e = d.BYTES_PER_ELEMENT || 1, n = a[4] ? a[4] * e : d.byteLength - (a[3] || 0) * e; let same = false;
    if (r && r.data) { const v = view(d, (a[3] || 0) * e, n), D = r.data, o = a[1]; same = true; for (let i = 0; i < n; i++) if (D[o + i] !== v[i]) { same = false; break; } if (!same) D.set(v, o); r.most = Math.max(r.most || 0, o + n); }
    sent(n, "bufferSubData", same); return was.apply(this, a);
  });
  wrap("copyBufferSubData", function (was, a) { const f = L.live.get(bound.get(a[0])), t = L.live.get(bound.get(a[1])); if (f && t && f.data && t.data) t.data.set(f.data.subarray(a[2], a[2] + a[4]), a[3]); return was.apply(this, a); });
  for (const k of ["deleteBuffer", "deleteTexture", "deleteRenderbuffer"]) wrap(k, function (was, a) { L.live.delete(a[0]); return was.apply(this, a); });
  wrap("activeTexture", function (was, a) { unit = a[0] - 0x84c0; return was.apply(this, a); });
  wrap("bindTexture", function (was, a) { (units[unit] || (units[unit] = new Map())).set(a[0], a[1]); return was.apply(this, a); });
  const pic = (w, h, d, lv, f, t) => Object.assign({ kind: "texture", w: w, h: h, d: d, levels: Math.floor(lv), f: NAMES[f] || f.toString(16), site: site(), T3: self.__gpuTex ? new WeakRef(self.__gpuTex) : null }, who());
  const size = (w, h, d, lv, f, faces, vol) => { let n = 0; lv = Math.floor(lv); for (let i = 0; i < lv; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * (vol ? Math.max(1, d >> i) : d) * faces * bytesOf(f); return n; };
  wrap("texStorage2D", function (was, a) { const r = pic(a[3], a[4], a[0] === 0x8513 ? 6 : 1, a[1], a[2]); r.n = size(a[3], a[4], 1, a[1], a[2], a[0] === 0x8513 ? 6 : 1); r.n0 = size(a[3], a[4], 1, 1, a[2], a[0] === 0x8513 ? 6 : 1); put(tex(a[0]), r); return was.apply(this, a); });
  wrap("texStorage3D", function (was, a) { const r = pic(a[3], a[4], a[5], a[1], a[2]); r.n = size(a[3], a[4], a[5], a[1], a[2], 1, a[0] === 0x806f); r.n0 = size(a[3], a[4], a[5], 1, a[2], 1); put(tex(a[0]), r); return was.apply(this, a); });
  wrap("texImage2D", function (was, a) {
    const h = tex(a[0]); let r = L.live.get(h), w = a[3], H = a[4]; const f = a[2]; if (a.length < 9) { w = a[5].width; H = a[5].height; }
    if (!r || !r.parts) { r = pic(w, H, 1, 1, f); r.parts = {}; put(h, r); } r.parts[a[0] + ":" + a[1]] = w * H * bytesOf(f); r.n = 0; for (const k in r.parts) r.n += r.parts[k]; r.levels = Math.max(r.levels, a[1] + 1); if (!a[1]) r.n0 = w * H * bytesOf(f) * (a[0] >= 0x8515 && a[0] <= 0x851a ? 6 : 1);
    if (a.length < 9 || a[8]) sent(w * H * 4, "texImage2D"); return was.apply(this, a);
  });
  wrap("texSubImage2D", function (was, a) { const im = a[6], w = a.length >= 9 ? a[4] : im.width, h = a.length >= 9 ? a[5] : im.height, d = a[8]; sent(d && d.byteLength ? Math.min(d.byteLength, w * h * 16) : w * h * 4, "texSubImage2D"); const r = L.live.get(tex(a[0])); if (r) { r.ups = (r.ups || 0) + 1; if (im && im.src) r.src = im.src; } return was.apply(this, a); });
  wrap("texSubImage3D", function (was, a) { const d = a[10]; sent(d && d.byteLength || a[5] * a[6] * a[7] * 4, "texSubImage3D"); return was.apply(this, a); });
  wrap("bindRenderbuffer", function (was, a) { rb = a[1]; return was.apply(this, a); });
  const ren = (s, f, w, h) => put(rb, Object.assign({ kind: "renderbuffer", w: w, h: h, samples: s, f: NAMES[f] || f.toString(16), n: w * h * bytesOf(f) * Math.max(1, s), site: site() }, who()));
  wrap("renderbufferStorage", function (was, a) { ren(0, a[1], a[2], a[3]); return was.apply(this, a); });
  wrap("renderbufferStorageMultisample", function (was, a) { ren(a[1], a[2], a[3], a[4]); return was.apply(this, a); });
  // (Metal steps through corners by fours: ANGLE keeps a second, padded copy of whatever does not, VertexArrayMtl.mm convertVertexBuffer)
  wrap("vertexAttribPointer", function (was, a) { const r = L.live.get(bound.get(0x8892)), e = ({ 0x1400: 1, 0x1401: 1, 0x1402: 2, 0x1403: 2, 0x140b: 2 })[a[2]] || 4, st = a[4] || a[1] * e; if (r) { r.stride = st; if (st % 4) r.twin = Math.floor(r.n / st) * Math.ceil(a[1] * e / 4) * 4; } return was.apply(this, a); });
  for (const k of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) wrap(k, function (was, a) { L.draws = (L.draws || 0) + 1; if (!L.noDraw) return was.apply(this, a); });
  // what is on the card, one line a thing
  L.dump = function () {
    const gl = L.gl, K0 = self.__cbzGLAttr && self.__cbzGLAttr.get(gl), K = K0 && { get: (a) => a ? K0.get(a) : undefined }, rows = [], same = new Map(), at = (x) => x && x.deref ? x.deref() : null;
    const path = (o) => { let s = o ? o.name || o.type : ""; for (let p = o && o.parent, k = 0; p && k < 4; p = p.parent) if (p.name) { s += " < " + p.name; k++; } return s; };
    const texOf = new Map(); if (self.CBZ && CBZ.renderer) { const R = CBZ.renderer.properties, see = (t) => { if (!t || !t.isTexture) return; const p = R.has(t) && R.get(t); if (p && p.__webglTexture) texOf.set(p.__webglTexture, t); }; CBZ.scene.traverse((o) => { for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k] && m[k].isTexture) { see(m[k]); const p = R.has(m[k]) && R.get(m[k]); if (p && p.__webglTexture) { const r = L.live.get(p.__webglTexture); if (r) r.on = path(o) + " ." + k; } } } if (o.morphTexture) see(o.morphTexture); }); }
    const liveAt = new Map(); if (self.CBZ) CBZ.scene.traverse((o) => { if (!o.geometry) return; let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; const g = o.geometry, was = liveAt.get(g); if (!was || v && !was[1]) liveAt.set(g, [o, v]); });
    L.live.forEach((r, h) => {
      const q = { kind: r.kind, n: r.n, site: r.site, stride: r.stride, twin: r.twin }, g = at(r.g), o = at(r.o), w = at(r.by);
      if (r.kind === "buffer") {
        q.target = r.target === 0x8893 ? "index" : r.target === 0x8892 ? "array" : r.target.toString(16); q.T = r.T; q.usage = r.usage === 0x88e8 ? "dynamic" : "static";
        const own = g || w && w.geometry; if (own) { for (const k in own.attributes) { const a = own.attributes[k]; if (!a) continue; const d = K && K.get(a.isInterleavedBufferAttribute ? a.data : a); if (d && d.buffer === h) q.attr = k; } if (own.index && K && K.get(own.index) && K.get(own.index).buffer === h) q.attr = "index"; q.geo = own.name || own.type; q.pack = own._cbzStands ? "sheet" : own._cbzListed ? "list" : ""; const s = liveAt.get(own); q.scene = s ? s[1] ? "shown" : "hidden" : "off"; if (s) q.path = path(s[0]); }
        if (!q.path) q.path = path(o || w); if (o && K) { const im = K.get(o.instanceMatrix), ic = o.instanceColor && K.get(o.instanceColor); if (im && im.buffer === h) q.attr = "instanceMatrix"; else if (ic && ic.buffer === h) q.attr = "instanceColor"; }
        if (r.data) { const d = r.data, n = d.length; let last = n - 1; while (last >= 0 && !d[last]) last--; q.tail = n - 1 - last;
          if (r.T === "Uint32Array" && r.target === 0x8893) { const x = new Uint32Array(d.buffer, 0, n >> 2); let m = 0; for (let i = 0; i < x.length; i++) if (x[i] > m) m = x[i]; q.max = m; }
          let a = 2166136261, b = n; for (let i = 0; i < n; i++) { a = Math.imul(a ^ d[i], 16777619); b = (Math.imul(b, 31) + d[i]) | 0; } const s = n + ":" + a + ":" + b, e = same.get(s) || 0; q.dup = e; same.set(s, e + 1); }
      } else { const t = at(r.T3) , T = texOf.get(h) || t; q.w = r.w; q.h = r.h; q.d = r.d; q.levels = r.levels; q.f = r.f; q.samples = r.samples; q.n0 = r.n0; q.tex = T ? (T.name || "") + (T.isDataArrayTexture ? " array" : T.isDataTexture ? " data" : T.isCanvasTexture ? " canvas" : T.isDepthTexture ? " depth" : "") : ""; q.min = T && T.minFilter; q.cv = T && T._cbzOwner && (T._cbzOwner.name || T._cbzOwner.key) || ""; q.lazy = !!(T && T._cbzLazy); q.src = r.src && r.src.replace(/^https?:..[^/]*/, "").slice(0, 80); q.idle = T && self.CBZ && CBZ.renderer.properties.has(T) ? CBZ.renderer.info.render.frame - (CBZ.renderer.properties.get(T).__cbzUsed || 0) : -1; q.on = r.on || path(o || w); q.ups = r.ups; }
      rows.push(q);
    });
    if (gl) { const A = gl.getContextAttributes(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, s = A.antialias ? Math.max(1, gl.getParameter(gl.SAMPLES)) : 1; rows.push({ kind: "drawing", n: W * H * 4 * (s > 1 ? s + 1 : 1) + (A.depth ? W * H * 4 * s : 0) + W * H * 4, w: W, h: H, samples: s, site: "the picture: colour" + (s > 1 ? " x" + s + " and resolved" : "") + (A.depth ? ", depth x" + s : "") + ", and one on show" }); }
    return rows;
  };
}

const require = createRequire(import.meta.url); let pw; try { pw = require("playwright"); } catch (e) { pw = require("/opt/node-tools/node_modules/playwright"); }
const eng = pw[opt("engine", "chromium")];
const browser = await eng.launch(opt("engine", "chromium") === "chromium" ? { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--js-flags=--max-old-space-size=6000"] } : {});
const land = has("land"), ctx = await browser.newContext({ viewport: land ? { width: 844, height: 390 } : { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: opt("engine", "chromium") === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1" });
const page = await ctx.newPage(); const errs = [];
page.on("pageerror", (e) => { errs.push(String(e.stack || e).slice(0, 400)); if (errs.length < 12) log("page error", String(e).slice(0, 200)); });
page.on("console", (m) => { if (m.type() === "error") { errs.push(m.text().slice(0, 400)); if (errs.length < 12) log("console", m.text().slice(0, 200)); } });
await page.route("**/*", (r) => new URL(r.request().url()).hostname === "127.0.0.1" ? r.continue() : r.abort());
await page.addInitScript(preload);
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?mode=city${WORLD === "frontier" ? "&frontier=1" : ""}&device=phone&seed=90210${opt("query", "") ? "&" + opt("query", "") : ""}`, { waitUntil: "load", timeout: 300000 });
log("loaded");
await page.waitForFunction(() => self.CBZ && CBZ.game && document.querySelector("#playBtn"), null, { timeout: 300000 });
await page.evaluate(() => { if (CBZ.setCityOrigin) CBZ.setCityOrigin("president"); });
await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelector("#playBtn").click());
await page.waitForFunction(() => CBZ.game.state === "playing" && !(CBZ.loadScreen && CBZ.loadScreen.up()), null, { timeout: 900000, polling: 500 });
log("playing");
const wait = (s) => page.waitForTimeout(s * 1000);
const MB = (n) => (n / 1048576).toFixed(1), all = {};
async function report(name) {
  const rows = await page.evaluate(() => __gpu.dump()), M = await page.evaluate(() => ({ card: CBZ.held && CBZ.held.card(), mem: CBZ.memory && { mb: CBZ.memory.mb, card: CBZ.memory.card, tight: CBZ.memory.tight }, up: __gpu.up, again: __gpu.again, tick: CBZ.gpuOnlyStats && CBZ.gpuOnlyStats.tick, sent: [...__gpu.sent].sort((a, b) => b[1][0] - a[1][0]).slice(0, 40), odd: __gpu.odd, q: CBZ.qualityTier, lets: CBZ.drawPack && CBZ.drawPack.stats && CBZ.drawPack.stats() }));
  const by = {}; for (const r of rows) by[r.kind] = (by[r.kind] || 0) + r.n;
  const tot = rows.reduce((a, r) => a + r.n, 0); const twin = rows.reduce((a, r) => a + (r.twin || 0), 0); all[name] = { rows, M }; fs.writeFileSync(path.join(OUT, name + ".json"), JSON.stringify({ rows, M, errs }));
  log(`== ${name}: ${MB(tot)} MB  ` + Object.entries(by).map((e) => e[0] + " " + MB(e[1])).join(", ") + `  and second copies on Metal ${MB(twin)}  sent ${MB(M.up)} (same again ${MB(M.again)}) tick ${M.tick} errors ${errs.length}`);
}
async function shot(name) { if (!has("shots")) return; await page.evaluate(() => { __gpu.noDraw = false; }); await wait(6); await page.screenshot({ path: path.join(OUT, name + ".png"), timeout: 120000 }).catch((e) => log("no picture", String(e).slice(0, 100))); await page.evaluate(() => { __gpu.noDraw = true; }); }
const sendFrom = (on) => page.evaluate((on) => { __gpu.trace = on; __gpu.sent.clear(); __gpu.up = __gpu.again = 0; }, on);
for (const s of SCENES) {
  await sendFrom(true);
  if (s === "office") { await wait(20); }
  if (s === "rally") {
    await page.evaluate(() => { CBZ.seatExit && CBZ.seatExit(); CBZ.player.pos.set(773, CBZ.floorAt(773, -769) || 0.1, -769); });
    for (let i = 0; i < TURN * 4; i++) { await page.evaluate(() => { CBZ.cam.yaw += 0.25; }); await wait(0.25); }
  }
  if (s === "town") {      // (Frontier's first, Juniper: he turns on the spot in its street, held there: a fresh game sets him back at his desk)
    await wait(15);
    await page.evaluate(() => { const T = CBZ.frontier.towns[0]; clearInterval(self.__go); CBZ.seatExit && CBZ.seatExit(); self.__go = setInterval(() => CBZ.player.pos.set(T.x, CBZ.floorAt(T.x, T.z) || 0.1, T.z), 50); });
    for (let i = 0; i < TURN * 4; i++) { await page.evaluate(() => { CBZ.cam.yaw += 0.25; }); await wait(0.25); }
    log("stands at", await page.evaluate(() => { const p = CBZ.player.pos; return [p.x, p.y, p.z].map((v) => v.toFixed(1)).join(" "); }));
  }
  if (s === "drive" || s === "fly") {
    // (carried at the pace of the thing: what the world does under him is the same)
    const up = s === "fly" ? 160 : 0, v = s === "fly" ? 90 : 32, secs = +opt("travel", 50);
    await page.evaluate(({ up, v, secs }) => { CBZ.seatExit && CBZ.seatExit(); const p = CBZ.player.pos, x0 = 28, z0 = -700; const t0 = performance.now(); clearInterval(self.__go); CBZ.cam.yaw = -Math.PI / 2; self.__go = setInterval(() => { const t = (performance.now() - t0) / 1000; if (t > secs) return clearInterval(self.__go); const x = x0 + v * t; p.set(x, up ? up : (CBZ.floorAt(x, z0) || 0.1), z0); if (CBZ.player.vel && CBZ.player.vel.set) CBZ.player.vel.set(0, 0, 0); }, 16); }, { up, v, secs });
    await wait(secs + 1);
  }
  await report(s); await shot(s);
}
if (opt("eval")) { const v = await page.evaluate(fs.readFileSync(opt("eval"), "utf8")); fs.writeFileSync(path.join(OUT, "eval.json"), JSON.stringify(v, null, 1)); console.log(JSON.stringify(v, null, 1).slice(0, 20000)); }
fs.writeFileSync(path.join(OUT, SCENES[0] + ".errors.json"), JSON.stringify(errs, null, 1));
await browser.close(); server.close();
