// Exercise the production city/Frontier damage path without a renderer or network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const events = [];
const game = { mode: "city" };
const log = { damage(...args) { events.push(args); } };
const C = { game, onUpdate() {}, playLog: log };
const THREE = { Raycaster: class {}, Vector3: class {} };
vm.runInNewContext(readFileSync(new URL("../src/city/death.js", import.meta.url), "utf8"),
  { window: { CBZ: C, THREE }, THREE, addEventListener() {} });
C.cityKillPlayer = () => { C.player.dead = true; C.player.hp = 0; };

function fresh(hp = 200) {
  events.length = 0;
  C.player = { hp, maxHp: 200, pos: { x: 0, y: 0, z: 0 } };
}
function hurt(dmg, reason, by, hit, nonlethal = false) {
  C.cityHurtPlayer(dmg, 4, 3, reason, false, by, nonlethal, hit);
}
const mob = { _mob: 7, id: 423, name: "Private test name" };
const police = { kind: "cop", _mob: 7 };
const cases = [
  ["unclassified", null, null, 0, 0],
  ["beaten in the street", mob, { kind: "kick" }, 1, 1],
  ["stabbed", { kind: "civilian" }, { kind: "stab" }, 2, 4],
  ["gunned down", police, { kind: "bullet" }, 3, 2],
  ["shot", { armyUnit: true }, { kind: "bullet" }, 3, 3],
  ["shot", { netKind: "player" }, { kind: "bullet" }, 3, 5],
  ["bitten", { kind: "dog" }, null, 4, 6],
  ["car crash", null, null, 5, 7],
  ["run over", mob, { car: {}, speed: 7 }, 5, 1],
  ["caught in an explosion", null, null, 6, 0],
  ["fell", null, null, 7, 8],
  ["burned in the car", null, null, 8, 8],
  ["drowned", null, null, 9, 8],
  ["hit by a bottle", null, null, 10, 1],
];
for (const [why, by, hit, kind, source] of cases) {
  fresh();
  hurt(10, why, by, hit);
  assert.deepEqual(events, [[kind, source, 6, 194]], why);
}

C.FRONTIER = true;
C.vitals = { cuffable: () => false, blunt() {}, wound() {}, hitPoint: () => "body" };
fresh();
for (const power of [10, 12, 11]) hurt(power, "beaten in the street", mob, { kind: "fist" });
assert.deepEqual(events.map(e => Math.round(e[3])), [194, 187, 180]);
assert.equal(events[0][2], 6);
assert.ok(Math.abs(events[1][2] - 7.2) < 1e-9);
assert.ok(events.every(e => e.length === 4 && e.every(Number.isFinite)));
fresh(4);
hurt(20, "beaten", mob, { kind: "fist" });
hurt(20, "beaten", mob, { kind: "fist" });
assert.deepEqual(events, [[1, 1, 3, 1]]);
fresh(5);
hurt(20, "shot", police, { kind: "bullet" });
assert.deepEqual(events, [[3, 2, 4, 1]]);
fresh(5);
hurt(20, "car crash", null, null, true);
assert.deepEqual(events, [[5, 7, 4, 1]]);
fresh(5);
hurt(9999, "car crash");
hurt(12, "shot", police);
assert.deepEqual(events, [[5, 7, 5, 0]]);

fresh();
C.player._armor = 4;
hurt(20, "gunned down", police);
assert.deepEqual(events, [[3, 2, 8, 192]]);
fresh();
game.invuln = 1;
hurt(20, "shot", police);
game.invuln = 0;
C.cityGuardHurt = () => 0;
hurt(20, "beaten", mob);
delete C.cityGuardHurt;
C.cityVehicleArmorHit = () => 0;
hurt(20, "shot", police);
assert.equal(C.player.hp, 200);
assert.deepEqual(events, []);
C.cityVehicleArmorHit = () => 10;
hurt(20, "shot", police, { kind: "bullet" });
assert.deepEqual(events, [[3, 2, 6, 194]]);
delete C.cityVehicleArmorHit;
fresh();
hurt(0, "fell");
assert.equal(C.player.hp, 200);
assert.deepEqual(events, []);
game.mode = "survival";
hurt(10, "fell");
assert.deepEqual(events, []);
game.mode = "city";
C.playLog = undefined;
hurt(10, "fell");
C.playLog = { damage() { throw Error("optional logger failed"); } };
hurt(10, "fell");
assert.equal(C.player.hp, 182);
console.log("PASS city and Frontier damage types, numeric source, HP floors, mitigation and logging isolation");
