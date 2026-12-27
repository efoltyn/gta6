#!/usr/bin/env node
/* What a building put into CBZ.colliders is taken out whole (systems/physics.js colliderRemoveMany), whichever way
   its boxes lie there: in one piece, in holes, backwards, some of them gone already. After each of 400 rounds the list
   is what a plain filter leaves, in its order, and the grid is box for box the one a full rebuild makes. */
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const { CBZ: C, print } = loadGame({ device: "desktop" }), cols = C.colliders;
const box = (i) => ({ minX: i % 400, maxX: i % 400 + 1, minZ: i / 400 | 0, maxZ: (i / 400 | 0) + 1, y0: 0, y1: 3, i });
let seed = 1; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const fill = (n) => { cols.length = 0; for (let i = 0; i < n; i++) cols.push(box(i)); C.markCollidersDirty(); C.colliderGridAudit(); };
const kinds = [
  () => { const a = rnd() * cols.length | 0; return cols.slice(a, a + (rnd() * 40 | 0)); },        // one piece
  () => cols.filter(() => rnd() < 0.2),                                                         // here and there
  () => cols.filter(() => rnd() < 0.2).reverse(),                                               // ..the last first
  () => cols.slice(0, 20).concat([box(9999)]),                                                  // one that is not there
  () => [box(7777), ...cols.slice(-5)],                                                         // ..and it is the first asked for
  () => { const a = rnd() * cols.length | 0, l = cols.slice(a, a + 30); l.splice(3, 1); return l; },   // a hole in it
];
for (let t = 0; t < 400; t++) {
  fill(rnd() * 300 | 0);
  const kind = t % kinds.length, list = kinds[kind](), there = new Set(cols), drop = new Set(list), gone = [];
  const want = cols.filter((c) => !drop.has(c)), n = C.colliderRemoveMany(rnd() < 0.5 ? drop : list, gone);
  assert.deepEqual(cols.map((c) => c.i), want.map((c) => c.i), "kind " + kind);
  assert.equal(n, list.filter((c) => there.has(c)).length); assert.equal(gone.length, n);
  assert.ok(C.colliderGridAudit().ok, "the grid, kind " + kind);
}
fill(145000); const house = cols.slice(90000, 90400), t = performance.now(); C.colliderRemoveMany(house);
print(`400 rounds; a house of 400 boxes out of 145000 in ${(performance.now() - t).toFixed(1)} ms`);
