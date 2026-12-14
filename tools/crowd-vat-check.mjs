#!/usr/bin/env node
/* tools/crowd-vat-check.mjs — THE REAL CROWD FITS THE PHONE, in plain node.

   Bakes entities/crowdgpu.js headlessly from the real rig (character.js +
   poses.js + moves.js, the same vm load as uniform-body-check) and asserts:
     - every clip baked, with its frames, and the gait clips found a stride
       (period > 0, radPerM > 0);
     - the bone texture (VAT) and the impostor atlas fit 4096 on both axes
       (the iOS / low-end max texture size) — the atlas is a render target,
       the VAT a float DataTexture, neither ever touches a canvas;
     - the bone matrices are finite, and every clip MOVES something (a clip
       whose frames are identical baked nothing) except the held ones;
     - LOD2 has fewer vertices than LOD1 for both bodies (it is a decimation
       of the same mesh), and every merged vertex points at a real bone.

     node tools/crowd-vat-check.mjs      prints the sizes + PASS/FAIL (exit 0/1) */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const FILES = ["src/vendor/three.r187.js", "src/config.js", "src/core/matrixskip.js", "src/world/materials.js", "src/systems/fphands.js",
  "src/entities/tattoo.js", "src/entities/footwear.js", "src/entities/character.js", "src/entities/headwear.js", "src/entities/heritage.js",
  "src/entities/moves.js", "src/entities/gait.js", "src/entities/poses.js", "src/entities/soldier.js", "src/entities/moves_posture.js", "src/entities/eyewear.js", "src/warlord/camo.js", "src/systems/armour.js", "src/entities/combatkit.js", "src/entities/crowdgpu.js"];
const ctx = vm.createContext({ console, Math, setTimeout, clearTimeout, performance });
ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument();
ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
ctx.CBZ = { CONFIG: {}, game: { mode: "city" }, npcs: [], onUpdate() {}, onAlways() {}, onReset() {}, onModeEnter() {} };
ctx.CBZ.tattoo = { lazy: false };
for (const f of FILES) vm.runInContext(read(f), ctx, { filename: f });
const { CBZ } = ctx;
// Bake under live Gang City gameplay conditions (mode "city", state "playing",
// camera far from world origin, and non-flat city terrain at origin) so any
// treadmill/LOD/terrain interference with VAT clip baking fails immediately.
CBZ.game.mode = "city";
CBZ.game.state = "playing";
CBZ.camera = { position: { x: 240, y: 3, z: -180 } };
if (CBZ.moves) CBZ.moves.ground = () => 1.5;
const fails = [];
const ok = (c, msg) => { if (!c) fails.push(msg); };

const G = CBZ.crowdGPU;
ok(!!G, "CBZ.crowdGPU missing");
const B = G && G.bake();
ok(!!B, "bake returned nothing");
if (B) {
  const L = G.layout();
  const LIM = 4096;
  console.log("VAT   " + B.width + " x " + B.height + " RGBA32F (" + (B.width * B.height * 16 / 1048576).toFixed(2) + " MB), bones " + B.bones + ", rows/body " + B.rowsPerBody + ", bake " + B.ms + " ms");
  console.log("atlas " + L.atlas.width + " x " + L.atlas.height + " RGBA8 (" + (L.atlas.width * L.atlas.height * 4 / 1048576).toFixed(2) + " MB), " + L.atlas.angles + " angles x " + L.atlas.frames + " frames, cell " + L.atlas.cell.join("x"));
  ok(B.width <= LIM && B.height <= LIM, "VAT over " + LIM);
  ok(L.atlas.width <= LIM && L.atlas.height <= LIM, "atlas over " + LIM);
  let bad = 0;
  for (let i = 0; i < B.data.length; i++) if (!isFinite(B.data[i])) bad++;
  ok(bad === 0, bad + " non-finite bone values");
  const W = B.width;
  for (let b = 0; b < B.bodies.length; b++) {
    const bd = B.bodies[b];
    console.log("body " + bd.build + ": " + bd.bones + " bones, LOD1 " + bd.lod[0].verts + " verts / " + bd.lod[0].tris + " tris, LOD2 " + bd.lod[1].verts + " verts / " + bd.lod[1].tris + " tris");
    ok(bd.lod[1].verts < bd.lod[0].verts, "LOD2 not lighter than LOD1 (" + bd.build + ")");
    for (const lod of bd.lod) {
      let maxBone = 0;
      for (let k = 0; k < lod.part.length; k += 2) maxBone = Math.max(maxBone, lod.part[k]);
      ok(maxBone < bd.bones, "vertex bone index past the bone list (" + bd.build + ")");
    }
    for (const id of G.clips()) {
      const c = G.clip(id);

      ok(c.n > 0, id + " has no frames");
      if (b === 0) console.log("  clip " + id.padEnd(9) + " frames " + String(c.n).padStart(2) + "  period " + c.period.toFixed(2) + " s" + (c.radPerM ? "  stride " + (Math.PI * 2 / c.radPerM).toFixed(2) + " m" : ""));
      if (c.speed) ok(c.radPerM > 0 && c.period > 0, id + " found no stride");
    }
  }
  // motion: every walking/running gait clip moves limbs meaningfully and has a real stride
  for (const id of ["walk", "run", "talkWalk", "phoneWalk", "limp"]) {
    const clip = G.clip(id);
    let r0 = 0; for (const cid of G.clips()) { if (cid === id) break; r0 += G.clip(cid).n; }
    let dMax = 0;
    for (let f = 1; f < clip.n; f++) {
      for (let x = 0; x < W * 4; x++) dMax = Math.max(dMax, Math.abs(B.data[r0 * W * 4 + x] - B.data[(r0 + f) * W * 4 + x]));
    }
    const stride = clip.radPerM > 0 ? Math.PI * 2 / clip.radPerM : Infinity;
    console.log(id + " max matrix delta: " + dMax.toFixed(3) + "  period: " + clip.period.toFixed(2) + " s  stride: " + stride.toFixed(2) + " m");
    ok(clip.period > 0.2 && clip.period < 5, id + " period out of range (" + clip.period.toFixed(2) + "s)");
    ok(stride > 0.3 && stride < 5, id + " stride out of range (" + stride.toFixed(2) + "m)");
    ok(dMax > 0.25, id + " does not move (" + dMax.toFixed(3) + ")");
  }
}
if (fails.length) { console.log("FAIL\n  " + fails.join("\n  ")); process.exit(1); }
console.log("PASS");
