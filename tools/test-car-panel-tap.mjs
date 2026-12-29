// Trace real rendered door and trunk rays through touch and desktop input.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";

const W = carWorld(), { CBZ: C, THREE: T, ctx } = W;
const P = C.player, cam = C.camera;
P.pos = new T.Vector3();
const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }) };
const down = [];
Object.assign(ctx, { innerWidth: 900, innerHeight: 600 });
ctx.document.addEventListener = (type, fn, capture) => { if (type === "mousedown" && capture === true) down.push(fn); };
Object.assign(C, {
  city: { arena: { root: C.scene }, note() {} }, playerChar: { group: new T.Group(), parts: {} },
  cityCops: [], cityPeds: [], keys: {}, groundAt: () => 0, floorAt: () => 0, cam: {},
  isTouchDevice: () => false, economyMode: () => true, vehicleModeOn: () => true, vehicleInWorld: () => true,
});
for (const f of ["city/boarding", "city/pullout", "city/cartrunk", "city/carthings", "systems/touch"]) W.load("src/" + f + ".js");
const car = C.cityMakeCar(0, 0, 0, false, W.models.find(m => m.name === "Kotori Pip").model, .3);
C.renderer = { domElement: canvas };
car.owned = true;
if (!C.cityCars.includes(car)) C.cityCars.push(car);
const doors = C.carDoors(car);
const frame = car.group.userData.carVisual || car.group;
function advance(n = 20) {
  for (let i = 0; i < n; i++) for (const order of (P.driving ? [33.36] : [33.5, 38.7])) W.update(order, 1 / 30);
  car.group.updateMatrixWorld(true);
}
function press(from, point, desktop = false) {
  cam.position.copy(from);
  cam.lookAt(point);
  cam.updateMatrixWorld(true);
  if (!desktop) return C.cityTapWorld(450, 300);
  let handled = false;
  for (const fn of down) fn({ target: canvas, button: 0, clientX: 450, clientY: 300, preventDefault() {}, stopImmediatePropagation() { handled = true; } });
  return handled;
}
advance();
for (const d of doors) {
  const from = frame.localToWorld(new T.Vector3(d.side * 4, .65, (d.z0 + d.z1) / 2));
  const point = frame.localToWorld(new T.Vector3(d.hx, .65, (d.z0 + d.z1) / 2));
  P.pos.copy(point); P.pos.x += d.side; P.pos.y = 0;
  C.cityHasGun = () => true;
  assert(!press(from, point, true), "desktop firing wins with a gun drawn");
  C.cityHasGun = () => false;
  P._doorArc = true;
  assert(!press(from, point), "a claimed door cannot be disturbed");
  P._doorArc = false;
  assert(press(from, point));
  advance();
  for (const q of doors) assert.equal(C.carDoorOpenT(car, q.id), q === d ? 1 : 0, "only " + d.id + " swings");
  assert(!P.driving);
  const g = C.carDoorGroup(car, d.id);
  const open = g.localToWorld(new T.Vector3(0, .65, (d.z0 + d.z1) / 2 - d.hz));
  const outside = g.localToWorld(new T.Vector3(d.side * 3, .65, (d.z0 + d.z1) / 2 - d.hz));
  assert(press(outside, open, true));
  advance();
  assert.equal(C.carDoorOpenT(car, d.id), 0, d.id + " shuts from its swung position");
}
const rear = C.carTrunk.of(car);
const a = frame.localToWorld(new T.Vector3(0, .72, rear.stand.z - 2));
const b = frame.localToWorld(new T.Vector3(0, .72, rear.zc));
P.pos.set(0, 0, rear.stand.z);
assert(press(a, b));
advance();
assert.equal(C.carTrunk.openT(car), 1);
const lid = C.carLidGroup(car);
const opened = new T.Box3().setFromObject(lid).getCenter(new T.Vector3());
car._things = { b: [{ n: "Cash" }], v: [] };
let took = false;
C.carThings.take = () => { took = true; return true; };
assert(press(new T.Vector3(opened.x, opened.y + 2, opened.z - 2), opened, true));
advance();
assert.equal(C.carTrunk.openT(car), 0);
assert(!took, "a click on the lid must not take the contents");
C.carTrunk.lid(car, 1);
advance();
assert(C.carTrunk.use(car) && took, "explicit Take out remains independent");
C.carFpActive = () => true;
P.driving = true;
P._vehicle = car;
const prompts = [];
C.prisonPrompt = id => prompts.push(id);
advance();
assert(!prompts.includes("car-glove"));
const target = new T.Box3().setFromObject(car._flap.G).getCenter(new T.Vector3());
assert(press(target.clone().add(new T.Vector3(0, .12, -.55)), target));
assert.equal(car._flap.want, 1);
console.log("Passed", doors.map(d => d.id), "touch, desktop, active arc, firearm, loaded trunk, physical glove flap");
