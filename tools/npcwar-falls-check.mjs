/* tools/npcwar-falls-check.mjs — THE CROWD'S THREE FALLS, BAKED, in plain Node.
   Takes the falls as src/battle/massdraw.js registers them (CBZ.crowdGPU.addClip),
   bakes the crowd from the real rig and measures every frame: he starts on his
   feet (or his knee), ends lying, stays out of the ground, never jumps, and the
   clip holds its last frame.
     node tools/npcwar-falls-check.mjs     exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const FILES = ["src/vendor/three.r187.js", "src/config.js", "src/core/matrixskip.js", "src/world/materials.js", "src/systems/fphands.js",
  "src/entities/tattoo.js", "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/headwear.js", "src/entities/heritage.js",
  "src/entities/moves.js", "src/entities/gait.js", "src/entities/poses.js", "src/entities/soldier.js", "src/entities/moves_posture.js", "src/entities/eyewear.js", "src/warlord/camo.js", "src/systems/armour.js", "src/entities/combatkit.js", "src/entities/crowdgpu.js"];
const ctx = vm.createContext({ console, Math, setTimeout, clearTimeout, performance });
ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument();
ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
ctx.CBZ = { CONFIG: {}, game: { mode: "city" }, npcs: [], onUpdate() {}, onAlways() {}, onReset() {}, onModeEnter() {} };
ctx.CBZ.tattoo = { lazy: false };
for (const f of FILES) vm.runInContext(read(f), ctx, { filename: f });
for (const f of ["src/entities/meleeposes.js"]) { try { vm.runInContext(read(f), ctx, { filename: f }); } catch (e) { console.log("  note: " + f + " " + e.message); } }
const { CBZ } = ctx, THREE = ctx.THREE;

/* the three falls exactly as src/battle/massdraw.js registers them */
const src = read("src/battle/massdraw.js"), i0 = src.indexOf("  const FALLS = ["), i1 = src.indexOf("  /* THE KIT ON THE BAKE RIG");
CBZ.camera = { position: { x: 240, y: 3, z: -180 } };
const G = CBZ.crowdGPU, fails = [], D = {};
if (!G || !G.addClip) { console.log("npcwar-falls: this tree's crowd takes no clips (CBZ.crowdGPU.addClip); nothing to check"); process.exit(0); }
new Function("CBZ", "D", "THREE", src.slice(i0, i1))(CBZ, D, THREE);
if (D.addFalls() !== true) fails.push("addFalls was refused");
const B = G.bake();
if (!B) { console.log("no bake", G.audit().why); process.exit(1); }
if (G.audit().why) fails.push("bake says: " + G.audit().why);
const W = B.width, rows = B.rowsPerBody, ROW0 = {};
{ let r = 0; for (const id of G.clips()) { ROW0[id] = r; r += G.clip(id).n; } if (r !== rows) fails.push("the rows do not add up (" + r + " of " + rows + ")"); }      // (rows run in clip order: crowdgpu.js)
for (let b = 0; b < B.bodies.length; b++) for (const id of ["fallBack", "fallFace", "fallKneel"]) {
  const c = G.clip(id), L = B.bodies[b].lod[B.bodies[b].lod.length - 1], P = L.position, Q = L.part; if (!c) { fails.push(id + " is missing"); continue; }
  const F = [];
  for (let k = 0; k < c.n; k++) {
    const row = b * rows + ROW0[id] + k; let lo = 9, hi = -9, sx = 0, sz = 0, sy = 0, n = 0;
    for (let i = 0; i < P.length / 3; i += 2) { const o = (row * W + Q[i * 2] * 3) * 4, d = B.data, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const X = d[o] * x + d[o + 1] * y + d[o + 2] * z + d[o + 3], Y = d[o + 4] * x + d[o + 5] * y + d[o + 6] * z + d[o + 7], Z = d[o + 8] * x + d[o + 9] * y + d[o + 10] * z + d[o + 11];
      if (Y < lo) lo = Y; if (Y > hi) hi = Y; sx += X; sy += Y; sz += Z; n++; }
    F.push({ lo, hi, x: sx / n, y: sy / n, z: sz / n });
  }
  let jump = 0; for (let k = 1; k < F.length; k++) jump = Math.max(jump, Math.hypot(F[k].x - F[k - 1].x, F[k].y - F[k - 1].y, F[k].z - F[k - 1].z));
  const a = F[0], z = F[F.length - 1], low = Math.min(...F.map((f) => f.lo)), ft = c.period / (c.n - 1);
  console.log(`${B.bodies[b].build} ${id.padEnd(10)} ${c.n} frames, once ${!!c.once} | top of him ${(a.hi * 100).toFixed(0)} -> ${(z.hi * 100).toFixed(0)} cm, lowest ${(low * 100).toFixed(0)} cm, last ${(z.lo * 100).toFixed(0)} cm, biggest move in a frame ${(jump * 100).toFixed(0)} cm (${(jump / ft).toFixed(1)} m/s)`);
  if (!c.once) fails.push(id + " does not hold its last frame");
  if (!(a.hi >= (id === "fallKneel" ? 1.0 : 1.5))) fails.push(id + " does not start up");
  if (!(z.hi <= 0.62)) fails.push(id + " does not end lying down");
  if (!(low >= -0.12)) fails.push(id + " goes " + (-low * 100).toFixed(0) + " cm into the ground");
  if (!(jump / ft <= 6)) fails.push(id + " jumps");
}
console.log(fails.length ? "npcwar-falls: FAIL " + [...new Set(fails)].join("; ") : "npcwar-falls: ok"); process.exit(fails.length ? 1 : 0);
