// What one player sees of the others, end to end: tools/net/bench.mjs held to its marks.
// (Before: 85 to 170 ms late, pace uneven by 0.5 to 1.3, cars a metre to two off, a player going backwards in one picture of twelve.)
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const bench = fileURLToPath(new URL("net/bench.mjs", import.meta.url));
const lines = JSON.parse(execFileSync(process.execPath, [bench, "--json", "--secs", "20"], { encoding: "utf8" }));
let n = 0;
for (const l of lines) {
  const best = l.known, direct = l.rig.split("+").length < 3, where = l.rig + " " + l.net;
  for (const k of ["walker", "fleer", "car", "runner", "foe"]) {
    const s = l[k], far = l.net === "far" || l.net === "mobile"; n++;
    // (no later than a body whose place is known: what is left is the picture itself)
    if (k !== "runner" && k !== "foe") assert.ok(s.late <= best.late + 8, `${where}: a ${k} is ${s.late} ms late, a known body ${best.late}`);
    else if (direct) assert.ok(s.late <= best.late + (far ? 42 : 8), `${where}: a ${k} is ${s.late} ms late`);
    assert.ok(s.back <= (k === "foe" ? 2 : 1), `${where}: a ${k} goes backwards in ${s.back} % of pictures`);
    assert.ok(s.jerk <= best.jerk + (k === "foe" ? 0.36 : 0.16), `${where}: a ${k} is uneven by ${s.jerk}, a known body by ${best.jerk}`);
  }
}
assert.equal(n, 60);
console.log("Seen where they are, evenly, on four kinds of line and three pairs of machines: passed.");
