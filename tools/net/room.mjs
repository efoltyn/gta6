/* tools/net/room.mjs: the page's files, a broker, and real pages in one real room (live.mjs, truth.mjs).
   The broker does what PeerJS's own server does (peer 1.x): a name that is taken is given to
   whoever shows its token, without a word of OPEN; a closed socket frees its name; a name
   without a heartbeat is freed after 60 s; an offer to nobody waits 5 s and then EXPIREs. */
import http from "node:http";
import { createRequire } from "node:module";
import { createReadStream, statSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
export const log = (...a) => console.log(((performance.now()) / 1000).toFixed(1).padStart(6), ...a);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".woff2": "font/woff2" };
const SHAPE = { phone: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" }, desktop: { viewport: { width: 1280, height: 720 } } };

/* window.__cut = 1: a dead line. Nothing goes out, nothing comes in, and nobody is told. What was
   said on a sure channel waits and comes in its order when the line is good again, as SCTP and TCP do. */
const LINE = `(() => {
  for (const K of [RTCDataChannel, WebSocket]) {
    const send = K.prototype.send, on = Object.getOwnPropertyDescriptor(K.prototype, "onmessage"), add = K.prototype.addEventListener;
    const wait = (o, f) => { const q = o.__late || (o.__late = []); q.push(f); if (q.length === 1) { const t = setInterval(() => { if (window.__cut) return; clearInterval(t); for (const g of q.splice(0)) try { g(); } catch (e) {} }, 30); } };
    const sure = (o) => o.maxRetransmits == null && o.maxPacketLifeTime == null, held = (o) => window.__cut || o.__late?.length;
    const live = (f) => typeof f === "function" ? function (e) { if (!held(this)) return f.call(this, e); if (sure(this)) wait(this, () => f.call(this, e)); } : f;
    K.prototype.send = function (d) { if (!held(this)) return send.call(this, d); if (sure(this)) wait(this, () => { if (this.readyState === 1 || this.readyState === "open") send.call(this, d); }); };
    Object.defineProperty(K.prototype, "onmessage", { configurable: true, get: on.get, set(f) { on.set.call(this, live(f)); } });
    K.prototype.addEventListener = function (t, f, o) { return add.call(this, t, t === "message" ? live(f) : f, o); };
  }
})();`;

export async function rooms({ root, port, query = "", alive = 60000 }) {
  let chromium;
  for (const at of ["playwright", "/opt/node-tools/node_modules/playwright"]) try { ({ chromium } = require(at)); break; } catch {}
  if (!chromium) { console.error("playwright is not here"); process.exit(2); }
  const files = http.createServer((q, s) => {
    const u = decodeURIComponent(q.url.split("?")[0]);
    if (u.startsWith("/peerjs")) { s.writeHead(200, { "access-control-allow-origin": "*" }); return s.end("id-" + Math.random().toString(36).slice(2)); }
    const f = path.join(root, u === "/" ? "/index.html" : u);
    if (!f.startsWith(root)) { s.writeHead(403); return s.end(); }
    let st; try { st = statSync(f); if (!st.isFile()) throw 0; } catch { s.writeHead(404); return s.end(); }
    s.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "content-length": st.size, "cache-control": "no-cache" });
    createReadStream(f).pipe(s);
  });
  const peers = new Map(), waiting = new Map(), say = (c, m) => c.send(JSON.stringify(m));
  require("../../server/wsmini.js").attach(files, "/peerjs", (c, q) => {
    const u = new URL(q.url, "http://x").searchParams, id = u.get("id"), token = u.get("token"); if (!id) return c.close();
    let me = peers.get(id);
    if (me && me.token !== token) { say(c, { type: "ID-TAKEN", payload: { msg: "ID is taken" } }); return c.close(); }
    if (me) me.c = c; else { peers.set(id, me = { c, token }); say(c, { type: "OPEN" }); }
    me.at = Date.now();
    for (const m of waiting.get(id) || []) c.send(m.out); waiting.delete(id);
    c.onmessage = (s) => {
      let m; try { m = JSON.parse(s); } catch { return; }
      if (peers.get(id) === me) me.at = Date.now();
      if (m.type === "HEARTBEAT" || !m.dst) return;
      m.src = id; const out = JSON.stringify(m), to = peers.get(m.dst);
      if (to) to.c.send(out); else if (m.type !== "LEAVE" && m.type !== "EXPIRE") (waiting.get(m.dst) || waiting.set(m.dst, []).get(m.dst)).push({ out, m, t: Date.now() });
    };
    c.onclose = () => { if (peers.get(id) === me && me.c === c) peers.delete(id); };
  });
  setInterval(() => {
    const now = Date.now();
    for (const [id, p] of peers) if (now - p.at > alive) { peers.delete(id); p.c.close(); }
    for (const [dst, l] of waiting) if (now - l[0].t > 5000) {
      waiting.delete(dst);
      for (const src of new Set(l.map((e) => e.m.src))) if (peers.has(src)) say(peers.get(src).c, { type: "EXPIRE", src: dst, dst: src });
    }
  }, 1000).unref();
  await new Promise((r) => files.listen(port, r));

  const ready = (p) => p.waitForFunction("window.CBZ && CBZ.net && CBZ.enterRoom && CBZ.bootComplete", null, { timeout: 240000, polling: 200 });
  async function open(name, device = "desktop", extra = "") {
    const b = await chromium.launch({ headless: true, args: ["--mute-audio", "--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--enable-unsafe-swiftshader", "--js-flags=--expose-gc" + (process.env.V8_FLAGS ? " " + process.env.V8_FLAGS : "")] });
    const x = await b.newContext({ ...SHAPE[device], deviceScaleFactor: 1 });
    const P = { name, b, x, p: null, errors: [], url: `http://127.0.0.1:${port}/index.html?mode=city&seed=90210${query}${extra}` };
    await page(P); await ready(P.p); return P;
  }
  // `kept`: the sessionStorage of the tab that died, as a browser gives it back to the tab it reloads
  async function page(P, kept) {
    const p = P.p = await P.x.newPage();
    p.on("pageerror", (e) => P.errors.push(String(e.stack || e).slice(0, 400)));
    p.on("console", (m) => { if (m.type() === "error" && !/404|favicon|WebGL|GL Driver/.test(m.text())) P.errors.push(m.text().slice(0, 400)); });
    await p.addInitScript(LINE);
    if (kept) await p.addInitScript(`for (const [k, v] of ${JSON.stringify(kept)}) sessionStorage.setItem(k, v);`);
    await p.addInitScript(`window.CBZ = window.CBZ || {}; window.CBZ.peerServer = { host: "127.0.0.1", port: ${port}, path: "/", secure: false }; window.CBZ.iceServers = [{ urls: "stun:127.0.0.1:9" }];`);
    await p.goto(P.url, { waitUntil: "commit" });
  }
  // the process of the page is killed, no last word; `away` ms later the browser opens it again
  async function crash(P, away = 1500) {
    const kept = await P.p.evaluate("Object.entries(sessionStorage)"), old = P.p, cdp = await P.x.newCDPSession(old);
    cdp.send("Page.crash").catch(() => {});
    await new Promise((r) => { old.once("crash", r); setTimeout(r, 3000); });
    await new Promise((r) => setTimeout(r, away));
    await page(P, kept); old.close().catch(() => {});
  }
  const join = (P, o) => P.p.evaluate((o) => new Promise((res) => {
    localStorage.setItem("CBZ_NET_NAME", o.name);      // (he typed it: nobody without a name is led back into a room)
    CBZ.net.connect({ name: o.name, url: o.url, first: !!o.first, role: "civ", onCode: (c) => { window.__code = c; }, onWelcome: () => res("ok " + (window.__code || "")), onError: (e) => res("ERR " + e) });
    CBZ.enterRoom();
  }), { name: P.name, ...o });
  // (a slow machine takes minutes: every 30 s it says how far it is, and what went wrong instead of only "timeout")
  async function playing(P) {
    for (let i = 0; i < 30; i++) {
      try { await P.p.waitForFunction("CBZ.game.state === 'playing' && !CBZ.cardUp", null, { timeout: 30000, polling: 200 }); return; }
      catch (e) { log(P.name, "still loading:", await Promise.race([P.p.evaluate("JSON.stringify({state:CBZ.game.state,card:!!CBZ.cardUp,text:(document.querySelector('#loadText,.load-text,#loading')||{}).textContent||''})").catch(String), new Promise((r) => setTimeout(r, 5000, "page busy"))]), P.errors.slice(-2).join(" | ")); }
    }
    throw new Error(P.name + " never got to play");
  }
  return { open, crash, join, playing, ready, log, peers };
}
