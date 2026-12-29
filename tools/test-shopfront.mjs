// node tools/test-shopfront.mjs — actual desktop and phone card resolution, no renderer.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const opened = [];
const CBZ = {
  game: { mode: "city", state: "playing" }, player: { pos: { x: -17, y: 0, z: 0 } },
  onUpdate() {}, onThirdDriving() {}, onAlways() {}, cityOpenStock(key) { opened.push(key); return true; },
};
const env = vm.createContext({ window: { CBZ }, console, addEventListener() {} });
const load = name => vm.runInContext(readFileSync(new URL("../src/city/" + name + ".js", import.meta.url), "utf8"), env, { filename: name });
load("interactions");
// Traverse the actual interaction finders. Looking at a shop or tapping the
// door must never load or rebuild the investment directory.
const I = CBZ.interactions, register = I.registerZone, zones = [];
I.registerZone = z => { zones.push(z); return register(z); };
let calls = 0, lookups = 0, indexed = 0;
const lot = { name: "Coffee", count: 3, sym: "BEAN", id: "coffee" };
let locations;
CBZ.businessDirectory = {
  locations() {
    calls++;
    if (!locations) locations = Array.from({length: 1000}, (_, i) => ({x: i * 17 - 12, z: 0, lot}));
    return locations;
  },
  forLot(lot) { lookups++; return lot; }
};
load("interact");
assert(zones.some(z => z.id === "zone-club"));
for (let n = 0; n < 5; n++) {
  // Simulate a changing city across five store visits.
  locations = null;
  for (let i = 0; i <= 40; i++) {
    const x = CBZ.player.pos.x = -20 + i * .35;
    const ctx = I.ctx();
    for (const z of zones) {
      if (!z.driving && z.find(x, 0, ctx)?.lot === lot) indexed++;
    }
  }
}
console.log({directoryReads:calls, branchLookups:lookups, shopfrontMatches:indexed});
assert.equal(calls,0);
assert.equal(lookups,0);
assert.equal(indexed,0);
assert.deepEqual(opened,[]);
assert(!zones.some(z => z.kind === "shopfront" || z.options?.some(o => o.id === "shopfront-company")));
