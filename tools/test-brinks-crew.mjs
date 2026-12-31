// Run once per profile, e.g. node tools/test-brinks-crew.mjs --frontier --phone.
// Only the road and arrival point are fixtures. Use the actual traffic spawn,
// door interaction, extraction poses, guard AI, weapon sockets and shots.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier"), phone = process.argv.includes("--phone");
const { CBZ: C, THREE: T, print } = loadGame({ frontier, device: phone ? "phone" : "desktop" });
const { game: g, player: P, playerChar: ch } = C;
const dt = phone ? 1 / 30 : 1 / 60;
Object.assign(g, { mode: "city", state: "playing", elapsed: 20, cityHolstered: true });
P.pos.set(0, 0, 0);
const root = new T.Group(), road = { x: 141, z: 0, vertical: true, len: 380, width: 12 };
C.scene.add(root);
C.city.arena = { root, lots: [], roads: [road], shopLots: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500, groundHeightAt: () => 0, clampToCity() {} };
C.registerGroundBase("city", C.city.arena.groundHeightAt);
const key = frontier ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2";
function resume() {
  g.state = "title"; g.cityWorld = null;
  C.cityWorldBeginRun(g);
  C.setCityOrigin(C.cityContinueOrigin());
  C.cityContinueSettle(C.cityOriginApply(g));
  g.state = "playing";
}
localStorage.setItem(key, JSON.stringify({ ...C.cityWorldEnsure(), origin: "exec", originPlayed: true, lastPos: { x: 0, y: 0, z: 0 } }));
resume();
const pick = C.roadPick;
C.roadPick = () => ({ road, x: 144, z: 0, dirSign: 1, lane: 3, laneIdx: 0, heading: 0 });
assert(C.cityArmored.spawn());
C.roadPick = pick;
const truck = C.cityArmored.truck(), deferred = !!truck._deferred;
assert(truck.armoredTruck && truck.ai && truck.v > 0);
P.pos.set(145.8, 0, 0.6);
ch.group.position.copy(P.pos);
C.camera.position.set(148, 2, -4);
C.camera.lookAt(144, 1, 0);
C.cityMaterializeCar(truck);
const update = (order, text) => {
  const u = C.updaters.find(u => u.order === order && String(u.fn).includes(text));
  assert(u, text);
  return u.fn;
};
const ticks = [update(11.5, "stepKicks"), update(24, "sortFliers"), update(33.4, "PO.tick"), update(33.45, "pArc"),
  update(33.5, "stepKeptDoors"), update(33.8, "syncAttached"), update(34, "_pendingVisReveal"),
  update(35.5, "GD.clock"), update(36, "poseList"), update(36.5, "readyDecay"), update(38, "syncOccupants"), update(38, "cityList"),
  update(54.3, "ensureWraps"), C.moves.postureTick, C.verbs.touchUpdate, update(86, "conds.length"),
  update(90, "lateWrite"), update(90.5, "applyAimPose"), update(92, "partPass")];
function tick() {
  C.now += dt * 1000;
  g.elapsed += dt;
  C._matrixOwnStamp = (C._matrixOwnStamp || 0) + 1;
  for (const run of ticks) run(dt);
}
function visible(node) {
  for (; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === C.scene) return true;
  }
  return false;
}
// These selected updaters omit the background jobs runner. Complete each
// guard's queued outfit before testing the full crew at the cab windows.
for (let i = 0; i < 5; i++) { truck._crewH?.J?.finish(); tick(); }
const vis = truck.group.userData.carVisual;
const crew = [...truck.armoredGuards], slots = ["driver", "shotgun"];
const log = { frontier, phone, deferred, truck: truck.model.name, crew: crew.length,
  seats: truck.occ.seats.map(s => ({ slot: s.slot, rig: !!s.ped?.char, armed: !!s.ped?.armed, placeholder: !!s.blob?.visible })) };
print(JSON.stringify(log));
assert.equal(crew.length, 2);
assert.notEqual(crew[0], crew[1]);
const startAmmo = crew.map(p => p.ammo);
for (const [i, p] of crew.entries()) {
  const slot = slots[i], seat = C.carSeats.seat(truck, slot), st = truck.occ.seats.find(s => s.slot === slot);
  assert(p.armoredGuard && p.kind === "security" && p.armed && p.weapon && p.ammo > 0, slot + " needs an armed guard");
  assert(p.inCar === truck && p._occCar === truck && p._npcAttached && p.char.sitting);
  assert(st?.ped === p && !st.gone && !st.blob?.visible);
  assert(C.pullOut.occupantOf(truck, slot) === p);
  assert(visible(p.group) && p.group.parent === vis && visible(p.char.head));
  const head = vis.worldToLocal(p.char.head.getWorldPosition(new T.Vector3()));
  assert(Math.abs(head.x - seat.x) < 0.21 && Math.abs(head.z - seat.z) < 0.38, slot + " head off seat");
  assert(head.y > 1.8 && head.y < 2.44, slot + " head outside cab window: " + head.y);
}
assert(truck.npcDriver === crew[0]);
truck.v = 0;
const cand = { kind: "vehicle", t: truck, layers: ["vehicle"], d: 1.8 };
const action = C.interactions.listOf(cand).find(r => r.opt.id === "car-jack");
assert(action && C.interactions.fireOn(cand, action.opt));
const job = C.pullOut.busy(truck);
assert(job, "car-jack must use the door extraction job");
const shots = [0, 0], raised = [0, 0], steps = [0, 0], hostility = [0, 0], beats = new Set();
let tookAt = 0, contact = 0;
const tracer = C.tracer;
C.tracer = function (from, to, opts) {
  const i = crew.indexOf(opts?.shooter);
  if (i >= 0) {
    assert(!crew[i].inCar && !crew[i].char.sitting, "shot from seated body");
    assert([from.x, from.y, from.z, to.x, to.y, to.z].every(Number.isFinite));
    shots[i]++;
  }
  return tracer.apply(this, arguments);
};
for (let frame = 0; frame < 10 / dt; frame++) {
  tick();
  const beat = C.moves.carBeat(P);
  if (beat) beats.add(beat);
  if (C.verbs.touchOf(P, "car-collar")?.posed) contact += dt;
  assert(visible(vis), "truck vanished");
  for (const [i, p] of crew.entries()) {
    assert(C.cityPeds.includes(p) && !p.dead && visible(p.group), slots[i] + " disappeared on frame " + frame);
    const step = C.moves.carBeat(p);
    if (step) {
      steps[i]++;
      assert(p.group.parent === root);
      assert(p.group.getWorldPosition(new T.Vector3()).distanceTo(p.pos) < 0.002);
    }
    if (p.rage === C.city.playerActor || p.rage === P) hostility[i]++;
    if (p._gd?.aimW > 0.8 && visible(p._weaponProp)) raised[i]++;
  }
  if (P.driving && !C.boarding.playerCar()) {
    if (!tookAt) tookAt = frame + 1;
    if ((frame + 1 - tookAt) * dt > 1 && shots.every(Boolean) && raised.every(Boolean)) break;
  }
  if (P.dead) break;
}
print(JSON.stringify({ steps, contact, beats: [...beats], victims: job.victims.length, tookAt, shots, raised, hostility,
  armed: crew.map(p => p.armed), ammoSpent: crew.map((p, i) => startAmmo[i] - p.ammo), state: crew.map(p => p.state) }));
assert(job.victims[0] === crew[0] && steps.every(Boolean) && contact > 0.07);
assert(tookAt && P._vehicle === truck && !C.pullOut.busy(truck));
assert(truck.armoredGuardsOut && truck.armoredGuards.length === 2);
assert.equal(C.cityCops.filter(c => c.armoredGuard).length, 0, "no replacement cops");
for (const [i, p] of crew.entries()) {
  assert(truck.armoredGuards.includes(p) && !p.inCar && !p.char.sitting && !p._npcAttached);
  assert(!C.carSeats.seatOf(truck, p));
  assert(hostility[i] && raised[i], slots[i] + " must target the thief and visibly raise a gun");
}
assert(shots.every((count, i) => count > 0 && crew[i].ammo < startAmmo[i]), "both guards must fire real rounds");

assert(truck.stolen && !truck.owned && truck.armoredHaul > 0);
const { armoredHaul, armoredHull } = truck;
assert(C.cityContinueSave());
const saved = JSON.parse(localStorage.getItem(key));
print(JSON.stringify({ hp: saved.lastPos.hp, model: saved.lastPos.seat?.car?.name, haul: armoredHaul, hull: armoredHull }));
assert.equal(saved.lastPos.seat?.car?.name, truck.model.name);
C.cityArmored.reset();
C.cityVehiclesReset();
C.cityScrapCar(truck);
P.driving = false; P._vehicle = null;
resume();
const back = P._vehicle;
print(JSON.stringify({ driving: P.driving, recycled: back === truck, armedTruck: back?.armoredTruck, stolen: back?.stolen, owned: back?.owned, count: back?.armoredGuards?.length }));
assert(P.driving && back !== truck && back.armoredTruck && back.stolen && !back.owned);
assert.equal(back.armoredHaul, armoredHaul);
assert.equal(back.armoredHull, armoredHull);
assert(!back.armoredGuards.length && !C.pullOut.occupantOf(back, "shotgun"), "duplicate guards on Continue");
// No cash roll or repeat crime when the same route is resumed again.
let wantedAgain = 0;
C.cityCrime = () => wantedAgain++;
for (const amount of [51750, armoredHaul]) {
  const c = P._vehicle;
  c.armoredHull = 644;
  C.cityTill.take(c, {max:amount, by:"player"});
  const balance = C.cityTill.holds(c,{}).amount;
  assert.equal(balance, amount === 51750 ? armoredHaul - amount : 0);
  assert(C.cityContinueSave());
  C.cityArmored.reset(); C.cityVehiclesReset(); C.cityScrapCar(c);
  P.driving = false; P._vehicle = null;
  resume();
  assert.equal(C.cityArmored.trucks().length,1);
  assert.equal(C.cityTill.holds(P._vehicle,{}).amount,balance);
  assert.equal(P._vehicle.armoredHull,644);
  assert.equal(P._vehicle.armoredGuards.length,0);
  assert.equal(wantedAgain,0);
  print({balance, hull:P._vehicle.armoredHull, wantedAgain});
}
