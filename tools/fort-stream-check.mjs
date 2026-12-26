// tools/fort-stream-check.mjs — plain node, no browser: Fort Brandt stepped
// streaming (ip/one-frame-builds: world/basekit.js raiseSteps,
// city/island_military.js fortSteps + single garrison tick, core/citystream.js
// STREAM_BUILDER_STEPS / STREAM_STEP_CHECKPOINT / STREAM_URGENT_STEPS).
//
//   nice -n 10 node tools/fort-stream-check.mjs
import { steps, stepped } from "./lib/steps-stub.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url).pathname;
const src = new Map();
const script = (f) => { let s = src.get(f); if (!s) src.set(f, s = new vm.Script(readFileSync(ROOT + f, "utf8"), { filename: f })); return s; };

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

function ctx2d(c) {
  const base = { canvas: c, getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; }, measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; }, createPattern() { return {}; } };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return function () {}; }, set(t, k, v) { t[k] = v; return true; } });
}

function makeWorld(opts) {
  opts = opts || {};
  const clock = { t: 1000 };
  const ctx = vm.createContext({ console, queueMicrotask, setTimeout, clearTimeout, Uint8ClampedArray, Float32Array, Float64Array, Int32Array, Uint16Array, Uint32Array });
  ctx.window = ctx; ctx.self = ctx;
  for (const [k, v] of [["performance", { now: () => clock.t }], ["navigator", { userAgent: "node", maxTouchPoints: 0 }]])
    Object.defineProperty(ctx, k, { value: v, configurable: true, writable: true });
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.requestAnimationFrame = () => {};
  ctx.location = { search: "" };
  ctx.innerWidth = 390; ctx.innerHeight = 844; ctx.devicePixelRatio = 1;
  ctx.document = { readyState: "complete", addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    body: { appendChild() {} }, head: { appendChild() {} },
    createElement() { return { width: 300, height: 150, style: {}, getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } }; } };
  const run = (f) => script(f).runInContext(ctx);
  run("src/vendor/three.r187.js");
  const T = ctx.THREE;
  const ups = [], mats = new Map(), lm = [];
  const P = { pos: new T.Vector3(opts.spawn[0], 0, opts.spawn[1]), _aircraft: null, driving: false, speed: 0, hx: 1, hz: 0 };
  const cmat = (c, o) => { o = o || {}; const k = c + "|" + (o.emissive || 0) + "|" + (o.ei || 0); let m = mats.get(k); if (!m) { m = new T.MeshLambertMaterial({ color: c, emissive: o.emissive || 0 }); m._shared = true; mats.set(k, m); } return m; };
  let pedSeq = 0, despawned = 0, flushCalls = 0;
  const C = ctx.CBZ = { steps, stepped, pacer: () => () => false,
    CONFIG: Object.assign({ CITY_STREAM: true, STREAM_COMPACT: false }, opts.config || {}),
    WORLD_SEED: 90210,
    worldOff: key => key === "military" ? { dx: -2540, dz: -1650 } : { dx: 0, dz: 0 },
    deviceClass: opts.phone === false ? "desktop" : "phone",
    isMobileDevice: opts.phone !== false,
    colliders: [], platforms: [], losBlockers: [], cityPeds: [],
    game: { mode: "city", state: "playing", wanted: 0 }, player: P,
    mat: cmat, cmat: cmat, boxGeom: (w, h, d) => new T.BoxGeometry(w, h, d),
    hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
    onUpdate(o, f) { ups.push({ order: o, fn: f }); }, onAlways() {},
    addLandmass(fn, order) { lm.push({ fn, order }); },
    milModels: { load: () => Promise.resolve([]), has: () => false },
    markCollidersDirty() {}, markPlatformsDirty() {}, isBuildingDown: () => false,
    registerCityRegion(city, r) { (city.regions = city.regions || []).push(r); return r; },
    registerNoSpawnZone(city, z) { (city.noSpawn = city.noSpawn || []).push(z); },
    registerWorkAnchor(a) { (C._workAnchors = C._workAnchors || []).push(a); },
    cityFlushPools() { flushCalls++; },
    cityScatterInRegion(reg, count, rng) {
      const out = [];
      for (let i = 0; i < count; i++) out.push({ x: (reg.minX + reg.maxX) / 2 + (rng() - 0.5) * 80, z: (reg.minZ + reg.maxZ) / 2 + (rng() - 0.5) * 80 });
      return out;
    },
    cityMakePed(x, z, rng, opts) {
      const g = new T.Group(); g.position.set(x, 0, z);
      return { id: ++pedSeq, pos: new T.Vector3(x, 0, z), group: g, dead: false, char: { parts: { ra: { rotation: { x: 0, z: 0 } }, la: { rotation: { x: 0, z: 0 } } } }, target: new T.Vector3(), state: "idle" };
    },
    cityDespawnPed(t) {
      despawned++;
      const i = C.cityPeds.indexOf(t);
      if (i >= 0) C.cityPeds.splice(i, 1);
      if (t.group && t.group.parent) t.group.parent.remove(t.group);
    },
    sight() { return { far: 480, near: 259, detail: 296, reach: 700, build: 600, camFar: 5600, airborne: !!P._aircraft, x: P.pos.x, y: P.pos.y + 1.6, z: P.pos.z, px: P.pos.x, pz: P.pos.z, eyeOff: 0, speed: P.speed }; },
    sightAhead(T2) { return { hx: P.hx, hz: P.hz, speed: P.speed, lead: 0, x: P.pos.x, z: P.pos.z }; },
  };
  C.scene = new T.Scene(); C.camera = new T.PerspectiveCamera(60, 390 / 844, 0.2, 5600);
  run("src/core/seed.js");
  run("src/core/slice.js");
  run("src/core/citystream.js");
  run("src/core/staticfreeze.js");
  run("src/core/batch.js");
  run("src/city/localinst.js");
  const unit = new T.BoxGeometry(1, 1, 1);
  C.cityMakeBuilding = function (root, x, z, w, d, storeys, color) {
    clock.t += 4;
    const h = storeys * 3.2, g = new T.Group(); g.position.set(x, 0, z);
    const b = { group: g, ox: x, oz: z, w, d, h, storeys, wallColor: color };
    g.userData.bld = b;
    const wall = new T.Mesh(unit, cmat(color)); wall.position.set(0, h / 2, 0); wall.scale.set(w, h, d); g.add(wall);
    C.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, ref: wall, y0: 0, y1: h });
    C.losBlockers.push(wall);
    root.add(g);
    return b;
  };
  C.baseFitout = {
    shell(b) { clock.t += 1; },
    towerCab() {},
    shed() {},
    hangar() {},
  };
  C.flags = { pole(root, o) { const m = new T.Mesh(unit, cmat(0xffffff)); m.position.set(o.x, o.y, o.z); root.add(m); } };
  C.carParks = { register() {} };
  run("src/world/basekit.js");
  run("src/city/island_military.js");

  const root = new T.Group(); C.scene.add(root);
  const city = { root, minX: -165, maxX: 165, minZ: -865, maxZ: -535, center: { x: 0, z: -700 }, roads: [], lots: [], shopLots: [], regions: [], intersections: [] };
  C.city = { arena: city };
  C.streamBegin(opts.spawn[0], opts.spawn[1]);
  const fortBuilder = lm.find((x) => x.order === 22).fn;

  function tick(dt) {
    clock.t += 16;
    const sorted = ups.slice().sort((a, b) => a.order - b.order);
    for (const u of sorted) u.fn(dt || 1 / 60);
  }
  function stats(under) {
    let meshes = 0, verts = 0;
    (under || root).traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      const p = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
      if (p) verts += p.count * (o.isInstancedMesh ? o.count : 1);
    });
    return { meshes, verts, cols: C.colliders.length, regions: city.regions.length, los: C.losBlockers.length };
  }
  return { C, T, P, root, city, ups, fortBuilder, tick, stats, clock, getDespawned: () => despawned, getFlushCalls: () => flushCalls };
}

/* ---- 1. Whole build vs Stepped build equivalence ------------------------- */
console.log("-- 1. Whole build vs Stepped build equivalence");
const wWhole = makeWorld({ spawn: [-3160, -2350] });
wWhole.fortBuilder(wWhole.city);
const gWhole = wWhole.C.fortBrandtGarrison();
// The stepped build has passed the gate controller on its completion
// tick. Compare both sets of solids after that controller has run.
wWhole.tick(1/60);
const sWhole = wWhole.stats();
eq(gWhole.authored, 44, "whole build authors 44 garrison soldiers");
eq(gWhole.standing, 14, "whole build stands initial 14 soldiers at once");
ok(sWhole.meshes > 20 && sWhole.verts > 500 && sWhole.cols > 40, `whole build produced real base (${sWhole.meshes} meshes, ${sWhole.verts} verts, ${sWhole.cols} cols)`);

const wStep = makeWorld({ spawn: [0, -700] });
const fortRect = { minX: -3400, maxX: -2900, minZ: -2600, maxZ: -2100 };
wStep.C.streamQueueBuilder("lm:island_military.js", { cells: [[-8, -6]] }, wStep.fortBuilder, null);
const fortJob = () => wStep.C.streamJobs.find((j) => j.name === "lm:island_military.js");
ok(!!fortJob() && typeof wStep.fortBuilder.steps === "function", "fortBuilder publishes .steps and queues as lm:island_military.js");

/* ---- 2. Incremental arrival, held out until whole, clock-paced --------- */
console.log("-- 2. Incremental arrival, one piece per frame, held out of scene and LOS");
{
  const jf = fortJob();
  const origGen = jf.gen;
  jf.gen = function () {
    const it = origGen.apply(this, arguments);
    return { next() { wStep.clock.t += 45; return it.next(); } };
  };
}
wStep.P.pos.set(-3160, 0, -2350);
let stepFrames = 0, seenWhileBuilding = false, losWhileBuilding = false;
for (let i = 0; i < 120 && fortJob().state !== "built"; i++) {
  const j = fortJob();
  wStep.tick(i === 0 ? 0.15 : 1 / 60);
  stepFrames++;
  if (j.state === "building") {
    const heldTops = j._acc && j._acc.objs ? j._acc.objs : [];
    for (const it of heldTops) if (it.o.parent) seenWhileBuilding = true;
    // verify no held object's mesh sits in CBZ.losBlockers while building
    const topSet = new Set(heldTops.map((it) => it.o));
    for (const m of wStep.C.losBlockers) {
      for (let p = m; p; p = p.parent) if (topSet.has(p)) losWhileBuilding = true;
    }
  }
}
eq(fortJob().state, "built", "stepped fort finishes building");
ok(stepFrames > 5, `arrived over ${stepFrames} frames instead of 1 frame`);
ok(!seenWhileBuilding, "held tops stayed out of scene while building");
ok(!losWhileBuilding, "held LOS blockers stayed out of CBZ.losBlockers while building");

const sStep = wStep.stats();
eq(sStep.meshes, sWhole.meshes, "stepped build produces identical mesh count (" + sStep.meshes + ")");
eq(sStep.verts, sWhole.verts, "stepped build produces identical vertex count (" + sStep.verts + ")");
eq(sStep.cols, sWhole.cols, "stepped build produces identical collider count (" + sStep.cols + ")");
eq(sStep.regions, sWhole.regions, "stepped build produces identical region count (" + sStep.regions + ")");

/* ---- 3. Garrison pacing & single 38.7 updater across free + rebuild ---- */
console.log("-- 3. Garrison pacing, despawn on free, single 38.7 updater");
eq(wStep.ups.filter((u) => u.order === 38.7).length, 1, "exactly one 38.7 updater registered");
const g0 = wStep.C.fortBrandtGarrison();
eq(g0.authored, 44, "stepped build authors 44 garrison specs");
eq(g0.standing, 1, "first garrison tick stands 1 soldier under FORT_TROOP_PACE");
for (let i = 0; i < 60; i++) wStep.tick(1 / 60);
const gFull = wStep.C.fortBrandtGarrison();
eq(gFull.standing, 44, "all 44 soldiers standing after 60 ticks");
eq(wStep.C.cityPeds.length, 44, "cityPeds holds 44 soldiers");

// Free the fort job (player flies far away) -> garrison must leave and not respawn
wStep.P.pos.set(0, 0, -700);
// Force free via cityStreamParkAllForEscape or moving far & ticking
wStep.C.cityStreamParkAllForEscape();
// Wait past FREE_DIST or tick stream until freed
for (let i = 0; i < 40; i++) wStep.tick(0.2);
// Note: cityStreamParkAllForEscape parks, while freeing runs when > keepR + HYST + FREE_DIST
eq(fortJob().state, "queued", "far away, fort job is freed back to queued");
wStep.tick(1 / 60);
const gFreed = wStep.C.fortBrandtGarrison();
eq(gFreed.standing, 0, "after free, 0 garrison soldiers stand");
eq(wStep.C.cityPeds.length, 0, "cityPeds has 0 leftover garrison soldiers after free");
eq(gFreed.left, 44, "all 44 left cleanly");
for (let i = 0; i < 20; i++) wStep.tick(1 / 60);
eq(wStep.C.cityPeds.length, 0, "ticking after free never respawns soldiers on an unbuilt base");

// Rebuild a second time: still only ONE 38.7 updater
wStep.P.pos.set(-3160, 0, -2350);
for (let i = 0; i < 120 && fortJob().state !== "built"; i++) wStep.tick(0.2);
eq(fortJob().state, "built", "second fort build completes");
eq(wStep.ups.filter((u) => u.order === 38.7).length, 1, "still only one 38.7 updater after second build");

/* ---- 4. STREAM_STEP_CHECKPOINT + STREAM_URGENT_STEPS ------------------- */
console.log("-- 4. STREAM_STEP_CHECKPOINT and STREAM_URGENT_STEPS");
{
  const w = makeWorld({ spawn: [0, 0] });
  const r1 = { minX: 600, maxX: 660, minZ: -30, maxZ: 30 };
  const r2 = { minX: 550, maxX: 580, minZ: -20, maxZ: 20 }; // near player after move, built immediately
  let j1Built = 0, j2Built = 0;
  const steps = [];
  for (let i = 0; i < 6; i++) {
    steps.push(() => {
      const m = new w.T.Mesh(new w.T.BoxGeometry(1, 1, 1), w.C.cmat(0xaaaaaa));
      w.root.add(m);
      w.C.losBlockers.push(m);
      j1Built++;
    });
  }
  const j1 = w.C.sliceAt(r1, steps, { name: "stepped-cell" });
  eq(j1.state, "queued", "stepped-cell outside keep starts queued");
  w.P.pos.set(520, 0, 0);
  // 1 frame: j1 enters building at stepI < 6
  w.tick(0.016);
  // Ensure j1 is mid-step (clock advanced 0, so share ran all steps unless clock advances inside step)
  const w2 = makeWorld({ spawn: [0, 0] });
  const steps2 = [];
  for (let i = 0; i < 6; i++) {
    steps2.push(() => {
      w2.clock.t += 12; // exceed share & URGENT_BUDGET_MS per step!
      const m = new w2.T.Mesh(new w2.T.BoxGeometry(1, 1, 1), w2.C.cmat(0xaaaaaa));
      w2.root.add(m);
      w2.C.losBlockers.push(m);
    });
  }
  const jA = w2.C.sliceAt({ minX: 600, maxX: 660, minZ: -20, maxZ: 20 }, steps2, { name: "stepped-A" });
  w2.P.pos.set(590, 0, 0);
  w2.tick(0.15); // starts jA, runs 1 step (>10ms), leaves jA in "building"
  eq(jA.state, "building", "stepped-A pauses mid-build when step > share");
  const losHeld = jA._acc.los.length;
  eq(losHeld, jA.stepI, "held LOS blockers match steps run (" + losHeld + ")");
  // Now trigger an urgent in-view job while jA is building -> triggers checkpoint(jA)!
  const cp0 = w2.C.streamStats.checkpoints || 0;
  const jB = w2.C.sliceAt({ minX: 550, maxX: 580, minZ: -10, maxZ: 10 }, () => { j2Built++; }, { name: "urgent-B" });
  w2.tick(0.15);
  ok((w2.C.streamStats.checkpoints || 0) > cp0, "checkpoint fired when another job captured mid-step");
  // After checkpoint, jA's held tops and LOS blockers must STILL be held (not left in scene/losBlockers)
  if (jA.state === "building") {
    ok(jA._acc.objs.every((it) => !it.o.parent), "after checkpoint, jA's tops remain held out of scene");
    eq(jA._acc.los.length, jA.stepI, "after checkpoint, jA's LOS blockers remain held");
  }
  // Test STREAM_URGENT_STEPS: an in-view stepped job runs stepped rather than synchronous whole build
  const w3 = makeWorld({ spawn: [0, 0] });
  const uSteps = [];
  for (let i = 0; i < 6; i++) uSteps.push(() => { w3.clock.t += 12; });
  const jU = w3.C.sliceAt({ minX: 600, maxX: 660, minZ: -20, maxZ: 20 }, uSteps, { name: "urgent-stepped" });
  w3.P.pos.set(590, 0, 0);
  w3.tick(0.15);
  eq(jU.state, "building", "STREAM_URGENT_STEPS: in-view stepped job steps incrementally instead of finishing in 1 frame");
  for (let i = 0; i < 20 && jU.state !== "built"; i++) w3.tick(0.016);
  eq(jU.state, "built", "STREAM_URGENT_STEPS: finishes over subsequent frames");
}

console.log(fails ? `\n${fails} FAIL` : "\nfort-stream-check: all pass");
process.exit(fails ? 1 : 0);
