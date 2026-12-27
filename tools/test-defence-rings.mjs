// The streamed Defence HQ wings in the real city glass, movement and ray code.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const noop = () => {};
const C = {
  game: { mode: "city" }, CONFIG: {}, TUNE: {}, player: { pos: {} }, playerChar: {}, keys: {},
  steps: f => ({ steps: f }), onUpdate: noop, onThirdDriving: noop, onAlways: noop, on: noop, colliders: [], platforms: [], losBlockers: [],
  floorAt: () => 0.02, deviceClass: "phone", isMobileDevice: true,
};
const ctx = vm.createContext({ CBZ: C, console, performance, setTimeout, clearTimeout, addEventListener: noop });
ctx.window = ctx;
function load(file, hooks = "") {
  const text = readFileSync(new URL("../src/" + file + ".js", import.meta.url), "utf8");
  vm.runInContext(hooks ? text.replace(/\}\)\(\);\s*$/, hooks + "\n})();") : text, ctx, { filename: file });
}
load("vendor/three.r187");
const T = ctx.THREE, root = C.scene = new T.Scene();
C.cmat = color => new T.MeshLambertMaterial({ color });
load("systems/stairs");
load("systems/physics");
load("city/buildings");
load("city/govcomplex", "CBZ.ring = { ringHQ, ringWindows };");
const cx = -500, cz = 500;
const geometry = C.ring.ringHQ(root, cx, cz, { apothem: 146, depth: 18, well: 9, rings: 5, storeys: 5, wall: 0xe8e3c9, roof: 0xa7a89a });
for (const step of C.ring.ringWindows(root, cx, cz, geometry)) {}
C.markCollidersDirty(); C.markPlatformsDirty();
root.updateMatrixWorld(true);
const counts = { draws: 0, colliders: C.colliders.length, panes: C.cityGlassRecs.length };
root.traverseVisible(o => { if (o.isMesh) counts.draws++; });
const stairs = C.stairs.walkAudit();
assert.deepEqual([stairs.links, stairs.bad], [20, 0], JSON.stringify(stairs));
const sweep = (a, b, y) => C.sweepCircle(a, b, 0.38, y + 0.42, y + 1.7, {});
const at = (a, r, t = 0) => ({ x: cx + Math.cos(a) * r - Math.sin(a) * t, z: cz + Math.sin(a) * r + Math.cos(a) * t });
const near = (a, b) => Math.abs(a - b) < 0.001;
let windows = 0, spans = 0;
for (let side = 0; side < 5; side++) {
  const a = -Math.PI / 2 + side * 2 * Math.PI / 5;
  const nx = Math.cos(a), nz = Math.sin(a);
  assert(!sweep(at(a, 147, -74), at(a, 147, 74), 0.02), "invisible block outside side " + side);
  if (side) assert(!sweep(at(a, 147), at(a, 18), 0.02), "blocked route across rings on side " + side);
  for (const band of geometry.bands) {
    for (let f = 1; f <= 5; f++) {
      const y = geometry.floor(f), p = at(a, band.outer - 9);
      assert(near(C.groundAt(p.x, p.z, y), y), "missing floor");
      const wall = at(a, band.outer + 2);
      assert(C.groundAt(wall.x, wall.z, y) < y - 0.8, "floor projects past the facade");
      if (!side && band.outer !== 38) {
        const x = cx + (f % 2 ? 6 : -6);
        assert(!sweep({ x, z: cz - band.inner - 2 }, { x, z: cz - band.inner + 11 }, y), "stair landing walled in");
        spans++;
      }
    }
  }
  // Aim off the centre glazing bar. Match actual rendered panes, physics
  // and the glass registry at every level, including the oblique faces.
  for (const outer of [true, false]) for (let f = 0; f < 5; f++) {
    const radius = outer ? 145.76 : 20.24;
    const pane = C.cityGlassRecs.find(p => near((p.x - cx) * nx + (p.z - cz) * nz, radius)
      && Math.abs((p.x - cx) * nz - (p.z - cz) * nx) < radius * .55 && Math.floor(p.y / 4.6) === f);
    assert(pane?.pool && pane.col, "missing glazed bay");
    const sign = outer ? 1 : -1;
    const ray = [pane.x + sign * nx * 1.5 - nz, pane.y, pane.z + sign * nz * 1.5 + nx, -sign * nx, 0, -sign * nz, 6];
    assert.equal(C.rayColliders(...ray, {})?.pane === pane, true, "invisible wall in front of glass");
    const origin = new T.Vector3(...ray.slice(0, 3)), dir = new T.Vector3(...ray.slice(3, 6));
    const cast = new T.Raycaster(origin, dir, 0, 6);
    const visible = cast.intersectObjects(root.children, true).find(hit => hit.object.visible);
    assert(visible?.object === pane.pool && visible.instanceId === pane.inst, "wrong visible pane");
    // Body clearance when vaulting the sill. Check the same oblique bay
    // before impact and after the registry removes its physical pane.
    const across = { x: origin.x + dir.x * 3, z: origin.z + dir.z * 3 }, feet = geometry.floor(f) + 0.92;
    assert(sweep(origin, across, feet), "walked through an intact window");
    assert(C.cityShatterRay(...ray, true) === pane && pane.shattered);
    assert(!sweep(origin, across, feet), "body blocked behind a shattered window");
    assert(!C.rayColliders(...ray, {}), "solid wall behind broken glass");
    assert(!cast.intersectObjects(root.children, true).some(hit => hit.object.visible), "opaque wall behind glass");
    windows++;
  }
}
assert(counts.draws < 50 && counts.colliders < 3000, "ring batching regressed");
console.log({ ...counts, windows, spans, stairs: stairs.links });
