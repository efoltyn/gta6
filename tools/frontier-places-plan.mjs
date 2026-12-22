#!/usr/bin/env node
/* tools/frontier-places-plan.mjs — WHAT STANDS AT THE WHITE HOUSE, THE CAPITOL AND THE FORT.
   Boots Frontier in Node (tools/lib/city-node.mjs, no browser) and runs
   tools/frontier-places-page.js's "plan" at each: buildings, doors, floors, rooms, people.
   Slow and heavy: ONE world at a time.
   Usage: node --max-old-space-size=4096 tools/frontier-places-plan.mjs [house capitol fort] */
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { loadGame, startRun } from "./lib/city-node.mjs";
const HERE = path.dirname(fileURLToPath(import.meta.url)), src = fs.readFileSync(path.join(HERE, "frontier-places-page.js"), "utf8"), W = loadGame({ frontier: true, search: "seed=90210", device: process.env.DEVICE || "phone" }), C = W.CBZ, print = W.print; let played = 0; C.onUpdate(0.001, (dt) => { played += dt; });
await startRun(W); await W.play(12); C.renderer.render = () => {}; const win = globalThis.window || W.window || globalThis; win.__step = async (s) => { const f = played; while (played - f < s) await W.play(1); };
for (const w of process.argv.slice(2).length ? process.argv.slice(2) : ["house", "capitol", "fort"]) { win.__fp = w + ":plan"; const e0 = W.errors.length; try { print("PLAN " + (await (0, eval)(src))); } catch (e) { print("THROW " + w + " " + e.stack); } for (const e of W.errors.slice(e0).filter((e) => !/URL|network|Path2D/.test(String(e))).slice(0, 3)) print("ERROR " + String(e).slice(0, 300)); }
process.exit(0);
