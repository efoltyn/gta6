/* WHAT A THROWN BODY MEETS (city/ragdoll.js, the real solver in plain node).
     ground   a landing is reported to systems/trauma.js once, at the speed of it
     wall     so is a wall, as a wall, square to its face
     street   a man shot in the street is not (he has his wound already)
     water    a living man in deep water is handed to the swimmer in a moment,
              not held on the floor of it until the solver's clock runs out
   node tools/thrown-meets-check.mjs */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
const v = loadVerbsVM({ mode: "survival" }), { CBZ, THREE } = v;
CBZ.CONFIG.RAGDOLL_ANY_MODE = true;
vm.runInContext(readFileSync(new URL("../src/city/ragdoll.js", import.meta.url), "utf8"), v.ctx, { filename: "src/city/ragdoll.js" });
let fails = 0;
const ok = (c, t) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + t); };
let hits = [];
// the real slam keeps its choice of height in the options it is handed
CBZ.trauma = { slam: (a, speed, o) => { if (o.y == null) o.y = o.wall ? 1.15 : 0.45; hits.push({ a, speed, wall: !!o.wall, y: o.y, x: o.dir.x, z: o.dir.z }); return 0; } };
const world = new THREE.Scene();
function one(w, dead, go, secs) {
  v.clearActors(); v.world(w || {}); hits = [];
  const a = v.actor({ x: 0, z: 0, yaw: 0, bot: true, build: "m" });
  for (let i = 0; i < 6; i++) v.frame(1 / 60);
  world.add(a.group); a.dead = dead; hits = [];
  go(a);
  let out = -1;
  for (let i = 0; i < secs * 60; i++) { CBZ.ragdollStep(1 / 60); if (out < 0 && a._ragSlot == null) { out = (i + 1) / 60; if (!dead) break; } }
  const r = { a, out, hits: hits.slice(), y: a.group.position.y };
  CBZ.ragdollDrop(a); if (CBZ.bodyFall) CBZ.bodyFall.clear(a); world.remove(a.group);
  return r;
}
{
  const r = one({}, false, (a) => CBZ.ragdollThrow(a, { vx: 0, vy: 6, vz: 8 }), 4), g = r.hits.filter((h) => !h.wall);
  ok(g.length === 1 && g[0].speed > 4 && g[0].speed < 14, `a landing is one injury at its speed (${g.map((h) => h.speed.toFixed(1)).join(", ") || "none"} m/s)`);
}
{
  const wall = { minX: -6, maxX: 6, minZ: 1.6, maxZ: 2.0, y0: 0, y1: 4 };
  const r = one({ colliders: [wall] }, false, (a) => CBZ.ragdollThrow(a, { vx: 0, vy: 3, vz: 10 }), 3);
  const w = r.hits.filter((h) => h.wall), g = r.hits.filter((h) => !h.wall);
  ok(w.length > 0 && w[0].speed > 3, `a wall is reported as a wall (${w.map((h) => h.speed.toFixed(1)).join(", ") || "none"} m/s)`);
  ok(w.length > 0 && w[0].z < -0.9, `..square to its face (${w[0] ? w[0].x.toFixed(2) + ", " + w[0].z.toFixed(2) : "-"})`);
  ok(g.every((h) => h.y === 0.45), `..and the landing after it is still low on him (${g.map((h) => h.y).join(", ") || "no landing"})`);
}
{
  const r = one({}, true, (a) => CBZ.cityRagdoll(a, { x: 0, y: 1.1, z: -0.1 }, { x: 0, y: 0, z: 1 }, 28), 3);
  ok(r.hits.length === 0, `a man killed in the street is not wounded again by the street (${r.hits.length})`);
}
{
  const was = CBZ.waterSubmergence, wasB = CBZ.CONFIG.BUOYANCY;
  CBZ.waterSubmergence = (x, y) => 3 - y; CBZ.CONFIG.BUOYANCY = true;       // three metres of it over the bed
  const r = one({}, false, (a) => { a.group.position.y = 1; CBZ.ragdollThrow(a, { vx: 0, vy: 1, vz: 4 }); }, 8);
  ok(r.out > 0 && r.out < 1.5, `a living man in deep water is given to the swimmer (${r.out > 0 ? r.out.toFixed(2) + " s" : "never"})`);
  const ph = r.a._phys;
  ok(!ph || (!ph.air && !(ph.down > 0)), "..and not knocked down on the bed");
  CBZ.waterSubmergence = was; CBZ.CONFIG.BUOYANCY = wasB;
}
console.log(fails ? `\n${fails} FAILED` : "\nall ok");
process.exit(fails ? 1 : 0);
