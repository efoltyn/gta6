#!/usr/bin/env node
/* tools/test-folks-register.mjs — the register of everybody with an account (src/city/folks.js) is mended house by house:
   after any run of changes it says what one written from nothing says. */
import fs from "node:fs"; import vm from "node:vm"; import assert from "node:assert";
const src = fs.readFileSync(new URL("../src/city/folks.js", import.meta.url), "utf8");
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, R = (n) => Math.floor(rnd() * n);
function world(homes) {
  const box = { performance, console, Math: Object.create(Math), Map, Set, WeakMap, Uint32Array, setTimeout, document: undefined }; box.window = box; box.CBZ = { game: { mode: "city", cityWorld: {} }, residents: { homes: () => homes.L, who: (h, i) => ({ name: "N" + h.id + "-" + i }), alive: () => true, at: () => ({}) } };
  vm.runInNewContext(src, box); return box.CBZ.folks;
}
const kinds = ["flat", "house", "metro", "room", "over"], towns = ["A", "B", "C", null]; let id = 0;
const home = () => ({ id: "h" + id++, kind: kinds[R(5)], n: 1 + R(9), town: towns[R(4)], x: 0, z: 0 });
const copy = (L) => L.map((h) => ({ id: h.id, kind: h.kind, n: h.n, town: h.town, x: 0, z: 0 }));
const book = { L: Array.from({ length: 900 }, home) }, F = world(book); F.list(); F.byNum(5);
const say = (F) => { const L = F.list(), by = new Map(); for (const x of L) by.set(x.n, [...(by.get(x.n) || []), x.k]); const nums = [...by].filter((q) => q[1].length === 1).map((q) => [q[0], F.byNum(q[0]).k]).sort((a, b) => a[0] - b[0]); for (const [n, K] of by) assert(K.includes(F.byNum(n).k)); return JSON.stringify([L.map((x) => [x.k, x.s, x.t]).sort(), nums, towns.map((t) => F.pop(t || "")), F.pop()]); };
for (let k = 0; k < 60; k++) {
  const w = R(4);
  if (w === 0) book.L = book.L.filter(() => R(40) > 0); else if (w === 1) for (let i = R(9); i >= 0; i--) book.L.push(home()); else if (w === 2) { const h = book.L[R(book.L.length)]; h.town = towns[R(4)]; book.L = book.L.slice(); } else book.L = copy(book.L);
  if (R(2)) F.index(0.05);
  assert.equal(say(F), say(world({ L: copy(book.L) })), "after change " + k);
}
F.index(0); console.log("ok: 60 changes, the mended register is the one written anew (" + F.list().length + " people)");
