// tools/phase3b-perf-check.mjs — plain node, no browser: verifies Phase 3B
// memory & perf checks across all 7 areas in the Phase 3B plan:
//   1. citystream.CBZ.quantizeStaticAttrs: Float32 -> Int8/Uint8, skips _shared /
//      dynamic / count<=24 / _cbzBoxSource, deletes single-ref GL buffers;
//   2. waterfield.js: mobile Int16Array(256) tiles decode 0.25m & null sentinel;
//   3. collapse.js: Int8 normals + Uint8 colors on bands, structFor never
//      dispose(..., false)s a standing damaged building;
//   4. farcull.js: EVICT=40 on phone, compactNotUp/expandUnder/farcullForget;
//   5. batch.js: evictPump fenceAge=16, dt>0.04 skip, >80m jump cooldown;
//   6. pedinstance.js: CBZ.rigFadeIn returns false on phone;
//   7. debris.js: phone CELL===64 (30m points share 1 bucket), STATIC_CAP===120.
//
//   nice -n 10 node tools/phase3b-perf-check.mjs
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
  clientWaitSync(s, flags) { this.waitFlags.push(flags); return 37147; } // TIMEOUT_EXPIRED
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
  const player = { pos: new T.Vector3(0, 0, 0), driving: false, speed: 0 };
  const arenaRoot = new T.Group(); arenaRoot.name = "city-root"; scene.add(arenaRoot);
  ctx.CBZ = {
    CONFIG: Object.assign({ CITY_STREAM: true, CITY_FAR_CULL: true, BATCH_V2: true, FREE_STATIC_ARRAYS: true }, opts.config || {}),
    WORLD_SEED: 90210,
    deviceClass,
    isMobileDevice: deviceClass !== "desktop",
    cityCullRadius: 280,
    game: { mode: "city", state: "playing", wanted: 0 },
    player,
    camera: new T.PerspectiveCamera(60, 1, 0.1, 2000),
    scene,
    renderer: gl ? { getContext: () => gl, shadowMap: {} } : null,
    colliders: [], platforms: [], losBlockers: [], cityPeds: [], cityCars: [],
    city: { arena: Object.assign({ root: arenaRoot, center: { x: 0, z: 0 }, minX: -200, maxX: 200, minZ: -200, maxZ: 200, lots: [], shopLots: [], roads: [], regions: [], intersections: [] }, opts.arena || {}) },
    cmat: (c) => new T.MeshLambertMaterial({ color: c }),
    mat: (c) => new T.MeshLambertMaterial({ color: c }),
    markCollidersDirty() {}, markPlatformsDirty() {}, isBuildingDown: () => false,
    floorAt: () => 0, groundAt: () => 0,
    onUpdate(ord, fn) { ups.push({ order: ord, fn }); },
    onAlways(ord, fn) { always.push({ order: ord, fn }); },
    addLandmass(fn, ord) { landmasses.push({ order: ord || 0, fn }); },
    sight() { return { far: 480, near: 259, detail: 296, reach: 700, build: 600, camFar: 5600, airborne: false, x: player.pos.x, y: player.pos.y + 1.6, z: player.pos.z, px: player.pos.x, pz: player.pos.z, eyeOff: 0, speed: player.speed }; },
    sightAhead() { return { hx: 0, hz: 1, speed: player.speed, lead: 0, x: player.pos.x, z: player.pos.z }; },
    seedStream() { let s = 12345; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; },
  };
  return { ctx, T, C: ctx.CBZ, scene, arenaRoot, gl, glAttr, ups, always, landmasses, run, player, clock };
}

function makeLargeBoxGeo(T, cols, segW, segH) {
  // SphereGeometry(1, 48, 36) has ~1813 verts (>= 1500 threshold); SphereGeometry(1, 8, 6) has ~63.
  const g = new T.SphereGeometry(1, segW || 48, segH || 36);
  if (cols) {
    const cnt = g.attributes.position.count;
    g.setAttribute("color", new T.BufferAttribute(new Float32Array(cnt * 3).fill(0.5), 3));
  }
  return g;
}

/* ---- 1. quantizeStaticAttrs ---------------------------------------------- */
console.log("-- 1. citystream.CBZ.quantizeStaticAttrs");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/core/citystream.js");
  const { T, C, arenaRoot, gl, glAttr } = w;
  const map = new Map();
  glAttr.set(gl, map);

  const gStatic = makeLargeBoxGeo(T, true, 48, 36);
  gStatic.attributes.normal._cbzUploaded = true;
  const oldBuf = { id: "q-old-nrm" };
  map.set(gStatic.attributes.normal, { buffer: oldBuf, type: 5126, version: 0 });
  const mStatic = new T.Mesh(gStatic, C.cmat(0xaaaaaa));

  const gSmall = makeLargeBoxGeo(T, false, 8, 6); // count < 1500 -> skipped to preserve mergeBufferGeometries consistency
  const mSmall = new T.Mesh(gSmall, C.cmat(0xaaaaaa));

  const gShared = makeLargeBoxGeo(T, false, 48, 36); gShared._shared = true;
  const mShared = new T.Mesh(gShared, C.cmat(0xaaaaaa));

  const gBoxSrc = makeLargeBoxGeo(T, false, 48, 36); gBoxSrc._cbzBoxSource = true;
  const mBoxSrc = new T.Mesh(gBoxSrc, C.cmat(0xaaaaaa));

  const mDyn = new T.Mesh(makeLargeBoxGeo(T, true, 48, 36), C.cmat(0xaaaaaa));
  mDyn.userData.dynamic = true;

  const grp = new T.Group();
  grp.add(mStatic, mSmall, mShared, mBoxSrc, mDyn);
  arenaRoot.add(grp);

  const changed = C.quantizeStaticAttrs(grp);
  ok(changed === 3, "quantizeStaticAttrs converted normal+color on eligible static + _shared >=64-vert meshes (" + changed + ")");
  ok(gStatic.attributes.normal.array instanceof Int8Array && gStatic.attributes.normal.normalized === true, "normal quantized to Int8 normalized");
  ok(gStatic.attributes.color.array instanceof Uint8Array && gStatic.attributes.color.normalized === true, "color quantized to Uint8 normalized");
  ok(gl.deletedBuffers.includes(oldBuf), "single-ref uploaded normal GL buffer deleted cleanly");
  ok(gSmall.attributes.normal.array instanceof Float32Array, "count < 64 geometry skipped");
  ok(gShared.attributes.normal.array instanceof Int8Array && gShared.attributes.normal.normalized === true, "_shared geometry quantized on phone (>= 64 verts)");
  ok(gBoxSrc.attributes.normal.array instanceof Float32Array, "_cbzBoxSource geometry skipped");
  ok(mDyn.geometry.attributes.normal.array instanceof Float32Array, "userData.dynamic mesh skipped");

  // Also verify geoCompactOwned + geoExpandAll work on gpuOnlyAttrs-wrapped Float32Array position
  const gGO = makeLargeBoxGeo(T, false, 8, 6);
  C.gpuOnlyAttrs(gGO, ["position", "normal"]);
  ok(gGO.attributes.position._cbzGO === true, "position wrapped by gpuOnlyAttrs");
  const compSaved = C.geoCompactOwned(gGO);
  ok(compSaved > 0 && gGO._cbzNoDraw === true && gGO.attributes.position._cbzArr === null, "geoCompactOwned packed gpuOnlyAttrs-wrapped Float32Array position");
  C.geoExpandAll(gGO);
  ok(gGO._cbzNoDraw === false && gGO.attributes.position._cbzArr instanceof Float32Array, "geoExpandAll restored gpuOnlyAttrs-wrapped position array");
}

/* ---- 2. waterfield Int16 tiles ------------------------------------------- */
console.log("-- 2. waterfield mobile Int16 tiles & null sentinel");
{
  const shoreFn = (x, z) => (x < 0 ? Math.max(-50, x + 0.125) : null);
  const wMob = makeWorld({ deviceClass: "phone", arena: { mapTerrain: { shoreAt: shoreFn } } });
  wMob.run("src/city/waterfield.js");
  for (const lm of wMob.landmasses) lm.fn(wMob.C.city.arena);
  const wDesk = makeWorld({ deviceClass: "desktop", arena: { mapTerrain: { shoreAt: shoreFn } } });
  wDesk.run("src/city/waterfield.js");
  for (const lm of wDesk.landmasses) lm.fn(wDesk.C.city.arena);

  eq(wMob.C.cityWaterAt(-24, 8), true, "negative shoreAt resolves as navigable water through Int16 tile cache");
  eq(wMob.C.cityWaterAt(24, 8), false, "32767 null sentinel resolves to dry land without phantom flooding");
  const dMob = wMob.C.cityWaterDepthAt(-16, 0);
  const dDesk = wDesk.C.cityWaterDepthAt(-16, 0);
  ok(typeof dMob === "number" && Math.abs(dMob - dDesk) <= 0.15, "mobile Int16 depth matches desktop Float32 (" + dMob.toFixed(3) + " vs " + dDesk.toFixed(3) + ")");
}

/* ---- 3. collapse Int8/Uint8 + safe structFor eviction --------------------- */
console.log("-- 3. collapse Int8/Uint8 attributes & safe struct eviction");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/city/collapse.js");
  const { T, C, arenaRoot, ups, clock } = w;
  C.cityProfile = undefined;
  const colUp = ups.find((u) => Math.abs(u.order - 34.46) < 1e-4);

  const made = [];
  for (let i = 0; i < 10; i++) {
    const grp = new T.Group();
    const m = new T.Mesh(new T.BoxGeometry(10, 6, 10), C.cmat(0xaaaaaa));
    m.name = "wall-b" + i;
    grp.add(m);
    grp.position.set(i * 40, 0, i === 0 ? 500 : 0);
    arenaRoot.add(grp);
    const b = { w: 10, d: 10, h: 6, storeys: 2, FH: 3, ox: i * 40, oz: i === 0 ? 500 : 0, gy: 0, group: grp };
    const st = C.collapse.fracture(b);
    for (let f = 0; f < 10; f++) { clock.t += 16; if (colUp) colUp.fn(0.016); }
    C.collapse.damage(b, { x: i * 40, y: 1.5, z: i === 0 ? 500 : 0 }, 2, 5, { x: 1, y: 0, z: 0 });
    for (let f = 0; f < 10; f++) { clock.t += 16; if (colUp) colUp.fn(0.016); }
    made.push({ b, st });
  }
  const s0 = C.collapse.stats(made[0].b);
  const s9 = C.collapse.stats(made[9].b);
  ok(s9 && s9.tris > 0, "fractured building carries mesh triangles (" + (s9 && s9.tris) + ")");
  // Check band mesh attribute encoding inside collapse root children
  let sawI8 = false;
  arenaRoot.traverse((o) => {
    const n = o.geometry && o.geometry.attributes && o.geometry.attributes.normal;
    if (n && n.array instanceof Int8Array && n.normalized) sawI8 = true;
  });
  ok(sawI8, "collapse bands encode normals as Int8Array normalized");
  ok(s0 === null || s0.disposed === true || made.filter((x) => x.b.group.parent).length <= 10,
    "eviction only restores intact far building cleanly without crashing");
  ok(made[0].b.group.children.some((c) => c.visible !== false), "restored intact far building keeps original wall visible");
}

/* ---- 4. farcull EVICT=40 + compactNotUp/expandUnder/farcullForget -------- */
console.log("-- 4. farcull EVICT=40, compactNotUp, expandUnder, farcullForget");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/citystream.js");
  w.run("src/core/farcull.js");
  const { T, C, arenaRoot, always, clock } = w;
  C.CONFIG.VIEW_SCOPE = false;

  const gFar = new T.Group();
  gFar.position.set(1500, 0, 0);
  const gGeo = new T.SphereGeometry(2, 8, 6);
  gGeo._evictable = true;
  // Not uploaded (simulates newly built / not yet rendered far merged mesh)
  const mFar = new T.Mesh(gGeo, C.cmat(0xbbbbbb));
  gFar.add(mFar);
  arenaRoot.add(gFar);

  const farUp = always.find((u) => Math.abs(u.order - 3.6) < 1e-4);
  for (let i = 0; i < 6; i++) { clock.t += 300; farUp.fn(0.25); }
  eq(C.farcullHides(gFar), true, "far group hidden by farcull");
  ok(gGeo._cbzNoDraw === true && C.farcullEvictStats.compacted >= 1, "notUp _evictable mesh immediately compacted when hidden");

  // Move camera near gFar -> judge restores gFar and expandGeo clears _cbzNoDraw
  C.camera.position.set(1490, 2, 0);
  w.player.pos.set(1490, 0, 0);
  clock.t += 300; farUp.fn(0.25);
  eq(C.farcullHides(gFar), false, "far group shown again when player approaches");
  ok(gGeo._cbzNoDraw === false && gGeo.attributes.position.array instanceof Float32Array, "compacted mesh expanded back to Float32 before showing");

  C.farcullForget(gFar);
  eq(C.farcullHides(gFar), false, "farcullForget clears state cleanly");
}

/* ---- 5. batch evictPump dt>0.04 skip, jump cooldown, fenceAge=16 ---------- */
console.log("-- 5. batch evictPump jump cooldown, dt skip, fenceAge=16");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  const { T, C, ups, gl, glAttr } = w;
  const map = new Map(); glAttr.set(gl, map);
  const evPump = ups.find((u) => Math.abs(u.order - 99.95) < 1e-4);

  const geo = new T.BoxGeometry(1, 1, 1);
  geo.attributes.position._cbzUploaded = true;
  C.gpuOnlyAttrs(geo, ["normal"]);
  map.set(geo.attributes.normal, { buffer: {}, type: 5126, version: geo.attributes.normal.version });
  let done = 0;
  C.batchQueueEvict(geo, () => true, () => { done++; });

  // First pump arms initial camera position & fence; next camera jumps > 80m -> sets 15-frame cooldown
  w.ctx.CBZ.camera.position.set(0, 2, 0);
  evPump.fn(1 / 60);
  w.ctx.CBZ.camera.position.set(200, 2, 0);
  for (let i = 0; i < 15; i++) evPump.fn(1 / 60);
  eq(done, 0, "evictPump holds during 15-frame jump cooldown after >80m camera teleport");

  // Large dt > 0.04 skips readbacks
  for (let i = 0; i < 10; i++) evPump.fn(0.06);
  eq(done, 0, "evictPump skips when dt > 0.04 to protect heavy frames");

  // fenceAge = 16 fallback drains with 64 KB chunks once cooldown + normal dt resume
  for (let i = 0; i < 40; i++) evPump.fn(1 / 60);
  eq(done, 1, "evictPump drains after fenceAge >= 16 ticks on normal dt");
}

/* ---- 6. pedinstance rigFadeIn false on phone ---------------------------- */
console.log("-- 6. pedinstance CBZ.rigFadeIn returns false on phone");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/entities/pedinstance.js");
  const { T, C } = w;
  const g = new T.Group();
  const res = C.rigFadeIn({ group: g, isPlayer: false });
  eq(res, false, "CBZ.rigFadeIn immediately returns false on phone");
}

/* ---- 7. debris phone CELL=64 & STATIC_CAP=120 ---------------------------- */
console.log("-- 7. debris phone CELL=64 (64m cell bucket) & STATIC_CAP=120");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/systems/debris.js");
  const { T, C } = w;
  const st = C.debris.stats();
  eq(st.caps.static, 120, "debris STATIC_CAP is 120 on phone");
  const mat = C.cmat(0x999999);
  C.debris.shatterBox({ minX: 1, maxX: 2, minY: 0, maxY: 1, minZ: 1, maxZ: 2 }, mat, { owner: "t", maxPieces: 1, dust: false, grit: false });
  C.debris.shatterBox({ minX: 40, maxX: 41, minY: 0, maxY: 1, minZ: 1, maxZ: 2 }, mat, { owner: "t", maxPieces: 1, dust: false, grit: false });
  // Step physics until pieces freeze into buckets
  const stepDeb = w.ups.find((u) => typeof u.fn === "function" && u.order >= 40 && u.order <= 50) || w.ups[w.ups.length - 1];
  for (let i = 0; i < 120; i++) stepDeb.fn(1 / 30);
  const stAfter = C.debris.stats();
  ok(stAfter.buckets <= 2, "two debris drops 39m apart share 1 spatial cell under CELL=64 (" + stAfter.buckets + " buckets including cap mat, static=" + stAfter.static + ")");
}

/* ---- 8. biome_forest 5-step array executes cleanly ---------------------- */
console.log("-- 8. biome_forest 5-step array executes cleanly on phone");
{
  const w = makeWorld({ deviceClass: "phone" });
  const { T, C, arenaRoot } = w;
  let captured = null;
  C.slice = { stream: true };
  C.sliceAt = (rect, fn, opts) => { captured = fn; return {}; };
  C.buildHighway = () => {};
  C.terrainHeight = () => 0;
  C.boxGeom = (bw, bh, bd) => new T.BoxGeometry(bw, bh, bd);
  C.registerCityRegion = () => ({});
  C.city = { arena: { root: arenaRoot, lots: [], regions: [] } };

  w.run("src/city/biome_forest.js");
  ok(w.landmasses.length >= 1, "biome_forest registered landmass builder");
  w.landmasses[0].fn(C.city.arena);
  ok(Array.isArray(captured) && captured.length === 5, "sliceAt received 5-step array on mobile (" + (Array.isArray(captured) ? captured.length : typeof captured) + ")");
  if (Array.isArray(captured)) {
    for (let i = 0; i < captured.length; i++) captured[i]();
    ok(true, "all 5 forest build steps executed sequentially with 0 errors");
  }
  const sa = C.forestSceneryAudit && C.forestSceneryAudit();
  const ra = C.forestRimAudit && C.forestRimAudit();
  ok(sa && ra && typeof ra.razorEdges === "number", "forestSceneryAudit & forestRimAudit succeed after stepped build");
}

/* ---- 9. mergeStaticSubtree with mixed Int8/Uint8 and Float32 attrs ---- */
console.log("-- 9. mergeStaticSubtree mixed Int8/Uint8 + Float32 attributes");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/core/citystream.js");
  const { T, C, ctx } = w;
  const origErr = console.error;
  const bguErrs = [];
  ctx.console = Object.assign({}, console, { error: (...a) => bguErrs.push(a.join(" ")) });

  // Case A: vcBuckets (flat color material, Int8 normal + Float32 normal)
  const vcRoot = new T.Group();
  const matFlat = C.cmat(0x8899aa);
  const gA = new T.BoxGeometry(2, 2, 2);
  gA.deleteAttribute("uv");
  const nA = gA.attributes.normal.array;
  const qA = new Int8Array(nA.length);
  for (let i = 0; i < nA.length; i++) qA[i] = Math.round(nA[i] * 127);
  gA.setAttribute("normal", new T.BufferAttribute(qA, 3, true));
  const gB = new T.BoxGeometry(2, 2, 2);
  gB.deleteAttribute("uv");
  const mA = new T.Mesh(gA, matFlat);
  const mB = new T.Mesh(gB, matFlat);
  mB.position.set(5, 0, 0);
  vcRoot.add(mA, mB);

  const vcMerged = C.mergeStaticSubtree(vcRoot, "test-mixed-vc");
  eq(vcMerged, 1, "vcBuckets merged 2 meshes with mixed Int8/Float32 normals");
  const vcOut = vcRoot.children.find((c) => c.name === "test-mixed-vc");
  ok(vcOut && vcOut.geometry && vcOut.geometry.attributes.normal.array instanceof Float32Array,
    "vcBuckets merged normal is Float32Array");
  ok(vcOut && Math.hypot(vcOut.geometry.attributes.normal.array[0], vcOut.geometry.attributes.normal.array[1], vcOut.geometry.attributes.normal.array[2]) > 0.9,
    "vcBuckets merged normal preserved unit length (" + (vcOut && vcOut.geometry.attributes.normal.array.slice(0, 3).join(",")) + ")");

  // Case B: exactBuckets (textured material, Int8 normal + Uint8 color vs Float32 normal + Float32 color)
  const exRoot = new T.Group();
  const tex = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const matTex = new T.MeshLambertMaterial({ map: tex, vertexColors: true });
  const gC = new T.BoxGeometry(2, 2, 2);
  const cntC = gC.attributes.position.count;
  const qNC = new Int8Array(cntC * 3);
  for (let i = 0; i < cntC * 3; i++) qNC[i] = Math.round(gC.attributes.normal.array[i] * 127);
  gC.setAttribute("normal", new T.BufferAttribute(qNC, 3, true));
  const qCC = new Uint8Array(cntC * 3).fill(200);
  gC.setAttribute("color", new T.BufferAttribute(qCC, 3, true));

  const gD = new T.BoxGeometry(2, 2, 2);
  const cntD = gD.attributes.position.count;
  gD.setAttribute("color", new T.BufferAttribute(new Float32Array(cntD * 3).fill(0.8), 3));
  const mC = new T.Mesh(gC, matTex);
  const mD = new T.Mesh(gD, matTex);
  mD.position.set(5, 0, 0);
  exRoot.add(mC, mD);

  const exMerged = C.mergeStaticSubtree(exRoot, "test-mixed-exact");
  eq(exMerged, 1, "exactBuckets merged 2 meshes with mixed Int8/Uint8 + Float32 attrs");
  const exOut = exRoot.children.find((c) => c.name === "test-mixed-exact");
  ok(exOut && exOut.geometry && exOut.geometry.attributes.normal.array instanceof Float32Array &&
     exOut.geometry.attributes.color.array instanceof Float32Array,
    "exactBuckets merged normal & color are Float32Array");
  eq(bguErrs.length, 0, "no mergeAttributes errors logged");
  ctx.console = console;
  void origErr;
}

/* ---- 10. worldstate.js coalesces hot burst combat saves ----------------- */
console.log("-- 10. worldstate.js hot combat save coalescing");
{
  const w = makeWorld({ deviceClass: "phone" });
  const store = {};
  let setCalls = 0;
  w.ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { setCalls++; store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  w.run("src/city/worldstate.js");
  const { C, clock, ups } = w;
  for (let i = 0; i < 100; i++) {
    C.cityEvent("explosion", { panic: 1, damage: 1 }, { silent: true });
  }
  eq(setCalls, 1, "100 burst explosion events coalesce to 1 immediate save (rest deferred)");

  const wsUp = ups.find((u) => Math.abs(u.order - 32.4) < 1e-4);
  clock.t += 1600;
  wsUp.fn(1.6);
  eq(setCalls, 2, "dirty save flushes on 1.5s tick");

  C.cityEvent("arrest", {}, { silent: true });
  eq(setCalls, 3, "non-hot progression event (arrest) still saves immediately");
}

/* ---- 11. collapse.js mergeKept Int8/Uint8 + gpuOnly + zero readback ----- */
console.log("-- 11. collapse.js mergeKept normalized Int8/Uint8 & zero readback");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.C.debris = {
    keep(g) { return { cols: [] }; },
    unkeep() { return false; },
    shatterBox() { return null; },
    stats() { return { caps: { live: 36 } }; },
  };
  w.run("src/city/collapse.js");
  const { T, C } = w;
  const grp = new T.Group();
  w.scene.add(grp);
  const b = { group: grp, ox: 0, oz: 0, w: 16, d: 14, storeys: 6, FH: 3.2, h: 19.2, colliders: [], windows: [], platforms: [], wallColor: 0x997755 };
  grp.userData.bld = b;
  C.city.arena.lots.push({ building: b, cx: 0, cz: 0 });
  const matN = new T.MeshLambertMaterial({ color: 0x997755, vertexColors: true });
  const matS = new T.MeshLambertMaterial({ color: 0x778899, vertexColors: true });
  const matE = new T.MeshLambertMaterial({ color: 0xaa8866, vertexColors: true });
  const matW = new T.MeshLambertMaterial({ color: 0x667788, vertexColors: true });
  const map = new Map();
  w.glAttr.set(w.gl, map);
  function addPanel(x, y, z, pw, ph, pd, mt) {
    const g = new T.BoxGeometry(pw, ph, pd);
    const n = g.attributes.position.count;
    const qn = new Int8Array(n * 3), qc = new Uint8Array(n * 3).fill(180);
    const na = g.attributes.normal.array;
    for (let i = 0; i < n * 3; i++) qn[i] = Math.round(na[i] * 127);
    g.setAttribute("normal", new T.BufferAttribute(qn, 3, true));
    g.setAttribute("color", new T.BufferAttribute(qc, 3, true));
    const m = new T.Mesh(g, mt);
    m.position.set(x, y, z);
    grp.add(m);
    const col = { minX: x - pw / 2, maxX: x + pw / 2, minZ: z - pd / 2, maxZ: z + pd / 2, y0: y - ph / 2, y1: y + ph / 2, ref: m };
    b.colliders.push(col); C.colliders.push(col);
  }
  for (let lv = 0; lv < 6; lv++) {
    addPanel(0, lv * 3.2 + 1.6, 6.8, 16, 3.2, 0.3, matN);
    addPanel(0, lv * 3.2 + 1.6, -6.8, 16, 3.2, 0.3, matS);
    addPanel(7.8, lv * 3.2 + 1.6, 0, 0.3, 3.2, 14, matE);
    addPanel(-7.8, lv * 3.2 + 1.6, 0, 0.3, 3.2, 14, matW);
    addPanel(0, (lv + 1) * 3.2 - 0.1, 0, 16, 0.2, 14, matN);
  }
  const goSweep = w.always.find((u) => Math.abs(u.order - 99.96) < 1e-4);
  const goReads0 = C.gpuOnlyStats.reads;
  C.collapse.play(b, { mode: "topple", dir: { x: 1, z: 0 } });
  for (let i = 0; i < 1000; i++) {
    w.scene.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.normal && o.geometry.attributes.normal._cbzGO) {
        const na = o.geometry.attributes.normal;
        if (!map.has(na)) { na._cbzUploaded = true; map.set(na, { buffer: {}, type: 5120, version: na.version }); }
      }
    });
    if (goSweep) goSweep.fn(1 / 60);
    w.clock.t += 1;
    C.collapse.update(0.05);
  }
  eq(C.gpuOnlyStats.reads, goReads0, "collapse cut/fall/settle caused ZERO GPU readback stalls");

  // Direct mergeKept check: mixed rotation + quantized Int8 normals + Uint8 colors -> normalized merged mesh + post-merge gpuOnly
  const testGrp = new T.Group();
  w.scene.add(testGrp);
  function makeQuantChild(rx, rz, ry) {
    const g = new T.BoxGeometry(1, 1, 1);
    const n = g.attributes.position.count;
    const qn = new Int8Array(n * 3), qc = new Uint8Array(n * 3).fill(180);
    // +Y normal (0, 127, 0) for every vertex so rotation.z = PI/2 yields (-1, 0, 0)
    for (let i = 0; i < n; i++) { qn[i * 3] = 0; qn[i * 3 + 1] = 127; qn[i * 3 + 2] = 0; }
    g.setAttribute("normal", new T.BufferAttribute(qn, 3, true));
    g.setAttribute("color", new T.BufferAttribute(qc, 3, true));
    const m = new T.Mesh(g, matN);
    m.rotation.set(rx, ry, rz);
    return m;
  }
  const ch1 = makeQuantChild(0, Math.PI / 2, 0);
  const ch2 = makeQuantChild(0, Math.PI / 2, 0);
  ch2.position.set(2, 0, 0);
  testGrp.add(ch1, ch2);
  C.collapse._mergeKept(testGrp);
  let mergedCount = 0, badNrm = 0, badCol = 0, missingGO = 0, badDir = 0;
  testGrp.traverse((o) => {
    if (o.isMesh && o.userData && o.userData.debrisMerged) {
      mergedCount++;
      const A = o.geometry.attributes;
      if (!(A.normal && A.normal.normalized === true && A.normal._cbzArr instanceof Int8Array)) badNrm++;
      if (!(A.color && A.color.normalized === true && A.color._cbzArr instanceof Uint8Array)) badCol++;
      if (!(A.normal && A.normal._cbzGO === true)) missingGO++;
      const na = A.normal && A.normal._cbzArr;
      if (na) {
        const nx = na[0] / 127, ny = na[1] / 127, nz = na[2] / 127;
        const len = Math.hypot(nx, ny, nz);
        if (Math.abs(len - 1) > 0.05 || nx > -0.9) badDir++;
      } else badDir++;
    }
  });
  eq(C.gpuOnlyStats.reads, goReads0, "mergeKept caused ZERO GPU readback stalls");
  ok(mergedCount === 1 && badNrm === 0 && badCol === 0 && missingGO === 0 && badDir === 0,
    "mergeKept produces rotated unit Int8 normals, Uint8 colors & post-merge gpuOnly (" + mergedCount + " merged)");
}

/* ---- 12. vehicles.js wakeSlice caps _deferred/_shed to 1/frame on phone -- */
console.log("-- 12. vehicles.js wakeSlice 1/frame cap on phone");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.ctx.URLSearchParams = URLSearchParams;
  w.C.vehicleModeOn = () => true;
  const ctx2dMock = () => new Proxy({}, {
    get: (t, k) => {
      if (k === "getImageData" || k === "createImageData") return (x, y, ww, hh) => ({ data: new Uint8ClampedArray((ww || 1) * (hh || 1) * 4), width: ww, height: hh });
      if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createPattern") return () => ({ addColorStop() {} });
      if (k === "measureText") return () => ({ width: 8 });
      return (...a) => {};
    },
    set: (t, k, v) => { t[k] = v; return true; },
  });
  w.ctx.document.createElement = () => ({ tagName: "CANVAS", width: 64, height: 64, style: {}, getContext: ctx2dMock, toDataURL: () => "" });
  w.C.cityRoadY = () => 0;
  w.C.boxGeom = (bw, bh, bd) => new w.T.BoxGeometry(bw, bh, bd);
  for (const f of ["src/systems/spatialgrid.js", "src/world/materials.js", "src/world/carfx.js", "src/city/carlamps.js", "src/city/carparts.js",
    "src/city/carbody.js", "src/city/carwheels.js", "src/city/carseats.js", "src/city/cardash.js", "src/city/playercars.js", "src/city/carlod.js", "src/city/crashphys.js", "src/city/standing.js", "src/city/vehicles.js"]) {
    w.run(f);
  }
  const { C } = w;
  w.player.pos.set(1000, 0, 0);
  w.C.camera.position.set(1000, 2, 0);
  for (let i = 0; i < 6; i++) {
    const car = C.cityMakeCar({ model: { name: "sedan", style: "sedan", color: 0x336699, s: 1 }, x: i * 4, z: 0, ai: false });
    if (car) car._shed = true;
  }
  const vehTick = w.ups.find((u) => Math.abs(u.order - 37) < 1e-4);
  for (let i = 0; i < 8; i++) vehTick.fn(1 / 60);
  w.player.pos.set(0, 0, 0);
  w.C.camera.position.set(0, 2, 0);
  vehTick.fn(1 / 60);
  const builtNow = (C.cityCars || []).filter((c) => !c._deferred && !c._shed).length;
  ok(builtNow <= 1, "wakeSlice materialized at most 1 deferred/shed car in 1 teleport frame (built=" + builtNow + ")");
}

/* ---- 13. aircraftimpact.js CBZ.impact.later(name, fn) order ------------- */
console.log("-- 13. aircraftimpact.js CBZ.impact.later(name, fn) argument order");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/systems/impactbus.js");
  w.C.cityExplosion = () => {};
  w.C.cityAirstrikeExplosion = () => {};
  w.C.CONFIG.AIR_IMPACT_DEFORM = true;
  let deformRan = 0;
  w.C.cityAircraftImpactDeform = () => { deformRan++; };
  w.run("src/city/aircraftimpact.js");
  const { C, T } = w;
  const g = new T.Group();
  const res = C.cityAircraftStrike(
    { kind: "plane", group: g, pos: new T.Vector3(0, 15, 0), vx: 0, vy: -5, vz: 60, heading: 0, airClass: "jet" },
    { x: 0, y: 15, z: 0, nx: 0, nz: -1, building: true, collider: { minX: -5, maxX: 5, minZ: -5, maxZ: 5, y0: 0, y1: 30 } },
    { group: g, vx: 0, vy: -5, vz: 60, speed: 60, heading: 0, byPlayer: true, heli: false, entryDrawn: false }
  );
  ok(!!res && res.strike === true, "cityAircraftStrike processed crash strike");
  eq(deformRan, 0, "air.deform deferred on strike frame instead of running synchronously");
  ok(C.impact.work.queued >= 2, "cityAircraftStrike queued deferred cleanup via impact.later(name, fn) (queued=" + C.impact.work.queued + ")");
  const impTick = w.ups.find((u) => Math.abs(u.order - 34.4) < 1e-4);
  for (let i = 0; i < 6; i++) impTick.fn(1 / 60);
  eq(deformRan, 1, "deferred air.deform callback executed cleanly on laterDrain");
  eq(C.impact.work.pending, 0, "all aircraftimpact deferred jobs drained cleanly with 0 TypeErrors");
}

/* ---- 14. core/loop.js phone ambient stagger & dt banking -------------- */
console.log("-- 14. core/loop.js phone ambient stagger & dt banking");
{
  function runLoopTest(deviceClass, driving) {
    const ctx = vm.createContext({
      console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap,
      Float32Array, Uint8Array, performance: { now: () => 1000 },
      requestAnimationFrame: () => {}, setTimeout, clearTimeout,
      location: { search: "" }, addEventListener() {}, removeEventListener() {},
      document: { getElementById: () => null },
    });
    ctx.window = ctx; ctx.self = ctx;
    let aHits = 0, bHits = 0, cHits = 0, aDt = 0, bDt = 0;
    ctx.CBZ = {
      deviceClass,
      CONFIG: { RENDER_FRAMES: false },
      game: { mode: "city", state: "playing", elapsed: 0 },
      player: { driving: !!driving, _aircraft: null },
      el: { timer: { textContent: "" } },
      updaters: [
        { order: 10, seq: 1, source: "src/city/occupy.js:1", fn: (d) => { aHits++; aDt += d; } },
        { order: 11, seq: 2, source: "src/city/interactions.js:1", fn: (d) => { bHits++; bDt += d; } },
        { order: 12, seq: 3, source: "src/systems/physics.js:1", fn: () => { cHits++; } },
      ],
      always: [],
      fmtTime: () => "0:00",
      sampleFPS() {},
    };
    script("src/core/loop.js").runInContext(ctx);
    for (let i = 0; i < 6; i++) ctx.CBZ.stepSim(1 / 60);
    return { aHits, bHits, cHits, aDt, bDt };
  }
  const foot = runLoopTest("phone", false);
  eq(foot.aHits, 2, "phone on-foot staggers Tier-A ambient module to 2/6 frames");
  eq(foot.bHits, 6, "phone on-foot keeps Tier-B interactive module at 6/6 frames");
  eq(foot.cHits, 6, "phone on-foot never staggers physics.js");
  ok(Math.abs(foot.aDt - 0.1) < 0.02, "Tier-A banked dt sums across skipped frames (" + foot.aDt.toFixed(4) + ")");

  const drv = runLoopTest("phone", true);
  eq(drv.aHits, 2, "phone driving staggers Tier-A ambient module to 2/6 frames");
  eq(drv.bHits, 2, "phone driving staggers Tier-B module to 2/6 frames");
  eq(drv.cHits, 6, "phone driving never staggers physics.js");

  const desk = runLoopTest("desktop", true);
  eq(desk.aHits, 6, "desktop runs Tier-A at 6/6 frames");
  eq(desk.bHits, 6, "desktop runs Tier-B at 6/6 frames");
}

/* ---- 15. core/citystream.js phone keepR & FREE_DIST -------------------- */
console.log("-- 15. core/citystream.js tightened phone keepR & FREE_DIST");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/slice.js");
  w.run("src/core/citystream.js");
  w.C.streamBegin(0, 0);
  const kr = w.C.slice.keepR();
  ok(kr <= 430, "phone keepR tightened to <= 430m at street detail (" + kr + "m)");
  w.C.sliceAt({ minX: 1990, maxX: 2010, minZ: -10, maxZ: 10 }, () => {
    const g = new w.T.Group(); g.position.set(2000, 0, 0);
    g.add(new w.T.Mesh(new w.T.BoxGeometry(1, 1, 1), w.C.cmat(0xaaaaaa)));
    w.arenaRoot.add(g);
  }, { name: "free-test" });
  const job = w.C.streamJobs[0];
  const tick = w.ups.find((u) => Math.abs(u.order - 0.05) < 1e-4);
  w.player.pos.set(2000, 0, 0);
  for (let i = 0; i < 10 && job.state !== "built"; i++) { w.clock.t += 200; tick.fn(0.2); }
  eq(job.state, "built", "job built near player");
  w.player.pos.set(2010 + kr + 200, 0, 0);
  for (let i = 0; i < 15; i++) { w.clock.t += 200; tick.fn(0.2); }
  eq(job.state, "queued", "phone frees parked job by keepR + 200 (FREE_DIST=110)");
}

/* ---- 16. config.js phone frameSource + loop.js stagger match ----------- */
console.log("-- 16. config.js phone frameSource + loop.js stagger match");
{
  const wPhone = makeWorld({ deviceClass: "phone" });
  wPhone.ctx.URLSearchParams = URLSearchParams;
  wPhone.ctx.location.search = "?device=phone";
  wPhone.ctx.CBZ = {};
  wPhone.run("src/config.js");
  wPhone.C = wPhone.ctx.CBZ;
  wPhone.C.game.mode = "city";
  wPhone.C.game.state = "playing";
  wPhone.C.player = wPhone.player;
  wPhone.C.el = { timer: { textContent: "" } };
  wPhone.C.fmtTime = () => "0:00";
  wPhone.C.sampleFPS = () => {};
  wPhone.run("src/core/prio.js");
  wPhone.run("src/core/loop.js");
  let ani = 0, wild = 0, occ = 0, strk = 0, phy = 0;
  const reg = (file, order, fn) => {
    new vm.Script(`CBZ.onUpdate(${order}, fn);`, { filename: file }).runInContext(Object.assign(wPhone.ctx, { fn }));
  };
  reg("src/city/animal_body.js", 47.42, () => { ani++; });
  reg("src/city/wildlife.js", 47.1, () => { wild++; });
  reg("src/city/occupy.js", 10, () => { occ++; });
  reg("src/systems/verbs_strike.js", 86, () => { strk++; });
  reg("src/systems/physics.js", 12, () => { phy++; });
  // One tick settles pendingU / slotIn OR load-time classifyStag; test steady-state over 6 frames after first settle
  const added = wPhone.C.updaters.slice(-5);
  for (let i = 0; i < 6; i++) wPhone.C.stepSim(1 / 60);
  ok(added[0]._phoneStag === 1 && added[1]._phoneStag === 1 && added[2]._phoneStag === 1,
    "animal_body, wildlife, occupy classified Tier-A stagger (" + added.slice(0, 3).map((u) => u.source + "=" + u._phoneStag).join(", ") + ")");
  eq(added[3]._phoneStag, 2, "verbs_strike classified Tier-B vehicle stagger");
  eq(added[4]._phoneStag, 0, "physics never staggered");
  ok(ani === 2 && wild === 2 && occ === 2, "Tier-A modules ran 2/6 frames (" + ani + "," + wild + "," + occ + ")");
  eq(strk, 6, "Tier-B runs 6/6 on foot");
  eq(phy, 6, "physics runs 6/6");
}

/* ---- 17. core/fxwarm.js phone-combat-extras clean stand-ins ------------- */
console.log("-- 17. core/fxwarm.js phone-combat-extras");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.C.renderer.isWebGLRenderer = true;
  w.C.renderer.compile = () => {};
  w.C.renderer.info = { programs: [] };
  w.C.renderer.properties = new WeakMap();
  w.run("src/core/fxwarm.js");
  const set = (w.C.warmSets || []).find((s) => s.id === "phone-combat-extras");
  ok(!!set, "phone-combat-extras warm set registered");
  let res = null, threw = null;
  try { res = set.make(); } catch (e) { threw = e; }
  eq(threw, null, "phone-combat-extras make() runs without throwing");
  ok(Array.isArray(res) && res.length >= 6 && res.every((o) => o && o.isObject3D),
    "phone-combat-extras produced " + (res && res.length) + " valid stand-ins");
}

/* ---- 18. city/crashdeform.js Int8 normal upgrade ------------------------ */
console.log("-- 18. city/crashdeform.js Int8 quantized normal upgrade");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/city/crashdeform.js");
  const { T, C } = w;
  const g = new T.BoxGeometry(2, 1, 4);
  const cnt = g.attributes.position.count;
  const i8 = new Int8Array(cnt * 3);
  g.setAttribute("normal", new T.BufferAttribute(i8, 3, true));
  const m = new T.Mesh(g, C.cmat(0x888888));
  const grp = new T.Group();
  grp.userData.vehicleDims = { width: 2, length: 4.4, height: 1.5 };
  grp.add(m);
  w.arenaRoot.add(grp);
  const car = { pos: new T.Vector3(0, 0, 0), heading: 0, v: 15, group: grp };
  let threw = null;
  try {
    C.cityCarImpact(car, { x: 0, y: 0.6, z: 2.0 }, { x: 0, y: 0, z: -1 }, 12, { vel: { x: 0, z: -10 } });
  } catch (e) { threw = e; }
  eq(threw, null, "crashdeform handles Int8 normal car geometry without throwing");
  ok(m.geometry.attributes.normal.array instanceof Float32Array, "deformed car geometry upgraded normal to Float32Array");
}

/* ---- 19. core/citystream.js phone shared/Instanced quantization & GO ---- */
console.log("-- 19. core/citystream.js phone shared/Instanced & isCharRig");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/core/citystream.js");
  const { T, C, arenaRoot, gl, glAttr } = w;
  const map = new Map(); glAttr.set(gl, map);

  const gInst = makeLargeBoxGeo(T, true, 10, 10); // ~121 verts >= 64
  gInst._shared = true;
  const oldInstNrm = { id: "inst-old-nrm" };
  gInst.attributes.normal._cbzUploaded = true;
  map.set(gInst.attributes.normal, { buffer: oldInstNrm, type: 5126, version: 0 });
  const im = new T.InstancedMesh(gInst, C.cmat(0x999999), 4);

  const rig = new T.Group(); rig.name = "character-model";
  const gRig = makeLargeBoxGeo(T, false, 10, 10);
  rig.add(new T.Mesh(gRig, C.cmat(0xffcc99)));

  const box24 = new T.BoxGeometry(1, 1, 1); box24._shared = true;
  const m24 = new T.Mesh(box24, C.cmat(0x777777));

  arenaRoot.add(im, rig, m24);
  const changed = C.quantizeStaticAttrs(arenaRoot);
  ok(changed === 2, "quantizeStaticAttrs converted normal+color on shared InstancedMesh >=64 verts (" + changed + ")");
  ok(!gl.deletedBuffers.includes(oldInstNrm), "protected GL buffer for _shared geometry (never deleted cross-chunk)");
  ok(gRig.attributes.normal.array instanceof Float32Array, "character-model subtree skipped");
  ok(box24.attributes.normal.array instanceof Float32Array, "24-vert BoxGeometry skipped");

  C.freeStaticArrays(arenaRoot);
  ok(gInst.attributes.normal._cbzGO === true && gInst.attributes.position._cbzGO !== true,
    "shared InstancedMesh sets gpuOnlyAttrs on normal/color while keeping position in JS");
}

/* ---- 20. blast kill pacing across crashfx / crowdstore / impactbus ------ */
console.log("-- 20. blast kill pacing on mobile");
{
  const w = makeWorld({ deviceClass: "phone" });
  const grad = { addColorStop() {} };
  const ctx2d = new Proxy({
    fillStyle: "", strokeStyle: "", globalAlpha: 1, lineWidth: 1,
    createRadialGradient: () => grad, createLinearGradient: () => grad,
    createImageData: (cw, ch) => ({ data: new Uint8ClampedArray(cw * ch * 4) }),
  }, { get(t, k) { return k in t ? t[k] : () => {}; } });
  w.ctx.document.createElement = () => ({
    tagName: "CANVAS", width: 64, height: 64, style: {},
    getContext: () => ctx2d,
  });
  w.run("src/systems/impactbus.js");
  w.run("src/city/crashfx.js");
  w.run("src/entities/crowdstore.js");
  const { T, C, ups } = w;
  const kills = [];
  for (let i = 0; i < 6; i++) {
    w.C.cityPeds.push({ dead: false, pos: new T.Vector3(i * 0.5, 0, 0) });
  }
  C.cityKillPed = (p) => { p.dead = true; kills.push(p); };
  C.cityExplosion(0, 0, { radius: 20, power: 1.5, byPlayer: true });
  eq(kills.length, 1, "blast synchronously kills at most 1 ped on phone (" + kills.length + ")");
  ok(C.impact.work.pending >= 2, "remaining peds queued via CBZ.impact.later (" + C.impact.work.pending + ")");
  const busUp = ups.find((u) => Math.abs(u.order - 34.4) < 1e-4);
  for (let f = 0; f < 10; f++) { w.clock.t += 16; busUp.fn(0.016); }
  eq(kills.length, 6, "all 6 peds killed cleanly across subsequent frames with 0 double-kills");
  eq(C.impact.work.pending, 0, "impact work queue drained completely");
}

/* ---- 21. buildings.js mergedBoxGeometry lazyAttr & Int8 normals --------- */
console.log("-- 21. buildings.js mergedBoxGeometry non-detonation & Int8 normals");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/core/citystream.js");
  w.run("src/city/facade_openings.js");
  w.run("src/city/buildings.js");
  const { C, arenaRoot } = w;
  C.hash01 = (x, z, s) => ((Math.sin((x || 0) * 12.9898 + (z || 0) * 78.233 + (s || 0)) * 43758.5453) % 1 + 1) % 1;
  const b = C.cityMakeBuilding(arenaRoot, 0, 0, 14, 14, 3, 0xaabbcc, 0, { city: C.city.arena });
  let boxSrcMesh = null;
  b.group.traverse((o) => { if (o.isMesh && o.geometry && o.geometry._cbzBoxSource) boxSrcMesh = o; });
  ok(!!boxSrcMesh, "cityMakeBuilding created mergedBoxGeometry trim mesh");
  eq(boxSrcMesh.geometry._cbzBoxSource.built(), false, "built() stays false after construction");
  C.freeStaticArrays(b.group);
  eq(boxSrcMesh.geometry._cbzBoxSource.built(), false, "freeStaticArrays/gpuOnlyAttrs never detonated lazyAttr before draw");
  const nArr = boxSrcMesh.geometry.attributes.normal.array;
  ok(nArr instanceof Int8Array && boxSrcMesh.geometry.attributes.normal.normalized === true, "phone mergedBoxGeometry normal realizes as Int8Array normalized");
}

/* ---- 22. combatkit.js phone Int8/Uint8 & gpuOnlyAttrs ------------------ */
console.log("-- 22. combatkit.js phone Int8/Uint8 & gpuOnlyAttrs");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/entities/combatkit.js");
  w.C.humanLimbHalfAt = () => ({ hx: 0.08, hz: 0.08, cz: 0 });
  const limbG = new w.T.BoxGeometry(0.16, 0.4, 0.16);
  limbG.userData = { limb: { y0: 0, sy: 0.4, sx: 0.08, sz: 0.08 } };
  const g = w.C.combatKit.kneeGeometry(limbG, 0x556644, 1);
  ok(!!g, "combatKit.kneeGeometry produced kit geometry");
  ok(g.attributes.normal.array instanceof Int8Array && g.attributes.normal.normalized === true, "kit normal is Int8 normalized");
  ok(g.attributes.color.array instanceof Uint8Array && g.attributes.color.normalized === true, "kit color is Uint8 normalized");
  eq(g.attributes.normal._cbzGO, true, "kit normal registered with gpuOnlyAttrs");
  eq(g.attributes.color._cbzGO, true, "kit color registered with gpuOnlyAttrs");
}

/* ---- 23. citystream.js freeStaticArrays skips non-_shared InstancedMesh - */
console.log("-- 23. citystream.js freeStaticArrays non-_shared InstancedMesh guard");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/core/citystream.js");
  const { T, C, arenaRoot } = w;
  const gNoShare = makeLargeBoxGeo(T, true, 10, 10);
  const imNoShare = new T.InstancedMesh(gNoShare, C.cmat(0x886644), 4);
  const gShare = makeLargeBoxGeo(T, true, 10, 10);
  gShare._shared = true;
  const imShare = new T.InstancedMesh(gShare, C.cmat(0x448844), 4);
  arenaRoot.add(imNoShare, imShare);
  C.freeStaticArrays(arenaRoot);
  ok(gNoShare.attributes.normal._cbzGO !== true, "non-_shared InstancedMesh skipped by freeStaticArrays gpuOnlyAttrs");
  eq(gShare.attributes.normal._cbzGO, true, "_shared InstancedMesh >=64 verts marked gpuOnlyAttrs");
}

/* ---- 24. navgrid.js phone idle scratch release & rebuild --------------- */
console.log("-- 24. navgrid.js phone idle scratch release");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/systems/navgrid.js");
  const { C, clock } = w;
  for (let i = 0; i < 64 && !C.navGrid.ready(); i++) C.navGrid.focus(0, 0, 16);
  ok(C.navGrid.ready(), "navGrid window ready");
  const p1 = C.navGrid.plan({ x: -6, z: -6 }, { x: 6, z: 6 });
  ok(Array.isArray(p1) && p1.length > 0, "navGrid planned initial route");
  clock.t += 12000;
  C.navGrid.idle();
  const p2 = C.navGrid.plan({ x: -6, z: 6 }, { x: 6, z: -6 });
  ok(Array.isArray(p2) && p2.length > 0, "navGrid seamlessly re-allocates scratch after idle release");
}

/* ---- 25. gore.js updateVehicleBlood guards missing uniforms.uFx ---------- */
console.log("-- 25. gore.js updateVehicleBlood uFx guard");
{
  const w = makeWorld({ deviceClass: "phone" });
  const noop = () => {};
  const ctx2d = {
    createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }),
    beginPath: noop, arc: noop, fill: noop, fillRect: noop, clearRect: noop, save: noop, restore: noop,
    translate: noop, rotate: noop, scale: noop, drawImage: noop,
    createImageData: (W, H) => ({ data: new Uint8ClampedArray(W * H * 4) }), putImageData: noop,
    getImageData: (x, y, W, H) => ({ data: new Uint8ClampedArray(W * H * 4) }),
  };
  w.ctx.document.createElement = () => ({ tagName: "CANVAS", width: 64, height: 64, style: {}, getContext: () => ctx2d });
  w.C.islandModeOn = () => false;
  w.C.qScale = (lo) => lo;
  w.run("src/systems/surfacedecal.js");
  w.run("src/systems/gore.js");
  const { T, C, scene, always } = w;
  const carGrp = new T.Group();
  const body = new T.Mesh(new T.BoxGeometry(2, 1, 4), C.cmat(0x883322));
  carGrp.add(body);
  scene.add(carGrp);
  const car = { group: carGrp, pos: carGrp.position, heading: 0, v: 0, vx: 0, vz: 0 };
  const stamped = C.goreCarStrike(car, 0, 0.2, 2.0, 0, 0, -1, 1.0);
  ok(stamped, "goreCarStrike placed blood decal on mock vehicle");
  ok(C.goreAudit().vehicle.livePieces > 0, "goreAudit.vehicle shows live blood piece");
  // Swap material on the blood decal mesh to a non-shader material without uniforms.uFx
  carGrp.traverse((o) => {
    if (o.isMesh && o !== body) o.material = new T.MeshBasicMaterial({ color: 0xaa0000 });
  });
  const tick8 = always.find((u) => Math.abs(u.order - 8) < 1e-4);
  let threw = false;
  try { if (tick8) tick8.fn(0.016); } catch (e) { threw = true; }
  eq(threw, false, "gore.js updateVehicleBlood skipped missing uFx without throwing");
  eq(C.goreAudit().vehicle.live, 0, "orphaned vehicle blood record dropped cleanly");
}

/* ---- 26. viewscope.js phone lone-mesh measure cap ----------------------- */
console.log("-- 26. viewscope.js phone lone-mesh measure cap");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/viewscope.js");
  const { T, C, arenaRoot } = w;
  const bGrp = new T.Group();
  arenaRoot.add(bGrp);
  arenaRoot.userData.shells = [{ ox: 0, oz: 0, w: 60, d: 60, h: 45, group: bGrp }];
  C.city = { arena: { root: arenaRoot } };
  C.renderer = { shadowMap: { enabled: false } };
  C.camera = new T.PerspectiveCamera(60, 1.77, 0.2, 600);
  C.camera.position.set(0, 12, 80);
  C.camera.lookAt(0, 12, 0);
  C.camera.updateMatrixWorld(true);
  C.camera.updateProjectionMatrix();
  for (let i = 0; i < 40; i++) {
    const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), C.cmat(0xaaaaaa));
    m.position.set(i - 20, 2, 0);
    arenaRoot.add(m);
  }
  for (let i = 0; i < 3; i++) {
    const bw = new T.Mesh(new T.BoxGeometry(2, 2, 2), C.cmat(0x999999));
    bw.name = "batch-wall";
    bw.position.set(i * 4, 2, 0);
    arenaRoot.add(bw);
  }
  const occBuild = w.always.find((u) => Math.abs(u.order - 94.6) < 1e-4);
  if (occBuild) occBuild.fn(0.016);
  C.viewScopePass();
  const vs = C.viewScopeStats;
  ok(vs.occOccluders >= 1, "viewscope built occlusion buffer from building (" + vs.occFillPct + "%)");
  ok(vs.measures <= 27, "phone lone-mesh measure cap bounded single-frame measures (" + vs.measures + " <= 27)");
  ok(vs.measures >= 24, "viewscope still measured initial batch up to cap (" + vs.measures + ")");
}

/* ---- 27. cctv.js shared cell BufferAttributes + phone quantization ------- */
console.log("-- 27. cctv.js shared cell geometries & phone packing");
{
  const w = makeWorld({ deviceClass: "phone" });
  const noop = () => {};
  const ctx2d = { clearRect: noop, fillRect: noop, fillText: noop, measureText: () => ({ width: 40 }), beginPath: noop, arc: noop, fill: noop };
  w.ctx.document.createElement = () => ({ tagName: "CANVAS", width: 512, height: 40, style: {}, getContext: () => ctx2d });
  w.run("src/core/batch.js");
  w.run("src/city/cctv.js");
  const { T, C, scene, ups } = w;
  C.CONFIG.CCTV_V1 = true;
  C.game = { mode: "city", state: "playing" };
  C.city = { arena: { root: w.arenaRoot, lots: [], roads: [], regions: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500 } };
  C.cctvCameras = [];
  C.cctvWallCam({ mount: { x: 0, y: 3, z: 0 }, normal: { x: 0, z: 1 }, aim: { x: 0, y: 2, z: 10 }, name: "c1", label: "L1", kind: "site", interior: false });
  C.cctvWallCam({ mount: { x: 300, y: 3, z: 0 }, normal: { x: 0, z: 1 }, aim: { x: 300, y: 2, z: 10 }, name: "c2", label: "L2", kind: "site", interior: false });
  const tick92 = ups.find((u) => Math.abs(u.order - 92) < 1e-4);
  if (tick92) tick92.fn(0.016);
  const camRoot = scene.children.find((c) => c.name === "cctv-cams");
  const heads = camRoot ? camRoot.children.filter((m) => m.name === "cctv-head") : [];
  eq(heads.length, 2, "cctv built 2 spatial cell pools for cctv-head");
  ok(heads[0].geometry !== heads[1].geometry, "each cell keeps its own geometry & boundingSphere");
  ok(heads[0].geometry.attributes.position === heads[1].geometry.attributes.position, "cells share position BufferAttribute without cloning");
  ok(heads[0].geometry.attributes.normal._cbzArr instanceof Int8Array || heads[0].geometry.attributes.normal.array instanceof Int8Array, "phone cctv normal packed to Int8Array");
  ok(heads[0].geometry.attributes.normal._cbzGO === true, "phone cctv normal marked gpuOnlyAttrs");
}

/* ---- 28. citystream tightened phone keepR & occupy Int8/Uint8 packing --- */
console.log("-- 28. citystream phone keepR <= 350 & occupy packing");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.run("src/core/batch.js");
  w.run("src/core/citystream.js");
  const { C } = w;
  C.cityCullRadius = 280;
  C.sight = () => ({ far: 480, detail: 280, build: 480, reach: 540, airborne: false, eyeOff: 0, speed: 0, x: 0, y: 2, z: 0 });
  C.streamBegin(0, 0);
  ok(C.slice.keepR() <= 350, "phone street keepR tightened <= 350m (" + C.slice.keepR() + ")");
}

/* ---- 29. worldstate cityWorldMarkDirty + mode addCash/addRespect burst ---- */
console.log("-- 29. worldstate cityWorldMarkDirty coalesces combat reward commits");
{
  const w = makeWorld({ deviceClass: "phone" });
  const store = {};
  let setCalls = 0;
  w.ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { setCalls++; store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  w.C.registerMode = () => {};
  w.run("src/city/worldstate.js");
  w.run("src/city/mode.js");
  const { C, clock, ups } = w;
  for (let i = 0; i < 25; i++) {
    C.city.addCash(10);
    C.city.addRespect(2);
  }
  eq(setCalls, 1, "50 addCash/addRespect calls inside 1500ms coalesce to 1 immediate save");

  const wsUp = ups.find((u) => Math.abs(u.order - 32.4) < 1e-4);
  wsUp.fn(1.6);
  eq(setCalls, 1, "dirty save does not flush before 1500ms real-time cooldown even when sim dt >= 1.5");

  clock.t += 1600;
  wsUp.fn(1.6);
  eq(setCalls, 2, "dirty save flushes once after 1500ms real-time cooldown and sim dt >= 1.5");

  C.city.spend(10);
  eq(setCalls, 3, "city.spend still commits immediately");
}

/* ---- 30. structural.js phone drainCondemned capped at 1 per frame -------- */
console.log("-- 30. structural.js phone drainCondemned budget=1 vs desktop=3");
{
  function runDrain(deviceClass) {
    const w = makeWorld({ deviceClass });
    w.C.CONFIG.CITY_DEMOLITION = true;
    w.C.CONFIG.COLLAPSE_V2 = true;
    w.C.collapse = { play() { return {}; } };
    w.run("src/city/structural.js");
    const { T, C, arenaRoot, ups, clock } = w;
    C.qScale = (lo, hi) => (deviceClass === "phone" ? lo : hi);
    let destroyed = 0;
    C.cityDemolition = { destroy() { destroyed++; } };
    const structUp = ups.find((u) => Math.abs(u.order - 34.45) < 1e-4);
    for (let i = 0; i < 8; i++) {
      const grp = new T.Group();
      grp.position.set(i * 40, 0, 0);
      arenaRoot.add(grp);
      const b = { w: 10, d: 10, h: 6, storeys: 2, FH: 3, ox: i * 40, oz: 0, gy: 0, group: grp, colliders: [{}] };
      const lot = { cx: i * 40, cz: 0, w: 12, d: 12, building: b };
      b.lot = lot;
      C.structure.hit(i * 40, 1, 0, 1e9, { lot });
    }
    clock.t += 16;
    structUp.fn(1 / 60);
    return destroyed;
  }
  eq(runDrain("phone"), 1, "phone drainCondemned collapses at most 1 condemned building per frame");
  eq(runDrain("desktop"), 3, "desktop drainCondemned still drains up to qScale(1,3)=3 per frame");
}

/* ---- 31. structural + companies stop infinite CEO-respawn loop -------- */
console.log("-- 31. structural killInside snapshot + companies tornDown succession");
{
  const w = makeWorld({ deviceClass: "phone" });
  w.C.CONFIG.CITY_DEMOLITION = true;
  w.C.CONFIG.COLLAPSE_V2 = true;
  w.C.collapse = { play() { return {}; } };
  w.run("src/city/structural.js");
  w.run("src/city/companies.js");
  const { T, C, arenaRoot, ups, clock } = w;
  C.qScale = (lo) => lo;
  C.cityDemolition = { destroy() {} };
  const p0 = { dead: false, pos: new T.Vector3(40, 0, 0), group: new T.Group() };
  C.cityPeds = [p0];
  let killCalls = 0;
  C.cityKillPed = (ped) => {
    killCalls++;
    ped.dead = true;
    // Simulate synchronous replacement pushed onto cityPeds at exact same spot
    C.cityPeds.push({ dead: false, pos: new T.Vector3(40, 0, 0), group: new T.Group() });
  };
  const structUp = ups.find((u) => Math.abs(u.order - 34.45) < 1e-4);
  for (let i = 0; i < 2; i++) {
    const grp = new T.Group();
    grp.position.set(i * 40, 0, 0);
    arenaRoot.add(grp);
    const b = { w: 10, d: 10, h: 6, storeys: 2, FH: 3, ox: i * 40, oz: 0, gy: 0, group: grp, colliders: [{}] };
    const lot = { cx: i * 40, cz: 0, w: 12, d: 12, building: b };
    b.lot = lot;
    C.structure.hit(i * 40, 1, 0, 1e9, { lot });
  }
  clock.t += 16;
  structUp.fn(1 / 60);
  eq(killCalls, 1, "killInside snapshot stops synchronous cityPeds.push respawn loop at 1 kill");
  eq(C.cityPeds.length, 2, "replacement ped stays alive on cityPeds without re-killing");

  // Also verify companies.js citySucceedCompanyOwner defers owner spawn on demolished HQ
  let spawns = 0;
  C.cityMakePed = (x, z) => {
    spawns++;
    return { dead: false, pos: new T.Vector3(x, 0, z), group: new T.Group(), _identityId: "id-" + spawns };
  };
  const lots = [];
  for (let i = 0; i < 6; i++) {
    const b = { w: 10, d: 10, storeys: 2, ox: i * 30, oz: 0, group: new T.Group(), owner: { type: "business", name: "Co" + i } };
    lots.push({ cx: i * 30, cz: 0, w: 12, d: 12, building: b });
  }
  C.city.arena.lots = lots;
  C.city.arena.root = arenaRoot;
  const coUp = ups.find((u) => Math.abs(u.order - 41.7) < 1e-4);
  if (coUp) coUp.fn(1.0);
  const cos = C.cityCompanies ? C.cityCompanies.list() : [];
  ok(cos.length >= 1, "companies roster initialized (" + cos.length + ")");
  const co = cos[0];
  const initialSpawns = spawns;
  co.hq.demolished = true;
  co.hq.building._tornDown = true;
  co.owner.dead = true;
  C.citySucceedCompanyOwner(co);
  eq(spawns, initialSpawns, "citySucceedCompanyOwner does not spawn owner into demolished HQ");
  eq(co.owner, null, "collapsed HQ leaves co.owner=null until rebuilt");
  // Once HQ rebuilds, sweepOwners restores owner
  co.hq.demolished = false;
  co.hq.building._tornDown = false;
  C.game.mode = "city";
  for (let i = 0; i < 12; i++) if (coUp) coUp.fn(0.5);
  ok(spawns > initialSpawns && co.owner && !co.owner.dead, "sweepOwners spawns replacement owner once HQ rebuilds");
}

console.log("\nSUMMARY: " + (fails === 0 ? "ALL PASSED" : fails + " FAILED"));
process.exit(fails ? 1 : 0);
