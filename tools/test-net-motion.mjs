// Run the real snapshot clock, tracks and sender without a GPU or a broker.
import { strict as assert } from "node:assert";
import vm from "node:vm";
import { readFileSync } from "node:fs";

let now = 0;
const tick = new Map(), sent = [];
const CBZ = {
  game: { mode: "city", state: "playing" },
  player: { pos: { x: 0, y: 0, z: 0 } },
  onAlways: (priority, fn) => tick.set(priority, fn),
};
vm.runInNewContext(readFileSync(new URL("../src/net/net.js", import.meta.url), "utf8"),
  { window: { CBZ }, performance: { now: () => now } });
const net = CBZ.net;
const foot = net.track(true);
const point = (x, y = 0, stop = false) => ({ x, y, z: 0, stop });
foot.push(0, point(0));
foot.push(25, point(0.25, 1));
assert.equal(foot.at(10).x, 0.1);
assert.equal(foot.at(50).x, 0.5);
assert.equal(foot.at(50).y, 1);
assert.equal(foot.at(500).x, 0.75);
foot.push(50, point(0.25));
assert.equal(foot.at(80).x, 0.25);
foot.push(75, point(100));
assert.equal(foot.at(95).x, 100);
foot.push(100, point(100.25, 0, true));
assert.equal(foot.at(140).x, 100.25);
foot.push(90, point(45));
assert.equal(foot.last().n, 100);
foot.clear();
assert.equal(foot.at(120), null);
foot.push(200, point(1));
foot.push(225, point(1.1));
assert.ok(Math.abs(foot.at(500).x - 1.34) < 1e-6);
foot.clear();
foot.push(0, point(0));
foot.at(0, 0.02);
foot.push(100, point(1));
assert.equal(foot.at(100, 0.02).x, 0.32);
foot.push(200, point(20));
assert.equal(foot.at(200, 0.02).x, 20);
const npc = net.track();
npc.push(0, point(0));
npc.push(25, point(0.25));
assert.equal(npc.at(50).x, 0.25);

// Switching to the faster clock should not move the world or drivers.
function sample(predict, behind, driving) {
  net.tune.predict = predict;
  const c = net.clock(behind);
  let last = -Infinity;
  for (let i = 0; i < 100; ++i) {
    now = i * 30 + 50 + (i % 3) * 5;
    tick.get(0.02)();
    c.heard(i * 30);
    const t = c.time(driving);
    assert.ok(t > last);
    last = t;
  }
  return c.late();
}
assert.equal(sample(false, 0.6), sample(true, 0.6));
assert.equal(sample(false, undefined, true), sample(true, undefined, true));
assert.ok(sample(false) > sample(true));
net.active = true;
net.ws = { readyState: 1, send: s => sent.push(JSON.parse(s)) };
const send = () => { now += 30; tick.get(52.1)(0.03); };
send();
CBZ.player.pos.x = 1;
send(); send(); send(); send();
assert.deepEqual(sent.map(s => s.p[0]), [0, 1, 1]);
now += 250;
send();
assert.equal(sent.length, 4);
console.log("Movement bounds, stops, interpolation, clocks and idle heartbeat passed.");

// The 250 ms heartbeat should not add 50 ms of delay on the next stride.
// A genuinely slow sender and a driver still need their buffers.
function heartbeat(still, driving) {
  const clock = net.clock();
  for (let i = 0; i < 40; i++) {
    now += 250;
    tick.get(0.02)();
    clock.heard(now - 55, still);
    clock.time(driving);
  }
  return clock.late();
}
assert.ok(heartbeat(true, false) < 10);
assert.ok(heartbeat(false, false) > 40);
assert.equal(heartbeat(false, true), heartbeat(true, true));
CBZ.wallDt = 1 / 60;
const frame = () => { now += 1000 / 60; tick.get(52.1)(CBZ.wallDt * 0.06); };
frame(); frame(); frame(); frame();
const before = sent.length;
CBZ.player.pos.x = 2;
frame();
assert.equal(sent.length, before + 1);
CBZ.player.pos.x = 3;
frame();
assert.equal(sent.length, before + 1);
frame();
assert.equal(sent.length, before + 2);
console.log("Idle recovery, real-time cadence and rate limiting during hit-stop passed.");

// The same intended run speed can mean a sprint, a hard reversal or a
// runner stuck at a wall. Only displacement can disambiguate the three.
const runner = net.track(true);
function pose(ms, x, speed, z = 0) {
  runner.pushScalar(ms, x, 0, z, 0, speed, 0, false);
}
pose(0, 0, 8);
pose(25, 0.2, 8);
pose(50, 0.4, 8);
assert.ok(runner.at(50).x > 0.55);
assert.ok(runner.at(300).x <= 0.9);
pose(75, 0.44, 8);
assert.ok(runner.at(125).x <= 0.48);
pose(100, 0.44, 8);
assert.equal(runner.at(500).x, 0.44);
pose(350, 0.44, 8);
pose(375, 0.5, 8);
assert.equal(runner.at(375).x, 0.5); // No inherited lead immediately after idle.
pose(400, 0.63, 8);
pose(425, 0.63, 8, 0.2);
const corner = runner.at(450);
assert.equal(corner.x, 0.63);
assert.equal(corner.z, 0.4);
pose(450, 0.63, 8, 0.05);
assert.ok(runner.at(475).z < 0); // Reverse straight away.
runner.clear();
pose(0, 0, 6);
pose(25, 0.15, 6);
pose(50, 0.29, 0);
pose(75, 0.39, 0);
pose(100, 0.46, 0);
assert.ok(runner.at(140).x > 0.46 && runner.at(140).x < 0.61);
pose(125, 0.46, 0);
assert.equal(runner.at(300).x, 0.46);
runner.clear();
pose(500, 10, 0);
assert.equal(runner.at(600).x, 10);
console.log("Wall contact, restart, corner, reversal, braking and track reset passed.");
