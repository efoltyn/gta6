#!/usr/bin/env node
/* tools/program-book.mjs — SHIP THE PROGRAMS OF ONE VISIT (core/programbook.js).

     node tools/program-book.mjs <dump.json> [more dumps of the same world ..]

   <dump.json> is what `await CBZ.programBook.dump()` gives in the page after a tour.
   Several dumps of one world are laid together. Writes assets/programs/<world>.json
   and puts the world on the list SHIPPED in src/core/programbook.js. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = process.argv.slice(2);
if (!files.length) { console.error("node tools/program-book.mjs <dump.json> .."); process.exit(1); }
const lines = [], num = new Map(), rows = [], seen = new Set(); let world = "";
for (const f of files) {
  const J = JSON.parse(readFileSync(f, "utf8"));
  if (!/^[\w-]+$/.test(J.world) || (world && J.world !== world)) throw new Error(f + ": " + J.world + ", not " + world);
  world = J.world;
  const own = J.lines.map((l) => { let i = num.get(l); if (i == null) { num.set(l, i = lines.length); lines.push(l); } return i; });
  // (runs of lines, renumbered: core/programbook.js)
  const turn = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) for (let k = 0; k < a[i + 1]; k++) { const l = own[a[i] + k], e = o.length; if (e && o[e - 2] + o[e - 1] === l) o[e - 1]++; else o.push(l, 1); } return o; };
  for (const [n, first, v, fr, s = -1] of J.rows) { if (seen.has(n)) continue; seen.add(n); rows.push([n, first, turn(v), turn(fr), s]); }
}
rows.sort((a, b) => a[4] - b[4]);                     // (soonest needed first)
// (what was first asked for after the book lets its unasked programs go, LET_MS there, would be linked and thrown away)
const late = /_phone$/.test(world) ? 150 : 300; while (rows.length && rows[rows.length - 1][4] >= late) rows.pop();
const used = new Set(); for (const r of rows) for (const a of [r[2], r[3]]) for (let i = 0; i < a.length; i += 2) for (let k = 0; k < a[i + 1]; k++) used.add(a[i] + k);
for (let i = 0; i < lines.length; i++) if (!used.has(i)) lines[i] = "";
const out = path.join(ROOT, "assets/programs", world + ".json"), text = JSON.stringify({ world, lines, rows });
mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, text);
const src = path.join(ROOT, "src/core/programbook.js"), was = readFileSync(src, "utf8"), m = was.match(/const SHIPPED = \[(.*?)\/\*shipped\*\/\]/);
if (!m) throw new Error("no SHIPPED list in src/core/programbook.js");
const list = new Set((m[1].match(/"[\w-]+"/g) || []).map((s) => s.slice(1, -1))); list.add(world);
// (a new edition: a device that has put the last one aside, because the shaders had moved on, opens this one)
const ed = was.match(/EDITION = "\w*"/); if (!ed) throw new Error("no EDITION in src/core/programbook.js");
writeFileSync(src, was.replace(ed[0], 'EDITION = "' + new Date().toISOString().replace(/\D/g, "").slice(0, 12) + '"').replace(m[0], () => "const SHIPPED = [" + [...list].map((w) => JSON.stringify(w) + ", ").join("") + "/*shipped*/]"));
console.log(world + ": " + rows.length + " programs, " + lines.length + " lines, " + (text.length / 1e6).toFixed(2) + " MB, " + Math.round(gzipSync(text).length / 1024) + " KB over the wire -> " + path.relative(ROOT, out));
