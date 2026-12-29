// Real city falls, measuring neck pitch relative to the chest so the body's
// own rotation, the camera, and Euler wrapping don't register as head bob.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";

const v = loadVerbsVM({ mode: "city", seed: 3535 });
const { CBZ, THREE } = v;
CBZ.CONFIG.RAGDOLL_ANY_MODE = true;
const source = process.env.RAGDOLL_SRC || new URL("../src/city/ragdoll.js", import.meta.url);
vm.runInContext(readFileSync(source, "utf8"), v.ctx, { filename: "src/city/ragdoll.js" });
v.updaters.sort((a, b) => a.order - b.order);
CBZ.rigEyePx = () => 99; // a full rig close to the player

const cadences = [[60], [30], [120], [60, 25, 85, 42, 48, 120, 32, 22]];
const types = ["cut", "drop", "sink", "reel", "sit", "leg"];
const axis = new THREE.Vector3(), head = new THREE.Vector3();
const rad = Math.PI / 180;
let cases = 0, swings = 0, worst = 0, total = 0, late = 0, settled = 0;
for (let i = 0; i < 12; i++) for (const fps of cadences) {
  const how = i % types.length + 1;
  const zone = how === 1 ? "head" : how === 6 ? "leg" : "chest";
  v.clearActors();
  v.world({});
  v.setPhysique(["average", "heavy", "slim", "muscular"][i % 4]);
  const a = v.actor({ build: i % 2 ? "f" : "m", yaw: Math.PI * i / 5, bot: true });
  CBZ.cityPeds = [a];
  for (let frame = 0; frame < 6; frame++) v.frame(1 / 60);
  a.dead = true;
  a._deathSeed = 0.233 + 0.019 * i;
  assert.ok(CBZ.ragdollDie(a, {
    how, zone, imp: 6 + i % 8, dir: { x: 0, y: 0, z: i % 2 ? 1 : -1 },
    point: { x: 0.03, y: how === 1 ? 1.7 : how === 6 ? 0.65 : 1.35, z: 0.05 }
  }));
  let t = 0, lo = Infinity, hi = -Infinity, grounded = false;
  let reversals = 0, reverse = 0, sign = 0, peak = 0, peakTime = 0, turn = 0, at = 0;
  for (let f = 0; t < 9; f++) {
    const dt = 1 / fps[f % fps.length];
    v.frame(dt);
    t += dt;
    const tilt = Math.asin(axis.set(0, 1, 0).applyQuaternion(a.char.neck.quaternion).z);
    const y = a.char.head.getWorldPosition(head).y;
    assert.ok(Number.isFinite(tilt) && Number.isFinite(y));
    grounded ||= y < 0.45;
    lo = Math.min(lo, tilt);
    hi = Math.max(hi, tilt);
    if (!grounded) {
      // Count rapid reversals above the ground, excluding the first impact
      // sweep and ignoring tiny changes near a turning point.
      if (!f) peak = tilt;
      if (!sign && Math.abs(tilt - peak) > 2 * rad) sign = Math.sign(tilt - peak);
      if (sign * (tilt - peak) > 0) { peak = tilt; peakTime = t; }
      else if (sign * (tilt - peak) < -2 * rad) {
        const arc = Math.abs(peak - turn);
        if (at && peakTime - at < 0.24 && arc > 9 * rad) {
          reversals++;
          reverse += arc;
          if (peakTime > 1) late++;
        }
        turn = peak;
        at = peakTime;
        peak = tilt;
        peakTime = t;
        sign = -sign;
      }
    }
    if (!CBZ.ragdollAudit().solving) { settled++; break; }
  }
  assert.ok(grounded, types[how - 1] + " never went down");
  assert.ok(hi - lo > 0.1, "neck must still move");
  cases++;
  swings += reversals;
  worst = Math.max(worst, reversals);
  total += reverse;
  CBZ.ragdollDrop(a);
  CBZ.cityPeds = [];
}
assert.deepEqual(v.errors, []);
console.log({ cases, settled, swings, worst, late, reverseDegrees: Math.round(total / rad) });
assert.equal(settled, cases, "every fall should come to rest");
assert.ok(worst <= 4, "no repeated whipping between the neck limits on a single fall");
assert.ok(swings <= cases, "average at most one fast reversal per fall");
assert.ok(total / cases < 18 * rad, "bound the amplitude of fast rebounds across the sample");
