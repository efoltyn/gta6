// Run once per game, with --frontier for Frontier. Drive the real network
// receive handler and render pass, controlling only the observer and clock.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const {CBZ:C, THREE:T, print, errors} = loadGame({device:"phone", frontier});
C.loopHold = true;
C.game.mode = "city";
const root = new T.Group();
C.scene.add(root);
C.city.arena = {root};
const net = C.net, id = 701;
net.active = true;
net.players.set(id, {id, name:"Runner"});
const state = net._handlers.state.find(f => f.toString().includes("getR("));
const tick = C.always.find(a => a.order === 46.2).fn;
const dt = 1/60, speed = 6.3, vertex = new T.Vector3();
let t = 0, z = 0, lowest = Infinity;
const time = () => t;

function frame(distance, cr = 0) {
  t += dt * 1000;
  z += dt * speed;
  C.now = t;
  state({id, n:t, p:[0, 0, z], s:speed, h:0, hp:200, cr});
  const remote = C.netRemoteActor(id);
  remote.clock.time = time;
  C.camera.position.set(0, 1.8, z - distance);
  tick(dt);
  const ch = remote.ch;
  assert.equal(ch.group.position.y, 0, "stride correction must leave the network root on the road");
  ch.group.updateMatrixWorld(true);
  for (const shoe of ch.skinSlots.shoes) shoe.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      lowest = Math.min(lowest, vertex.y);
    }
  });
  return ch;
}

// Fix initial breathing, gait and detail phases for repeatable vertex samples.
const random = Math.random;
let ch;
try {
  Math.random = () => 0.5;
  ch = frame(10);
} finally { Math.random = random; }
const spawnY = lowest;
assert.ok(Number.isFinite(spawnY) && spawnY > -0.02, `spawn shoe height ${spawnY} m`);
lowest = Infinity;
ch.phase = 0;
// Populate the cache with real straight strides until this runner uses it.
let frames = 0;
while (!ch._walk?.on && ++frames <= 450) { frame(21); C.gait.practiseStep(3); }   // (core/loop.js does it after the step: CBZ.inPieces)
assert.ok(ch._walk?.on, "no shared stride was exercised");
frame(19);
assert.equal(ch._walk.on, false, "remote kept a borrowed stride inside 20 m");
assert.ok(ch._ease, "a returning runner must blend from the last borrowed pose");
for (let i = 0; i < 30; i++) frame(19);
assert.ok(!ch._ease && ch._gv.moving, "runner did not recover an independent gait");
for (let i = 0; i < 65; i++) {
  frame(26, 1);
  assert.ok(!ch._walk.on, "standing stride borrowed during an explicit crouch");
}
assert.ok(ch._cb > 0.98, "peer's crouch never reached the rig");
for (let i = 0; i < 60; i++) frame(16);
assert.ok(ch._cb < 0.01, "crouch lingered after returning to a run");
assert.ok(Number.isFinite(lowest) && lowest > -0.02, `running shoe height ${lowest} m`);

// A guest draws the host's pedestrians through a different render pass.
// Their cutoff is 12 m. Stopping or firing also leaves the shared stride.
net.id = 25;
net.hostId = 13;
const receive = net._handlers.world.find(f => f.toString().includes("eatWorldRows"));
const update = C.always.find(a => a.order === 46.3).fn;
const nid = 702;
let pz = 0;
function pedestrian(distance, v = speed, flags = 0) {
  t += dt * 1000;
  C.now = t;
  pz += v * dt;
  C.camera.position.set(0, 1.8, pz - distance);
  C.camera.lookAt(0, 1.8, pz);
  receive({n:t, pd:[[nid, 0, pz, 0, v, flags, 100, 0]]});
  update(dt);
}
// He is made between the pictures, a piece at a time (the loop is held here, so this does it). Until he
// is whole he is nowhere; then he stands where the last word had him, not where he was when it began.
const clock = net.clock, inPieces = C.inPieces, jobs = [];
let pieces = 0;
C.inPieces = (it, opts) => { const J = inPieces(it, opts); J.piece = () => { pieces++; const q = it.next(); if (q.done) { J.done = true; J.value = q.value; } }; jobs.push(J); return J; };
try {
  net.clock = (...args) => ({...clock(...args), time});
  pedestrian(13);
  assert.equal(C.netPuppetByNid(nid), null, "a body was made whole in one picture");
  assert.equal(jobs.length, 1, "one body at a time");
  while (!C.netPuppetByNid(nid) && pieces < 400) { if (!jobs[0].done) jobs[0].piece(); pedestrian(13); }
} finally { net.clock = clock; C.inPieces = inPieces; }
const ped = C.netPuppetByNid(nid);
assert.ok(ped, "he never came");
assert.ok(Math.abs(ped.group.position.z - pz) < 0.3, `he came in ${(ped.group.position.z - pz).toFixed(2)} m from where he is`);
ped.ch.phase = 0;
for (const action of ["close", "stop", "fire"]) {
  let wait = 0;
  while (!ped.ch._walk?.on && wait++ < 450) pedestrian(13);
  assert.ok(ped.ch._walk?.on, `pedestrian never borrowed before ${action}`);
  if (action === "fire") ped.firedAt = performance.now();
  pedestrian(action === "close" ? 11 : 13, action === "stop" ? 0 : speed, action === "fire" ? 8 : 0);
  assert.ok(!ped.ch._walk.on && ped.ch._ease, `pedestrian failed to return stride on ${action}`);
}
assert.deepEqual(errors, []);
const mm = y => Math.round(y * 100000) / 100 || 0;
print({frontier, piecesToMakeHim:pieces, framesToBorrow:frames, spawnShoeMm:mm(spawnY), lowestRunMm:mm(lowest)});
