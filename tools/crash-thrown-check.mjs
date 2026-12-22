/* tools/crash-thrown-check.mjs — A PERSON THROWN OUT OF A CAR, on the bodies' own
   solver (city/ragdoll.js ragdollThrow, city/carstrike.js) in plain Node, the
   way vehicles.js throwOut does it: over the hood at nine tenths of the speed
   the car had, or out of the side of one that is rolling; the car, slower now,
   comes on behind. He must come to rest on the road, whole, and not in the car.
     node tools/crash-thrown-check.mjs */
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const v = loadVerbsVM({ mode: "city" }), { CBZ, THREE } = v; CBZ.scene = new THREE.Scene();
for (const f of ["src/city/ragdoll.js", "src/city/carstrike.js"]) vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), v.ctx, { filename: f });
v.updaters.sort((a, b) => a.order - b.order); CBZ.camera.position.set(0, 3, 8);
const dt = 1 / 60, H = 1.44, L = 4.69, W = 1.85;
function go(name, v0, after, how, dead, wall) {
  v.clearActors(); v.world(wall ? { colliders: [{ minX: -8, maxX: 8, minZ: L / 2 + 0.05, maxZ: L / 2 + 1, y0: 0, y1: 4 }] } : {});
  const a = v.actor({ x: 0, z: 0, yaw: 0, name: "rider" }); a.radius = 0.3; CBZ.scene.add(a.group); CBZ.cityPeds = [a]; if (a.char) a.char.sitting = true; for (let i = 0; i < 6; i++) v.frame(dt); if (a.char) a.char.sitting = false;
  const g = new THREE.Group(); CBZ.scene.add(g); const car = { pos: g.position, group: g, heading: 0, v: after, vx: 0, vz: after, mass: 1.15, _bk: "sedan", player: false, dims: { width: W, length: L, height: H, wheelbase: 2.875 } }; CBZ.cityCars = [car];
  const front = how === "front"; a.pos.set(front ? 0.36 : W / 2 + 0.55, front ? H * 0.68 : 0.5, front ? L * 0.24 : -0.1); a.group.position.copy(a.pos); a.dead = !!dead; a.inCar = false; a.ko = 3;
  const took = CBZ.ragdollThrow(a, { vx: front ? 0 : 2.8, vy: front ? 2.4 : 1.4, vz: v0 * 0.9 }, a.pos); let last = null, jump = 0, deep = 0, air = 0, up = -1;
  for (let i = 0; i < 60 * 9; i++) {
    car.vz = car.v = Math.max(0, car.v - 6 * dt); car.pos.z += car.vz * dt;
    v.frame(dt);
    const p = CBZ.ragdollPoints(a); if (!p) { if (up < 0) up = i * dt; continue; }
    const x = p[0], y = p[1], z = p[2]; if (last) jump = Math.max(jump, Math.hypot(x - last[0], y - last[1], z - last[2])); last = [x, y, z]; air = Math.max(air, y);
    if (i > 30) for (let k = 0; k < 13; k++) { const lx = Math.abs(p[k * 3]), lz = p[k * 3 + 2] - car.pos.z, ly = p[k * 3 + 1]; if (lx < W / 2 && Math.abs(lz) < L / 2 && ly < 0.7) deep = Math.max(deep, Math.min(W / 2 - lx, L / 2 - Math.abs(lz), 0.7 - ly)); }
  }
  const end = a.group.position, max = v0 * dt * 2 + 0.16;     // (his head, whipped round by what stops his feet, goes at up to twice his own speed)
  ok(took && jump < max, `${name}: taken, and no point of him jumps (${jump.toFixed(2)} m in a frame, ${max.toFixed(2)} allowed)`);
  ok(deep < 0.22, `${name}: never stuck in the car behind him (${(deep * 100).toFixed(0)} cm at most)`);
  ok(Math.abs(end.y) < 0.6 && (wall ? end.z < L / 2 + 0.6 : end.z > 1.5), `${name}: at rest on the road, ${end.z.toFixed(1)} m on (height ${end.y.toFixed(2)})`);
  if (!dead) ok(up > 0, `${name}: handed back to get up, after ${up.toFixed(1)} s`);
  CBZ.ragdollDrop(a); if (CBZ.bodyFall) CBZ.bodyFall.clear(a); CBZ.scene.remove(a.group); CBZ.scene.remove(g);
}
for (const s of [8, 15, 25]) { go(`${s} m/s over the hood, the car half as fast behind him`, s, s * 0.5, "front", s > 20); go(`${s} m/s over the hood into the wall it hit`, s, -0.5, "front", s > 20, true); }
go("10 m/s out of the side of a rolling car", 10, 6, "side", false);
console.log(fails ? `\n${fails} FAILED` : "\nall ok"); process.exit(fails ? 1 : 0);
