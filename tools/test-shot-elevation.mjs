// node tools/test-shot-elevation.mjs
// Expose only the live private car query in the Node game loader.
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadGame } from "./lib/city-node.mjs";

const read = fs.readFileSync;
let game;
try {
  fs.readFileSync = function (file, ...args) {
    const src = read.call(this, file, ...args);
    if (!String(file).endsWith("/systems/fpsmode.js")) return src;
    return src.replace("  function findCarHit(", "  CBZ.testCarHit = findCarHit; function findCarHit(");
  };
  game = loadGame();
} finally { fs.readFileSync = read; }

const { CBZ: C, THREE: T } = game;
C.game.mode = "city";
const group = new T.Group(), pos = group.position;
const dims = group.userData.vehicleDims = { length: 4, width: 2, height: 1.8 };
const car = { group, pos, dims, heading: 0 };
C.cityCars = [car];
const dir = new T.Vector3(0, 0, -1);
const hit = (y, far = 10, after) => C.testCarHit(new T.Vector3(0, y, 0), dir, far, after);
const glass = (y, t) => C.carGlassRay(car, 0, y, 0, 0, 0, -1, t);

for (const floor of [0, 8, -5]) {
  pos.set(0, floor, -6);
  const y = floor + 1.25;
  const panel = hit(y);
  assert.equal(panel?.car, car, "body at floor " + floor);
  assert(Math.abs(panel.dist - 3.95) < 1e-6);
  const panes = glass(y, panel.dist);
  assert.equal(panes?.paneIn, "windshield");
  assert.equal(panes.paneOut, "rear");
  assert(panes.tIn > panel.dist && panes.tOut > panes.tIn);
  assert.equal(hit(y, 10, panes.tOut + 0.05), null);
  assert.equal(glass(floor + 0.5, panel.dist), null);
  for (const miss of [floor - 0.1, floor + 1.9, floor ? 1.25 : 8]) {
    assert.equal(hit(miss), null, "phantom panel at y=" + miss);
    assert.equal(glass(miss, 0), null);
  }
}

// Two centimetres before the nose, then two centimetres past the tail.
pos.set(0, 0, -2.07);
assert(Math.abs(hit(1, 0.04)?.dist - 0.02) < 1e-6);
assert.equal(hit(1, 0.01), null);
assert.equal(hit(1, 0.04, 0.03), null);
pos.z = -2.05;
assert(Math.abs(hit(1, 0.04)?.dist) < 1e-6, "segment starts on the nose");
pos.z = 2.07;
assert.equal(hit(1, 0.04), null);
process.stdout.write("OK car elevation, glass alignment and short sweeps\n");
