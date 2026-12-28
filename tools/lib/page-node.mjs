/* tools/lib/page-node.mjs — THE CITY'S OWN PAGE, IN NODE.

   Every script index.html names, in its order, run in one vm context over the
   vendored three.js r187 with a fake DOM, a 2D canvas that draws nothing and
   a WebGL context that draws nothing (tools/lib/fake-gl.mjs). The world is
   the real one: the real street plan, shells, shops, peds, tills and brains.
   What is missing is pixels, so nothing here can say how a thing LOOKS; it
   can say what stands where, who is walking, what a drawer holds and which
   code moved a body. No browser, no Chrome slot.

     import { bootCity } from "./lib/page-node.mjs";
     const W = await bootCity({ search: "?mode=city&frontier=1&seed=90210" });
     W.start("exec");                 // press PLAY as the Settler
     W.run(20);                       // 20 seconds of 30 Hz frames
     W.CBZ.city.arena.shopLots ...

   opts.search   the page's query string
   opts.device   "desktop" (default) | "phone": what the page believes it is
   opts.seed     Math.random inside the page is this seeded stream
   opts.hz       frame rate of run() (30)
   opts.quiet    false prints the page's own console
   opts.skip     regexp of script paths not to run

   W.errors is every exception a script or a frame threw, W.warns the page's
   console.warn/error lines. A check that boots this should assert
   W.errors.length === 0 for the files it cares about. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { fakeGL, fakeCanvas } from "./fake-gl.mjs";

export const ROOT = process.env.CITY_ROOT ? path.resolve(process.env.CITY_ROOT)
  : path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- a 2D context: every call is a no-op, every read has an answer ----------
const GRAD = { addColorStop() {} };
function ctx2d(canvas) {
  const store = { canvas, globalAlpha: 1, font: "10px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1 };
  const noop = () => {};
  const known = {
    measureText: (t) => ({ width: String(t).length * 6, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2 }),
    createLinearGradient: () => GRAD, createRadialGradient: () => GRAD, createConicGradient: () => GRAD, createPattern: () => ({ setTransform() {} }),
    getImageData: (x, y, w, h) => ({ width: w | 0, height: h | 0, data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)) }),
    createImageData: (w, h) => (typeof w === "object" ? { width: w.width, height: w.height, data: new Uint8ClampedArray(w.width * w.height * 4) } : { width: w | 0, height: h | 0, data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)) }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), isPointInPath: () => false, getLineDash: () => [],
  };
  return new Proxy(store, { get(t, k) { return k in t ? t[k] : (known[k] || noop); }, set(t, k, v) { t[k] = v; return true; }, has() { return true; } });
}

function makeDom(html, size) {
  const byId = new Map(), ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const dash = (k) => k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  function style() {
    const s = {};
    return new Proxy(s, {
      get(t, k) {
        if (k === "setProperty") return (n, v) => { t[n] = String(v); };
        if (k === "removeProperty") return (n) => { const v = t[n]; delete t[n]; return v; };
        if (k === "getPropertyValue") return (n) => t[n] || "";
        return typeof k === "string" ? (t[k] != null ? t[k] : t[dash(k)] != null ? t[dash(k)] : "") : undefined;
      }, set(t, k, v) { t[k] = v; return true; },
    });
  }
  class Node_ {
    constructor(tag) {
      this.tagName = this.nodeName = String(tag || "div").toUpperCase(); this.nodeType = 1; this.children = []; this.childNodes = this.children; this.parentNode = null;
      this.style = style(); this.dataset = {}; this._attr = {}; this._cls = new Set(); this._on = {}; this.hidden = false; this.disabled = false;
      this._html = ""; this._text = ""; this.value = ""; this.scrollTop = 0; this.scrollHeight = 0; this.offsetWidth = 100; this.offsetHeight = 30; this.clientWidth = size.w; this.clientHeight = size.h; this.tabIndex = 0;
      const me = this;
      this.classList = { add(...a) { a.forEach((x) => me._cls.add(x)); }, remove(...a) { a.forEach((x) => me._cls.delete(x)); }, contains: (x) => me._cls.has(x),
        toggle(x, f) { const on = f == null ? !me._cls.has(x) : !!f; if (on) me._cls.add(x); else me._cls.delete(x); return on; }, forEach: (f) => me._cls.forEach(f), replace(a, b) { me._cls.delete(a); me._cls.add(b); } };
    }
    get className() { return [...this._cls].join(" "); } set className(v) { this._cls.clear(); String(v || "").split(/\s+/).filter(Boolean).forEach((x) => this._cls.add(x)); }
    get id() { return this._id || ""; } set id(v) { this._id = v; if (v) byId.set(String(v), this); }
    get innerHTML() { return this._html; }
    set innerHTML(v) { this._html = String(v); this._text = ""; for (const c of this.children) c.parentNode = null; this.children.length = 0; parseInto(this, this._html); }
    get textContent() { return this._text; } set textContent(v) { this._text = String(v == null ? "" : v); } get innerText() { return this._text; } set innerText(v) { this._text = String(v); }
    get firstChild() { return this.children[0] || null; } get lastChild() { return this.children[this.children.length - 1] || null; } get firstElementChild() { return this.children[0] || null; } get lastElementChild() { return this.lastChild; } get childElementCount() { return this.children.length; }
    get parentElement() { return this.parentNode; } get isConnected() { return true; } get ownerDocument() { return document; } get nextSibling() { return null; } get previousSibling() { return null; } get nextElementSibling() { return null; } get previousElementSibling() { return null; }
    appendChild(c) { if (c && c.parentNode) c.parentNode.removeChild(c); if (c) { c.parentNode = this; this.children.push(c); } return c; }
    append(...a) { a.forEach((c) => typeof c === "object" && this.appendChild(c)); } prepend(...a) { a.forEach((c) => typeof c === "object" && this.insertBefore(c, this.children[0])); }
    insertBefore(c, r) { if (c.parentNode) c.parentNode.removeChild(c); const i = this.children.indexOf(r); c.parentNode = this; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
    after(...a) { a.forEach((c) => this.parentNode && this.parentNode.appendChild(c)); } before(...a) { a.forEach((c) => this.parentNode && this.parentNode.insertBefore(c, this)); }
    insertAdjacentElement(w, c) { return this.appendChild(c); } insertAdjacentHTML() {} replaceChildren(...a) { this.children.length = 0; this.append(...a); }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); if (c) c.parentNode = null; return c; } remove() { if (this.parentNode) this.parentNode.removeChild(this); } replaceWith() {} cloneNode() { return new Node_(this.tagName); }
    contains(c) { while (c) { if (c === this) return true; c = c.parentNode; } return false; }
    setAttribute(k, v) { this._attr[k] = String(v); if (k === "id") this.id = v; if (k === "class") this.className = v; if (k.startsWith("data-")) this.dataset[k.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = String(v); }
    getAttribute(k) { return k in this._attr ? this._attr[k] : null; } removeAttribute(k) { delete this._attr[k]; } hasAttribute(k) { return k in this._attr; } toggleAttribute() {}
    addEventListener(t, f) { (this._on[t] = this._on[t] || []).push(f); } removeEventListener(t, f) { const l = this._on[t]; if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } }
    dispatchEvent(e) { for (const f of (this._on[e.type] || []).slice()) (typeof f === "function" ? f : f.handleEvent).call(this, e); return true; }
    click() { const e = { type: "click", target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} }; if (this.onclick) this.onclick(e); this.dispatchEvent(e); }
    querySelector(s) { return find(this, s)[0] || null; } querySelectorAll(s) { return find(this, s); } closest() { return null; } matches() { return false; }
    getElementsByTagName() { return []; } getElementsByClassName(c) { return find(this, "." + c); }
    getBoundingClientRect() { return { left: 0, top: 0, right: size.w, bottom: size.h, width: size.w, height: size.h, x: 0, y: 0 }; } getClientRects() { return []; }
    focus() {} blur() {} scrollIntoView() {} scrollTo() {} animate() { return { cancel() {}, finished: Promise.resolve() }; } requestPointerLock() {} setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; } showModal() {} close() {} play() { return Promise.resolve(); } pause() {} load() {} getRootNode() { return document; }
    getContext(kind) {
      if (kind === "2d") return this._2d || (this._2d = ctx2d(this));
      return null;
    }
    toDataURL() { return "data:,"; } toBlob(cb) { cb && cb(null); } transferControlToOffscreen() { return this; }
  }
  // markup set as a string becomes real children, so a file that looks its own
  // panel's parts up by class or id finds them
  const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|path|circle|rect|line|use|stop|polyline|polygon|ellipse)$/i;
  function parseInto(root, markup) {
    let at = root; const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>|([^<]+)/g; let m;
    while ((m = re.exec(markup))) {
      if (m[5] != null) { const t = m[5].trim(); if (t) at._text += (at._text ? " " : "") + t; continue; }
      if (!m[2]) continue;
      if (m[1]) { let n = at; while (n && n !== root && n.tagName !== m[2].toUpperCase()) n = n.parentNode; if (n && n !== root) at = n.parentNode || root; continue; }
      const n = document.createElement(m[2]);
      for (const a of (m[3] || "").matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) n.setAttribute(a[1], a[2] != null ? a[2] : a[3] != null ? a[3] : a[4] != null ? a[4] : "");
      n.parentNode = at; at.children.push(n);
      if (!m[4] && !VOID.test(m[2])) at = n;
    }
  }
  function matchOne(n, sel) {
    sel = sel.trim(); if (!sel) return false;
    const last = sel.split(/[\s>+~]+/).pop();
    const tag = (last.match(/^[a-zA-Z][\w-]*/) || [""])[0], id = (last.match(/#([\w-]+)/) || [])[1], cls = [...last.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
    if (tag && n.tagName !== tag.toUpperCase()) return false; if (id && n.id !== id) return false; for (const c of cls) if (!n._cls.has(c)) return false;
    return !!(tag || id || cls.length);
  }
  function find(root, sel) {
    const out = [], parts = String(sel).split(",");
    (function walk(n) { for (const c of n.children) { if (parts.some((p) => matchOne(c, p))) out.push(c); walk(c); } })(root);
    return out;
  }
  const document = new Node_("#document");
  document.documentElement = new Node_("html"); document.head = new Node_("head"); document.body = new Node_("body");
  document.appendChild(document.documentElement); document.documentElement.appendChild(document.head); document.documentElement.appendChild(document.body);
  Object.assign(document, { readyState: "complete", hidden: false, visibilityState: "visible", pointerLockElement: null, fullscreenElement: null, activeElement: document.body, cookie: "", title: "", currentScript: null,
    createElement: (t) => new Node_(t), createElementNS: (ns, t) => new Node_(t), createTextNode: (t) => { const n = new Node_("#text"); n._text = t; return n; }, createDocumentFragment: () => new Node_("#frag"), createEvent: () => ({ initEvent() {} }),
    getElementById(id) { let n = byId.get(id); if (!n && ids.has(id)) { n = new Node_(id === "minimap" || /canvas/i.test(id) ? "canvas" : "div"); n.id = id; document.body.appendChild(n); } return n || null; },
    exitPointerLock() {}, exitFullscreen() { return Promise.resolve(); }, hasFocus: () => true, elementFromPoint: () => null, fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]), add() {} }, defaultView: null, location: null });
  // the page's own elements exist before any script runs
  for (const id of ids) document.getElementById(id);
  return { document, Node_ };
}

export async function bootCity(opts = {}) {
  const phone = opts.device === "phone";
  const size = phone ? { w: 844, h: 390 } : { w: 1280, h: 720 };
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const { document, Node_ } = makeDom(html, size);
  const errors = [], warns = [], logs = [];
  const quiet = opts.quiet !== false;
  const fmt = (a) => a.map((x) => (x && x.stack) || (typeof x === "object" ? (() => { try { return JSON.stringify(x).slice(0, 300); } catch (e) { return String(x); } })() : String(x))).join(" ");
  const con = { log: (...a) => { logs.push(fmt(a)); if (!quiet) console.log("[page]", ...a); }, info() {}, debug() {}, warn: (...a) => { warns.push(fmt(a)); if (!quiet) console.log("[warn]", fmt(a).slice(0, 400)); }, error: (...a) => { warns.push(fmt(a)); if (!quiet) console.log("[error]", fmt(a).slice(0, 600)); }, table() {}, group() {}, groupEnd() {}, groupCollapsed() {}, time() {}, timeEnd() {}, trace() {}, assert() {}, count() {}, dir() {} };
  const M = Object.create(null); for (const k of Object.getOwnPropertyNames(Math)) M[k] = Math[k];
  M.random = mulberry32((opts.seed == null ? 90210 : opts.seed) | 0);
  // the page's clock is ours: a frame is exactly dt whatever this machine does
  let clock = 1000; const t0 = Date.now();
  const timers = []; let tid = 1; let rafs = [];
  const store = Object.assign({}, opts.storage || {});
  const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }, clear() { for (const k in store) delete store[k]; }, key: (i) => Object.keys(store)[i] || null, get length() { return Object.keys(store).length; } };
  const search = opts.search || "?mode=city";
  const href = "http://localhost/index.html" + search;
  const sb = { document, console: con, Math: M, setTimeout: (f, ms, ...a) => { const id = tid++; timers.push({ id, at: clock + (ms || 0), f, a }); return id; }, clearTimeout: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    setInterval: (f, ms, ...a) => { const id = tid++; timers.push({ id, at: clock + (ms || 1), every: ms || 1, f, a }); return id; }, requestAnimationFrame: (f) => { const id = tid++; rafs.push({ id, f }); return id; }, cancelAnimationFrame: (id) => { rafs = rafs.filter((r) => r.id !== id); },
    requestIdleCallback: (f) => sb.setTimeout(() => f({ didTimeout: false, timeRemaining: () => 8 }), 1), cancelIdleCallback: (id) => sb.clearTimeout(id), queueMicrotask,
    location: { href, search, pathname: "/index.html", hash: "", host: "localhost", hostname: "localhost", origin: "http://localhost", protocol: "http:", reload() {}, replace() {}, assign() {} },
    history: { replaceState() {}, pushState() {}, state: null }, localStorage: ls, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { userAgent: phone ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" : "node", platform: phone ? "iPhone" : "MacIntel", maxTouchPoints: phone ? 5 : 0, hardwareConcurrency: 8, language: "en-US", languages: ["en-US"], onLine: false, getGamepads: () => [], vibrate() {}, sendBeacon() {}, userActivation: { hasBeenActive: true } },
    screen: { width: size.w, height: size.h, availWidth: size.w, availHeight: size.h, orientation: { type: "landscape-primary", addEventListener() {}, lock: () => Promise.resolve() } }, innerWidth: size.w, innerHeight: size.h, outerWidth: size.w, outerHeight: size.h, devicePixelRatio: phone ? 3 : 1, scrollX: 0, scrollY: 0, visualViewport: null,
    performance: { now: () => clock, mark() {}, measure() {}, getEntriesByType: () => [], getEntriesByName: () => [], timeOrigin: 0, memory: null },
    matchMedia: (q) => ({ matches: phone ? /coarse|hover: none|max-width/.test(q) : /fine|hover: hover/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    getComputedStyle: () => new Proxy({}, { get: (t, k) => (k === "getPropertyValue" ? () => "" : "") }), alert() {}, confirm: () => true, prompt: () => null, open() {}, close() {}, scrollTo() {}, postMessage() {}, fetch: () => Promise.reject(new Error("no network")), focus() {}, blur() {}, getSelection: () => null,
    URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, AbortSignal, Event: class { constructor(t, o) { Object.assign(this, o); this.type = t; } preventDefault() {} stopPropagation() {} stopImmediatePropagation() {} }, Blob: class { constructor() { this.size = 0; } }, Image: class extends Node_ { constructor() { super("img"); } }, HTMLElement: Node_, HTMLCanvasElement: Node_, HTMLImageElement: Node_, HTMLVideoElement: class {}, Element: Node_, Node: Node_,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } }, Request: class { constructor(u) { this.url = u; } }, Response: class {}, Headers: class {}, Worker: class { postMessage() {} terminate() {} addEventListener() {} }, structuredClone, atob, btoa, crypto: globalThis.crypto, WebAssembly, DOMException };
  for (const n of ["CustomEvent", "KeyboardEvent", "MouseEvent", "PointerEvent", "TouchEvent", "WheelEvent", "UIEvent"]) sb[n] = sb.Event;
  sb.clearInterval = sb.clearTimeout;
  sb.window = sb.self = sb.globalThis = sb.top = sb.parent = sb; document.defaultView = sb; document.location = sb.location;
  sb._on = {}; sb.addEventListener = (t, f) => { (sb._on[t] = sb._on[t] || []).push(f); }; sb.removeEventListener = (t, f) => { const l = sb._on[t]; if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } };
  sb.dispatchEvent = (e) => { for (const f of (sb._on[e.type] || []).slice()) { try { (typeof f === "function" ? f : f.handleEvent).call(sb, e); } catch (er) { errors.push({ where: "event " + e.type, e: er }); } } return true; };
  vm.createContext(sb);
  // the page's canvas for three: a GL that answers and draws nothing
  const gl = fakeGL({ parallel: false });
  const mkCanvas = document.createElement;
  document.createElement = (t) => { const n = mkCanvas(t); if (String(t).toLowerCase() === "canvas") { n.width = 300; n.height = 150; const g2 = n.getContext.bind(n); n.getContext = (k) => (k === "2d" ? g2("2d") : (gl.canvas = n, gl)); } return n; };
  document.createElementNS = (ns, t) => document.createElement(t);

  const run = (code, name) => { try { vm.runInContext(code, sb, { filename: name }); } catch (e) { errors.push({ where: name, e }); if (!quiet) console.log("[throw]", name, (e && e.stack || String(e)).split("\n").slice(0, 4).join("\n")); } };
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/g; let m;
  const body = html.replace(/<!--[\s\S]*?-->/g, "");
  while ((m = re.exec(body))) {
    const src = (m[1].match(/\bsrc="([^"]+)"/) || [])[1];
    if (/type="(module|application|x-|text\/(?!javascript))/.test(m[1])) continue;
    if (src) {
      const f = src.split("?")[0];
      if (opts.skip && opts.skip.test(f)) continue;
      document.currentScript = { src: "http://localhost/" + src, getAttribute: (k) => (k === "src" ? src : null), dataset: {}, before() {}, after() {}, remove() {} };
      const file = path.join(ROOT, f);
      if (!fs.existsSync(file)) { errors.push({ where: f, e: new Error("missing file") }); continue; }
      run(fs.readFileSync(file, "utf8"), f);
      if (f === "src/config.js" && opts.config) opts.config(sb.CBZ);
      if (f.endsWith("three.r187.js") && sb.THREE && opts.render !== true) {
        // nothing is drawn: a frame's render walk is the one cost with no answer in it
        // (the page's own comes from tools/three/entry.js's switch, a portrait's straight from the class)
        const T = sb.THREE, RP = T.WebGLRenderer, make = T.createRenderer;
        const still = (r) => { r.render = function () { r.info.render.frame++; }; r.compile = function () { return new Set(); }; r.compileAsync = function () { return Promise.resolve(); }; return r; };
        T.WebGLRenderer = function (o) { return still(new RP(o)); };
        if (make) T.createRenderer = function (o) { return still(make.call(T, o)); };
      }
    } else run(m[2], "inline@" + m.index);
  }
  document.currentScript = null;
  const CBZ = sb.CBZ;
  document.dispatchEvent({ type: "DOMContentLoaded" }); sb.dispatchEvent({ type: "DOMContentLoaded" }); sb.dispatchEvent({ type: "load" });
  if (sb.onload) try { sb.onload(); } catch (e) { errors.push({ where: "onload", e }); }

  function frame(dt) {
    clock += dt * 1000;
    for (const t of timers.slice()) if (t.at <= clock && timers.indexOf(t) >= 0) { if (t.every) t.at = clock + t.every; else timers.splice(timers.indexOf(t), 1); try { if (typeof t.f === "function") t.f(...t.a); } catch (e) { errors.push({ where: "timer", e }); } }
    const q = rafs; rafs = [];
    for (const r of q) { try { r.f(clock); } catch (e) { errors.push({ where: "frame", e }); if (!quiet) console.log("[frame throw]", e && e.stack && e.stack.split("\n").slice(0, 4).join("\n")); } }
  }
  const W = { sb, CBZ, THREE: sb.THREE, document, errors, warns, logs, gl, storage: store, frame, get clock() { return clock; }, wall: () => Date.now() - t0,
    run(sec, each) { const hz = opts.hz || 30, n = Math.round(sec * hz); for (let i = 0; i < n; i++) { frame(1 / hz); if (each && each(i / hz) === false) break; } },
    async settle(sec, each) { const hz = opts.hz || 30, n = Math.round(sec * hz); for (let i = 0; i < n; i++) { frame(1 / hz); if (i % 4 === 0) await new Promise((r) => setImmediate(r)); if (each && each(i / hz) === false) break; } },
    ev: (code) => vm.runInContext(code, sb) };
  return W;
}
