/* tools/lib/army-world.mjs — GANG CITY'S REAL ARMY IN NODE, for other checks.
   The boot is tools/army-headless.mjs's own (read from that file, so there is
   one), with the road graph and the convoy driver loaded before it. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const T = fs.readFileSync(path.join(ROOT, "tools/army-headless.mjs"), "utf8");
const a = T.indexOf("function boot(opts) {"), b = T.indexOf("async function settle()");
const pre = ["systems/roadgraph.js", "systems/convoy.js"];
let body = T.slice(a, b).replace('  run("city/army.js");', '  for (const f of ' + JSON.stringify(pre) + ') run(f);\n  if (opts.before) opts.before(sb, run);\n  run("city/army.js");');
if (body.indexOf("opts.before") < 0) throw new Error("army-headless.mjs changed: its boot is not what this file expects");
const src = (rel) => fs.readFileSync(path.join(ROOT, "src", rel), "utf8");
export const boot = new Function("src", "vm", "fs", "path", "ROOT", body + "\nreturn boot;")(src, vm, fs, path, ROOT);
export async function settle() { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); }
export { ROOT, src };
