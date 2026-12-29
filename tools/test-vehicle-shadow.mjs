// node tools/test-vehicle-shadow.mjs [--frontier] [--desktop]
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const { CBZ: C, THREE: T, print } = loadGame({ device, frontier });
const root = new T.Group();
C.scene.add(root);
C.city.arena = { root, lots: [], roads: [], shopLots: [], groundHeightAt: () => 0, groundDecalY: () => 0 };
Object.assign(C.game, { mode: "city", state: "playing" });
C.cityWorldEnsure();
C.registerGroundBase("city", C.city.arena.groundHeightAt);
C.player.pos.set(0, 0, 0);
C.sun.castShadow = false;
C.sunAngle = .52;
const update = C.updaters.find(u => u.order === 38.5 && String(u.fn).includes("updateSlots")).fn;
const close = (got, expected) => assert(Math.abs(got - expected) < 1e-4, "height " + got + " vs " + expected);
function vanAt(x, y, yaw) {
  const v = C.cityAddParkedCar(x, 0, yaw, { modelName: "Bison Hauler" });
  C.cityMaterializeCar(v);
  v.pos.y = y;
  v.group.updateMatrixWorld(true);
  assert(C.cityVehicleHoldAdopt(v));
  assert(v.hold.deckTop() > .45);
  close(C.groundAt(x, 0, y + .45), y + v.hold.deckTop());
  close(C.groundAt(x, 0, y + .45, v.group), y);
  return v;
}
function matrix(name, owner) {
  const m = new T.Matrix4();
  assert(owner._blobSlot >= 0);
  C.scene.getObjectByName(name).getMatrixAt(owner._blobSlot, m);
  return m;
}
// This second vehicle platform is deliberate. Ignoring every moving deck
// under the van would fix a parking lot but drop its shadow below a ramp.
const host = new T.Group();
host.position.set(16, 2, 0);
root.add(host);
const slope = .15;
C.movingPlatform(host, { decks: [{ x: 0, z: 0, w: 6, d: 10,
  ramp: { axis: "z", z0: -5, z1: 5, y0: -5 * slope, y1: 5 * slope } }] });
C.platforms.push({ minX: 21, maxX: 27, minZ: -5, maxZ: 5, top: 4 });
const flat = [0, Math.PI / 2, Math.PI, -Math.PI / 2, .72].map((yaw, i) => vanAt(i * 6 - 18, 0, yaw));
const ramp = vanAt(16, 2, 0), raised = vanAt(24, 4, 0);
const v = flat[0], deck = v.hold.deckTop();
const person = C.cityPostNpc(v.pos.x, -1, { allowVisibleSpawn: true });
person.pos.y = deck;
person.group.visible = true;
for (let i = 0; i < 40; i++) update(1 / 30);
const results = [];
for (const [label, y] of [["city-car-shadows", .045], ["city-car-shadows-cast", .05]]) {
  for (const car of [...flat, raised]) {
    const m = matrix(label, car);
    for (const u of [-.5, .5]) for (const w of [-.5, .5]) {
      close(new T.Vector3(u, w, 0).applyMatrix4(m).y, y + car.pos.y);
    }
  }
  const m = matrix(label, ramp);
  close(m.elements[13], 2 + y);
  close(m.elements[5] / m.elements[6], slope);
  results.push({ label, height: matrix(label, v).elements[13], slope: m.elements[5] / m.elements[6] });
}
close(matrix("city-people-spots", person).elements[13], deck + .045);
// On tiers with a sun map the parked vehicle's shadow-only box must
// stand at the tyre height as well, without inheriting a phantom pitch.
C.sun.castShadow = true;
C.renderer.shadowMap.enabled = true;
for (let i = 0; i < 15; i++) update(1 / 30);
const box = matrix("city-cars-in-the-sun", v);
close(box.elements[13], 0);
close(box.elements[9], 0);
print(JSON.stringify({ frontier, device, deck, flat: flat.length, results }));
