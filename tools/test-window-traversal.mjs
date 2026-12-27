// Exercise real jambs, headers, glazing and the character controller together.
// Running with --phone takes the phone build through the same measurements.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({device}), C = G.CBZ, T = G.THREE;
C.game.mode = "city";
C.game.state = "playing";
const root = new T.Group();
C.scene.add(root);
C.city.arena = {root, lots: [], roads: [], groundHeightAt: () => 0};
const trav = C.characterTraversal;
const pose = {metric: {height: 1.82}, group: new T.Group(), model: new T.Group()};
const player = C.player;
const tickRooms = C.updaters.find(u => u.order === 0.34).fn;
const eye = C.camera.position;
const crossing = {speed: 7, running: true, allowTop: true, cars: false};

function house(style, i) {
  const b = C.cityMakeBuilding(root, 7 + i*51, 11 + i*48, 16, 14, 2, 0x9a948a, i%4,
    {home: true, stairs: false, dress: {style, worn: i%2 === 1}});
  C.cityFlushPools();
  root.updateMatrixWorld(true);
  return b;
}
function normal(pane) {
  const w = pane.win;
  return new T.Vector3(w.horiz ? 0 : w.out, 0, w.horiz ? w.out : 0);
}
function approach(pane, sign, radius) {
  const n = normal(pane).multiplyScalar(sign);
  player.pos.set(pane.x, pane.win.fy0, pane.z).addScaledVector(n, -1.22);
  player.grounded = true;
  player.vy = 0;
  player.radius = radius;
  return n;
}
function pass(n) {
  return trav.probe(player, pose, n.x, n.z, crossing);
}
function walk(pane, n) {
  const s = trav.start(player, pose, n.x, n.z, crossing);
  assert.ok(s, "the broken frame admits the player");
  const y = player.pos.y;
  for (let i = 0; i < 90 && player._traversal; i++) {
    trav.step(player, pose, 1/60, false);
    if (s.dropOff) assert.ok(player.pos.y >= y - 0.01, "the descent belongs to gravity");
  }
  assert.equal(player._traversal, null);
  const off = n.x*(player.pos.x-pane.x) + n.z*(player.pos.z-pane.z);
  assert.ok(off > player.radius, "the whole body clears the wall");
  return s;
}

const first = house("techhouse", 0);
const ground = first.windows.find(w => w.win && w.win.fy0 < 1 && w.hw+w.hd < 0.38);
const upstairs = first.windows.find(w => w.win && w.win.fy0 > 1 && w.hw+w.hd < 0.38);
assert.ok(ground && upstairs);
const radius = C.TUNE.playerRadius;
const n = approach(ground, 1, radius);
eye.set(ground.x,ground.y,ground.z).addScaledVector(n,5);
assert.equal(pass(n), null, "the pane is intact");
assert.ok(C.cityBreakPane(ground, {mass: true}));
const room = ground.win.room;
const rooms = C.scene.getObjectByName("cityBrokenWindowRooms");
function displayed() {
  const m = new T.Matrix4();
  rooms.getMatrixAt(room.idx, m);
  return m.determinant() !== 0;
}
assert.ok(room && rooms);
assert.equal(displayed(), false, "a break cannot draw a wall around the player");
const obstacle = {
  minX: ground.x - 0.08 + 0.65*n.x, maxX: ground.x + 0.08 + 0.65*n.x,
  minZ: ground.z - 0.08 + 0.65*n.z, maxZ: ground.z + 0.08 + 0.65*n.z,
  y0: 0, y1: 3, ref: {},
};
C.colliderAdd(obstacle);
assert.equal(pass(n), null, "an actual second wall still blocks traversal");
C.colliderRemove(obstacle);
player.radius = 0.55;
assert.equal(pass(n), null, "the tucked body must still fit between jambs");
player.radius = radius;
assert.equal(walk(ground,n).kind, "through");
assert.equal(player.grounded, true);
tickRooms(1/60);
assert.equal(displayed(), false, "the third-person camera can stay outside");
player.pos.copy(eye);
tickRooms(1/60);
assert.equal(displayed(), true, "the distant room can return when empty");
eye.addScaledVector(n,-7);
tickRooms(1/60);
assert.equal(displayed(), false, "no interior stand-in at an inside camera");

const u = approach(upstairs, 1, radius);
assert.equal(pass(u), null);
assert.ok(C.cityBreakPane(upstairs, {mass: true}));
pose.landPose = null;
const exit = walk(upstairs,u);
assert.equal(exit.dropOff, true);
assert.equal(player.grounded, false);
assert.equal(pose.landPose, null, "no landing roll while still above the street");
assert.ok(player._velX*u.x + player._velZ*u.z > 5, "retain the run out of the window");
const move = C.updaters.find(q => q.order === 10 && q.fn.name === "updatePlayer").fn;
let fallFrames = 0;
for (; fallFrames < 90 && !player.grounded; fallFrames++) {
  C.now = (C.now || 0) + 1000/60;
  C.feelDt = 1/60;
  const last = player.pos.clone();
  move(1/60);
  assert.ok(player.pos.y < last.y, "descend continuously after release");
  assert.ok(player.pos.clone().sub(last).dot(u) > 0, "no snap back to the sill");
}
assert.ok(player.grounded && fallFrames > 20 && player.pos.y < 0.25);

let count = 0, groundFloor = 0, upperFloor = 0;
for (const [i, style] of ["techhouse","manor","greekrev","spanish","townhouse"].entries()) {
  const b = i ? house(style,i) : first;
  for (const w of b.windows) {
    const r = i < 2 ? radius : 0.48;
    if (!w.win || w.shattered || 2*Math.max(w.hw,w.hd) < 1.44*r || w.win.y0-w.win.fy0 < 0.26) continue;
    const out = approach(w, 1, r);
    assert.equal(pass(out), null, style+" intact");
    assert.ok(C.cityBreakPane(w, {mass:true}));
    assert.ok(pass(out), style+" out");
    assert.ok(pass(approach(w,-1,r)), style+" in");
    count++;
    if (w.win.fy0 > 1) upperFloor++;
    else groundFloor++;
  }
}
assert.ok(groundFloor > 40 && upperFloor > 40);
G.print(JSON.stringify({device, count, groundFloor, upperFloor, probes: count*2, intactBlocked: count, fallFrames}));
