#!/usr/bin/env node
/* What a building put into CBZ.colliders is taken out whole (systems/physics.js colliderRemoveMany), whichever way
   its boxes lie there: in one piece, in holes, backwards, some of them gone already. After each of 400 rounds the list
   is what a plain filter leaves, in its order, and the grid is box for box the one a full rebuild makes. And the same after
   3000 rounds of changing the list by hand and only saying so (markCollidersDirty). */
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
// by hand: spliced out, pushed, moved, clipped, put back, copied, twice over, turned round
const at = () => rnd() * cols.length | 0, out = []; let kept = 0;
const edits = [
  () => out.push(...cols.splice(at(), 1 + rnd() * 4 | 0)), () => cols.push(box(rnd() * 90000 | 0)), () => { if (out.length) cols.push(out.pop()); },
  () => { const c = cols[at()]; if (c) { const d = (rnd() - 0.5) * 40; c.minX += d; c.maxX += d; } }, () => { const c = cols[at()]; if (c) c.maxZ += rnd() * 30; },
  () => { const c = cols[at()]; if (c) c.minX = c.maxX - 0.1; }, () => { const i = at(), c = cols[i]; if (c) cols.splice(i, 1, { ...c }, { ...c, maxX: c.maxX + 9 }); },
  () => { const c = cols.pop(); if (c) cols.push({ ...c }); }, () => C.colliderAdd(box(at())), () => { const c = cols[at()]; if (c) C.colliderRemove(c); },
  () => { const c = cols[at()]; if (c) { c.minZ -= 12; C.colliderMoved(c); } },
];
const rare = [() => { const c = cols[at()]; if (c) cols.push(c); }, () => cols.reverse(), () => { const i = at(); if (cols.length > 1) cols[i] = cols.pop(); }, () => { cols.length = 0; }];
fill(300);
for (let t = 0; t < 3000; t++) {
  for (let k = rnd() * 4 | 0; k >= 0; k--) (rnd() < 0.02 ? rare[rnd() * rare.length | 0] : edits[rnd() * edits.length | 0])();
  if (rnd() < 0.8) C.markCollidersDirty(); if (cols.length < 40) for (let i = 0; i < 200; i++) cols.push(box(i * 37));
  C.markCollidersDirty(); const was = C.colliderGridWork.reconciled | 0; C.queryCollidersNear(5, 5, 3); kept += (C.colliderGridWork.reconciled | 0) - was;
  assert.ok(C.colliderGridAudit().ok, "by hand, round " + t);
}
fill(145000); { cols.splice(70000, 3); C.markCollidersDirty(); C.queryCollidersNear(5, 5, 3); } for (let i = 0; i < 3; i++) { cols.splice(70000, 3); C.markCollidersDirty(); const t = performance.now(); C.queryCollidersNear(5, 5, 3); if (i === 2) print(`3000 rounds by hand, ${kept} of them without a rebuild; three boxes spliced out of 145000: ${(performance.now() - t).toFixed(1)} ms`); }
fill(145000); const house = cols.slice(90000, 90400), t = performance.now(); C.colliderRemoveMany(house);
print(`400 rounds; a house of 400 boxes out of 145000 in ${(performance.now() - t).toFixed(1)} ms`);
