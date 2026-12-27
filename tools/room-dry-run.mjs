// THE ROOMS WITHOUT A PICTURE: the lab's shoproom kit run in plain node with the canvas stubbed out, so every trade's
// planner (city/fitout_*.js, civic_rooms.js ...) is executed for real in a couple of seconds: does it throw or hang, what
// does it cost in triangles and draws, is the walk from the street door to the till clear.
//   node tools/room-dry-run.mjs                     every trade at 16x14, the civic halls at 26x24
//   node tools/room-dry-run.mjs gym:IRON:20x18 "food:DOCKSIDE CHOWDER:16x14:1"
//   ... --table SIGNS.json                         [[kind, sign], ...]: the room and the goods each sign gets
//   ... --meshes                                  what each mesh of the room weighs
//   ... --phone                                   as a phone builds it
//   ... --doort=3.4                               its street door that far from the middle of its front (a Frontier town's)
//   ... --shot DIR                                a rough PNG of each from inside the door, a front corner and the counter
//                                                 (tools/room-raster.mjs: flat texture, baked light; the real look is tools/lab/run.mjs --kit shoproom)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { context2d, shoot } from "./room-raster.mjs";
const ROOT = new URL("..", import.meta.url).pathname, read = (f) => readFileSync(ROOT + f, "utf8"), t0 = Date.now();
const el = (tag) => { const e = { tagName: String(tag).toUpperCase(), style: new Proxy({}, { get: () => "", set: () => true }), dataset: {}, children: [], width: 300, height: 150, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  appendChild(c) { return c; }, removeChild() {}, insertBefore(c) { return c; }, setAttribute() {}, getAttribute: () => null, addEventListener() {}, removeEventListener() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [], toDataURL: () => "data:,",
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 150 }) }; const c = context2d(e); e.getContext = (t) => (t === "2d" ? c : null); return e; };
const doc = el("html"); Object.assign(doc, { createElement: el, createElementNS: (n, t) => el(t), body: el("body"), head: el("head"), documentElement: el("html"), getElementById: () => null, createTextNode: () => el("t"), readyState: "complete", fonts: { ready: Promise.resolve(), load: () => Promise.resolve() } });
const store = { getItem: () => null, setItem() {}, removeItem() {} }, quiet = process.argv.includes("-v") ? console : { log() {}, info() {}, debug() {}, warn() {}, error: (...a) => errs.push(a.map((x) => (x && x.stack) || String(x)).join(" ").slice(0, 400)) };
const errs = [], W = { console: quiet, performance, document: doc, localStorage: store, sessionStorage: store, URL, URLSearchParams, TextEncoder, TextDecoder, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), location: { search: "", href: "http://x/", pathname: "/", hash: "", hostname: "x" }, navigator: { userAgent: "node", platform: "", maxTouchPoints: 0 },
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, fetch: () => Promise.reject(new Error("no network")), Image: function () { return el("img"); }, Audio: function () { return el("audio"); }, HTMLElement: function () {}, queueMicrotask() {}, structuredClone, crypto };
const C = vm.createContext(W); W.window = W.self = W.globalThis = C;
const run = (f) => { try { vm.runInContext(read(f), C, { filename: f }); } catch (e) { errs.push("LOAD " + f + ": " + e.message); } };
["src/vendor/three.r187.js", "src/config.js", "src/core/seed.js", "src/core/microboot.js"].forEach(run);
vm.runInContext(`(function(){ const T = THREE; CBZ.scene = new T.Scene(); CBZ.camera = new T.PerspectiveCamera(60, 1.7, 0.1, 800); CBZ.renderer = { shadowMap: {}, capabilities: { maxTextureSize: 4096, getMaxAnisotropy: function () { return 4; } }, info: { render: {}, memory: {} }, domElement: document.createElement("canvas"), getPixelRatio: function () { return 1; } };
  CBZ.canvas = CBZ.renderer.domElement; CBZ.lab = CBZ.lab || {}; CBZ.lab.params = {}; CBZ.lab.seed = 1; })()`, C);
if (process.argv.includes("--phone")) vm.runInContext(`for (const [k, v] of [["isMobileDevice", true], ["deviceClass", "phone"]]) Object.defineProperty(CBZ, k, { get: () => v, set() {}, configurable: true });`, C);
["src/lab/closure.js", "src/lab/registry.js", "src/lab/kits/shoproom.js"].forEach(run);
const L = C.CBZ.lab, need = L.entriesFor("shoproom", {}), closure = createRequire(import.meta.url)(ROOT + "src/lab/closure.js");
const res = closure.resolve(JSON.parse(read("src/lab/deps.json")), { files: need.files.concat(["src/systems/pushables.js", "src/city/fitout_rooms.js"]), symbols: need.symbols, provided: ["scene", "camera", "renderer", "canvas", "lab"].concat(L.MICRO_PROVIDES || []), depth: need.depth, skip: need.skip });
const order = [...read("index.html").matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]), rank = (f) => { const i = order.indexOf(f); return i < 0 ? 1e6 : i; };
Array.from(new Set(res.files.concat(["src/systems/pushables.js", "src/city/fitout_rooms.js"]))).sort((a, b) => rank(a) - rank(b)).forEach(run);
const boot = Date.now() - t0;
const ALL = "food:SUNSET DINER;food:DOCKSIDE CHOWDER::1;food:LUCKY NOODLE HOUSE;food:MARIO PIZZA;food:TACO LOCO;food:CORNER CAFE;food:LE PETIT BISTRO;food:GELATO ROMA;food:THE BAKERY;food:DELI;food:PRIME BUTCHER;food:FISH MARKET;store:CORNER STORE;store:LIQUOR;store:SECOND STORY BOOKS;store:GENERAL STORE;hardware:HAMMER AND NAIL HARDWARE;hardware:AUTO PARTS;electronics:CELL PHONES;electronics:ISLAND OPTICS;electronics:CAMERA SHOP;electronics:VOLT ELECTRONICS;bar:THE ANCHOR PUB::1;bar:SILVER SPUR SALOON::1;bar:HARBOR LIGHT::1;bar:SUMMIT LODGE::1;bar:GRANGE HALL::1;barber:FRESH CUTS;pharmacy:CROWNHILL PHARMACY;hospital:CITY HOSPITAL:22x20;gym:IRON TEMPLE:20x18;gas:LAST FUEL::1;security:SHERIFF;eyewear:CLEAR VIEW;clothing:THREADS;guns:AMMO;jewelry:CARAT;pawn:LAST CHANCE PAWN;carlot:PRESTIGE AUTO:24x20;casino:LUCKY 7:26x22;chop:CHOP SHOP:18x16;drugs:THE HOUSE;bank:FIRST NATIONAL:22x20;cityhall:CITY HALL:24x22;courthouse:COURTHOUSE:26x24;postoffice:POST OFFICE:24x22;library:LIBRARY:26x24;firestation:ENGINE CO 7:24x24;dmv:DMV:24x22;federal:FEDERAL BUILDING:26x24;cityannex:CITY ANNEX:24x22;transit:TERMINAL:26x22;raceway:RACEWAY:26x22;lodging:HARBOR INN:18x16;realtor:REALTY:16x14";
const si = process.argv.indexOf("--shot"), DIR = si > 0 ? process.argv[si + 1] : null;
const DT = +(process.argv.find((a) => a.startsWith("--doort=")) || "=0").split("=")[1];
const args = process.argv.slice(2).filter((a, i) => a !== "-v" && !a.startsWith("--doort=") && a !== "--phone" && a !== "--meshes" && (si < 0 || (i + 2 !== si && i + 2 !== si + 1))), rooms = (args.length ? args.join(";") : ALL).split(";");
// every sign against what the trades book sells under it, no room built: kind | sign | room | trade | goods
const ti = process.argv.indexOf("--table");
if (ti > 0) {
  C.__S = JSON.parse(readFileSync(process.argv[ti + 1], "utf8"));
  console.log(vm.runInContext(`__S.map(function (q) { const lot = { kind: q[0], name: q[1], building: { name: q[1], shop: { kind: q[0], name: q[1] } } }, t = CBZ.shopTrade(lot);
    return [q[0], q[1], CBZ.fitoutRooms.formOf(lot, q[0], q[1]), t ? t.id : "-", CBZ.cityEcon.stockFor(q[0], lot).slice(0, 5).join(",")].join(" | "); }).join("\\n")`, C));
  process.exit(0);
}
let bad = 0;
for (const r of rooms) {
  const w = { scene: C.CBZ.scene, _room: null }, n0 = errs.length, t = Date.now(); let p;
  try { C.__w = w; C.__r = r; C.__t = DT; vm.runInContext("CBZ.lab.registry.kits.shoproom.setup(__w, { rooms: __r, doort: __t })", C, { timeout: 6000 }); p = C.CBZ.lab.registry.kits.shoproom.probe(w); } catch (e) { p = { ok: false, summary: r + " THREW " + e.stack.split("\n").slice(0, 4).join(" | ") }; }
  if (DIR && w._room) { const q = r.split(":"), [W0, D0] = (q[2] || "16x14").split("x").map(Number), id = (q[0] + "_" + q[1]).replace(/\W+/g, "_").toLowerCase();
    const V = q[5] ? [q[5].split(",").map(Number)] : [[Math.min(1.2, W0 / 2 - 1), 1.7, D0 / 2 - 1.0, -W0 * 0.12, 1.15, -D0 * 0.3], [-(W0 / 2 - 1.6), 1.7, D0 / 2 - 1.4, W0 * 0.25, 1.15, -D0 * 0.35], [W0 / 2 - 1.2, 1.7, -D0 * 0.12, -W0 * 0.3, 1.15, D0 * 0.45]];
    V.forEach((v, i) => shoot(C.THREE, C.CBZ.scene, v.slice(0, 3), v.slice(3), DIR + "/" + id + "_" + i + ".png")); }
  if (w._room) C.CBZ.scene.remove(w._room);
  if (process.argv.includes("--meshes") && w._rooms && w._rooms[0].live) { const M = {}; w._rooms[0].live.group.traverse((o) => { if (!o.isMesh || !o.geometry) return; const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    let k = o.name || "", q = o; while (!k && q.parent) { q = q.parent; k = q.name || (q.userData && q.userData.kind) || ""; } k = (o.isInstancedMesh ? "x" + o.count + " " : "") + k + "/" + ((o.material && o.material.name) || "?"); (M[k] || (M[k] = [0, 0]))[0] += n; M[k][1]++; });
    console.log(Object.entries(M).sort((a, b) => b[1][0] - a[1][0]).slice(0, 24).map((e) => "    " + Math.round(e[1][0]) + " tris " + e[1][1] + " draws  " + e[0]).join("\n")); }
  const mine = errs.slice(n0); if (!p.ok || mine.length) bad++;
  console.log((p.ok && !mine.length ? "ok   " : "BAD  ") + p.summary + "  " + (Date.now() - t) + " ms" + (mine.length ? "\n       " + mine.slice(0, 3).join("\n       ") : ""));
}
const load = errs.filter((e) => e.startsWith("LOAD")); if (load.length) console.log("load errors:\n  " + load.join("\n  "));
console.log(rooms.length + " rooms, " + bad + " bad; boot " + boot + " ms, all " + (Date.now() - t0) + " ms");
process.exit(bad ? 1 : 0);
