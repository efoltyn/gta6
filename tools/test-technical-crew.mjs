// node tools/test-technical-crew.mjs [--frontier] [--phone]
// One city per process. Exercise the actual unit loader and the same seat book
// used by city drivers, army occupants and the unoccupied parked machine.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';

const frontier = process.argv.includes('--frontier'), phone = process.argv.includes('--phone');
const game = loadGame({frontier, device: phone ? 'phone' : 'desktop'});
const {CBZ:C, THREE:T, print} = game;
C.studio ||= {};
C.studio.root = 'src/';
C.loopHold = true;
C.game.mode = 'city';
const pending = C.milModels.load(['technical']);
for (let i = 0; i < 180 && !C.milModels.has('technical'); i++) await game.play(1);
await pending;
C.game.state = 'playing';
const dt = phone ? 1 / 30 : 1 / 60;
function nearby() {
  C.player.pos.set(4, 0, 1);
  C.playerChar.group.position.copy(C.player.pos);
  C.camera.position.set(0, 1.47, 7.6);
  C.camera.lookAt(0, 1.4, 0);
  C.camera.updateMatrixWorld(true);
}
nearby();
const unit = C.milModels.build('technical', {seed:frontier ? 3 : 2, ground:'sand', side:'red', nation:'black'});
assert(unit, 'technical available');
const {rig, veh, group} = unit, {seats} = veh, D = C.vehicleDrive;
C.scene.add(group);
group.position.set(-1.04, 0, 0);
group.rotation.y = -1.44;
group.updateMatrixWorld(true);
assert.deepEqual(seats.map(s => s.seat), ['driver','gunner','commander','loader','passenger','passenger']);
assert.equal(veh.wpn[0].w.seat, 'gunner');
assert.equal(veh.wpn[0].w.needs, 'loader');
const posts = [rig.figs.driver, rig.gunner.obj, rig.figs.commander, rig.figs.loader, ...rig.figs.passenger];
assert.equal(new Set(posts).size, seats.length);
function tick(n=1) {
  for (let i = 0; i < n; i++) {
    game.clock.skew += 1000 * dt;
    C.now = performance.now();
    C._matrixOwnStamp = (C._matrixOwnStamp || 0) + 1;
    C.cityAnimateUnit(veh, dt, 0);
    assert(!veh._animErr, 'technical animator threw');
  }
  group.updateMatrixWorld(true);
}
const checks = [], originals = posts.map(p => p.material);
const glazing = [];
group.traverseVisible(o => { if (o.userData.hkKey === 'glassT') glazing.push(o.material); });
assert(glazing.length && glazing.every(m => m.transparent && m.opacity > 0 && m.opacity < 1), 'tinted cab windows');
const rider = p => p.getObjectByName('Technical crew');
const report = {frontier, phone, checks, detail:[]};
function occupancy(label, mask) {
  const expected = Array.from(mask, c => c === '1');
  if (!veh.dead) assert.deepEqual(seats.map(s => !!(s.implicit || s.man)), expected, label+' seat book');
  const visible = new Set();
  group.traverseVisible(obj => visible.add(obj));
  assert.deepEqual(posts.map(p => visible.has(p)), expected, label+' visible posts');
  const details = [];
  for (const o of visible) if (o.name === 'Technical crew') details.push(o);
  let people = 0;
  for (const [i, p] of posts.entries()) {
    const human = rider(p);
    if (!expected[i]) continue;
    const detail = visible.has(human);
    assert.equal(p.material.visible, !detail, label+' seat '+i+': exactly one person');
    if (detail) people++;
    else assert.equal(p.material, originals[i], label+' original seat restored');
  }
  assert.equal(details.length, people, label+': no orphan or duplicate people');
  if (!label.startsWith('mask ')) checks.push(label);
  return details.length;
}
occupancy('parked','000000');
C.cityUnitCrew(veh, true);
tick();
occupancy('city driver','111100');
const left = {id:101}, right = {id:102};
assert.equal(D.seat(seats, left, 'passenger'), seats[4]);
tick();
occupancy('one rider','111110');
assert.equal(D.seat(seats, right, 'passenger'), seats[5]);
assert.equal(D.seat(seats, {id:103}, 'passenger'), null);
tick(2 / dt);
assert(occupancy('all six','111111') > 0, 'ordinary update shows detail before forced warmup');
C.cityTechnicalCrew(veh, true);
group.updateMatrixWorld(true);
assert.equal(occupancy('warm','111111'), 6);
for (const i of posts.keys()) {
  const man = rider(posts[i]), head = man.getObjectByName('head');
  const seen = new Set();
  man.traverseVisible(o => seen.add(o));
  assert(seen.has(head) && head.isMesh && head.material.visible, 'visible head at '+i);
  assert(seen.has(man.getObjectByName('eye')) || seen.has(man.getObjectByName('farEyes')), 'visible eyes at '+i);
  const headPos = posts[i].worldToLocal(head.getWorldPosition(new T.Vector3()));
  assert(headPos.y > .32 && headPos.y < 1.1 && Math.hypot(headPos.x, headPos.z) < .8, 'head over hips at '+i);
  const ak = man.getObjectByName('AK-47');
  if (seats[i].seat === 'passenger') {
    assert(seen.has(ak), 'visible AK-47 at '+i);
    let parts = 0;
    ak.traverseVisible(o => { if (o.isMesh && o.material.visible && o.geometry.attributes.position?.count) parts++; });
    assert(parts, 'AK-47 geometry at '+i);
  }
  report.detail.push({post:i, headHeight:+headPos.y.toFixed(3), rifle:seen.has(ak)});
}
// Measure actual vertices rather than a loose world-aligned box after yaw.
const local = new T.Matrix4(), transform = new T.Matrix4(), point = new T.Vector3();
function bodyBounds(root) {
  const box = new T.Box3();
  local.copy(rig.body.matrixWorld).invert();
  root.traverseVisible(m => {
    if (!m.isMesh || !m.material.visible) return;
    const pos = m.geometry.attributes.position;
    transform.multiplyMatrices(local, m.matrixWorld);
    for (let i = 0; i < pos.count; i++) box.expandByPoint(point.fromBufferAttribute(pos, i).applyMatrix4(transform));
  });
  assert(!box.isEmpty(), 'physical geometry');
  return box;
}
report.cabBounds = [0,2].map(i => {
  const box = bodyBounds(rider(posts[i]));
  assert(box.max.y <= 1.785 && Math.abs(box.min.y - .62) < .012,
    'seat '+i+' between floor and roof, measured '+box.min.y+' .. '+box.max.y);
  return [+box.min.y.toFixed(4), +box.max.y.toFixed(4)];
});
const calm = posts[1].position.y;
veh.tgt = {pos:new T.Vector3(8, 7, -16)};
veh.sees = true;
rig.turret.rotation.y = 1.2;
tick(1 / dt);
assert(posts[1].position.y < calm - .04, 'gunner gets behind the shield');
assert.equal(posts[1].parent, rig.turret, 'gunner stays on turret');
// Measure the posed hands against the actual spade centres in gun space.
// This covers elevation changes while the turret and truck turn.
const grip = C.charArmTo.contactOf('grip'), gunner = rig.bedCrew[0].ch;
report.gripGapMm = [];
for (const pitch of [0, -.32, .12, -.56, -1]) {
  group.rotation.y += .12;
  rig.turret.rotation.y -= .18;
  rig.gun.rotation.x = pitch;
  tick();
  let maxGap = 0;
  for (const side of [-1, 1]) {
    const hand = gunner.parts[side < 0 ? 'ra' : 'la'].userData.cap;
    const palm = hand.localToWorld(new T.Vector3(grip[0] * Math.sign(hand.userData.side), grip[1], grip[2]));
    const spade = rig.gun.localToWorld(new T.Vector3(.065 * side, 0, -.49));
    maxGap = Math.max(maxGap, palm.distanceTo(spade));
  }
  report.gripGapMm.push(Math.round(maxGap * 1000));
  assert(maxGap < (pitch === 0 || pitch === -.32 ? .01 : .04), 'hand misses spade at pitch '+pitch+': '+maxGap);
}
// Sweep every boot vertex, including the outsole, in truck-body coordinates.
// The two riders dangle over the rails. Only the gunner's boots travel in the bed.
const boots = new T.Box3();
rig.gun.rotation.x = -.32;
let soleGap = 0;
assert.equal(gunner.skinSlots.shoes.length, 2);
for (let degrees = 0; degrees < 360; degrees += 2) {
  rig.turret.rotation.y = degrees * Math.PI / 180;
  veh.sees = degrees < 180;
  tick();
  for (const shoe of gunner.skinSlots.shoes) {
    const bounds = bodyBounds(shoe);
    soleGap = Math.max(soleGap, Math.abs(bounds.min.y - .885));
    boots.union(bounds);
  }
}
report.soleGapMm = Math.round(soleGap * 1000);
assert(soleGap < .01, 'gunner leaves the floor by '+soleGap+' m');
const {min, max} = boots;
report.bootBounds = [...min.toArray(), ...max.toArray()].map(n => +n.toFixed(4));
assert(!boots.isEmpty() && Math.max(Math.abs(min.x), Math.abs(max.x)) <= .82 && min.z >= -2.6 && max.z <= -.37,
  'gunner boots outside bed '+report.bootBounds.join(', '));
C.camera.position.set(1, 2, 32);
tick();
assert.equal(occupancy('middle distance','111111'), 4, 'cab steps down before bed occupants');
assert(posts[0].material.visible && posts[2].material.visible, 'cab returns to seated geometry');
C.camera.position.set(125, 2, 125);
C.camera.updateMatrixWorld(true);
C.player.pos.set(123, 0, 122);
C.playerChar.group.position.copy(C.player.pos);
tick(1 / dt);
assert.equal(occupancy('distant','111111'), 0, 'distant anchors use only original geometry');
nearby();
tick(1 / dt);
C.cityTechnicalCrew(veh, true);
assert.equal(occupancy('returned','111111'), 6);
assert.equal(D.unseat(seats, seats[4]), left);
tick();
occupancy('first rail exits','111101');
assert.equal(D.unseat(seats, seats[5]), right);
C.cityUnitCrew(veh, false);
tick();
occupancy('all out','000000');
// In particular a killed driver, loader or first rider cannot shift another occupant.
for (let bits = 0; bits < 64; bits++) {
  const mask = bits.toString(2).padStart(6, '0');
  seats.forEach((s, i) => { s.implicit = mask[i] === '1'; });
  tick();
  occupancy('mask '+mask, mask);
}
report.seatCombinations = 64;
occupancy('six implicit','111111');
veh.vs.wreck = veh.dead = true;
tick();
occupancy('wreck','000000');
print(JSON.stringify(report));
