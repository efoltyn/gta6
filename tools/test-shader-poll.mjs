// Run the two production shader polling hooks with an asynchronous GL driver.
// No scene traversal or drawing can initialize these programs outside the queue.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeGL, fakeCanvas } from "./lib/fake-gl.mjs";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const read = f => readFileSync(new URL("../src/" + f, import.meta.url), "utf8");
const three = read("vendor/three.r187.js"), warm = read("core/fxwarm.js");
function fixture(count, frontier, khr = true) {
  const hooks = new Map(), gl = fakeGL({ parallel: khr });
  let ms = 0;
  const ctx = vm.createContext({ console, performance: { now: () => ms }, gl, canvas: fakeCanvas(gl, 390, 844) });
  ctx.window = ctx.self = ctx;
  ctx.document = fakeDocument();
  vm.runInContext(three, ctx, { filename: "three.r187.js" });
  const renderer = vm.runInContext("new THREE.WebGLRenderer({ canvas, context: gl })", ctx);
  renderer.debug.checkShaderErrors = false;
  ctx.CBZ = { CONFIG: {}, game: { state: "playing", mode: "city" }, renderer,
    deviceClass: "phone", isMobileDevice: true, FRONTIER: frontier,
    onAlways: (n, f) => hooks.set(n, f), onUpdate() {} };
  vm.runInContext(warm, ctx, { filename: "fxwarm.js" });
  const T = ctx.THREE, scene = new T.Scene(), geometry = new T.BoxGeometry();
  for (let i = 0; i < count; i++) {
    const m = new T.MeshBasicMaterial();
    m.defines = { TEST_VARIANT: i };
    scene.add(new T.Mesh(geometry, m));
  }
  renderer.compile(scene, new T.PerspectiveCamera());
  const programs = renderer.info.programs;
  assert.equal(programs.length, count);
  let ready = 0, peak = 0, frames = 0;
  const tick = () => {
    const before = gl.fake.calls.completionStatus || 0;
    ms += 20;
    hooks.get(1.19)();
    hooks.get(1.21)();
    frames++;
    const polls = (gl.fake.calls.completionStatus || 0) - before;
    peak = Math.max(peak, polls);
    assert.ok(polls <= 9, "eight pending checks plus the existing newest-driver check");
    const now = programs.filter(p => p.cbzLinked).length;
    assert.ok(now - ready <= 1, "at most one first use per frame");
    assert.equal(gl.fake.blocked, 0, "no synchronous link waits");
    ready = now;
  };
  return { gl, programs, tick, stats: () => ({ ready, peak, frames }) };
}

for (const frontier of [false, true]) {
  const f = fixture(192, frontier);
  for (let i = 0; i < 12; i++) f.tick();
  assert.equal(f.stats().ready, 0);
  f.gl.fake.linkAll();
  for (let i = 0; i < 30; i++) f.tick();
  assert.ok(f.programs.every(p => p.cbzDone), "ready programs cannot block status checks at the tail");
  for (let i = 0; i < 192 && f.stats().ready < 192; i++) f.tick();
  assert.equal(f.stats().ready, 192);
  assert.ok(f.programs.every(p => p.program.cbzLet), "Three released every shader pair");
  console.log(frontier ? "Frontier" : "Gang City", f.stats());
}
{
  const f = fixture(32, true);
  for (const p of f.gl.fake.programs.slice(1)) f.gl.fake.link(p);
  for (let i = 0; i < 90; i++) f.tick();
  assert.equal(f.stats().ready, 31, "one delayed program does not starve its peers");
  f.gl.fake.linkAll();
  for (let i = 0; i < 5; i++) f.tick();
  assert.equal(f.stats().ready, 32);
}
{
  const f = fixture(12, true, false);
  for (let i = 0; i < 12; i++) f.tick();
  assert.equal(f.stats().ready, 12, "synchronous driver still works");
}
