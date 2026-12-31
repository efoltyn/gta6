// node tools/test-net-exec-cover.mjs [--phone]
// Exercise the real office triangles, surface index and private shot clipper.
// Only the distant actor candidate is synthetic. No room or browser required.
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadGame } from "./lib/city-node.mjs";

const device = process.argv.includes("--phone") ? "phone" : "desktop";
const read = fs.readFileSync;
let game;
try {
  fs.readFileSync = function (file, ...args) {
    const src = read.call(this, file, ...args);
    if (!String(file).endsWith("/systems/fpsmode.js")) return src;
    return src.replace("  function clipShot(", "  CBZ.testClipShot = clipShot; function clipShot(");
  };
  game = loadGame({ device, search: "seed=42817" });
} finally { fs.readFileSync = read; }

const { CBZ: C, THREE: T } = game;
assert.equal(typeof C.testClipShot, "function");
Object.assign(C.game, { mode: "city", state: "playing" });
C.player.pos.set(38, 160, -760);
// Gang City seed 42817, lot 14. Build just the occupied floor.
const b = { ox: 27, oz: -760.5, w: 27.7, d: 27.7, wt: 0.4, group: new T.Group(), colliders: [] };
b.group.position.set(b.ox, 0, b.oz);
C.scene.add(b.group);
const office = C.cityFurnishExecOffice(b, 160, { cx: b.ox, cz: b.oz, building: b });
office.ensure();
b.group.updateWorldMatrix(true, true);
assert(C.surfaceIndexBuildNow() > 0);

const desk = [[38.19891016, -760.27537081], [31.32491978, -761.59653787]];
const aisle = [[38.96782452, -762.23815635], [32.09491978, -763.55653787]];
const surfaceHit = C.surfaceHit;
let patient;
C.surfaceHit = function (...args) {
  patient = args[7];
  return surfaceHit.apply(this, args);
};

function check(lane, from, height, coverX, advance = 0, reach = 6.5) {
  const [x, z] = lane[from], [tx, tz] = lane[1 - from];
  const origin = new T.Vector3(x, 160 + height, z);
  const dir = new T.Vector3(tx - x, 0, tz - z).normalize();
  origin.addScaledVector(dir, advance);
  const target = Object.freeze({ actor: {}, dist: reach, point: origin.clone().addScaledVector(dir, reach) });
  const preview = () => C.testClipShot(target, origin, dir, reach, true, true);
  // The initial HUD query may request deferred triangle grids. Drain those
  // jobs before comparing HUD and flight, without firing to warm the mesh.
  preview();
  C.surfaceIndexBuildNow();
  patient = undefined;
  const hud = preview();
  assert.equal(patient, true, "HUD must use a nonblocking mesh query");
  const shot = C.testClipShot(target, origin, dir, reach, true);
  assert.equal(!!patient, false, "live shot must resolve the mesh");
  if (coverX == null) {
    assert.equal(hud, target);
    assert.equal(shot, target);
  } else {
    assert.equal(hud, null);
    assert(shot.visible && !shot.actor && shot.dist < reach);
    assert(Math.abs(shot.point.x - coverX) < 0.03, "wrong cover at " + shot.point.x);
  }
}
check(desk, 0, 1.17, 37.941);       // chair back
check(desk, 1, 1.17, 36.279);       // centre monitor
check(desk, 0, 1.17, 36.309, 0.7);  // muzzle past the chair
check(desk, 1, 1.17, null, 0, 3);   // closer opponent ahead of the monitor
for (const from of [0, 1]) {
  check(aisle, from, 1.17, null);
  check(desk, from, 1.40, null);    // raised above the furniture
}
process.stdout.write("OK " + device + " — executive office cover and clear shots agree in HUD and flight\n");
