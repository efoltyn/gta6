// Compare actual triangle surfaces around a tee, including the flats between
// vertices. Measure knee, wrist and trouser relief in the same posed rig.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({ console, Math, performance });
ctx.window = ctx.self = ctx;
ctx.CBZ = { CONFIG: {}, onAlways() {}, onUpdate() {}, on() {} };
for (const f of ['vendor/three.r187', 'world/materials', 'systems/fphands', 'entities/footwear', 'entities/character']) {
  const path = new URL('../src/' + f + '.js', import.meta.url);
  vm.runInContext(readFileSync(f.endsWith('character') && process.argv[2] || path, 'utf8'), ctx, {filename:f});
}
const { THREE:T, CBZ } = ctx;
const skin = 0xb87955;
const colors = { skin, torso:0x315f94, collar:0x315f94, arms:0x315f94, legs:0x202c3c, shoes:0x201a18, hair:0x2b1b12 };
const ray = new T.Raycaster();
function radius(mesh, t, a) {
  const {y0, sy} = mesh.geometry.userData.limb;
  const dir = new T.Vector3(Math.sin(a), 0, Math.cos(a)).transformDirection(mesh.matrixWorld);
  const from = mesh.localToWorld(new T.Vector3(0, y0 - t * sy, 0));
  ray.set(from.add(dir), dir.negate());
  const hit = ray.intersectObject(mesh, false)[0];
  assert(hit, mesh.geometry.name + ' uncovered at ' + t);
  return (1 - hit.distance) * 1000;
}
for (const lod of [1, 2]) {
  let min = Infinity, max = -Infinity, exposed = 0, samples = 0, tris = 0;
  for (const body of [{}, {build:'f'}, {age:7}, {physique:'muscular'}]) {
    const r = CBZ.makeCharacter({...colors, ...body, shortSleeve:true, shins:skin});
    r.setHandLod(lod);
    const arm = r.parts.la.userData, leg = r.parts.ll.userData;
    arm.low.rotation.x = -1.7;
    r.parts.la.rotation.z = 0.6;
    r.group.updateMatrixWorld(true);
    for (const m of [arm.main, arm.main.userData.bare, arm.lower, leg.main, leg.lower]) tris += m.geometry.index.count / 3;
    for (const t of [0.412, 0.43, 0.449]) for (let j = 0; j < 72; j++) {
      const a = j * Math.PI / 36;
      const mm = radius(arm.main,t,a) - radius(arm.main.userData.bare,t,a);
      min = Math.min(min, mm); max = Math.max(max, mm);
      samples++; if (mm < 0) exposed++;
    }
  }
  console.log({lod, samples, exposed, min, max, tris});
  if (!process.argv[2]) assert(exposed === 0 && max < 20);
}

// Protrusion from the local taper at each fold, in rendered millimetres.
// Pose each joint while measuring in world space so a detached section fails.
const r = CBZ.makeCharacter(colors), shorts = CBZ.makeCharacter({...colors, shins:skin});
for (const deg of [0, 45, 90, 135]) {
  for (const rig of [r, shorts]) {
    rig.parts.ll.userData.low.rotation.x = deg * Math.PI / 180;
    rig.parts.la.userData.low.rotation.x = -deg * Math.PI / 180;
    rig.group.updateMatrixWorld(true);
  }
  const relief = (mesh,a,t0,t,t1) => radius(mesh,t,a) -
    ((t1-t)*radius(mesh,t0,a) + (t-t0)*radius(mesh,t1,a))/(t1-t0);
  const folds = {
    cuff: relief(r.parts.la.userData.lower,Math.PI/2,0.48,0.76,0.9),
    ankle: relief(r.parts.ll.userData.lower,0,0.5,0.84,0.99),
    knee: relief(r.parts.ll.userData.lower,Math.PI,0.01,0.14,0.40),
    shorts: relief(shorts.parts.ll.userData.main,Math.PI/2,0.66,0.86,0.929),
  };
  console.log(deg, folds);
  if (!process.argv[2]) for (const mm of Object.values(folds)) assert(mm > 0.5 && mm < 12);
}
