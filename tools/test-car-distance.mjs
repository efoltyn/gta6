// Exercise the actual far-car meshes, camera, instance buffer and sleep rings.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";
const phone = !process.argv.includes("--desktop");
const w = carWorld({ phone }), { CBZ: C, THREE: T } = w;
if (process.argv.includes("--frontier")) C.frontier = {};
C.city = { arena: { root: C.scene } };
C.sight = () => ({ ...C.camera.position, far: 400 });
w.ctx.innerHeight = phone ? 844 : 1080;
let step;
C.onAlways = (order, fn) => { if (order === 999.55) step = fn; };
w.load("src/frontier/far_car_shapes.js");
w.load("src/frontier/far_forms.js");
const F = C.farForms;
const ray = new T.Ray(), a = new T.Vector3(), b = a.clone(), c = a.clone(), p = a.clone();
const first = (mesh, x, y, dir) => {
  ray.origin.set(x, y, 12 * dir);
  ray.direction.set(0, 0, -dir);
  let nearest = -Infinity, material;
  for (let i = 0; i < mesh.length; i += 13) {
    if (ray.intersectTriangle(a.fromArray(mesh, i), b.fromArray(mesh, i + 3), c.fromArray(mesh, i + 6), true, p) && p.z * dir > nearest) {
      nearest = p.z * dir; material = mesh[i + 12];
    }
  }
  return material;
};
let models = 0, tires = 0, lamps = 0;
for (const [name, spec] of Object.entries(C.farCarShapes)) {
  if (typeof spec === "string" || spec[4]) continue; // aliases and motorcycles
  const mesh = F.form(name), stations = spec[2], width = stations[5 * Math.floor(stations.length / 10) + 3] / 100;
  assert(mesh.length / 13 <= 214 && mesh.every(Number.isFinite), name);
  models++;
  for (const d of [-1, 1]) for (const side of [-1, 1]) {
    assert.equal(first(mesh, side * (width - 0.08), 0.04, d), 5, name + " tire missing from road level");
    tires++;
    const light = d > 0 ? 3 : 4;
    let x = 0, y = 0, points = 0;
    for (let i = 0; i < mesh.length; i += 13) {
      if (mesh[i + 12] !== light || mesh[i] * side <= 0) continue;
      for (const k of [i, i + 3, i + 6]) {
        x += mesh[k]; y += mesh[k + 1]; points++;
        assert(mesh[k + 1] > spec[0] / 100, name + " lamp below sill");
      }
    }
    assert.equal(points, 6, name + " lens missing");
    assert(x * side / points > width * 0.5, name + " lamps pinched to center");
    assert.equal(first(mesh, x / points, y / points, d), light, name + " lens hidden inside body");
    lamps++;
  }
}
assert(models >= 45);
const car = w.make(w.models[3]);
function view(d) {
  C.camera.position.z = d;
  C.camera.updateMatrixWorld();
  step(1 / 30);
}
view(10);
C.carBodyD2(car);
const pool = C.scene.getObjectByName("cars down the road");
const parked = Math.sqrt(C.carParkFadeD2()), moving = Math.sqrt(C.carBodyBase(true));
assert(parked < Math.sqrt(C.carSleepD2()));
if (phone) assert(moving > parked);
const coverage = () => pool.count ? pool.geometry.attributes.aSoft.array[0] : 0;
for (const proxy of [true, false]) for (const ai of [false, true]) {
  car.ai = ai; car._rush = ai; car._proxy = proxy; car.group.visible = !proxy;
  const radius = ai ? moving : parked;
  const fade = (d, outward) => {
    const weights = [coverage()];
    for (let j = 0; j < 15; j++) {
      view(d); weights.push(coverage());
      if (outward && weights.at(-1) < 1) assert(C.carBodyD2(car) > d * d, "body released early");
    }
    if (!outward) weights.reverse();
    assert.equal(weights[0], 0); assert.equal(weights.at(-1), 1);
    assert(weights.find(v => v > 0) < 1 / 32, "first frame exceeds a dither cell");
    assert(new Set(weights).size >= 12);
    for (let j = 1; j < weights.length; j++) assert(weights[j] >= weights[j - 1] && weights[j] - weights[j - 1] < 0.13);
  };
  fade(radius + 2, true);
  assert(F.full(car) && C.carBodyD2(car) < (radius + 2) ** 2);
  car._proxy = false; car.group.visible = false;
  view(radius + 3); assert.equal(coverage(), 1);
  car._proxy = proxy; car.group.visible = !proxy;
  fade(radius - 12, false);
  assert(!F.has(car));
}
w.scrap(car);
for (let i = 0; i < 320; i++) {
  const group = new T.Group();
  group.position.set((i % 20 - 10) * 3, 0, -Math.floor(i / 20) * 5);
  C.scene.add(group);
  C.cityCars.push({ group, pos: group.position, model: w.models[i % 30].model, _deferred: true });
}
for (let i = 0; i < 40; i++) view(100);
const start = performance.now(), frames = 240;
for (let i = 0; i < frames; i++) view(100 + i % 30);
const ms = (performance.now() - start) / frames;
assert.equal(pool.count, 320);
assert.equal(C.scene.children.filter(o => o.isInstancedMesh).length, 1);
assert.equal(F.stats().tris, 320 * 214);
console.log({ phone, frontier: !!C.frontier, models, tires, lamps, parked, moving, cars: pool.count, tris: F.stats().tris, nodeMs: +ms.toFixed(3) });
