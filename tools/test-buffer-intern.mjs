// Equal samples and equal lengths do not imply equal compressed payloads.
// The table owns no geometry, including after collection or replacement.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const code = readFileSync("src/core/heldpack.js", "utf8");
const wall = { CBZ: { isMobileDevice: true } };
const weak = [];
class TestRef {
  constructor(value) { this.value = value; weak.push(this); }
  deref() { return this.value; }
}
Function("window", "self", "document", "setInterval", "WeakRef",
  code.replace("CBZ.held = { stats:", "CBZ.intern = intern; CBZ.held = { stats:"))(
    wall, wall, {}, () => {}, TestRef);
const { intern, held } = wall.CBZ;
for (const n of [128, 2048, 32768]) {
  const make = x => { const p = new Uint8Array(n).fill(n & 255); p[7] = x; return p; };
  const a = make(1), b = make(2), c = make(3);
  assert.equal(intern(a), a);
  assert.equal(intern(b), b);
  const first = weak.length;
  for (let i = 0; i < 30; i++) {
    assert.equal(intern(make(1)), a);
    assert.equal(intern(make(2)), b);
  }
  assert.equal(weak.length, first);
  assert.equal(intern(c), c);
  assert.equal(intern(make(2)), b);
  for (const r of weak) r.value = undefined;
  const fresh = make(2);
  assert.equal(intern(fresh), fresh);
  assert.equal(intern(make(2)), fresh);
  assert.notEqual(intern(make(3)), fresh);
}
assert.equal(held.stats.reusedBytes, 62 * (128 + 2048 + 32768));
console.log("PASS interleaved colliding keys, exact comparisons, replacement and expired weak references");
