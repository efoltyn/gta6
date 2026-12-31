#!/usr/bin/env node
/* tools/net/live.mjs — TWO REAL GAMES IN ONE REAL ROOM, held open to be asked.

     node tools/net/live.mjs [--device phone|desktop] [--guest phone|desktop] [--frontier]
                             [--draw] [--port 18720] [--guests 1] [--query "cfg_X=0"] [--root ../another/checkout]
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
   WebRTC, and the only stand-in is the broker (room.mjs), so nothing here
   talks to 0.peerjs.com.
   Without --draw the loop runs on its timer (RENDER_FRAMES=0): what is measured
   is the game's own work, not a software rasteriser's.                          */
import http from "node:http";
import { rooms } from "./room.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : (process.argv[i + 1] || "").startsWith("--") || process.argv[i + 1] == null ? true : process.argv[i + 1]; };
const ROOT = path.resolve(arg("root", path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")));
const PORT = +arg("port", 18720), DEVICE = arg("device", "desktop"), GDEV = arg("guest", DEVICE), DRAW = !!arg("draw", false), GUESTS = +arg("guests", 1);
const EXTRA = (arg("frontier", false) ? "&frontier=1" : "") + (arg("query", "") ? "&" + arg("query", "") : "") + (DRAW ? "" : "&cfg_RENDER_FRAMES=0");

const { open, join, playing, log } = await rooms({ root: ROOT, port: PORT + 1, query: EXTRA });
const player = async (name, device) => { const P = await open(name, device); log(name, "page ready,", await P.p.evaluate("CBZ.deviceClass")); return P; };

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
  if (a === "errors") return s.end(JSON.stringify(Object.fromEntries(made.map((P) => [P.name, P.errors])), null, 1) + "\n");
  const P = all[a]; if (!P) { s.writeHead(404); return s.end("host | guest | shot/host | errors | quit\n"); }
  let src = ""; for await (const d of q) src += d;
  try {
    const v = await P.p.evaluate(`(async () => { ${/\breturn\b/.test(src) ? src : "return (" + src + "\n)"} })()`);
    s.end((typeof v === "string" ? v : JSON.stringify(v, null, 1)) + "\n");
  } catch (e) { s.writeHead(500); s.end(String(e).slice(0, 1500) + "\n"); }
}).listen(PORT, () => log("READY on", PORT, "room", code));
