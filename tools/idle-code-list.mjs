/* Makes tools/idle-code.json: what the game has stopped using once its world stands (see idle-code.mjs).

   node tools/idle-code-list.mjs [DIR]      about ten minutes, on a Mac: it needs jsc
   DIR: keep the counts there, and use those that are there already (to try another rule in a second)

   A package that counts every function and branch (build-web-release.mjs --count-runs) is played in jsc: two worlds,
   four scenes each, FRAMES of play in windows of 40. On the list goes what ran, and then ran in no more than half of all
   windows, be it in every frame of those: driving is away while you walk, and a dog's legs where there is no dog. Not
   what is called very often there (MANY times in one window, its loops' turns with it): each call goes by its stand-in.
   And a branch that never ran at all of a function that did. Nothing breaks if the list is old or wrong: what is missing
   from it stays compiled, and what is on it and runs every frame costs one more call. */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), FRAMES = 600, MANY = { fn: 8e4, branch: 8e3 };
const JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc";
const kept = process.argv[2], at = kept ? path.resolve(kept) : mkdtempSync(path.join(tmpdir(), "idle-code-")), pkg = path.join(at, "pkg");
mkdirSync(at, { recursive: true });
if (!existsSync(path.join(at, "code-runs.json"))) {
  execFileSync("node", [path.join(ROOT, "tools/build-web-release.mjs"), "--source", ROOT, "--out", pkg, "--portal", "--count-runs"], { stdio: ["ignore", "ignore", "inherit"] });
  writeFileSync(path.join(at, "code-runs.json"), readFileSync(path.join(pkg, "code-runs.json")));
}
const keys = JSON.parse(readFileSync(path.join(at, "code-runs.json"), "utf8")), id = (p, k) => p + "\n" + k;

const ran = new Set(), busy = new Set(), use = new Map();
let windows = 0;
for (const page of ["gang-city", "frontier"]) for (const scene of ["gate", "walk", "drive", "fight"]) {
  const out = path.join(at, page + "-" + scene + ".json");
  if (!existsSync(out)) {
    const r = spawnSync(JSC, [path.join(ROOT, "tools/jsc-page.js"), "--", pkg, page + ".html", String(FRAMES), scene, out], { encoding: "utf8" });
    console.log(r.stdout.split("\n").filter((l) => l.startsWith(page) || l.startsWith(scene) || l.startsWith("ran")).join("\n"));
    if (!existsSync(out)) throw new Error(page + " " + scene + " did not play:\n" + (r.stdout + r.stderr).slice(-2000));
  }
  const { wins, o } = JSON.parse(readFileSync(out, "utf8")), S = new Map();
  // (one key may stand for several places that read the same)
  for (const i in o) { const k = id(...keys[i]), v = o[i], e = S.get(k); if (!e) S.set(k, v.slice()); else { e[0] += v[0]; e[1] += v[1]; e[2] = Math.min(wins, e[2] + v[2]); e[3] = Math.max(e[3], v[3]); e[4] += v[4]; } }
  for (const [k, [before, play, on, most, high]] of S) { if (before + play > 1) ran.add(k); if (most > 6 && high > MANY[/\n\{/.test(k) ? "branch" : "fn"]) busy.add(k); use.set(k, (use.get(k) || 0) + on); }
  windows += wins;
}
for (const [k, n] of use) if (n > windows / 2) busy.add(k);

const list = {}, seen = new Set();
for (const [p, k, own] of keys) {
  const q = id(p, k); if (seen.has(q) || busy.has(q)) continue; seen.add(q);
  if (ran.has(k[0] === "{" ? id(p, own) : q)) (list[p] ??= []).push(k);
}
writeFileSync(path.join(ROOT, "tools/idle-code.json"), "{\n" + Object.keys(list).sort().map((p) => JSON.stringify(p) + ":" + JSON.stringify(list[p].sort())).join(",\n") + "\n}\n");
console.log(ran.size, "ran,", busy.size, "busy, on the list", Object.values(list).reduce((n, l) => n + l.length, 0), "in", Object.keys(list).length, "files");
if (!kept) rmSync(at, { recursive: true });
