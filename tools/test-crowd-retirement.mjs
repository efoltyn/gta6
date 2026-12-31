// Ensure only discarded crowd renderers release their registrations. Rows
// still in the crowd must be able to return in newly posted bodies.
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';

const { CBZ: C, print, errors } = loadGame({ device: 'phone', frontier: process.argv.includes('--frontier') });
Object.assign(C.game, { state: 'playing', mode: 'city' });
C.floorAt = () => 0;
C.camera.position.set(0, 1.7, 25);
C.player.pos.set(0, 0, 12);
const M = C.mob;
const tick = () => {
  C.now += 1000 / 30;
  M._step(1 / 30);
};
const initial = C.cityPeds.length;
const count = 8;
const id = M.form({ at: { x: 0, z: 0 }, face: 0, size: count, kind: 'protest', hold: true, quiet: true, anger: 0.05 });
C.cardUp = 1;
const arrive = () => {
  for (let j = 0; j < 40 && M.bodies() < count; j++) tick();
  assert.equal(M.bodies(), count);
  assert.equal(C.cityPeds.length, initial + count);
  return C.cityPeds.filter(p => p._mob === id);
};
const old = arrive();
const rows = old.map(p => p._mobAgent);
const jobs = old.map(p => p.char._lookJ);
assert.equal(old.length, count);
assert(jobs.some(j => j && !j.done));
for (const p of old) assert(p.char._faceReg && p.char._ww && p.group.parent);
const faces = C.faceAudit().rigs;
C.player.pos.set(620, 0, 630);
for (let j = 0; j < 10; j++) tick();
assert.equal(M.bodies(), 0);
assert.equal(C.cityPeds.length, initial);
assert.equal(M.group(id).count(), count);
assert.equal(C.faceAudit().rigs, faces - count);
for (const p of old) {
  assert(!p.char._faceReg && !p.char._ww && !p.group.parent);
  assert(!p.char._lookJ);
  assert.equal(C.crowds.S.hide[p._mobAgent], 0);
}
for (const job of jobs) if (job) {
  assert(job.done);
  assert.equal(job.it, null);
}
C.player.pos.set(0, 0, 12);
const back = arrive();
for (const row of rows) {
  const p = M.rigOf(row);
  assert(p && !old.includes(p) && back.includes(p));
  assert(p.char._faceReg && p.char._ww && p.group.parent);
  assert.equal(C.crowds.S.hide[row], 1);
}

// A custody refusal, a dead body and a speaker standing apart from the
// crowd must all keep their live registrations.
const speaker = M.stepOut(id);
assert(speaker);
const [held, corpse] = back.filter(p => p !== speaker);
corpse.dead = true;
C.custody = { holds: p => p === held };
M._reset();
for (const p of [held, corpse, speaker]) {
  assert(C.cityPeds.includes(p));
  assert(p.char._faceReg && p.char._ww && p.group.parent);
}

// A canceled fitting has a face before it has a posted actor.
let prepared;
const oldNow = performance.now;
let time = 0;
performance.now = () => (time += 6);
try {
  const it = C.cityPedSteps(Math.random, (rng, stage) => {
    prepared = { group: {}, _faceReg: true, _ww: {} };
    stage._postRig.body = prepared;
  }, function* () { yield; });
  const faceForget = C.faceForget, watchForget = C.wristwatch.forget;
  C.faceForget = ch => { assert.equal(ch, prepared); ch._faceReg = false; };
  C.wristwatch.forget = ch => { assert.equal(ch, prepared); ch._ww = null; };
  assert.equal(it.next().done, false);
  it.return();
  assert(!prepared._faceReg && !prepared._ww);
  C.faceForget = faceForget;
  C.wristwatch.forget = watchForget;
} finally { performance.now = oldNow; }
assert.deepEqual(errors, []);
print({ retired: old.length, returned: back.length, kept: 3, canceled: 1 });
