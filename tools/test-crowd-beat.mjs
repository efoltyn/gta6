/* Seconds, no browser.
   1. The walking public is cut again on its beat at any frame rate, on every device (Dec 26 2026: the store ran a frame after
      the beat and asked for the beat, nobody was cut, and everybody had a second self that stood still beside him).
   2. A falling piece the frame's budget did not reach has fallen its time all the same.   BASE=<checkout> runs older files. */
import { readFileSync } from "node:fs"; import vm from "node:vm"; import path from "node:path"; import { fakeDocument } from "./lib/fake-canvas.mjs";
const BASE = process.env.BASE || path.resolve(new URL("..", import.meta.url).pathname), read = (f) => readFileSync(path.join(BASE, f), "utf8"); let bad = 0;
const ok = (c, s) => { console.log((c ? "ok   " : "BAD  ") + s); if (!c) bad++; };
function world(device, clock) {
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, performance: { now: clock || (() => performance.now()) }, Date }), hooks = [];
  ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument(); ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
  ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
  vm.runInContext(read("src/vendor/three.r187.js"), ctx);
  const T = ctx.THREE, C = ctx.CBZ = { CONFIG: {}, game: { mode: "city", state: "playing" }, onUpdate(o, f) { hooks.push([o, f]); }, onAlways(o, f) { hooks.push([o + 1000, f]); }, onReset() {}, onModeEnter() {}, deviceClass: device, now: 0 };
  C.scene = new T.Scene(); C.floorAt = () => 0; C.cityPeds = []; C.cityCops = []; C.cityCars = []; C.player = { pos: new T.Vector3() };
  C.camera = new T.PerspectiveCamera(60, 0.6, 0.1, 2000); C.camera.position.set(0, 3, -12); C.camera.lookAt(0, 1, 0); C.camera.updateMatrixWorld(true);
  for (const f of ["src/systems/debris.js", "src/entities/crowdstore.js"]) vm.runInContext(read(f), ctx, { filename: f });
  return { C, T, hooks };
}
for (const device of ["desktop", "phone"]) for (const fps of [60, 30, 15, 10, 7]) {
  const { C, T } = world(device); let t = 0, bt = 1, beat = true, cuts = 0, last = 0, worst = 0;
  const layer = new Proxy({ drawn: [0, 0, 0, 0], forms: [0, 0, 0, 0, 0, 0], commit() { cuts++; worst = Math.max(worst, t - last); last = t; return 1; }, add() { return 0; } }, { get: (o, k) => (k in o ? o[k] : () => 0) });
  C.crowdGPU = { time: () => t, now: () => t, beat: () => beat, layer: () => layer, make: () => layer, look: () => 0, clip: () => 0, clips: () => [] };
  const G = C.crowds.group({ name: "street", kind: "street", mode: "city", cap: 20, own: true, moving: true, beat: true, cutDt: 0.1, parent: C.scene });
  const r = G.add({ x: 0, y: 0, z: 0, look: 0 }); C.crowds.S.vx[r] = 1.3;
  for (; t < 4;) { const dt = 1 / fps; t += dt; bt += dt; beat = bt > 0.09; if (beat) bt = 0; C.crowds.S.posT[r] = t; C.crowds._step(dt); }
  worst = Math.max(worst, t - last); ok(cuts > 20 && worst < 0.3, `${device} ${fps} fps: ${cuts} cuts in 4 s, longest wait ${worst.toFixed(2)} s`);
}
{ let ms = 0; const { C, T, hooks } = world("phone", () => (ms += 1)), step = hooks.find((h) => h[0] === 62)[1];
  for (let k = 0; k < 6; k++) C.debris.shatterBox({ minX: k * 9, maxX: k * 9 + 3, minY: 40, maxY: 43, minZ: -1, maxZ: 1 }, new T.MeshLambertMaterial({ color: 0x999999 }), { kind: "concrete", maxPieces: 14, power: 1, at: { x: k * 9 + 1, y: 41, z: 0 } });
  const born = new Map(); C.debris.forEachLive((b) => born.set(b, b.t || 0)); for (let i = 0; i < 30; i++) step(1 / 30);
  const ran = []; C.debris.forEachLive((b) => { if (born.has(b)) ran.push(b.t - born.get(b)); }); ran.sort((a, b) => a - b);
  ok(ran.length > 20 && ran[0] > 0.7, `${ran.length} pieces, one second: the slowest has fallen ${(ran[0] || 0).toFixed(2)} s, the middle one ${(ran[ran.length >> 1] || 0).toFixed(2)} s`); }
process.exit(bad ? 1 : 0);
