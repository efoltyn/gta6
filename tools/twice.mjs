#!/usr/bin/env node
/* node tools/twice.mjs [folder ...]   two functions of one name in one scope, or under one name of CBZ or F in two files of one page: the later one wins and the first is never called again (src and games, ~8 s) */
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
const SET = new Map(), TOLD = new Set();
const seen = () => Object.create(null), tell = (f, what, a, b) => { bad++; console.log(relative(ROOT, f) + "  " + what + "  lines " + a + " and " + b); };
for (const f of files) {
  const t = readFileSync(f, "utf8"), o = { ecmaVersion: "latest", locations: true, allowHashBang: true, allowReturnOutsideFunction: true }; let tree;
  try { tree = acorn.parse(t, { ...o, sourceType: "script" }); } catch (e) { try { tree = acorn.parse(t, { ...o, sourceType: "module" }); } catch (e2) { unread++; console.log("cannot read " + relative(ROOT, f) + ": " + e2.message); continue; } }
  const walk = (x) => {
    if (!x || typeof x !== "object") return; if (Array.isArray(x)) { x.forEach(walk); return; }
    if (x.type === "Program" || x.type === "BlockStatement") { const S = seen(); for (const s0 of x.body) { const s = s0.type === "ExportNamedDeclaration" && s0.declaration ? s0.declaration : s0; if (s.type !== "FunctionDeclaration") continue; const k = s.id.name, l = s.loc.start.line; if (S[k]) tell(f, "function " + k, S[k], l); S[k] = l; } }
    // (R.beside = function ... twice in one block: the way round a man in the road was gone, and every car that wanted it threw. Not told: who takes the old one down first)
    if (x.type === "Program" || x.type === "BlockStatement") { const S = seen(); for (const s of x.body) { const e = s.type === "ExpressionStatement" && s.expression, l = e && e.type === "AssignmentExpression" && e.operator === "=" && e.left; if (!l || l.type !== "MemberExpression" || l.computed || l.object.type !== "Identifier" || !/Function/.test(e.right.type)) continue; const k = l.object.name + "." + l.property.name; if (S[k] && !new RegExp("[=(,:]\\s*" + k.replace(/[.$]/g, "\\$&") + "\\s*[;,)|&]").test(t)) tell(f, k, S[k], s.loc.start.line); S[k] = s.loc.start.line; } }
    if (x.type === "ObjectExpression" || x.type === "ClassBody") { const S = seen(); for (const p of x.properties || x.body) { if (!p.value || p.computed || p.kind === "get" || p.kind === "set" || !/Function/.test(p.value.type)) continue; const k = (p.static ? "static " : "") + (p.key.name || p.key.value), l = p.loc.start.line; if (S[k]) tell(f, "key " + k, S[k], l); S[k] = l; } }
    for (const k in x) if (k !== "loc" && k !== "type") walk(x[k]);
  };
  walk(tree); shared(f, t, tree);
}
/* ONE NAME ON THE GAME, FROM TWO FILES OF ONE PAGE. CBZ and CBZ.frontier (F) are one shelf for everybody: a second file that puts its own
   function under a name already there takes it from whoever calls it (F.along was the streets', the harbour's and the avenues' walker
   along a line, and for an evening the man who gets into your car). Told only when both files are scripts of one page. Not told: a file
   that takes the old one down first (const was = C.x; C.x = ...) or asks whether it is there (if (!C.x) ...). */
function shared(f, t, tree) {
  const on = new Map(), kept = new Set(), fn = new Set(); if (/\bC\s*=\s*(?:window|globalThis|root)\.CBZ|\(window\.CBZ\)/.test(t)) on.set("C", "CBZ"); on.set("CBZ", "CBZ"); if (/\bF\s*=\s*[^;,=]*\bfrontier\b/.test(t)) on.set("F", "CBZ.frontier");
  const nm = (m) => m && m.type === "MemberExpression" && !m.computed && m.object.type === "Identifier" && on.has(m.object.name) ? on.get(m.object.name) + "." + m.property.name : null, isF = (x) => !!x && (/Function/.test(x.type) || x.type === "Identifier" && fn.has(x.name) || x.type === "CallExpression" && nm(x.callee) === "CBZ.steps");
  const each = (x, fnc, up, key) => { if (!x || typeof x !== "object") return; if (Array.isArray(x)) { x.forEach((q) => each(q, fnc, up, key)); return; } if (x.type) fnc(x, up, key); for (const k in x) if (k !== "loc" && k !== "type") each(x[k], fnc, x.type ? x : up, k); };
  each(tree, (x) => { if (x.type === "FunctionDeclaration" && x.id) fn.add(x.id.name); if (x.type === "VariableDeclarator" && x.init && x.id.type === "Identifier" && /Function/.test(x.init.type)) fn.add(x.id.name); });
  each(tree, (x, up, key) => { const n = nm(x); if (n && up && !(up.type === "AssignmentExpression" && key === "left") && !(up.type === "CallExpression" && key === "callee") && !(up.type === "MemberExpression" && key === "object")) kept.add(n); });
  each(tree, (x) => { const n = x.type === "AssignmentExpression" && x.operator === "=" && nm(x.left); if (n && isF(x.right) && !kept.has(n)) { const L = SET.get(n) || SET.set(n, new Map()).get(n); if (!L.has(f)) L.set(f, x.loc.start.line); } });
}
for (const h of readdirSync(ROOT).filter((e) => e.endsWith(".html"))) {
  const on = [...readFileSync(join(ROOT, h), "utf8").replace(/<!--[\s\S]*?-->/g, "").matchAll(/<script[^>]*\ssrc="([^"?]+)/g)].map((m) => join(ROOT, m[1]));
  for (const [n, L] of SET) { const w = on.filter((f, i) => L.has(f) && on.indexOf(f) === i); if (w.length > 1 && !TOLD.has(n)) { TOLD.add(n); bad++; console.log(n + "  set in " + w.map((f) => relative(ROOT, f) + ":" + L.get(f)).join(" and ") + "  (" + h + ", the last one wins)"); } }
}
console.log(files.length + " files, " + (bad || "nothing") + " twice" + (unread ? ", " + unread + " unread" : "")); process.exit(bad || unread ? 1 : 0);
