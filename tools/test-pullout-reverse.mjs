// Run an officer pulling the player from a real road car through the actual
// seat map, door, posture, and pull jobs. No browser or synthetic clock waits.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";

for (const fps of [30, 60]) {
  const w = carWorld({ phone: fps === 30 });
  const { CBZ: C, THREE: T } = w;
  const dt = 1 / fps, P = C.player;
  const character = () => {
    const group = new T.Group();
    C.scene.add(group);
    group.userData.humanScale = 0.7;
    return { group, parts: {}, hipY: 0.95, profile: { legUp: 0.48, legLo: 0.47, torsoW: 0.9, torsoD: 0.5 } };
  };
  P.pos = new T.Vector3();
  const playerActor = { pos: P.pos, isPlayer: true };
  const falls = [];
  Object.assign(C, {
    now: 0, city: { playerActor, arena: { root: C.scene }, note() {} }, playerChar: character(),
    cityCops: [], cityPeds: [], keys: {}, groundAt: () => 0, floorAt: () => 0,
    economyMode: () => true, vehicleModeOn: () => true, vehicleInWorld: () => true,
    verbs: { playerActor: () => playerActor, knockdown: (victim, args) => falls.push({ victim, args, pos: P.pos.clone() }) },
  });
  for (const f of ["entities/moves", "entities/moves_posture", "city/boarding", "city/pullout"]) w.load("src/" + f + ".js");
  const car = C.cityMakeCar(0, 0, 0, false, w.models.find(m => m.name === "Kotori Pip").model, 0.3);
  car.owned = true;
  assert(C.cityEnterVehicle(car, { instant: true }));
  const officer = { kind: "cop", char: character(), pos: new T.Vector3(2.5, 0, -0.3), target: new T.Vector3() };
  officer.group = officer.char.group;
  officer.group.position.copy(officer.pos);
  C.cityCops.push(officer);
  car.locked = fps === 30;
  const job = C.pullOut.start(officer, car, { cop: true });
  assert(job, "officer must reach the occupied driver's seat");
  const door = C.boarding.seatById(car, "driver").doorId;
  const beats = new Set();
  let frames = 0, prev, maxSpeed = 0;
  for (let frame = 0; !job.done && frame < fps * 7; frame++) {
    C.now += dt * 1000;
    for (const order of [33.4, 33.45, 33.5, 41.5]) w.update(order, dt);
    if (C.moves.carBeat(P)) {
      frames++;
      beats.add(C.moves.carBeat(P));
      assert(P._pulledOut && !P.driving && P._doorArc);
      assert(!C.carSeats.seatOf(car, P));
      assert(C.boarding.playerCar() === car && C.boarding.takingWheel());
      assert(C.playerChar.group.visible && car.group.visible);
      assert(C.carDoorOpenT(car, door) > 0.95, "the door must stay open during extraction");
      assert.strictEqual(C.cityEnterVehicle(car), false, "repeated input cannot retake the car");
      assert.equal(falls.length, 0, "a knockdown must wait until both feet are outside");
      if (prev) maxSpeed = Math.max(maxSpeed, P.pos.distanceTo(prev) * fps);
      prev = P.pos.clone();
      C.keys.w = frame % 2 === 0;
    }
  }
  assert.deepEqual([...beats], ["aout", "astep"]);
  assert(frames >= fps && maxSpeed < 4.1, "movement must not skip the pull");
  assert(job.done && !P._pulledOut && !P.driving && !P._doorArc && !C.boarding.playerCar());
  assert.equal(falls.length, 1);
  assert(falls[0].victim === playerActor && falls[0].pos.x > car.dims.width / 2 + 0.8);
  assert.equal(C.playerChar.group.scale.x, 1);
  const broken = Object.entries(C.carGlass.paneList(car) || {}).filter(([, p]) => p.broken).map(([name]) => name);
  assert.deepEqual(broken, fps === 30 ? ["door_" + door] : [], "only the locked door loses a window");
  console.log(`${fps} fps: ${frames} drag frames, ${maxSpeed.toFixed(2)} m/s peak, one knockdown clear of car`);
}
