// A change of camera distance may swap the entire crowd's wardrobe in one
// update. Use the shipping rigs and scheduler, with a stationary crowd to make
// the final geometry and identity reproducible.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadGame } from './lib/city-node.mjs';
const read = fs.readFileSync;
fs.readFileSync = function (path, ...args) {
  const src = read.call(this, path, ...args);
  if (!String(path).endsWith('/city/peds.js')) return src;
  const key = '  CBZ.onUpdate(34, function (dtFrame) {';
  assert(src.includes(key));
  return src.replace(key, '  CBZ.testCuts={requestCut,finishCuts,cuts,spareCuts};\n' + key);
};
const {
  CBZ: C,
  THREE: T,
  print,
  errors,
} = loadGame({ frontier: process.argv.includes('--frontier'), device: 'phone' });
fs.readFileSync = read;
const { requestCut, finishCuts, cuts, spareCuts } = C.testCuts;
C.game.mode = 'city';
C.player.pos.set(0, 0, 0);
C.camera.position.set(0, 1.7, 25);
const count = 36,
  people = [];
const rigLod = (p) => p.char.parts.ll.userData.main.userData.limb.lod;
for (let i = 0; i < count; i++) {
  const p = C.cityMakePed(i % 6, Math.floor(i / 6), C.seedStream('closet' + i), {
    rigSeed: 2000 + i,
    gender: i % 2 ? 'f' : 'm',
    job: 'teacher',
    _mobLod: true,
  });
  assert.equal(rigLod(p), 2);
  p._handLod = 2;
  p.char.inCrowd = true;
  people.push(p);
}
const rigs = people.map((p) => p.char);
let frame = 0,
  peak = 0,
  worst = 0;
function turn(tier) {
  C._matrixOwnStamp = ++frame;
  const before = people.filter((p) => p._handLod === tier).length;
  for (let j = count - 1; j >= 0; j--) if (people[j]._handLod !== tier) requestCut(people[j], tier, j);
  const t = performance.now();
  finishCuts();
  worst = Math.max(worst, performance.now() - t);
  assert(!cuts.length && spareCuts.every((q) => !q.p && !q.rig));
  const done = people.filter((p) => p._handLod === tier).length;
  peak = Math.max(peak, done - before);
  assert(done - before <= 4);
  for (const [j, p] of people.entries()) {
    assert.equal(p.char, rigs[j]);
    assert.equal(p._handLod, rigLod(p));
  }
  return done;
}
for (let i = 0; i < 8; i++) turn(0);
assert(
  people.every((p) => rigLod(p) === 2),
  'preparing the exit changed the drawn body',
);
for (const tier of [1, 2, 1]) {
  let n = 0;
  for (let i = 0; i < 300 && n < count; i++) {
    n = turn(tier);
    if (n > 0) assert.equal(people[0]._handLod, tier);
  }
  assert.equal(n, count);
}
requestCut(people[0], 2, 0);
people[0].dead = true;
const p = people[1],
  old = p.char;
requestCut(p, 2, 1);
p.char = people[2].char;
finishCuts();
p.char = old;
assert(people.every((q) => rigLod(q) === 1));
// A clothing change after the crowd has moved closer still needs the
// right body at today's distance, including parts that were never visible.
for (const rig of rigs) {
  assert.equal(C.cityClothesBare(rig), 0);
  C.cityApplyClothes(rig, null);
  assert.equal(C.cityClothesBare(rig), 0);
  const torso = rig.skinSlots.torso[0],
    part = torso.userData.torsoPart;
  if (part) assert.equal(part.lod, 1);
}
// A parked Vista with a dent or sticker still has a body after exit.
// Exercise the same callback order as carbench's 37.94 tick.
const H = C.carHero.vista,
  pit = new T.Group(),
  door = new T.Group();
door.name = 'door_RL';
const body = new T.Group();
body.add(door, pit);
const u = pit.userData;
u.dent = new T.Group();
u.onLid = new T.Group();
u.onDoor = true;
const car = { pos: new T.Vector3(), heading: 0, _crash: { rear: 0.5 } };
for (let i = 0; i < 20; i++) {
  H.sway(pit, car, 1 / 30);
  H.live?.(pit, i < 2 ? car : null);
}
assert(!u.dent.visible && !u.onLid.visible);
car._crash = null;
door.rotation.y = 0.42;
H.sway(pit, car, 1 / 30);
assert(!u.dent.visible && u.onLid.visible);
door.rotation.y = 0;
H.sway(pit, car, 1 / 30);
assert(u.dent.visible && u.onLid.visible);
assert.deepEqual(errors, []);
print({ count, frames: frame, peak, worstMs: +worst.toFixed(1) });
