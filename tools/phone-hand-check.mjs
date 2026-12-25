#!/usr/bin/env node
/* tools/phone-hand-check.mjs: NOTHING OF THE HAND IS IN FRONT OF THE SCREEN.

   A photograph from a phone (2026-12-22): the handset up in first person, and
   four fingertips through the glass, over the text. Plain node, no browser: the
   real hand (systems/fphands.js), the real handset and its hold (city/phone.js),
   on a phone held upright, a phone on its side, a tablet and two desktops, for
   every size of hand the game draws. The hand is put exactly as fpsmode.js puts
   it, and then, corner by corner and along every edge of its skin:
     glass    nothing of it in front of the screen's plane inside the screen
     fingers  all four, whole, behind the case
     thumb    comes round the right edge to the front, its end on the rim,
              never seen across the glass from the eye
     touch    the palm and the fingers lie on the back (within 6 mm)
     node tools/phone-hand-check.mjs [--png dir] [--src tree]   exit 0 = ok */
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";
import { writePNG } from "./lib/soft-render.mjs";

const SRC = process.argv.includes("--src") ? path.resolve(process.argv[process.argv.indexOf("--src") + 1]) + "/" : null;      // another tree's game under this check
const ROOT = SRC ? new URL("file://" + SRC) : new URL("../", import.meta.url), read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const PNG = process.argv.includes("--png") ? process.argv[process.argv.indexOf("--png") + 1] : null; if (PNG) mkdirSync(PNG, { recursive: true });
const ctx = vm.createContext({ console, Math, performance, setTimeout, clearTimeout });
const pen = () => new Proxy({ font: "10px sans-serif" }, { get: (t, k) => (k in t ? t[k] : k === "measureText" ? (s) => ({ width: String(s).length * 6 }) : /Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });      // (what is on the screen is no matter here)
ctx.window = ctx; ctx.self = ctx; ctx.document = Object.assign(fakeDocument(), { createElement: () => ({ width: 0, height: 0, style: {}, getContext: pen }) }); ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0; ctx.innerWidth = 1280; ctx.innerHeight = 800; ctx.Image = class {};
const ticks = [];                                              // phone.js's own frame: it lays the handset before the eye
ctx.CBZ = { CONFIG: {}, game: { mode: "city", state: "playing" }, player: { dead: false }, onUpdate(o, f) { ticks.push(f); }, onAlways(o, f) { ticks.push(f); }, onReset() {}, onModeEnter() {}, keys: {} };
for (const f of ["src/vendor/three.r187.js", "src/systems/fphands.js"]) vm.runInContext(read(f), ctx, { filename: f });
const { CBZ, THREE: T } = ctx;
CBZ.camera = new T.PerspectiveCamera(62, 1.6, 0.05, 100); CBZ.scene = new T.Scene(); CBZ.scene.add(CBZ.camera);
vm.runInContext(read("src/city/phone.js"), ctx, { filename: "src/city/phone.js" });
let fails = 0, n = 0; const ok = (c, m) => { n++; if (!c) { fails++; console.log("FAIL " + m); } };
ok(CBZ.phoneOpen("home") || CBZ.phoneIsOpen(), "the phone comes out");

const HAND_K = +(/const HAND_K = ([\d.]+)/.exec(read("src/systems/fpsmode.js")) || [])[1];
ok(HAND_K > 1, "fpsmode.js's hand scale", String(HAND_K));
const VMS = [["at rest", [0.12, -0.30, -0.66], [0, 0, 0]], ["swaying", [0.09, -0.27, -0.63], [0.05, -0.08, 0.03]]];
const SCREENS = [["a phone upright", 60.7, 0.462], ["a phone on its side", 62, 2.16], ["a tablet", 62, 0.75], ["a laptop", 62, 1.6], ["a wide desktop", 75, 2.37]];
const HANDS = []; for (let k = 0.80; k < 1.151; k += 0.05) HANDS.push(+k.toFixed(2));
const vma = new T.Group(), hand = new T.Mesh(new T.BufferGeometry(), new T.MeshLambertMaterial({ color: 0xe0b48c })); hand.userData.side = 1; CBZ.camera.add(vma); vma.add(hand);
let worstTouch = 0, worstFront = 1, shots = [];
for (const [scr, fov, aspect] of SCREENS) for (const k of HANDS) for (const [how, pos, rot] of VMS) {
  const tag = scr + ", hand " + k + ", " + how;
  const wide = /its side/.test(scr); CBZ.touchMode = wide; ctx.innerHeight = wide ? 390 : 844; if (ctx.window) ctx.window.innerHeight = ctx.innerHeight;
  CBZ.camera.fov = fov; CBZ.camera.aspect = aspect; CBZ.camera.updateProjectionMatrix();
  vma.position.set(...pos); vma.rotation.set(...rot); hand.scale.setScalar(HAND_K * k);
  const F = { x: 0, y: 0, z: 0 }; if (!CBZ.phoneFpHold(vma, F, hand)) { ok(false, tag + ": held"); continue; }
  CBZ.fpHands.setPose(hand, F.curl); hand.position.set(F.x, F.y, F.z); ok(F.handW === 1 && F.handQ, tag + ": its frame"); hand.quaternion.copy(F.handQ);
  // the handset as phone.js lays it before the eye
  for (const f of ticks) { try { f(1 / 60); } catch (e) { /* a part of the page that is not here */ } }
  let view = null; CBZ.camera.traverse((o) => { if (o.name === "phone_view") view = o; });
  CBZ.scene.updateMatrixWorld(true);
  const glass = view.userData.glass, g0 = glass.geometry.parameters, G = wide ? { width: g0.height, height: g0.width } : g0, B = view.userData.body.geometry.parameters, to = new T.Matrix4().copy(view.matrixWorld).invert().multiply(hand.matrixWorld);
  const eye = new T.Vector3().applyMatrix4(new T.Matrix4().copy(view.matrixWorld).invert());                        // (the camera is at the origin)
  const p = hand.geometry.attributes.position, V = []; for (let i = 0; i < p.count; i++) V.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(to));
  const zG = glass.position.z, x0 = -G.width / 2, x1 = G.width / 2, y0 = glass.position.y - G.height / 2, y1 = glass.position.y + G.height / 2, zB = -B.depth / 2;
  const snap = () => { const h = hand.clone(); hand.getWorldPosition(h.position); hand.getWorldQuaternion(h.quaternion); hand.getWorldScale(h.scale); shots.push([scr, k, view.clone(), h, fov, aspect]); };
  if (k === 1 && how === "at rest") ok(CBZ.phoneAudit().wide === wide, tag + ": it is turned when the phone is");
  let over = 0, seen = 0, front = -1, tipX = 9;
  const test = (q) => {
    if (q.z > zG && q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1) over++;
    if (q.z > zB) { const t = (eye.z - zG) / (eye.z - q.z), x = eye.x + (q.x - eye.x) * t, y = eye.y + (q.y - eye.y) * t; if (q.z > zG && x > x0 && x < x1 && y > y0 && y < y1) seen++; }
  };
  for (let t = 0; t + 2 < V.length; t += 3) for (const [a, b] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) for (const f of [0, 0.34, 0.67]) test(new T.Vector3().lerpVectors(V[a], V[b], f));
  for (const q of V) { front = Math.max(front, q.z); if (q.z > zG) tipX = Math.min(tipX, q.x); }
  ok(over === 0, tag + ": in front of the screen, " + over + " points"); ok(seen === 0, tag + ": across the screen from the eye, " + seen + " points");
  // (a phone on its side stands nearer: the smallest hands hold it from behind, the thumb does not come round)
  ok(wide && k < 0.9 && tipX === 9 || front > zG && tipX > x1 && tipX < B.width / 2 + 0.004, tag + ": the thumb holds the rim (" + (tipX * 1000).toFixed(1) + " mm, screen to " + (x1 * 1000).toFixed(1) + ", case to " + (B.width * 500).toFixed(1) + ")");
  // the fingers and the palm: behind, and on it
  const J = typeof F.curl === "string" ? null : F.curl.joints.fingers, r = [0.0094, 0.0098, 0.0091, 0.0080]; let near = -9, thru = 0;
  if (!J) { ok(false, tag + ": a table pose, not laid on this phone"); if (PNG && how === "at rest" && k === 1 && /upright|laptop/.test(scr)) snap(); continue; }
  J.forEach((c, i) => c.forEach((q, j) => { const w = new T.Vector3(...q).applyMatrix4(to), face = w.z + r[i] * (j === 3 ? 0.76 : 1) * hand.scale.x / view.scale.x; near = Math.max(near, face); if (face > zB + 0.0006) thru++; }));
  ok(thru === 0, tag + ": a finger goes into the case"); const gap = (zB - near) * view.scale.x / hand.scale.x; worstTouch = Math.max(worstTouch, gap); ok(gap < 0.006, tag + ": the fingers lie on the back, " + (gap * 1000).toFixed(1) + " mm off");
  if (PNG && how === "at rest" && (k === 1 || k === 0.8) && /upright|laptop/.test(scr)) snap();
}
console.log("phone-hand-check: " + (n - fails) + "/" + n + " ok, " + SCREENS.length + " screens x " + HANDS.length + " hands; fingers at most " + (worstTouch * 1000).toFixed(1) + " mm off the back");
// what the eye sees, the screen white
if (PNG) {
  const { draw } = await import("./rig-render.mjs");
  shots.forEach(([scr, k, v, h, fov, aspect], i) => {
    const S = new T.Group(); v.visible = true; v.traverse((o) => { if (o.material) { o.material = new T.MeshLambertMaterial({ color: o.name || o !== v.children[1] ? 0x3a3f48 : 0xf4f6fa }); } }); v.children[1].material = new T.MeshLambertMaterial({ color: 0xf4f6fa }); v.children[1].position.z += 0.0004; S.add(v, h); S.updateMatrixWorld(true);
    const H = 700, W = Math.round(H * Math.min(aspect, 1.2));
    writePNG(path.join(PNG, scr.replace(/ /g, "-") + "-hand-" + k + ".png"), W, H, draw(T, S, { pos: [0, 0, 0], at: [0, 0, -1], fov }, { w: W, h: H, ss: 2, shadow: false }));
  });
}
process.exit(fails ? 1 : 0);
