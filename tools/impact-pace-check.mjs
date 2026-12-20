// tools/impact-pace-check.mjs — plain node, no browser: blast work pacing & worth
// gates (ip/impact-frames pass 2): CBZ.impact.later, BLAST_GLASS_PACE +
// GLASS_BURST_BUDGET, DEBRIS_WORTH, BLAST_PROP_PACE, BLAST_CRATER_PACE,
// BLAST_RECORD_PACE.
//
//   nice -n 10 node tools/impact-pace-check.mjs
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

function makeEnv(opts) {
  opts = opts || {};
  const clock = { t: 1000 };
  const ctx = vm.createContext({ console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Float32Array, Uint16Array, Uint32Array, Int32Array, Uint8Array, Float64Array, ArrayBuffer, Symbol, Error, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise, setTimeout, clearTimeout, queueMicrotask });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  for (const [k, v] of [["performance", { now: () => clock.t }], ["navigator", { userAgent: "node", maxTouchPoints: 5 }]])
    Object.defineProperty(ctx, k, { value: v, configurable: true, writable: true });
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.requestAnimationFrame = () => {};
  ctx.location = { search: "" }; ctx.innerWidth = 390; ctx.innerHeight = 844; ctx.devicePixelRatio = 2;
  ctx.document = {
    readyState: "complete", addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    body: { appendChild() {} }, head: { appendChild() {} },
    createElement() { return { width: 300, height: 150, style: {}, getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } }; },
    createElementNS() { return { style: {} }; },
  };
  const run = (f) => script(f).runInContext(ctx);
  run("src/vendor/three.r187.js");
  const T = ctx.THREE;
  const ups = [], mats = new Map();
  const cmat = (c, o) => { o = o || {}; const k = c + "|" + (o.emissive || 0); let m = mats.get(k); if (!m) { m = new T.MeshLambertMaterial({ color: c, emissive: o.emissive || 0 }); m._shared = true; mats.set(k, m); } return m; };
  const C = ctx.CBZ = {
    CONFIG: Object.assign({}, opts.config || {}),
    WORLD_SEED: 90210,
    deviceClass: opts.phone === false ? "desktop" : "phone",
    isMobileDevice: opts.phone !== false,
    colliders: [], platforms: [], losBlockers: [], cityPeds: [], cityMedics: [], cityCops: [],
    game: { mode: opts.mode || "city", state: "playing", wanted: 0 },
    player: { pos: new T.Vector3(0, 0, 0), dead: false },
    mat: cmat, cmat: cmat, boxGeom: (w, h, d) => new T.BoxGeometry(w, h, d),
    hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
    onUpdate(o, f) { ups.push({ order: o, fn: f }); }, onAlways() {},
    addLandmass() {},
    markCollidersDirty() {}, markPlatformsDirty() {}, colliderRemove() {},
    colliderAdd() {}, colliderQuery() { return []; }, queryCollidersNear() { return []; },
    isBuildingDown: () => false,
    camera: new T.PerspectiveCamera(60, 390 / 844, 0.2, 5600),
    renderer: { domElement: { height: 844, width: 390 } },
    scene: new T.Scene(),
    city: { arena: { root: new T.Group(), minX: -100, maxX: 100, minZ: -100, maxZ: 100, center: { x: 0, z: 0 }, xLines: [], zLines: [], roads: [], lots: [], intersections: [], regions: [], streetProps: [] } },
  };
  C.camera.position.set(0, 2, 10);
  C.scene.add(C.city.arena.root);
  function tick(dt) {
    clock.t += 16;
    const sorted = ups.slice().sort((a, b) => a.order - b.order);
    for (const u of sorted) u.fn(dt || 1 / 60);
  }
  return { ctx, C, T, clock, run, tick, ups };
}

/* ---- 1. CBZ.impact.later queue & WORK_MS budget ------------------------ */
console.log("-- 1. CBZ.impact.later queue & WORK_MS budget");
{
  const eNonCity = makeEnv({ mode: "escape" });
  eNonCity.run("src/systems/impactbus.js");
  ok(eNonCity.C.impact.later("crater", () => {}) === false, "later() returns false outside city mode");

  const e = makeEnv({ mode: "city" });
  e.run("src/systems/impactbus.js");
  let ran = 0;
  for (let i = 0; i < 10; i++) {
    const q = e.C.impact.later("test", () => { e.clock.t += 4; ran++; });
    if (!q) throw new Error("later returned false");
  }
  eq(e.C.impact.work.queued, 10, "10 jobs queued");
  eq(e.C.impact.work.pending, 10, "10 jobs pending before drain");
  eq(ran, 0, "0 jobs ran synchronously on queue");

  e.tick(1 / 60);
  eq(ran, 1, "first drain tick runs 1 slow job under WORK_MS=3 and stops");
  eq(e.C.impact.work.pending, 9, "9 pending after 1st drain tick");

  for (let i = 0; i < 12 && e.C.impact.work.pending > 0; i++) e.tick(1 / 60);
  eq(ran, 10, "all 10 queued jobs run across ticks");
  eq(e.C.impact.work.ran, 10, "work.ran counts all 10");
  eq(e.C.impact.work.dropped, 0, "0 jobs dropped");
}

/* ---- 2. DEBRIS_WORTH (unseen skip + full pool skip + takeSource) ------- */
console.log("-- 2. DEBRIS_WORTH unseen & full-pool gating");
{
  const e = makeEnv({ mode: "city" });
  e.run("src/systems/debris.js");
  e.C.camera.position.set(0, 2, 0);
  let cutCalled = 0;
  const farMesh = new e.T.Mesh(new e.T.BoxGeometry(0.15, 0.15, 0.15), e.C.cmat(0x888888));
  farMesh.position.set(0, 1, 500);
  farMesh.userData.shellCut = () => { cutCalled++; };
  const rUnseen = e.C.debris.shatter(farMesh, { optional: true, kind: "glass", seeSize: 0.12 });
  eq(rUnseen.skipped, "unseen", "sub-pixel distant optional shatter skipped as unseen");
  eq(farMesh.visible, false, "skipped optional source is hidden");
  eq(cutCalled, 1, "skipped optional source still invokes shellCut");
  eq(e.C.debris.worth.unseen, 1, "worth.unseen increments");

  // Fill phone LIVE_CAP (36) with nearby required shatters, then try optional
  for (let i = 0; i < 10; i++) {
    const m = new e.T.Mesh(new e.T.BoxGeometry(1, 1, 1), e.C.cmat(0x777777));
    m.position.set(i * 0.1, 1, 10);
    e.C.debris.shatter(m, { kind: "concrete", maxPieces: 6 });
  }
  const nearOpt = new e.T.Mesh(new e.T.BoxGeometry(1, 1, 1), e.C.cmat(0x999999));
  nearOpt.position.set(0, 1, 8);
  const rFull = e.C.debris.shatter(nearOpt, { optional: true, kind: "glass" });
  eq(rFull.skipped, "full", "near optional shatter skips when young LIVE_CAP is full");
  eq(nearOpt.visible, false, "full-skipped source is still hidden");
  ok(e.C.debris.worth.full >= 1, "worth.full increments");
}

/* ---- 3. BLAST_CRATER_PACE (deferred groundShaft via impact.later) ------ */
console.log("-- 3. BLAST_CRATER_PACE");
{
  const e = makeEnv({ mode: "city" });
  e.run("src/systems/impactbus.js");
  let dug = 0;
  e.C.groundShaftCanOpen = () => ({ ok: true });
  e.C.groundShaft = (x, z, o) => { dug++; return { x, z, gy: 0, r: o.r, dispose() {} }; };
  e.C.craterPenetrate = () => {};
  e.C.cityExplosion = () => {};
  e.run("src/systems/craters.js");
  e.tick(1 / 60); // installs craters wrapper at 28.4

  e.C.cityExplosion(10, 20, { power: 5, radius: 13 });
  eq(dug, 0, "blast frame digs 0 craters synchronously when BLAST_CRATER_PACE is on");
  ok(e.C.impact.work.pending >= 1, "crater dig queued on impact.later");
  e.tick(1 / 60);
  eq(dug, 1, "queued crater digs on following frame");

  e.C.CONFIG.BLAST_CRATER_PACE = false;
  e.C.cityExplosion(50, 60, { power: 5, radius: 13 });
  eq(dug, 2, "BLAST_CRATER_PACE=false restores synchronous dig");
}

/* ---- 4. BLAST_RECORD_PACE (1 sleeping ped record per drained job) ------ */
console.log("-- 4. BLAST_RECORD_PACE");
{
  const e = makeEnv({ mode: "city" });
  e.run("src/systems/impactbus.js");
  const farRecs = Array.from({ length: 5 }, (_, i) => ({ pos: new e.T.Vector3(i, 0, 0), dead: false }));
  const wakeCalls = [];
  e.C.cityRecordsWakeNear = (x, z, LR, cause, maxN) => {
    wakeCalls.push(maxN);
    let n = 0;
    const lim = maxN == null ? farRecs.length : maxN;
    while (farRecs.length && n < lim) {
      e.C.cityPeds.push(farRecs.pop());
      e.clock.t += 4;
      n++;
    }
    return n;
  };
  e.C.cityKillPed = (p) => { p.dead = true; };
  e.run("src/city/crashfx.js");

  e.C.cityExplosion(0, 0, { power: 2, radius: 12 });
  eq(e.C.cityPeds.length, 0, "blast frame wakes 0 far records synchronously");
  ok(e.C.impact.work.pending >= 1, "record wake queued on impact.later");
  let ticks = 0;
  for (let i = 0; i < 12 && (e.C.impact.work.pending > 0 || farRecs.length > 0); i++) {
    e.tick(1 / 60);
    ticks++;
  }
  ok(ticks >= 5, `5 far records paced across >=5 ticks (${ticks} ticks)`);
  eq(e.C.cityPeds.length, 5, "all 5 far records woken");
  ok(e.C.cityPeds.every((p) => p.dead), "all 5 woken far records killed");
  ok(wakeCalls.every((m) => m === 1), "each paced job wakes limit=1");
}

/* ---- 5. BLAST_GLASS_PACE & GLASS_BURST_BUDGET (buildings.js) ----------- */
console.log("-- 5. BLAST_GLASS_PACE & GLASS_BURST_BUDGET");
{
  const e = makeEnv({ mode: "city" });
  e.run("src/systems/stairs.js");
  e.run("src/city/buildings_civic.js");
  e.run("src/city/buildings.js");
  let shatters = 0;
  const shatterOrder = [];
  e.C.debris = {
    shatter(s, o) { shatters++; e.clock.t += 3; if (o && o.at) shatterOrder.push(o.at); return { pieces: 4 }; },
    shatterBox(b, m, o) { shatters++; e.clock.t += 3; if (o && o.at) shatterOrder.push(o.at); return { pieces: 4 }; },
    chips() {},
  };
  e.C.camera.position.set(0, 2, 60);
  const gPanes = new e.T.Group();
  e.C.city.arena.root.add(gPanes);
  for (const lz of [-12, -4, 4, 12]) {
    for (const lx of [-6, -2, 2, 6]) {
      e.C.cityRegisterGlass(gPanes, lx, 2, lz, 2, 2, 0.08, 0, 0, {});
    }
  }
  e.C.cityShatter(0, 0, 30, { blast: true, power: 2 });
  const q0 = e.C.cityGlassBurstWork.queued;
  eq(q0, 16, `blast queued all 16 panes instead of bursting in blast frame (${q0} queued)`);
  eq(shatters, 0, "0 pane fractures inside blast frame");

  e.tick(1 / 60);
  eq(shatters, 1, "GLASS_BURST_BUDGET=true breaks floor=1 slow pane per frame (not 8)");
  e.tick(1 / 60);
  eq(shatters, 2, "second tick breaks 1 more pane");

  // nearest-to-camera ordering check
  if (shatterOrder.length >= 2) {
    const d0 = Math.hypot(shatterOrder[0].x - 0, shatterOrder[0].y - 2, shatterOrder[0].z - 60);
    const d1 = Math.hypot(shatterOrder[1].x - 0, shatterOrder[1].y - 2, shatterOrder[1].z - 60);
    ok(d0 <= d1 + 1e-6, `drains nearest-to-camera pane first (${d0.toFixed(1)} <= ${d1.toFixed(1)})`);
  }

  // With BLAST_GLASS_PACE = false, a fresh blast breaks BURST_NOW = 8 synchronously
  for (let i = 0; i < 20 && e.C.cityGlassBurstWork.drained < 16; i++) e.tick(1 / 60);
  e.C.CONFIG.BLAST_GLASS_PACE = false;
  const gSync = new e.T.Group();
  e.C.city.arena.root.add(gSync);
  for (let i = 0; i < 12; i++) e.C.cityRegisterGlass(gSync, i * 2 - 10, 2, 100, 2, 2, 0.08, 0, 0, {});
  const sBefore = shatters;
  e.C.cityShatter(0, 100, 30, { blast: true, power: 2 });
  eq(shatters - sBefore, 8, "BLAST_GLASS_PACE=false bursts BURST_NOW=8 synchronously");
}

/* ---- 6. BLAST_PROP_PACE (props.js) ------------------------------------- */
console.log("-- 6. BLAST_PROP_PACE");
{
  const e = makeEnv({ mode: "city" });
  e.run("src/systems/impactbus.js");
  e.run("src/systems/debris.js");
  e.run("src/city/street_hardware.js");
  e.run("src/city/props.js");
  e.C.camera.position.set(0, 2, 20);
  // Seed a road so cityProps registers real lamps along kerbs (breakables in BREAK)
  const road = { x: 0, z: 0, len: 80, w: 12, vertical: false };
  e.C.city.arena.ROAD = 12;
  e.C.city.arena.roads.push(road);
  let s = 12345;
  e.C.city.arena.rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  e.C.cityProps(e.C.city.arena);
  const res = e.C.cityPropsBlast(0, 0.5, 0, 40, 3, { blast: true });
  ok(e.C.cityPropBlastWork.paced > 0, `blast paced props onto CBZ.impact.later (${e.C.cityPropBlastWork.paced} paced, ${res.broken} broken)`);
  ok(e.C.impact.work.queued > 0, "props blast queued later jobs on impact bus");
  const w0 = e.C.impact.work.ran;
  for (let i = 0; i < 12 && e.C.impact.work.pending > 0; i++) e.tick(1 / 60);
  ok(e.C.impact.work.ran > w0, `queued prop smash jobs drained on ticks (${e.C.impact.work.ran - w0} ran)`);
}

console.log(fails ? `\n${fails} FAIL` : "\nimpact-pace-check: all pass");
process.exit(fails ? 1 : 0);
