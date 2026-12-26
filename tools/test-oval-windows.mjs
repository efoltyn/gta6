#!/usr/bin/env node
// Same Node environment as president-interior-check.mjs. Build the real
// West Wing with its upper floor finishes and pooled, breakable glass.
import assert from "node:assert/strict";
import fs from "fs";
import vm from "vm";
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");

function check(frontier) {
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Float32Array, Uint16Array, Uint32Array, Int32Array, Uint8Array, Float64Array, ArrayBuffer, Symbol, Error, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise, setTimeout, clearTimeout };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.addEventListener = function () {}; ctx.removeEventListener = function () {};
ctx.performance = { now: () => Date.now() }; ctx.requestAnimationFrame = function () {};
function ctx2d(c) {
  const base = {
    canvas: c,
    getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
    measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createPattern() { return {}; },
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return function () {}; }, set(t, k, v) { t[k] = v; return true; } });
}
ctx.document = {
  createElement() { return { width: 300, height: 150, style: {}, getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } }; },
  getElementById() { return null; }, querySelector() { return null; }, body: { appendChild() {} }, addEventListener() {},
};
ctx.Uint8ClampedArray = Uint8ClampedArray;
vm.createContext(ctx);
function load(rel) { vm.runInContext(fs.readFileSync(ROOT + "/" + rel, "utf8"), ctx, { filename: rel }); }
load("src/vendor/three.r187.js");
const THREE = ctx.THREE;
const matCache = new Map();
const CBZ = ctx.CBZ = {
  onThirdDriving(){}, CONFIG: {}, colliders: [], platforms: [], losBlockers: [], game: { mode: "city", state: "playing" },
  cmat(c, o) { o = o || {}; const k = c + "|" + (o.emissive || 0) + "|" + (o.ei || 0); if (!matCache.has(k)) { const m = new THREE.MeshLambertMaterial({ color: c, emissive: o.emissive || 0 }); m._shared = true; matCache.set(k, m); } return matCache.get(k); },
  boxGeom(w, h, d) { return new THREE.BoxGeometry(w, h, d); },
  hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
  onUpdate() {}, onAlways() {}, _lm: [], addLandmass(fn, order) { this._lm.push({ fn, order }); },
  colliderRemove(c) {this.colliders.splice(this.colliders.indexOf(c),1);}, markCollidersDirty() {}, markPlatformsDirty() {},
};
const config = fs.readFileSync(ROOT + "/src/config.js","utf8");
vm.runInContext(config.slice(config.indexOf("  CBZ.steps ="), config.indexOf("  // ---- THE ONE QUALITY KNOB")),ctx);
if (frontier) CBZ.frontier = {government:{capitol:[-640,-895],execmansion:[770,-910]}};
if (frontier) { CBZ.CONFIG.DRAW_PACK = "all"; load("src/core/drawpack.js"); }
CBZ.mat = CBZ.cmat; CBZ.cityPools = { add() {} };   // (city/pools.js water: not this check's)
// FIGHTS=<file>: the state plans file who drew each finish piece (the dump names them)
if (process.env.FIGHTS) CBZ.FIN_TRACE = true;
for (const rel of ["src/systems/stairs.js", "src/city/buildings_civic.js", "src/city/facade_openings.js", "src/city/buildings.js", "src/city/fitout.js", "src/city/interior_programs.js",
  "src/city/elevators.js", "src/city/furniture.js", "src/world/roombuild.js", "src/city/govcomplex.js"]) load(rel);

function ok(c, m, extra) { assert(c,m+" "+(extra||[]).join(" ")); }
CBZ.registerCityRegion = function (city, r) { (city.regions = city.regions || []).push(r); return r; };
CBZ.registerNoSpawnZone = function () {};
const city = { root: new THREE.Group(), roads: [], lots: [], shopLots: [], regions: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500, center: { x: 0, z: 0 } };
const oe = console.error, errs = [];
console.error = function () { errs.push([...arguments].map(String).join(" ").slice(0, 300)); };
const ow = console.warn; console.warn = function () {};
CBZ._lm.find((l) => l.order === 42).fn(city);
console.error = oe; console.warn = ow;
ok(!errs.length, "the govcomplex pass builds without errors", errs);

// ---- the president's buildings: every b a state plan drew rooms in ----------
const SR = CBZ.stateRoomsAll ? CBZ.stateRoomsAll() : [];
const blds = [];
for (const r of SR) if (r.b && blds.indexOf(r.b) < 0) blds.push(r.b);
ok(blds.length === 2, "the Mansion and the West Wing carry state rooms: " + blds.length);

const room = CBZ.presidentInteriorRooms().find(r=>r.key==="ovaloffice");
const b = SR.find(r=>r.key==="outeroffice").b;
const fit = CBZ.fitoutBuildNow(b,1);
assert(fit && fit.meshes.length>0);
CBZ.cityFlushPools();
city.root.updateWorldMatrix(true,true);
const V = THREE.Vector3;
const center = room.landmarks.stateSeal;
const start = new V(center.x,room.floorY+1.8,center.z);
const panes = b.windows.filter(w=> w.y > room.floorY && w.x > b.ox+b.w/2-0.4 && Math.abs(w.z-b.oz)<5);
assert.equal(panes.length,12);
const walls = [], volume = new THREE.Box3(new V(start.x-0.1,start.y-0.2,start.z-7),new V(start.x+9,start.y+2,start.z+7));
b.group.traverseVisible(o=>{if(o.isMesh && !o.material.transparent && new THREE.Box3().setFromObject(o).intersectsBox(volume))walls.push(o)});
for(const m of fit.meshes) if(!m.material.transparent && !walls.includes(m))walls.push(m);
const ray = new THREE.Raycaster();
let clear = 0;
for(const w of panes) {
  assert(w.pool && w.pool.material.transparent && w.pool.material.opacity<0.2);
  assert(w.col && w.col.pane===w && w.win.furnished);
  const m = new THREE.Matrix4();
  w.pool.getMatrixAt(w.inst,m);
  const glass = new THREE.Mesh(w.pool.geometry,w.pool.material);
  assert.equal(!!glass.geometry._cbzSheet,frontier);
  assert(w.pool.boundingSphere.containsPoint(new V(w.x,w.y,w.z)));
  const cam = new THREE.PerspectiveCamera(62, 1, 0.1, 90);
  cam.position.copy(start); cam.lookAt(w.x,w.y,w.z); cam.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse));
  assert(frustum.intersectsObject(w.pool));
  glass.matrixWorld.multiplyMatrices(w.pool.matrixWorld,m);
  let count = 0;
  for(const t of [-0.6,-0.3,0,0.3,0.6]) {
    const aim = new V(w.x,w.y,w.z+t*w.hd);
    const dir = aim.clone().sub(start).normalize();
    const outside = aim.clone().addScaledVector(dir,1.25);
    const works = (a,b) => {
      ray.set(a,b.clone().sub(a).normalize()); ray.far=a.distanceTo(b);
      return ray.intersectObject(glass,false).length && !ray.intersectObjects(walls,false).length;
    };
    if(works(start,outside)&&works(outside,start)) count++;
  }
  assert(count > 0, "Blocked pane at "+[w.x,w.y,w.z]);
  clear+=count;
}
const pane = panes[0];
CBZ.cityShatterRay(pane.x-0.55,pane.y,pane.z,1,0,0,1,true);
assert(pane.shattered && !CBZ.colliders.includes(pane.col));
console.log(frontier?"Frontier":"Gang City","clear sightlines",clear,"of",panes.length*5);
}
check(false);
check(true);
