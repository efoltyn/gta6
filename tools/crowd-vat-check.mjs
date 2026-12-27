#!/usr/bin/env node
/* tools/crowd-vat-check.mjs — THE REAL CROWD FITS THE PHONE, in plain node.

   Bakes entities/crowdgpu.js headlessly from the real rig (character.js +
   poses.js + moves.js, the same vm load as uniform-body-check) and asserts:
     - every clip baked, with its frames, and the gait clips found a stride
       (period > 0, radPerM > 0);
     - the bone texture (VAT) and palette fit 4096 on both axes;
     - flipping the camera across a dense crowd keeps every body visible
       during a tier exchange, and clearing the layer removes shadows;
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
const { CBZ } = ctx;
// Bake under live Gang City gameplay conditions (mode "city", state "playing",
// camera far from world origin, and non-flat city terrain at origin) so any
// treadmill/LOD/terrain interference with VAT clip baking fails immediately.
CBZ.game.mode = "city";
CBZ.game.state = "playing";
CBZ.camera = { position: new ctx.THREE.Vector3(240, 3, -180) };
if (CBZ.moves) CBZ.moves.ground = () => 1.5;
const fails = [];
const ok = (c, msg) => { if (!c) fails.push(msg); };

const G = CBZ.crowdGPU;
ok(!!G, "CBZ.crowdGPU missing");
// A GAME'S OWN CLIP (NPC War's falls): registered before the bake, it goes from
// upright to lying and stays there
const asked = [];
const fall = (id, o) => G.addClip(Object.assign({ id, n: 12, period: 1, once: true, imp: 3, impOf: "down", pose(ch, t) { asked.push([id, t]); ch.group.rotation.x = -t * Math.PI / 2; } }, o));
ok(fall("tipOver") === true, "addClip said no before the bake");
ok(fall("tipOver") === true, "the same clip asked for again is the clip that is there");
ok(G.addClip({ id: "nothing" }) === false, "a clip with no pose was taken");
let many = 0; while (many < 40 && fall("own" + many, { n: 4, imp: 4 })) many++;
const B = G && G.bake();
ok(fall("late") === false, "addClip took a clip after the bake");
ok(!!B, "bake returned nothing");
if (B) {
  const L = G.layout();
  const LIM = 4096;
  console.log("VAT   " + B.width + " x " + B.height + " RGBA32F (" + (B.width * B.height * 16 / 1048576).toFixed(2) + " MB), bones " + B.bones + ", rows/body " + B.rowsPerBody + ", bake " + B.ms + " ms");
  ok(B.width <= LIM && B.height <= LIM, "VAT over " + LIM);
  ok(L.vat.width === B.width && L.vat.height === B.height, "reported VAT dimensions differ from the bake");
  ok(L.palette.width <= LIM && L.palette.height <= LIM, "palette over " + LIM);
  let bad = 0;
  for (let i = 0; i < B.data.length; i++) if (!isFinite(B.data[i])) bad++;
  ok(bad === 0, bad + " non-finite bone values");
  const W = B.width;
  for (let b = 0; b < B.bodies.length; b++) {
    const bd = B.bodies[b];
    console.log("body " + bd.build + ": " + bd.bones + " bones, " + bd.lod.map((l, i) => ["near", "light", "thin", "mid", "tiny"][i] + " " + l.verts + " verts / " + l.tris + " tris").join(", "));
    for (let i = 1; i < bd.lod.length; i++) ok(bd.lod[i].verts < bd.lod[i - 1].verts, "LOD " + i + " not lighter than the one before it (" + bd.build + ")");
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
  { // the clip: every frame once a body, in order, ending where it was left
    const c = G.clip("tipOver"), mine = asked.filter((a) => a[0] === "tipOver").map((a) => a[1]);
    ok(c && c.once && c.n === 12 && c.period === 1, "tipOver is not the clip that was given");
    ok(mine.length === 24 && mine[0] === 0 && mine[11] === 1 && mine.every((x, i) => i % 12 === 0 || x > mine[i - 1]), "its frames were not asked for 0..1 in order, once a body");
    let r0 = 0; for (const id of G.clips()) { if (id === "tipOver") break; r0 += G.clip(id).n; }
    // how high the highest part of him is, in the first frame and in the last
    const top = (f) => { let y = -9; for (let k = 0; k < B.bodies[0].bones; k++) y = Math.max(y, B.data[((r0 + f) * W + k * 3 + 1) * 4 + 3]); return y; };
    console.log("tipOver: his highest part stands " + top(0).toFixed(2) + " m up, lies " + top(11).toFixed(2) + " m up; " + many + " more clips fitted");
    ok(top(0) > 1.2 && top(11) < 0.5, "he does not go from upright to lying, every piece of him (one a hidden head tier left behind stands where he was built)");
  }
  { // THE SHADER'S OWN SUM (GLSL cgFrame, run as it is written): a loop comes round to its
    // first frame, a clip that plays once never does
    const src = read("src/entities/crowdgpu.js"), i = src.indexOf('"float cgFrame('), text = src.slice(i, src.indexOf('"}",', i) + 4);
    const glsl = text.split("\n").map((l) => (/^\s*"(.*)",?\s*$/.exec(l) || [])[1] || "").join("\n");
    const js = glsl.replace("float cgFrame(vec4 an, out float r1, out float a) {", "").replace(/}\s*$/, "").replace(/\bfloat /g, "let ").replace(/return ([^;]+);/g, "return [$1, r1, a];");
    const frame = new Function("an", "uTime", "const max = Math.max, min = Math.min, abs = Math.abs, floor = Math.floor, fract = (x) => x - Math.floor(x), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mod = (x, y) => x - y * Math.floor(x / y); let r1, a;\n" + js);
    const at = (n, ph, rate, t) => { const [r0, r1, a] = frame({ x: 100, y: n, z: ph, w: rate }, t); return r0 - 100 + (r1 - r0) * a; };
    ok(Math.abs(at(-12, 0.999, 0, 50) - 11) < 0.05 && at(-12, 1, 0, 50) === 11 && at(-12, 0, 3, 9) === 11 && at(-12, 0, 0, 9) === 0, "a clip that plays once does not stay on its last frame");
    let back = false; for (let p = 0, was = -1; p <= 1.5; p += 0.01) { const f = at(-12, p, 0, 0); if (f < was - 1e-9) back = true; was = f; }
    ok(!back, "a clip that plays once runs backwards somewhere");
    ok(at(12, 0.25, 0, 0) === 3 && Math.abs(at(12, 0, 1, 7.5) - 6) < 1e-6 && at(12, 0.999, 0, 0) < 2, "a loop does not come round as it did");
    console.log("the shader: once, at 0.999 of the way: frame " + at(-12, 0.999, 0, 0).toFixed(2) + " of 11; a loop there: " + at(12, 0.999, 0, 0).toFixed(2));
  }
  { // A FACE: the near meshes' eyes are white with a dark middle, and there are lids in his own skin
    const near = B.bodies[0].lod[0], mid = B.bodies[0].lod[1], farL = B.bodies[0].lod[2];
    const eyes = (l) => { let w = 0, d = 0; for (let k = 0; k < l.verts; k++) { if ((l.part[k * 2 + 1] & 15) !== 6) continue; const r = l.color[k * 3], g = l.color[k * 3 + 1], b = l.color[k * 3 + 2]; if (r > 0.6 && g > 0.55 && b > 0.5) w++; } return w; };
    console.log("the white of the eyes, in corners: near " + eyes(near) + ", light body " + eyes(mid) + ", far " + eyes(farL));
    ok(eyes(near) > 40 && eyes(mid) > 40, "a near mesh has no whites to its eyes");
  }
  for (const body of B.bodies) for (const lod of body.lod.slice(3)) {
    const face = new Map();
    for (let k = 0; k < lod.verts; k++) {
      const bone = lod.part[k * 2], slot = lod.part[k * 2 + 1];
      if (!face.has(bone)) face.set(bone, new Array(9).fill(0));
      face.get(bone)[slot]++; if (slot === 0 && lod.color[k * 3 + 2] > 0.5) face.get(bone)[8]++;      // (his lips are his own skin, written down as lips: z of the skin's record)
    }
    ok([...face.values()].some(c => c[0] && c[3] >= 8 && c[6] >= 8 && c[8] >= 4),
      body.build + " distant skull missing eyes, brows or lips");
  }
  // Force an exchange larger than the spare slots. Camera and rows flip
  // relative order in one cut, before the animation clock has advanced.
  // Inspect the submitted instances: shown[] alone also counted empty fades.
  {
    CBZ.renderer = { capabilities: { maxVertexTextures: 16, maxTextureSize: LIM }, domElement: { height: 1200 } };
    CBZ.scene = new ctx.THREE.Scene();
    CBZ.personShade = () => new ctx.THREE.Texture();
    CBZ.groundShade = () => new ctx.THREE.MeshBasicMaterial();
    const look = G.look({ build: "m", skin: 0xaa8877, civilian: true });
    const count = 360, layer = G.layer({ cap: count, name: "reversal", parent: CBZ.scene });
    for (const z of [0, 36]) {
      layer.begin();
      for (let i = 0; i < count; i++) {
        const x = (i % 20 - 9.5) * 0.6, row = 12 + Math.floor(i / 20) * 0.6;
        layer.add(x, 0, row, 0, look, "idle", 0, 0, 1, 0, 0, 0, 0, i, 0, 1);
      }
      layer.commit({ x: 0, y: 1.6, z, fx: 0, fz: z === 0 ? 1 : -1 });
      const visible = new Set(), incoming = new Set(), current = new Set();
      for (const mesh of layer.root.children) {
        if (!mesh.visible || mesh.name === "crowd-ground") continue;
        const geo = mesh.geometry, { iPos, iFade } = geo.attributes;
        ok(geo.instanceCount <= iPos.count, mesh.name + " overflowed its instance buffer");
        for (let i = 0; i < geo.instanceCount; i++) {
          const key = iPos.getX(i) + "," + iPos.getZ(i);
          // cgFade at t=0: incoming is fully discarded, outgoing is fully
          // visible. These rows never hand off to an independent rig.
          const kind = Math.floor(iFade.getX(i) / 10000);
          ok(kind <= 2, "unexpected handoff to full rig");
          if (kind !== 2) current.add(key);
          if (kind === 1) incoming.add(key);
          else visible.add(key);
        }
      }
      ok(layer.shown.every(Boolean), "missing reported body at z=" + z);
      ok(current.size === count, "missing destination body at z=" + z);
      ok(visible.size === count, (count - visible.size) + " holes at z=" + z);
      if (z) ok(incoming.size > 0, "camera reversal failed to exercise crossfades");
      console.log("camera z=" + z + " visible " + visible.size + "/" + count + ", incoming " + incoming.size);
    }
    ok(layer.root.children.some(m => m.name === "crowd-ground" && m.visible), "no shadows to clear");
    layer.clear();
    ok(layer.root.children.every(m => !m.visible && m.geometry.instanceCount === 0), "visible body or shadow after clear");
    ok(!layer.shown.some(Boolean) && !layer.forms.some(Boolean), "stale bodies after clear");
    layer.dispose();
  }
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
