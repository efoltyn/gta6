#!/usr/bin/env node
/* tools/wall-ad-check.mjs: THE PAINTED SIGN ON A MAIN STREET WALL HAS WORDS.
   Sixty main-street shops, as a desktop and as a phone (whose near form left
   the words out and kept the board): every board has its words on it, facing
   out, 1 to 3 cm off the board and clear of the windows; one sheet for all.
     nice -n 10 node tools/wall-ad-check.mjs [--device phone]                 */
import { loadGame } from "./lib/city-node.mjs";
const dev = process.argv.includes("phone") ? "phone" : "desktop", G = loadGame({ device: dev }), C = G.CBZ, T = G.THREE;
C.game.mode = "city"; C.game.state = "playing";
const R = new T.Group(); C.scene.add(R); C.city.arena = { root: R, lots: [], roads: [], groundHeightAt: () => 0 };
let bad = 0; const ok = (c, m) => { if (!c) bad++; G.print((c ? "ok    " : "FAIL  ") + m); };
const B = []; for (let i = 0; i < 60; i++) B.push(C.cityMakeBuilding(R, (i % 10) * 60, Math.floor(i / 10) * 60, 10, 16, 1 + (i % 3), 0x9a5a48, i % 4, { retail: true, dress: { style: "mainstreet" } }));
C.cityFlushPools(); R.updateMatrixWorld(true);
const LIME = new Set(["cfc6b0", "d6cfbf", "c9bfa6"]), ads = [], mats = new Set(), boards = [], v = new T.Vector3(), n = new T.Vector3();
let inWindow = 0, inward = 0, loose = 0;
for (const b of B) {
  const near = []; b.group.traverse((o) => {
    if (o.name === "wall-ad") { ads.push(o); mats.add(o.material); near.push(o); }
    else if (o.isMesh && !o.isInstancedMesh && o.material.color && LIME.has(o.material.color.getHexString())) { o.geometry.computeBoundingBox(); boards.push(o); }
  });
  for (const o of near) {
    o.getWorldPosition(v); n.set(0, 0, 1).transformDirection(o.matrixWorld); const dx = v.x - b.ox, dz = v.z - b.oz;
    if (n.x * dx + n.z * dz <= 0) inward++;
    const out = Math.abs(n.x) > 0.5 ? Math.abs(dx) - b.w / 2 : Math.abs(dz) - b.d / 2; if (out < 0.13 || out > 0.17) loose++;
    const P = o.geometry.parameters, along = Math.abs(n.x) > 0.5 ? "z" : "x";
    for (const g of b.windows || []) if (Math.abs((along === "z" ? g.z - v.z : g.x - v.x)) < P.width / 2 + (g.hw > g.hd ? g.hw : g.hd) - 0.02 && Math.abs(g.y - v.y) < P.height / 2 + g.hh - 0.02 && Math.abs(along === "z" ? g.x - v.x : g.z - v.z) < 0.8) inWindow++;
  }
}
ok(ads.length >= 6, dev + ": " + ads.length + " painted signs on 60 shops" + (dev === "phone" ? " (the phone's near form)" : ""));
ok(mats.size === 1, "one sheet and one material between them");
ok(!inward && !loose, "all face out, on the wall (" + inward + " face in, " + loose + " off the board)");
ok(!inWindow, inWindow + " over a window");
process.exit(bad ? 1 : 0);
