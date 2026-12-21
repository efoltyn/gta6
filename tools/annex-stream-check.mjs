// tools/annex-stream-check.mjs — plain node, no browser, no world: how the
// Commerce Annex's buildings reach a phone (city/expansion.js THE DISTRICT'S
// BUILDINGS, PART BY PART; core/citystream.js sliceAt opts.defer).
//
// Loads the REAL three r187, core/seed.js, core/slice.js, core/citystream.js,
// core/staticfreeze.js, core/batch.js, city/localinst.js and
// city/expansion.js in one vm context a world, on a stub city (the downtown
// slab's own numbers), and runs the load the way city/mode.js does: world
// build, prune, the city's batch pass, the first stream tick, then frames.
// The shell builder is a stand-in (one wall with a collider and a sight
// blocker, ten trim boxes) that moves the world's CLOCK on 6 ms a shell: the
// streamer's budgets read that clock, so what a frame does is the same on any
// machine. It asserts COUNTS only (parts run, shells standing, meshes that
// would draw), never time:
//   1. a desktop builds the district inside the world build, streamed or not,
//      as it always did; no updater is registered by the file on any device;
//   2. a phone never builds it inside the world build; where the spawn can
//      see it the load's first tick builds it whole, before the first frame,
//      as ONE batched unit (the old watcher left every box its own draw);
//   3. a spawn whose keep circle only touches the district (the airport)
//      loses nothing to the prune;
//   4. far away it waits; flying over it builds nothing, and its shells are
//      in the far plan meanwhile; on the ground it arrives at most one shell
//      a frame, held out of the scene until it is whole;
//   5. a run thrown away half made (the mode changed mid-arrival) starts over
//      and ends at exactly the district a straight run makes;
//   6. sliceAt's defer: off, a rect in sight runs inside the world build; on,
//      it waits for the streamer (nested in a running job it changes nothing).
// With --real it also builds the district once through the game's own
// city/buildings.js and prints what that makes: meshes and colliders as
// built, what the district draws once its job has settled, and that every
// far-plan record is the shell its lot raised.
//
//   nice -n 10 node tools/annex-stream-check.mjs [--real]
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url).pathname;
const src = new Map();
const script = (f) => { let s = src.get(f); if (!s) src.set(f, s = new vm.Script(readFileSync(ROOT + f, "utf8"), { filename: f })); return s; };
const REAL = process.argv.includes("--real");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

const SHELL_MS = 6;                        // what one shell costs on the world's clock
const TRIM = 10;                           // inert boxes a stand-in shell carries
const SHELLS = 34, LOTS = 35, PARTS = 37;  // 5 towers + showroom + 28 houses; + the station; + trees, parking
const DOWNTOWN = [0, -700], ESTATE = [-2000, -700];
// a spawn whose phone keep circle (306 m since d6c3c15b) reaches the district's
// near corner and not its far one; the airport sat on that edge at 490 m
const EDGE = [0, -450];

// the vertex data a geometry holds, by its attributes' own sizes (an array
// that is only made when read, city/buildings.js's lazy trim, is not read)
function geoBytes(g) {
  let n = 0;
  const one = (a) => {
    if (!a) return;
    const d = Object.getOwnPropertyDescriptor(a, "array"), arr = d && !d.get ? d.value : null;
    n += arr && arr.byteLength != null ? arr.byteLength : a.count * a.itemSize * 4;
  };
  for (const k in g.attributes) one(g.attributes[k]);
  one(g.index);
  return n;
}
const MB = (b) => (b / 1048576).toFixed(1) + " MB";

function ctx2d(c) {
  const base = { canvas: c, getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; }, measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; }, createPattern() { return {}; } };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return function () {}; }, set(t, k, v) { t[k] = v; return true; } });
}

// opts: { phone, stream, spawn: [x, z], real }
function world(opts) {
  const clock = { t: 1000 };
  // (the game's own shell builder runs in node's own realm, once, last: a vm
  // context looks its globals up through the sandbox, and the builder's
  // arithmetic runs at a third of the speed there)
  const ctx = opts.real ? globalThis : vm.createContext({ console, queueMicrotask, setTimeout, clearTimeout, Uint8ClampedArray });
  ctx.window = ctx; ctx.self = ctx;
  for (const [k, v] of [["performance", { now: () => clock.t }], ["navigator", { userAgent: "node", maxTouchPoints: 0 }]]) Object.defineProperty(ctx, k, { value: v, configurable: true, writable: true });
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.requestAnimationFrame = () => {};
  ctx.location = { search: "" };
  ctx.innerWidth = 390; ctx.innerHeight = 844; ctx.devicePixelRatio = 1;
  ctx.document = { readyState: "complete", addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    body: { appendChild() {} }, head: { appendChild() {} },
    createElement() { return { width: 300, height: 150, style: {}, getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } }; } };
  const run = (f) => (opts.real ? script(f).runInThisContext() : script(f).runInContext(ctx));
  run("src/vendor/three.r187.js");
  const T = ctx.THREE;
  const ups = [], mats = new Map(), made = { shells: 0, cars: [], meshes: 0, verts: 0, bytes: 0, geos: new Set() };
  const P = { pos: new T.Vector3(opts.spawn[0], 0, opts.spawn[1]), _aircraft: null, driving: false, speed: 0, hx: 1, hz: 0 };
  const cmat = (c, o) => { o = o || {}; const k = c + "|" + (o.emissive || 0) + "|" + (o.ei || 0); let m = mats.get(k); if (!m) { m = new T.MeshLambertMaterial({ color: c, emissive: o.emissive || 0 }); m._shared = true; mats.set(k, m); } return m; };
  const C = ctx.CBZ = {
    CONFIG: { CITY_STREAM: opts.stream !== false, STREAM_COMPACT: false }, WORLD_SEED: 90210,
    deviceClass: opts.phone ? "phone" : "desktop", isMobileDevice: !!opts.phone,
    colliders: [], platforms: [], losBlockers: [], game: { mode: "city", state: "playing" }, player: P,
    mat: cmat, cmat: cmat, boxGeom: (w, h, d) => new T.BoxGeometry(w, h, d),
    hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
    onUpdate(o, f) { ups.push([o, f]); }, onAlways() {}, _lm: [], addLandmass(fn, order) { this._lm.push({ fn, order }); },
    markCollidersDirty() {}, markPlatformsDirty() {}, isBuildingDown: () => false,
    registerCityRegion(city, r) { (city.regions = city.regions || []).push(r); return r; }, registerNoSpawnZone() {},
    // core/sight.js, the numbers a phone on foot has; in a craft, the craft's
    sight() { return { far: 460, near: 160, detail: 520, reach: 700, build: 0, camFar: 700, airborne: !!P._aircraft, x: P.pos.x, y: P.pos.y + 1.6, z: P.pos.z, px: P.pos.x, pz: P.pos.z, eyeOff: 0, speed: P.speed }; },
    // core/sight.js sightAhead: where the body will be after T seconds at its speed and heading
    sightAhead(T) { const lead = P.speed > 3 ? Math.min(P._aircraft ? 2000 : 450, P.speed * (T == null ? 6 : T)) : 0; return { hx: P.hx, hz: P.hz, speed: P.speed, lead, x: P.pos.x + P.hx * lead, z: P.pos.z + P.hz * lead }; },
    cityMakeCar(x, z) { made.cars.push(Math.round(x * 100) + "," + Math.round(z * 100)); return {}; },
  };
  C.scene = new T.Scene(); C.camera = new T.PerspectiveCamera(60, 390 / 844, 0.2, 5600);
  run("src/core/seed.js");
  run("src/core/slice.js"); run("src/core/citystream.js");
  run("src/core/staticfreeze.js"); run("src/core/batch.js"); run("src/city/localinst.js");
  if (opts.real) {
    for (const f of ["src/world/textures_masonry.js", "src/systems/stairs.js", "src/city/buildings_civic.js", "src/city/buildings.js", "src/city/interiorlight.js",
      "src/city/facade_openings.js", "src/city/facade_kit.js"]) run(f);
    const html = readFileSync(ROOT + "index.html", "utf8");
    for (const m of html.matchAll(/<script src="(src\/city\/facades\/[^"?]+)/g)) run(m[1]);
    const real = C.cityMakeBuilding;
    // (what a shell is made of as its builder leaves it: the watcher's loose arrival)
    C.cityMakeBuilding = function () {
      made.shells++;
      const b = real.apply(this, arguments);
      b.group.traverse((o) => {
        if (!o.isMesh) return;
        made.meshes++;
        const p = o.geometry && o.geometry.attributes && o.geometry.attributes.position; if (p) made.verts += p.count * (o.isInstancedMesh ? o.count : 1);
        if (o.geometry && !made.geos.has(o.geometry)) { made.geos.add(o.geometry); made.bytes += geoBytes(o.geometry); }
      });
      return b;
    };
  } else {
    // a shell: a group at its lot, one wall that is stood against and seen
    // past, ten boxes of trim nothing refers to
    const unit = new T.BoxGeometry(1, 1, 1);
    C.cityMakeBuilding = function (root, x, z, w, d, storeys, color, side, o) {
      made.shells++; clock.t += SHELL_MS;
      const h = storeys * 3.2, g = new T.Group(); g.position.set(x, 0, z);
      const b = { group: g, ox: x, oz: z, w, d, h, storeys, FH: (o && o.fh) || 3.2, wallColor: color };
      g.userData.bld = b;
      const wall = new T.Mesh(unit, cmat(color)); wall.position.set(0, h / 2, 0); wall.scale.set(w, h, d); g.add(wall);
      C.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, ref: wall, y0: 0, y1: h });
      C.losBlockers.push(wall);
      for (let i = 0; i < TRIM; i++) { const m = new T.Mesh(unit, cmat(0x333333 + i)); m.position.set(-w / 2 - 0.1, 1 + i, 0); m.scale.set(0.1, 0.1, 2); g.add(m); }
      root.add(g); (root.userData.shells = root.userData.shells || []).push(b);
      return b;
    };
  }
  // (the updaters city/expansion.js itself registers, loading and building: counted)
  let mine = 0;
  const count = (fn) => { const n = ups.length; const r = fn(); mine += ups.length - n; return r; };
  count(() => run("src/city/expansion.js"));
  // the downtown slab (city/world.js), and the load (city/mode.js build + reset)
  const root = new T.Group(); C.scene.add(root);
  const city = { root, minX: -165, maxX: 165, minZ: -865, maxZ: -535, center: { x: 0, z: -700 }, roads: [], lots: [], shopLots: [], regions: [], intersections: [],
    xLines: [-120, 0, 120], zLines: [-820, -700, -580] };
  C.city = { arena: city };
  if (opts.stream !== false) C.streamBegin(opts.spawn[0], opts.spawn[1]);
  const annex = count(() => C.cityExpansion(city));
  const W = { ctx, T, C, P, root, city, annex, made, clock, opts, updaters: mine };
  W.atWorldBuild = { shells: made.shells, lots: annex.lots.length, ran: annex.build.ran };
  W.job = () => (C.streamJobs || []).filter((j) => j.name === "annex-3d")[0] || null;
  // shells whose group stands in the scene
  W.standing = () => { let n = 0; for (const b of root.userData.shells || []) { let r = b.group; while (r.parent) r = r.parent; if (r.isScene) n++; } return n; };
  // meshes the renderer would be handed with everything in front of the lens
  W.draws = (under) => { let n = 0; (under || root).traverseVisible((o) => { if (o.isMesh && !(o.geometry && o.geometry._cbzNoDraw) && (!o.isInstancedMesh || o.count > 0)) n++; }); return n; };
  W.load = () => {
    W.pruned = C.slice && C.slicePrune ? C.slicePrune(root, 0, 0) : null;
    C.batchStaticUnder(root); if (C.instanceStaticUnder) C.instanceStaticUnder(root); if (C.freezeStaticUnder) C.freezeStaticUnder(root);
    if (C.slice && C.slice.stream) C.streamTick(true);
    return W;
  };
  ups.sort((a, b) => a[0] - b[0]);
  // one frame of play; returns how many shells it built
  W.frame = () => { const n = made.shells; clock.t += 16; for (const u of ups) u[1](1 / 60); return made.shells - n; };
  return W;
}
const settle = () => new Promise((r) => setTimeout(r, 0));   // let the kerbside fill (a microtask) run

/* ---- 1. a desktop ---------------------------------------------------- */
console.log("-- 1. a desktop builds it inside the world build");
for (const stream of [false, true]) {
  const w = world({ phone: false, stream, spawn: DOWNTOWN }), tag = stream ? "streamed" : "whole city";
  eq(w.atWorldBuild.shells, SHELLS, tag + ": shells raised inside the world build");
  eq(w.annex.lots.length, LOTS, tag + ": lots");
  eq(w.annex.towers.length, 5, tag + ": towers");
  eq(w.annex.build.ran + "/" + w.annex.build.parts + " run " + w.annex.build.runs, PARTS + "/" + PARTS + " run 1", tag + ": parts");
  ok(!w.annex.build.streamed && !w.job(), tag + ": not a stream job");
  eq(w.updaters, 0, tag + ": updaters city/expansion.js registered");
}

/* ---- 2. a phone at the downtown spawn --------------------------------- */
console.log("-- 2. a phone at the downtown spawn");
{
  const w = world({ phone: true, spawn: DOWNTOWN });
  eq(w.updaters, 0, "updaters city/expansion.js registered (the 38.4 watcher is gone)");
  eq(w.atWorldBuild.shells, 0, "shells raised inside the world build");
  eq(w.atWorldBuild.lots, 0, "lots after the world build");
  const j = w.job();
  ok(j && j.state === "queued" && j.steps && j.steps.length === PARTS && j.noFree === true, "one queued job, 'annex-3d', in " + PARTS + " steps, never freed");
  w.load();
  eq(j.state, "built", "after the load's first tick the job is");
  eq(w.made.shells, SHELLS, "shells raised by the load, before the first frame");
  eq(w.annex.lots.length + " lots, " + w.annex.towers.length + " towers, " + w.annex.build.ran + " parts", LOTS + " lots, 5 towers, " + PARTS + " parts", "the district");
  eq(w.standing(), SHELLS, "shells standing in the scene");
  // one unit: every top the job made is in one stream-job group, batched as a root is
  const tops = j.objs.filter((it) => it.parent === w.root);
  ok(tops.length === 1 && tops[0].o.name === "stream-job" && tops[0].o.userData._batched === true, "the job's own objects under the city root: one batched 'stream-job' group");
  // what the watcher left: every box a draw. A stand-in shell is 1 wall + 10 trim.
  const G = tops[0].o, loose = SHELLS * (1 + TRIM);
  const drawn = w.draws(G), trimDraws = (() => { let n = 0; G.traverseVisible((o) => { if (o.isMesh && /^batch-/.test(o.name || "")) n++; }); return n; })();
  console.log("      shell meshes as built " + loose + "; the district's group draws " + drawn + " (" + trimDraws + " merged)");
  ok(drawn < loose / 4, "the shells' trim is merged (the group draws " + drawn + ", under a quarter of the " + loose + " boxes built)");
  let builtInPlay = 0; for (let i = 0; i < 120; i++) builtInPlay += w.frame();
  eq(builtInPlay, 0, "shells raised in 120 frames of play at the spawn");
  await settle();
  eq(w.made.cars.length > 0 && new Set(w.made.cars).size === w.made.cars.length, true, "the kerbs are filled once, after the job (" + w.made.cars.length + " cars, no spot twice)");
  // walking in: nothing more to build
  w.P.pos.set(380, 0, -700); for (let i = 0; i < 60; i++) builtInPlay += w.frame();
  eq(builtInPlay, 0, "shells raised walking into the district");
}

/* ---- 3. a spawn whose keep circle only touches the district ---------- */
console.log("-- 3. a phone at the district's edge (the keep circle touches the district, it does not hold it)");
{
  const w = world({ phone: true, spawn: EDGE });
  const R = w.C.slice.keepR(), near = Math.hypot(260 - EDGE[0], -580 - EDGE[1]), far = Math.hypot(500 - EDGE[0], -820 - EDGE[1]);
  ok(near < R && far > R, "keep " + Math.round(R) + " m: the district's near corner is inside (" + Math.round(near) + " m), its far corner is not (" + Math.round(far) + " m)");
  eq(w.atWorldBuild.shells, 0, "shells raised inside the world build (where the prune would take them)");
  w.load();
  eq(w.made.shells + " raised, " + w.standing() + " standing", SHELLS + " raised, " + SHELLS + " standing", "after the load");
}

/* ---- 4. far away: it waits, it is not built in flight, it arrives in steps */
console.log("-- 4. a phone far from the district");
let straight = null;
{
  const w = world({ phone: true, spawn: ESTATE });
  w.load();
  const j = w.job();
  eq(j.state + ", " + w.made.shells + " shells", "queued, 0 shells", "after the load");
  // the district's far plan is the annex record's own (no page-wide plan of it)
  const plan = w.annex.farPlan();
  eq((w.C.farPlans || []).length, 0, "page-wide far plans city/expansion.js registered");
  eq(plan.length, SHELLS, "shells in the far plan (city/metro.js BUILT stands them while the district is not built)");
  // a B-2 over the district: 320 m up, 170 m/s, straight across its centre
  w.P._aircraft = {}; w.P.speed = 170; w.P.pos.y = 320;
  let n = 0;
  for (let i = 0; i < 240; i++) { w.P.pos.x = 380 - 340 + i * (170 / 60); w.P.pos.z = -700; n += w.frame(); }
  eq(n + " shells, job " + j.state, "0 shells, job queued", "240 frames of a B-2 pass over the district's centre");
  // on the ground, coming up the road from 700 m out
  w.P._aircraft = null; w.P.speed = 12; w.P.pos.y = 0;
  let most = 0, frames = 0, heldOut = true, arrivedAt = -1;
  for (let i = 0; i < 4000 && j.state !== "built"; i++) {
    w.P.pos.x = -440 + i * 0.2; w.P.pos.z = -700;
    const k = w.frame(); n += k; frames++; if (k > most) most = k;
    if (j.state === "building" && w.standing() > 0) heldOut = false;
    if (j.state === "built") arrivedAt = Math.round(260 - w.P.pos.x);
  }
  eq(j.state, "built", "walking in, the job ends");
  eq(n, SHELLS, "shells raised");
  eq(most, 1, "most shells raised in one frame");
  ok(heldOut, "nothing of it stood in the scene until it was whole");
  ok(arrivedAt > 520, "it was whole with the player still " + arrivedAt + " m short of it (the view distance is 520 m)");
  eq(w.standing(), SHELLS, "shells standing");
  await settle();
  straight = { lots: w.annex.lots.length, towers: w.annex.towers.length, cars: w.made.cars.slice().sort().join(" "), kids: w.job().objs.length,
    lotAt: w.annex.lots.map((l) => Math.round(l.cx * 10) + "," + Math.round(l.cz * 10)).join(" "), cols: w.C.colliders.length };
  ok(w.made.cars.length > 0, "its kerbs are filled after it arrives (" + w.made.cars.length + " cars)");
}

/* ---- 5. a run thrown away half made starts over ---------------------- */
console.log("-- 5. the mode changes while it arrives");
{
  const w = world({ phone: true, spawn: ESTATE });
  w.load();
  const j = w.job();
  w.P.speed = 12;
  let i = 0;
  for (; i < 4000 && w.annex.build.ran < 12; i++) { w.P.pos.x = -440 + i * 0.2; w.P.pos.z = -700; w.frame(); }
  eq(j.state + " at part " + w.annex.build.ran, "building at part 12", "caught");
  w.C.cityStreamParkAllForEscape();
  eq(j.state, "queued", "the streamer frees the half-made job; it is");
  for (; i < 8000 && j.state !== "built"; i++) { w.P.pos.x = Math.min(200, -440 + i * 0.2); w.P.pos.z = -700; w.frame(); }
  await settle();
  eq(j.state + ", run " + w.annex.build.runs + ", " + w.annex.build.ran + " parts", "built, run 2, " + PARTS + " parts", "it starts over and ends");
  const again = { lots: w.annex.lots.length, towers: w.annex.towers.length, cars: w.made.cars.slice().sort().join(" "), kids: j.objs.length,
    lotAt: w.annex.lots.map((l) => Math.round(l.cx * 10) + "," + Math.round(l.cz * 10)).join(" "), cols: w.C.colliders.length };
  for (const k of ["lots", "towers", "lotAt", "cols", "cars"]) ok(again[k] === straight[k], "the same " + k + " as a straight run" + (typeof again[k] === "number" ? " (" + again[k] + ")" : ""));
  eq(w.standing(), SHELLS, "shells standing (the first run's are gone)");
}

/* ---- 6. sliceAt's defer ------------------------------------------------ */
console.log("-- 6. core/citystream.js sliceAt, opts.defer");
{
  const w = world({ phone: true, spawn: DOWNTOWN });
  const S = w.C.sliceAt, rect = { minX: 100, maxX: 140, minZ: -720, maxZ: -680 };
  let a = 0, b = 0, c = 0;
  const ja = S(rect, () => { a++; }, { name: "t-now" });
  eq(a + ", " + ja.state, "1, built", "a rect in sight, no defer: run inside the world build");
  const jb = S(rect, () => { b++; }, { name: "t-defer", defer: true });
  eq(b + ", " + jb.state, "0, queued", "the same rect, defer: it waits");
  // nested in a running job a part in sight is still the job's own
  S(rect, () => { S(rect, () => { c++; }, { name: "t-inner", defer: true }); }, { name: "t-outer" });
  eq(c, 1, "defer inside a running job changes nothing: the part ran inline");
  w.C.streamTick(true);
  eq(b + ", " + jb.state, "1, built", "the first tick builds the deferred job");
}

/* ---- the district through the game's own shell builder ---------------- */
if (REAL) {
  console.log("-- the district through city/buildings.js (a phone at the downtown spawn)");
  const w = world({ phone: true, spawn: DOWNTOWN, real: true });
  const j = w.job();
  eq(w.atWorldBuild.shells, 0, "shells raised inside the world build");
  const kids0 = w.root.children.length;
  w.load();
  eq(j.state + ", " + w.made.shells + " shells", "built, " + SHELLS + " shells", "after the load");
  const G = j.objs.filter((it) => it.parent === w.root)[0].o;
  const meshes = w.made.meshes;
  let drawn = 0, merged = 0, mergedVerts = 0, mergedBytes = 0, pools = 0, instances = 0, poolBytes = 0, singleBytes = 0;
  const seen = new Set();
  G.traverseVisible((o) => {
    if (!o.isMesh || (o.geometry && o.geometry._cbzNoDraw) || (o.isInstancedMesh && !o.count)) return;
    drawn++;
    const fresh = !seen.has(o.geometry); seen.add(o.geometry);
    if (o.isInstancedMesh) { pools++; instances += o.count; poolBytes += o.count * 64 + (o.instanceColor ? o.count * 12 : 0) + (fresh ? geoBytes(o.geometry) : 0); return; }
    if (/^batch-/.test(o.name || "")) { merged++; const p = o.geometry.attributes.position; if (p) mergedVerts += p.count; mergedBytes += geoBytes(o.geometry); return; }
    if (fresh) singleBytes += geoBytes(o.geometry);
  });
  // what stays behind the merged copies: the walls and slabs something stands on or sees past (hidden, kept for their colliders and rays)
  let kept = 0, keptBytes = 0;
  G.traverse((o) => { if (!o.isMesh || !o.geometry) return; let v = true; for (let p = o; p && p !== G; p = p.parent) if (!p.visible) { v = false; break; } if (v) return; kept++; if (!seen.has(o.geometry)) { seen.add(o.geometry); keptBytes += geoBytes(o.geometry); } });
  console.log("      as its shells are built: " + meshes + " meshes (" + w.made.verts + " vertices), " + MB(w.made.bytes) + " of vertex data in " + w.made.geos.size + " geometries, " + w.C.colliders.length + " colliders");
  console.log("      as it stands: the district's group draws " + drawn + " meshes: " + merged + " merged (" + mergedVerts + " vertices, " + MB(mergedBytes) + "), " + pools + " pools (" + instances + " instances, " + MB(poolBytes) + "), " + (drawn - merged - pools) + " single (" + MB(singleBytes) + "); behind them " + kept + " hidden originals (" + MB(keptBytes) + ")");
  ok(drawn < meshes / 8, "the district draws " + drawn + " meshes, under an eighth of the " + meshes + " its shells are made of");
  // the far plan is the shell each lot raised: place, size, storeys, storey
  // height, facade, masonry, and the wall's own paint (b.wallColor; the
  // cladding a facade kit then lays over it is known only to a built shell)
  const plan = w.annex.farPlan();
  const at = new Map(); for (const b of w.root.userData.shells) at.set(Math.round(b.ox * 100) + "," + Math.round(b.oz * 100), b);
  let same = 0, clad = 0; const off = [];
  for (const r of plan) {
    const b = at.get(Math.round(r.x * 100) + "," + Math.round(r.z * 100));
    if (b && b.w === r.w && b.d === r.d && b.storeys === r.storeys && Math.abs(b.FH - r.fh) < 1e-9 && b.wallColor === r.color && !!b.masonry === r.masonry && b.facade === r.facade) same++;
    else off.push(b ? [r.x, r.z, "plan", r.color.toString(16), r.facade, r.fh, "shell", (b.wallColor || 0).toString(16), b.facade, b.FH] : [r.x, r.z, "no shell"]);
    if (b && b.skin && b.skin.hex != null && b.skin.hex !== r.color) clad++;
  }
  if (off.length) console.log("      off:", JSON.stringify(off.slice(0, 6)));
  eq(same + " of " + plan.length, SHELLS + " of " + SHELLS, "far-plan records that are their shell (place, size, storeys, storey height, facade, masonry, wall paint)");
  console.log("      (" + clad + " of them are clad by their facade kit in another colour than the wall's paint: a far copy made from the plan wears the paint)");
}

console.log(fails ? "\n" + fails + " FAILED" : "\nall ok");
process.exit(fails ? 1 : 0);
