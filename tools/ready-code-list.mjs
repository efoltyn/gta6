/* Makes tools/ready-code.json: what of the code put away (idle-code.mjs) a shot calls.

   node tools/ready-code-list.mjs [DIR]      about five minutes, on a Mac: it needs jsc (DIR: as for idle-code-list.mjs)

   With a gun in the hand these texts are made again beforehand, a few a frame, and not in the step of the shot: that asked
   for two to four hundred at once. A counting package is played in jsc, sixty shots and more at people, cars, glass and
   walls (jsc-page.js, scene "shots"). Three lists for each file, in the order they are made ready: what runs in the step of a
   shot itself, one in ten at least; what runs there now and then (one in thirty: somebody dies, a car is hit); and what comes in
   the three frames after nearly half of them and never while all is quiet. What is rarer is made when it is asked for. */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc";
const kept = process.argv[2], at = kept ? path.resolve(kept) : mkdtempSync(path.join(tmpdir(), "ready-code-")), pkg = path.join(at, "pkg");
mkdirSync(at, { recursive: true });
if (!existsSync(path.join(pkg, "code-runs.json"))) execFileSync("node", [path.join(ROOT, "tools/build-web-release.mjs"), "--source", ROOT, "--out", pkg, "--portal", "--count-runs"], { stdio: ["ignore", "ignore", "inherit"] });
const keys = JSON.parse(readFileSync(path.join(pkg, "code-runs.json"), "utf8")), idle = JSON.parse(readFileSync(path.join(ROOT, "tools/idle-code.json"), "utf8"));
const step = new Map(), later = new Map();      // "file\nkey" -> the share of the shots it ran in, in the world where that is most
for (const page of ["frontier", "gang-city"]) {
  const out = path.join(at, page + "-shots.json");
  if (!existsSync(out)) {
    const r = spawnSync(JSC, [path.join(ROOT, "tools/jsc-page.js"), "--", pkg, page + ".html", "1", "shots", out], { encoding: "utf8" });
    console.log(r.stdout.split("\n").slice(-12).join("\n"));
    if (!existsSync(out)) throw new Error(page + " did not play:\n" + (r.stdout + r.stderr).slice(-2000));
  }
  const o = JSON.parse(readFileSync(out, "utf8"));
  for (const [list, to] of [[o.inStep, step], [o.after, later]]) for (const [i, n] of list) { const k = keys[i].slice(0, 2).join("\n"); to.set(k, Math.max(to.get(k) || 0, n / o.shots)); }
}
const list = {}, all = [0, 0, 0];
for (const p in idle) {
  if (p.startsWith("src/units/")) continue;
  const l = [[], [], []];
  for (const key of idle[p]) { const k = p + "\n" + key, s = step.get(k) || 0, at = s >= 0.1 ? 0 : s >= 0.03 ? 1 : later.get(k) >= 0.4 ? 2 : -1; if (at >= 0) { l[at].push(key); all[at]++; } }
  if (l.flat().length) list[p] = l;
}
writeFileSync(path.join(ROOT, "tools/ready-code.json"), "{\n" + Object.keys(list).sort().map((p) => JSON.stringify(p) + ":" + JSON.stringify(list[p])).join(",\n") + "\n}\n");
console.log("in most shots", all[0], "in some", all[1], "after them", all[2], "in", Object.keys(list).length, "files");
if (!kept) rmSync(at, { recursive: true });
