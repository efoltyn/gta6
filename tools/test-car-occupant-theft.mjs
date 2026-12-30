// Exercise real person cards, target transfer during a reach, and a real
// traffic occupant being extracted before the hands can reach his pockets.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const { CBZ: C, THREE: T, print } = loadGame({ frontier, device: frontier ? "phone" : "desktop" });
const I = C.interactions, root = new T.Group(), P = C.player;
C.scene.add(root);
Object.assign(C.game, { mode: "city", state: "playing", cityHolstered: true });
P.pos.set(91.5, 0, 0);
C.playerChar.group.position.copy(P.pos);
C.camera.position.set(94, 2, -4);
C.city.arena = { root, roads: [], lots: [], shopLots: [], groundHeightAt: () => 0 };
C.cityWorldEnsure();
const dt = 1 / 30;
const sync = C.updaters.find(u => u.order === 38 && String(u.fn).includes("syncOccupants")).fn;
const car = C.cityMakeCar(90, 0, 0, false, C.cityEcon.carByName("Bison Vista"), 0.1);
C.cityMaterializeCar(car);
car.locked = false;
sync(dt); sync(dt);
// Ambient promotion now spans several frames. Request the actual driver
// through the same immediate path used when an occupant is targeted.
C.carOccupantsReal(car, "driver");
const driver = C.pullOut.occupantOf(car, "driver");
assert(driver?.inCar === car && driver._occCar === car, "need actual promoted driver");
const person = (p, gunpoint = false) => ({ t: p, kind: gunpoint ? "ped:gunpoint" : "ped", layers: ["ped:civ", "ped"], d: 1, gunpoint });
const walk = (opt, out) => {
  out.set(opt.id, opt);
  for (const child of opt.next?.() || []) walk(child, out);
};
function buttons(p, gunpoint) {
  const cand = person(p, gunpoint), out = new Map();
  for (const row of I.listOf(cand)) walk(row.opt, out);
  return out;
}
function blocked(p) {
  for (const aim of [false, true]) {
    const all = buttons(p, aim);
    for (const id of ["to-rob", "ped-mug", "ped-pickpocket", "gp-rob", "ped-shakedown", "guard-card", "milli-shakedown"])
      assert(!all.has(id), id + " shown while seated");
  }
}
let gun = false;
C.cityCurrentWeapon = () => gun ? { gun: true } : null;
C.cityHasGun = () => gun;
const exercise = p => {
  gun = false; blocked(p);
  gun = true; blocked(p);
  gun = false;
  assert.equal(C.cityRobPed(p), null);
  C.cityMugPayout(p);
  assert(!p.robbed);
};
exercise(driver);
assert(I.listOf({ kind: "vehicle", t: car, layers: ["vehicle"], d: 1.5 }).some(r => r.opt.id === "car-jack"));
const out = C.cityPullOccupant(car, "driver", C.city.playerActor, { cop: true });
assert(out.includes(driver));
let frames = 0;
while (C.moves.carBeat(driver) && frames < 120) {
  blocked(driver);
  C.now += 1000 * dt;
  C.moves.postureTick(dt);
  frames++;
}
assert(frames > 1 && frames < 120);
assert(!C.cityPocketsBlocked(driver));
// The interaction card offers one theft action per side of the target.
function theftActions(p) {
  const yaw = p.group.rotation.y, front = Math.atan2(P.pos.x - p.pos.x, P.pos.z - p.pos.z);
  p.group.rotation.y = front;
  const face = buttons(p);
  p.group.rotation.y = front + Math.PI;
  const back = buttons(p);
  p.group.rotation.y = yaw;
  assert(face.has("ped-mug") && !face.has("ped-pickpocket"));
  assert(back.has("ped-pickpocket") && !back.has("ped-mug"));
  return new Map([...face, ...back]);
}
theftActions(driver);

const mark = { pos: new T.Vector3(90, 0, 0), name: "Vic", group: new T.Group(), hp: 100, cash: 278, valuables: ["Watch"] };
for (const gang of [null, "rivals"]) {
  mark.gang = gang;
  const before = theftActions(mark);
  assert(before.has("ped-mug") && before.has("ped-pickpocket"));
  gun = true;
  assert(buttons(mark, true).has("gp-rob"));
  gun = false;
  for (const flags of [{ inCar: car }, { inCar: true }, { _occCar: car }, { _cbzSeat: { veh: car } }, { _cbzArc: { veh: car } }]) {
    Object.assign(mark, flags);
    exercise(mark);
    for (const id of ["ped-mug", "ped-pickpocket"]) {
      const opt = before.get(id);
      if (opt.fn) opt.fn();
      else assert.equal(I.fireOn(person(mark), opt), false);
    }
    for (const key of Object.keys(flags)) delete mark[key];
    assert.equal(mark.cash, 278);
    assert.deepEqual(mark.valuables, ["Watch"]);
  }
}
// Simulate stepping into the car between reaching and actually taking.
let done;
C.verbs.mug = (a, p, o) => { done = o.onOutcome; return {}; };
C.verbs.dip = (a, p, o) => { done = () => { o.onOutcome(); o.onEnd(); }; return {}; };
for (const id of ["ped-pickpocket", "ped-mug"]) {
  done = null;
  const opt = theftActions(mark).get(id);
  if (opt.fn) opt.fn(); else I.fireOn(person(mark), opt);
  assert.equal(typeof done, "function", id);
  mark.inCar = car;
  done();
  assert(!mark._dipping && !mark.robbed && !mark.alarmed);
  assert.equal(mark.cash, 278);
  assert.deepEqual(mark.valuables, ["Watch"]);
  mark.inCar = null;
}
assert.equal(C.cityRobPed(mark).cash, 278);
assert.equal(mark.cash, 0);
print({ frontier, frames, driver: "pockets unlock after pullout", civAndGang: "stale taps and delayed reach blocked" });
