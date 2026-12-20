// tools/memory-hygiene-check.mjs — plain node, no browser: verifies Phase 2B
// memory hygiene & cuts (batchForgetUnder, farcullForget, READ_TTL, FREE_DIST,
// freeStaticArrays gpuOnlyAttrs + surfacehit guard, waterfield Float32Array tiles,
// island_military FORT_INTERIORS phone deferral).
//
//   nice -n 10 node tools/memory-hygiene-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url).pathname;
const src = new Map();
const script = (f) => {
  let s = src.get(f);
  if (!s) src.set(f, s = new vm.Script(readFileSync(ROOT + f, "utf8"), { filename: f }));
  return s;
};

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

class MockWebGL2 {
  constructor() { this.deletedBuffers = []; this.waitFlags = []; }
  deleteBuffer(b) { this.deletedBuffers.push(b); }
  fenceSync() { return {}; }
  clientWaitSync(s, flags) { this.waitFlags.push(flags); return 37146; }
  deleteSync() {}
  bindBuffer() {}
  getBufferSubData() {}
}
MockWebGL2.prototype.SYNC_GPU_COMMANDS_COMPLETE = 37143;
MockWebGL2.prototype.SYNC_FLUSH_COMMANDS_BIT = 1;
MockWebGL2.prototype.ALREADY_SIGNALED = 37146;
MockWebGL2.prototype.CONDITION_SATISFIED = 37148;
MockWebGL2.prototype.COPY_READ_BUFFER = 36662;

function makeWorld(opts = {}) {
  const deviceClass = opts.deviceClass || "phone";
  const gl = opts.gl === false ? null : new MockWebGL2();
  const glAttr = new WeakMap();
  const deleted = gl ? gl.deletedBuffers : [];
  const clock = { t: 1000 };
  const ctx = vm.createContext({
    console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, WeakSet, WeakRef,
    Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Int8Array, Uint8ClampedArray,
    ArrayBuffer, Symbol, Error, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, queueMicrotask,
    performance: { now: () => clock.t },
    navigator: { userAgent: "node", maxTouchPoints: deviceClass === "phone" ? 5 : 0 },
    WebGL2RenderingContext: MockWebGL2,
  });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.__cbzGLAttr = glAttr;
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.requestAnimationFrame = () => {};
  ctx.location = { search: "" };
  ctx.document = {
    hidden: false, readyState: "complete", addEventListener() {},
    getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    createElement() { return { tagName: "CANVAS", width: 64, height: 64, style: {}, getContext: () => ({}) }; },
  };
  const run = (f) => script(f).runInContext(ctx);
  run("src/vendor/three.r187.js");
  const T = ctx.THREE;
  const scene = new T.Scene();
  const ups = [], always = [], landmasses = [];
  const player = { pos: new T.Vector3(opts.px ?? 0, 0, opts.pz ?? 0), driving: false, speed: 0 };
  const arenaRoot = new T.Group();
  arenaRoot.name = "city-root";
  scene.add(arenaRoot);
  ctx.CBZ = {
    CONFIG: { CITY_STREAM: true, CITY_FAR_CULL: true, BATCH_V2: true, FREE_STATIC_ARRAYS: true },
    WORLD_SEED: 90210,
    deviceClass,
    isMobileDevice: deviceClass !== "desktop",
    cityCullRadius: 280,
    game: { mode: "city", state: "playing", wanted: 0 },
    player,
    camera: new T.PerspectiveCamera(60, 1, 0.1, 2000),
    scene,
    renderer: gl ? { getContext: () => gl, shadowMap: {} } : null,
    colliders: [], platforms: [], losBlockers: [], cityPeds: [],
    city: { arena: { root: arenaRoot, center: { x: 0, z: 0 }, minX: -200, maxX: 200, minZ: -200, maxZ: 200, lots: [], shopLots: [], roads: [], regions: [], intersections: [] } },
    cmat: (c) => new T.MeshLambertMaterial({ color: c }),
    markCollidersDirty() {}, markPlatformsDirty() {}, isBuildingDown: () => false,
    onUpdate(ord, fn) { ups.push({ order: ord, fn }); },
    onAlways(ord, fn) { always.push({ order: ord, fn }); },
    addLandmass(fn, ord) { landmasses.push({ order: ord || 0, fn }); },
    sight() { return { far: 480, near: 259, detail: 296, reach: 700, build: 600, camFar: 5600, airborne: false, x: player.pos.x, y: player.pos.y + 1.6, z: player.pos.z, px: player.pos.x, pz: player.pos.z, eyeOff: 0, speed: player.speed }; },
    sightAhead() { return { hx: 0, hz: 1, speed: player.speed, lead: 0, x: player.pos.x, z: player.pos.z }; },
    seedStream() { let s = 12345; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; },
  };
  return { ctx, T, scene, arenaRoot, gl, glAttr, deleted, ups, always, landmasses, run, player, clock };
}

/* ---- 1. batchForgetUnder + READ_TTL + evictQ + lazyQueue/lazyLoose ------- */
console.log("-- 1. batchForgetUnder & READ_TTL");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  const { ctx, T, arenaRoot, glAttr, deleted, always } = w;
  const C = ctx.CBZ;

  // READ_TTL = 120 on mobile
  const geoGO = new T.BoxGeometry(1, 1, 1);
  const goBuf = {};
  const map = new Map();
  const nrm = geoGO.attributes.normal;
  map.set(nrm, { buffer: goBuf, type: 5126, version: nrm.version });
  glAttr.set(w.gl, map);
  nrm._cbzUploaded = true;
  C.gpuOnlyAttrs(geoGO, ["normal"]);
  const sweep = always.find((u) => Math.abs(u.order - 99.96) < 1e-4);
  ok(!!sweep, "batch goSweep registered at 99.96");
  sweep.fn(1 / 60);
  ok(nrm._cbzArr === null && nrm._cbzGone === true, "initial uploaded attribute dropped on goSweep");
  nrm.array = new Float32Array(nrm.count * 3);
  map.get(nrm).version = nrm.version;
  for (let i = 0; i < 129; i++) sweep.fn(1 / 60);
  ok(nrm._cbzArr === null && nrm._cbzGone === true, "mobile READ_TTL=120 drops stale read-back copy cleanly before 480 frames");

  // batchForgetUnder cleans groupRanges, wallSlices, _stash.glBuf, lazyQueue, lazyLoose, evictQ
  const sub = new T.Group();
  const gNear = new T.Group(); gNear.userData.bld = true;
  const gFar = new T.Group(); gFar.userData.bld = true;
  const m1 = new T.Mesh(new T.BoxGeometry(2, 2, 2), C.cmat(0xaaaaaa));
  const m2 = new T.Mesh(new T.BoxGeometry(2, 2, 2), C.cmat(0xaaaaaa));
  m1.name = "wall-1"; m2.name = "wall-2";
  gNear.add(m1, m2);
  sub.add(gNear, gFar);
  arenaRoot.add(sub);
  C.losBlockers.push(m1);

  const bNear = { group: gNear, bld: true, ox: 0, oz: 0, h: 4 };
  const bFar = { group: gFar, bld: true, ox: 500, oz: 500, h: 4 };
  let furnRan = false;
  C.cityLazyInteriorReset(arenaRoot);
  C.cityQueueLazyInterior(bNear, 0, 0, () => {
    furnRan = true;
    const dec = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0x888888));
    gNear.add(dec);
  });
  C.cityQueueLazyInterior(bFar, 500, 500, () => {});
  C.batchStaticUnder(arenaRoot);
  // First lazyTick with LAZY_INTERIOR_MERGE = false furnishes bNear into lazyLoose
  // without immediately draining lazyLoose via lazyBatch on the same tick.
  const lazyUp = w.ups.find((u) => Math.abs(u.order - 38.1) < 1e-4);
  C.CONFIG.LAZY_INTERIOR_MERGE = false;
  lazyUp.fn(0.2);
  C.CONFIG.LAZY_INTERIOR_MERGE = true;
  const lazyBefore = C.lazyInteriorAudit();
  ok(furnRan && lazyBefore.queued === 1 && lazyBefore.loose === 1, "setup placed 1 in lazyQueue and 1 in lazyLoose");

  const stashBuf = { id: "gl-stash-1" };
  const fakeWallMesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0xbbbbbb));
  fakeWallMesh.name = "batch-wall";
  sub.add(fakeWallMesh);
  C.batchWallSliceSet(m1, { mesh: fakeWallMesh, start: 0, count: 6, _stash: { glBuf: stashBuf } });
  const rArr = C.batchRangesOf(gNear) || [];
  if (rArr.length) rArr[0]._stash = { glBuf: { id: "gl-stash-2" } };
  const deadGeo = new T.BoxGeometry(1, 1, 1);
  m2.geometry = deadGeo;
  C.batchQueueEvict(deadGeo, () => true, () => {});

  const nForgotten = C.batchForgetUnder(sub);
  ok(nForgotten >= 4, "batchForgetUnder visits and forgets subtree nodes (" + nForgotten + ")");
  eq(C.batchWallSliceOf(m1), null, "wallSlices entry deleted under forgotten root");
  eq(C.batchRangesOf(gNear), null, "groupRanges entry deleted under forgotten root");
  ok(deleted.includes(stashBuf), "GL stash buffer deleted via gl.deleteBuffer");
  ok(m1._cbzDead === true && m2._cbzDead === true, "meshes flagged _cbzDead");
  const lazyAfter = C.lazyInteriorAudit();
  eq(lazyAfter.queued, 0, "lazyQueue pruned on forget");
  eq(lazyAfter.loose, 0, "lazyLoose pruned on forget");
  const rbBefore = C.readbackStats.skipped;
  sweep.fn(1 / 60);
  const evPump = w.ups.find((u) => Math.abs(u.order - 99.95) < 1e-4);
  if (evPump) evPump.fn(1 / 60);
  eq(C.readbackStats.skipped, rbBefore, "evictQ pruned on forget so no skipped readback on freed geometry");

  // Eviction pump arms fence + polls with SYNC_FLUSH_COMMANDS_BIT and completes eviction
  const liveEvGeo = new T.BoxGeometry(1, 1, 1);
  liveEvGeo.attributes.position._cbzUploaded = true;
  C.gpuOnlyAttrs(liveEvGeo, ["normal"]);
  const nrmLive = liveEvGeo.attributes.normal;
  map.set(nrmLive, { buffer: {}, type: 5126, version: nrmLive.version });
  let evDone = 0;
  C.batchQueueEvict(liveEvGeo, () => true, () => { evDone++; });
  if (evPump) { evPump.fn(1 / 60); evPump.fn(1 / 60); evPump.fn(1 / 60); }
  ok(w.gl.waitFlags.includes(1), "evictPump polls fence with SYNC_FLUSH_COMMANDS_BIT");
  ok(evDone >= 1, "evictPump finishes queued eviction after signaled fence");

  // Persistent TIMEOUT_EXPIRED (e.g., synchronous S.step loop without IPC yield):
  // evictPump falls back cleanly after fenceAge >= 16 ticks and still drains eviction.
  const prevWait = w.gl.clientWaitSync;
  w.gl.clientWaitSync = function (s, flags) { this.waitFlags.push(flags); return 37147; };
  const liveEvGeo2 = new T.BoxGeometry(1, 1, 1);
  liveEvGeo2.attributes.position._cbzUploaded = true;
  C.gpuOnlyAttrs(liveEvGeo2, ["normal"]);
  const nrmLive2 = liveEvGeo2.attributes.normal;
  map.set(nrmLive2, { buffer: {}, type: 5126, version: nrmLive2.version });
  const doneBeforeTimeout = evDone;
  C.batchQueueEvict(liveEvGeo2, () => true, () => { evDone++; });
  if (evPump) for (let i = 0; i < 40; i++) evPump.fn(1 / 60);
  w.gl.clientWaitSync = prevWait;
  ok(evDone > doneBeforeTimeout, "evictPump drains queued eviction via bounded fenceAge fallback when clientWaitSync stays TIMEOUT_EXPIRED");
}

/* ---- 2. farcullForget ---------------------------------------------------- */
console.log("-- 2. farcullForget");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/farcull.js");
  const { ctx, T, arenaRoot, always, clock } = w;
  const C = ctx.CBZ;
  C.CONFIG.VIEW_SCOPE = false;
  const gFar = new T.Group();
  const mesh = new T.Mesh(new T.BoxGeometry(2, 2, 2), C.cmat(0x999999));
  gFar.position.set(1500, 0, 1500);
  gFar.add(mesh);
  arenaRoot.add(gFar);

  const farUp = always.find((u) => Math.abs(u.order - 3.6) < 1e-4);
  for (let i = 0; i < 6; i++) { clock.t += 300; farUp.fn(0.25); }
  eq(C.farcullHides(gFar), true, "far group was hidden by farcull before forget");
  C.farcullForget(gFar);
  eq(C.farcullHides(gFar), false, "farcullForget removes node from hidByUs");
}

/* ---- 3. citystream freeStaticArrays (gpuOnlyAttrs), freeJob, FREE_DIST --- */
console.log("-- 3. citystream freeStaticArrays, freeJob & FREE_DIST");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/core/farcull.js");
  w.run("src/core/citystream.js");
  const { ctx, T, arenaRoot } = w;
  const C = ctx.CBZ;

  const box = new T.Group();
  const propMesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0xcccccc));
  const losMesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0xcccccc));
  const colMesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0xcccccc));
  const sharedGeo = new T.BoxGeometry(1, 1, 1); sharedGeo._shared = true;
  const sharedMesh = new T.Mesh(sharedGeo, C.cmat(0xcccccc));
  const dupGeo = new T.BoxGeometry(1, 1, 1);
  const dupMesh1 = new T.Mesh(dupGeo, C.cmat(0xcccccc));
  const dupMesh2 = new T.Mesh(dupGeo, C.cmat(0xcccccc));
  const carveMesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0xcccccc));
  carveMesh.userData.carveable = true;
  const dynGroup = new T.Group(); dynGroup.userData.dynamic = true;
  const dynMesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0xcccccc));
  dynGroup.add(dynMesh);
  box.add(propMesh, losMesh, colMesh, sharedMesh, dupMesh1, dupMesh2, carveMesh, dynGroup);
  arenaRoot.add(box);
  C.losBlockers.push(losMesh);
  C.colliders.push({ minX: 0, maxX: 1, minZ: 0, maxZ: 1, ref: colMesh });

  const freedN = C.freeStaticArrays(box);
  ok(freedN > 0, "freeStaticArrays processed streamed phone static meshes (" + freedN + " attrs)");
  ok(!propMesh.geometry.attributes.position._cbzGO, "plain static prop keeps position CPU-readable (zero readback stall)");
  ok(propMesh.geometry.attributes.normal._cbzGO === true, "plain static prop marks normal gpuOnlyAttrs");
  eq(propMesh.geometry._cbzFreed, undefined, "gpuOnlyAttrs-only mesh does NOT falsely set _cbzFreed");
  ok(!losMesh.geometry.attributes.position._cbzGO && losMesh.geometry.attributes.normal._cbzGO === true,
    "LOS mesh keeps position CPU-readable while marking normal gpuOnlyAttrs");
  ok(!colMesh.geometry.attributes.position._cbzGO && colMesh.geometry.attributes.normal._cbzGO === true,
    "collider ref keeps position CPU-readable while marking normal gpuOnlyAttrs");
  ok(!sharedGeo.attributes.normal._cbzGO, "_shared static geometry skipped by freeStaticArrays");
  ok(!dupGeo.attributes.normal._cbzGO, "unflagged geometry referenced by >=2 meshes skipped by freeStaticArrays");
  ok(!carveMesh.geometry.attributes.normal._cbzGO, "carveable geometry skipped by freeStaticArrays");
  ok(!dynMesh.geometry.attributes.normal._cbzGO, "dynamic subtree skipped by freeStaticArrays");

  function testFreeDist(deviceClass, xTest) {
    const wD = makeWorld({ deviceClass, px: 0, pz: 0 });
    wD.run("src/core/slice.js");
    wD.run("src/core/citystream.js");
    const { ctx: c2, T: T2, arenaRoot: ar2, ups, clock } = wD;
    c2.CBZ.streamBegin(0, 0);
    c2.CBZ.sliceAt({ minX: xTest - 10, maxX: xTest + 10, minZ: -10, maxZ: 10 }, () => {
      const g = new T2.Group();
      g.position.set(xTest, 0, 0);
      g.add(new T2.Mesh(new T2.BoxGeometry(2, 2, 2), c2.CBZ.cmat(0xaaaaaa)));
      ar2.add(g);
    }, { name: "test-job" });
    const job = c2.CBZ.streamJobs[0];
    const tick = ups.find((u) => Math.abs(u.order - 0.05) < 1e-4);
    wD.player.pos.set(xTest, 0, 0);
    for (let i = 0; i < 10 && job.state !== "built"; i++) { clock.t += 200; tick.fn(0.2); }
    eq(job.state, "built", deviceClass + " test job builds near player");
    const kr = c2.CBZ.slice.keepR();
    wD.player.pos.set(xTest + 10 + kr + 550, 0, 0);
    for (let i = 0; i < 20; i++) { clock.t += 200; tick.fn(0.2); }
    return job.state;
  }
  eq(testFreeDist("phone", 2000), "queued", "phone frees parked job at keepR+550 (FREE_DIST=400)");
  eq(testFreeDist("desktop", 2000), "parked", "desktop keeps parked job at keepR+550 (FREE_DIST=700)");
}

/* ---- 4. surfacehit.js skips GPU-only dropped attributes ------------------- */
console.log("-- 4. surfacehit.js gpuOnlyAttrs safety");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/systems/surfacehit.js");
  const { ctx, T, arenaRoot, ups, clock } = w;
  const C = ctx.CBZ;
  const m = new T.Mesh(new T.BoxGeometry(4, 4, 4), C.cmat(0x888888));
  arenaRoot.add(m);
  let getterRead = 0;
  const pa = m.geometry.attributes.position;
  pa._cbzGO = true; pa._cbzArr = null;
  Object.defineProperty(pa, "array", {
    configurable: true,
    get() { getterRead++; return new Float32Array(pa.count * 3); },
  });
  const shUp = ups.find((u) => Math.abs(u.order - 39.2) < 1e-4) || ups.find((u) => u.order > 38 && u.order < 40);
  if (shUp) for (let i = 0; i < 6; i++) { clock.t += 50; shUp.fn(0.05); }
  const hit = C.surfaceHit(0, 10, 0, 0, -1, 0, 30);
  eq(hit, null, "surfaceHit ignores mesh whose GPU-only position was dropped");
  eq(getterRead, 0, "surfaceHit never touches .array getter when _cbzGO && !_cbzArr");
}

/* ---- 5. waterfield.js uses Int16Array(256) on phone & Float32Array(64) on desktop --- */
console.log("-- 5. waterfield.js Int16Array / Float32Array coast tiles");
{
  const wMob = makeWorld({ deviceClass: "phone" });
  let seenInt16_256 = false;
  let seenFloat64_64 = false;
  const OrigI16 = wMob.ctx.Int16Array;
  const OrigF64M = wMob.ctx.Float64Array;
  wMob.ctx.Int16Array = function (n) {
    if (n === 256) seenInt16_256 = true;
    return new OrigI16(n);
  };
  wMob.ctx.Float64Array = function (n) {
    if (n === 64) seenFloat64_64 = true;
    return new OrigF64M(n);
  };
  wMob.run("src/city/waterfield.js");
  wMob.ctx.CBZ.city.arena.mapTerrain = { shoreAt: (x, z) => x * 0.1 + z * 0.1 };
  const sM = wMob.ctx.CBZ.waterField.shoreAt(12, 20);
  ok(Number.isFinite(sM), "phone waterField.shoreAt returns finite value (" + sM.toFixed(3) + ")");
  ok(seenInt16_256 && !seenFloat64_64, "phone coastTile allocates Int16Array(256) instead of Float64Array(64)");

  const wDesk = makeWorld({ deviceClass: "desktop" });
  let seenFloat32 = false;
  const OrigF32 = wDesk.ctx.Float32Array;
  wDesk.ctx.Float32Array = function (n) {
    if (n === 64) seenFloat32 = true;
    return new OrigF32(n);
  };
  wDesk.run("src/city/waterfield.js");
  wDesk.ctx.CBZ.city.arena.mapTerrain = { shoreAt: (x, z) => x * 0.1 + z * 0.1 };
  const sD = wDesk.ctx.CBZ.waterField.shoreAt(12, 20);
  ok(Number.isFinite(sD), "desktop waterField.shoreAt returns finite value (" + sD.toFixed(3) + ")");
  ok(seenFloat32, "desktop coastTile allocates Float32Array(64)");
}

/* ---- 6. island_military.js FORT_INTERIORS phone deferral ------------------ */
console.log("-- 6. island_military.js FORT_INTERIORS deferral");
{
  const w = makeWorld({ deviceClass: "phone", px: 0, pz: 0 });
  const fitCalls = [];
  w.ctx.CBZ.baseFitout = {
    shell(b, id) { fitCalls.push("shell:" + id); },
    towerCab() { fitCalls.push("towerCab"); },
    shed() { fitCalls.push("shed"); },
    hangar() { fitCalls.push("hangar"); },
  };
  w.ctx.CBZ.basePlan = () => ({
    build: [{ kind: "tower", id: "t1", x: 0, z: 0 }, { kind: "hangar", id: "h1", x: 40, z: 0, w: 20, d: 20 }],
    stands: [], marks: {}, anchors: { hq: { x: 0, z: 0 }, armory: { x: 0, z: 6 }, flag: { x: 0, z: 10 }, parade: { x: 0, z: 20 }, barracks: { x: 0, z: -20 }, motorPool: { x: 20, z: 0 } },
    keepOut: { x0: -20, x1: 20, z0: -20, z1: 20 }, apron: { x0: 10, x1: 50, z0: -20, z1: 20 },
    runway: { x: 0, z: 0, len: 100, w: 20 }, taxi: [],
    hx: 200, hz: 200,
  });
  w.ctx.CBZ.baseKit = {
    raiseSteps: function* () {
      return {
        ground: new w.T.Mesh(new w.T.BoxGeometry(10, 1, 10), w.ctx.CBZ.cmat(0x555555)),
        towers: [],
        tower: { cab: { x: 0, y: 10, z: 0, r: 3, well: null } },
        buildings: { hq: { group: new w.T.Group() }, ops: { group: new w.T.Group() } },
      };
    },
  };
  w.ctx.CBZ.flags = { pole() {} };
  w.ctx.CBZ.carParks = { register() {} };
  w.ctx.CBZ.registerCityRegion = () => ({});
  w.ctx.CBZ.registerNoSpawnZone = () => {};
  w.ctx.CBZ.registerWorkAnchor = () => {};
  let fortBuilder = null;
  w.ctx.CBZ.addLandmass = (fn) => {
    if (typeof fn === "function" && typeof fn.steps === "function") fortBuilder = fn;
  };
  w.run("src/core/slice.js");
  w.run("src/core/citystream.js");
  w.run("src/city/island_military.js");
  ok(!!fortBuilder && typeof fortBuilder.steps === "function", "island_military registers .steps builder");
  w.ctx.CBZ.streamBegin(-210, -700);
  w.ctx.CBZ.streamQueueBuilder("lm:island_military.js", { cells: [[-2, -2]] }, fortBuilder, null);
  const job = w.ctx.CBZ.streamJobs.find((j) => j.name === "lm:island_military.js");
  const st = w.ups.find((u) => Math.abs(u.order - 0.05) < 1e-4);
  const garTick = w.ups.find((u) => Math.abs(u.order - 38.7) < 1e-4);

  w.player.pos.set(-210, 0, -700);
  for (let i = 0; i < 40 && job.state !== "built"; i++) { w.clock.t += 200; st.fn(0.2); }
  eq(job.state, "built", "fort builds on phone when 410m away");
  garTick.fn(1 / 60);
  eq(fitCalls.length, 0, "baseFitout deferred when player is > 220m away (" + fitCalls.length + ")");

  w.player.pos.set(-620, 0, -700); // CEN_X=-620, CEN_Z=-700 when worldOff default is {dx:0,dz:0}
  garTick.fn(1 / 60);
  eq(fitCalls.length, 1, "first garrisonTick inside 220m builds exactly 1 deferred interior");
  for (let i = 0; i < 10; i++) garTick.fn(1 / 60);
  eq(fitCalls.length, 4, "all 4 deferred interiors built once inside 220m (" + fitCalls.join(",") + ")");
}

if (fails) { console.log("\nmemory-hygiene-check: " + fails + " FAILED"); process.exit(1); }
console.log("\nmemory-hygiene-check: all pass");
