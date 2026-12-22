/* tools/traverse-turn-check.mjs — A MAN TURNS INTO THE WALL HE GOES OVER, in plain Node.
   The real rig and the real traversal (systems/physics.js), a waist-high wall come
   at straight, a little askew and from the side. He was put square to it in one
   frame (84 rad/s from the side); a fast human pivot is about 9.
     node tools/traverse-turn-check.mjs     exit 0 = ok */
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
const { CBZ, actor } = loadVerbsVM({ mode: "city" }), DT = 1 / 60;
CBZ.game.mode = "city"; CBZ.game.state = "playing";
const wall = { x0: -4, x1: 4, z0: 1.2, z1: 1.5, minX: -4, maxX: 4, minZ: 1.2, maxZ: 1.5, y0: 0, y1: 0.95, top: 0.95, h: 0.95 };
CBZ.colliders.push(wall); CBZ.queryCollidersNear = (x, z, r, out) => { out.length = 0; out.push(wall); return out; };
let bad = 0;
for (const [name, off] of [["straight on", 0], ["a little askew", 0.4], ["from the side", 1.4], ["from the other side", -1.4]]) {
  const a = actor({ build: "m", x: 0, z: 0.2, yaw: off, bot: true }); a.pos = a.group.position; a.radius = 0.38;
  const T = CBZ.characterTraversal, s = T.start(a, a.char, 0, 1, { speed: 4.5, cars: false });
  let fast = 0, was = a.group.rotation.y, n = 0, square = -1;
  while (s && a._traversal && n < 300) { CBZ.now += 1000 * DT; T.step(a, a.char, DT); fast = Math.max(fast, Math.abs(a.group.rotation.y - was) / DT); was = a.group.rotation.y; n++; if (square < 0 && Math.abs(was) < 0.05) square = n * DT; }
  const ok = !!s && fast < 14 && Math.abs(was) < 0.01 && a.group.position.z > 1.5 && square < 0.4;
  if (!ok) bad++;
  console.log((ok ? "ok   " : "FAIL ") + name.padEnd(20), s ? `${s.kind}: fastest turn ${fast.toFixed(1)} rad/s, square to it after ${square.toFixed(2)} s, over in ${(n * DT).toFixed(2)} s at z ${a.group.position.z.toFixed(2)}` : "no move");
}
console.log(bad ? "\n" + bad + " FAILED" : "\nall ok"); process.exit(bad ? 1 : 0);
