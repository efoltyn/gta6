#!/usr/bin/env node
/* tools/net/live.mjs — TWO REAL GAMES IN ONE REAL ROOM, held open to be asked.

     node tools/net/live.mjs [--device phone|desktop] [--guest phone|desktop] [--frontier]
                             [--draw] [--port 18720] [--guests 1] [--query "cfg_X=0"] [--root ../another/checkout]
                             [--line 50,20,2] [--hz 60]
     curl -s localhost:18720/host  --data 'CBZ.cityPeds.length'
     curl -s localhost:18720/guest --data 'return CBZ.netPuppetTargets([]).length'
     curl -s localhost:18720/shot/guest > g.png          (with --draw)
     curl -s localhost:18720/size/host/390x844            (the phone held upright)
     curl -s localhost:18720/profile/host                (six seconds of it, function by function)
     curl -s localhost:18720/profile/host/move           (..and what that one calls)
     curl -s localhost:18720/hitches/host                (twelve seconds: the longest steps, and what each was spent on)
     curl -s localhost:18720/garbage/host                (ten seconds: who makes what the collector stops the game for)
     curl -s localhost:18720/quit
     V8_FLAGS=--trace-gc DEBUG=pw:browser node tools/net/live.mjs      (every stop of the collector, and why)

   The page is index.html as it ships, the room is src/net/rooms.js over real
   WebRTC, and the only stand-in is the broker: forty lines of PeerJS's own
   protocol on this machine, so nothing here talks to 0.peerjs.com.
   --line one way in ms, jitter in ms, loss in per cent: every datagram of the room goes
   through a relay here that does that to it (/line/80,40,4 changes it, /wire says what went).
   --hz the undrawn loop keeps the beat of a screen instead of running flat out.
   Without --draw the loop runs on its timer (RENDER_FRAMES=0): what is measured
   is the game's own work, not a software rasteriser's.                          */
import dgram from "node:dgram";
import http from "node:http";
import { createRequire } from "node:module";
import { createReadStream, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : (process.argv[i + 1] || "").startsWith("--") || process.argv[i + 1] == null ? true : process.argv[i + 1]; };
const ROOT = path.resolve(arg("root", path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")));
const PORT = +arg("port", 18720), DEVICE = arg("device", "desktop"), GDEV = arg("guest", DEVICE), DRAW = !!arg("draw", false), GUESTS = +arg("guests", 1);
const EXTRA = (arg("frontier", false) ? "&frontier=1" : "") + (arg("query", "") ? "&" + arg("query", "") : "") + (DRAW ? "" : "&cfg_RENDER_FRAMES=0");

let chromium;
for (const at of ["playwright", "/opt/node-tools/node_modules/playwright"]) try { ({ chromium } = require(at)); break; } catch {}
if (!chromium) { console.error("playwright is not here"); process.exit(2); }
const { attach } = require("../../server/wsmini.js");

/* ---- THE LINE. Each end's own address, as the broker passes it on, is taken out and one of the
   relay's put in; what comes to that goes to him, from the address he knows the sender by. A
   packet waits base plus up to `jit` ms, may pass another, and is lost alone or, one in three
   of the losses, with everything else of the next 30 to 90 ms. */
const LINE = { on: !!arg("line", ""), base: 0, jit: 0, loss: 0 }, doors = new Map(), wire = new Map();
const setLine = (s) => { const [b, j, l] = String(s).split(",").map(Number); LINE.base = b || 0; LINE.jit = j || 0; LINE.loss = (l || 0) / 100; };
if (LINE.on) setLine(arg("line"));
let seed = 1; const dice = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
async function door(owner, ip, port) {
  if (doors.has(port)) return doors.get(port).at;
  const D = { owner, port, sock: dgram.createSocket("udp4"), at: 0, deaf: 0 }; doors.set(port, D);
  D.sock.on("message", (d, from) => {
    const S = doors.get(from.port); if (!S) return;
    const k = S.owner + ">" + owner, w = wire.get(k) || wire.set(k, { n: 0, bytes: 0, lost: 0, since: performance.now() }).get(k), now = performance.now(); w.n++; w.bytes += d.length + 28;
    if (now < S.deaf) { w.lost++; return; }
    if (dice() < LINE.loss * 0.6) { w.lost++; if (dice() < 0.33) S.deaf = now + 30 + dice() * 60; return; }
    const ms = LINE.base + LINE.jit * dice() ** 2; ms > 0.5 ? setTimeout(() => S.sock.send(d, port, ip), ms) : S.sock.send(d, port, ip);
  });
  await new Promise((r) => D.sock.bind(0, ip, r)); return (D.at = D.sock.address().port);
}
async function through(owner, m) {
  if (!LINE.on || !m.payload) return m;
  const one = async (c) => { const f = c.replace(/^a=/, "").split(" "); if (!/^[\d.]+$/.test(f[4]) || f[2].toLowerCase() !== "udp") return null; f[5] = await door(owner, f[4], +f[5]); return (c.startsWith("a=") ? "a=" : "") + f.join(" "); };
  const c = m.payload.candidate, d = m.payload.sdp;
  if (c && c.candidate) { c.candidate = await one(c.candidate); if (!c.candidate) return null; }
  if (d && d.sdp) { const out = []; for (const l of d.sdp.split("\r\n")) if (!l.startsWith("a=candidate:")) out.push(l); else { const q = await one(l); if (q) out.push(q); } d.sdp = out.join("\r\n"); }
  return m;
}

// ---- the page's files, and the broker -------------------------------------
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2" };
const files = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/peerjs")) { s.writeHead(200, { "access-control-allow-origin": "*" }); return s.end("id-" + Math.random().toString(36).slice(2)); }
  const f = path.join(ROOT, u === "/" ? "/index.html" : u);
  if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); }
  let st; try { st = statSync(f); if (!st.isFile()) throw 0; } catch { s.writeHead(404); return s.end(); }
  s.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "content-length": st.size, "cache-control": "no-cache" });
  createReadStream(f).pipe(s);
});
const peers = new Map(), waiting = new Map();
attach(files, "/peerjs", (c, q) => {
  const id = new URL(q.url, "http://x").searchParams.get("id"); if (!id) return c.close();
  peers.set(id, c); c.send(JSON.stringify({ type: "OPEN" }));
  for (const m of waiting.get(id) || []) c.send(m); waiting.delete(id);
  let turn = Promise.resolve();                                      // (in the order they came)
  c.onmessage = (s) => { turn = turn.then(() => pass(s)); };
  const pass = async (s) => {
    let m; try { m = JSON.parse(s); } catch { return; }
    if (m.type === "HEARTBEAT" || !m.dst) return;
    if (!(m = await through(id.startsWith("cbz-") ? "host" : id.slice(0, 11), m))) return;
    m.src = id; const out = JSON.stringify(m), to = peers.get(m.dst);
    if (to && to.alive) to.send(out); else if (m.type === "OFFER") c.send(JSON.stringify({ type: "EXPIRE", src: m.dst, dst: id })); else (waiting.get(m.dst) || waiting.set(m.dst, []).get(m.dst)).push(out);
  };
  c.onclose = () => { if (peers.get(id) === c) peers.delete(id); };
});
await new Promise((r) => files.listen(PORT + 1, r));

// ---- the players ----------------------------------------------------------
const SHAPE = { phone: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" }, desktop: { viewport: { width: 1280, height: 720 } } };
// (core/loop.js asks for its next turn with a timer of nothing: it gets the next beat)
const HZ = +arg("hz", 0), BEAT = `(() => { const T = window.setTimeout.bind(window), ms = 1000 / ${HZ}; window.setTimeout = (f, w, ...a) => T(f, w === 0 && typeof f === "function" && /^function \\(\\) \\{ loop\\(performance/.test(f) ? Math.max(0, (Math.floor(performance.now() / ms) + 1) * ms - performance.now()) : w, ...a); })();`;
const log = (...a) => console.log(((performance.now()) / 1000).toFixed(1).padStart(6), ...a);
async function player(name, device) {
  const b = await chromium.launch({ headless: true, args: ["--mute-audio", "--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--enable-unsafe-swiftshader", "--js-flags=--expose-gc" + (process.env.V8_FLAGS ? " " + process.env.V8_FLAGS : "")] });
  const x = await b.newContext({ ...SHAPE[device], deviceScaleFactor: 1 });
  const p = await x.newPage(); const errors = [];
  p.on("pageerror", (e) => errors.push(String(e.stack || e).slice(0, 400)));
  p.on("console", (m) => { if (m.type() === "error" && !/404|favicon|WebGL|GL Driver/.test(m.text())) errors.push(m.text().slice(0, 400)); });
  await p.addInitScript(`window.CBZ = window.CBZ || {}; { const put = RTCDataChannel.prototype.send; RTCDataChannel.prototype.send = function (d) { const r = put.call(this, d); if (window.__sent) window.__sent(this, d); return r; }; } window.CBZ.peerServer = { host: "127.0.0.1", port: ${PORT + 1}, path: "/", secure: false }; window.CBZ.iceServers = [{ urls: "stun:127.0.0.1:9" }];${HZ && !DRAW ? BEAT : ""}`);
  await p.goto(`http://127.0.0.1:${PORT + 1}/index.html?mode=city&seed=90210${EXTRA}`, { waitUntil: "commit" });
  await p.waitForFunction("window.CBZ && CBZ.net && CBZ.enterRoom && CBZ.bootComplete", null, { timeout: 240000, polling: 200 });
  log(name, "page ready,", await p.evaluate("CBZ.deviceClass"));
  return { name, b, p, errors };
}
const join = (P, o) => P.p.evaluate((o) => new Promise((res) => {
  const first = !!o.first;
  CBZ.net.connect({ name: o.name, url: o.url, first, role: "civ", onCode: (c) => { window.__code = c; }, onWelcome: () => res("ok " + (window.__code || "")), onError: (e) => res("ERR " + e) });
  CBZ.enterRoom();
}), { name: P.name, ...o });
// (a slow machine takes minutes: every 30 s it says how far it is, and what went wrong instead of only "timeout")
const playing = async (P) => {
  for (let i = 0; i < 30; i++) {
    try { await P.p.waitForFunction("CBZ.game.state === 'playing' && !CBZ.cardUp", null, { timeout: 30000, polling: 200 }); return; }
    catch (e) { log(P.name, "still loading:", await Promise.race([P.p.evaluate("JSON.stringify({state:CBZ.game.state,card:!!CBZ.cardUp,text:(document.querySelector('#loadText,.load-text,#loading')||{}).textContent||''})").catch(String), new Promise((r) => setTimeout(r, 5000, "page busy"))]), P.errors.slice(-2).join(" | ")); }
  }
  throw new Error(P.name + " never got to play");
};

const all = {};
const made = await Promise.all([player("host", DEVICE), ...Array.from({ length: GUESTS }, (_, i) => player(i ? "guest" + (i + 1) : "guest", GDEV))]);
for (const P of made) all[P.name] = P;
const said = await join(all.host, { url: "room:host", first: true }); log("host:", said);
const code = said.split(" ")[1];
await playing(all.host); log("host plays");
await Promise.all(made.slice(1).map(async (P) => { log(P.name + ":", await join(P, { url: "room:" + code })); await playing(P); log(P.name, "plays"); }));

// who the time went to over six seconds, function by function: its own time, and with all it called, in ms a picture
// who makes what the garbage collector then has to stop for: MB a second, by function, itself and with all it calls
async function garbage(page, secs = 10) {
  const C = await page.context().newCDPSession(page); await C.send("HeapProfiler.enable");
  await C.send("HeapProfiler.startSampling", { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const n0 = await page.evaluate("CBZ.__gf = 0, CBZ.always.push({ order: 99997, fn: CBZ.__gfn = () => { CBZ.__gf++; } }), 0");
  await new Promise((r) => setTimeout(r, secs * 1000)); const { profile: R } = await C.send("HeapProfiler.stopSampling"); const n = await page.evaluate("CBZ.always.splice(CBZ.always.findIndex((u) => u.fn === CBZ.__gfn), 1), CBZ.__gf"); await C.detach();
  const own = new Map(), all = new Map(); let total = 0;
  (function walk(q, path) { const k = q.callFrame.functionName + " " + q.callFrame.url.replace(/^.*?\/src\//, "").replace(/\?.*/, "") + ":" + (q.callFrame.lineNumber + 1), first = !path.has(k); if (first) path.add(k);
    let t = q.selfSize; total += t; own.set(k, (own.get(k) || 0) + t); for (const c of q.children) t += walk(c, path); if (first) { path.delete(k); all.set(k, (all.get(k) || 0) + t); } return t; })(R.head, new Set());
  const top = (m, c) => [...m].sort((x, y) => y[1] - x[1]).slice(0, c).map(([k, t]) => (t / n / 1024).toFixed(1).padStart(8) + " KB  " + k).join("\n");
  return n + " pictures, " + (total / secs / 1048576).toFixed(1) + " MB a second, " + (total / n / 1024).toFixed(0) + " KB a picture\nITSELF\n" + top(own, 160) + "\nWITH ALL IT CALLS\n" + top(all, 60) + "\n";
}
async function profile(page, secs = 6, under, hitches) {
  const C = await page.context().newCDPSession(page); await C.send("Profiler.enable"); await C.send("Profiler.setSamplingInterval", { interval: 200 });
  const f0 = await page.evaluate("CBZ.__pf = 0, CBZ.always.push({ order: 99997, fn: CBZ.__pfn = () => { CBZ.__pf++; } }), 0"); await C.send("Profiler.start");
  await new Promise((r) => setTimeout(r, secs * 1000)); const { profile: R } = await C.send("Profiler.stop"); const n = await page.evaluate("CBZ.always.splice(CBZ.always.findIndex((u) => u.fn === CBZ.__pfn), 1), CBZ.__pf"); await C.detach();
  const N = new Map(R.nodes.map((q) => [q.id, q])), own = new Map(), all = new Map(), up = new Map(), key = (q) => q.callFrame.functionName + " " + q.callFrame.url.replace(/^.*?\/src\//, "").replace(/\?.*/, "") + ":" + (q.callFrame.lineNumber + 1);
  for (const q of R.nodes) for (const c of q.children || []) up.set(c, q.id);
  R.samples.forEach((id, i) => { const t = R.timeDeltas[i] / 1000; let q = N.get(id); own.set(key(q), (own.get(key(q)) || 0) + t); const seen = new Set(); for (; q; q = N.get(up.get(q.id))) { const k = key(q); if (!seen.has(k)) { seen.add(k); all.set(k, (all.get(k) || 0) + t); } } });
  const top = (m, c) => [...m].sort((x, y) => y[1] - x[1]).slice(0, c).map(([k, t]) => (t / n).toFixed(2).padStart(7) + "  " + k).join("\n");
  if (hitches) {                                                     // the longest steps, and down whom the time went in each
    const F = []; let cur = null, T = 0;
    R.samples.forEach((id, i) => { const t = R.timeDeltas[i] / 1000; T += t; const path = []; for (let q = N.get(id); q; q = N.get(up.get(q.id))) path.unshift(key(q)); const k = path.findIndex((x) => x.startsWith("loop core/loop.js")), gc = path.at(-1).startsWith("(garbage");
      if (k < 0 && !(gc && cur)) { if (!path.at(-1).startsWith("(program") || !cur) cur = null; return; } if (!cur) F.push(cur = { at: T, t: 0, own: new Map(), c: new Map() }); cur.t += t; let at = cur; for (const x of k < 0 ? ["(garbage collector)"] : path.slice(k + 1)) { if (!at.c.has(x)) at.c.set(x, { t: 0, c: new Map() }); at = at.c.get(x); at.t += t; } });
    // what the long ones (over 1.6 times the middle one) had in them that the others had not, by function, with all it called
    const more = () => { const A = new Map(), B = new Map(); let na = 0, nb = 0; for (const f of F) { const long = f.t > med * 1.6, M = long ? A : B, seen = new Map(); long ? na++ : nb++; const into = (T0) => { for (const [x, q] of T0.c) { seen.set(x, (seen.get(x) || 0) + q.t); into(q); } }; into(f); for (const [x, t] of seen) M.set(x, (M.get(x) || 0) + t); }
      return na + " long steps had, more than the others (ms each):\n" + [...A].map(([x, t]) => [x, t / na - (B.get(x) || 0) / nb]).sort((x, y) => y[1] - x[1]).slice(0, 46).map(([x, t]) => t.toFixed(2).padStart(7) + "  " + x).join("\n") + "\n"; };
    const S = F.map((f) => f.t).sort((x, y) => x - y), med = S[S.length >> 1], say = (T0, d, whole) => [...T0.c].filter(([, q]) => q.t > whole * 0.12 && q.t > 2).sort((x, y) => y[1].t - x[1].t).map(([x, q]) => "  ".repeat(d) + q.t.toFixed(1) + " " + x + "\n" + (d < 9 ? say(q, d + 1, whole) : "")).join("");
    return F.length + " steps, median " + med.toFixed(1) + " ms, p95 " + S[Math.floor(S.length * 0.95)].toFixed(1) + ", p99 " + S[Math.floor(S.length * 0.99)].toFixed(1) + ", longest " + S.at(-1).toFixed(1) + "\n" + more() + F.sort((x, y) => y.t - x.t).slice(0, 9).map((f) => "--- " + f.t.toFixed(1) + " ms\n" + say(f, 1, f.t)).join("");
  }
  if (under) {                                                       // what one function calls, and what those call
    const tree = { t: 0, c: new Map() };
    R.samples.forEach((id, i) => { const path = []; for (let q = N.get(id); q; q = N.get(up.get(q.id))) path.unshift(key(q)); const k = path.findIndex((x) => x.startsWith(under) || x.endsWith("/" + under)); if (k < 0) return;
      let at = tree; const t = R.timeDeltas[i] / 1000 / n; at.t += t; for (const x of path.slice(k + 1)) { if (!at.c.has(x)) at.c.set(x, { t: 0, c: new Map() }); at = at.c.get(x); at.t += t; } });
    const show = (T, d) => [...T.c].sort((x, y) => y[1].t - x[1].t).filter(([, q]) => q.t > 0.04).map(([x, q]) => "  ".repeat(d) + q.t.toFixed(2) + " " + x + "\n" + (d < 7 ? show(q, d + 1) : "")).join("");
    return n + " pictures; " + under + " " + tree.t.toFixed(2) + "\n" + show(tree, 1);
  }
  return n + " pictures\n--- own\n" + top(own, 160) + "\n--- with all it called\n" + top(all, 400) + "\n";
}

http.createServer(async (q, s) => {
  const [, a, b, c] = q.url.split("/");
  if (a === "quit") { s.end("bye\n"); for (const P of made) await P.b.close().catch(() => {}); process.exit(0); }
  // (without --draw the game runs undrawn and quick; a picture turns the drawing on for some seconds: /shot/host/6)
  if (a === "shot" && all[b]) { if (!DRAW) { await all[b].p.evaluate("CBZ.CONFIG.RENDER_FRAMES = true, 0"); await new Promise((r) => setTimeout(r, (+c || 5) * 1000)); } const back = () => DRAW ? 0 : all[b].p.evaluate("CBZ.CONFIG.RENDER_FRAMES = false, 0").catch(() => 0); const png = await all[b].p.screenshot({ timeout: 120000 }).catch((e) => Buffer.from(String(e))); await back(); return s.end(png); }
  if (a === "size" && all[b]) { const [w, h] = c.split("x").map(Number); await all[b].p.setViewportSize({ width: w, height: h }); return s.end("ok\n"); }
  if (a === "hitches" && all[b]) return s.end(await profile(all[b].p, 12, "", true));
  if (a === "garbage" && all[b]) return s.end(await garbage(all[b].p));
  if (a === "profile" && all[b]) return s.end(await profile(all[b].p, 6, c));
  if (a === "line") { LINE.on ? setLine(b) : 0; return s.end(JSON.stringify(LINE) + "\n"); }
  if (a === "wire") { const o = {}; for (const [k, w] of wire) o[k] = { kbit: +(w.bytes * 8 / (performance.now() - w.since)).toFixed(1), packets: +(w.n * 1000 / (performance.now() - w.since)).toFixed(1), lost: w.lost }; wire.clear(); return s.end(JSON.stringify(o) + "\n"); }
  if (a === "errors") return s.end(JSON.stringify(Object.fromEntries(made.map((P) => [P.name, P.errors])), null, 1) + "\n");
  const P = all[a]; if (!P) { s.writeHead(404); return s.end("host | guest | shot/host | errors | quit\n"); }
  let src = ""; for await (const d of q) src += d;
  try {
    const v = await P.p.evaluate(`(async () => { ${/\breturn\b/.test(src) ? src : "return (" + src + "\n)"} })()`);
    s.end((typeof v === "string" ? v : JSON.stringify(v, null, 1)) + "\n");
  } catch (e) { s.writeHead(500); s.end(String(e).slice(0, 1500) + "\n"); }
}).listen(PORT, () => log("READY on", PORT, "room", code));
