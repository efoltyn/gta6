// Exercise real Frontier arrivals, car seats, doors, NPC attachments, exit poses
// and visibility. Only the pedestrian mesh/dressing and street occlusion are fixtures.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";

for (const fps of [30, 60]) {
  const w = carWorld({ phone: fps === 30 });
  const { CBZ: C, THREE: T } = w, dt = 1 / fps;
  let finishes = 0, entered = 0;
  Object.assign(C, {
    now: 0, onThird() {}, addLandmass() {}, steps: f => f,
    city: { arena: { root: C.scene }, note() {} }, cityCops: [], cityPeds: [], keys: {},
    groundAt: () => 0, floorAt: () => 0, economyMode: () => true, vehicleModeOn: () => true, vehicleInWorld: () => true,
    frontier: { layoutOf() {} }, residents: {}, homeward: { enter(m) {
      assert(!C.moves.carBeat(m), "resident cannot enter the house during a door beat");
      entered++; return true;
    } },
    // Simulate the ped visibility gate calling the vehicle's centre obscured.
    npcTransitionSafe: () => true,
    cityMakePed(x, z) {
      const group = new T.Group();
      group.userData.humanScale = .7;
      group.visible = false;
      group.position.set(x, 0, z);
      const p = { pos: group.position, group, target: new T.Vector3(), _spawnHidden: true,
        char: { group, parts: {}, hipY: .95, profile: { legUp: .48, legLo: .47, torsoW: .9, torsoD: .5 } } };
      return p;
    },
  });
  C.player.pos = new T.Vector3(0, 0, 6);
  for (const f of ["entities/moves", "entities/moves_posture", "entities/npclife", "city/island_airport", "city/boarding",
    "city/occupy", "core/sight", "systems/leave", "frontier/town_work", "frontier/commuters"]) w.load("src/" + f + ".js");
  const F = C.frontier;
  function frame() {
    C.now += dt * 1000;
    for (const order of [33.8, 38, 41.5, 41.83, 41.84]) w.update(order, dt);
  }
  function wait(n) { for (let i = 0; i < n * fps; i++) frame(); }
  function view(z, side) {
    C.player.pos.z = C.camera.position.z = z;
    C.camera.rotation.y = side ? Math.PI / 2 : 0;
    C.camera.updateMatrixWorld();
  }
  function truck(model) {
    const car = C.cityMakeCar(0, 0, 0, false, w.models.find(m => m.name === model).model, .3);
    C.cityWakeCar(car);
    return Object.assign(car, { _persist: true, _crewIn: true, ai: false, _propParked: true });
  }
  function rider(c, slot, deferred) {
    const p = C.cityPostNpc(0, 0, { src: "the van" });
    if (deferred) p._tailorJ = { finish() { finishes++; p._tailorJ = null; } };
    assert(C.carOccupancySeat(c, slot, p));
    return p;
  }
  view(6, false);
  wait(.3);
  for (const role of ["van", "visit", "commuters"]) {
    const V = F[role], pair = role === "visit", interrupted = role === "van";
    const c = truck(pair ? "Bison Rampart" : interrupted ? "Bison Hauler" : "Bison Frontier");
    const man = rider(c, "driver"), two = pair ? rider(c, "shotgun", true) : null;
    const door = C.boarding.seatById(c, "driver").doorId;
    frame();
    assert(man.group.visible && !man._spawnHidden, "an assigned driver's seat has no placeholder to trigger a reveal");
    if (two) assert(two._spawnHidden && !two.group.visible, "let the outfit finish in the background until exit");
    Object.assign(V, { car: c, man, two, phase: "stop", job: { x: 0, z: 0, door: { x: 7, z: 8, nx: 1, nz: 0 } }, t: 0 });
    // A moving vehicle can have lost its full body just before parking.
    if (interrupted) { c._farBody = true; c.group.visible = false; }
    const beats = new Set();
    let opened = false, interruptedAt = null;
    for (let i = 0; i < fps * 3; i++) {
      frame();
      const beat = C.moves.carBeat(man);
      assert(!c._scrapped && c.group.parent, "cleanup must preserve a nearby truck");
      if (!beat) continue;
      beats.add(beat);
      assert(c.group.visible && !c._farBody, "the real truck must stay visible at the kerb");
      for (const p of [man, two].filter(Boolean)) {
        assert(p.group.visible && !p._spawnHidden && p.group.parent === C.scene, "visible same rider through every exit beat");
      }
      if (C.carDoorOpenT(c, door) > .95) {
        opened = true;
        if (interrupted && !interruptedAt) { interruptedAt = i; man.state = "flee"; }
      }
      if (!interrupted) assert.equal(V.phase, "out", "no errands before both feet reach the street and the door closes");
    }
    assert.deepEqual([...beats], ["aopen", "aout", "astep", "ashut"]);
    assert(opened && C.carDoorOpenT(c, door) < .01 && man.pos.x > 1.2);
    if (pair) {
      assert.equal(finishes, 1);
      assert(two.pos.x < -1.2, "passenger uses the opposite side");
      assert.equal(V.phase, "visit");
      V.phase = "";
    }
    if (role === "commuters") assert.equal(entered, 1);
    if (interrupted) {
      assert(V.left && C.cityPeds.includes(man));
      view(85, false);
      wait(1.5);
      assert(C.sightCanSee(0, 1, 0, 5) && !c._scrapped, "visible truck outlasts ped draw distance");
      view(85, true);
      wait(1.5);
      assert(c._scrapped && !C.cityPeds.includes(man) && !V.left, "reclaim crew and truck once safely out of view");
      view(6, false);
    } else C.cityScrapCar(c);
  }
  const stolen = truck("Bison Rampart"), victim = rider(stolen, "driver");
  victim._tailorJ = { done: true, finish() { finishes++; } };
  C.carOccupantStepOut(stolen, victim, { victim: true });
  assert(victim.group.visible && !victim._spawnHidden && finishes === 1, "already dressed victims stay visible without refitting");
  wait(2);
  C.cityScrapCar(stolen);
  // Highwaymen arrive and alight in the same tick, before the sync pass.
  C.loads = { inCar: () => [], all: () => [] };
  C.roadGraph = {};
  Object.assign(F, { crates: {}, places: [["town", 0, 0]], routes: [], height: () => 0, part() {}, speak() {} });
  for (const file of ["roadmen", "comers", "first_hour"]) w.load("src/frontier/" + file + ".js");
  w.update(41.87, .1);
  const S = F.roadmen;
  Object.assign(S, { truck: truck("Bison Rampart"), mode: "follow", halt: true, near: 1, tick: .5 });
  S.step(.1);
  assert.equal(S.men.length, 2);
  for (const m of S.men) assert(C.moves.carBeat(m) && m.group.visible && !m._spawnHidden);
  wait(2);
  S.end("test");
  const c = truck("Bison Hauler");
  Object.assign(F.haul, { car: c, to: 0, t: 210 });
  F.comers.on = { car: truck("Bison Rampart"), men: [] };
  F.comers.anew();
  F.firstStop(C.city.arena);
  Object.assign(F.load, { car: truck("Bison Frontier"), ped: C.cityPostNpc(0, 0), phase: "off", t: 211, rolls: true });
  const trucks = C.cityCars.slice();
  for (const side of [false, true]) {
    view(155, side);
    S.clear(false);
    F.comers.step(.1);
    w.update(41.86, .1);
    w.update(41.87, .1);
    for (const c of trucks) assert.equal(!!c._scrapped, side, "truck must clear only once the camera turns away");
  }
  console.log(`Frontier ${fps} Hz: Hauler, Rampart, Frontier pickup, both doors and cleanup passed`);
}
