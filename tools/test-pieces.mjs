/* The order in which work is taken up between the pictures (core/loop.js CBZ.inPieces): who is waited for, what he walks up to, the rest,
   then what only makes a far thing cheaper; among their like the first come first. And a job that is dropped, finished at
   once or throws holds up nobody.        node tools/test-pieces.mjs */
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert";
const src = fs.readFileSync(new URL("../src/core/loop.js", import.meta.url), "utf8");
const from = src.indexOf("  const piecesQ = [];"), to = src.indexOf("  CBZ.stepLoadStats");
assert(from > 0 && to > from);
let now = 0; const CBZ = {}, said = [];
const pieces = vm.runInNewContext("(function(){ let load = 0; " + src.slice(from, to) + "\nreturn pieces; })()", { CBZ, performance: { now: () => now }, console: { error: (m) => said.push(m) }, Math });
const log = [], job = (n, k, ms) => (function* () { for (let i = 0; i < k; i++) { now += ms; log.push(n); yield; } })();
const run = (n) => { for (let i = 0; i < n; i++) pieces(); };
for (let i = 0; i < 300; i++) CBZ.inPieces(job("far", 1, 0.5), { name: "far", later: true });
CBZ.inPieces(job("wall", 2, 1), { name: "wall" });
CBZ.inPieces(job("shop", 4, 1), { name: "shop", near: true });
CBZ.inPieces(job("coat1", 2, 1), { name: "coat", soon: true });
CBZ.inPieces(job("coat2", 2, 1), { name: "coat", soon: true });
run(3);
assert.deepEqual(log.slice(0, 10), ["coat1", "coat1", "coat2", "coat2", "shop", "shop", "shop", "shop", "wall", "wall"]);
run(100);
assert.equal(log.filter((n) => n === "far").length, 300);
assert.equal(CBZ.piecesStats().waiting.length, 0);
log.length = 0;
const a = CBZ.inPieces(job("a", 5, 1), {}), b = CBZ.inPieces(job("b", 3, 1), {});
CBZ.inPieces((function* () { throw new Error("x"); })(), { name: "bad" }); CBZ.inPieces(job("c", 1, 1), {});
a.drop(); b.finish(); assert.deepEqual(log, ["b", "b", "b"]); assert(b.done);
run(3); assert.deepEqual(log, ["b", "b", "b", "c"]); assert.equal(said.length, 1);
console.log("ok: waited for, then the shop, then the rest, then the far things; dropped, finished and broken jobs hold up nobody");
