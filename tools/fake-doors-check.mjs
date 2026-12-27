#!/usr/bin/env node
/* tools/fake-doors-check.mjs — A DOOR YOU CAN SEE IS A DOOR THAT OPENS.

   Raises every facade grammar on real shells (city/buildings.js makeBuilding,
   headless), records every box the grammar draws, and looks on each wall for
   what a person would take for a door:

     door    a leaf-sized slab standing at grade with a handle at hand height,
             or with jambs both sides under a head or a hood
     garage  a car-wide slab at grade, framed, that is not a roller: a roller
             curtain (eight slats or more, no handle) reads as shut and may
             stand on a solid wall

   Each must stand over an opening the shell really has: a swinging leaf
   (b.doors) or a drive-in bay. A shell that was asked for a rear door
   (opts.backDoor, or the grammar's own) must also have hung one, with nothing
   of the grammar's drawn across it.

   USAGE  node tools/fake-doors-check.mjs [--only substr] [--seeds n]
          one shell a grammar and use, n of them at n places (default 1: three seconds)
          FD_ROOT=<tree>   look at another checkout
   exit 1 when anything fails.                                               */
import fs from "fs";
import vm from "vm";

const ROOT = process.env.FD_ROOT || new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const argv = process.argv.slice(2), SEEDS = argv.includes("--seeds") ? +argv[argv.indexOf("--seeds") + 1] : 1;
const ONLY = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null;

// ---------------------------------------------------------------- the world a shell needs
const C = { console, Math, Date, JSON, Object, Array, Number, String, Boolean, Set, Map, WeakMap, WeakSet, Proxy, Symbol, Promise, RegExp, Error, Infinity, NaN, isFinite, isNaN, parseInt, parseFloat,
  Float32Array, Float64Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Int8Array, Uint8Array, Uint8ClampedArray, ArrayBuffer, DataView, setTimeout, clearTimeout, TextDecoder, TextEncoder, URL };
C.window = C.self = C.globalThis = C;
C.addEventListener = C.removeEventListener = C.requestAnimationFrame = function () {};
C.performance = { now: () => Date.now() };
C.navigator = { userAgent: "node", maxTouchPoints: 0 };
C.innerWidth = 1280; C.innerHeight = 720; C.devicePixelRatio = 1;
C.location = { search: "", href: "http://x/", hostname: "x" };
const g2 = (c) => new Proxy({ canvas: c, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  measureText: (t) => ({ width: String(t).length * 8 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
{ get: (t, k) => k in t ? t[k] : function () {}, set: (t, k, v) => { t[k] = v; return true; } });
C.document = { createElement: () => ({ width: 300, height: 150, style: {}, getContext() { return this._c || (this._c = g2(this)); }, addEventListener() {}, toDataURL: () => "" }),
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: { appendChild() {} }, head: { appendChild() {} }, addEventListener() {} };
vm.createContext(C);
const load = (rel) => vm.runInContext(fs.readFileSync(ROOT + "/" + rel, "utf8"), C, { filename: rel });
load("src/vendor/three.r187.js");
const THREE = C.THREE, mats = new Map();
const CBZ = C.CBZ = {
  CONFIG: {}, colliders: [], platforms: [], losBlockers: [], game: { mode: "city" }, WORLD_SEED: 90210,
  cmat(c, o) { const k = c + "|" + ((o && o.emissive) || 0); if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color: c })); return mats.get(k); },
  boxGeom: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
  onUpdate() {}, onAlways() {}, addLandmass() {}, markCollidersDirty() {}, markPlatformsDirty() {}, registerNoSpawnZone() {}, registerCityRegion: (c, r) => r,
};
CBZ.mat = CBZ.cmat;
for (const f of ["src/config.js", "src/core/prisonlazy.js", "src/world/textures_masonry.js", "src/world/building_dress.js", "src/systems/stairs.js", "src/city/buildings_civic.js", "src/city/buildings.js", "src/city/interiorlight.js", "src/city/facade_openings.js", "src/city/facade_kit.js"]) load(f);
const facades = [...fs.readFileSync(ROOT + "/index.html", "utf8").matchAll(/<script src="(src\/city\/facades\/[^"?]+)/g)].map((m) => m[1]);
for (const f of facades) load(f);

// ---------------------------------------------------------------- what a grammar draws
let drawn = null, cut = null;
// (the shell cuts a grammar's boxes out of its openings: what is left is what stands on the wall)
{ const FO = CBZ.facadeOpenings, steps = FO.cutRecsSteps; FO.cutRecsSteps = function* (recs) { const r = yield* steps.apply(this, arguments); if (drawn) cut = recs.map(([x, y, z, w, h, d, col]) => [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2, col]); return r; }; }
for (const g of CBZ.facadeList()) {
  const def = CBZ.facadeDef(g.id), build = def.build;
  def.build = function (ctx) {
    const keep = [ctx.dbox, ctx.lbox];
    const tap = (fn) => fn && function (x, y, z, w, h, d, col) { if (drawn) drawn.push([x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2, col]); return fn.apply(this, arguments); };
    ctx.dbox = tap(ctx.dbox); ctx.lbox = tap(ctx.lbox);
    try { return build.apply(this, arguments); } finally { ctx.dbox = keep[0]; ctx.lbox = keep[1]; }
  };
}
const root = new THREE.Group();
function raise(t) {
  drawn = []; cut = null;
  const b = CBZ.cityMakeBuilding(root, t.x, t.z, t.w, t.d, t.storeys, 0xb8a58c, t.side, t.opts);
  const boxes = drawn, left = cut || []; drawn = null;
  return { b, boxes, left };
}

/* the boxes of one wall in its own metres: t along it, n out from its plane */
function onFace(b, s, boxes) {
  const horiz = s < 2, sg = s === 0 || s === 2 ? -1 : 1, P = (horiz ? b.d : b.w) / 2, out = [];
  for (const q of boxes) {
    const n0 = horiz ? (sg > 0 ? q[4] : -q[5]) - P : (sg > 0 ? q[0] : -q[1]) - P, n1 = horiz ? (sg > 0 ? q[5] : -q[4]) - P : (sg > 0 ? q[1] : -q[0]) - P;
    if (n1 < -0.3 || n1 > 1.6) continue;
    out.push({ t0: horiz ? q[0] : q[4], t1: horiz ? q[1] : q[5], y0: q[2], y1: q[3], n0, n1, col: q[6] });
  }
  return out;
}
/* the openings a person can go through on that wall */
function waysOn(b, s) {
  const horiz = s < 2, sg = s === 0 || s === 2 ? -1 : 1, out = [];
  for (const d of b.doors || []) {
    const nx = -d.inx, nz = -d.inz;
    if (horiz ? Math.round(nz) !== sg : Math.round(nx) !== sg) continue;
    const t = horiz ? d.wx - b.ox : d.wz - b.oz; out.push([t - 1.05, t + 1.05]);
  }
  const l = b.localDoor;
  if (l && (horiz ? Math.round(-l.nz) === sg : Math.round(-l.nx) === sg)) {
    const t = horiz ? l.x : l.z, half = CBZ.__fdBay || 0.9; out.push([t - half, t + half]);
  }
  return out;
}
function doorsDrawn(b, s, boxes) {
  const L = onFace(b, s, boxes), ways = waysOn(b, s), found = [];
  const over = (q) => ways.some((w) => q.t1 > w[0] && q.t0 < w[1]);
  for (const q of L) {
    const W = q.t1 - q.t0, small = W >= 0.7 && W <= 1.75, wide = W >= 2.0 && W <= 6.6;
    if (!small && !wide) continue;
    if (q.y0 > 0.4 || q.y1 < 1.85 || q.y1 > (small ? 2.6 : 3.7) || q.n1 > 0.4 || q.n1 < -0.2 || over(q)) continue;
    const near = L.filter((o) => o !== q && o.t1 > q.t0 - 0.35 && o.t0 < q.t1 + 0.35);
    const inside = near.filter((o) => o.t0 >= q.t0 - 0.02 && o.t1 <= q.t1 + 0.02 && o.y0 >= q.y0 - 0.02 && o.y1 <= q.y1 + 0.02 && o.n1 > q.n1);
    const handle = inside.some((o) => o.t1 - o.t0 <= 0.35 && o.y1 - o.y0 <= 0.4 && (o.y0 + o.y1) / 2 > 0.8 && (o.y0 + o.y1) / 2 < 1.3);
    const jamb = (at) => near.some((o) => o.t1 - o.t0 <= 0.3 && Math.min(Math.abs(o.t0 - at), Math.abs(o.t1 - at), Math.abs((o.t0 + o.t1) / 2 - at)) < 0.14 && o.y0 < 0.4 && Math.abs(o.y1 - q.y1) < 0.35);
    const casing = near.some((o) => o.t0 < q.t0 && o.t1 > q.t1 && o.t1 - o.t0 < W + 0.5 && o.y0 <= q.y0 + 0.1 && o.y1 > q.y1 && o.y1 < q.y1 + 0.3 && o.n1 <= q.n1);
    const head = near.some((o) => o.t0 < q.t0 + 0.05 && o.t1 > q.t1 - 0.05 && o.t1 - o.t0 < W + 1.4 && o.y0 >= q.y1 - 0.05 && o.y0 < q.y1 + 0.5 && o.y1 - o.y0 < 0.6);
    const framed = casing || (jamb(q.t0) && jamb(q.t1) && head);
    if (small && (handle || framed)) found.push({ what: "door", why: handle ? "handle" : "frame", q });
    if (wide && framed) {
      const slats = new Set(inside.filter((o) => o.y1 - o.y0 <= 0.05 && o.t1 - o.t0 > W * 0.85).map((o) => Math.round(o.y0 * 50))).size;
      if (handle || slats < 8) found.push({ what: "garage", why: handle ? "handle" : slats + " slats", q });
    }
  }
  return found;
}

// ---------------------------------------------------------------- every grammar, on the shells it is used on
const kinds = [];
for (const g of CBZ.facadeList()) {
  const def = CBZ.facadeDef(g.id), lo = def.minStoreys || 1;
  const sts = [lo], tall = lo >= 10;
  const uses = g.id === "garage" || g.id === "showroom" ? [{ showroom: true, retail: true }] : g.id === "mainstreet" || g.id === "lawoffice" ? [{ retail: g.id === "mainstreet" }] : [{}, { retail: true }];
  for (const st of sts) for (const use of uses) for (const [w, d] of tall ? [[24, 24]] : [[16, 14]]) kinds.push({ id: g.id, st, w, d, opts: Object.assign({ dress: { style: g.id } }, use) });
}
// every grammar on a shop with a real rear door: it must be hung, and nothing the grammar draws may stand before it
for (const g of CBZ.facadeList()) { const def = CBZ.facadeDef(g.id), st = def.minStoreys || 1; if (st >= 10 || def.backDoor || g.id === "garage" || g.id === "showroom") continue;
  for (const lat of [3.4]) kinds.push({ id: g.id, st, w: 16, d: 14, rear: true, opts: { retail: true, dress: { style: g.id }, backDoor: { lat, lat0: lat, lat1: lat, kind: "service" } } }); }

// the check checked: a painted door, a framed one and a car-wide one on a bare back wall must all be seen
{
  const { b } = raise({ x: -900, z: -900, w: 16, d: 14, storeys: 1, side: 0, opts: { dress: false } }), y = b.d / 2;
  const slab = (t0, t1, y0, y1, n0, n1) => [t0, t1, y0, y1, y + n0, y + n1, 0];
  const ctl = { handle: [slab(-0.5, 0.5, 0.1, 2.2, 0, 0.05), slab(0.3, 0.42, 1.0, 1.06, 0.05, 0.1)],
    frame: [slab(-0.5, 0.5, 0.1, 2.2, 0, 0.05), slab(-0.62, 0.62, 0, 2.32, -0.02, 0.03)],
    garage: [slab(-1.4, 1.4, 0, 2.2, 0, 0.05), slab(-1.54, 1.54, 0, 2.34, -0.02, 0.03)] };
  for (const k in ctl) if (doorsDrawn(b, 1, ctl[k]).length !== 1) { console.log("FAIL  this check cannot see a painted door (" + k + ")"); process.exit(1); }
  while (root.children.length) root.remove(root.children[0]);
}
let n = 0, walls = 0, bad = 0;
const lines = new Map();
for (const k of kinds) {
  if (ONLY && k.id.indexOf(ONLY) < 0) continue;
  for (let seed = 0; seed < SEEDS; seed++) { const side = seed % 4;
    const t = { x: 400 * n + seed * 13.7, z: 900 + side * 31.3 + seed * 7.1, w: side < 2 ? k.w : k.d, d: side < 2 ? k.d : k.w, storeys: k.st, side, opts: Object.assign({}, k.opts) };
    n++;
    let r; try { r = raise(t); } catch (e) { bad++; lines.set(k.id + " threw " + e.message, 1); continue; }
    if (!r.b) continue;
    CBZ.__fdBay = k.opts.showroom ? 99 : 0.9;           // (a showroom's front is its bays)
    for (let s = 0; s < 4; s++) { walls++;
      for (const f of doorsDrawn(r.b, s, r.boxes)) { bad++;
        const key = k.id + " " + k.st + "st " + (k.opts.retail ? "shop " : "") + (s === side ? "front" : (s ^ 1) === side ? "back" : "flank") + ": a painted " + f.what + " (" + f.why + ")";
        const e = lines.get(key) || { n: 0 }; if (typeof e === "object") { e.n++; e.at = e.at || k.w + "x" + k.d + " side " + side + " t " + f.q.t0.toFixed(2) + ".." + f.q.t1.toFixed(2) + " y " + f.q.y0.toFixed(2) + ".." + f.q.y1.toFixed(2); lines.set(key, e); } } }
    const want = k.rear || CBZ.facadeDef(k.id).backDoor;
    if (want) { const bd = r.b.backDoor, leaf = (r.b.doors || []).some((q) => q.back); if (bd ? !leaf : k.rear) { bad++; lines.set(k.id + ": asked for a rear door, " + (bd ? "no leaf hung" : "none cut"), 1); } }
    if (r.b.backDoor) { const D = r.b.backDoor, over = onFace(r.b, D.s, r.left).find((q) => q.t0 < D.t && q.t1 > D.t && q.y0 < 1.2 && q.y1 > 1.2 && q.n1 > 0.01 && q.n0 > -0.25);
      if (over) { bad++; lines.set(k.id + ": the wall's own skin covers the rear door", { n: 1, at: "t " + over.t0.toFixed(2) + ".." + over.t1.toFixed(2) + " y " + over.y0.toFixed(2) + ".." + over.y1.toFixed(2) + " out " + over.n0.toFixed(2) + ".." + over.n1.toFixed(2) }); } }
    while (root.children.length) root.remove(root.children[0]);
    CBZ.colliders.length = CBZ.platforms.length = 0;
  }
}
for (const [k, e] of lines) console.log("FAIL  " + k + (e.n ? "  x" + e.n + "  e.g. " + e.at : ""));
console.log((bad ? "\n" : "") + "fake doors: " + CBZ.facadeList().length + " grammars, " + n + " shells, " + walls + " walls, " + bad + " painted");
process.exit(bad ? 1 : 0);
