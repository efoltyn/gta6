// Run a strided traffic car through the actual pull, takeover, and chassis updates.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";

for (const phone of [false, true]) {
  const W = carWorld({ phone, files: ["src/systems/spatialgrid.js"] });
  const { CBZ: C, THREE: T } = W;
  const dt = 1 / (phone ? 30 : 60);
  const road = { vertical: true, x: 0, z: 0, len: 2000, district: "highway" };
  const P = C.player;
  P.pos = new T.Vector3(0, 0, -105);
  const arena = { root: C.scene, roads: [road], ROAD: 9, minX: -500, maxX: 500, minZ: -500, maxZ: 500, nearestIntersection: () => null };
  Object.assign(C, {
    playerChar: { group: new T.Group(), parts: {} },
    city: { playerActor: { isPlayer: true, pos: P.pos }, arena, note() {} },
    now: 1e6, roadLaneCenter: () => 2, cityIsRed: () => false, floorAt: () => 0, groundAt: () => 0, cityBiomeAt: () => "asphalt",
    vehicleModeOn: () => true, vehicleInWorld: () => true, cityPeds: [], cityCops: [], colliders: [], keys: {},
    queryCollidersNear: (x, z, r, o) => { o.length = 0; return o; },
  });
  C.CITY = Object.assign({ road: 9 }, C.CITY);
  const c = C.cityMakeCar(2, 0, 0, true, W.models.find(m => m.name === "Kotori Pip").model, .3);
  Object.assign(c, { road, v: 5, vz: 5, baseV: 7, lane: 2 });
  C.camera.position.copy(P.pos);
  function frame() {
    C.now += dt * 1000;
    for (const order of [.01, 11, 37]) W.update(order, dt);
    c.group.updateMatrixWorld(true);
  }
  for (let i = 0; i < 9; i++) frame();
  assert(c.pos.z > .5, "traffic should move before takeover");
  assert(c._trafficStep?.on, "fixture should catch an interpolated frame");
  const people = [], alights = [];
  C.npcLife = {
    spawnCity(role, { parent }) {
      const p = { group: new T.Group(), pos: new T.Vector3(), target: new T.Vector3(), _npcAttached: true };
      parent.add(p.group);
      people.push(p);
      return p;
    },
  };
  C.cityUnseat = (p, { x, y, z }) => {
    C.scene.attach(p.group);
    p._npcAttached = false;
    p.pos.set(x, y, z);
    return true;
  };
  C.cityScare = (p) => {
    if (p._occSeat.slot !== "driver") return "hold";
    // From the driver's seat the thief lies to +X. After the pull he is behind us.
    p.state = "flee";
    p.target.set(c.pos.x - 9, 0, c.pos.z - 4);
    p.path = [p.target.clone()];
    p.finalGoal = p.path[0];
    return "bolt";
  };
  C.boardingAlight = (p, car, slot, opts) => {
    alights.push({ p, car, slot, ...opts });
    return true;
  };
  P.pos.copy(c.pos).x += 2;
  C.camera.position.copy(P.pos).z -= 2;
  c._farBody = c._parkFarHold = true;
  c.group.visible = false;
  c._pullFleeT = 5;
  const victims = [];
  C.cityJackNow(c, C.city.playerActor, victims);
  assert(!c.ai && !c._pullFleeT && !c.npcDriver && c.abandoned);
  assert(c.group.visible && !c._farBody && !c._parkFarHold);
  assert.equal(victims.length, 1);
  assert.equal(victims[0], people[0]);
  assert.equal(alights.length, 1);
  assert(alights[0].victim && alights[0].fast && alights[0].p === people[0]);
  for (const p of people.slice(1)) assert.equal(p.inCar, c, "a frozen passenger should stay aboard");
  assert(!c.seatOcc.driver && !people[0].inCar);
  const driver = people[0], landed = alights[0].onDone;
  assert(driver.target.x < c.pos.x && driver.path, "keep seat route until landing");
  driver.pos.copy(c.pos).x += 2.4;
  landed(driver, c);
  assert(driver.target.x > driver.pos.x + 5 && !driver.path && !driver.finalGoal, "escape back across car");
  const safe = driver.target.clone();
  landed(driver, c);
  assert(driver.target.equals(safe), "do not replace a safe route");

  // Facing +X puts the driver on the -Z side. An adjacent wall blocks that path.
  const turned = { pos: c.pos, heading: Math.PI / 2 };
  driver.pos.copy(c.pos).z -= 2.4;
  driver.target.copy(c.pos).x -= 4;
  C.sweepCircle = (from, end, r, y, top, hit) => {
    if (end.z > from.z - 1) return false;
    hit.x = from.x; hit.z = from.z - .2;
    return true;
  };
  landed(driver, turned);
  assert(driver.target.x < driver.pos.x - 5 && driver.target.z <= driver.pos.z + 1e-6, "escape along a blocked flank");
  delete C.sweepCircle;
  const door = c.pos.clone();
  C.boarding = { playerCar: () => c };
  c.group.visible = false;
  frame();
  assert(c.group.visible, "door arc should hold the body in view");
  for (let i = 0; i < 30; i++) frame();
  assert(c.pos.distanceTo(door) < .01, "driverless car moved");
  assert(C.cityEnterVehicle(c));
  assert(!c.abandoned && c.player && C.carSeats.seatOf(c, P) === "driver");
  assert.equal(alights.length, 1, "seat commit must not pull twice");
  C.boarding = null;
  C.keys.w = true;
  for (let i = 0; i < 60; i++) {
    frame();
    assert(Number.isFinite(c._roll), "chassis roll must be an angle");
    let drawn = 0;
    c.group.traverseVisible(o => {
      if (!o.isMesh) return;
      assert(o.matrixWorld.elements.every(Number.isFinite), "invalid body mesh matrix");
      drawn++;
    });
    assert(drawn > 0, "car disappeared");
  }
  assert(c.pos.distanceTo(door) > 1, "should be able to drive away");
  C.cityExitVehicle();

  // A thief uses a scripted driver with a hidden street rig and a real seat claim.
  const thief = { group: new T.Group(), pos: new T.Vector3(), target: new T.Vector3(), inCar: c, controlled: true };
  c.ai = true;
  c.npcDriver = thief;
  thief.group.visible = false;
  C.carSeats.claim(c, "driver", { kind: "npc", ref: thief });
  const out = C.cityPullOccupant(c, "driver", null, { cop: true });
  assert.equal(out[0], thief);
  assert(thief.group.visible && !thief.inCar && !c.seatOcc.driver);
  assert(alights.at(-1).victim && alights.at(-1).p === thief);
  console.log((phone ? "phone" : "desktop") + " passed traffic, extraction, seat claim, 60 drive frames and NPC re-entry");
}
