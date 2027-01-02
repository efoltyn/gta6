/* Makes tools/idle-code.json: what the game can put away while it plays (see idle-code.mjs).

   node tools/idle-code-list.mjs [DIR]      about ten minutes, on a Mac: it needs jsc
   DIR: keep the package and the counts there, and use those that are there already (to try another rule in a few seconds)

   A package that counts every function and branch (build-web-release.mjs --count-runs) is played in jsc: two worlds,
   four scenes each, FRAMES of play in windows of 40 (jsc-page.js). In how many of all windows would it have been put away,
   and what does it weigh: what is saved that way against what stands in its place. So a small one goes only if it hardly
   ever runs, and a big one if it rests a few seconds now and then. Of a function and its branches the better half is
   taken, of a big one both. What never ran here runs somewhere else, and is put away too. Not what is called often (MANY
   times in one window, a hundred a frame): each call goes by its stand-in. Nothing breaks if the list is old or wrong:
   what is missing from it stays compiled, and what is on it and runs every frame costs one more call. */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { branches, standing, weight } from "./idle-code.mjs";
import { lift } from "./idle-lift.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), FRAMES = 600, MANY = 4e3;
/* Bytes, measured with the game's own functions in Safari's engine, against weight(). What a function keeps for good once it
   has run (bytecode, its tables, the cells): 700 and as much as it weighs. If it was called 34 times, or looped 500, there is
   machine code too: 600 and what it weighs, a faster copy a third as big for a while, and the records of it, half as much
   again. What stands for it is 64 bytes, its name, and the cells of its text; what stands for a branch is code in a function
   that runs. And while it is there it has a text and an eval of its own, and took time to make: EVAL. */
const COMPILED = 34, EVAL = 6000, KEEPS = (w, fn, hot) => 1.1 * w + (hot ? 2.2 * w : 0) + (fn ? hot ? 1900 : 700 : 0), STANDS = (fn, hot) => fn ? 450 : hot ? 1700 : 500;
const BOTH = 10080;            // (24 * STAND, idle-code.mjs)
const CALL = 0.3, BUSY = 2e5;  // a call by a stand-in takes 10 to 20 billionths of a second more, and the world is built with many million calls: bytes a call in one scene is worth; and from how many in all eight a short one is copied to who calls it
const MADE = /^made\$/;      // what only makes a function that outlives a builder (idle-lift.mjs): never that one, but what it makes
const JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc";
const kept = process.argv[2], at = kept ? path.resolve(kept) : mkdtempSync(path.join(tmpdir(), "idle-code-")), pkg = path.join(at, "pkg");
mkdirSync(at, { recursive: true });
if (!existsSync(path.join(pkg, "code-runs.json"))) execFileSync("node", [path.join(ROOT, "tools/build-web-release.mjs"), "--source", ROOT, "--out", pkg, "--portal", "--count-runs"], { stdio: ["ignore", "ignore", "inherit"] });
const keys = JSON.parse(readFileSync(path.join(pkg, "code-runs.json"), "utf8")), id = (p, k) => p + "\n" + k;

const use = new Map();        // key -> { runs, often: most calls in a window, here: windows it would not have been away }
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
  for (const i in o) { const k = id(...keys[i]), [before, play, most, calls, away, starts] = o[i], e = S.get(k) || { runs: 0, starts: 0, often: 0, away: wins }; S.set(k, e); e.runs += before + play; e.starts += starts; if (most > 6) e.often += calls; e.away = Math.min(e.away, away); }
  for (const [k, e] of S) { const u = use.get(k) || { runs: 0, starts: 0, often: 0, here: 0 }; use.set(k, u); u.runs += e.runs; u.starts += e.starts; u.often = Math.max(u.often, e.often); u.here += wins - e.away; }
  windows += wins;
}

const list = {}; let calls = 0, all = 0;
for (const p of new Set(keys.map((k) => k[0]))) {
  const own = path.join(pkg, "plain", p), code = lift(readFileSync(existsSync(own) ? own : path.join(pkg, p), "utf8")), got = new Set(), copied = new Set(), of = new Map();
  // what putting this one away saves, on average, if it may go at all
  const gain = (key, n, fn) => {
    const u = use.get(id(p, key)), hot = !u || u.runs >= COMPILED;
    const here = (u?.here || 0) / windows;
    return u?.often > MANY ? 0 : (1 - here) * KEEPS(weight(n, true), fn, hot) - STANDS(fn, hot) - here * EVAL - (u?.starts || 0) / 8 * CALL;
  };
  for (const q of branches(code)) if (use.get(id(p, q.f.key)) || MADE.test(q.f.key)) (of.get(q.f.key) || of.set(q.f.key, []).get(q.f.key)).push(q);
  for (const f of standing(code).out) {
    // the branches worth it: one, or the better ones of those in it
    const pick = (l) => {
      let best = [0, []];
      for (let i = 0; i < l.length;) { const q = l[i], inner = []; for (i++; i < l.length && l[i].n.end <= q.n.end; i++) inner.push(l[i]); const g = gain(q.key, q.n), b = pick(inner); best = g > b[0] ? [best[0] + g, [...best[1], q]] : [best[0] + b[0], [...best[1], ...b[1]]]; }
      return best;
    };
    const w = weight(f.node, true), g = MADE.test(f.key) ? 0 : gain(f.key, f.node, true), b = pick((of.get(f.key) || []).sort((a, b) => a.n.start - b.n.start || b.n.end - a.n.end));
    if (g > 0 && (g >= b[0] || w >= BOTH)) got.add(f.key);
    // (a small one that builds the world with a great many calls is copied to those that are away and call it: "~")
    if (w < 1260 && !MADE.test(f.key)) { const u = use.get(id(p, f.key)); if (u && u.starts > BUSY && u.here < windows / 2) copied.add(f.key); }
    if (b[0] > 0 && (b[0] > g || w >= BOTH)) for (const q of b[1]) got.add(q.key);
  }
  for (const k of got) { const u = use.get(id(p, k)); calls += u?.often || 0; if (!copied.has(k)) all += u?.starts || 0; }
  if (got.size || copied.size) list[p] = [...got, ...[...copied].map((k) => "~" + k)].sort();
}
writeFileSync(path.join(ROOT, "tools/idle-code.json"), "{\n" + Object.keys(list).sort().map((p) => JSON.stringify(p) + ":" + JSON.stringify(list[p])).join(",\n") + "\n}\n");
console.log(use.size, "ran; on the list", Object.values(list).reduce((n, l) => n + l.length, 0), "in", Object.keys(list).length, "files; at most", (calls / 40).toFixed(0), "calls a frame through stand-ins,", (all / 8e6).toFixed(1), "million in a whole scene");
if (!kept) rmSync(at, { recursive: true });
