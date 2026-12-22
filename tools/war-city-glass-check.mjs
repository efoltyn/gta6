#!/usr/bin/env node
/* tools/war-city-glass-check.mjs: NPC WAR'S CITY HAS WALLS AND GLASS.
   Loads games/battle.html's own scripts in plain node (tools/lib/city-node.mjs,
   no browser), raises the city arena and counts what is drawn on its shells.
   They stood as bare frames and floor slabs: city/buildings.js turned a shell's
   glass, trim and brick into drawn pools only while game.mode was "city".
     nice -n 10 node tools/war-city-glass-check.mjs [--root <tree>]          */
import { loadGame, ROOT } from "./lib/city-node.mjs";
const at = process.argv.indexOf("--root");
const G = loadGame({ device: "desktop", root: at > 0 ? process.argv[at + 1] : ROOT, page: "games/battle.html", search: "a=men&b=men&n=40v60&arena=city&auto=1" });
const C = globalThis.CBZ;
const count = () => {
  const n = { buildings: 0, panes: 0, trim: 0 };
  if (C.scene) C.scene.traverse((o) => { if (o.userData && o.userData.bld) n.buildings++; if (!o.isInstancedMesh) return; if (o.name === "facade-trim") n.trim += o.count; else if (o.userData.glassPool) n.panes += o.count; });
  return n;
};
let n = count();
for (let i = 0; i < 60 && n.buildings < 10; i++) { await G.play(20); n = count(); }
await G.play(30); n = count();
let bad = 0; const ok = (c, m) => { if (!c) bad++; G.print((c ? "ok    " : "FAIL  ") + m); };
ok(n.buildings > 50, n.buildings + " buildings stand in the arena");
ok(n.panes > n.buildings * 20, n.panes + " panes of glass are drawn on them");
ok(n.trim > n.buildings * 20, n.trim + " pieces of window and door trim");
ok(!G.errors.length, G.errors.length + " script errors" + (G.errors[0] ? ": " + G.errors[0].split("\n")[0] : ""));
process.exit(bad ? 1 : 0);
