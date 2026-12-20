#!/usr/bin/env node
/* tools/phone-probe.mjs — run ONE scenario of tools/probes/phone-stress.js in the warm phone world.

     node tools/phone-probe.mjs white                      # white reading, 3 aerial views + a PNG of each
     node tools/phone-probe.mjs b2 salvos=1 nuke=false     # options are key=value (numbers, true/false, JSON)
     node tools/phone-probe.mjs nuke afterFrames=300
     node tools/phone-probe.mjs car v=36
     node tools/phone-probe.mjs tank shots=4
     node tools/phone-probe.mjs plane
     node tools/phone-probe.mjs pools                      # read-only counters, no stepping

   It does not start anything: it hands the probe to `tools/speed.mjs --ask eval`, which talks to
   the world that is already warm (and that only the coordinator runs). No second harness:
   stepping, timing and attribution are window.__speed's; this file only composes the expression,
   prints the result compactly and writes the aerial shots as PNGs.

     --out DIR         where the white reading's PNGs go (default: <tmp>/phone-probe)
     --timeout-s N     in-page time limit (default depends on the scenario)
     --device D        passed to speed.mjs (default phone)
     --raw             print the whole result as one JSON value
     --no-reload       passed to speed.mjs: answer from the world as it is, even if src/ changed
     --expr-only FILE  write the composed expression to FILE and stop (for a read-only `pools`
                       question through another client); nothing is contacted                       */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { writePng } from "./lib/png.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LIB = path.join(HERE, "probes", "phone-stress.js");
export const SCENARIOS = ["white", "b2", "nuke", "car", "tank", "plane", "pools"];
const TIMEOUT = { white: 300, b2: 900, nuke: 600, car: 300, tank: 480, plane: 480, pools: 30 };

/* key=value pairs: numbers, true/false and JSON stay typed, the rest are strings */
export function parseKv(list) {
  const o = {};
  for (const a of list) {
    const i = a.indexOf("="); if (i < 1) continue;
    const k = a.slice(0, i), v = a.slice(i + 1);
    if (v === "true") o[k] = true; else if (v === "false") o[k] = false;
    else if (v !== "" && isFinite(+v)) o[k] = +v;
    else if (/^[[{]/.test(v)) { try { o[k] = JSON.parse(v); } catch { o[k] = v; } }
    else o[k] = v;
  }
  return o;
}
/* the one expression: the request, then the library (whose last statement runs the request) */
export function compose(scenario, opts, libText) {
  return "window.__phoneProbeArgs = " + JSON.stringify({ scenario, opts: opts || {} }) + ";\n" + libText;
}
/* speed.mjs prints JSON.stringify(result, null, 1) and may add plain lines after it */
export function extractJson(stdout) {
  const a = stdout.indexOf("{");
  if (a < 0) return null;
  let b = stdout.lastIndexOf("\n}");
  while (b > a) {
    try { return JSON.parse(stdout.slice(a, b + 2)); } catch { b = stdout.lastIndexOf("\n}", b - 1); }
  }
  try { return JSON.parse(stdout.slice(a)); } catch { return null; }
}
/* each view's half-size RGB becomes a PNG; the JSON keeps the file's path instead of the pixels */
export function saveShots(value, dir, stamp) {
  const made = [];
  const views = value && Array.isArray(value.views) ? value.views : [];
  for (const v of views) {
    const s = v && v.shot;
    if (!s || !s.rgb) continue;
    const rgb = Buffer.from(s.rgb, "base64");
    if (rgb.length !== s.w * s.h * 3) { v.shot = { error: "shot bytes " + rgb.length + " != " + s.w + "x" + s.h + "x3" }; continue; }
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "white-" + String(v.name || made.length).replace(/[^a-z0-9._-]+/gi, "_") + (stamp ? "-" + stamp : "") + ".png");
    writePng(file, s.w, s.h, (x, y) => { const i = (y * s.w + x) * 3; return [rgb[i], rgb[i + 1], rgb[i + 2]]; });
    v.shot = { png: file, w: s.w, h: s.h };
    made.push(file);
  }
  return made;
}
/* compact: one top-level key per line, and the long lists one element per line */
export function pretty(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return JSON.stringify(value);
  const LONG = new Set(["phases", "worst", "grew", "views", "notes"]);
  const lines = Object.keys(value).map((k) => {
    const v = value[k];
    if (LONG.has(k) && Array.isArray(v) && v.length) return JSON.stringify(k) + ": [\n  " + v.map((e) => JSON.stringify(e)).join(",\n  ") + "\n ]";
    return JSON.stringify(k) + ": " + JSON.stringify(v);
  });
  return "{\n " + lines.join(",\n ") + "\n}";
}

function main() {
  const argv = process.argv.slice(2);
  const flag = (k) => argv.includes(k);
  const optOf = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
  const valued = new Set(["--out", "--timeout-s", "--device", "--expr-only"]);
  const pos = argv.filter((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1]));
  const scenario = pos[0];
  if (!scenario || !SCENARIOS.includes(scenario)) { console.error("usage: node tools/phone-probe.mjs <" + SCENARIOS.join("|") + "> [key=value ...] [--out DIR] [--timeout-s N] [--raw]"); process.exit(2); }
  const opts = parseKv(pos.slice(1));
  const expr = compose(scenario, opts, fs.readFileSync(LIB, "utf8"));
  const only = optOf("--expr-only", "");
  if (only) { fs.writeFileSync(only, expr); console.log("wrote " + only + " (" + expr.length + " chars)"); return; }
  const tmp = path.join(os.tmpdir(), "phone-probe-" + process.pid + ".js");
  fs.writeFileSync(tmp, expr);
  const outFile = path.join(os.tmpdir(), "phone-probe-" + process.pid + ".out");
  const outFd = fs.openSync(outFile, "w");
  const r = spawnSync(process.execPath, [path.join(HERE, "speed.mjs"), "--ask", "eval", "--eval-file", tmp, "--device", optOf("--device", "phone"), "--timeout-s", String(+optOf("--timeout-s", TIMEOUT[scenario]))].concat(flag("--no-reload") ? ["--no-reload"] : []),
    { stdio: ["ignore", outFd, "inherit"] });
  fs.closeSync(outFd);
  /* HARNESS TRAP: speed.mjs prints its answer and exits at once. Into a PIPE
     that cuts the answer at the 64 KB pipe buffer (the white scenario's shots
     are megabytes); into a FILE the write is synchronous and whole. */
  r.stdout = fs.readFileSync(outFile, "utf8");
  try { fs.unlinkSync(tmp); fs.unlinkSync(outFile); } catch {}
  if (r.error || r.status !== 0) { process.stdout.write(r.stdout || ""); console.error("[phone-probe] speed.mjs failed" + (r.error ? ": " + r.error.message : " (exit " + r.status + ")")); process.exit(1); }
  const res = extractJson(r.stdout || "");
  if (!res) { process.stdout.write(r.stdout || ""); console.error("[phone-probe] no JSON in speed.mjs's answer"); process.exit(1); }
  const value = res.value !== undefined ? res.value : res;
  if (res.error || res.exception) console.error("[phone-probe] page error: " + JSON.stringify(res.error || res.exception).slice(0, 800));
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(4, 13);
  const made = saveShots(value, optOf("--out", path.join(os.tmpdir(), "phone-probe")), stamp);
  console.log(flag("--raw") ? JSON.stringify(value) : pretty(value));
  for (const f of made) console.log("shot: " + f);
  if (value && value.ok === false) process.exitCode = 3;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
