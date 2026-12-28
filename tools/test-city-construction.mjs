/* Focused construction checks. No world build, browser, network or frame loop.
   Run separately for desktop and --phone. */
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const device = process.argv.includes("--phone") ? "phone" : "desktop";
const { CBZ: C, THREE, print, errors } = loadGame({ device, search: "seed=90210" });
C.game.mode = "city";
C.player.pos.set(0, 0, 0);
const root = new THREE.Group(), office = new THREE.Group();
C.scene.add(root); root.add(office);
office.position.set(1700, 0, 0);
const seated = { profile: "cityResident", placement: { anchor: { x: 3, y: 2, z: 5, pose: "sit" } } };
const roll = kind => C.seedStream("test:" + kind);
const a = roll("airport"), b = roll("airport");
const airport = () => [0, 1].map(i => ({ profile: "terminalTraveller", placement: { x: 4, z: 2 + i, rng: a } }));
const t0 = performance.now();
C.city.buildingArena = true;
const cast = C.npcLife.definePopulation("airport-authored", { root, entries: airport() });
const interior = C.npcLife.definePopulation("interior:office:3:5", { root: office, entries: [seated] });
C.city.buildingArena = false;
const rollMs = Math.round(performance.now() - t0);
assert.equal(C.cityPeds.length, 0);
assert.equal(cast.actors.filter(Boolean).length, 0);
assert.equal(interior.actors.filter(Boolean).length, 0);
const t1 = performance.now();
const compare = C.npcLife.definePopulation("reference", {
  root, entries: airport().map(e => ({ ...e, placement: { ...e.placement, rng: b } }))
});
const rigMs = Math.round(performance.now() - t1);
assert.equal(compare.actors.filter(Boolean).length, 2);
assert.equal(a(), b(), "pre-reset casts advance the seeded stream identically");
C.npcLife.removePopulation("reference");
C.city.arena = { root, roads: [], lots: [], regions: [] };
const tick = C.updaters.find(q => q.order === 33.8 && String(q.fn).includes("tickPopulations"))?.fn;
assert.ok(tick);
for (let i = 0; i < 4; i++) tick(0.26);
assert.equal(C.cityPeds.length, 2);
assert.equal(interior.actors.filter(Boolean).length, 0);
C.player.pos.set(1700, 0, 0);
for (let i = 0; i < 3; i++) tick(0.26);
assert.equal(C.cityPeds.length, 3);
assert.equal(interior.actors[0].group.parent, office);
assert.equal(interior.actors[0].pos.x, 1703);
C.npcLife.resetCity();
assert.equal(C.cityPeds.length, 0);
root.remove(office); tick(0.26);
assert.equal(C.cityPeds.length, 0, "detached tower stays empty");
root.add(office); tick(0.26); tick(0.26);
assert.equal(C.cityPeds.length, 1);
C.npcLife.removePopulation("interior:office:3:5");
C.npcLife.removePopulation("airport-authored");

// Ground materials share CPU detail, but each town keeps its own splat.
let groundRequests = 0;
const cache = new Map();
C.bakeStats.ship.state = "ready";
const N = C.cityGround.stats().detail;
C.bakeGet = (key, sig) => {
  if (key === "city-ground-detail") {
    groundRequests++;
    return { T1: new Uint8Array(N*N*4), T2: new Uint8Array(N*N*4), T3: new Uint8Array(N*N*4) };
  }
  const row = cache.get(key);
  return row?.sig === sig ? row.data : null;
};
C.bakePut = (key, sig, data) => cache.set(key, { sig, data });
for (let i = 0; i < 3; i++) C.cityGround.material({ xLines: [i*20, i*20+10], zLines: [0, 10], main: false, splat: 128, lots: [] });
assert.equal(groundRequests, 1);
assert.equal(C.cityGround.stats().surfaces, 3);
if (device === "desktop") {
  C.qualityLevel = 2;
  C.CONFIG.GFX_SURFACE_RES = 256;
  C.CONFIG.GFX_SURFACE_TEX = true;
  C.groundSkin({ name: "test-land" });
  for (const name of ["dirt", "sand", "rock"]) {
    assert.equal(cache.get("ground-albedo-" + name)?.data.bytes.length, 256 * 256 * 4);
  }
  const rock = C.surfaceMaps("rock", { res: 256, repeat: 1 });
  assert.ok(rock.map && rock.normalMap && rock.roughnessMap);
  assert.equal(C.surfaceMaps("rock", { res: 256, repeat: 1 }), rock);
}

// Touching wall and trim, including many different floors on the same axis.
const tower = Array.from({ length: 950 }, (_, i) => [0, Math.floor(i/2)*0.85, 0, 3, 0.9, 0.2, i % 2]);
const wall = tower.map(q => [-1, 1, q[1]-0.4, q[1]+0.4, 0, 0.1]);
function solve(name) {
  const shape = tower.map(r => r.slice());
  const it = C.facadeOpenings.resolveCoplanarSteps(shape, wall, undefined, () => false, name);
  let r; do { r = it.next(); } while (!r.done);
  return { shape, moved: r.value };
}
const original = solve();
assert.ok(original.moved);
assert.deepEqual(solve("test"), original);
const cached = cache.get("test");
assert.ok(cached);
assert.deepEqual(solve("test"), original);
assert.equal(cache.get("test"), cached);
wall[0][4] -= 0.000001;
assert.deepEqual(solve("test"), solve());
assert.notEqual(cache.get("test").sig, cached.sig);

// Road packing must not weld separate lanes, colours or normals into one.
for (const lanes of [true, false]) {
  const acc = new C._hwyKit.Acc(lanes);
  for (let i = 0; i < 7; i++) {
    acc.p.push(1 + (i === 1 ? 0.001 : 0), 2, 3); acc.n.push(0, 1, i === 2 ? 0.1 : 0);
    acc.c.push(1, i === 3 ? 0.2 : 0, 0);
    if (lanes) { acc.lane.push(0, 0, i === 4 ? 0.14 : 0, 0); acc.sec.push(0, i === 5 ? 1 : 0, 0, 0); }
  }
  const mesh = acc.mesh(new THREE.MeshBasicMaterial());
  assert.deepEqual([...mesh.geometry.index.array], lanes ? [0,0,1,2,3,4,0] : [0,0,1,2,0,0,0]);
  assert.equal(mesh.geometry.attributes.position.getX(0), 1);
}

// Touching edges are permitted. Inserting a lot must block the next query.
C.cityWaterAt = () => false; C.floorAt = () => 0;
const lots = [], road = { x: -96, z: 0, vertical: true, w: 10, len: 200 };
const clear = C.cityParcelFilter({ roads: [road] }, lots, []);
assert.equal(clear(-80, 0, 8, 8), true);
assert.equal(clear(-81, 0, 8, 8), false);
assert.equal(clear(-81, 0, 8, 8, road), true);
lots.push({ cx: -80, cz: 0, w: 8, d: 8 });
assert.equal(clear(-80, 0, 8, 8), false);

// An actual car requesting a partially warmed model finishes that one job.
const queued = [], jobs = [];
window.requestIdleCallback = cb => queued.push(cb);
const work = C.inPieces, build = C.cityBuildPlayerCarVisual;
let templates = 0;
C.cityBuildPlayerCarVisual = function (...args) { templates++; return build.apply(this, args); };
C.inPieces = (it, opts) => {
  const job = work(it, opts);
  if (opts?.name?.startsWith("fleet ")) jobs.push(job);
  return job;
};
C.spawnCityTraffic(0);
assert.equal(templates, 0);
if (device === "desktop") {
  queued.shift()({ didTimeout: true });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].it.next().done, false);
  const first = C.emergencyKit.models.interceptor[0];
  C.cityWarmCarLooks([first, first]);
  assert.ok(jobs[0].done);
  assert.equal(templates, 1);
}
assert.deepEqual(errors, []);
print({ device, rollMs, rigMs, groundRequests, templates, moved: original.moved });
