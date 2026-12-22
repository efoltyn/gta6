#!/usr/bin/env node
/* tools/draw-budget-check.mjs: WHAT A PHONE IS SENT DOWNTOWN STAYS UNDER ITS BUDGET.

   Measured in the real page 2026-12-22 (phone profile, 28,-700 looking along
   +x): 551 draws and 2.45 million triangles a frame, 24 ms of it on the GPU.
   This boots the phone's Gang City in Node, stands at five downtown spots, and
   counts what the renderer would be given: every object that passes the game's
   own frustum test (core/instcull.js) and core/drawpack.js, with the instance
   count and the index range that are left. Within 2 % of the page's own
   numbers on the day it was written (558 and 2,487 k against 551 and 2,452 k).

     nice -n 10 node --max-old-space-size=980 tools/draw-budget-check.mjs
       --view A        one view            --by       what each view is made of
       --off           without core/drawpack.js (what it saves)
   Not counted: shadows (the phone's lowest tier has none) and post passes.
   About 3 minutes of CPU and 700 MB. Exit 1 when a view is over. */
import { loadGame, startRun, ROOT } from "./lib/city-node.mjs";
const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d), flag = (k) => argv.includes(k);
// name, x, z, the way he looks, draws, thousands of triangles
const VIEWS = [
  ["A", 28, -700, 1, 0, 400, 1000, "the bank corner, east"],
  ["B", 28, -700, -1, 0, 400, 1000, "the bank corner, west"],
  ["C", 100, -820, 0, 1, 400, 1000, "the south side, north"],
  ["D", -60, -640, 0, -1, 400, 1000, "the beach road, south"],
  ["E", 252, -700, -1, 0, 400, 1000, "from the water, at the skyline"],
];
const G = loadGame({ device: "phone", root: arg("--root", ROOT), search: "seed=90210&mode=city&cfg_PAUSE_ON_HIDDEN=0&cfg_DRAW_PACK=1" }), C = G.CBZ, T = G.THREE, say = G.print;
await startRun(G);      // (three draws for real, into tools/lib/fake-gl.mjs: what lets go of its arrays once uploaded does so here too)
{ const R = C.renderer, draw = R.render; let k = 0; R.render = function () { if (k++ % 6 === 0) return draw.apply(this, arguments); }; }      // (one frame in six: enough for that, and a sixth of the time)
const P = C.player; let bad = 0;
async function stand(x, z, dx, dz) {
  const yaw = Math.atan2(-dx, -dz), hold = () => { if (C.cam) { C.cam.yaw = yaw; C.cam.pitch = -0.25; } };
  if (Math.hypot(P.pos.x - x, P.pos.z - z) > 1) { P.pos.x = x; P.pos.z = z; P.pos.y = (C.floorAt ? C.floorAt(x, z, 50) : 0) || 0; }
  for (let i = 0; i < 300; i += 15) { P.hp = 100; hold(); await G.play(15); }
  hold(); await G.play(1);
}
function sees() {
  const cam = C.camera; cam.updateMatrixWorld(true);
  const fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), D = C.drawPack, on = D && !flag("--off") && D.begin(cam), rows = [];
  C.scene.traverseVisible((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.layers.test(cam.layers) || !o.geometry || (o.isInstancedMesh && !o.count)) return;
    if (o.isInstancedMesh && o.instanceMatrix) o.instanceMatrix._cbzUploaded = true;      // (nothing is ever uploaded here, and instcull waits for that)
    if (o.frustumCulled !== false && !fr.intersectsObject(o)) return;
    const m = Array.isArray(o.material) ? o.material : [o.material]; if (m.every((q) => q && q.visible === false)) return;
    if (on && globalThis.__cbzPack(o, cam)) return;
    const g = o.geometry; let n = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0; if (g.drawRange && g.drawRange.count < n) n = g.drawRange.count;
    rows.push({ o, d: m.length > 1 && g.groups.length ? g.groups.length : 1, t: n / 3 * (o.isInstancedMesh ? o.count : 1) });
  });
  if (on) D.end(); return rows;
}
for (const [name, x, z, dx, dz, draws, kt, what] of VIEWS) {
  if (arg("--view", name) !== name) continue;
  await stand(x, z, dx, dz); for (let i = 0; i < 60; i++) sees();      // (two clusterings a frame: until they are all there)
  const rows = sees(), d = rows.reduce((a, r) => a + r.d, 0), t = rows.reduce((a, r) => a + r.t, 0) / 1000, over = d > draws || t > kt; if (over) bad++;
  say((over ? "FAIL  " : "ok    ") + name + "  " + d + " draws of " + draws + ", " + Math.round(t) + "k triangles of " + kt + "k   " + what);
  if (flag("--by") || over) { const M = new Map(); for (const r of rows) { const m = Array.isArray(r.o.material) ? r.o.material[0] : r.o.material, k = (r.o.isInstancedMesh ? "pool " : "") + (r.o.name || (m && m.name) || (m && m.type) || "?").replace(/[-:|]?-?\d[\d,.-]*$/, ""), e = M.get(k) || [0, 0]; e[0] += r.d; e[1] += r.t; M.set(k, e); } for (const [k, e] of [...M].sort((a, b) => b[1][1] - a[1][1]).slice(0, 12)) say("        " + String(Math.round(e[1] / 1000)).padStart(5) + "k in " + String(e[0]).padStart(3) + "  " + k); }
}
for (const e of [...new Set(G.errors.map((q) => q.split("\n")[0].slice(0, 180)))].slice(0, 5)) say("      error: " + e);
process.exit(bad ? 1 : 0);
