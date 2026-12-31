// Real phone vehicle models and actors. Run once per game, adding --city for Gang City.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = !process.argv.includes("--city");
const { CBZ: C, THREE: T, errors, print } = loadGame({ frontier, device: "phone", search: "seed=90210" });
const P = C.player, root = new T.Group(), dt = 1 / 30;
const road = { x: 141, z: 0, vertical: true, len: 380, width: 12 };
C.scene.add(root);
Object.assign(C.game, { mode: "city", state: "playing", elapsed: 20, cityHolstered: true, cityOrigin: "president" });
C.city.arena = { root, roads: [road], lots: [], shopLots: [], minX: -1200, maxX: 1200, minZ: -1200, maxZ: 1200, groundHeightAt: () => 0, clampToCity() {} };
C.registerGroundBase("city", C.city.arena.groundHeightAt);
C.cityWorldEnsure();
const tick = (order, name) => C.updaters.find(u => u.order === order && String(u.fn).includes(name)).fn;
const vehicles = tick(38, "syncOccupants"), armored = tick(54.3, "ensureWraps"), k = C.motorcade.kit;
function at(x, z) {
  P.pos.set(x, 0, z);
  C.playerChar.group.position.copy(P.pos);
  C.camera.position.set(x + 2, 2, z - 4);
  C.camera.lookAt(x, 1, z);
}
function agent(c) {
  return C.cityPostNpc(c.pos.x, c.pos.z, { job: "secret service", kind: "agent", controlled: true, allowVisibleSpawn: true });
}
function checkRider(c, p, id) {
  const { parent, anchor } = C.carSeatPlacement(c, id);
  assert(p.group.parent === parent && parent === c.group.userData.carVisual, id + " must move with the cabin");
  assert(p._npcAttached && p.char.sitting && p._npcAttached.anchor.carSeat === id);
  assert.equal(p._npcAttached.anchor.seatKind, id === "driver" ? "car" : "carseat");
  assert(Math.abs(p.group.position.x - anchor.x) < 0.01 && Math.abs(p.group.position.z - anchor.z) < 0.01, id + " seat alignment");
  assert(C.carSeats.occupant(c, id)?.ref === p && C.pullOut.occupantOf(c, id) === p, id + " interaction target");
  let seen = 0, extra = 0;
  c.group.traverseVisible(o => {
    if (o === p.group) seen++;
    if (o.userData.occupant && Math.abs(o.position.x - anchor.x) < 0.01 && Math.abs(o.position.z - anchor.z) < 0.01) extra++;
  });
  assert.equal(seen, 1, id + " visible rig");
  assert.equal(extra, 0, id + " extra hands behind the glass");
}
let x = 790;
for (const role of ["state", "follow", "police"]) for (const seatFirst of [true, false]) {
  at(724, -940);
  const c = k.spawnCar(role, x += 10, 0, 0);
  assert(c._deferred);
  if (!seatFirst) C.cityMaterializeCar(c);
  const p = agent(c), other = agent(c);
  assert(k.seatIn(p, c, "driver"));
  c.npcDriver = p;
  assert(!k.seatIn(other, c, "driver") && !other._npcAttached);
  assert(k.seatIn(other, c, "shotgun"));
  assert.equal(!!c._deferred, seatFirst, "boarding a distant car must not force its model");
  C.cityMaterializeCar(c);
  at(c.pos.x - 2, 0);
  vehicles(dt);
  checkRider(c, p, "driver");
  checkRider(c, other, "shotgun");
  const atWheel = C.carSeatPlacement(c, "driver");
  assert(!C.npcLife.attach(other, atWheel.parent, atWheel.anchor), "direct call bypassed the driver reservation");
  checkRider(c, other, "shotgun");
  assert(!c.occ.seats.length && !c._occDriver);
  c.npcDriver = null;
  k.unseat(p, c.pos.x + 2, 0);
  assert(!C.pullOut.occupantOf(c, "driver") && !p._npcAttached);
  assert(k.seatIn(p, c, "driver"));
  c.npcDriver = p;
  checkRider(c, p, "driver");
}
at(0, 0);
const cruiser = C.cityMakeCar(0, 0, 0, false, C.cityCruiserModel(), .2);
cruiser._patrolCar = cruiser._crewIn = true;
C.cityMaterializeCar(cruiser);
vehicles(dt);
const st = cruiser.occ.seats.find(s => s.slot === "driver");
assert(st.blob.visible);
const cop = C.carSeatTake(cruiser, st);
assert(cop && st.ped === cop);
vehicles(dt);
checkRider(cruiser, cop, "driver");
assert(!C.carOccupancySeat(cruiser, "driver", agent(cruiser)));
assert(C.carOccupancySeat(cruiser, "driver", cop));
assert.equal(cruiser.occ.rigs, 1);
const van = C.cityMakeCar(5, 0, 0, false, C.citySwatModel(), .2);
van._swatVan = true;
van.npcDriver = { inCar: true, _swatPassenger: van, group: new T.Group() };
van.npcDriver.group.visible = false;
C.cityMaterializeCar(van);
vehicles(dt);
assert(van._occDriver?.visible, "hidden SWAT officer needs a visible stand-in");
// A hired driver takes a parked vehicle's wheel outside the traffic system.
const hired = C.cityAddParkedCar(8, 0, 0, { modelName: "Bison Vista", force: true });
C.cityMaterializeCar(hired);
const hire = agent(hired), pl = C.carSeatPlacement(hired, "driver");
assert(C.carSeats.claim(hired, "driver", { kind: "npc", ref: hire }));
assert(C.npcLife.attach(hire, pl.parent, pl.anchor));
hire.inCar = hired;
hired.ai = true;
hired.npcDriver = hire;
vehicles(dt);
checkRider(hired, hire, "driver");
assert(!hired._occDriver.visible && !hired.occ.seats.find(s => s.slot === "driver").ped);
// Guest copies retain the stand-in until the host's actor arrives. A host ID
// alone belongs to the authoritative car and must allow normal promotion.
for (const tags of [{ nid: 201, way: {} }, { _netNid: 202 }, { nid: 203 }]) {
  at(724, -940);
  const car = C.cityMakeCar(x += 10, 0, 0, false, C.cityEcon.carByName("Bison Vista"), .1);
  assert(car._deferred);
  Object.assign(car, tags);
  at(x, 0);
  C.cityMaterializeCar(car);
  vehicles(dt);
  const seat = car.occ.seats.find(s => s.slot === "driver");
  if (tags.way || tags._netNid) {
    assert(seat.blob.visible && !seat.ped && !seat.H?.J);
    assert.equal(C.carOccupantsReal(car, "driver").length, 0);
    assert(!C.carSeatTake(car, seat));
    assert(seat.blob.visible && !seat.ped);
  } else {
    assert.equal(C.carOccupantsReal(car, "driver").length, 1);
    vehicles(dt);
    assert(seat.ped && seat.ped.group.visible && !seat.blob.visible);
  }
}
at(0, 0);
const pick = C.roadPick;
C.roadPick = () => ({ road, x: 144, z: 0, dirSign: 1, lane: 3, laneIdx: 0, heading: 0 });
assert(C.cityArmored.spawn());
C.roadPick = pick;
const truck = C.cityArmored.truck();
at(145.8, .6);
C.cityMaterializeCar(truck);
for (let i = 0; i < 8; i++) {
  // The selected updaters omit the background job runner. Finish its pending job here.
  truck._crewH?.J?.finish();
  C.game.elapsed += dt;
  C.now += dt * 1000;
  armored(dt);
  vehicles(dt);
}
assert.equal(truck.armoredGuards.length, 2);
checkRider(truck, truck.armoredGuards[0], "driver");
checkRider(truck, truck.armoredGuards[1], "shotgun");
assert.equal(errors.length, 0, errors.join("\n"));
print("PASS", frontier ? "Frontier" : "Gang City", "phone motorcade, cruiser, SWAT, hired driver, host and guest traffic, armored crew");
