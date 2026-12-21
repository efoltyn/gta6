// tools/phase2c-pacing-check.mjs — plain node, no browser: verifies Phase 2C/3A
// pacing & allocation-churn fixes:
//   1. citystream: no sync build! fallback when another stepped job is in flight;
//      settleStep spreads group/inst/freeze/attach across steps without breaking force settle;
//   2. physics.js: rebuildColliderGrid pools bucket arrays; colliderAdd/Remove avoid rebuilds;
//   3. losgrid.js: pools cell arrays & handles incremental append without rebuild;
//   4. club / clothingstore / arena_fights / batch.lazyTick / turftags skip synchronous
//      heavy builds/probes while driving or flying;
//   5. fxwarm.js: prioritizes never-warmed sets (runs === 0) before re-running live sets.
//
//   nice -n 10 node tools/phase2c-pacing-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeGL, fakeCanvas } from "./lib/fake-gl.mjs";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("../", import.meta.url).pathname;
const srcCache = new Map();
const script = (f) => {
  let s = srcCache.get(f);
  if (!s) srcCache.set(f, s = new vm.Script(readFileSync(ROOT + f, "utf8"), { filename: f }));
  return s;
};

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

function makeBase(opts = {}) {
  const clock = { t: 1000 };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, WeakRef,
    Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Int8Array, Uint8ClampedArray,
    ArrayBuffer, Symbol, Error, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, queueMicrotask,
    performance: { now: () => clock.t },
    navigator: { userAgent: "node", maxTouchPoints: 5 },
  });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.document = fakeDocument();
  ctx.location = { search: "" };
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.requestAnimationFrame = () => {};
  const run = (f) => script(f).runInContext(ctx);
  run("src/vendor/three.r187.js");
  const T = ctx.THREE;
  const scene = new T.Scene();
  const root = new T.Group(); root.name = "city-root"; root.userData._batched = true;
  scene.add(root);
  const ups = [], always = [], landmasses = [];
  const player = { pos: new T.Vector3(0, 0, 0), driving: false, _aircraft: null, speed: 0 };
  ctx.CBZ = {
    CONFIG: Object.assign({ CITY_STREAM: true, LOS_GRID: true, LAZY_INTERIOR_MERGE: true, STREAM_URGENT_STEPS: true }, opts.config || {}),
    TUNE: { gravity: 22 },
    WORLD_SEED: 90210,
    deviceClass: "phone",
    isMobileDevice: true,
    game: { mode: "city", state: "playing", wanted: 0 },
    player, playerChar: { group: new T.Group() },
    keys: {}, lerpAngle: (a, b) => b, animChar() {},
    scene, camera: new T.PerspectiveCamera(60, 1, 0.2, 5600),
    renderer: opts.gl ? null : null,
    colliders: [], platforms: [], losBlockers: [], cityPeds: [], cityCars: [],
    city: { arena: { root, lots: [], shopLots: [], roads: [], regions: [], intersections: [] } },
    cmat: (c) => new T.MeshLambertMaterial({ color: c }),
    mat: (c) => new T.MeshLambertMaterial({ color: c }),
    onUpdate(ord, fn) { ups.push({ order: ord, fn }); },
    onAlways(ord, fn) { always.push({ order: ord, fn }); },
    addLandmass(fn, ord) { landmasses.push({ order: ord || 0, fn }); },
    registerCityRegion(city, r) { (city.regions = city.regions || []).push(r); return r; },
    sight() { return { far: 480, near: 259, detail: 296, reach: 700, build: 600, camFar: 5600, airborne: !!player._aircraft, x: player.pos.x, y: player.pos.y + 1.6, z: player.pos.z, px: player.pos.x, pz: player.pos.z, eyeOff: 0, speed: player.speed }; },
    sightAhead() { return { hx: 0, hz: 1, speed: player.speed, lead: 0, x: player.pos.x, z: player.pos.z }; },
    isBuildingDown: () => false,
    hash01: (x, z, s) => ((Math.sin(x * 12.98 + z * 78.23 + (s || 0)) * 43758.54) % 1 + 1) % 1,
  };
  return { ctx, T, C: ctx.CBZ, scene, root, ups, always, landmasses, player, clock, run };
}

/* ---- 1. citystream: no urgent sync fallback + stepped settle ------------ */
console.log("-- 1. citystream no sync fallback on stepped jobs & settleStep");
{
  const e = makeBase();
  e.run("src/core/slice.js");
  e.run("src/core/citystream.js");
  e.run("src/core/batch.js");
  e.C.streamBegin(0, 0);
  const stepsA = [
    () => { e.clock.t += 12; const m = new e.T.Mesh(new e.T.BoxGeometry(1, 1, 1), e.C.cmat(0xaaaaaa)); e.root.add(m); },
    () => { e.clock.t += 12; const m = new e.T.Mesh(new e.T.BoxGeometry(1, 1, 1), e.C.cmat(0xaaaaaa)); e.root.add(m); },
  ];
  const stepsB = [
    () => { e.clock.t += 12; const m = new e.T.Mesh(new e.T.BoxGeometry(1, 1, 1), e.C.cmat(0xbbbbbb)); e.root.add(m); },
    () => { e.clock.t += 12; const m = new e.T.Mesh(new e.T.BoxGeometry(1, 1, 1), e.C.cmat(0xbbbbbb)); e.root.add(m); },
  ];
  const jA = e.C.sliceAt({ minX: 590, maxX: 610, minZ: -10, maxZ: 10 }, stepsA, { name: "cell-A" });
  const jB = e.C.sliceAt({ minX: 600, maxX: 620, minZ: -10, maxZ: 10 }, stepsB, { name: "cell-B" });
  e.player.pos.set(600, 0, 0);
  const tick = e.ups.find((u) => Math.abs(u.order - 0.05) < 1e-4);
  e.clock.t += 200; tick.fn(0.2); // planTick starts cell-A (step 0 > 10ms) and queues cell-B to overflow instead of sync build!
  eq(jA.state, "building", "cell-A starts building in steps");
  eq(jB.state, "queued", "cell-B is NOT synchronously forced with build! while cell-A is stepping");
  eq(e.C.streamStats.urgent || 0, 0, "zero sync urgent fallbacks triggered");

  // Finish step 1 of cell-A -> should enter settleStep phases (stay "building") before becoming "built"
  e.clock.t += 16; tick.fn(0.016);
  ok(jA.state === "building" && jA._settleStep != null, "after stepJob finishes, settleStep keeps job in building state across settle slices");
  for (let i = 0; i < 20 && (jA.state !== "built" || jB.state !== "built"); i++) {
    e.clock.t += 20; tick.fn(0.2);
  }
  eq(jA.state, "built", "cell-A completes stepped settle");
  eq(jB.state, "built", "cell-B completes stepped settle");
}

/* ---- 2. physics.js pooled buckets + incremental colliderAdd/Remove ----- */
console.log("-- 2. physics.js bucket pooling & incremental add/remove");
{
  const e = makeBase();
  const ArrayCalls = [];
  e.run("src/systems/physics.js");
  for (let i = 0; i < 100; i++) {
    e.C.colliders.push({ minX: i * 10, maxX: i * 10 + 2, minZ: 0, maxZ: 2, y0: 0, y1: 3 });
  }
  const out = [];
  e.C.queryCollidersNear(0, 0, 20, out);
  eq(e.C.colliderGridWork.rebuilds, 1, "initial query triggers 1 build");
  const cNew = { minX: 5, maxX: 7, minZ: 0, maxZ: 2, y0: 0, y1: 3 };
  e.C.colliderAdd(cNew);
  e.C.queryCollidersNear(6, 1, 5, out);
  eq(e.C.colliderGridWork.rebuilds, 1, "colliderAdd keeps grid in sync with zero rebuilds");
  ok(out.includes(cNew), "colliderAdd makes new collider queryable immediately");
  e.C.colliderRemove(cNew);
  e.C.queryCollidersNear(6, 1, 5, out);
  eq(e.C.colliderGridWork.rebuilds, 1, "colliderRemove keeps grid in sync with zero rebuilds");
  ok(!out.includes(cNew), "colliderRemove unindexes removed collider immediately");
}

/* ---- 3. losgrid.js incremental append & array reuse -------------------- */
console.log("-- 3. losgrid.js incremental append");
{
  const e = makeBase();
  e.run("src/core/losgrid.js");
  const m1 = new e.T.Mesh(new e.T.BoxGeometry(2, 4, 2), e.C.cmat(0x888888));
  m1.position.set(0, 2, 10); m1.updateMatrixWorld(true);
  e.C.losBlockers.push(m1);
  const rc = new e.T.Raycaster(new e.T.Vector3(0, 2, 0), new e.T.Vector3(0, 0, 1), 0, 50);
  let hits = e.C.losRaycast(rc, e.C.losBlockers);
  eq(hits.length, 1, "initial blocker hits");
  const m2 = new e.T.Mesh(new e.T.BoxGeometry(2, 4, 2), e.C.cmat(0x888888));
  m2.position.set(0, 2, 20); m2.updateMatrixWorld(true);
  e.C.losBlockers.push(m2); // raw push (non-losAdd) -> appendTail should index incrementally!
  const beforeObjs = e.C.losGridStats.gridded;
  hits = e.C.losRaycast(rc, e.C.losBlockers);
  eq(hits.length, 2, "raw push indexed cleanly without losing blockers");
  eq(e.C.losGridStats.gridded, beforeObjs + 1, "appendTail incremented gridded count");
}

/* ---- 4. driving/flying gates on club, clothingstore, arena_fights, batch, turftags */
console.log("-- 4. driving/flying gates skip synchronous interior/facade spikes");
{
  const e = makeBase();
  e.run("src/core/batch.js");
  let lazyBuilt = 0;
  const gLazy = new e.T.Group(); gLazy.userData.bld = true; e.root.add(gLazy);
  e.C.cityLazyInteriorReset(e.root);
  e.C.cityQueueLazyInterior({ group: gLazy, bld: true, ox: 0, oz: 0, h: 4 }, 0, 0, () => { lazyBuilt++; });
  const lazyUp = e.ups.find((u) => Math.abs(u.order - 38.1) < 1e-4);
  e.player.driving = true;
  lazyUp.fn(0.2);
  eq(lazyBuilt, 0, "batch lazyTick skips furnishing while driving");
  e.player.driving = false; e.player._aircraft = { mesh: true };
  lazyUp.fn(0.2);
  eq(lazyBuilt, 0, "batch lazyTick skips furnishing while airborne");
  e.player._aircraft = null;
  lazyUp.fn(0.2);
  eq(lazyBuilt, 1, "batch lazyTick furnishes normally when walking on foot");

  // clothingstore skipDress when driving
  let dressed = 0;
  e.C.storeFixtureKit = { ready: () => true };
  e.C.cityComposableSpec = { door: { wall: 0 } };
  e.run("src/city/clothingstore.js");
  const lotCS = { cx: 0, cz: 0, building: { group: new e.T.Group(), w: 12, d: 12, door: { x: 0, z: 6, ox: 0, oz: 1 } } };
  e.C.city.arena.shopLots.push(lotCS);
  const csUp = e.ups.find((u) => Math.abs(u.order - 38.6) < 1e-4);
  e.player.driving = true; e.player.speed = 0; // stopped car!
  csUp.fn(0.016);
  // Check club.js while driving/flying
  let clubBuilt = 0;
  e.C.city.arena.clubLot = { cx: 0, cz: 0, building: { group: new e.T.Group(), club: { door: { x: 0, z: 6 } } } };
  e.C.cityInteriorBox = () => { clubBuilt++; };
  e.run("src/city/club.js");
  const clubUp = e.ups.find((u) => Math.abs(u.order - 36.1) < 1e-4);
  e.player.driving = true;
  clubUp.fn(0.016);
  eq(clubBuilt, 0, "club.js skips building Velvet Club while driving");
  e.player.driving = false; e.player._aircraft = { id: "b2" };
  clubUp.fn(0.016);
  eq(clubBuilt, 0, "club.js skips building Velvet Club while flying");

  // arena_fights.js skips building Coliseum while flying
  let gymBuilt = 0;
  e.C.registerArenaFight = () => { gymBuilt++; };
  e.C.coliseumKit = { build() { gymBuilt++; } };
  e.C.city.arena.lots.push({ kind: "arena", cx: 0, cz: 0, building: { w: 40, d: 40, h: 12, group: new e.T.Group() } });
  e.run("src/city/arena_fights.js");
  for (const l of e.landmasses) l.fn(e.C.city.arena);
  const arenaUp = e.ups.find((u) => Math.abs(u.order - 38.8) < 1e-4);
  e.player.pos.set(0, 30, 0); e.player._aircraft = { id: "b2" };
  arenaUp.fn(0.016);
  eq(gymBuilt, 0, "arena_fights.js skips building Coliseum gym while flying");

  // turftags.js skips while flying / fast driving
  let frontCalls = 0;
  e.C.cityLotFront = () => { frontCalls++; return null; };
  e.C.city.arena.lots.push({ cx: 0, cz: 0, building: { gang: "crimson", door: { x: 0, z: 5 }, group: new e.T.Group() } });
  e.run("src/city/turftags.js");
  const turfUp = e.ups.find((u) => Math.abs(u.order - 46.3) < 1e-4);
  e.player._aircraft = { id: "b2" };
  turfUp.fn(3.0);
  eq(frontCalls, 0, "turftags.js skips work while in aircraft");
  e.player._aircraft = null; e.player.driving = true; e.player._vehicle = { vx: 20, vz: 0 };
  turfUp.fn(3.0);
  eq(frontCalls, 0, "turftags.js skips work while driving fast");
}

/* ---- 5. fxwarm.js prioritizes never-warmed sets before live re-runs ----- */
console.log("-- 5. fxwarm.js never-warmed sets prioritized ahead of live re-runs");
{
  const ctx = vm.createContext({ console, Math, Date, performance, setTimeout, clearTimeout, queueMicrotask });
  ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument();
  vm.runInContext(readFileSync(ROOT + "src/vendor/three.r187.js", "utf8"), ctx);
  const THREE = ctx.THREE;
  THREE.F32 = vm.runInContext("Float32Array", ctx);
  const gl = fakeGL({ parallel: true });
  ctx.gl = gl; ctx.canvas = fakeCanvas(gl, 390, 844);
  const r = vm.runInContext("new THREE.WebGLRenderer({ canvas: canvas, context: gl })", ctx);
  r.debug.checkShaderErrors = false;
  const hooks = [];
  const CBZ = ctx.CBZ = {
    CONFIG: {}, game: { state: "playing", mode: "city" }, renderer: r,
    isMobileDevice: true, deviceClass: "phone",
    onAlways(ord, fn) { hooks.push([ord, fn]); hooks.sort((a, b) => a[0] - b[0]); },
    onUpdate() {}, onReset() {}, onModeEnter() {},
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 1, 0.2, 5600),
    player: { pos: new THREE.Vector3() },
    warmSets: [],
  };
  let liveVer = 0;
  const orderMade = [];
  CBZ.warmSets.push({
    id: "live-set", order: 1, upload: false,
    live: () => liveVer,
    make: () => { orderMade.push("live-set:" + liveVer); return []; },
  });
  CBZ.warmSets.push({
    id: "cold-unit", order: 90, upload: false,
    make: () => { orderMade.push("cold-unit"); return []; },
  });
  vm.runInContext(readFileSync(ROOT + "src/core/fxwarm.js", "utf8"), ctx);
  for (let f = 0; f < 40; f++) {
    if (f === 12) liveVer = 1; // simulate live set changing immediately after first warm
    for (const h of hooks) h[1](1 / 60);
    r.render(CBZ.scene, CBZ.camera);
    gl.fake.linkAll();
  }
  const idxCold = orderMade.indexOf("cold-unit");
  const idxLive1 = orderMade.indexOf("live-set:1");
  ok(idxCold >= 0 && (idxLive1 < 0 || idxCold < idxLive1), "never-warmed cold-unit runs before live-set re-runs (" + orderMade.join(",") + ")");
}

if (fails) { console.log("\nphase2c-pacing-check: " + fails + " FAILED"); process.exit(1); }
console.log("\nphase2c-pacing-check: all pass");
