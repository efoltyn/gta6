#!/usr/bin/env node
/* tools/billboards/bake.mjs — paints the ads along the highway: assets/ads/boards.jpg (2048, desktop) and boards-s.jpg (1024, phone).

     node tools/billboards/bake.mjs               opens the game (tools/net/live.mjs), paints, writes, closes it
     node tools/billboards/bake.mjs --port 9601   the same in a game already open there

   Re-run when tools/billboards/art.js or the table in src/city/highwayboards.js changes, or a car or gun on them does. */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "../.."), i = process.argv.indexOf("--port");
let port = i > 0 ? +process.argv[i + 1] : 0, kid = null;
if (!port) {
  port = 9700 + Math.floor(Math.random() * 200);
  kid = spawn(process.execPath, [path.join(ROOT, "tools/net/live.mjs"), "--port", String(port), "--device", "desktop", "--guests", "0"], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ok, no) => { let t = ""; kid.stdout.on("data", (d) => { t += d; if (/READY/.test(t)) ok(); }); kid.on("exit", () => no(new Error("the game never opened"))); });
}
const run = async (js) => { const r = await (await fetch(`http://localhost:${port}/host`, { method: "POST", body: js })).text(); try { return JSON.parse(r); } catch (e) { return r; } };
try {
  const art = readFileSync(path.join(HERE, "art.js"), "utf8");
  const said = await run(art + '\nfor(const f of ["700 40px Oswald","700 40px Fredoka"])await document.fonts.load(f).catch(()=>0);return JSON.stringify(await __ads.take());');
  mkdirSync(path.join(ROOT, "assets/ads"), { recursive: true });
  for (const [name, scale, q] of [["boards.jpg", 1, 0.86], ["boards-s.jpg", 0.5, 0.84]]) {
    const u = await run(`const s=__ads.sheet(1);let c=s.canvas;if(${scale}<1){const d=document.createElement("canvas");d.width=d.height=2048*${scale};const x=d.getContext("2d");x.imageSmoothingQuality="high";x.drawImage(c,0,0,d.width,d.height);c=d;}return (s.miss.length?"MISSING "+s.miss+" ":"")+c.toDataURL("image/jpeg",${q});`);
    if (!u.startsWith("data:")) throw new Error(u.slice(0, 300));
    const b = Buffer.from(u.split(",")[1], "base64"); writeFileSync(path.join(ROOT, "assets/ads", name), b); console.log(name, Math.round(b.length / 1024) + " KB");
  }
  console.log("photographs that failed:", JSON.stringify(said));
} finally { if (kid) { try { await fetch(`http://localhost:${port}/quit`); } catch (e) {} kid.kill(); } }
