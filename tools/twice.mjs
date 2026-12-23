#!/usr/bin/env node
/* node tools/twice.mjs [folder ...]   two functions of one name in one scope: the later one wins and the first is never called again (src and games, ~6 s) */
// (Node's own parser, reached with a flag: the script starts itself once more with it. An object's or a class's
//  function under one key twice is the same mistake and is told as well.)
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const ME = fileURLToPath(import.meta.url), ROOT = join(dirname(ME), "..");
if (!process.execArgv.includes("--expose-internals")) process.exit(spawnSync(process.execPath, ["--expose-internals", "--no-warnings", ME, ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1);
const acorn = createRequire(import.meta.url)("internal/deps/acorn/acorn/dist/acorn");

const files = [], go = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { if (!/^(vendor|node_modules|\.git)$/.test(e.name)) go(p); } else if (/\.m?js$/.test(e.name)) files.push(p); } };
(process.argv.length > 2 ? process.argv.slice(2) : ["src", "games"]).forEach((d) => go(join(ROOT, d)));
let bad = 0, unread = 0;
const seen = () => Object.create(null), tell = (f, what, a, b) => { bad++; console.log(relative(ROOT, f) + "  " + what + "  lines " + a + " and " + b); };
for (const f of files) {
  const t = readFileSync(f, "utf8"), o = { ecmaVersion: "latest", locations: true, allowHashBang: true, allowReturnOutsideFunction: true }; let tree;
  try { tree = acorn.parse(t, { ...o, sourceType: "script" }); } catch (e) { try { tree = acorn.parse(t, { ...o, sourceType: "module" }); } catch (e2) { unread++; console.log("cannot read " + relative(ROOT, f) + ": " + e2.message); continue; } }
  const walk = (x) => {
    if (!x || typeof x !== "object") return; if (Array.isArray(x)) { x.forEach(walk); return; }
    if (x.type === "Program" || x.type === "BlockStatement") { const S = seen(); for (const s0 of x.body) { const s = s0.type === "ExportNamedDeclaration" && s0.declaration ? s0.declaration : s0; if (s.type !== "FunctionDeclaration") continue; const k = s.id.name, l = s.loc.start.line; if (S[k]) tell(f, "function " + k, S[k], l); S[k] = l; } }
    if (x.type === "ObjectExpression" || x.type === "ClassBody") { const S = seen(); for (const p of x.properties || x.body) { if (!p.value || p.computed || p.kind === "get" || p.kind === "set" || !/Function/.test(p.value.type)) continue; const k = (p.static ? "static " : "") + (p.key.name || p.key.value), l = p.loc.start.line; if (S[k]) tell(f, "key " + k, S[k], l); S[k] = l; } }
    for (const k in x) if (k !== "loc" && k !== "type") walk(x[k]);
  };
  walk(tree);
}
console.log(files.length + " files, " + (bad || "nothing") + " twice" + (unread ? ", " + unread + " unread" : "")); process.exit(bad || unread ? 1 : 0);
