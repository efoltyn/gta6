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
// Use the actual movement and traversal code. A ray looking through a
// frame alone cannot detect dropping into an unsupported wall cavity.
const player = { pos: new V(), radius: 0.48, speed: 6, grounded: true, vy: 0 };
const rig = { metric: { height: 1.82 }, group: new THREE.Group(), model: new THREE.Group() };
Object.assign(CBZ, {
  TUNE: { walkSpeed: 6.4, crouchSpeed: 2.4, jumpVel: 8.2, gravity: 22 },
  player, playerChar: rig, keys: {}, cam: { yaw: Math.PI }, cityCars: [],
  floorAt: () => 0, islandModeOn: () => false, animChar() {},
  lerpAngle: (a,b,t) => a + (b-a)*t, damp: (a,b,r,dt) => a + (b-a)*(1-Math.exp(-r*dt)),
});
load("src/systems/physics.js");
CBZ.markCollidersDirty();
const base = b.ox + b.w / 2, fy = room.floorY, cz = b.oz;
const tr = CBZ.characterTraversal;

// Flood the walkable floor around the desk with a 96 cm wide body.
// Every takeoff and every return must be connected to the main room.
const local = CBZ.colliders.filter(c => c.minX < base && c.maxX > base-8 && c.minZ < cz+6 && c.maxZ > cz-6 &&
  c.y0 < fy+1.7 && c.y1 > fy+0.42);
const reachable = new Set(), visited = new Set(), stack = [[Math.round((center.x-base)*10), Math.round((center.z-cz)*10)]];
const grid = (x,z) => Math.round((x-base)*10)*1000 + Math.round((z-cz)*10);
while (stack.length) {
  const [i,j] = stack.pop(), key = i*1000+j;
  if (visited.has(key) || i>0 || i<-70 || j>50 || j<-56) continue;
  visited.add(key);
  const x = base + i/10, z = cz + j/10;
  if (local.some(c => Math.hypot(Math.max(c.minX-x,x-c.maxX,0),Math.max(c.minZ-z,z-c.maxZ,0)) < player.radius)) continue;
  reachable.add(key);
  stack.push([i-1,j],[i+1,j],[i,j-1],[i,j+1]);
}
const crossing = { speed: 6, sprinting: true, cars: false };
let passes = 0;
for (const pane of panes.filter(w => w.hh > 0.5)) {
  const paths = [];
  for (const d of [-1,1]) for (const slope of [0,-0.25,0.25]) {
    const x = d > 0 ? base-1.23 : base+0.70;
    const z = pane.z + slope*(x-pane.x);
    if (d > 0 && !reachable.has(grid(x,z))) continue;
    if (CBZ.solidNear(x,fy+1,z,player.radius,0.6)) continue;
    player.pos.set(x,fy,z);
    assert(!tr.probe(player,rig,d,slope*d,crossing), "intact glass cannot be crossed");
    paths.push({d, slope, x, z});
  }
  CBZ.cityShatterRay(pane.x-0.55,pane.y,pane.z,1,0,0,1,true);
  assert(pane.shattered && !CBZ.colliders.includes(pane.col));
  for (const direction of [-1,1]) {
    const route = paths.find(({d,slope,x,z}) => {
      if (d !== direction) return false;
      player.pos.set(x,fy,z);
      const p = tr.probe(player,rig,d,slope*d,crossing);
      return p && p.kind === "through" && (d > 0 || reachable.has(grid(p.endX,p.endZ)));
    });
    assert(route, "no connected crossing at " + [pane.z-cz,direction]);
    const { d, slope, x, z } = route;
    player.pos.set(x,fy,z); player.grounded = true; player.vy = 0;
    assert(tr.start(player,rig,d,slope*d,crossing));
    for (let t=0; player._traversal && t<100; t++) tr.step(player,rig,1/60,false);
    assert(!player._traversal && (player.pos.x-pane.x)*d>player.radius, "the body clears the actual window");
    if (d > 0) assert(!player.grounded, "a second-floor exit is a fall");
    passes++;
  }
  CBZ.cityGlassReset();
}
assert.equal(passes,12);

// The mansion cladding and Capitol stair galleries must leave every
// opening in the front ground-floor wall clear after the glass breaks.
let exits = 0;
player.radius = 0.38;
for (const [site,width,count] of [["execmansion",56,22],["capitol",92,38]]) {
  const h = CBZ.govShells().find(s => s.site === site && s.b?.w === width).b;
  const front = h.windows.filter(w => w.win && Math.abs(w.z-h.oz-h.localDoor.z)<0.3 && w.y<h.FH && w.hh>0.4);
  assert.equal(front.length,count);
  for (const w of front) {
    CBZ.cityBreakPane(w,{mass:true});
    player.pos.set(w.x,w.win.fy0||0,w.z-1.22);
    player.grounded = true; player.vy = 0;
    const p = tr.probe(player,rig,0,1,{speed:7,running:true,allowTop:true,cars:false});
    assert(p && p.endZ-w.z > player.radius, site + " blocked at " + (w.x-h.ox));
    exits++;
  }
  if (site === "capitol") for (const d of [-1,1]) {
    const z = h.oz+h.d/2+1.45;
    assert(!CBZ.sweepCircle({x:h.ox+d*25,z},{x:h.ox+d*10,z},player.radius,0.6,1.8,{}), "gallery joins arcade");
  }
  CBZ.cityGlassReset();
}

// The pedestrian checkpoint's posts and panels remain solid while
// its three windows break independently.
const gate = CBZ.govComplexes.find(c => c.id === "execmansion").gate;
const kiosk = CBZ.cityGlassRecs.filter(w => w.y === 1.55 && Math.hypot(w.x-gate.x-11,w.z-gate.z+5.6) < 1);
assert.equal(kiosk.length,3);
for (const w of kiosk) {
  const dx = w.hw < w.hd ? 0.3 : 0, dz = dx ? 0 : 0.3;
  const sweep = (y,r) => CBZ.sweepCircle({x:w.x-dx,z:w.z-dz},{x:w.x+dx,z:w.z+dz},r,y,y+0.4,{});
  assert(sweep(1.50,0.16));
  CBZ.cityBreakPane(w,{mass:true});
  assert(!sweep(1.50,0.16) && sweep(0.45,0.16), "only the opening clears");
}
console.log(frontier?"Frontier":"Gang City","clear sightlines",clear,"of",panes.length*5,"crossings",passes,"ground exits",exits,"kiosk windows",kiosk.length);
}
check(false);
check(true);
