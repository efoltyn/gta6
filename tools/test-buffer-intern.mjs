// Equal marks and equal lengths do not imply equal packed bytes: the same bytes lie on the
// shelves once, others beside them, and what nobody wears any more is gone.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const code = readFileSync("src/core/heldpack.js", "utf8");
const wall = { CBZ: { isMobileDevice: true } };
Function("window", "self", "document", "setInterval",
  code.replace("CBZ.held = { stats:", "CBZ.shelf = shelf; CBZ.held = { stats:"))(wall, wall, {}, () => {});
const S = wall.CBZ.shelf, put = (p) => S.put(p, 0, p.length, 77);
let twins = 0;
for (const n of [128, 2048, 32768]) {
  const make = x => { const p = new Uint8Array(n).fill(n & 255); p[7] = x; return p; };
  const a = put(make(1)), b = put(make(2));
  assert.notEqual(a, b);
  for (let i = 0; i < 30; i++) { assert.equal(put(make(1)), a); assert.equal(put(make(2)), b); twins += 2 * n; }
  const c = put(make(3)); assert.notEqual(c, a); assert.notEqual(c, b);
  for (const [id, x] of [[a, 1], [b, 2], [c, 3]]) assert.deepEqual(S.bytes(id).slice(S.place(id), S.place(id) + S.size(id)), make(x));
  for (let i = 0; i < 31; i++) { S.drop(a); S.drop(b); }
  S.drop(c);
  assert.equal(S.stats.pieces, 0); assert.equal(S.stats.live, 0);
}
assert.equal(S.stats.shared, twins);
// what lives on is found again, whole, after the shelf it lay on was emptied
const kept = new Map();
for (let i = 0; i < 4000; i++) { const p = new Uint8Array(1200).map((_, k) => k * i >> 3 & 255); p[0] = i; p[1] = i >> 8; const id = S.put(p, 0, p.length, i); if (i % 7) S.drop(id); else kept.set(id, p); }
while (S.tidy(4096));
assert.ok(S.stats.cleaned > 3 && S.stats.dead < 1048576);
for (const [id, p] of kept) assert.deepEqual(S.bytes(id).slice(S.place(id), S.place(id) + S.size(id)), p);
console.log("PASS equal marks, exact comparisons, twins, letting go and moving");
