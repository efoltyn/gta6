// A queued close face can outlive the actor even after the roster lets go.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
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

const pending=[];
for(const p of old){
 const rig=p.char;
 if (!C.human.faceSoon(rig,(it,options)=>{
   const job=C.inPieces(it,options);
   pending.push({job,rig});
   return job;
 },true,false)) assert(rig._faceNext);
}
assert(pending.length>0,"expected queued faces");
const kept=pending.pop();
assert(pending.length>0);
for (const {job,rig} of pending) {
 C.faceForget(rig);
 assert(job.done && !job.it && !rig._faceNext, "pending work held a discarded head");
 C.faceRegister(rig);
 if(!C.human.faceSoon(rig)) rig._faceJob.finish();
 assert(!rig._faceNext && !rig._faceJob && rig._faceReg);
}
kept.job.finish();
assert(!kept.rig._faceNext && !kept.rig._faceJob);
assert.equal(errors.length,0);
print("PASS",pending.length,"canceled faces re-registered, another face finished");
