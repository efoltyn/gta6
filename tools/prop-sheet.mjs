#!/usr/bin/env node
/* tools/prop-sheet.mjs: every outdoor prop in a built game, alone and close up, on labelled contact sheets.

     node tools/cityhost.mjs --port 7801 [--params "mode=city&frontier=1"]     a built game (Gang City, or Frontier)
     node tools/prop-sheet.mjs --port 7801 --out <dir> [--match hydrant|lamp] [--min 2] [--top 200] [--cols 3] [--indoor]

   Writes census.json (name, triangles, meshes, size, how many stand, where) and sheet_NN.jpg, most common first.
   What a town merges into its own batches never shows up as a prop. Those are drawn from their builders, without a game, in seconds:
     node tools/prop-sheet.mjs --lab --out <dir> [--match bench] [--list tools/prop-sheet.list.mjs]
   The list names each builder: [name, expression giving an Object3D, note].                                          */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), a = process.argv.slice(2), arg = (k, d) => { const i = a.indexOf(k); return i >= 0 && a[i + 1] != null ? a[i + 1] : d; };
const port = +arg("--port", 7801), out = path.resolve(arg("--out", "prop-sheets")), cols = +arg("--cols", 3), per = cols * +arg("--rows", 5), min = +arg("--min", 1), top = +arg("--top", 400);
mkdirSync(out, { recursive: true });
if (a.includes("--lab")) { await lab(); process.exit(0); }
const ev = async (expr) => { const r = await (await fetch(`http://127.0.0.1:${port}/eval`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expr }) })).json(); if (r.thrown || r.err) throw new Error(r.thrown || r.err); return r.v; };
await ev(`(function(){ CBZ.loopHold=true; return 1; })()`);
await ev(readFileSync(path.join(HERE, "prop-sheet.page.js"), "utf8") + "\n;1");
const all = await ev(`return __propSheet.census(${JSON.stringify({ match: arg("--match", ""), outdoor: !a.includes("--indoor") })})`);
const L = all.filter((e) => e.n >= min).slice(0, top); L.forEach((e, i) => (e.id = i));
writeFileSync(path.join(out, "census.json"), JSON.stringify(L, null, 1));
console.log(`${all.length} distinct props, ${L.length} drawn`);
for (let i = 0, n = 0; i < L.length; i += per, n++) {
  const part = L.slice(i, i + per), url = await ev(`return __propSheet.sheet(${JSON.stringify(part.map((e) => e.key))}, ${JSON.stringify({ cols, ids: Object.fromEntries(part.map((e) => [e.key, e.id])) })})`);
  const f = path.join(out, `sheet_${String(n).padStart(2, "0")}.jpg`); writeFileSync(f, Buffer.from(String(url).split(",")[1] || "", "base64")); console.log(f);
}

// ---- the builders' sheets: the lab page with the files of the list, the same studio
async function lab() {
  const { launchChrome, serve } = await import("./testbus/browser.mjs"), { FILES, LIST, MODELS } = await import(pathToFileURL(path.resolve(arg("--list", path.join(HERE, "prop-sheet.list.mjs")))).href);
  const re = new RegExp(arg("--match", "."), "i"), srv = await serve(path.dirname(HERE)), B = await launchChrome();
  try {
    const pg = await B.newPage(); await pg.send("Page.navigate", { url: `${srv.origin}lab.html?kit=asset&expr=null&file=${encodeURIComponent(FILES.join(","))}` });
    for (let i = 0; i < 400; i++) { const r = await pg.evl("window.__lab && __lab.boot ? {r:__lab.ready,e:__lab.error} : null", 30e3).catch(() => null); if (r) { if (r.e) console.log("lab:", r.e); break; } await new Promise((q) => setTimeout(q, 60)); }
    const bad = await pg.evl("(__lab.boot.loadErrors||[]).slice(0,8)"); if (bad && bad.length) console.log(bad.join("\n"));
    await pg.evl(readFileSync(path.join(HERE, "prop-sheet.page.js"), "utf8") + "\n;1");
    const L = (MODELS ? MODELS(await pg.evl("Object.keys(CBZ.PROP_MODELS||{})")) : []).concat(LIST).filter((q) => re.test(q[0]));
    for (let i = 0, n = 0; i < L.length; i += per, n++) {
      const url = await pg.evl(`__propSheet.builders([${L.slice(i, i + per).map((q) => `[${JSON.stringify(q[0])},function(h){return (${q[1]})},${JSON.stringify(q[2] || "")}]`).join(",")}], ${JSON.stringify({ cols, w: +arg("--w", 300), h: +arg("--h", 250) })})`, 120e3);
      const f = path.join(out, `lab_${String(n).padStart(2, "0")}.jpg`); writeFileSync(f, Buffer.from(String(url).split(",")[1] || "", "base64")); console.log(f);
    }
    if (pg.errors && pg.errors.length) console.log("page errors:", pg.errors.slice(0, 5).join("\n"));
  } finally { srv.close(); await B.close().catch(() => {}); }
}
