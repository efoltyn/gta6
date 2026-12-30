// Full phone crowd actors, promotion hand-off, and a mass exit search.
// The arena is flat. Supply a counted navigation graph to isolate fan-out
// from city size and terrain. No game renderer or browser is required.
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';
const { CBZ: C, print, errors } = loadGame({ device: 'phone', frontier: process.argv.includes('--frontier') });
const M = C.mob,
  ST = C.crowds,
  S = ST.S;
Object.assign(C.game, { state: 'playing', mode: 'city' });
C.floorAt = () => 0;
C.camera.position.set(0, 1.7, 25);
C.player.pos.set(0, 0, 12);
const G = ST.group({ own: true, whole: true });
let i;
for (let j = 0; j < 40; j++) {
  i = G.add(0, 0, 0, 0);
  ST.flee(i, 0, 3, 5);
  if (j < 39) G.remove(i);
}
const posted = ST.audit().active;
const gpu = C.crowdGPU;
C.crowdGPU = null; // Manual simulation clock for this one hash tick.
ST._step(0.1);
C.crowdGPU = gpu;
print({ recycledEntries: posted, remainingSeconds: S.panicT[i] });
assert.equal(posted, 1);
assert(Math.abs(S.panicT[i] - 4.9) < 0.001);
assert.equal(ST.ahead(0, -2, 0, 1, 4, 1), 2);
S.hide[i] = 1; // The NPC now has the live collision body. The hash is still warm.
assert.equal(ST.ahead(0, -2, 0, 1, 4, 1), Infinity);
assert.equal(ST.ray(0, 1, -2, 0, 0, 1, 4), null);
assert.equal(ST.runOver(0, 0, 1.5, 12, { byPlayer: true }), 0);
assert(ST.alive(i));
G.dispose();

// 90% of the 220 mobile slots belong to the rally. The rest are reserved for the line.
const count = process.argv.includes('--full') ? 198 : 36;
const id = M.form({
  at: { x: 0, z: 0 },
  face: 0,
  size: count,
  seed: 33,
  kind: 'protest',
  hold: true,
  quiet: true,
  anger: 0.05,
});
const tick = () => {
  C.now += 1000 / 30;
  M._step(1 / 30);
};
// A failed optional accessory after the NPC has been posted must never
// orphan an actor and then create a second one for that row on retry.
const initial = C.cityPeds.length,
  dress = gpu.dressRig;
let failures = 0;
gpu.dressRig = (...args) => {
  dress(...args);
  if (!failures) {
    failures++;
    throw new Error('test accessory unavailable');
  }
};
C.cardUp = 1;
const t = performance.now();
for (let j = 0; j <= count + 12 && M.bodies() < count; j++) tick();
C.cardUp = 0;
gpu.dressRig = dress;
assert.equal(failures, 1);
assert.equal(C.cityPeds.length - initial, count);
const people = C.cityPeds.filter((p) => p._mob === id);
const lod = (p) => p.char.parts.ll.userData.main.userData.limb.lod;
const far = people.filter((p) => lod(p) === 2);
print({ count, actors: people.length, distant: far.length, buildMs: Math.round(performance.now() - t) });
assert.equal(people.length, count);
assert.equal(M.group(id).count(), count);
assert.equal(far.length, count);
for (const p of people) {
  assert(
    p.name &&
      p.group.parent &&
      p.hp > 0 &&
      p.char.head?.geometry.attributes.position.count &&
      p.char.face?.eyeL &&
      p.char.face?.eyeR,
  );
  assert.equal(M.rigOf(p._mobAgent), p);
  assert.equal(p._handLod, lod(p));
  assert.equal(p.char._lodExt, true);
  assert.equal(S.hide[p._mobAgent], 1);
}
const meshSignature = (p) => {
  const result = [];
  p.group.traverseVisible((o) => {
    if (o.isMesh)
      result.push([o.name, o.geometry.attributes.position.count, o.geometry.index?.count, o.material?.color?.getHex()]);
  });
  return result;
};
for (let j = 0; j < 3; j++) {
  const opts = {
    gender: j === 2 ? 'm' : 'f',
    job: 'teacher',
    outfit: 0x253441,
    rigSeed: 38 + j,
    allowVisibleSpawn: true,
  };
  const actor = (mob, z) => C.cityMakePed(0, z, C.seedStream('mob' + j), { ...opts, _mobLod: mob });
  const old = actor(false, 0),
    now = actor(true, 0);
  assert.equal(lod(actor(true, 20)), 1);
  assert.equal(lod(now), 2);
  assert.equal(now.name, old.name);
  const near = meshSignature(old);
  old.char.setHandLod(2);
  assert.deepEqual(meshSignature(now), meshSignature(old));
  now.char.setHandLod(1);
  assert.deepEqual(meshSignature(now), near);
}
let planned = 0;
const waypoint = { x: 0, z: 0 }; // cityNav shares scratch points from call to call.
C.cityNav = {
  indoorLotAt() {
    return null;
  },
  nearestExit(x, z, dx, dz) {
    planned++;
    return { x: x + dx * 17, z: z + dz * 17 };
  },
  routeTo(x, z, ex, ez, out) {
    out.length = 0;
    waypoint.x = ex;
    waypoint.z = ez;
    out.push(waypoint);
    return out;
  },
};
// The president drives into the crowd, stops, steps out and runs among them.
C.cityHasGun = () => false;
C.city.playerActor ||= { pos: C.player.pos, player: true };
C.player.driving = true;
C.player._vehicle = { player: true, pos: C.player.pos, v: 9 };
C.player.pos.copy(people[0].pos);
for (let j = 0; j < 3; j++) {
  people[j].hp -= 15;
  people[j].mem = C.city.playerActor;
}
for (let k = 0; k < 20; k++) tick();
C.player.driving = false;
C.player._vehicle = null;
C.player.velZ = 4;
for (let k = 0; k < 4; k++) {
  C.player.pos.z += 4 / 30;
  tick();
}
const aggressors = people.filter((p) => p.rage === C.city.playerActor);
print({ aggressors: aggressors.length, states: [...new Set(people.map((p) => p.state))] });
assert(aggressors.length > 0);
C.player.velZ = 0;
planned = 0;
C.now += 1000 / 30;
M.disperse(id, true, { x: 30, z: 30 });
const immediate = people.filter((p) => p.state === 'flee' && p.target.distanceTo(p.pos) > 1).length;
print({ immediate, planned });
assert.equal(immediate, count);
assert(planned > 0 && planned <= 12);
// A new fight or a changed goal wins over an outstanding exit request.
const pending = people.filter((p) => !p.path?.length);
const [fighter, redirected] = pending;
fighter.state = 'fight';
fighter.rage = C.city.playerActor;
redirected.target.set(-55, 0, -55);
let maxPerTick = planned,
  frames = 0;
while (frames < count && planned < count - 2) {
  frames++;
  const prev = planned;
  tick();
  maxPerTick = Math.max(maxPerTick, planned - prev);
}
print({ planned, maxPerTick, frames });
assert.equal(planned, count - 2);
assert(maxPerTick <= 12);
for (const p of people)
  if (p !== fighter && p !== redirected) {
    assert(p.path?.length);
    assert.equal(p.path[0].x, p.finalGoal.x);
    assert.equal(p.path[0].z, p.finalGoal.z);
  }
assert.equal(redirected.target.x, -55);
assert.equal(fighter.state, 'fight');
assert.deepEqual(errors, []);
// A burst from one position keeps the same exit. A second threat on the
// other side requires a new route immediately.
const runner = people.find((p) => p.path?.length && p.state === 'flee' && !p.moveOrder);
assert(runner);
const start = planned;
C.now += 70;
for (let k = 0; k < 10; k++) C.cityFleeFrom(runner, 30, 30);
assert.equal(planned, start);
C.cityFleeFrom(runner, -20, 30);
assert.equal(planned, start + 1);
