// Run with node tools/general-command-check.mjs [city|frontier].
// Real mission, service, phone, order, flight and ordnance ticks. The fixture
// supplies a bare scene and selects coordinates in place of map pointer input.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadGame } from "./lib/city-node.mjs";

if (!process.argv[2]) {
  for (const game of ["city", "frontier"]) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), game], { stdio:"inherit" });
  }
  process.exit(0);
}
const frontier = process.argv[2] === "frontier";
globalThis.Request = class BrowserRequest extends Request {
  constructor(url, opts) { super(typeof url === "string" ? new URL(url, "http://localhost/") : url, opts); }
};
const G = loadGame({ frontier, device:frontier ? "phone" : "desktop" });
const { CBZ:C, THREE } = G, { factions:F, player:P, warroom:W, phoneApps:phone } = C;
performance.now = () => G.clock.skew + 1; // wall clock for strategic.js, including under hitstop
const soldier = frontier ? { organization:"army:frontier7", _land:7 } : { organization:"military" };
const us = frontier ? "frontier7" : "republic", other = frontier ? "frontier5" : "kesh";
C.game.mode = "city";
C.game.state = "playing";
C.city.arena = { root:new THREE.Group(), lots:[], center:{ x:0, z:0 } };
if (frontier) C.frontier._bases.lay(C.frontier.bases[7]);
else C._militaryBase = { center:{ x:-3160, z:-2350 }, minX:-3400, maxX:-2920, minZ:-2600, maxZ:-2100 };
const tick = part => C.updaters.find(u => String(u.fn).includes(part)).fn;
const missionTick = tick("refocus(true)"), duty = tick("servedT +=");
const fly = tick("updateFlights(dt)"), fall = tick("b._lastMs");
const command = () => phone.contacts().find(c => c.id === "army-command");
const authorized = (country = null) => {
  assert.equal(C.armyStrikeCountry("strike"), country);
  assert.equal(C.armyStrikeCountry("bunker"), country);
  assert.equal(C.armyStrikeCountry("bomber"), country);
  assert.equal(C.armyStrikeCountry("nuke"), null);
  assert.equal(W.nation(), null);
  assert.equal(command()?.name, country ? "Command" : undefined);
};

// Wear the uniform, then join, complete real sweep contracts, and report
// in. No saved rank or forced promotion is supplied to either game.
P.milRank = "general";
authorized();
assert(C.cityArmyPost(soldier));
assert.equal(F.militaryCountry(), us);
authorized();
for (let n = 1; n <= 10; n++) {
  C.cityOrders.refresh();
  const m = C.mission.take("army:sweep");
  assert(m && !m.inert);
  for (const {at:[x,z]} of m.def.stages) {
    if (frontier) assert.equal(C.frontier.baseAt(x,z), 7);
    P.pos.set(x,0,z);
    missionTick(1/30);
  }
  assert.equal(F.membership("army").credits.orders, n);
}
duty(1199);
assert.equal(F.rank("army"), "lieutenant");
authorized();
duty(1);
assert.equal(C.cityArmyPost({ organization:"army:" + other }), false);
authorized();
assert(C.cityArmyPost(soldier));
assert.equal(F.rank("army"), "general");
P.pos.set(-800,0,-500);
authorized(us);
assert.equal(W.pick("nuke").ok, false);
assert.equal(W.order("strike", { nation:other, general:true, target:{ x:1,z:2 } }).ok, false);
if (frontier) {
  C.frontier.realm.row(7).over = 1;
  authorized();
  C.frontier.realm.row(7).over = null;
}
authorized(us);
const save = JSON.parse(JSON.stringify(F.serialize()));
const { x,z } = frontier ? C.frontier.bases[7].at(28,33) : { x:35, z:40 };
let picker;
C.fullMap.pick = options => { picker = options; return true; };
function request() {
  picker = null;
  const c = phone.call("army-command");
  assert(c?.choices.some(a => a.id === "strike"));
  assert(c.choices.every(a => ["strike", "bunker", "bomber"].includes(a.id)));
  const result = phone.choose("strike");
  phone.hangup();
  assert(result?.ok, JSON.stringify(result));
  assert(picker);
  assert.equal(picker.validateAt(x,z), "");
}
request();
F.leave("army");
authorized();
assert(picker.validateAt(x,z));
picker.onPick(x,z);
assert.equal(C.cityStrikeFlights().length, 0);
F.apply(save);
authorized(us);

const orders = [], impacts = [];
C.presidency.on("airstrike-ordered", event => orders.push(event));
C.presidency.on("airstrike", event => impacts.push(event));
// A two-jet squadron has to return before it can take a second order.
// Expending the last two jets cannot interfere with another nation's fleet.
C.polwar.militaryOf(us).planes = 0;
phone.call("army-command");
assert.equal(phone.choose("strike").ok, false);
phone.hangup();
assert.equal(orders.length, 0);
C.polwar.militaryOf(us).planes = 2;
const ready = id => W.canStrike({ nation:id, target:{x,z} }).ok;
function launch() {
  request();
  assert.equal(C.cityStrikeFlights().length, 0);
  picker.onPick(x,z);
  const [flight] = C.cityStrikeFlights();
  assert.equal(flight.data.warroom, us);
  assert.equal(flight.jets.length, 2);
  assert.deepEqual([flight.tx, flight.tz], [x,z]);
  assert.equal(ready(us), false);
  assert.equal(ready(other), true);
  assert.equal(C.cityAirServices().strikeCD, 0);
  return flight;
}
const flight = launch();
assert.equal(orders.length, 1);
assert.equal(impacts.length, 0);
let firstHit = null;
for (let i = 1; i <= 1800 && !flight.finished; i++) {
  G.clock.skew += 1000/30;
  fall(1/30);
  fly(1/30);
  assert.equal(impacts.length, flight.hits ? 1 : 0);
  if (flight.hits && !firstHit) firstHit = flight.t;
}
assert(flight.finished);
assert.equal(impacts[0].attacker, us);
assert.equal(impacts[0].sortie, orders[0].sortie);
assert.equal(flight.hits, flight.total);
assert.equal(ready(us), true);
assert.equal(C.cityStrikeFlights().length, 0);
G.print(process.argv[2], "Command", flight.data.warroom, flight.jets.length, flight.airframe,
  flight.hits + " impacts, first at " + firstHit.toFixed(2) + "s, available again at " + flight.t.toFixed(2) + "s");
launch();
C.cityClearPlayerAir();
assert.equal(C.cityStrikeFlights().length, 0);
assert.equal(ready(us), true, "teardown retained a flight reservation");
F.expel("army");
authorized();
assert(C.cityArmyPost({ organization:"army:" + other }));
assert.equal(F.membership("army").credits.orders, 0);
assert.equal(F.membership("army").credits.served, 0);
assert.equal(G.errors.length, 0, JSON.stringify(G.errors.slice(0,2)));
G.print("PASS", process.argv[2], "earned commission, dispatch, return, teardown, transfer");
