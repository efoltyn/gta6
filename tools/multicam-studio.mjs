#!/usr/bin/env node
/* ============================================================
   tools/multicam-studio.mjs — Single-Boot Multi-Camera Photo Studio

   Boots Gang City ONCE in headless Chrome (via raw CDP over built-in Node
   WebSocket — zero npm dependencies, built-in Node static HTTP server,
   automatic hardware GPU with SwiftShader fallback) and captures crisp
   multi-angle catalog thumbnails, arbitrary multi-camera JSON batch specs,
   true hardware split-screen multi-cam composites (renderer.setViewport +
   renderer.setScissor), and contact sheets.

   Usage:
     node tools/multicam-studio.mjs [options]

   Options:
     --target vehicles|homes|all|spec   What to shoot (default: all)
     --game city|frontier|both          Whose homes (default: both, one after
                                        the other). What to photograph is the
                                        game's own list, CBZ.homePhoto.wanted()
                                        (src/city/homephoto.js), filed by place:
                                        homes/city-<x>-<z>.jpg, homes/front-...
     --spec path/to/cameras.json        Arbitrary multi-camera batch spec
     --angles front34[,side,rear34,top] Angle(s) to render (default: front34)
                                        Multiple angles render ONE composite
                                        tiled split-screen frame via WebGL
                                        setViewport + setScissor!
     --size WxH                         Output/tile dimensions (default: 480x300,
                                        homes 480x300: they hang in a window)
     --out dir                          Output directory (default: assets/catalog)
     --contact-sheet                    Also write contact-sheet-*.png grids
     --seed N                           World seed (default: 90210)
     --day 0.28                         Daylight phase 0..1 (default: 0.28)
     --quality 0.84                     JPEG quality 0.1..1.0 (default: 0.84)
     --gpu auto|hw|swiftshader          GPU mode (default: auto)
     --swiftshader                      Alias for --gpu swiftshader
     --url http://127.0.0.1:8000/       Reuse an existing dev server
     --only <a|b|..>                    Only items whose id, key or name holds one of these (trade:gas = every filling station)
     --limit N                          Max items per target
     --timeout SEC                      Boot timeout seconds (default: 150)
     --help                             Show this help

   Spec file formats (--target spec --spec cameras.json):
     1) Array of shots:
        [
          { "id": "plaza", "cam": [12, 18, 40], "target": [0, 8, 0], "fov": 45 },
          { "id": "tower", "cam": [80, 55, 90], "target": [0, 30, 0], "width": 640, "height": 400 }
        ]
     2) Object spec (optional single-frame tiled composite):
        {
          "seed": 90210, "dayPhase": 0.28, "size": "640x400",
          "tiled": true, "cols": 2, "outFile": "split-view.png",
          "shots": [ { "id": "cam1", "cam": [...], "target": [...], "fov": 45 }, ... ]
        }

   Examples:
     node tools/multicam-studio.mjs --target all --contact-sheet
     node tools/multicam-studio.mjs --target vehicles --angles front34,side,rear34,top --size 320x200 --out /tmp/car-quads
     node tools/multicam-studio.mjs --target homes            every listed home of both games
     node tools/multicam-studio.mjs --target homes --game frontier --contact-sheet
     node tools/multicam-studio.mjs --target spec --spec my-cams.json --out /tmp/spec-shots
============================================================ */

import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const T0 = Date.now();
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// ---------- Deterministic catalog slug (EXACT parity with src/city/phone_apps.js) ----------
export function catalogSlug(s) {
  return String(s || "item")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72) || "item";
}

// ---------- CLI Parsing ----------
const THIS_FILE = fileURLToPath(import.meta.url);
const IS_MAIN = !!(process.argv[1] && path.resolve(process.argv[1]) === path.resolve(THIS_FILE));
const argv = process.argv.slice(2);
if (IS_MAIN && (argv.includes("--help") || argv.includes("-h"))) {
  const src = fs.readFileSync(THIS_FILE, "utf8");
  console.log(src.slice(src.indexOf("/*"), src.indexOf("*/") + 2));
  process.exit(0);
}
function hasFlag(name) { return argv.includes(name); }
function getOpt(name, def) {
  const i = argv.indexOf(name);
  if (i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith("--")) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith(name + "="));
  if (eq) return eq.slice(name.length + 1);
  return def;
}
function parseSize(str, defW = 320, defH = 200) {
  const m = String(str || "").match(/^(\d+)\s*[xX×,]\s*(\d+)$/);
  if (!m) return { w: defW, h: defH };
  return {
    w: Math.max(64, Math.min(2048, parseInt(m[1], 10))),
    h: Math.max(64, Math.min(2048, parseInt(m[2], 10))),
  };
}

const SPEC_PATH = getOpt("--spec", "");
const TARGET = getOpt("--target", SPEC_PATH ? "spec" : "all").toLowerCase();
const ANGLES = getOpt("--angles", "front34")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
if (!ANGLES.length) ANGLES.push("front34");

const SIZE = parseSize(getOpt("--size", "480x300"), 480, 300);
const HOME_SIZE = parseSize(getOpt("--size", "480x300"), 480, 300);
const GAMES = { city: ["city"], frontier: ["frontier"] }[getOpt("--game", "both").toLowerCase()] || ["city", "frontier"];
const PREFIX = { city: "city-", frontier: "front-" };        // homephoto.js key()
const OUT_RAW = getOpt("--out", "assets/catalog");
const OUT_DIR = path.isAbsolute(OUT_RAW) ? OUT_RAW : path.resolve(ROOT, OUT_RAW);
const WANT_SHEET = hasFlag("--contact-sheet");
const SEED = getOpt("--seed", "90210");
const DAY_PHASE = Math.max(0, Math.min(1, parseFloat(getOpt("--day", "0.28")) || 0.28));
const QUALITY = Math.max(0.1, Math.min(1.0, parseFloat(getOpt("--quality", "0.84")) || 0.84));
const GPU_MODE = hasFlag("--swiftshader") ? "swiftshader" : getOpt("--gpu", "auto").toLowerCase();
const EXTERNAL_URL = getOpt("--url", "");
const ONLY_FILTER = (getOpt("--only", "") || "").toLowerCase();
const LIMIT = Math.max(0, parseInt(getOpt("--limit", "0"), 10) || 0);
const BOOT_TIMEOUT_S = Math.max(30, parseInt(getOpt("--timeout", "150"), 10) || 150);

const CHROME = process.env.CBZ_CHROME || (
  process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : fs.existsSync("/opt/pw-browsers/chromium")
      ? "/opt/pw-browsers/chromium"
      : "google-chrome"
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => process.stderr.write(`[multicam ${((Date.now() - T0) / 1000).toFixed(1)}s] ${msg}\n`);

// ---------- Built-in Zero-Dependency Static HTTP Server ----------
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

function startStaticServer(rootDir) {
  const srv = http.createServer((req, res) => {
    let p = "/";
    try { p = decodeURIComponent((req.url || "/").split("?")[0]); } catch (_) { p = "/"; }
    if (p.endsWith("/")) p += "index.html";
    const safeRel = path.normalize(p).replace(/^(\.\.[/\\])+/, "");
    const filePath = path.join(rootDir, safeRel);
    if (!filePath.startsWith(rootDir)) {
      res.writeHead(403);
      return res.end();
    }
    fs.readFile(filePath, (err, buf) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("Not found");
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

// ---------- Zero-Dependency CDP Chrome Launcher ----------
async function launchChrome(useSwiftShader) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cbz-multicam-"));
  const args = [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--ignore-gpu-blocklist",
    "--enable-webgl",
    "--enable-unsafe-swiftshader",
    "--mute-audio",
    "--window-size=1280,800",
    "--force-device-scale-factor=1",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ];
  if (useSwiftShader) {
    args.push("--use-gl=angle", "--use-angle=swiftshader");
  }
  const proc = spawn(CHROME, args, { stdio: ["ignore", "ignore", "pipe"] });
  const stderrTail = [];
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const to = setTimeout(() => reject(new Error("Chrome never printed DevTools WebSocket URL")), 30000);
    proc.stderr.on("data", (chunk) => {
      const s = String(chunk);
      stderrTail.push(s);
      if (stderrTail.length > 80) stderrTail.shift();
      buf += s;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(to);
        resolve(m[1]);
      }
    });
    proc.on("error", (err) => { clearTimeout(to); reject(err); });
    proc.on("exit", (code) => {
      clearTimeout(to);
      reject(new Error(`Chrome exited early (code ${code}): ${stderrTail.join("").slice(-300)}`));
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = (e) => reject(new Error("CDP WebSocket open error: " + (e && e.message || e)));
  });

  let nextId = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id != null && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || "CDP error"));
      else p.resolve(msg.result);
      return;
    }
    for (const fn of listeners) fn(msg);
  };

  function send(method, params = {}, sessionId = null, timeoutMs = 120000) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        if (pending.delete(id)) reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      ws.send(JSON.stringify(payload));
    });
  }

  // Find or create a page target and attach a flat CDP session
  const { targetInfos } = await send("Target.getTargets");
  let target = (targetInfos || []).find((t) => t.type === "page");
  if (!target) {
    const created = await send("Target.createTarget", { url: "about:blank" });
    target = { targetId: created.targetId };
  }
  const { sessionId } = await send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  await send("Page.enable", {}, sessionId);

  const pageErrors = [];
  listeners.push((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params && msg.params.exceptionDetails;
      const txt = (d && d.exception && d.exception.description) || (d && d.text) || "exception";
      pageErrors.push(txt.split("\n")[0]);
      if (pageErrors.length > 40) pageErrors.shift();
    }
  });

  async function evaluate(expression, timeoutMs = 120000) {
    const res = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    }, sessionId, timeoutMs);
    if (res && res.exceptionDetails) {
      const d = res.exceptionDetails;
      const detail = (d.exception && d.exception.description) || d.text || "Runtime.evaluate error";
      throw new Error(detail);
    }
    return res && res.result ? res.result.value : undefined;
  }

  function close() {
    try { ws.close(); } catch (_) {}
    try { proc.kill("SIGKILL"); } catch (_) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  }

  return { send, sessionId, evaluate, pageErrors, close, useSwiftShader };
}

// ---------- In-Page Multi-Camera Studio Rig (injected once after Gang City boots) ----------
export const IN_PAGE_STUDIO = String.raw`(function () {
  if (window.__multicam) return "ready";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.renderer || !CBZ.scene) return null;

  const renderer = CBZ.renderer;
  const origRender = renderer.render.bind(renderer);

  // Exact same slug function as src/city/phone_apps.js and tools/multicam-studio.mjs
  function catalogSlug(s) {
    return String(s || "item")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 72) || "item";
  }

  const M = {
    origRender,
    frozen: false,
    catalogSlug,
    studio: null,
    _hiddenActors: [],
    _savedWorld: null,
    _2d: null,
  };

  function get2dCanvas(w, h) {
    if (!M._2d) {
      const c = document.createElement("canvas");
      M._2d = { c, ctx: c.getContext("2d") };
    }
    if (M._2d.c.width !== w || M._2d.c.height !== h) {
      M._2d.c.width = w;
      M._2d.c.height = h;
    }
    return M._2d;
  }

  // Pause/resume continuous full-city rAF rendering so captures never race the game loop
  M.setRenderHold = function (hold) {
    if (hold && !M.frozen) {
      M.frozen = true;
      renderer.render = function () {};
    } else if (!hold && M.frozen) {
      M.frozen = false;
      renderer.render = origRender;
    }
  };

  // Step N real animation frames (used to let dayPhase, streamTick, farcull & storage resolve)
  M.waitFrames = function (n) {
    const count = Math.max(1, n | 0);
    return new Promise(function (resolve) {
      let left = count;
      function step() {
        if (--left <= 0) resolve(true);
        else requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  };

  // Angle preset library (azimuth in deg relative to +Z front, elevation in deg)
  const ANGLE_PRESETS = {
    front34: { az: 36,  el: 15, label: "FRONT 3/4" },
    front:   { az: 0,   el: 9,  label: "FRONT" },
    side:    { az: 90,  el: 8,  label: "SIDE" },
    rear34:  { az: 145, el: 15, label: "REAR 3/4" },
    rear:    { az: 180, el: 9,  label: "REAR" },
    top:     { az: 24,  el: 75, label: "TOP" },
    low34:   { az: 38,  el: 6,  label: "LOW 3/4" },
    high34:  { az: 38,  el: 34, label: "HIGH 3/4" },
  };
  M.ANGLE_PRESETS = ANGLE_PRESETS;

  // ------------------------------------------------------------------
  //  CORE MULTI-CAMERA ARRAY + HARDWARE TILED SPLIT-SCREEN ENGINE
  // ------------------------------------------------------------------
  const _cam = new THREE.PerspectiveCamera(40, 1.6, 0.1, 4000);
  const _v3 = new THREE.Vector3();

  function applyCamSpec(cam, spec, aspect) {
    cam.fov = spec.fov || 40;
    cam.aspect = aspect;
    cam.near = spec.near != null ? spec.near : 0.1;
    cam.far = spec.far != null ? spec.far : 4000;
    if (spec.up) cam.up.set(spec.up[0], spec.up[1], spec.up[2]);
    else cam.up.set(0, 1, 0);
    cam.position.set(spec.cam[0], spec.cam[1], spec.cam[2]);
    cam.lookAt(spec.target[0], spec.target[1], spec.target[2]);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }

  // Render ONE camera shot synchronously and extract JPEG/PNG dataURL immediately
  // (safe even when WebGL preserveDrawingBuffer is false!)
  M.renderShot = function (scene, shot) {
    const w = Math.max(64, shot.width | 0 || 320);
    const h = Math.max(64, shot.height | 0 || 200);
    const mime = shot.format === "png" ? "image/png" : "image/jpeg";
    const quality = shot.quality != null ? shot.quality : 0.84;

    const prevAutoClear = renderer.autoClear;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    renderer.autoClear = true;

    applyCamSpec(_cam, shot, w / h);
    if (shot.updateShadow !== false && renderer.shadowMap && renderer.shadowMap.enabled) {
      renderer.shadowMap.needsUpdate = true;
    }
    origRender(scene, _cam);
    const dataUrl = renderer.domElement.toDataURL(mime, quality);
    renderer.autoClear = prevAutoClear;
    return { dataUrl, width: w, height: h };
  };

  // Render N cameras in ONE composite WebGL frame using renderer.setViewport + renderer.setScissor!
  M.renderTiledMultiCam = function (scene, shots, opts) {
    opts = opts || {};
    const n = shots.length;
    if (n <= 0) return null;
    if (n === 1 && !opts.forceTile) {
      return M.renderShot(scene, Object.assign({}, shots[0], {
        width: opts.cellW || shots[0].width || 320,
        height: opts.cellH || shots[0].height || 200,
        format: opts.format || shots[0].format || "jpeg",
        quality: opts.quality != null ? opts.quality : (shots[0].quality != null ? shots[0].quality : 0.84),
      }));
    }
    const cols = opts.cols || (n <= 2 ? n : Math.ceil(Math.sqrt(n)));
    const rows = opts.rows || Math.ceil(n / cols);
    let cellW = Math.max(64, opts.cellW | 0 || 320);
    let cellH = Math.max(64, opts.cellH | 0 || 200);
    // Keep composite safely under 2048px on either axis
    const maxDim = 2048;
    if (cols * cellW > maxDim || rows * cellH > maxDim) {
      const s = Math.min(maxDim / (cols * cellW), maxDim / (rows * cellH));
      cellW = Math.max(64, Math.floor(cellW * s));
      cellH = Math.max(64, Math.floor(cellH * s));
    }
    const totalW = cols * cellW;
    const totalH = rows * cellH;
    const mime = opts.format === "png" ? "image/png" : "image/jpeg";
    const quality = opts.quality != null ? opts.quality : 0.84;

    const prevAutoClear = renderer.autoClear;
    renderer.setPixelRatio(1);
    renderer.setSize(totalW, totalH, false);
    renderer.autoClear = false;
    renderer.setScissorTest(false);
    renderer.setClearColor(0x0b1018, 1);
    renderer.clear(true, true, true);
    renderer.setScissorTest(true);

    for (let i = 0; i < n; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const vx = col * cellW;
      const vy = totalH - (row + 1) * cellH; // WebGL bottom-up origin
      renderer.setViewport(vx, vy, cellW, cellH);
      renderer.setScissor(vx, vy, cellW, cellH);
      renderer.clear(true, true, true);
      applyCamSpec(_cam, shots[i], cellW / cellH);
      if (renderer.shadowMap && renderer.shadowMap.enabled) {
        renderer.shadowMap.needsUpdate = (i === 0);
      }
      origRender(scene, _cam);
    }

    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, totalW, totalH);
    renderer.autoClear = prevAutoClear;

    // Optional clean dividers + angle labels stamped synchronously in the same turn
    if (opts.labels !== false || opts.divider !== false) {
      const pad = get2dCanvas(totalW, totalH);
      const ctx = pad.ctx;
      ctx.drawImage(renderer.domElement, 0, 0, totalW, totalH);
      if (opts.divider !== false) {
        ctx.strokeStyle = "rgba(10,14,22,0.85)";
        ctx.lineWidth = 2;
        for (let c = 1; c < cols; c++) {
          ctx.beginPath(); ctx.moveTo(c * cellW, 0); ctx.lineTo(c * cellW, totalH); ctx.stroke();
        }
        for (let r = 1; r < rows; r++) {
          ctx.beginPath(); ctx.moveTo(0, r * cellH); ctx.lineTo(totalW, r * cellH); ctx.stroke();
        }
      }
      if (opts.labels !== false) {
        ctx.font = "700 12px -apple-system,Segoe UI,Roboto,sans-serif";
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        for (let i = 0; i < n; i++) {
          const lbl = shots[i].label || shots[i].id || "";
          if (!lbl) continue;
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = col * cellW + 8;
          const y = row * cellH + 8;
          const tw = ctx.measureText(lbl).width + 12;
          ctx.fillStyle = "rgba(8,12,20,0.72)";
          ctx.fillRect(x, y, tw, 20);
          ctx.fillStyle = "#eef4fb";
          ctx.fillText(lbl, x + 6, y + 10.5);
        }
      }
      return { dataUrl: pad.c.toDataURL(mime, quality), width: totalW, height: totalH };
    }
    return { dataUrl: renderer.domElement.toDataURL(mime, quality), width: totalW, height: totalH };
  };

  // ------------------------------------------------------------------
  //  SUNLIT VEHICLE PHOTO STUDIO STAGE (Carvana catalog)
  // ------------------------------------------------------------------
  function makeSkyTexture() {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 512;
    const g = c.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0.00, "#3b7ec9");
    gr.addColorStop(0.28, "#6aa8e2");
    gr.addColorStop(0.47, "#b6d8f2");
    gr.addColorStop(0.51, "#e6eef6");
    gr.addColorStop(0.56, "#cfd7e0");
    gr.addColorStop(1.00, "#9ba6b2");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 512);
    const tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace != null) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeApronTexture(waterMode) {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const g = c.getContext("2d");
    if (waterMode) {
      const gr = g.createRadialGradient(256, 256, 20, 256, 256, 256);
      gr.addColorStop(0.0, "#1d85a8");
      gr.addColorStop(0.55, "#156d91");
      gr.addColorStop(1.0, "#2b7fa3");
      g.fillStyle = gr;
      g.fillRect(0, 0, 512, 512);
      g.strokeStyle = "rgba(255,255,255,0.10)";
      g.lineWidth = 1.5;
      for (let i = 0; i < 60; i++) {
        const y = (i * 9.3) % 512;
        const x = (i * 73) % 440;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 48, y); g.stroke();
      }
    } else {
      const gr = g.createRadialGradient(256, 256, 24, 256, 256, 256);
      gr.addColorStop(0.0, "#8a8f95");
      gr.addColorStop(0.60, "#7c8289");
      gr.addColorStop(1.0, "#888f96");
      g.fillStyle = gr;
      g.fillRect(0, 0, 512, 512);
      // Subtle concrete expansion joints for natural scale perception
      g.strokeStyle = "rgba(65,75,88,0.09)";
      g.lineWidth = 2;
      for (let p = 64; p < 512; p += 64) {
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 512); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(512, p); g.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace != null) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    return tex;
  }

  function ensureStudio() {
    if (M.studio) return M.studio;
    const sc = new THREE.Scene();
    sc.background = new THREE.Color(0xcce2f5);
    sc.fog = new THREE.Fog(0xd8e6f3, 180, 950);
    if (CBZ.scene && CBZ.scene.environment) sc.environment = CBZ.scene.environment;
    else if (CBZ.ENV) sc.environment = CBZ.ENV;
    sc.environmentIntensity = 0.75;

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(900, 32, 20),
      new THREE.MeshBasicMaterial({ map: makeSkyTexture(), side: THREE.BackSide, depthWrite: false, fog: false })
    );
    sc.add(skyDome);

    const hemi = new THREE.HemisphereLight(0xe6eef8, 0x5d656e, 0.42)      // (0.95 under a key of 1.45 burnt every bonnet to white);
    sc.add(hemi);

    const key = new THREE.DirectionalLight(0xfff4e0, 0.8);
    key.position.set(22, 34, 24);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    sc.add(key);
    sc.add(key.target);

    const rim = new THREE.DirectionalLight(0xc2dcff, 0.34);
    rim.position.set(-24, 14, -22);
    sc.add(rim);

    const fill = new THREE.DirectionalLight(0xfff1dc, 0.14);
    fill.position.set(-14, 10, 18);
    sc.add(fill);

    const tarmacMat = new THREE.MeshStandardMaterial({
      map: makeApronTexture(false),
      roughness: 0.86,
      metalness: 0.04,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      map: makeApronTexture(true),
      color: 0x3ba6cc,
      roughness: 0.55,
      metalness: 0.1,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(650, 64), tarmacMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    floor.receiveShadow = true;
    sc.add(floor);

    M.studio = { scene: sc, skyDome, key, rim, hemi, floor, tarmacMat, waterMat };
    return M.studio;
  }

  // Safely dispose ONLY non-_shared GPU resources of temporary studio objects
  function disposeTemporary(obj) {
    if (!obj) return;
    if (obj.parent) obj.parent.remove(obj);
    obj.traverse(function (o) {
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) {
        try { o.geometry.dispose(); } catch (_) {}
      }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m || m._shared) continue;
        if (m.map && !m.map._shared && m.map.dispose) { try { m.map.dispose(); } catch (_) {} }
        if (m.dispose) { try { m.dispose(); } catch (_) {} }
      }
    });
  }

  // Compute exact visible Box3 (ignores invisible helper meshes and 0-opacity rotor blur discs)
  function visibleBounds(root) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    let count = 0;
    root.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      // Check ancestor visibility
      for (let p = o; p; p = p.parent) if (p.visible === false) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mat && mat.transparent && mat.opacity <= 0.03) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (!o.geometry.boundingBox || o.geometry.boundingBox.isEmpty()) return;
      tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      if (!isFinite(tmp.min.x) || !isFinite(tmp.max.x)) return;
      box.union(tmp);
      count++;
    });
    if (!count || box.isEmpty()) box.setFromObject(root);
    return box;
  }

  // Exact perspective 8-corner frustum solver: frames ANY box (2m bike -> 70m 747/superyacht)
  // at the requested angle with zero clipping and zero tiny-dot framing!
  function frameBoxCamera(box, azRad, elRad, fovDeg, aspect, fillFrac) {
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const fill = fillFrac || 0.84;

    // Direction from target toward camera
    const vx = Math.sin(azRad) * Math.cos(elRad);
    const vy = Math.sin(elRad);
    const vz = Math.cos(azRad) * Math.cos(elRad);
    const viewDir = new THREE.Vector3(vx, vy, vz).normalize();

    const worldUp = Math.abs(vy) > 0.96 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(worldUp, viewDir).normalize();
    const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();

    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.min.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z),
    ];

    let maxR = 0, maxU = 0, maxD = 0;
    for (let i = 0; i < 8; i++) {
      const rel = corners[i].clone().sub(center);
      maxR = Math.max(maxR, Math.abs(rel.dot(right)));
      maxU = Math.max(maxU, Math.abs(rel.dot(up)));
      maxD = Math.max(maxD, Math.abs(rel.dot(viewDir)));
    }

    const vFov = (fovDeg * Math.PI) / 180;
    const tanV = Math.tan(vFov * 0.5);
    const tanH = tanV * aspect;

    let dist = Math.max(maxU / (tanV * fill), maxR / (tanH * fill)) + maxD * 0.72;
    dist = Math.max(dist, maxD + 0.6);

    // 4-step exact perspective projection refinement so the tightest corner lands cleanly at fill
    for (let iter = 0; iter < 4; iter++) {
      let peakX = 0, peakY = 0;
      for (let i = 0; i < 8; i++) {
        const rel = corners[i].clone().sub(center);
        const px = rel.dot(right);
        const py = rel.dot(up);
        const pz = dist - rel.dot(viewDir);
        if (pz > 0.05) {
          peakX = Math.max(peakX, Math.abs(px) / (pz * tanH));
          peakY = Math.max(peakY, Math.abs(py) / (pz * tanV));
        }
      }
      const peak = Math.max(peakX, peakY);
      if (peak > 1e-4) dist = Math.max(maxD + 0.35, dist * (peak / fill));
    }

    // Slight vertical visual balance: lift target a hair for ground vehicles so tires sit near bottom third
    const targetY = center.y + size.y * 0.02;
    const camPos = [
      center.x + viewDir.x * dist,
      Math.max(box.min.y + 0.25, targetY + viewDir.y * dist),
      center.z + viewDir.z * dist,
    ];
    return {
      cam: camPos,
      target: [center.x, targetY, center.z],
      fov: fovDeg,
      near: Math.max(0.08, dist * 0.01),
      far: Math.max(1200, dist * 10),
      dist,
    };
  }

  // Build the real live 3D mesh for ANY Carvana listing item
  function buildCarvanaMesh(item) {
    let grp = null;
    if (item.kind === "boat") {
      if (CBZ.marineHulls && CBZ.marineHulls.buildable && CBZ.marineHulls.buildable(item.boatKey)) {
        grp = CBZ.marineHulls.build(item.boatKey);
      } else if (CBZ.cityBuildPlayerCarVisual) {
        grp = CBZ.cityBuildPlayerCarVisual(item.boatKey || "boat");
      }
      return grp;
    }

    if (item.kind === "armor" || (item.kind === "air" && item.unitId)) {
      if (CBZ.milModels && CBZ.milModels.build) {
        const made = CBZ.milModels.build(item.unitId, { seed: 42 });
        if (made && made.group) return made.group;
      }
      return null;
    }

    if (item.kind === "air" && item.airframeType) {
      const t = item.airframeType;
      if (t === "heli" || t === "vip") {
        const AB = CBZ.debugBuildAircraft;
        if (AB) {
          try { grp = (t === "vip" && AB.vip) ? AB.vip({ name: item.name }) : (AB.heli ? AB.heli() : null); } catch (_) { grp = null; }
        }
        if (!grp && CBZ.airframes && CBZ.airframes.build) {
          try { grp = CBZ.airframes.build("heli", { variant: t === "vip" ? "vip" : "civil" }); } catch (_) { grp = null; }
        }
        return grp;
      }
      if (CBZ.airframes && CBZ.airframes.build) {
        try { grp = CBZ.airframes.build(t); } catch (_) { grp = null; }
      }
      return grp;
    }

    // Road cars, bikes, commercial & emergency fleet (kind === "car")
    if (item.detailStyle === "tanker" || item.modelName === "Fuel Tanker") {
      if (CBZ.buildFuelTankerMesh) return CBZ.buildFuelTankerMesh();
      if (CBZ.carStyleBuilders && CBZ.carStyleBuilders.tanker) return CBZ.carStyleBuilders.tanker();
    }

    // Prefer authentic emergencyKit fleet models (with unit numbers, lightbars, police/fire/SWAT liveries)
    const EK = CBZ.emergencyKit && CBZ.emergencyKit.models;
    if (EK && item.detailStyle) {
      let em = null;
      if (item.detailStyle === "interceptor" && EK.interceptor && EK.interceptor[0]) em = EK.interceptor[0];
      else if (item.detailStyle === "pursuit" && EK.pursuit && EK.pursuit[0]) em = EK.pursuit[0];
      else if (EK[item.detailStyle]) em = EK[item.detailStyle];
      if (em && CBZ.cityBuildAmbientCarVisual) {
        grp = CBZ.cityBuildAmbientCarVisual(em);
        if (grp && em.color != null && CBZ.cityRecolorCarBody) CBZ.cityRecolorCarBody(grp, em.color);
        return grp;
      }
    }

    const econ = CBZ.cityEcon;
    const model = econ && econ.carByName ? econ.carByName(item.modelName || item.name) : null;
    if (CBZ.cityBuildAmbientCarVisual) {
      grp = CBZ.cityBuildAmbientCarVisual(model || item.modelName || item.name);
      // Apply exact catalog color (removing buildCar's random traffic tint for deterministic crisp photos)
      const keepOwnPaint = item.detailStyle === "ambulance" || item.detailStyle === "firetruck" ||
        item.detailStyle === "bearcat" || item.detailStyle === "armored" || item.detailStyle === "tanker";
      const paintColor = item.color != null ? item.color : (model && model.color);
      if (grp && !keepOwnPaint && paintColor != null && CBZ.cityRecolorCarBody) {
        CBZ.cityRecolorCarBody(grp, paintColor);
      }
      return grp;
    }
    if (CBZ.cityBuildPlayerCarVisual) {
      const style = item.detailStyle || (CBZ.cityInferCarStyle ? CBZ.cityInferCarStyle(model || item) : "tesla-3");
      return CBZ.cityBuildPlayerCarVisual(style, item.color != null ? item.color : (model && model.color), null, model);
    }
    return null;
  }

  // Preload all military unit models referenced by Carvana in one batch
  M.preloadCarvanaUnits = async function () {
    const items = (CBZ.phoneApps && CBZ.phoneApps.carvanaList) ? CBZ.phoneApps.carvanaList("all") : [];
    const ids = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].unitId && ids.indexOf(items[i].unitId) < 0) ids.push(items[i].unitId);
    }
    if (ids.length && CBZ.milModels && CBZ.milModels.load) {
      try { await CBZ.milModels.load(ids); } catch (_) {}
    }
    return ids.length;
  };

  M.getCarvanaCatalog = function () {
    if (!CBZ.phoneApps || !CBZ.phoneApps.carvanaList) return [];
    return CBZ.phoneApps.carvanaList("all").map(function (it) {
      return {
        id: it.id,
        slug: catalogSlug(it.id),
        name: it.name,
        kind: it.kind,
        tab: it.tab,
        badge: it.badge,
        price: it.price | 0,
        detailStyle: it.detailStyle || null,
        body: it.body || null,
        modelName: it.modelName || null,
        unitId: it.unitId || null,
        airframeType: it.airframeType || null,
        boatKey: it.boatKey || null,
        color: it.color != null ? it.color : null,
      };
    });
  };

  // Shoot a single Carvana vehicle on the sunlit studio stage (single shot or multi-cam split)
  M.shootVehicle = function (item, opts) {
    opts = opts || {};
    const S = ensureStudio();
    const angles = (opts.angles && opts.angles.length) ? opts.angles : ["front34"];
    const w = opts.width || 320;
    const h = opts.height || 200;
    const quality = opts.quality != null ? opts.quality : 0.84;

    const grp = buildCarvanaMesh(item);
    if (!grp) return { ok: false, error: "Could not build 3D mesh for " + item.id };

    const isBoat = item.kind === "boat";
    S.floor.material = isBoat ? S.waterMat : S.tarmacMat;

    // Wrap in a stage pivot so centering never mutates internal rig offsets
    const stage = new THREE.Group();
    stage.add(grp);
    S.scene.add(stage);

    grp.traverse(function (o) {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });

    // Compute exact bounds and ground / center cleanly
    let box = visibleBounds(stage);
    const c0 = box.getCenter(new THREE.Vector3());
    stage.position.x = -c0.x;
    stage.position.z = -c0.z;
    if (isBoat) {
      // Keep designed waterline (y=0) if hull spans y=0; otherwise rest lower third into water
      if (box.min.y >= -0.02 || box.max.y <= 0.1) {
        const s0 = box.getSize(new THREE.Vector3());
        stage.position.y = -box.min.y - s0.y * 0.14;
      } else {
        stage.position.y = 0;
      }
    } else {
      stage.position.y = -box.min.y;
    }
    box = visibleBounds(stage);
    const sz = box.getSize(new THREE.Vector3());
    const maxSpan = Math.max(sz.x, sz.y, sz.z, 2.5);

    // Dynamically fit studio floor, sky, fog & crisp shadow frustum to THIS vehicle's real scale
    const floorScale = Math.max(1, maxSpan / 45);
    S.floor.scale.setScalar(floorScale);
    S.skyDome.scale.setScalar(Math.max(1, maxSpan / 60));
    S.scene.fog.near = Math.max(120, maxSpan * 6);
    S.scene.fog.far = Math.max(600, maxSpan * 24);

    const shR = Math.max(3.5, maxSpan * 0.82);
    S.key.position.set(maxSpan * 1.4, maxSpan * 2.2, maxSpan * 1.5);
    S.key.target.position.set(0, sz.y * 0.35, 0);
    S.key.target.updateMatrixWorld();
    S.key.shadow.camera.left = -shR;
    S.key.shadow.camera.right = shR;
    S.key.shadow.camera.top = shR;
    S.key.shadow.camera.bottom = -shR;
    S.key.shadow.camera.near = Math.max(0.5, maxSpan * 0.1);
    S.key.shadow.camera.far = Math.max(80, maxSpan * 8);
    S.key.shadow.camera.updateProjectionMatrix();

    // Build camera shot list for requested angle(s)
    const fov = 34;
    const shots = angles.map(function (angName) {
      const p = ANGLE_PRESETS[angName] || ANGLE_PRESETS.front34;
      // Wide aircraft/boats look slightly better with a touch more elevation on front34
      let elDeg = p.el;
      if (angName === "front34" && (item.kind === "air" || item.kind === "boat")) elDeg = 19;
      if (angName === "front34" && (item.detailStyle === "motorcycle" || item.body === "motorcycle")) elDeg = 12;
      const framed = frameBoxCamera(box, (p.az * Math.PI) / 180, (elDeg * Math.PI) / 180, fov, w / h, item.kind === "car" || item.kind === "pro" ? 1.12 : 0.92);
      framed.label = p.label;
      framed.id = angName;
      return framed;
    });

    let res;
    if (shots.length === 1) {
      res = M.renderShot(S.scene, Object.assign({}, shots[0], { width: w, height: h, quality: quality }));
    } else {
      res = M.renderTiledMultiCam(S.scene, shots, { cellW: w, cellH: h, quality: quality, labels: true, divider: true });
    }

    S.scene.remove(stage);
    disposeTemporary(grp);

    return {
      ok: true,
      dataUrl: res.dataUrl,
      width: res.width,
      height: res.height,
      dims: [+sz.x.toFixed(2), +sz.y.toFixed(2), +sz.z.toFixed(2)],
    };
  };

  // ------------------------------------------------------------------
  //  ZILLOW LIVE-WORLD ARCHITECTURAL PHOTOGRAPHY (Homes, Hangars, Land)
  // ------------------------------------------------------------------
  M.prepareWorldForHomes = async function (dayPhase) {
    M.setRenderHold(false);
    if (CBZ.dayPhase) CBZ.dayPhase(dayPhase != null ? dayPhase : 0.28);
    M._savedWorld = {
      farCull: CBZ.CONFIG ? CBZ.CONFIG.CITY_FAR_CULL : true,
      fogNear: CBZ.scene && CBZ.scene.fog ? CBZ.scene.fog.near : null,
      fogFar: CBZ.scene && CBZ.scene.fog ? CBZ.scene.fog.far : null,
      playerPos: CBZ.player && CBZ.player.pos ? { x: CBZ.player.pos.x, y: CBZ.player.pos.y, z: CBZ.player.pos.z } : null,
    };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_FAR_CULL = false;
    await M.waitFrames(6);
    M.setRenderHold(true);

    // Clear atmospheric haze slightly so tall towers & wide hangars stay razor sharp
    if (CBZ.scene && CBZ.scene.fog) {
      CBZ.scene.fog.near = Math.max(CBZ.scene.fog.near || 300, 650);
      CBZ.scene.fog.far = Math.max(CBZ.scene.fog.far || 900, 2600);
    }

    // Hide player & dynamic traffic/peds/cops so nothing photobombs the lens
    M._hiddenActors = [];
    const hideObj = function (o) {
      if (!o || o.visible === false) return;
      M._hiddenActors.push([o, o.visible]);
      o.visible = false;
    };
    if (CBZ.player && CBZ.player.group) hideObj(CBZ.player.group);
    if (CBZ.player && CBZ.player.mesh) hideObj(CBZ.player.mesh);
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) if (cars[i] && cars[i].group) hideObj(cars[i].group);
    const peds = (CBZ.cityPeds || []).concat(CBZ.cityCops || []);
    for (let i = 0; i < peds.length; i++) if (peds[i] && peds[i].group) hideObj(peds[i].group);
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (root) {
      const crowd = root.getObjectByName("city-crowd");
      if (crowd) hideObj(crowd);
    }
    return true;
  };

  M.restoreWorldAfterHomes = function () {
    for (let i = 0; i < M._hiddenActors.length; i++) {
      try { M._hiddenActors[i][0].visible = M._hiddenActors[i][1]; } catch (_) {}
    }
    M._hiddenActors = [];
    if (M._savedWorld) {
      if (CBZ.CONFIG && M._savedWorld.farCull != null) CBZ.CONFIG.CITY_FAR_CULL = M._savedWorld.farCull;
      if (CBZ.scene && CBZ.scene.fog) {
        if (M._savedWorld.fogNear != null) CBZ.scene.fog.near = M._savedWorld.fogNear;
        if (M._savedWorld.fogFar != null) CBZ.scene.fog.far = M._savedWorld.fogFar;
      }
      if (CBZ.player && CBZ.player.pos && M._savedWorld.playerPos) {
        CBZ.player.pos.x = M._savedWorld.playerPos.x;
        CBZ.player.pos.y = M._savedWorld.playerPos.y;
        CBZ.player.pos.z = M._savedWorld.playerPos.z;
      }
      M._savedWorld = null;
    }
  };

  // What this game wants photographed, by the name each picture is filed under
  M.getZillowCatalog = function () {
    const list = CBZ.homePhoto && CBZ.homePhoto.wanted ? CBZ.homePhoto.wanted() : [], seen = Object.create(null), out = [];
    for (const w of list) {
      if (seen[w.key]) continue;
      seen[w.key] = true;
      out.push({ id: w.id, slug: w.key, name: w.address ? w.name + ", " + w.address : w.name, badge: w.badge, trade: w.trade || "",
        category: w.badge === "BIZ" ? "biz" : w.badge === "LAND" ? "land" : w.badge === "HOME" ? "homes" : "storage",
        source: w.id.startsWith("st:") ? "storage" : w.id.startsWith("spire:") ? "spire" : "zillow",
        x: w.x || 0, z: w.z || 0, propId: w.id.startsWith("st:") ? w.id.slice(3) : null });
    }
    return out;
  };

  function floorYAt(x, z) {
    try {
      if (CBZ.floorAt) {
        const y = +CBZ.floorAt(x, z, 120);
        if (isFinite(y)) return y;
      }
    } catch (_) {}
    return 0;
  }

  // Test if camera position (cx, cy, cz) has a clear unobstructed sightline to target (tx, ty, tz)
  // ignoring the target building's own footprint (ownBox).
  function sightlineClear(cx, cy, cz, tx, ty, tz, ownBox) {
    const colliders = CBZ.colliders || [];
    const platforms = CBZ.platforms || [];
    const dx = tx - cx, dy = ty - cy, dz = tz - cz;
    const isOwn = function (b) {
      const mx = (b.minX + b.maxX) * 0.5, mz = (b.minZ + b.maxZ) * 0.5;
      return mx >= ownBox.minX - 2 && mx <= ownBox.maxX + 2 && mz >= ownBox.minZ - 2 && mz <= ownBox.maxZ + 2;
    };
    const blockedBy = function (minX, maxX, minZ, maxZ, y0, y1) {
      if (cx > minX - 1.2 && cx < maxX + 1.2 && cz > minZ - 1.2 && cz < maxZ + 1.2 && cy > y0 - 0.5 && cy < y1 + 1.2) {
        return true;
      }
      let t0 = 0, t1 = 1;
      const axes = [[cx, dx, minX, maxX], [cy, dy, y0, y1], [cz, dz, minZ, maxZ]];
      for (let a = 0; a < 3; a++) {
        const o = axes[a][0], d = axes[a][1], lo = axes[a][2], hi = axes[a][3];
        if (Math.abs(d) < 1e-8) {
          if (o < lo || o > hi) return false;
          continue;
        }
        let s0 = (lo - o) / d, s1 = (hi - o) / d;
        if (s0 > s1) { const tmp = s0; s0 = s1; s1 = tmp; }
        t0 = Math.max(t0, s0);
        t1 = Math.min(t1, s1);
        if (t0 > t1) return false;
      }
      return t0 < 0.78 && t1 > 0.005;
    };
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!c || c.y1 == null || isOwn(c)) continue;
      if (blockedBy(c.minX, c.maxX, c.minZ, c.maxZ, c.y0 != null ? c.y0 : -2, c.y1)) return false;
    }
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (!p || p.top == null || p.top < 2.2 || isOwn(p)) continue;
      if (blockedBy(p.minX, p.maxX, p.minZ, p.maxZ, p.top - 0.8, p.top + 1.8)) return false;
    }
    return true;
  }

  // Find true outward street-facing normal for a lot/building
  function resolveBuildingOutwardNormal(lot, b, cx, cz) {
    const door = (b && b.door) || (lot && lot.home && lot.home.door) || null;
    if (door && door.nx != null && door.nz != null && (Math.abs(door.nx) + Math.abs(door.nz) > 0.01)) {
      const l = Math.hypot(door.nx, door.nz) || 1;
      return { nx: door.nx / l, nz: door.nz / l };
    }
    if (door && door.x != null && door.z != null) {
      const dx = door.x - cx, dz = door.z - cz;
      const l = Math.hypot(dx, dz);
      if (l > 0.5) return { nx: dx / l, nz: dz / l };
    }
    // Nearest road segment normal
    const A = CBZ.city && CBZ.city.arena;
    const roads = (A && A.roads) || [];
    let bestD2 = Infinity, bnx = 0, bnz = 1;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r) continue;
      const halfL = (r.len || 100) * 0.5;
      const px = r.vertical ? r.x : Math.max(r.x - halfL, Math.min(cx, r.x + halfL));
      const pz = r.vertical ? Math.max(r.z - halfL, Math.min(cz, r.z + halfL)) : r.z;
      const dx = px - cx, dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 4 && d2 < bestD2) {
        bestD2 = d2;
        const l = Math.sqrt(d2);
        bnx = dx / l; bnz = dz / l;
      }
    }
    if (bestD2 < 120 * 120) return { nx: bnx, nz: bnz };
    // Fallback: face toward city center (buildings.js convention)
    const ac = (A && A.center) || { x: 0, z: 0 };
    const dx = ac.x - cx, dz = ac.z - cz;
    const l = Math.hypot(dx, dz);
    if (l > 1) return { nx: dx / l, nz: dz / l };
    return { nx: 0, nz: 1 };
  }

  // Move stream & farcull focus to target coordinates so buildings, metro houses, and storage units load at full detail
  async function streamAndFocusAt(x, z, storagePropId) {
    const gy = floorYAt(x, z);
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.x = x;
      CBZ.player.pos.y = gy + 1.0;
      CBZ.player.pos.z = z;
      if (CBZ.player.vel) { CBZ.player.vel.x = 0; CBZ.player.vel.y = 0; CBZ.player.vel.z = 0; }
    }
    if (CBZ.camera && CBZ.camera.position) {
      CBZ.camera.position.set(x, gy + 12, z + 20);
    }
    if (CBZ.streamTick) {
      try { CBZ.streamTick(true); } catch (_) {}
    }
    // Let streamed houses / storage units / farcull / sun shadow frustum settle cleanly
    // (the game steps, nothing is drawn while it does: a drawn frame costs a second or more without a graphics card, and seven a home made it an hour for one city)
    M.setRenderHold(true);
    let needSteps = 4;
    if (storagePropId && CBZ.cityStorage && CBZ.cityStorage.unit) {
      const u = CBZ.cityStorage.unit(storagePropId);
      if (u && (!u.resolved || !u.built)) needSteps = 22;
    }
    // Step smoothly; if storage needs ~2s of readyT, run synthetic ticks if possible or short frames
    const from0 = Date.now(); await M.waitFrames(Math.min(needSteps, 8)); while (Date.now() - from0 < 900) await M.waitFrames(2);
    if (storagePropId && CBZ.cityStorage && CBZ.cityStorage.unit) {
      const u = CBZ.cityStorage.unit(storagePropId);
      if (u && (!u.resolved || !u.built)) {
        const deadline = Date.now() + 2800;
        while (Date.now() < deadline && (!u.resolved || !u.built)) {
          await M.waitFrames(4);
        }
      }
    }
    if (CBZ.streamTick) {
      try { CBZ.streamTick(true); } catch (_) {}
    }
    M.setRenderHold(false); await M.waitFrames(2); M.setRenderHold(true);      // one drawn: what fades, sorts and files itself in the draw does so
    await M.waitFrames(14);      // (a near form fades in over half a second of the game's time once it stands)

    // Re-hide any newly streamed cars/peds that spawned nearby
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      if (cars[i] && cars[i].group && cars[i].group.visible) {
        M._hiddenActors.push([cars[i].group, true]);
        cars[i].group.visible = false;
      }
    }
    const peds = (CBZ.cityPeds || []).concat(CBZ.cityCops || []);
    for (let i = 0; i < peds.length; i++) {
      if (peds[i] && peds[i].group && peds[i].group.visible) {
        M._hiddenActors.push([peds[i].group, true]);
        peds[i].group.visible = false;
      }
    }
  }

  // the lot behind a listing's id ("zl:<registry id>")
  function lotOf(id) {
    const Z = CBZ.cityZillow; if (!Z || !id.startsWith("zl:")) return null;
    const rec = (Z.listings() || []).find(function (r) { return "zl:" + r.id === id; });
    return rec ? rec.lot : null;
  }

  // Shoot a single Zillow listing (house, tower, storefront, land parcel, garage, hangar, Spire deck)
  M.shootHome = async function (meta, opts) {
    opts = opts || {};
    const angles = (opts.angles && opts.angles.length) ? opts.angles : ["front34"];
    const w = opts.width || 320;
    const h = opts.height || 200;
    const quality = opts.quality != null ? opts.quality : 0.84;

    const lotNow = lotOf(meta.id);
    let cx = meta.x;
    let cz = meta.z;
    // (he stands out in the street: in the middle of the lot he is in the hall, and the front door opens for him)
    const from = lotNow && meta.badge !== "LAND" && CBZ.homePhoto ? CBZ.homePhoto.view(lotNow, w / h) : null, back = from ? Math.min(45, from.dist) / from.dist : 0;
    await streamAndFocusAt(from ? from.box.x + (from.cam[0] - from.box.x) * back : cx, from ? from.box.z + (from.cam[2] - from.box.z) * back : cz, meta.source === "storage" ? meta.propId : null);

    // Re-read coordinates after streaming/resolution (storage units & metro houses resolve exact sites!)
    let bw = 20, bd = 20, bh = 10, gy = floorYAt(cx, cz);
    let nx = 0, nz = 1;
    let isLand = meta.badge === "LAND";
    let isHangar = meta.badge === "HANGAR";
    let isSpireDeck = meta.source === "spire";
    let targetY = gy + 4;

    if (isSpireDeck && CBZ.cityMegaTower) {
      const mt = CBZ.cityMegaTower();
      if (mt && mt.hangar) {
        cx = mt.hangar.x || cx;
        cz = mt.hangar.z || cz;
        gy = mt.hangar.y != null ? mt.hangar.y : floorYAt(cx, cz);
        bw = 36; bd = 36; bh = 14;
        targetY = gy + 4.5;
        // Look back toward The Spire deck from slightly outside the apron
        const lot = mt.lot;
        if (lot) {
          const dx = cx - (lot.cx || 0), dz = cz - (lot.cz || 0);
          const l = Math.hypot(dx, dz);
          if (l > 1) { nx = dx / l; nz = dz / l; }
        }
      }
    } else if (meta.source === "storage" && CBZ.cityStorage) {
      const U = CBZ.cityStorage.unit ? CBZ.cityStorage.unit(meta.propId) : null;
      if (U) {
        if (U.hangarPlace) {
          const hp = U.hangarPlace;
          cx = hp.cx; cz = hp.cz;
          gy = floorYAt(cx, cz);
          bw = (hp.hw || 16) * 2;
          bd = (hp.hd || 16) * 2;
          bh = Math.max(10, Math.min(24, bw * 0.34));
          nx = -(hp.ix || 0); nz = -(hp.iz || -1);
          const nl = Math.hypot(nx, nz) || 1;
          nx /= nl; nz /= nl;
          targetY = gy + bh * 0.42;
        } else if (U.F && U.d) {
          const centerW = U.F.w(0, U.d.D * 0.5);
          const outW = U.F.w(0, -1);
          const orgW = U.F.w(0, 0);
          cx = centerW.x; cz = centerW.z;
          gy = floorYAt(cx, cz);
          bw = U.d.W || 16;
          bd = U.d.D || 10;
          bh = U.d.H || 4;
          nx = outW.x - orgW.x; nz = outW.z - orgW.z;
          const nl = Math.hypot(nx, nz) || 1;
          nx /= nl; nz /= nl;
          targetY = gy + bh * 0.48;
        } else if (U.sign) {
          cx = U.cx != null ? U.cx : U.sign.x;
          cz = U.cz != null ? U.cz : U.sign.z;
          gy = floorYAt(cx, cz);
          nx = Math.sin(U.sign.yaw || 0);
          nz = Math.cos(U.sign.yaw || 0);
          bw = 26; bd = 26; bh = 9;
          targetY = gy + bh * 0.45;
        }
      }
    } else if (lotNow) {
      const lot = lotNow;
      const b = lot.building || {};
      cx = b.ox != null ? b.ox : (lot.cx != null ? lot.cx : cx);
      cz = b.oz != null ? b.oz : (lot.cz != null ? lot.cz : cz);
      gy = floorYAt(cx, cz);
      bw = b.w || lot.w || 20;
      bd = b.d || lot.d || 20;
      bh = b.h || (isLand ? 2 : Math.max(4.5, (b.storeys || 2) * 3.6));
      if (!isLand && b.group) {
        try {
          const gb = new THREE.Box3().setFromObject(b.group);
          if (!gb.isEmpty() && isFinite(gb.max.y) && gb.max.y - gy > bh && gb.max.y - gy < 400) {
            bh = gb.max.y - gy;
          }
        } catch (_) {}
      }
      const n = resolveBuildingOutwardNormal(lot, b, cx, cz);
      nx = n.nx; nz = n.nz;
      targetY = isLand ? gy + 1.2 : gy + bh * 0.44;
    }

    // Center sun shadow frustum right on this property for crisp architectural shadows
    if (CBZ.sun && CBZ.sun.target) {
      const dx = CBZ.sun.position.x - CBZ.sun.target.position.x;
      const dy = CBZ.sun.position.y - CBZ.sun.target.position.y;
      const dz = CBZ.sun.position.z - CBZ.sun.target.position.z;
      CBZ.sun.target.position.set(cx, gy, cz);
      CBZ.sun.position.set(cx + dx, gy + dy, cz + dz);
      CBZ.sun.target.updateMatrixWorld();
    }

    const baseAz = Math.atan2(nx, nz); // azimuth of outward street normal
    const fov = isLand ? 44 : 42;
    const aspect = w / h;
    const tanV = Math.tan((fov * Math.PI) / 360);
    const tanH = tanV * aspect;

    // Analytical framing distance sized to full building facade + height (or parcel extent for land)
    const spanHoriz = Math.hypot(bw, bd) * 0.62;
    const halfH = isLand ? Math.max(bw, bd) * 0.30 : bh * 0.56;
    const baseDist = isLand
      ? Math.max(bw, bd) * 0.92 + 12
      : Math.max(halfH / (tanV * 0.78), spanHoriz / (tanH * 0.80)) + Math.max(bw, bd) * 0.42;

    const ownBox = {
      minX: cx - bw * 0.58, maxX: cx + bw * 0.58,
      minZ: cz - bd * 0.58, maxZ: cz + bd * 0.58,
    };

    const shots = angles.map(function (angName) {
      const preset = ANGLE_PRESETS[angName] || ANGLE_PRESETS.front34;
      // Offset angle relative to the building's true outward street normal
      const relDeg = angName === "front34" ? 24 : preset.az;
      const prefEl = isLand
        ? (angName === "top" ? 76 : 13)      // (land with its horizon: from higher up it was a square of grass)
        : isHangar
          ? (angName === "top" ? 74 : 16)
          : (angName === "top" ? 74 : (bh > 32 ? 12 : bh < 9 ? 18 : 15));

      // Search clean unobstructed street-corridor angles FIRST, then gently climb elevation
      const azTrials = (angName === "front34")
        ? [relDeg, -relDeg, 0, 40, -40, 56, -56]
        : [relDeg, relDeg + 15, relDeg - 15];
      const distScales = [1.0, 0.82, 1.18];
      let chosen = null;

      /* homephoto.js knows where a house is photographed from: he goes round
         the places it names, best first, until nothing stands in the way. */
      if (!isLand && !isSpireDeck && lotNow && angName === "front34" && CBZ.homePhoto) {
        for (const stand of CBZ.homePhoto.stands(lotNow, w / h)) {
          const V = stand();
          if (V.cam[1] < floorYAt(V.cam[0], V.cam[2]) + 1.2) continue;
          const c = V.cam, l = V.look;
          // the middle and both ends of the front: a tree across half a house is not a clear view
          const rx = (c[2] - l[2]) / V.dist, rz = -(c[0] - l[0]) / V.dist, half = Math.min(V.box.w, V.box.d) * 0.36;
          if (![0, -half, half].every(function (o) { return sightlineClear(c[0], c[1], c[2], l[0] + rx * o, l[1], l[2] + rz * o, ownBox); })) continue;
          return { id: angName, label: preset.label, cam: c, target: l, fov: V.fov, near: 0.3, far: Math.max(2500, V.dist * 6) };
        }
      }

      if (!isLand && !isSpireDeck && angName !== "top") {
        outer:
        for (let el = prefEl; el <= 58; el += 9) {
          const elRad = (el * Math.PI) / 180;
          for (let di = 0; di < distScales.length; di++) {
            const dist = Math.max(10, baseDist * distScales[di]);
            for (let ai = 0; ai < azTrials.length; ai++) {
              const az = baseAz + (azTrials[ai] * Math.PI) / 180;
              const px = cx + Math.sin(az) * Math.cos(elRad) * dist;
              const py = Math.max(gy + 2.2, targetY + Math.sin(elRad) * dist);
              const pz = cz + Math.cos(az) * Math.cos(elRad) * dist;
              if (sightlineClear(px, py, pz, cx, targetY, cz, ownBox)) {
                chosen = { cam: [px, py, pz], target: [cx, targetY, cz], dist };
                break outer;
              }
            }
          }
        }
      }

      if (!chosen) {
        const az = baseAz + (relDeg * Math.PI) / 180;
        const elRad = (prefEl * Math.PI) / 180;
        const dist = Math.max(12, baseDist);
        const px = cx + Math.sin(az) * Math.cos(elRad) * dist;
        const py = Math.max(gy + 2.4, targetY + Math.sin(elRad) * dist);
        const pz = cz + Math.cos(az) * Math.cos(elRad) * dist;
        chosen = { cam: [px, py, pz], target: [cx, targetY, cz], dist };
      }

      return {
        id: angName,
        label: preset.label,
        cam: chosen.cam,
        target: chosen.target,
        fov: fov,
        near: 0.3,
        far: Math.max(2500, chosen.dist * 6),
      };
    });

    const shoot = function () {
      return shots.length === 1 ? M.renderShot(CBZ.scene, Object.assign({}, shots[0], { width: w, height: h, quality: quality }))
        : M.renderTiledMultiCam(CBZ.scene, shots, { cellW: w, cellH: h, quality: quality, labels: true, divider: true });
    };
    // near and far forms hand over by distance from the eye (core/sight.js): for the picture the eye is half way to the house, so neither its windows nor the tree beside the lens is half of each
    const eye = CBZ.sightU && CBZ.sightU.cbzSightEye && CBZ.sightU.cbzSightEye.value, was = eye && eye.clone(); if (eye) eye.set((cx + shots[0].cam[0]) / 2, gy + 2, (cz + shots[0].cam[2]) / 2);
    const res = lotNow && CBZ.homePhoto ? CBZ.homePhoto.still(lotNow, shoot) : shoot();      // (its doors shut, nobody on the step)
    if (eye) eye.copy(was);

    return {
      ok: true,
      dataUrl: res.dataUrl,
      width: res.width,
      height: res.height,
      pos: [Math.round(cx), Math.round(gy), Math.round(cz)],
      dims: [Math.round(bw), Math.round(bh), Math.round(bd)],
    };
  };

  // ------------------------------------------------------------------
  //  ARBITRARY MULTI-CAMERA SPEC RUNNER (--target spec --spec file.json)
  // ------------------------------------------------------------------
  M.shootSpecBatch = async function (specObj) {
    const shots = specObj.shots || [];
    const results = [];
    if (specObj.dayPhase != null && CBZ.dayPhase) {
      M.setRenderHold(false);
      CBZ.dayPhase(specObj.dayPhase);
      await M.waitFrames(4);
      M.setRenderHold(true);
    }
    if (specObj.tiled) {
      // Focus on centroid of all targets
      let sx = 0, sz = 0;
      for (let i = 0; i < shots.length; i++) {
        sx += shots[i].target[0]; sz += shots[i].target[2];
      }
      if (shots.length) await streamAndFocusAt(sx / shots.length, sz / shots.length, null);
      const res = M.renderTiledMultiCam(CBZ.scene, shots, {
        cols: specObj.cols,
        rows: specObj.rows,
        cellW: specObj.cellW || 320,
        cellH: specObj.cellH || 200,
        format: specObj.format || "png",
        quality: specObj.quality != null ? specObj.quality : 0.9,
        labels: specObj.labels !== false,
        divider: specObj.divider !== false,
        forceTile: true,
      });
      return { tiled: true, dataUrl: res.dataUrl, width: res.width, height: res.height, count: shots.length };
    }
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      if (sh.dayPhase != null && CBZ.dayPhase) {
        M.setRenderHold(false);
        CBZ.dayPhase(sh.dayPhase);
        await M.waitFrames(3);
        M.setRenderHold(true);
      }
      if (sh.stream !== false && sh.target) {
        await streamAndFocusAt(sh.target[0], sh.target[2], null);
      }
      const r = M.renderShot(CBZ.scene, {
        cam: sh.cam,
        target: sh.target,
        fov: sh.fov || specObj.fov || 45,
        up: sh.up,
        near: sh.near || 0.2,
        far: sh.far || 3500,
        width: sh.width || specObj.cellW || 320,
        height: sh.height || specObj.cellH || 200,
        format: sh.format || specObj.format || "jpeg",
        quality: sh.quality != null ? sh.quality : (specObj.quality != null ? specObj.quality : 0.84),
      });
      results.push({ id: sh.id || ("shot-" + i), slug: catalogSlug(sh.id || ("shot-" + i)), dataUrl: r.dataUrl, width: r.width, height: r.height });
    }
    return { tiled: false, shots: results };
  };

  // ------------------------------------------------------------------
  //  IN-BROWSER CONTACT SHEET COMPOSER (Zero external image deps!)
  // ------------------------------------------------------------------
  M.buildContactSheet = async function (title, entries, opts) {
    opts = opts || {};
    const n = entries.length;
    if (!n) return null;
    const cols = opts.cols || (n <= 4 ? n : n <= 16 ? 4 : n <= 42 ? 6 : 8);
    const rows = Math.ceil(n / cols);
    const pad = 10;
    const labelH = 34;
    const headerH = 44;
    let cellW = opts.cellW || (cols >= 8 ? 200 : 240);
    let cellH = opts.cellH || Math.round(cellW * (opts.aspect || (200 / 320)));
    // Guard max canvas bounds so PNG encode never OOMs
    const maxW = 2200, maxH = 3600;
    if (cols * (cellW + pad) + pad > maxW) {
      cellW = Math.floor((maxW - pad) / cols - pad);
      cellH = Math.round(cellW * (opts.aspect || (200 / 320)));
    }
    if (headerH + rows * (cellH + labelH + pad) + pad > maxH) {
      const avail = Math.floor((maxH - headerH - pad) / rows - labelH - pad);
      if (avail >= 70) {
        cellH = avail;
        cellW = Math.round(cellH / (opts.aspect || (200 / 320)));
      }
    }

    const totalW = cols * (cellW + pad) + pad;
    const totalH = headerH + rows * (cellH + labelH + pad) + pad;
    const c = document.createElement("canvas");
    c.width = totalW;
    c.height = totalH;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#0d1117";
    ctx.fillRect(0, 0, totalW, totalH);
    ctx.fillStyle = "#161d29";
    ctx.fillRect(0, 0, totalW, headerH);
    ctx.fillStyle = "#eef4fb";
    ctx.font = "700 18px -apple-system,Segoe UI,Roboto,sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(title, pad + 4, headerH * 0.5);

    const loadImg = function (src) {
      return new Promise(function (resolve) {
        const im = new Image();
        im.onload = function () { resolve(im); };
        im.onerror = function () { resolve(null); };
        im.src = src;
      });
    };

    for (let i = 0; i < n; i++) {
      const e = entries[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = pad + col * (cellW + pad);
      const y = headerH + pad + row * (cellH + labelH + pad);

      ctx.fillStyle = "#151c27";
      ctx.fillRect(x, y, cellW, cellH + labelH);
      const im = await loadImg(e.dataUrl || e.url);
      if (im) {
        const srcA = im.width / Math.max(1, im.height);
        const dstA = cellW / cellH;
        let sx = 0, sy = 0, sw = im.width, sh = im.height;
        if (srcA > dstA) { sw = im.height * dstA; sx = (im.width - sw) * 0.5; }
        else { sh = im.width / dstA; sy = (im.height - sh) * 0.5; }
        ctx.drawImage(im, sx, sy, sw, sh, x, y, cellW, cellH);
      }
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH + labelH - 1);

      ctx.fillStyle = "#eaf0f8";
      ctx.font = "700 12px -apple-system,Segoe UI,Roboto,sans-serif";
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillText(String(e.name || e.id || "").slice(0, 26), x + 6, y + cellH + 5);
      ctx.fillStyle = "#8a98ab";
      ctx.font = "500 10px monospace";
      ctx.fillText(String(e.sub || e.badge || e.id || "").slice(0, 30), x + 6, y + cellH + 19);
    }

    return { dataUrl: c.toDataURL("image/png"), width: totalW, height: totalH };
  };

  window.__multicam = M;
  return "ready";
})();`;

// ---------- File & Manifest Helpers ----------
async function saveDataUrl(dataUrl, filePath) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const comma = dataUrl.indexOf(",");
  const buf = Buffer.from(dataUrl.slice(comma + 1), "base64");
  await fsp.writeFile(filePath, buf);
  return buf.length;
}

function relFromRoot(absPath) {
  const rel = path.relative(ROOT, absPath).split(path.sep).join("/");
  if (!rel.startsWith("..")) return rel;
  const p = absPath.split(path.sep).join("/"), i = p.lastIndexOf("/assets/");      // another checkout's catalogue: the page asks for assets/.. there too
  return i >= 0 ? p.slice(i + 1) : p;
}

async function loadExistingManifest(manifestPath) {
  try {
    const raw = await fsp.readFile(manifestPath, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed;
  } catch (_) {}
  return {};
}

// ---------- Boot Gang City ONCE ----------
async function bootCityOnce(baseUrl, frontier) {
  const tryModes = GPU_MODE === "swiftshader"
    ? [true]
    : GPU_MODE === "hw"
      ? [false]
      : (process.platform === "darwin" ? [false, true] : [true, false]);

  let lastErr = null;
  for (const useSwiftShader of tryModes) {
    let ch = null;
    try {
      log(`launching headless Chrome (${useSwiftShader ? "SwiftShader" : "hardware GPU"})`);
      ch = await launchChrome(useSwiftShader);
      const sep = baseUrl.includes("?") ? "&" : "?";
      const url = baseUrl + sep + "mode=city&seed=" + encodeURIComponent(SEED) + (frontier ? "&frontier=1" : "");
      log(`navigating to ${url}`);
      await ch.send("Page.navigate", { url }, ch.sessionId);

      // Wait for ALL game scripts (CBZ.bootComplete guarantees fueltanker, yachts, airframes, phone_apps are loaded)
      const deadline = Date.now() + BOOT_TIMEOUT_S * 1000;
      let scriptsReady = false;
      while (Date.now() < deadline && !scriptsReady) {
        try {
          scriptsReady = await ch.evaluate("!!(window.CBZ && CBZ.bootComplete && window.THREE && CBZ.renderer && CBZ.game && CBZ.startRun && document.readyState === 'complete')");
        } catch (_) {}
        if (!scriptsReady) await sleep(300);
      }
      if (!scriptsReady) throw new Error("Gang City scripts or WebGL renderer did not initialize in time");

      // Check WebGL context health
      const glInfo = await ch.evaluate(`(() => {
        try {
          const gl = CBZ.renderer && CBZ.renderer.getContext && CBZ.renderer.getContext();
          if (!gl) return { ok: false };
          const ext = gl.getExtension("WEBGL_debug_renderer_info");
          return {
            ok: true,
            renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          };
        } catch (e) { return { ok: false, err: String(e) }; }
      })()`);
      if (!glInfo || !glInfo.ok) throw new Error("WebGL context unavailable");
      log(`WebGL active: ${glInfo.renderer || "unknown"}`);

      // Start Gang City world ONCE (for homes, all, or spec targets)
      const needCityWorld = TARGET === "homes" || TARGET === "all" || TARGET === "spec";
      if (needCityWorld) {
        log("starting Gang City run (single boot)...");
        const bootErr = await ch.evaluate(`(() => {
          if (CBZ.game && CBZ.game.state === "playing") return null;
          try {
            if (typeof CBZ.startRun === "function") { CBZ.startRun(); return null; }
            const btn = document.getElementById("playBtn");
            if (btn) { btn.click(); return null; }
            return "no startRun or playBtn";
          } catch (e) { return String(e && e.stack || e).slice(0, 400); }
        })()`, 180000);
        if (bootErr) throw new Error("startRun failed: " + bootErr);
        let playing = false;
        while (Date.now() < deadline && !playing) {
          playing = await ch.evaluate("!!(CBZ.game && CBZ.game.state === 'playing' && CBZ.city && CBZ.city.arena && CBZ.city.arena.lots && CBZ.phoneApps)").catch(() => false);
          if (!playing) await sleep(350);
        }
        if (!playing) throw new Error("Gang City never reached playing state");
        // Set clean daylight and let initial glass/batch/stream settle
        await ch.evaluate(`(() => { if (CBZ.dayPhase) CBZ.dayPhase(${DAY_PHASE}); return true; })()`);
        await sleep(1200);
      } else {
        // vehicles-only mode: scripts are already bootComplete, set daylight
        const apiReady = await ch.evaluate("!!(CBZ.phoneApps && CBZ.phoneApps.carvanaList && CBZ.cityEcon && CBZ.cityBuildPlayerCarVisual)").catch(() => false);
        if (!apiReady) throw new Error("Carvana / vehicle visual builders did not become ready");
        await ch.evaluate(`(() => { if (CBZ.dayPhase) CBZ.dayPhase(${DAY_PHASE}); return true; })()`);
      }

      // Install in-page multi-camera studio harness
      const installed = await ch.evaluate(IN_PAGE_STUDIO);
      if (installed !== "ready") throw new Error("Failed to install in-page multi-camera rig");
      await ch.evaluate("__multicam.setRenderHold(true); true");
      log("single-boot multi-camera rig ready");
      return ch;
    } catch (err) {
      lastErr = err;
      log(`boot attempt failed (${useSwiftShader ? "SwiftShader" : "hardware GPU"}): ${err.message}`);
      try { ch && ch.close(); } catch (_) {}
    }
  }
  throw lastErr || new Error("Unable to boot headless Chrome");
}

// ---------- Main Orchestration ----------
let server = null;
let chrome = null;

function cleanup() {
  try { chrome && chrome.close(); } catch (_) {}
  try { server && server.close(); } catch (_) {}
}

export async function main() {
  process.on("SIGINT", () => { cleanup(); process.exit(130); });
  process.on("SIGTERM", () => { cleanup(); process.exit(143); });
  try {
  let baseUrl = EXTERNAL_URL;
  if (!baseUrl) {
    server = await startStaticServer(ROOT);
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}/index.html`;
    log(`static server listening on ${baseUrl}`);
  }

  await fsp.mkdir(OUT_DIR, { recursive: true });
  const manifestPath = path.join(OUT_DIR, "manifest.json");
  const prevManifest = await loadExistingManifest(manifestPath);
  const manifest = {
    generatedAt: new Date().toISOString(),
    seed: Number(SEED) || SEED,
    size: `${SIZE.w}x${SIZE.h}`,
    angles: ANGLES,
    cars: Object.assign({}, prevManifest.cars || {}),
    carFallbacks: Object.assign({}, prevManifest.carFallbacks || {}),
    homes: Object.assign({}, prevManifest.homes || {}),
    homeFallbacks: Object.assign({}, prevManifest.homeFallbacks || {}),
    spec: Object.assign({}, prevManifest.spec || {}),
  };

  chrome = await bootCityOnce(baseUrl, TARGET === "homes" && GAMES[0] === "frontier");

  const summary = { cars: 0, homes: 0, spec: 0, sheets: [], bytes: 0 };

  // ==================================================================
  //  TARGET: VEHICLES (Carvana Catalog)
  // ==================================================================
  if (TARGET === "vehicles" || TARGET === "all") {
    const carsDir = path.join(OUT_DIR, "cars");
    await fsp.mkdir(carsDir, { recursive: true });
    log("preloading military & aircraft unit models...");
    const nPreloaded = await chrome.evaluate("__multicam.preloadCarvanaUnits()", 120000);
    log(`preloaded ${nPreloaded} unit model scripts`);

    let catalog = await chrome.evaluate("__multicam.getCarvanaCatalog()");
    if (ONLY_FILTER) {
      catalog = catalog.filter((it) =>
        ONLY_FILTER.split("|").some((f) => it.id.toLowerCase().includes(f) || String(it.slug || "").includes(f) || f === "trade:" + it.trade || it.name.toLowerCase().includes(f))
      );
    }
    if (LIMIT > 0) catalog = catalog.slice(0, LIMIT);

    log(`shooting ${catalog.length} Carvana vehicles (${SIZE.w}x${SIZE.h}, angles=${ANGLES.join(",")})...`);
    const sheetEntries = [];
    const fallbackBufs = Object.create(null); // fallbackKey -> { file, dataUrl }

    for (let i = 0; i < catalog.length; i++) {
      const it = catalog[i];
      const r = await chrome.evaluate(
        `__multicam.shootVehicle(${JSON.stringify(it)}, ${JSON.stringify({
          angles: ANGLES,
          width: SIZE.w,
          height: SIZE.h,
          quality: QUALITY,
        })})`,
        90000
      );
      if (!r || !r.ok || !r.dataUrl) {
        log(`  WARN skip vehicle ${it.id}: ${r && r.error || "no output"}`);
        continue;
      }
      const filePath = path.join(carsDir, `${it.slug}.jpg`);
      const bytes = await saveDataUrl(r.dataUrl, filePath);
      const rel = relFromRoot(filePath);
      manifest.cars[it.id] = rel;
      summary.cars++;
      summary.bytes += bytes;

      // Record style/kind/tab fallbacks (first representative per bucket)
      const fbKeys = [
        it.detailStyle,
        it.body,
        it.kind,
        it.tab,
        it.badge && it.badge.toLowerCase(),
      ].filter(Boolean);
      for (const k of fbKeys) {
        if (!manifest.carFallbacks[k]) manifest.carFallbacks[k] = rel;
      }
      for (const catKey of [it.kind, it.tab].filter(Boolean)) {
        const fbName = catalogSlug("fallback-" + catKey);
        if (!fallbackBufs[fbName]) fallbackBufs[fbName] = r.dataUrl;
      }

      if (WANT_SHEET) {
        sheetEntries.push({ id: it.id, name: it.name, sub: `${it.badge} · $${it.price.toLocaleString()}`, url: "/" + rel });
      }
      if ((i + 1) % 10 === 0 || i + 1 === catalog.length) {
        log(`  vehicles ${i + 1}/${catalog.length} (${it.name}, ${(bytes / 1024).toFixed(1)} KB, dims=${r.dims.join("x")}m)`);
      }
    }

    // Write physical fallback JPEGs so phone_apps.js photoFallback always resolves without manifest fetch
    for (const [fbName, dataUrl] of Object.entries(fallbackBufs)) {
      const fbPath = path.join(carsDir, `${fbName}.jpg`);
      await saveDataUrl(dataUrl, fbPath);
      manifest.carFallbacks[fbName] = relFromRoot(fbPath);
    }

    if (WANT_SHEET && sheetEntries.length) {
      log(`composing contact-sheet-cars.png (${sheetEntries.length} tiles)...`);
      const sh = await chrome.evaluate(
        `__multicam.buildContactSheet(${JSON.stringify(`Carvana Catalog (${sheetEntries.length} vehicles · seed ${SEED})`)}, ${JSON.stringify(sheetEntries)}, ${JSON.stringify({ aspect: SIZE.h / SIZE.w })})`,
        120000
      );
      if (sh && sh.dataUrl) {
        const sheetPath = path.join(OUT_DIR, "contact-sheet-cars.png");
        await saveDataUrl(sh.dataUrl, sheetPath);
        summary.sheets.push(relFromRoot(sheetPath));
        log(`wrote ${relFromRoot(sheetPath)} (${sh.width}x${sh.height})`);
      }
    }
  }

  // ==================================================================
  //  TARGET: HOMES (Zillow Catalog — Live World Photography)
  // ==================================================================
  if (TARGET === "homes" || TARGET === "all") {
    const homesDir = path.join(OUT_DIR, "homes");
    await fsp.mkdir(homesDir, { recursive: true });
    for (let gi = 0; gi < GAMES.length; gi++) {
    const game = GAMES[gi];
    if (gi) { chrome.close(); chrome = await bootCityOnce(baseUrl, game === "frontier"); }
    await chrome.evaluate(`__multicam.prepareWorldForHomes(${DAY_PHASE})`);

    let catalog = await chrome.evaluate("__multicam.getZillowCatalog()");
    if (ONLY_FILTER) {
      catalog = catalog.filter((it) =>
        ONLY_FILTER.split("|").some((f) => it.id.toLowerCase().includes(f) || String(it.slug || "").includes(f) || f === "trade:" + it.trade || it.name.toLowerCase().includes(f))
      );
    }
    if (LIMIT > 0) catalog = catalog.slice(0, LIMIT);

    log(`${game}: shooting ${catalog.length} properties (${HOME_SIZE.w}x${HOME_SIZE.h}, angles=${ANGLES.join(",")})...`);
    const sheetEntries = [];
    const fallbackBufs = Object.create(null);
    // a full run is the whole truth about this game: its earlier entries are not carried over
    if (!ONLY_FILTER && !LIMIT && catalog.length) {
      const other = PREFIX[game === "city" ? "frontier" : "city"];
      manifest.homes = Object.fromEntries(Object.entries(manifest.homes).filter(([k]) => k.startsWith(other)));
    }

    try {
      for (let i = 0; i < catalog.length; i++) {
        const it = catalog[i];
        const r = await chrome.evaluate(
          `__multicam.shootHome(${JSON.stringify(it)}, ${JSON.stringify({
            angles: ANGLES,
            width: HOME_SIZE.w,
            height: HOME_SIZE.h,
            quality: QUALITY,
          })})`,
          90000
        );
        if (!r || !r.ok || !r.dataUrl) {
          log(`  WARN skip home ${it.id}: ${r && r.error || "no output"}`);
          continue;
        }
        const filePath = path.join(homesDir, `${it.slug}.jpg`);
        const bytes = await saveDataUrl(r.dataUrl, filePath);
        const rel = relFromRoot(filePath);
        manifest.homes[it.slug] = rel;
        summary.homes++;
        summary.bytes += bytes;

        const fbKeys = [it.badge, it.category, it.source].filter(Boolean);
        for (const k of fbKeys) {
          if (!manifest.homeFallbacks[k]) manifest.homeFallbacks[k] = rel;
        }
        const badgeFb = catalogSlug("fallback-" + (it.badge || it.category || "home"));
        if (!fallbackBufs[badgeFb]) fallbackBufs[badgeFb] = r.dataUrl;
        const catFb = catalogSlug("fallback-" + (it.category || "home"));
        if (!fallbackBufs[catFb]) fallbackBufs[catFb] = r.dataUrl;

        if (WANT_SHEET) {
          sheetEntries.push({ id: it.slug, name: it.name, sub: it.badge, url: "/" + rel });
        }
        if ((i + 1) % 10 === 0 || i + 1 === catalog.length) {
          log(`  homes ${i + 1}/${catalog.length} (${it.name}, ${(bytes / 1024).toFixed(1)} KB)`);
        }
      }
    } finally {
      await chrome.evaluate("__multicam.restoreWorldAfterHomes(); true").catch(() => {});
    }

    // Write physical fallback JPEGs (fallback-home.jpg, fallback-biz.jpg, fallback-land.jpg, fallback-hangar.jpg, etc.), Gang City's
    if (game === "city") for (const [fbName, dataUrl] of Object.entries(fallbackBufs)) {
      const fbPath = path.join(homesDir, `${fbName}.jpg`);
      await saveDataUrl(dataUrl, fbPath);
      manifest.homeFallbacks[fbName] = relFromRoot(fbPath);
    }

    // Save manifest before optional contact sheet composition so catalog paths are always persisted
    await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

    if (WANT_SHEET && sheetEntries.length) {
      log(`composing contact-sheet-homes-${game}.png (${sheetEntries.length} tiles)...`);
      const sh = await chrome.evaluate(
        `__multicam.buildContactSheet(${JSON.stringify(`Homes, ${game} (${sheetEntries.length} properties · seed ${SEED})`)}, ${JSON.stringify(sheetEntries)}, ${JSON.stringify({ aspect: HOME_SIZE.h / HOME_SIZE.w })})`,
        240000
      );
      if (sh && sh.dataUrl) {
        const sheetPath = path.join(OUT_DIR, `contact-sheet-homes-${game}.png`);
        await saveDataUrl(sh.dataUrl, sheetPath);
        summary.sheets.push(relFromRoot(sheetPath));
        log(`wrote ${relFromRoot(sheetPath)} (${sh.width}x${sh.height})`);
      }
    }
    }
    const listed = new Set(Object.values(manifest.homes).map((f) => path.basename(f)));
    const stale = (await fsp.readdir(homesDir)).filter((f) => f.endsWith(".jpg") && !f.startsWith("fallback-") && !listed.has(f));
    if (stale.length) log(`${stale.length} pictures in ${relFromRoot(homesDir)} are of nothing listed any more: ${stale.slice(0, 4).join(", ")}${stale.length > 4 ? ", ..." : ""}`);
  }

  // ==================================================================
  //  TARGET: SPEC (Arbitrary Reusable Multi-Camera Batch Spec)
  // ==================================================================
  if (TARGET === "spec") {
    if (!SPEC_PATH) throw new Error("--target spec requires --spec path/to/cameras.json");
    const absSpec = path.isAbsolute(SPEC_PATH) ? SPEC_PATH : path.resolve(process.cwd(), SPEC_PATH);
    const raw = JSON.parse(await fsp.readFile(absSpec, "utf8"));
    const specObj = Array.isArray(raw)
      ? { shots: raw, tiled: false, cellW: SIZE.w, cellH: SIZE.h, quality: QUALITY, dayPhase: DAY_PHASE }
      : Object.assign({ cellW: SIZE.w, cellH: SIZE.h, quality: QUALITY, dayPhase: DAY_PHASE }, raw);
    if (specObj.size && !raw.cellW) {
      const sz = parseSize(specObj.size, SIZE.w, SIZE.h);
      specObj.cellW = sz.w;
      specObj.cellH = sz.h;
    }

    const specDir = path.join(OUT_DIR, "spec");
    await fsp.mkdir(specDir, { recursive: true });
    if (specObj.hideActors) await chrome.evaluate(`__multicam.prepareWorldForHomes(${specObj.dayPhase})`);

    log(`running multi-camera spec (${specObj.shots.length} camera(s), tiled=${!!specObj.tiled})...`);
    const out = await chrome.evaluate(`__multicam.shootSpecBatch(${JSON.stringify(specObj)})`, 180000);
    if (specObj.hideActors) await chrome.evaluate("__multicam.restoreWorldAfterHomes(); true").catch(() => {});

    if (out && out.tiled && out.dataUrl) {
      const ext = out.dataUrl.startsWith("data:image/png") ? ".png" : ".jpg";
      const filePath = path.join(specDir, specObj.outFile || `multicam-composite${ext}`);
      const bytes = await saveDataUrl(out.dataUrl, filePath);
      manifest.spec.composite = relFromRoot(filePath);
      summary.spec = out.count || 1;
      summary.bytes += bytes;
      log(`wrote tiled multi-cam composite ${relFromRoot(filePath)} (${out.width}x${out.height})`);
    } else if (out && Array.isArray(out.shots)) {
      const sheetEntries = [];
      for (const sh of out.shots) {
        const ext = sh.dataUrl.startsWith("data:image/png") ? ".png" : ".jpg";
        const filePath = path.join(specDir, `${sh.slug}${ext}`);
        const bytes = await saveDataUrl(sh.dataUrl, filePath);
        manifest.spec[sh.id] = relFromRoot(filePath);
        summary.spec++;
        summary.bytes += bytes;
        if (WANT_SHEET) sheetEntries.push({ id: sh.id, name: sh.id, sub: `${sh.width}x${sh.height}`, dataUrl: sh.dataUrl });
      }
      if (WANT_SHEET && sheetEntries.length) {
        const cs = await chrome.evaluate(
          `__multicam.buildContactSheet(${JSON.stringify(`Multi-Cam Spec (${sheetEntries.length} shots)`)}, ${JSON.stringify(sheetEntries)}, ${JSON.stringify({ aspect: SIZE.h / SIZE.w })})`,
          120000
        );
        if (cs && cs.dataUrl) {
          const sheetPath = path.join(OUT_DIR, "contact-sheet-spec.png");
          await saveDataUrl(cs.dataUrl, sheetPath);
          summary.sheets.push(relFromRoot(sheetPath));
        }
      }
    }
  }

  // Write merged manifest.json
  await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  const elapsed = ((Date.now() - T0) / 1000).toFixed(1);
  log(`DONE in ${elapsed}s — cars=${summary.cars}, homes=${summary.homes}, spec=${summary.spec}, total=${(summary.bytes / 1024).toFixed(1)} KB`);
  console.log(JSON.stringify({
    ok: true,
    elapsedSec: +elapsed,
    manifest: relFromRoot(manifestPath),
    cars: summary.cars,
    homes: summary.homes,
    spec: summary.spec,
    sheets: summary.sheets,
    totalKB: +(summary.bytes / 1024).toFixed(1),
  }, null, 2));
  } finally {
    cleanup();
  }
}

if (IS_MAIN) {
  main().catch((err) => {
    console.error("[multicam] FATAL:", err && err.stack || err);
    cleanup();
    process.exit(1);
  });
}
