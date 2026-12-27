/* tools/lib/cdp.mjs — the boot boilerplate, once.

   Every browser tool in tools/ re-typed the same sixty lines: claim a port,
   spawn the devserver, spawn headless Chromium, poll /json/list, open the CDP
   socket, wrap Runtime.evaluate. tools/probe.mjs did it best and kept it
   private. This is that code, exported, so a new tool is its ORACLE and
   nothing else.

     const rig = await launch();                  // server + chromium + socket
     await rig.open("games/disaster.html");       // navigate, wait for load
     const v = await rig.evl("CBZ.game.mode");    // evaluate in the page
     rig.errors                                   // every uncaught throw so far
     await rig.close();

   Nothing here knows what a disaster is. Keep it that way. */
import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import net from "node:net";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHROME = process.env.CBZ_CHROME || (process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : "/opt/pw-browsers/chromium");

async function claimPort(lo, span, probeFn) {
  for (let t = 0; t < 24; t++) {
    const p = lo + Math.floor(Math.random() * span);
    try { await probeFn(p); } catch (_) { return p; }
  }
  throw new Error("no free port near " + lo);
}

/* A SOCKET WITHOUT A LIMIT. Node's own WebSocket always offers compression, Chrome takes it up,
   and since undici 6.24 a compressed message of more than 4 MB unpacked ends the connection
   without a word to whoever waits for it: a profile of a whole minute never came (150 s of
   waiting, four times of four, 2026-12-23), one of 3 MB did. This one offers none, takes a
   message of any size, and says so when the line is cut. Text only, which is all CDP speaks. */
export function plainSocket(wsUrl, on) {
  const u = new URL(wsUrl), key = randomBytes(16).toString("base64");
  const c = net.connect(+u.port || 80, u.hostname, () => c.write(`GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
  let open = false, over = false, have = [], size = 0, need = 2, parts = [];
  const end = (why) => { if (over) return; over = true; c.destroy(); on.close(why); };
  const frame = (op, body) => {
    const n = body.length, h = Buffer.alloc(n < 126 ? 6 : n < 65536 ? 8 : 14), m = randomBytes(4); h[0] = 0x80 | op;
    if (n < 126) h[1] = 0x80 | n; else if (n < 65536) { h[1] = 0x80 | 126; h.writeUInt16BE(n, 2); } else { h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(n), 2); }
    m.copy(h, h.length - 4); const b = Buffer.from(body); for (let i = 0; i < n; i++) b[i] ^= m[i & 3];
    if (!over) c.write(Buffer.concat([h, b]));
  };
  c.setNoDelay(true);
  c.on("data", (d) => {
    have.push(d); size += d.length;
    while (!over && size >= need) {                            // (joined only when a whole piece is there, however many it came in)
      const b = have.length > 1 ? Buffer.concat(have) : have[0]; have = [b];
      if (!open) {
        const e = b.indexOf("\r\n\r\n"); if (e < 0) { need = size + 1; return; }
        if (!/^HTTP\/1\.1 101/.test(b.toString("latin1", 0, 16))) return end("the browser refused the socket: " + b.toString("latin1", 0, 80));
        open = true; have = [b.subarray(e + 4)]; size -= e + 4; need = 2; on.open(); continue;
      }
      let n = b[1] & 127, h = 2;
      if (n === 126) { if (size < 4) { need = 4; return; } n = b.readUInt16BE(2); h = 4; } else if (n === 127) { if (size < 10) { need = 10; return; } n = Number(b.readBigUInt64BE(2)); h = 10; }
      if (size < h + n) { need = h + n; return; }
      const op = b[0] & 15, body = b.subarray(h, h + n); have = [b.subarray(h + n)]; size -= h + n; need = 2;
      if (op === 8) return end("the browser closed the socket"); if (op === 9) { frame(10, body); continue; } if (op === 10) continue;
      parts.push(body); if (b[0] & 0x80) { const t = parts.length > 1 ? Buffer.concat(parts) : body; parts = []; on.message(t.toString("utf8")); }
    }
  });
  c.on("error", (e) => end(String(e && e.message || e))); c.on("close", () => end("the browser's end of the socket is gone"));
  return { send: (t) => frame(1, Buffer.from(t, "utf8")), close: (why) => { if (!over) { frame(8, Buffer.alloc(0)); end(why || "closed here"); } } };
}

function socket(wsUrl, sink) {
  let id = 1, gone = null; const pend = new Map(); let opened, failed;
  const ready = new Promise((res, rej) => { opened = res; failed = rej; });
  const ws = plainSocket(wsUrl, {
    open: () => opened(),
    // whoever still waits hears that nothing will come
    close: (why) => { gone = { closed: true, message: why }; failed(new Error(why)); for (const r of pend.values()) r({ error: gone }); pend.clear(); },
    message: hear,
  });
  function hear(text) {
    const m = JSON.parse(text);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    // (a page whose process the kernel took answers nobody, and the browser lives on: without this the caller waits for ever)
    if (m.method === "Inspector.targetCrashed") return ws.close("the page crashed (out of memory?)");
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      sink.errors.push(`${(d.url || "?").split("/").pop()}:${d.lineNumber} ` +
        `${((d.exception && d.exception.description) || d.text || "").split("\n")[0]}`.slice(0, 300));
    } else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      sink.errors.push("console.error: " + m.params.args
        .map((a) => a.value || a.description || "").join(" ").replace(/\?v=[^:)\s]*/g, "").slice(0, 1500));   // the whole trail: at 300 it stopped inside three.js
    } else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") {
      const e = m.params.entry;
      // A 404 for a script we deliberately dropped is the single most useful
      // signal the minimizer has; keep the URL, drop the rest of the noise.
      sink.netErrors.push(`${e.source} ${(e.url || "").split("/").pop()} ${e.text}`.slice(0, 200));
    }
  }
  const send = (method, params = {}) => new Promise((r) => {
    if (gone) return r({ error: gone });
    const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params }));
  });
  return { ws, ready, send };
}

/* launch({ rafBudget, preload, quiet }) — a served repo and a live page.
   rafBudget caps requestAnimationFrame so SwiftShader cannot spend minutes
   redrawing while a test waits; pass 0 for uncapped (visual work). */
export async function launch(opts = {}) {
  const port = await claimPort(9200, 400, (p) => fetch(`http://127.0.0.1:${p}/`));
  const server = spawn("python3", [path.join(ROOT, "tools/devserver.py")],
    { env: { ...process.env, PORT: String(port) }, stdio: "ignore", detached: true });
  const origin = `http://127.0.0.1:${port}/`;
  for (let i = 0, up = false; i < 100 && !up; i++) {
    try { await fetch(origin); up = true; } catch (_) { await sleep(100); }
  }
  const dbg = await claimPort(12000, 400, (p) => fetch(`http://127.0.0.1:${p}/json/version`));
  const profile = `/tmp/cbz-cdp-${dbg}-${process.pid}`;
  await rm(profile, { recursive: true, force: true }).catch(() => {});
  /* opts.gpu: "real" = the Mac's own GPU (ANGLE on Metal for WebGL, Dawn on
     Metal for WebGPU; headless=new gets a real "apple metal-3" adapter on
     this M1, measured 2026-11-02). Default stays SwiftShader: software GL is
     slow but it is the same picture on every box. */
  const gfx = opts.gpu === "real" && process.platform === "darwin"      // (no Metal anywhere else: the software renderer)
    ? ["--use-angle=metal", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--enable-webgl"]
    : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-webgl"];
  const win = opts.window || "900,600";
  const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
    ...gfx, "--mute-audio", `--window-size=${win}`, `--remote-debugging-port=${dbg}`,
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore", detached: true });

  let page = null;
  for (let i = 0; i < 400 && !page; i++) {
    try {
      const ps = await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json();
      page = ps.find((p) => p.type === "page");
    } catch (_) {}
    if (!page) await sleep(100);
  }
  if (!page) throw new Error("chromium never opened a page");

  const sink = { errors: [], netErrors: [] };
  const s = socket(page.webSocketDebuggerUrl, sink);
  await s.ready;
  await s.send("Inspector.enable");
  await s.send("Runtime.enable");
  await s.send("Page.enable");
  await s.send("Log.enable");

  // The resource-timing buffer defaults to 250 entries, and this game makes
  // 550+ requests — every payload number a tool read off it was silently
  // truncated at 250. Raise it before one byte of page script runs.
  await s.send("Page.addScriptToEvaluateOnNewDocument", {
    source: "try{performance.setResourceTimingBufferSize(5000)}catch(e){}",
  });

  const budget = opts.rafBudget == null ? 900 : opts.rafBudget;
  if (budget > 0) {
    await s.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => { const n = window.requestAnimationFrame.bind(window); let left = ${budget};
        window.requestAnimationFrame = (cb) => (left-- > 0 ? n(cb) : 0);
        window.__stopRaf = () => { left = 0; }; })();`,
    });
  }
  if (opts.preload) {
    const p = path.isAbsolute(opts.preload) ? opts.preload : path.join(ROOT, opts.preload);
    await s.send("Page.addScriptToEvaluateOnNewDocument", {
      source: existsSync(p) ? readFileSync(p, "utf8") : opts.preload,
    });
  }

  const rig = {
    origin, port, dbg, page,
    get errors() { return sink.errors; },
    get netErrors() { return sink.netErrors; },
    clearErrors() { sink.errors.length = 0; sink.netErrors.length = 0; },
    send: s.send,
    async evl(expression, awaitPromise) {
      const r = await s.send("Runtime.evaluate", {
        expression, returnByValue: true, awaitPromise: !!awaitPromise,
      });
      if (r.error && r.error.closed) throw Object.assign(new Error(r.error.message), { closed: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.exception && d.exception.description) || d.text || "eval threw");
      }
      return r.result && r.result.result && r.result.result.value;
    },
    /* wait(expr, ms) — poll a boolean expression; returns whether it went true.
       Never throws on a page that is mid-load and has no CBZ yet. */
    async wait(expr, ms = 60000, every = 150) {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        try { if (await rig.evl(`(()=>{try{return !!(${expr})}catch(e){return false}})()`)) return true; }
        catch (e) { if (e.closed) return false; }
        await sleep(every);
      }
      return false;
    },
    async open(rel, query) {
      // HARNESS TRAP: release checks need an absolute deployment URL. Prefixing
      // it with localhost silently probes a nonexistent local path instead.
      const target = new URL(rel, origin);
      if(query) for(const [key,value] of new URLSearchParams(query)) target.searchParams.set(key,value);
      const url = target.href;
      await s.send("Page.navigate", { url });
      return url;
    },
    async close() {
      try { s.ws.close(); } catch (_) {}
      try { process.kill(-chrome.pid); } catch (_) { try { chrome.kill(); } catch (_) {} }
      try { process.kill(-server.pid); } catch (_) { try { server.kill(); } catch (_) {} }
      // A killed Chrome keeps writing its profile for a moment, so a profile
      // removed straight after the signal came back as a few-file folder in
      // /tmp after every close. Wait for the group to exit (5 s at most, then
      // SIGKILL), then remove it.
      const alive = () => { try { process.kill(-chrome.pid, 0); return true; } catch (_) { return false; } };
      for (let i = 0; i < 50 && alive(); i++) await sleep(100);
      if (alive()) { try { process.kill(-chrome.pid, "SIGKILL"); } catch (_) {} await sleep(300); }
      await rm(profile, { recursive: true, force: true }).catch(() => {});
    },
  };
  return rig;
}
