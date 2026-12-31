// Exercise actual scheduled holds, including the common case where two bodies
// with the same proportions are waiting on one answer.
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';
const frontier = process.argv.includes('--frontier');
const { CBZ: C, print, errors } = loadGame({ frontier, device: 'phone' });
Object.assign(C.game, { state: 'playing', mode: 'city' });
C.cardUp = 0;
C.gunHold.prepare('sidearm');
const jobs = [];
const enqueue = C.inPieces;
C.inPieces = (it, opts) => { const j = enqueue(it, opts); jobs.push(j); return j; };
const rig = () => {
  const char = C.makeCharacter({ build: 'm', torso: 0x2c3440, arms: 0x2c3440, legs: 0x23272e,
    shoes: 0x2b2b2b, skin: 0xc99b80, hair: 0x2a2018 }, 2);
  char.parts.ra.position.x += 0.001; // different from the load-card stand-in
  C.scene.add(char.group);
  const a = { char, group: char.group, weapon: 'Pistol', armed: true };
  C.gunSoon(a);
  return a;
};
const retire = a => { C.scene.remove(a.group); C.forgetGunJobs(a.char); };
const active = () => jobs.filter(j => !j.done && j.name === 'how he holds it');
const draw = a => assert(C.gunHold.ready(a.char, a._weaponProp, true));
const first = rig(), early = first._gunJ;
retire(first);
early.finish();
assert(early.done && !early.it && !first._gunJ && !first._weaponProp);
const mid = rig(), interrupted = mid._gunJ;
assert(!interrupted.it.next().done && mid._weaponProp);
assert(!interrupted.it.next().done);
mid.dead = true;
assert(interrupted.it.next().done && !mid._gunJ);
interrupted.drop();
const a = rig(), b = rig(), pending = a._gunJ;
for (const actor of [a,b]) {
  assert(!actor._gunJ.it.next().done);
  draw(actor);
}
assert.equal(active().length, 1);
const shared = active()[0];
assert(!shared.it.next().done);
retire(a);
assert(pending.done && !pending.it && !a._gunJ);
assert(shared.done && !shared.it);
assert.equal(active().length, 1);
active()[0].finish();
draw(b);
assert(b._weaponProp.userData._ready);
assert.equal(active().length, 0);
b._gunJ.finish();
assert(!b._gunJ);
assert.deepEqual(errors, []);
print({ frontier, canceledBeforeBuild: true, stoppedOnDeath: true, sharedHoldTransferred: true });
