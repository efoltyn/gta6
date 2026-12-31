/* tools/lib/city-node.mjs: THE REAL CITY, BUILT IN PLAIN NODE.

   Loads every script index.html loads, in its order, in node's own realm, on
   a page that answers everything and draws nothing (a stub DOM, a 2D canvas
   that keeps no pixels, tools/lib/fake-gl.mjs for WebGL), and then runs the
   same calls city/mode.js makes at a load: CBZ.city.build() (buildCity + the
   slice prune), the batch / instance / freeze passes, the streamer's first
   tick. No browser, no pixels: what comes out is the scene graph, the
   building records, the colliders and the stream jobs of the actual game, so
   a check can ask what a phone at a given spawn really has standing.

   One world per process (the scripts share node's globals): a tool that wants
   two profiles runs itself twice.

     import { loadGame, bootCity } from "./lib/city-node.mjs";
     const G = loadGame({ device: "phone", frontier: false, search: "" });
     bootCity(G, { spawn: { x: 0, z: -120 } });
     G.CBZ.city.arena.root  ...                                            */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { fakeGL } from "./fake-gl.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const UA = {
  phone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
  tablet: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
  desktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
};

function ctx2d(c) {
  const px = (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w | 0) * Math.max(1, h | 0) * 4).fill(128), width: w | 0, height: h | 0 });
  const base = {
    canvas: c, getImageData: (x, y, w, h) => px(w, h), createImageData: (w, h) => (typeof w === "object" ? px(w.width, w.height) : px(w, h)),
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createConicGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({ setTransform() {} }), isPointInPath: () => false, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), getLineDash: () => [],
  };
  /* IS THERE A PICTURE ON IT? No pixels are kept, but whether anything was
     drawn since the canvas last got its size is: c._blank (see canvasSize).
     Copying a blank canvas leaves a blank one. */
  const draws = { fillRect: 1, strokeRect: 1, fill: 1, stroke: 1, fillText: 1, strokeText: 1, putImageData: 1 };
  base.drawImage = function (src) { if (!(src && src._blank)) c._blank = false; };
  // ... and what is written on it (c._said), how many shapes are drawn (c._ink):
  // a sign whose board is painted and whose words are not is a board
  c._said = []; c._ink = 0;
  base.fillText = base.strokeText = function (t) { c._blank = false; if (String(t).trim() && c._said.length < 60) c._said.push(String(t)); };
  for (const k of ["fill", "stroke", "strokeRect", "putImageData"]) base[k] = function () { c._blank = false; c._ink++; };
  { const di = base.drawImage; base.drawImage = function (src) { di.apply(this, arguments); c._ink++; if (src && src._said) for (const t of src._said) if (c._said.length < 60) c._said.push(t); }; }
  return new Proxy(base, { get(t, k) { return k in t ? t[k] : (t[k] = draws[k] ? function () { c._blank = false; } : function () {}); }, set(t, k, v) { t[k] = v; return true; } });
}
// setting a canvas's size wipes it, as in a browser
function canvasSize(e) {
  let w = 300, h = 150;
  e._blank = true;
  Object.defineProperty(e, "width", { get: () => w, set(v) { w = v | 0; e._blank = true; if (w > 1 && e._said) { e._said.length = 0; e._ink = 0; } }, configurable: true, enumerable: true });
  Object.defineProperty(e, "height", { get: () => h, set(v) { h = v | 0; e._blank = true; }, configurable: true, enumerable: true });
  return e;
}

/* An element that answers. Lookups by id / selector hand back a live element
   (never null), so HUD code wires itself to nothing and carries on. */
function makeDom(glOf) {
  const byId = new Map();
  const style = () => new Proxy({ setProperty() {}, removeProperty() {}, getPropertyValue: () => "" }, { get: (t, k) => (k in t ? t[k] : ""), set(t, k, v) { t[k] = v; return true; } });
  function el(tag) {
    const kids = [], attrs = {}, cls = new Set();
    const e = {
      tagName: String(tag || "div").toUpperCase(), nodeName: String(tag || "div").toUpperCase(), nodeType: 1, style: style(), dataset: {}, children: kids, childNodes: kids,
      classList: { add: (...a) => a.forEach((x) => cls.add(x)), remove: (...a) => a.forEach((x) => cls.delete(x)), toggle(x, f) { const on = f == null ? !cls.has(x) : !!f; if (on) cls.add(x); else cls.delete(x); return on; }, contains: (x) => cls.has(x), replace() {} },
      textContent: "", innerHTML: "", innerText: "", value: "", className: "", id: "", hidden: false, disabled: false, checked: false,
      width: 300, height: 150, clientWidth: 390, clientHeight: 844, offsetWidth: 390, offsetHeight: 844, offsetTop: 0, offsetLeft: 0, scrollTop: 0, scrollHeight: 0, naturalWidth: 0,
      parentNode: null, parentElement: null, firstChild: null, lastChild: null, nextSibling: null, previousSibling: null, isConnected: false,
      appendChild(c) { kids.push(c); if (c && typeof c === "object") { c.parentNode = e; c.parentElement = e; if (c.tagName === "SCRIPT" && c.src && doc._inject) doc._inject(c); } return c; }, append(...c) { c.forEach((x) => e.appendChild(x)); }, prepend(...c) { c.forEach((x) => e.appendChild(x)); },
      insertBefore(c) { return e.appendChild(c); }, insertAdjacentHTML() {}, insertAdjacentElement(p, c) { return c; }, removeChild(c) { const i = kids.indexOf(c); if (i >= 0) kids.splice(i, 1); return c; }, replaceChild(c) { return c; }, replaceChildren() { kids.length = 0; }, remove() {},
      setAttribute(k, v) { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null), hasAttribute: (k) => k in attrs, removeAttribute(k) { delete attrs[k]; }, toggleAttribute() {},
      addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, focus() {}, blur() {}, click() {}, select() {}, scrollIntoView() {}, scrollTo() {},
      querySelector: () => el("div"), querySelectorAll: () => [], getElementsByTagName: () => [], getElementsByClassName: () => [], closest: () => null, matches: () => false, contains: () => false,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844, x: 0, y: 0 }), getClientRects: () => [], getRootNode: () => doc, cloneNode: () => el(tag), animate: () => ({ cancel() {}, finished: Promise.resolve() }),
      requestPointerLock: () => Promise.resolve(), setPointerCapture() {}, releasePointerCapture() {}, play: () => Promise.resolve(), pause() {}, load() {}, canPlayType: () => "", captureStream: () => ({ getTracks: () => [] }),
      getContext(kind) { return /webgl/.test(String(kind)) ? glOf(e) : (e._c || (e._c = ctx2d(e))); }, toDataURL: () => "data:,", toBlob(f) { f(null); }, transferControlToOffscreen() { return e; },
    };
    return /^canvas$/i.test(String(tag)) ? canvasSize(e) : e;
  }
  const doc = Object.assign(el("html"), {
    nodeType: 9, readyState: "loading", hidden: false, visibilityState: "visible", currentScript: null, cookie: "", title: "", fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]), add() {}, check: () => true },
    createElement: el, createElementNS: (n, t) => el(t), createTextNode: (t) => ({ nodeType: 3, textContent: t }), createDocumentFragment: () => el("fragment"), createComment: () => ({}),
    getElementById(id) { let e = byId.get(id); if (!e) { byId.set(id, e = el(/canvas|minimap/i.test(id) ? "canvas" : "div")); e.id = id; e.isConnected = true; } return e; },
    exitPointerLock() {}, exitFullscreen: () => Promise.resolve(), hasFocus: () => true, execCommand: () => false, write(s) { doc._written.push(String(s)); }, _written: [],
  });
  doc.documentElement = el("html"); doc.body = el("body"); doc.head = el("head"); doc.defaultView = globalThis; doc.activeElement = doc.body;
  return doc;
}

const def = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

export function loadGame(opts) {
  opts = opts || {};
  const device = opts.device || "desktop";
  const root = opts.root || ROOT;
  const q = ["device=" + device, "mode=city"].concat(opts.frontier ? ["frontier=1"] : [], opts.search ? [opts.search] : []).join("&");
  const quiet = opts.verbose ? null : { log: console.log, warn: console.warn, error: console.error, info: console.info };
  const errors = [], warns = [], clock = { skew: 0 };
  /* opts.linkFrames: a phone's driver links programs on its own threads and
     core/fxwarm.js leaves an object out of the frame until its program is
     ready, so what is drawn first is decided by the driver: a program here is
     ready that many frames after it was made (0 = at once). */
  const linkFrames = opts.linkFrames | 0;
  const gl = fakeGL({ parallel: linkFrames > 0 });
  gl.getBufferSubData = function () {};
  gl.isTexture = (t) => !!t;
  /* EVERY BLANK CANVAS THE RENDERER SENDS TO THE GPU: a texture nobody painted,
     or one whose canvas was given back before it was uploaded. Drawn, it is
     black; alpha-tested, it is not there at all. */
  const blank = [];
  for (const k of ["texImage2D", "texSubImage2D"]) {
    const was = gl[k];
    gl[k] = function () {
      clock.skew += opts.uploadMs || 0;        // (what a texture costs this driver, on the page's clock)
      const src = arguments[arguments.length - 1];
      if (src && src.getContext && src._blank) blank.push({ canvas: src, w: src.width, h: src.height });
      return was.apply(gl, arguments);
    };
  }
  def("window", globalThis); def("self", globalThis); def("top", globalThis); def("parent", globalThis);
  def("innerWidth", device === "phone" ? 390 : 1280); def("innerHeight", device === "phone" ? 844 : 720); def("devicePixelRatio", device === "phone" ? 3 : 1);
  def("screen", { width: innerWidth, height: innerHeight, orientation: { type: "portrait-primary", addEventListener() {} } });
  def("navigator", { userAgent: UA[device], maxTouchPoints: device === "desktop" ? 0 : 5, language: "en-US", languages: ["en-US"], platform: "node", hardwareConcurrency: 4, deviceMemory: 4, onLine: true,
    getGamepads: () => [], vibrate: () => false, sendBeacon: () => false, storage: { persist: () => Promise.resolve(false) }, mediaDevices: {}, clipboard: { writeText: () => Promise.resolve() }, serviceWorker: { register: () => new Promise(() => {}), addEventListener() {} } });
  def("location", { search: "?" + q, hash: "", href: "http://localhost/index.html?" + q, origin: "http://localhost", hostname: "localhost", host: "localhost", pathname: "/index.html", protocol: "http:", reload() {}, replace() {}, assign() {} });
  def("history", { replaceState() {}, pushState() {}, state: null });
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem(k, v) { m.set(k, String(v)); }, removeItem(k) { m.delete(k); }, clear() { m.clear(); }, key: (i) => [...m.keys()][i] || null, get length() { return m.size; } }; };
  def("localStorage", store()); def("sessionStorage", store());
  /* A SECOND RENDERER HAS A CONTEXT OF ITS OWN (a mugshot, a phone's screen), as in a browser. All canvases had one between
     them: its list of buffers took the place of the game's, and from then on every packed draw was sent again in each picture. */
  const others = new Set(), glOf = (c) => { if (c._gl) return c._gl; const m = globalThis.__cbzGLAttr; if (!m || !m.has(gl)) return c._gl = gl; const n = fakeGL({}); n.getBufferSubData = function () {}; n.isTexture = (t) => !!t; others.add(n); return c._gl = n; };
  const doc = makeDom(glOf); def("document", doc);
  const listeners = [];
  def("addEventListener", (t, f) => { listeners.push([t, f]); }); def("removeEventListener", () => {}); def("dispatchEvent", () => true);
  /* THE CLOCK. performance.now() is real time plus whatever G.play() skips, so
     budgets written in milliseconds still read a moving clock; timers, idle
     callbacks and animation frames wait here and run only inside G.play(). */
  const realNow = performance.now.bind(performance), timers = new Map(), rafs = [];
  let tid = 1;
  performance.now = () => realNow() + clock.skew;
  const later = (f, ms, every, args) => { const id = tid++; timers.set(id, { f, at: performance.now() + (+ms || 0), every, args }); return id; };
  def("requestAnimationFrame", (f) => { rafs.push(f); return rafs.length; }); def("cancelAnimationFrame", () => {});
  def("requestIdleCallback", (f) => later(() => f({ didTimeout: false, timeRemaining: () => 20 }), 1)); def("cancelIdleCallback", (id) => timers.delete(id));
  def("matchMedia", (s) => ({ matches: device !== "desktop" && /coarse|hover: none/.test(s), media: s, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  def("getComputedStyle", () => ({ getPropertyValue: () => "" })); def("alert", () => {}); def("confirm", () => false); def("prompt", () => null); def("open", () => null); def("focus", () => {}); def("scrollTo", () => {});
  def("fetch", () => new Promise(() => {})); def("WebGL2RenderingContext", function () {}); def("WebGLRenderingContext", function () {});
  Object.defineProperty(WebGL2RenderingContext, Symbol.hasInstance, { value: (o) => o === gl || others.has(o), configurable: true });
  class Dummy { constructor() { this.onmessage = null; } postMessage() {} terminate() {} addEventListener() {} removeEventListener() {} observe() {} unobserve() {} disconnect() {} close() {} send() {} open() {} abort() {} setRequestHeader() {} }
  for (const k of ["Worker", "SharedWorker", "XMLHttpRequest", "ResizeObserver", "IntersectionObserver", "PerformanceObserver", "RTCPeerConnection", "WebSocket", "EventSource", "MediaRecorder"]) def(k, Dummy);
  PerformanceObserver.supportedEntryTypes = [];
  def("Image", function () { return doc.createElement("img"); }); def("Audio", function () { return doc.createElement("audio"); });
  for (const k of ["HTMLElement", "HTMLCanvasElement", "HTMLImageElement", "HTMLVideoElement", "HTMLInputElement", "ImageBitmap", "OffscreenCanvas", "Element", "Node"]) def(k, class {});
  def("OffscreenCanvas", undefined); def("createImageBitmap", () => new Promise(() => {}));
  def("indexedDB", { open: () => ({}) });
  const realImmediate = globalThis.setImmediate;
  def("setInterval", (f, ms, ...a) => (typeof f === "function" ? later(f, ms, Math.max(1, +ms || 1), a) : 0)); def("clearInterval", (id) => timers.delete(id));
  def("setTimeout", (f, ms, ...a) => (typeof f === "function" ? later(f, ms, 0, a) : 0)); def("clearTimeout", (id) => timers.delete(id));
  /* n frames of the page: 1/60 s each at least, timers that are due first */
  const play = async (n, each) => {
    for (let i = 0; i < n; i++) {
      clock.skew += 16.7;
      const now = performance.now();
      for (const [id, t] of [...timers]) if (t.at <= now) { if (t.every) t.at = now + t.every; else timers.delete(id); try { t.f(...(t.args || [])); } catch (e) { errors.push("[timer] " + ((e && e.stack) || e)); } }
      if (linkFrames) for (const p of gl.fake.programs) if (!p._fake.linked && (p._fake.age = (p._fake.age | 0) + 1) > linkFrames) gl.fake.link(p);
      const q = rafs.splice(0);
      for (const f of q) try { f(now); } catch (e) { errors.push("[frame] " + ((e && e.stack) || e)); }
      if (each) each(i);
      await new Promise((r) => realImmediate(r));
    }
  };
  const say = quiet ? { log() {}, info() {}, warn: (...a) => warns.push(a.map(String).join(" ").slice(0, 300)), error: (...a) => errors.push(a.map((x) => (x && x.stack) || String(x)).join(" ").slice(0, 900)) } : null;
  const G = { errors, warns, doc, gl, blank, listeners, play, clock, print: (quiet || console).log, loadErrors: [] };
  if (say) Object.assign(console, say);
  // opts.page: another page of the game (games/battle.html), its scripts
  // resolved from its own folder
  const page = opts.page || "index.html", dir = path.posix.dirname(page);
  const html = fs.readFileSync(root + "/" + page, "utf8");
  const rel = (u) => path.posix.normalize(path.posix.join(dir, String(u).replace(/^https?:\/\/[^/]+\//, "").replace(/[?#].*$/, "")));
  const run = (rel) => {
    const code = fs.readFileSync(root + "/" + rel, "utf8");
    doc.currentScript = { src: "http://localhost/" + rel };
    doc._written.length = 0;
    try { vm.runInThisContext(code, { filename: root + "/" + rel }); } catch (e) { G.loadErrors.push([rel, (e && e.stack || String(e)).split("\n").slice(0, 3).join(" | ")]); }
    // core/slice.js writes the manifest's tag from a parser-inserted script
    for (const w of doc._written.splice(0)) for (const m of w.matchAll(/src="([^"?]+)/g)) if (fs.existsSync(root + "/" + m[1])) run(m[1]);
  };
  // a script tag a loader appends (core/studio.js's packs): run, then its onload
  doc._inject = (e) => {
    const u = String(e.src || ""), f = /^https?:/.test(u) ? u.replace(/^https?:\/\/[^/]+\//, "").replace(/[?#].*$/, "") : rel(u);
    later(() => { const there = fs.existsSync(root + "/" + f); if (there) run(f); const h = there ? e.onload : e.onerror; if (typeof h === "function") h({ target: e }); }, 0);
  };
  const stop = opts.until ? new RegExp(opts.until) : null;
  // (comments out first: the page keeps notes about script tags in them)
  for (const m of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const s = /\bsrc="([^"?]+)/.exec(m[1]);
    if (/type="(module|application|x-|text\/template)/.test(m[1])) continue;
    if (!s) { if (m[2].trim()) try { vm.runInThisContext(m[2], { filename: "index.html(inline)" }); } catch (e) { G.loadErrors.push(["inline", String(e)]); } continue; }
    if (/^https?:/.test(s[1]) || (opts.skip && opts.skip.test(s[1]))) continue;
    if (fs.existsSync(root + "/" + rel(s[1]))) run(rel(s[1]));
    if (stop && stop.test(s[1])) break;
  }
  doc.readyState = "complete"; doc.currentScript = null;
  G.CBZ = globalThis.CBZ; G.THREE = globalThis.THREE;
  return G;
}

/* PLAY, as the title's button does it: CBZ.setMode + CBZ.startRun, then real
   frames of core/loop.js through G.play(n). Everything runs: people, cars,
   the streamer, the culls, three's own renderer over the fake GL. */
export async function startRun(G, o) {
  o = o || {};
  const CBZ = G.CBZ, g = CBZ.game;
  if (o.origin) { g.cityOrigin = o.origin; g.cityOriginPicked = true; }
  if (o.plane) { g.cityOriginPlane = o.plane; g.cityOriginPlanePicked = true; }
  if (CBZ.setMode) CBZ.setMode("city");
  // (playAs: the world is built for one start, at o.origin, and played on foot
  // as another: a check that wants the Pilot's city without his flight)
  if (o.playAs) g.cityOrigin = o.playAs;
  CBZ.startRun();
  for (let i = 0; i < 240 && g.state !== "playing"; i++) await G.play(1);
  return CBZ.city && CBZ.city.arena;
}

/* The load's own calls (city/mode.js build + reset), without the actors. */
export function bootCity(G, o) {
  o = o || {};
  const CBZ = G.CBZ, g = CBZ.game;
  g.mode = "city";
  if (o.origin) { g.cityOrigin = o.origin; g.cityOriginPicked = true; }
  if (o.plane) g.cityOriginPlane = o.plane;
  if (o.before) o.before(G);
  CBZ.city.build();
  const A = CBZ.city.arena, root = A.root;
  if (o.passes !== false) {
    if (CBZ.batchStaticUnder) CBZ.batchStaticUnder(root);
    if (CBZ.instanceStaticUnder) CBZ.instanceStaticUnder(root);
    if (CBZ.freezeStaticUnder) CBZ.freezeStaticUnder(root);
  }
  return A;
}
