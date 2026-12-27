// node tools/test-flee-footing.mjs [--frontier] [--desktop]
// The pedestrian motor and rig run unmodified on a level stretch of street.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const { CBZ:C, THREE:T, print } = loadGame({frontier, device});
C.loopHold = true;
const root = new T.Group(), point = new T.Vector3();
C.scene.add(root);
Object.assign(C.game, {mode:"city", state:"playing"});
C.city.arena = {root, lots:[], roads:[], shopLots:[], groundHeightAt:()=>0, clampToCity(){}};
C.cityWorldEnsure();
C.player.pos.set(0, 0, 0);
C.camera.position.set(0, 1.7, 0);
const peds = C.updaters.find(x => x.order === 34 && x.fn.toString().includes("_pendingVisReveal")).fn;
const clock = C.updaters.find(x => x.order === 0.04 && x.fn.toString().includes("clock +=")).fn;
const dt = device === "phone" ? 1/30 : 1/60;
let lowest = Infinity, hipRatio = Infinity, frames = 0, lent = 0;

function check(ch) {
  assert.equal(ch.group.position.y, 0);
  ch.group.updateMatrixWorld(true);
  let y = Infinity;
  for (const shoe of ch.skinSlots.shoes) shoe.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const a = mesh.geometry.attributes.position;
    for (let i=0; i<a.count; i++) {
      point.fromBufferAttribute(a, i).applyMatrix4(mesh.matrixWorld);
      y = Math.min(y, point.y);
    }
  });
  const hips = (ch.parts.ll.matrixWorld.elements[13] + ch.parts.rl.matrixWorld.elements[13])/2;
  const ratio = hips / C.gait.geo(ch).Lw;
  assert.ok(Number.isFinite(y) && y > -.025, 'shoe y ' + y + ' at frame ' + frames);
  assert.ok(ratio > .80 && ratio < 1.1, 'hips ' + ratio + ' of normal height at frame ' + frames);
  lowest = Math.min(lowest, y);
  hipRatio = Math.min(hipRatio, ratio);
  frames++;
}

// Behind the loading card the third of a build has the paces of a street walked for all of them, on the spot.
{
  const make = (n) => C.cityMakePed(40 + n * 4, 40, () => .51, {job:"tourist", armed:false, allowVisibleSpawn:true});
  const full = () => [...C.gait.shareWalks.values()].filter(t => t.full).length;
  C.cardUp = 1; const t0 = performance.now();
  const three = [make(0), make(1)]; assert.equal(full(), 0, "two of a build are no town");
  three.push(make(2)); assert.equal(full(), 10, "the walks of a street were not made behind the card");
  C.cardUp = 0; print("three people and ten walks behind the card, ms", Math.round(performance.now() - t0));
  const ch = three[0].char; for (let i = 0; i < 3; i++) { C.now += dt*1000; C.gait.share(ch, 1.4, dt, false); }
  assert.equal(C.gait.share(ch, 1.4, dt, true), true, "his first far stride was not lent");
  for (const p of three) { const i = C.cityPeds.indexOf(p); if (i >= 0) C.cityPeds.splice(i, 1); p.group.removeFromParent(); }
}

for (const online of [false, true]) {
  C.net.active = online;
  const p = C.cityMakePed(0, -6, () => .51, {job:"tourist", armed:false, allowVisibleSpawn:true});
  root.add(p.group);
  C.cityPeds.push(p);
  // Start in an abandoned cover pose and run across both distance bands.
  Object.assign(p, {state:"flee", alarmed:25, panic:1, baseSpeed:2, _fleeTill:C.now + 25000});
  p.target.set(0, 0, -160);
  p.char.crouch = true;
  p.char.pose = "coverHead";
  const before = lent;
  for (let i=0; i < 17/dt; i++) {
    C.now += dt*1000;
    clock(dt);
    peds(dt);
    C.gait.practiseStep(3);                      // (core/loop.js does it after the step: CBZ.inPieces)
    assert.equal(p.state, "flee");
    assert.equal(p.char.crouch, false);
    assert.notEqual(p.char.pose, "coverHead");
    check(p.char);
    if (p.char._walk?.on) lent++;
  }
  assert.ok(-p.pos.z > 65);
  // whoever plays with somebody else sees the same legs: a planted stride, borrowed, out to where nobody is drawn
  assert.ok((lent - before)*dt > 5, "ran on a borrowed stride for " + ((lent - before)*dt).toFixed(1) + " s");
  C.cityPeds.splice(C.cityPeds.indexOf(p), 1);
  root.remove(p.group);
}

// A sustained crouch used to pass the pose-change test and become the
// reference stride for unrelated people of the same build and speed.
function runner() {
  const ch = C.makeCharacter({build:"f", skin:0xaa7755, torso:0x233973, arms:0x233973, legs:0x333333, shoes:0x111111});
  C.walkStyle.know(ch, {style:"easy", seed:1});             // (a stride is lent between people who walk alike)
  return ch;
}
const ch = runner();
const speed = 6.3;
function advance(rig, distance, small) {
  clock(dt);
  C.now += dt*1000;
  rig.group.position.z += dt*speed;
  C.camera.position.z = rig.group.position.z - distance;
  return C.gait.share(rig, speed, dt, small);
}
ch.crouch = true;
for (let i=0; i<220; i++) assert.equal(advance(ch, 8, false), false);
assert.ok(ch._cb > .95);
assert.equal(C.gait.lendable(ch, speed), false, "a crouch asks for no upright stride");
C.camera.position.set(800, 2, 800);
C.gait.practise(runner());
for (let i=0; i<4000 && C.gait.practiseStep(160); i++) C.now += 16;
assert.ok(C.gait.shareWalks.get(ch._walk.key + Math.round(speed/.3)).full, "offscreen practice needs planted feet");
for (let i=0; i<25; i++) assert.equal(advance(ch, 35, true), false, "crouched runner borrowed an upright stride");
const upright = runner();
let borrowed = 0;
for (let i=0; i<160; i++) {
  const small = i>=35 && i<105;
  if (advance(upright, small ? 35 : 9, small)) borrowed++;
  check(upright);
}
assert.ok(borrowed > 55, "tested the cached stride and return");
print({frontier, device, frames, lent, borrowed, lowest, hipRatio});
