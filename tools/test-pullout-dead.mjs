// Pull an attached dead driver through a road car's actual door and seat arc.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";

for (const [fps, cancel] of [[30, false], [60, false], [30, true]]) {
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
  let grips = 0;
  Object.assign(C, {
    now: 0, city: { playerActor, arena: { root: C.scene }, note() {} }, playerChar: character(),
    cityCops: [], cityPeds: [], keys: {}, groundAt: () => 0, floorAt: () => 0,
    economyMode: () => true, vehicleModeOn: () => true, vehicleInWorld: () => true,
    verbs: { playerActor: () => playerActor, touch(a, opts) {
      if (opts.key === "car-collar") grips++;
      return { release() {} };
    } },
  });
  for (const f of ["entities/moves", "entities/moves_posture", "city/boarding", "city/pullout"]) w.load("src/" + f + ".js");
  const car = C.cityMakeCar(0, 0, 0, false, w.models.find(m => m.name === "Kotori Pip").model, 0.3);
  const st = car.occ.seats[0], c = character();
  car.group.add(c.group);
  c.group.position.set(st.side * .39, .04, .15);
  const p = { group: c.group, char: c, dead: true, pos: c.group.position.clone(), _npcAttached: true,
    _occSeat: st, _occCar: car, inCar: car };
  Object.assign(st, { ped: p, spawned: true, gone: false });
  car.occ.rigs = 1;
  car.abandoned = true;
  C.carSeats.claim(car, st.slot, { kind: "npc", ref: p, ambient: st });
  C.cityUnseat = actor => {
    C.scene.attach(actor.group);
    actor.pos = actor.group.position;
    actor._npcAttached = null;
  };
  const calls = [];
  C.cityRagdoll = (actor, pt, dir, power) => {
    calls.push({ actor, x: pt.x, power });
    return true;
  };
  assert.equal(C.pullOut.occupantOf(car, "driver"), p);
  P.pos.set(st.side * 2, 0, .05);
  C.playerChar.group.position.copy(P.pos);
  assert(C.cityEnterVehicle(car));
  const job = C.pullOut.busy(car);
  assert(job);
  let prev = c.group.getWorldPosition(new T.Vector3()), peak = 0, drag = 0;
  for (let frame = 0; frame < fps * 6 && !job.done; frame++) {
    C.now += 1000 * dt;
    for (const n of [33.4, 33.45, 33.5, 41.5]) w.update(n, dt);
    if (job.phase === "drag") {
      drag++;
      assert(job.victims[0] === p && !job.hooks.clear() && !P.driving);
      if (cancel && drag === 6) C.pullOut.cancel(job);
    }
    const pos = c.group.getWorldPosition(new T.Vector3());
    peak = Math.max(peak, pos.distanceTo(prev));
    prev = pos;
  }
  assert(grips > 0, "hands should reach for the slumped driver");
  assert(peak * fps < 4, "seat to sill should not jump in a frame");
  assert.equal(calls.length, 1);
  assert(calls[0].actor === p && calls[0].power < 2);
  assert(!p.inCar && !p._npcAttached && !st.ped);
  assert.equal(job.outcome, cancel ? "cancelled" : "done");
  assert.equal(!!P.driving, !cancel);
  if (!cancel) {
    assert(drag >= .8 * fps && drag < fps);
    assert(calls[0].x * st.side > 1.45, "release only beyond the door");
  }
  console.log({ fps, drag, peak, outcome: job.outcome });
}
