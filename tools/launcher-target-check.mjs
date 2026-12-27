#!/usr/bin/env node
// Run once for the Gang City desktop and with --frontier for the phone.
// The game owns the map, rigs, ordnance pool, projectile motion and impacts.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { loadGame, ROOT } from "./lib/city-node.mjs";

globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} arc() {} rect() {} };
const frontier = process.argv.includes("--frontier");
const G = loadGame({ frontier, device: frontier ? "phone" : "desktop" });
const { CBZ: C, THREE } = G;
assert.equal(!!C.FRONTIER, frontier);
assert.equal(!!C.touchMode, frontier);
// Only load the two vehicles that the streamed base would request.
for (const id of ["unitkit", "manifest", "kit/vehicle", "kit/hull", "kit/loft", "vehicles/m270_mlrs", "vehicles/patriot_launcher"]) {
  const file = path.join(ROOT, "src/units", id + ".js");
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
const form = document.getElementById("fullMapCoords");
form.elements = { x: {}, z: {} };
form.reset = () => { form.elements.x.value = form.elements.z.value = ""; };
const readout = document.getElementById("fullMapReadout");
const launch = document.getElementById("fullMapLaunch");
C.game.mode = "city";
C.game.state = "playing";
C.city.arena = {
  minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000,
  root: new THREE.Group(), roads: [], lots: [], shopLots: [], groundHeightAt: () => 0,
};
C.player.pos.set(0, 0, 0);
const tick = C.updaters.find(u => u.order === 11.6).fn;
const fly = C.updaters.find(u => u.order === 42 && u.fn.toString().includes("updateMissiles")).fn;
const audit = C.cityPatriotMissileAudit;
const map = C.fullMap;
// The stub page stores markup but doesn't parse buttons. Capture the real
// vehicle panel's Target handler for a touch tap and the map's M handler.
const watch = C.always.find(u => u.order === 97 && u.fn.toString().includes("rideMode"))?.fn;
const buttons = document.createElement("div"), target = document.createElement("button");
const append = document.body.appendChild;
document.body.appendChild = function (el) {
  if (el.id === "tveh") {
    const query = el.querySelector;
    el.querySelector = k => k === "#tvBtns" ? buttons : query(k);
  }
  return append.call(this, el);
};
buttons.querySelector = k => buttons.innerHTML.includes('id="' + k.slice(1) + '"') ?
  (k === "#tvTarget" ? target : document.createElement("button")) : null;
target.addEventListener = (name, fn) => { target[name] = fn; };
const openBoard = () => {
  if (frontier) {
    watch();
    assert.match(buttons.innerHTML, /tvTarget/);
    assert.equal(buttons.innerHTML.includes("tvFire"), C.cityArmorFireMode() === "mlrs");
    target.touchend({ preventDefault() {} });
  } else {
    const [, keydown] = G.listeners.find(([event, fn]) => event === "keydown" && fn.toString().includes("map.toggle()"));
    keydown({ key: "m", code: "KeyM", preventDefault() {} });
  }
  assert.ok(map.active);
};
const frames = (n, update = tick) => { for (let i = 0; i < n; i++) update(1 / 30); };
const gps = map.points.city = { x: -560, z: -450, label: "Home" };
const drive = (id, x) => {
  const truck = C.citySpawnMilitaryUnit(id, x, 0, 0);
  assert.ok(truck && C.cityDriveArmor(truck));
  return truck;
};
const review = (x, z, rounds) => {
  assert.ok(map.pickSpot(x, z));
  assert.equal(form.elements.x.value, String(x));
  assert.equal(form.elements.z.value, String(z));
  assert.equal(launch.disabled, false, readout.textContent);
  assert.equal(launch.textContent, "Review");
  assert.equal(map.pickConfirm(), false);
  assert.match(readout.textContent, rounds);
  assert.equal(launch.textContent, "Launch");
  assert.equal(map.pickConfirm(), false, "an immediate double tap cannot launch");
  G.clock.skew += 500;
};
const reject = (x, z, reason) => {
  map.pickSpot(x, z);
  assert.equal(launch.disabled, true);
  assert.match(readout.textContent, reason);
  assert.equal(map.pickConfirm(), false);
};
const truck = drive("m270_mlrs", 0);
openBoard();
assert.equal(map.picking().title, "HIMARS");
assert.equal(form.hidden, false);
assert.equal(map.picking().x, null);
assert.equal(C.cityArmorFire(), false);
reject(50, 0, /250/);
reject(1800, 0, /1600/);
reject(4000, 0, /Outside/);
review(700, 20, /6 rockets/);
map.close();
frames(100);
assert.equal(audit().launches, 0);
assert.ok(map.open());
review(700, 20, /6 rockets/);
truck._loading = true;
assert.equal(map.pickConfirm(), false);
assert.match(readout.textContent, /Loading/);
truck._loading = false;
review(700, 20, /6 rockets/);
assert.equal(map.pickConfirm(), true);
assert.ok(C.cityArmorStatus().queued);
assert.equal(C.cityArmorFire(), false, "no double order while turning");
truck.unit.veh.vs.firepower = true;
tick(1 / 30);
assert.equal(C.cityArmorStatus().queued, false);
assert.equal(audit().launches, 0);
truck.unit.veh.vs.firepower = false;
truck.unit.rig.jammed = false;

assert.ok(map.open());
review(700, 20, /6 rockets/);
assert.equal(map.pickConfirm(), true);
assert.equal(audit().launches, 0, "a previous firing angle must not count");
frames(210);
assert.equal(truck.unit.rig.left, 0);
const flight = audit();
assert.equal(flight.liveRoutes, 6);
assert.equal(flight.live.munition, "mlrs");
assert.equal(flight.impacts, 0);
assert.ok(flight.lastFlight.from.y > 2);
assert.ok(Math.hypot(flight.lastFlight.to.x - 700, flight.lastFlight.to.z - 20) < 18);
assert.equal(map.waypoint("city"), gps);
frames(360, fly);
assert.equal(audit().impacts, 6);
assert.equal(audit().liveRoutes, 0);
assert.ok(map.open());
reject(700, 20, /Empty/);
C.cityExitArmor();
assert.equal(map.active, false);
if (frontier) watch();

const patriot = drive("patriot_launcher", 30);
openBoard();
assert.equal(map.picking().title, "PATRIOT");
reject(40, 0, /25/);
review(-850, 0, /1 missile/);
assert.equal(map.pickConfirm(), true);
frames(300);
assert.equal(patriot.unit.rig.left, 11);
assert.equal(audit().live.munition, "pac3");
assert.equal(audit().lastFlight.to.x, -850);
frames(360, fly);
assert.equal(audit().impacts, 7);
C.cityExitArmor();

const direct = drive("m270_mlrs", 60);
C.cam.pitch = 0.55;
assert.ok(C.cityArmorFire());
for (let i = 0; i < 180 && !audit().live; i++) tick(1 / 30);
assert.equal(direct.unit.rig.left, 5);
assert.ok(Math.abs(audit().lastFlight.to.z - 250) < 1e-6, "direct aim ignores GPS");
C.keys.w = true;
frames(60);
C.keys.w = false;
assert.equal(direct.unit.rig.left, 5, "driving away stops the ripple");
assert.equal(map.waypoint("city"), gps);
C.cityExitArmor();
G.print((frontier ? "Frontier phone" : "Gang City desktop") + " · 6 HIMARS impacts, 1 Patriot impact, direct fire and cancellation passed");
