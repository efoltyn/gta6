// A car meets 18 live rigs. Compare every blood ray against the general
// raycaster on that exact pose, including panels deformed during impact.
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';
import { performance as timer } from 'node:perf_hooks';
const { CBZ: C, THREE: T, errors, print } = loadGame({ frontier: !process.argv.includes('--city'), device: 'phone' });
const P = C.player,
  root = new T.Group(),
  dt = 1 / 30;
Object.assign(C.game, { state: 'playing', mode: 'city' });
C.scene.add(root);
C.city.arena = {
  root,
  lots: [],
  roads: [],
  shopLots: [],
  minX: -500,
  maxX: 500,
  minZ: -500,
  maxZ: 500,
  groundHeightAt: () => 0,
};
C.cityWorldEnsure();
C.floorAt = () => 0;
C.camera.position.set(0, 3, -5);
P.pos.set(0, 0, 0);
const car = C.cityAddParkedCar(0, -4, 0, { modelName: 'Bison Vista' });
C.cityMaterializeCar(car);
Object.assign(car, { player: true, v: 26, vx: 0, vz: 26 });
Object.assign(P, { driving: true, _vehicle: car });
const rng = C.seedStream('hit');
for (let n = 0; n < 18; n++) {
  const p = C.cityMakePed(-0.63 + (n % 3) * 0.59, Math.floor(n / 3) * 0.65, rng, {
    armed: false,
    rigSeed: 100 + n,
    allowVisibleSpawn: true,
  });
  p.group.visible = true;
  p._spawnHidden = false;
  C.scene.add(p.group);
  C.cityPeds.push(p);
}
C.cityPedsNear = () => C.cityPeds;
C.scene.updateMatrixWorld(true);
const update = C.always.find((u) => u.order === 8 && String(u.fn).includes('updateAir')).fn;
const advance = () => {
  C.now += dt * 1000;
  C._matrixOwnStamp++;
};
for (let i = 0; i < 3; i++) {
  advance();
  update(dt);
}
const cast = C.rayMesh,
  reference = [],
  mismatch = [];
let rays = 0,
  matched = 0,
  packed = 0,
  plainMs = 0,
  fastMs = 0;
function nearest(hits, far) {
  let best = null;
  for (const hit of hits)
    if (hit.face && hit.distance < far) {
      best = hit;
      far = hit.distance;
    }
  return best;
}
C.rayMesh = (mesh, rc, out, scratch) => {
  if (!scratch) return cast(mesh, rc, out);
  reference.length = 0;
  cast(mesh, rc, reference);
  const b = timer.now();
  try {
    cast(mesh, rc, out, scratch);
  } catch (err) {
    mismatch.push(err);
    throw err;
  }
  fastMs += timer.now() - b;
  // Exclude the first pack build from the comparison by measuring
  // the reference again after the fast path has used it.
  reference.length = 0;
  const t2 = timer.now();
  cast(mesh, rc, reference);
  plainMs += timer.now() - t2;
  const a = nearest(reference, rc.far),
    c = nearest(out, rc.far);
  ++rays;
  if (a) ++matched;
  if (c === scratch) ++packed;
  if (!!a !== !!c || (a && (a.point.distanceTo(c.point) > 1e-8 || a.face.normal.distanceTo(c.face.normal) > 1e-8)))
    mismatch.push({ name: mesh.name, d: a?.distance, fast: c?.distance });
  return out;
};
Math.random = C.seedStream('chords');
for (let i = 0; i < 80; i++) {
  advance();
  if (i < 12) {
    car.pos.z += dt * car.v;
    car.group.position.copy(car.pos);
    P.pos.copy(car.pos);
    C.camera.position.z = car.pos.z - 4;
    C.cityCarRunOver(car, car.v);
  } else if (i === 12) {
    Object.assign(car, { v: 0, vx: 0, vz: 0, player: false });
    Object.assign(P, { driving: false, _vehicle: null });
  }
  C.ragdollStep(dt);
  C.ragdollCarPost(dt);
  update(dt);
}
// Also cover backfaces, reflected transforms, geometry edits and the
// range boundary when two panels are at exactly the same distance.
const mesh = new T.Mesh(new T.SphereGeometry(1, 24, 12), new T.MeshBasicMaterial());
const scratch = { point: new T.Vector3(), face: { normal: new T.Vector3() } };
const ray = new T.Raycaster(new T.Vector3(9, 2, 8), new T.Vector3(0, 0, -1));
mesh.position.set(9, 2, 4);
mesh.rotation.y = 1.2;
mesh.scale.set(-1, 1.5, 1.2);
mesh.updateMatrixWorld(true);
const indexed = mesh.geometry;
for (const side of [T.FrontSide, T.BackSide, T.DoubleSide]) {
  mesh.material.side = side;
  for (const geo of [indexed, indexed.toNonIndexed()]) {
    mesh.geometry = geo;
    const p = geo.attributes.position;
    p.setZ(30, p.getZ(30) + 0.12);
    p.needsUpdate = true;
    for (let j = 0; j < 32; j++) {
      ray.ray.origin.x = 8.1 + j * 0.058;
      ray.far = 9;
      const hit = nearest(C.rayMesh(mesh, ray, [], scratch), ray.far);
      if (hit) {
        ray.far = hit.distance;
        C.rayMesh(mesh, ray, [], scratch);
      }
    }
  }
}
const victims = C.cityPeds.filter((p) => p.dead).length,
  live = C.goreAudit().vehicle;
print({ rays, matched, packed, plainMs, fastMs, victims, live });
assert.deepEqual(mismatch, []);
assert(rays > 1000 && packed > 0 && victims > 0);
assert(live.live > 0 && live.floatMm <= 3);
const marks = [];
car.group.traverse((o) => {
  if (o.name === 'gore-car-paint' || o.name === 'gore-car-glass') marks.push(o);
});
assert(marks.length > 0);
C.goreWashCar(car);
for (const m of marks) {
  assert(!m.parent);
  assert(!m.geometry.attributes.position && !m.geometry.attributes.normal && !m.geometry.attributes.uv);
}
assert.deepEqual(errors, []);
