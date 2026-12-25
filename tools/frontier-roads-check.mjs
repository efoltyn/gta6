#!/usr/bin/env node
/* tools/frontier-roads-check.mjs — Frontier's roads: the tank lasts, the
   traffic is there, and no car appears where the camera can see it.

   Owner, 2026-12-21, iPhone, Frontier: "cars run out of fuel way too fast.
   And cars don't spawn in nearly enough and spawn in in view which looks
   dumb — it should be not in view, way way way farther from player, behind,
   in front, I don't care." (Screenshot: OUT OF GAS · GAS 2520m, an empty
   four-lane highway.)

   Plain Node, one vm with the vendored three r187, no browser. Real files:
     1. THE TANK (city/fuel.js, its own burn tick driven frame by frame): a
        full tank's distance at the rated cruise, flat out, in town; the
        range readout agrees with the burn; every tank size is rated the
        same distance; a launch costs more than cruising the same road.
     2. THE RING (core/sight.js + city/roadrules.js + vehicles.js's own
        CBZ.carMoverD2): every spot roadPick({hidden}) returns is at least
        the floor from the eye and either past the drawn ring or outside an
        independent THREE.Frustum of the live camera; ahead-of-a-fast-car
        picks are ahead and past the drawn ring; the mover ring per device.
     3. THE BUBBLE (city/traffic.js's real upkeep tick on the same world): a
        phone driving a 6 km highway at 35 m/s for 120 s. The bubble fills to
        its target, every car the upkeep puts down is checked against the
        frustum at that frame, and the cars actually in the drawn ring are
        counted. The same drive on origin/main's traffic.js + roadrules.js is
        run for the before numbers (skipped if git has no origin/main).

   node tools/frontier-roads-check.mjs        (V=1 prints every pass) */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let passes = 0, fails = 0;
function ok(c, m) { if (c) { passes++; if (process.env.V) console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const src = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
const gitSrc = (rel) => { try { return execFileSync("git", ["show", "origin/main:" + rel], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }); } catch (e) { return null; } };
const km = (m) => (m / 1000).toFixed(2) + " km";

/* ======================================================================
   1. THE TANK
   ====================================================================== */
console.log("1. the tank (city/fuel.js)");
function fuelWorld(text) {
  const ups = [];
  const CBZ = { CONFIG: {}, PRIO: null, onUpdate: (o, fn) => ups.push(fn), player: { driving: false, _vehicle: null, dead: false },
    hash01: () => 0.5, city: { note() {} }, sfx() {} };
  const ctx = vm.createContext({ window: { CBZ }, Math, Set, console });
  vm.runInContext(text, ctx, { filename: "fuel.js" });
  return { CBZ, tick: ups[0] };
}
{
  const { CBZ, tick } = fuelWorld(src("src/city/fuel.js"));
  const DT = 1 / 60;
  // drive a car at a steady v (pedal held: thr 1) until the tank is dry; metres
  function steady(cap, v, thr) {
    const car = { v: 0, _fuelCap: cap, _fuel: cap, _lastThrottle: thr };
    CBZ.player.driving = true; CBZ.player._vehicle = car;
    car.v = v; tick(DT);                       // first frame in the car: no acceleration charge
    let d = 0, guard = 0;
    while (car._fuel > 0 && guard++ < 6e6) { tick(DT); d += v * DT; }
    CBZ.player._vehicle = null; tick(DT);
    return d;
  }
  const cruise = steady(55, 32, 1), saloon = steady(55, 35, 1), sports = steady(55, 50, 1), superF = steady(55, 70, 1), town = steady(55, 15, 0.4);
  console.log("   full 55 L tank: town 15 m/s " + km(town) + ", cruise 32 m/s " + km(cruise) + ", saloon flat out 35 m/s " + km(saloon) +
    ", 50 m/s " + km(sports) + ", 70 m/s " + km(superF));
  // the rated figure is the config's (40 km: driven for real a tank is ~25-30)
  const rated = ((CBZ.CONFIG && +CBZ.CONFIG.VEH_FUEL_RANGE_KM) || 40) * 1000;
  ok(Math.abs(cruise - rated) / rated < 0.01 && cruise >= 30000, "a full tank at the rated cruise goes the rated " + km(rated) + " (" + km(cruise) + "), and at least 30 km");
  ok(saloon > 10000, "a saloon held flat out on a highway still crosses the ~10 km Frontier map (" + km(saloon) + ")");
  ok(sports < 0.7 * cruise && superF < 0.5 * cruise, "flat out costs a good deal more: 50 m/s " + km(sports) + ", 70 m/s " + km(superF));
  ok(town > cruise, "town speeds go farther than the highway (" + km(town) + ")");
  // the readout is the burn's own number
  const car = { v: 0, _fuelCap: 55, _fuel: 55 };
  const f = CBZ.vehicleFuel(car);
  ok(Math.abs(f.range - cruise) / cruise < 0.01, "vehicleFuel().range (" + km(f.range) + ") is the simulated cruise distance (" + km(cruise) + ")");
  const half = CBZ.vehicleFuel({ v: 0, _fuelCap: 55, _fuel: 27.5 });
  ok(Math.abs(half.range - cruise / 2) / cruise < 0.01, "half a tank reads half the range");
  // every tank is rated the same distance (k = capacity / range)
  const bike = steady(17, 32, 1), truck = steady(95, 32, 1);
  ok(Math.abs(bike - cruise) / cruise < 0.01 && Math.abs(truck - cruise) / cruise < 0.01, "a 17 L bike and a 95 L truck are rated the same distance (" + km(bike) + ", " + km(truck) + ")");
  // a launch (pedal down, speed rising) costs more than cruising the same road
  {
    const c2 = { v: 0, _fuelCap: 55, _fuel: 55, _lastThrottle: 1 };
    CBZ.player._vehicle = c2; tick(DT);
    let d = 0; while (c2.v < 32) { c2.v = Math.min(32, c2.v + 4 * DT); tick(DT); d += c2.v * DT; }
    const used = 55 - c2._fuel;
    const cruiseUsed = d * CBZ.fuelLaw.perMetre(55, 32);
    CBZ.player._vehicle = null; tick(DT);
    console.log("   0-32 m/s launch: " + used.toFixed(2) + " L over " + d.toFixed(0) + " m (cruising that road: " + cruiseUsed.toFixed(2) + " L)");
    ok(used > cruiseUsed * 1.5, "a launch costs more than cruising the same distance");
  }
  // a shove (speed rising with the pedal up) is not the engine's work
  {
    const c3 = { v: 10, _fuelCap: 55, _fuel: 55, _lastThrottle: 0 };
    CBZ.player._vehicle = c3; tick(DT);
    const before = c3._fuel; c3.v = 30; tick(DT);
    const used = before - c3._fuel;
    CBZ.player._vehicle = null; tick(DT);
    ok(used < CBZ.fuelLaw.rate(55, 30, 0, 0) * DT * 1.01, "a shove with the pedal up is not charged as acceleration");
  }
  // idle
  const idleH = 55 / CBZ.fuelLaw.rate(55, 0, 0, 0) / 3600;
  ok(idleH > 1 && idleH < 6, "idling still costs something: a full tank idles " + idleH.toFixed(1) + " h");
  // a street car starts 30-80%
  CBZ.hash01 = () => 0; const lo = CBZ.vehicleFuel({ v: 0, pos: { x: 0, z: 0 } });
  CBZ.hash01 = () => 0.999; const hi = CBZ.vehicleFuel({ v: 0, pos: { x: 0, z: 0 } });
  ok(Math.abs(lo.frac - 0.30) < 0.01 && Math.abs(hi.frac - 0.80) < 0.01, "a street car holds 30-80% (" + Math.round(lo.frac * 100) + "-" + Math.round(hi.frac * 100) + "%)");
  ok(lo.range > 5000, "the emptiest stolen car still reaches the next Frontier town (" + km(lo.range) + ")");
  // before: the same drive on origin/main's fuel.js
  const old = gitSrc("src/city/fuel.js");
  if (old && /VEH_FUEL_BURN/.test(old)) {
    const W = fuelWorld(old);
    const run = (v) => { const c = { v: v, _fuelCap: 55, _fuel: 55, _lastThrottle: 1 }; W.CBZ.player.driving = true; W.CBZ.player._vehicle = c; let d = 0; while (c._fuel > 0) { W.tick(DT); d += v * DT; } return d; };
    console.log("   before (origin/main): 22 m/s " + km(run(22)) + ", 32 m/s " + km(run(32)) + ", 35 m/s " + km(run(35)) + ", 50 m/s " + km(run(50)));
  }
  // nothing else reads the retired knob (src/lab/deps.json is generated: tools/lab/check.mjs rewrites it)
  let stale = [];
  try { stale = execFileSync("git", ["grep", "-l", "VEH_FUEL_BURN", "--", "src/*.js", "src/**/*.js", "index.html", "disaster.html", "lab.html"], { cwd: ROOT, encoding: "utf8" }).trim().split("\n").filter(Boolean); } catch (e) { stale = []; }
  ok(!stale.length, "nothing reads the retired VEH_FUEL_BURN" + (stale.length ? ": " + stale.join(", ") : ""));
}

/* ======================================================================
   2 + 3. THE RING AND THE BUBBLE — one world builder for now and before
   ====================================================================== */
// a code block of a file: from the first line starting with `from` up to and including the line starting with `to`
function block(text, from, to) {
  const a = text.indexOf(from); if (a < 0) throw new Error("no " + from);
  const b = text.indexOf(to, a); if (b < 0) throw new Error("no " + to);
  return text.slice(a, text.indexOf("\n", b) + 1);
}
function makeWorld(opts) {
  const sim = { t: 0 };
  const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, WeakSet, Symbol, Error, TypeError, RangeError, Promise, Proxy, Reflect,
    Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray, ArrayBuffer, DataView,
    parseFloat, parseInt, isFinite, isNaN, TextDecoder, TextEncoder, setTimeout, clearTimeout,
    performance: { now: () => sim.t * 1000 }, navigator: { userAgent: "node" }, document: { createElement: () => ({ getContext: () => null, style: {} }), addEventListener() {} },
    addEventListener() {} };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(src("src/vendor/three.r187.js"), ctx, { filename: "three.r187.js" });
  const THREE = ctx.THREE;
  const ups = [];
  const CBZ = ctx.CBZ = {
    CONFIG: {}, CITY: { traf: { lanesPerDir: 2, laneW: 3.6, cruise: [11, 17] }, road: 18, traffic: 28 },
    deviceClass: opts.device || "phone", isMobileDevice: (opts.device || "phone") !== "desktop", qualityLevel: opts.q != null ? opts.q : 0,
    cityFogFar: opts.fog || 480, colliders: [], cityCars: [], cityCops: [], cityPeds: [],
    onUpdate: (o, fn) => ups.push({ o, fn }), onThird: (o, fn) => ups.push({ o, fn }), onThirdDriving: (o, fn) => ups.push({ o, fn }), onAlways() {}, steps: (g) => g, addLandmass() {}, sfx() {}, now: 0,
    game: { mode: "city", state: "playing", wanted: 0 },
  };
  ctx.CBZ = CBZ;
  // the lane contract (config.js), verbatim
  const cfg = src("src/config.js");
  vm.runInContext("(function(CBZ){" + block(cfg, "  CBZ.roadLanes = function (r) {", "  CBZ.roadLanesPerDir = function (r)") + "})(CBZ);", ctx);
  vm.runInContext(src("src/core/sight.js"), ctx, { filename: "sight.js" });
  // vehicles.js's two rings, verbatim (the parked ring and the mover ring)
  const veh = src("src/city/vehicles.js");
  const park = block(veh, "  CBZ.carSleepD2 = function () {", "  };");
  const mover = veh.indexOf("const MOVER_CAP") >= 0 ? block(veh, "  const MOVER_CAP", "  CBZ.carMoverD2 = moverD2;") : "";
  vm.runInContext("(function(CBZ){ let _vframe = 0; CBZ._vf = function(){ _vframe++; };\n" + park + mover + "})(CBZ);", ctx, { filename: "vehicles-rings.js" });
  vm.runInContext(opts.roadrules || src("src/city/roadrules.js"), ctx, { filename: "roadrules.js" });
  // the world: one straight 2+2 highway along z = -700 (Frontier's east-west
  // route), a perpendicular town street every 1.2 km, a parallel back road
  const roads = [];
  if (opts.grid) {
    // a Gang City-like grid: a street every 52 m (a 34 m block + an 18 m road) over 2.6 km
    for (let k = -1300; k <= 1300; k += 52) {
      roads.push({ x: 0, z: k, vertical: false, len: 2600, w: 18, lanesPerDir: 2, laneW: 3.6 });
      roads.push({ x: k, z: 0, vertical: true, len: 2600, w: 18, lanesPerDir: 2, laneW: 3.6 });
    }
  } else {
    roads.push({ x: 0, z: -700, vertical: false, len: 6000, w: 22, lanesPerDir: 2, laneW: 3.6, district: "highway" });
    for (let x = -2400; x <= 2400; x += 1200) roads.push({ x, z: -700, vertical: true, len: 420, w: 14, lanesPerDir: 1, laneW: 3.6, district: "town" });
    roads.push({ x: 0, z: -2900, vertical: false, len: 6000, w: 22, lanesPerDir: 2, laneW: 3.6, district: "highway" });
  }
  const A = { roads, noSpawn: [], root: new THREE.Group(), groundHeightAt: () => 0, intersections: [], nearestIntersection: () => null };
  CBZ.city = { arena: A, roads };
  CBZ.cityWaterAt = () => false;
  // the eye: a phone's portrait chase camera
  const cam = CBZ.camera = new THREE.PerspectiveCamera(60, opts.aspect || 390 / 844, 0.1, 5000);
  CBZ.player = { pos: opts.grid ? new THREE.Vector3(-600, 0, 5.4) : new THREE.Vector3(-2600, 0, -700 + 5.4), driving: true, _vehicle: null, grounded: true, vy: 0 };
  CBZ.cam = { yaw: 0 };
  function aim(hx, hz) {
    const P = CBZ.player.pos;
    cam.position.set(P.x - hx * 7, P.y + 3.2, P.z - hz * 7);
    cam.lookAt(P.x + hx * 40, P.y + 1, P.z + hz * 40);
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  }
  aim(1, 0);
  if (opts.traffic) vm.runInContext(opts.traffic, ctx, { filename: "traffic.js" });
  return { ctx, CBZ, THREE, A, roads, cam, aim, sim, ups };
}
// an independent "can the camera see it": a car-sized sphere in the live frustum, nearer than the fog's reach
function frustumOf(THREE, cam) {
  const fr = new THREE.Frustum(), m = new THREE.Matrix4();
  m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(m);
  const s = new THREE.Sphere(new THREE.Vector3(), 2.6);
  return (x, z) => { s.center.set(x, 1, z); return fr.intersectsSphere(s); };
}

console.log("2. the ring (core/sight.js + city/roadrules.js + vehicles.js CBZ.carMoverD2)");
{
  const W = makeWorld({ device: "phone", fog: 480 });
  const { CBZ, THREE, cam } = W;
  const R = CBZ.trafficRing();
  console.log("   phone, fog 480 m: floor " + R.floor + " m, drawn ring " + Math.round(R.drawR) + " m, out " + Math.round(R.out) + " m, bubble " + Math.round(R.bubble) + " m");
  ok(Math.round(Math.sqrt(CBZ.carMoverD2())) === 510, "a phone draws moving traffic to the fog's end (510 m), not the parked 115 m (" + Math.round(Math.sqrt(CBZ.carSleepD2())) + " m)");
  CBZ.CONFIG.TRAFFIC_DRAW_FOG = false; CBZ._vf();
  ok(Math.round(Math.sqrt(CBZ.carMoverD2())) === 150, "?cfg_TRAFFIC_DRAW_FOG=0 is the old 150 m ring");
  CBZ.CONFIG.TRAFFIC_DRAW_FOG = true; CBZ._vf();
  const seen = frustumOf(THREE, cam);
  const P = CBZ.player.pos;
  const dEye = (s) => Math.hypot(s.x - cam.position.x, s.z - cam.position.z);
  // (a) the rule itself over a grid of points round the camera
  let bad = 0, n = 0;
  for (let x = -1200; x <= 1200; x += 17) for (let z = -1200; z <= 1200; z += 17) {
    const px = P.x + x, pz = P.z + z;
    if (!CBZ.roadSpotHidden(px, pz, R)) continue;
    n++;
    const d = Math.hypot(px - cam.position.x, pz - cam.position.z);
    if (d < R.floor || (d <= R.drawR + R.pad && seen(px, pz))) bad++;
  }
  ok(n > 1000 && bad === 0, "roadSpotHidden never passes a point nearer than the floor or inside the frustum and the drawn ring (" + n + " hidden points, " + bad + " bad)");
  // (b) ahead of a fast car: past the drawn ring, mostly ahead
  let ahead = 0, near = 0, k = 0, badA = 0;
  for (let i = 0; i < 300; i++) {
    const s = CBZ.roadPick({ near: P, minDist: R.drawR + R.pad, maxDist: R.out, hidden: R, ahead: { hx: 1, hz: 0, p: 0.8 }, tries: 16 });
    if (!s) continue;
    k++;
    if (s.x > P.x) ahead++;
    if (dEye(s) < R.drawR) near++;
    if (dEye(s) < R.floor || (dEye(s) <= R.drawR + R.pad && seen(s.x, s.z))) badA++;
  }
  ok(k > 250, "a fast car's picks find the highway past the drawn ring (" + k + "/300)");
  ok(ahead / k > 0.65, "and most of them are ahead (" + Math.round(100 * ahead / k) + "%)");
  ok(near === 0 && badA === 0, "none is inside the drawn ring or on screen");
  // (c) the near band (standing still): only off the screen, behind the camera
  let kb = 0, badB = 0, minD = 1e9;
  for (let i = 0; i < 300; i++) {
    const s = CBZ.roadPick({ near: P, minDist: R.floor, maxDist: R.floor + 250, hidden: R, tries: 12 });
    if (!s) continue;
    kb++; minD = Math.min(minD, dEye(s));
    if (seen(s.x, s.z) || dEye(s) < R.floor) badB++;
  }
  ok(kb > 50 && badB === 0, "near-band picks (" + kb + ") are all off the screen and " + Math.round(minD) + "+ m out");
  // before: the recycler's old pick on the same camera
  let kOld = 0, inRing = 0, onScr = 0;
  for (let i = 0; i < 300; i++) {
    const s = CBZ.roadPick({ near: P, minDist: 50, maxDist: 120, camMin: 62, unseen: true, tries: 14, spread: 90 });
    if (!s) continue;
    kOld++; if (dEye(s) < R.drawR) inRing++; if (seen(s.x, s.z)) onScr++;
  }
  // ... and the same pick with the player at the highway record's middle
  const keep = P.x; P.x = 0; W.aim(1, 0);
  let kMid = 0, inRingMid = 0;
  for (let i = 0; i < 300; i++) {
    const s = CBZ.roadPick({ near: P, minDist: 50, maxDist: 120, camMin: 62, unseen: true, tries: 14, spread: 90 });
    if (!s) continue;
    kMid++; if (dEye(s) < R.drawR) inRingMid++;
  }
  P.x = keep; W.aim(1, 0);
  console.log("   before: the old recycle pick (50-120 m, cone, spread 90) 2.6 km from the record's middle: " + kOld + "/300 found; at its middle: " + kMid + "/300, " + inRingMid + " of them inside today's drawn ring");
  // per device
  const D = makeWorld({ device: "desktop", fog: 1250, q: 3, aspect: 16 / 9 });
  ok(Math.round(Math.sqrt(D.CBZ.carMoverD2())) === 760, "a desktop's mover ring is capped at 760 m (fog 1250)");
  const T = makeWorld({ device: "tablet", fog: 680, q: 1, aspect: 1180 / 820 });
  ok(Math.round(Math.sqrt(T.CBZ.carMoverD2())) === 640, "a tablet's at 640 m (fog 680)");
}

console.log("3. the bubble (city/traffic.js's upkeep, a phone at 35 m/s on a 6 km highway)");
function drive(W, label, secs, opts) {
  const { CBZ, THREE, roads, aim, sim, ups } = W;
  opts = opts || {};
  const tick = ups.filter((u) => u.o === 36.5).map((u) => u.fn)[0];
  if (!tick) throw new Error(label + ": no traffic tick");
  // the fleet: 28 cars scattered on the roads (Frontier's phone fleet)
  let s = 1234;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cars = CBZ.cityCars;
  for (let i = 0; i < (opts.fleet || 28); i++) {
    const r = roads[(rnd() * roads.length) | 0];
    const dir = rnd() < 0.5 ? 1 : -1, li = (rnd() * (r.lanesPerDir || 1)) | 0;
    const lane = CBZ.roadLaneCenter(r, dir, li), along = (rnd() - 0.5) * r.len * 0.9;
    const pos = new THREE.Vector3(r.vertical ? r.x + lane : r.x + along, 0, r.vertical ? r.z + along : r.z + lane);
    const c = { ai: true, road: r, vertical: r.vertical, dirSign: dir, lane, laneIdx: li, pos, group: { position: pos, rotation: { y: 0 } },
      driver: { aggr: 0.3 }, baseV: 12 + rnd() * 6, v: 10, heading: 0, _deferred: true };
    cars.push(c);
  }
  const DT = 1 / 30, P = CBZ.player.pos, V = opts.v || 35;
  const frames = Math.round(secs / DT);
  let spawnsBad = 0, spawns = 0, spawnsSeen = 0, spawnD = [], inRingT = 0, inRingMax = 0, samples = 0, bubbleT = 0, near150T = 0;
  let lastLog = 0;
  const isSeen = () => frustumOf(THREE, W.cam);
  for (let f = 0; f < frames; f++) {
    sim.t += DT; CBZ.now = sim.t * 1000;
    // the player drives east along the highway, the chase cam behind him
    P.x += V * DT; if (P.x > (opts.wrap || 2900)) P.x = -(opts.wrap || 2900);
    aim(1, 0);
    if (CBZ.sightPublish) CBZ.sightPublish();
    if (CBZ._vf) CBZ._vf();
    // every car drives its lane; one that runs off its road's end turns round
    for (const c of cars) {
      if (!c.ai || !c.road) continue;
      const r = c.road, d = c.dirSign * c.baseV * DT;
      if (r.vertical) c.pos.z += d; else c.pos.x += d;
      const along = r.vertical ? c.pos.z - r.z : c.pos.x - r.x;
      if (Math.abs(along) > r.len / 2) { c.dirSign = -c.dirSign; c.lane = CBZ.roadLaneCenter(r, c.dirSign, c.laneIdx | 0); if (r.vertical) c.pos.x = r.x + c.lane; else c.pos.z = r.z + c.lane; }
    }
    const before = (CBZ.trafficSpawnLog || []).length;
    const posBefore = cars.map((c) => c.pos.x + "," + c.pos.z);
    tick(DT);
    // every car the tick MOVED this frame is a spawn: was it hidden?
    const seen = isSeen();
    const R = CBZ.trafficRing ? CBZ.trafficRing() : { floor: 0, drawR: 510, pad: 40 };
    const drawR = R.drawR;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (posBefore[i] === c.pos.x + "," + c.pos.z) continue;
      const moved = Math.hypot(c.pos.x - +posBefore[i].split(",")[0], c.pos.z - +posBefore[i].split(",")[1]);
      if (moved < 30) continue;                      // its own driving, not a teleport
      spawns++;
      const d = Math.hypot(c.pos.x - W.cam.position.x, c.pos.z - W.cam.position.z);
      spawnD.push(Math.round(d));
      if (seen(c.pos.x, c.pos.z) && d <= drawR + 40) spawnsSeen++;
      // a spawn the camera could see: inside the drawn ring and in the frustum, or nearer than 150 m
      if (d < 150 || (d <= drawR + 40 && seen(c.pos.x, c.pos.z))) spawnsBad++;
    }
    if (f % 15 === 0 && sim.t > 10) {
      samples++;
      let ir = 0, bub = 0, n150 = 0;
      const B2 = (R.bubble || 900) ** 2;
      for (const c of cars) {
        const d2 = (c.pos.x - P.x) ** 2 + (c.pos.z - P.z) ** 2;
        if (d2 < drawR * drawR && seen(c.pos.x, c.pos.z)) ir++;
        if (d2 < B2) bub++;
        if (d2 < 150 * 150) n150++;
      }
      inRingT += ir; inRingMax = Math.max(inRingMax, ir); bubbleT += bub; near150T += n150;
    }
  }
  spawnD.sort((a, b) => a - b);
  const med = spawnD.length ? spawnD[spawnD.length >> 1] : 0;
  const res = { spawns, spawnsBad, spawnsOnScreenInRing: spawnsSeen, medianSpawnM: med, within150Avg: +(near150T / Math.max(1, samples)).toFixed(1), minSpawnM: spawnD[0] || 0, onScreenInRingAvg: +(inRingT / Math.max(1, samples)).toFixed(1), onScreenInRingMax: inRingMax,
    bubbleAvg: +(bubbleT / Math.max(1, samples)).toFixed(1), audit: CBZ.trafficAudit ? CBZ.trafficAudit() : null };
  if (label) console.log("   " + label + ": " + JSON.stringify(res));
  return res;
}
{
  const now = drive(makeWorld({ device: "phone", fog: 480, traffic: src("src/city/traffic.js") }), "now   ", 120);
  ok(now.spawns > 10, "the upkeep keeps putting cars round a car doing 35 m/s (" + now.spawns + " in 120 s)");
  ok(now.spawnsBad === 0, "not one of them where the camera could see it (" + now.spawnsBad + ")");
  ok(now.minSpawnM >= 150, "the nearest any car was put is " + now.minSpawnM + " m (floor 150)");
  ok(now.audit && now.audit.inBubble >= Math.min(now.audit.target, 10), "the bubble is at its target (" + (now.audit && now.audit.inBubble) + "/" + (now.audit && now.audit.target) + ")");
  ok(now.onScreenInRingAvg >= 2, "on average " + now.onScreenInRingAvg + " cars are on screen inside the drawn ring");
  const log = (now.audit && now.audit.placed) || 0;
  ok(log === now.spawns, "CBZ.trafficSpawnLog saw every placement (" + log + ")");
  // a Gang City-like grid, standing then driving a street at 12 m/s, 84 cars
  for (const [label, v] of [["grid, on foot ", 1.4], ["grid, 12 m/s  ", 12]]) {
    const G = drive(makeWorld({ device: "phone", fog: 480, grid: true, traffic: src("src/city/traffic.js") }), label, 60, { fleet: 84, v, wrap: 1200 });
    ok(G.spawnsBad === 0, label.trim() + ": no car put where the camera could see it (" + G.spawnsBad + " of " + G.spawns + ")");
    ok(G.audit && G.audit.countR < 400 && G.audit.target === 14, label.trim() + ": a dense grid shrinks the counting circle (" + (G.audit && G.audit.countR) + " m) and holds the phone's cap (" + (G.audit && G.audit.target) + ")");
    ok(G.audit && G.audit.inBubble >= 12, label.trim() + ": and fills it (" + (G.audit && G.audit.inBubble) + ")");
  }
  // the per-device numbers (quality tier each device class boots at)
  const rows = [];
  for (const [dev, q, fog, aspect] of [["phone", 0, 480, 390 / 844], ["tablet", 1, 680, 1180 / 820], ["desktop", 2, 920, 16 / 9], ["desktop", 3, 1250, 16 / 9]]) {
    for (const grid of [false, true]) {
      const Wd = makeWorld({ device: dev, q, fog, aspect, grid, traffic: src("src/city/traffic.js") });
      const r = drive(Wd, null, 8, { fleet: grid ? 84 : 28, v: grid ? 1.4 : 35, wrap: grid ? 1200 : 2900 });
      rows.push(dev + " q" + q + (grid ? " grid   " : " highway") + ": drawn " + r.audit.ring.drawR + " m, circle " + r.audit.countR + " m, target " + r.audit.target);
    }
  }
  console.log("   per device:\n     " + rows.join("\n     "));
  const oldT = gitSrc("src/city/traffic.js"), oldR = gitSrc("src/city/roadrules.js");
  if (oldT && oldR && oldT.indexOf("THE TRAFFIC BUBBLE") < 0) {
    try {
      const W0 = makeWorld({ device: "phone", fog: 480, traffic: oldT, roadrules: oldR });
      // origin/main had no mover ring: its pools stopped at the parked ring (115 m) / 150 m
      W0.CBZ.carMoverD2 = () => 150 * 150;
      W0.CBZ.trafficRing = () => ({ floor: 0, drawR: 150, pad: 40, bubble: 900 });
      W0.CBZ.CITY.traffic = 16;
      drive(W0, "before", 120, { fleet: 16 });
    } catch (e) { console.log("   before: could not run origin/main's traffic.js here (" + String(e.message).slice(0, 120) + ")"); }
  }
}

console.log(fails ? "FAIL frontier-roads-check: " + passes + " passed, " + fails + " failed" : "ok frontier-roads-check: " + passes + " passed, 0 failed");
process.exit(fails ? 1 : 0);
