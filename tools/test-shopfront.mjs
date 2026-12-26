// node tools/test-shopfront.mjs — actual desktop and phone card resolution, no renderer.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const opened = [];
const CBZ = {
  game: { state: "playing" }, player: { pos: { x: -17, y: 0, z: 0 } },
  onUpdate() {}, onThirdDriving() {}, onAlways() {}, cityOpenStock(key) { opened.push(key); return true; },
};
const env = vm.createContext({ window: { CBZ }, console, addEventListener() {} });
const load = name => vm.runInContext(readFileSync(new URL("../src/city/" + name + ".js", import.meta.url), "utf8"), env, { filename: name });
load("interactions");
const I = CBZ.interactions, register = I.registerZone;
let zone;
I.registerZone = z => { if (z.kind === "shopfront") zone = z; return register(z); };
load("interact");
const chain = { x: -12, z: 0, lot: { name: "Coffee", count: 3, sym: "BEAN", id: "coffee" } };
const indie = { x: -10, z: 0, lot: { name: "Hats", count: 1, sym: null, id: "hats" } };
let locations = [chain, indie];
CBZ.businessDirectory = { locations: () => locations, forLot: lot => lot };
const find = (x, flags) => zone.find(x, 0, { ...I.ctx(), ...flags });
assert.equal(find(-18), null);
assert.equal(find(-17), chain);
assert.equal(find(-17, { driving: true }), null);
assert.equal(find(-17, { gunDrawn: true }), null);
assert.equal(find(-17, { pos: { y: 5 } }), null);
function check(t, title, action) {
  const c = { t, zone, kind: zone.kind, src: zone, layers: [], base: zone.prio, d: 2 };
  for (const kind of ["housedoor", "counter"]) {
    const other = { t: { x: t.x, z: t.z }, kind, zone: {}, base: 1, d: 2 };
    const result = I.pickFrom([c, other], c, 1, 0, t.x - 2, t.z, false, () => [{ key: "e" }]);
    assert.equal(result.pick, other);
  }
  assert.equal(I.titleOf(c), title);
  assert.equal(I.listOf(c)[0].key, "e");
  const phone = I.cardOf(c);
  assert.equal(phone.name, title);
  assert.equal(phone.set[0].label, action);
  phone.set[0].fn();
}
check(chain, "Coffee · Chain · $BEAN", "Stock");
chain.lot.demolished = true;
assert.equal(find(-12), indie);
CBZ.player.pos.x = -12;
check(indie, "Hats · Independent · Private", "Company");
assert.deepEqual(opened, ["BEAN", "hats"]);
locations = [];
assert.equal(find(-10), null);
console.log("Shopfront proximity, desktop E, touch actions and directory rebuild passed.");
