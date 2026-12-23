#!/usr/bin/env node
/* node tools/eaten.mjs [folder ...]   code that a comment has swallowed: "x = 1;   // why it is so if (y) z();"
   Two lines joined into one, and what stood behind the comment is never run again. No parser sees it and nothing
   throws: for seven hours the soldiers of five stars did not say a word (src and games, unless told otherwise). */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), out = [];
const CODE = /[a-z)"'.]\s+((?:if \(|for \(|return\b|const |let |else |[A-Za-z_$][\w$]*(?:\.[\w$]+)*(?:\(| = |\+\+|\[)).*[;}])\s*$/;
const go = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^(vendor|node_modules|\.git)$/.test(e.name)) go(p); continue; } if (!/\.js$/.test(e.name)) continue;
  let block = false; fs.readFileSync(p, "utf8").split("\n").forEach((l, i) => {
    if (block) { if (l.includes("*/")) block = false; return; }
    const k = l.lastIndexOf("/*"); if (k >= 0 && !l.slice(k).includes("*/")) { block = true; return; }
    const m = /[;{})]\s*\/\/(.*)$/.exec(l), t = m && CODE.exec(m[1]);
    if (t && t[1].length > 14 && !m[1].includes("`")) out.push(path.relative(ROOT, p) + ":" + (i + 1) + "  " + t[1].slice(0, 160));
  }); } };
(process.argv.length > 2 ? process.argv.slice(2) : ["src", "games"]).forEach((d) => go(path.join(ROOT, d)));
console.log(out.length ? out.join("\n") : "nothing swallowed"); process.exit(out.length ? 1 : 0);
