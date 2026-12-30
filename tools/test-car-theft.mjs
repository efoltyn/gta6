// Exercise the actual interaction, traffic seat, two animated rigs, door,
// arm solver and control transfer together. Run with and without --frontier.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const phone = process.argv.includes("--phone");
const { CBZ: C, THREE: T, print } = loadGame({ frontier, device: phone ? "phone" : "desktop" });
Object.assign(C.game, { mode: "city", state: "playing" });
const P = C.player, ch = C.playerChar, root = new T.Group();
C.scene.add(root);
C.city.arena = { root, lots: [], roads: [], shopLots: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500, groundHeightAt: () => 0 };
C.cityWorldEnsure();
const update = (order, token) => {
  const u = C.updaters.find(u => u.order === order && String(u.fn).includes(token));
  assert(u, token);
  return u.fn;
};
const sync = update(38, "syncOccupants");
// Include both crowd passes. Testing only the posture controller misses a
// separation shove after every frame of an otherwise smooth extraction.
const tick = [update(11.5, "stepKicks"), update(33.4, "PO.tick"), update(33.45, "pArc"), update(33.5, "stepKeptDoors"),
  sync, update(38, "cityList"), C.moves.postureTick, C.verbs.touchUpdate,
  update(86, "conds.length"), update(92, "partPass")];
const dt = phone ? 1 / 30 : 1 / 60;
function advance(d = dt) {
  C.now = (C.now || 0) + d * 1000;
  for (const fn of tick) fn(d);
}
let x = 80;
function make({ opposite = false, locked = false, empty = false } = {}) {
  x += 10;
  const yaw = opposite ? 1.23 : 0, side = opposite ? -1.5 : 1.5;
  P.pos.set(x + side * Math.cos(yaw), 0, -side * Math.sin(yaw));
  C.keys.w = false;
  ch.group.position.copy(P.pos);
  C.camera.position.set(x + 4, 2, -4);
  const name = "Bison Vista";
  const car = empty ? C.cityAddParkedCar(x, 0, yaw, { modelName: name }) :
    C.cityMakeCar(x, 0, yaw, false, C.cityEcon.carByName(name), 0.1);
  C.cityMaterializeCar(car);
  car.locked = locked;
  sync(dt); sync(dt);
  const driver = car.occ?.seats.find(st => st.slot === "driver")?.ped;
  if (empty) assert(!driver);
  else {
    assert(driver, "test needs a promoted driver");
    driver.armed = false; driver.aggr = 0;
  }
  const cand = { kind: "vehicle", layers: ["vehicle"], t: car, d: 1.5 };
  const id = empty ? "car-boost" : "car-jack";
  const pick = () => C.interactions.listOf(cand).find(o => o.opt.id === id);
  const opt = pick()?.opt;
  assert(opt, "expected " + id);
  assert.equal(pick().label, empty ? "Drive" : "Pull out");
  const pin = C.prisonPrompt, visible = C.prisonPromptVisible;
  let offered;
  C.prisonPrompt = (key, action, label) => { if (key === "car-door") offered = label; };
  C.prisonPromptVisible = key => key === "car-door";
  update(33.3, "doorCar")(dt);
  if (!opposite) {
    assert.equal(offered, empty ? "Drive" : "Pull out");
    assert(!C.interactions.cardOf(cand)?.set.some(v => v.id === id), "duplicate driver action");
    C.prisonPromptVisible = () => false;
    assert(C.interactions.cardOf(cand)?.set.some(v => v.id === id), "missing fallback");
  }
  C.prisonPrompt = pin; C.prisonPromptVisible = visible;
  return { car, driver, pick, start: () => C.interactions.fireOn(cand, opt) };
}
{
  const { car, start, pick } = make();
  car.v = 8;
  assert(!pick() && !C.cityEnterVehicle(car, { seat: "driver" }));
  car.v = 0;
  assert(start());
  advance();
  car.v = 8; advance(); car.v = 0;
  assert(!P.driving && !P._doorArc && !C.pullOut.busy(car) && !C.boarding.playerCar(), "escaped driver");
  assert(C.pullOut.occupantOf(car, "driver"));
}
function run(opts) {
  const { car, driver, start, pick } = make(opts);
  assert(start() && C.boarding.takingWheel());
  assert(!pick(), "a second theft must not appear mid-move");
  assert.equal(C.boarding.playerCar(), car);
  const v = car.group.userData.carVisual;
  const door = v._cbzDoorRig.doors.find(d => d.userData.carDoor.id === C.boarding.seatById(car, "driver").doorId);
  const prev = P.pos.clone(), local = new T.Vector3();
  const beats = new Set();
  let gap = Infinity, fastest = 0, contact = 0, corner = false, open = 0, fullyOpen = false;
  let elapsed = 0;
  for (let i = 0; i < 12 / dt; i++) {
    const d = phone && i % 31 === 11 ? 0.066 : dt;
    if (i === 2) {
      C.keys.w = true;
      assert.equal(C.moves.skip(P, 4), false);
      C.cityEnterVehicle(car, { seat: "driver" });
    }
    if (i === 7) C.keys.w = false;
    advance(d); elapsed += d;
    const beat = C.moves.carBeat(P), exit = C.moves.carBeat(driver), job = C.pullOut.jobOf(P);
    if (beat) beats.add(beat);
    if (exit) beats.add(exit);
    car.group.updateMatrixWorld(true);
    assert(car.group.visible && v.visible && v.matrixWorld.elements.every(Number.isFinite));
    if (beat) {
      fastest = Math.max(fastest, prev.distanceTo(P.pos) / d);
      if (beat === "cwalk" && opts.opposite) {
        v.worldToLocal(local.copy(P.pos));
        if (Math.abs(local.x) < .85) {
          assert(Math.abs(local.z) > car.group.userData.vehicleDims.length / 2, "walk through car");
          corner = true;
        }
      }
    }
    prev.copy(P.pos);
    if (job?.phase === "smash") assert(!(door._cbzOpenT > .001));
    const t = door._cbzOpenT || 0;
    assert(Math.abs(t - open) <= 6.3 * d + .02, "door snapped " + open + " to " + t);
    open = t; fullyOpen ||= t > .99;
    if (C.verbs.touchOf(P, "car-collar")?.posed) contact += d;
    if (driver && (exit || beats.has("aout"))) {
      assert(driver.group.parent === root, "detached driver still rides with the car");
      assert(driver.group.getWorldPosition(local).distanceTo(driver.pos) < .001, "driver rendered away from logical position");
    }
    if (exit) {
      for (const a of [P, driver]) {
        assert(Math.hypot(a.pos.x - a._pz.x, a.pos.z - a._pz.z) < .001, "collision moved actor off door pose");
      }
      assert(!car.ai && !P.driving && !driver._npcAttached && driver.group.visible && !driver._spawnHidden);
      assert.equal(beat, "cwait");
      assert(t > .95);
      gap = Math.min(gap, Math.hypot(P.pos.x - driver.pos.x, P.pos.z - driver.pos.z));
    }
    if (!C.boarding.playerCar()) break;
  }
  assert(P.driving && P._vehicle === car && !P._doorArc && !C.pullOut.busy(car));
  assert(fullyOpen && open === 0 && !car._jackDone);
  assert(fastest < 6, "player jump at " + fastest);
  assert(!opts.opposite || corner);
  assert.equal(!!car._pullSmashed, !!opts.locked);
  const expected = ["cpull", "cswing", "cin"];
  if (driver) {
    expected.push("cwait", "aout", "astep");
    assert(contact > .07, "collar never held " + contact);
    assert(gap > .4, "body overlap " + gap);
  }
  for (const beat of expected) assert(beats.has(beat), beat);
  print(JSON.stringify({ frontier, phone, ...opts, seconds: +elapsed.toFixed(2), contact: +contact.toFixed(3), minGap: driver ? +gap.toFixed(3) : null, peakSpeed: +fastest.toFixed(2) }));
  C.cityExitVehicle();
  for (let i = 0; i < 2.3 / dt; i++) advance();
  assert(!P.driving && !P._doorArc && !ch.sitting && !C.boarding.playerCar());
}
run({});
run({ opposite: true, locked: true });
run({ empty: true });
