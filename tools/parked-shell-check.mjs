#!/usr/bin/env node
/* tools/parked-shell-check.mjs: A DOWNTOWN BUILDING THE BOOT PARKED, ON A PHONE.
   Three real shells (city/buildings.js) in an empty world, taken by the boot
   prune (core/slice.js), brought back by the streamer (core/citystream.js) and
   thinned by the phone's far-shell saving. No city is built: seconds, ~300 MB.
     1. parked: out of the scene, no collider left behind, merged and packed
     2. standing past 135 m: its hidden pieces are out (rows of numbers), four
        stand-in boxes are solid in their place, its walls are drawn
     3. walked up to: every collider and every piece it was built with is back
     4. sent away and brought back, thinned or whole: the same again, and never
        a stand-in box left in the broadphase
     nice -n 10 node tools/parked-shell-check.mjs                            */
import { loadGame, ROOT } from "./lib/city-node.mjs";
const at0 = process.argv.indexOf("--root");
const G = loadGame({ device: "phone", root: at0 > 0 ? process.argv[at0 + 1] : ROOT }), C = G.CBZ, T = G.THREE, say = G.print;
let bad = 0; const ok = (c, m) => { if (!c) bad++; say((c ? "ok    " : "FAIL  ") + m); };
C.game.mode = "city"; C.game.state = "playing"; C.game.elapsed = 10;
const root = new T.Group(); C.scene.add(root);
const A = { root, lots: [], roads: [], shopLots: [], center: { x: 0, z: 0 }, groundHeightAt: () => 0 };
C.city.arena = A;
const P = C.player; P.pos.set(0, 0, -3000); P.grounded = true; C.camera.position.set(0, 2, -3000);
C.streamBegin(0, -3000);
const c0 = C.colliders.length, p0 = (C.platforms || []).length, base = new Set(C.colliders);
const B = [[0, 0], [60, 0], [0, 60]].map(([x, z]) => C.cityMakeBuilding(root, x, z, 26, 26, 6, 0x8a8a80, 0, { facade: "office" }));
C.cityFlushPools();
const built = B.map((b) => ({ cols: new Set(C.colliders.filter((c) => (b.colliders || []).includes(c))), los: b.losMeshes.length }));
say("      built: " + B.length + " shells, " + (C.colliders.length - c0) + " colliders");
const stat = C.slicePrune(root, c0, p0);
const inScene = (o) => { for (let p = o; p; p = p.parent) if (p === C.scene) return true; return false; };
const meshes = () => { let n = 0; C.scene.traverse((o) => { if (o.isMesh) n++; }); return n; };
const alien = () => C.colliders.filter((c) => c._shellProxy).length;
ok(stat.shellsOut === 3 && B.every((b) => !inScene(b.group)), "the prune took all three, whole");
ok(C.colliders.every((c) => base.has(c)), "none of their colliders stayed behind");
{ let walls = 0; for (const j of C.streamJobs) if (j.bld) for (const it of j.objs) it.o.traverse((o) => { if (o.name === "batch-wall") walls++; }); ok(walls >= 3, "merged while they wait (" + walls + " merged walls)"); }

const ups = C.updaters.filter((u) => u.order === 37.95 || u.order === 0.05);
const at = async (x, z, n) => { P.pos.set(x, 0, z); C.camera.position.set(x, 2, z - 4); C.streamTick(true); for (let i = 0; i < n; i++) { G.clock.skew += 40; for (const u of ups) u.fn(0.05); await Promise.resolve(); } };
const drawn = (b) => (b.group.userData._batchWalls || []).filter((w) => w.parent && w.visible && !w.geometry._cbzNoDraw && inScene(w)).length;
const whole = (b, i) => { const live = new Set(C.colliders); let miss = 0; for (const c of built[i].cols) if (!live.has(c)) miss++; return miss; };
const pieces = (b) => b.losMeshes.filter((m) => !m._losBoxes).length;

await at(0, -220, 160);
const far = meshes();
ok(B.every((b) => inScene(b.group)), "at 207 m they stand");
ok(B.every((b) => drawn(b) > 0), "with their walls drawn (" + B.map(drawn).join(",") + " merged)");
ok(alien() === 12, "four stand-in boxes each are solid (" + alien() + " of 12)");
const near0 = built.map((q, i) => whole(B[i], i));
ok(near0.every((n, i) => n > built[i].cols.size * 0.5), "their own colliders wait (" + near0.join(",") + " out of " + built.map((q) => q.cols.size).join(",") + ")");
await at(0, -30, 200);
const near = meshes();
ok(B.every((b, i) => whole(b, i) === 0) && alien() === 0, "walked up to: every collider is back (missing " + B.map(whole).join(",") + "), no stand-in left (" + alien() + ")");
ok(B.every((b, i) => pieces(b) === built[i].los), "and every piece (" + B.map(pieces).join(",") + " of " + built.map((q) => q.los).join(",") + ")");
say("      meshes in the scene: " + near + " beside them, " + far + " from 207 m");
ok(far < near * 0.5, "from 207 m the scene holds under half the meshes");

for (const [how, x, z] of [["whole", 0, -30], ["thinned", 0, -220]]) {
  await at(x, z, 160);
  await at(0, -3000, 60);
  ok(B.every((b) => !inScene(b.group)) && alien() === 0 && C.colliders.every((c) => base.has(c)), "sent away " + how + ": gone, nothing solid left (" + (C.colliders.length - c0) + " colliders, " + alien() + " stand-ins)");
  await at(0, -220, 160);
  ok(B.every((b) => inScene(b.group) && drawn(b) > 0) && alien() === 12, "back at 207 m: standing, drawn, " + alien() + " stand-ins");
  await at(0, -30, 200);
  ok(B.every((b, i) => whole(b, i) === 0) && alien() === 0 && new Set(C.colliders).size === C.colliders.length, "beside them: whole, each collider once");
}
// a carve while it is away is not lost
await at(0, -3000, 40); C.cityShellWake(B[0]); await at(0, -220, 160);
ok(whole(B[0], 0) === 0, "woken while away: it stands whole at 207 m");
ok(!G.errors.length, G.errors.length + " script errors" + (G.errors[0] ? ": " + G.errors[0].slice(0, 200) : ""));
process.exit(bad ? 1 : 0);
