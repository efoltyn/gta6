// Run the storm director against a single unobstructed porch. Measure
// assigned movement goals, without assuming actual bodies reached them.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/city/president_storm.js", import.meta.url), "utf8");
const seam = "\n  CBZ.presStorm = {";
assert.ok(source.includes(seam));
const guards = [];
const CBZ = {
  game: { mode: "city" },
  rayColliders: () => false,
  presidentInteriorRooms: () => [{ x: 0, z: -4, key: "front" }],
  presidentOffice: { houseRoute: (a, b) => [b], standableAt: () => true },
  protection: { _presidential: () => ({ posts: guards.map(ped => ({ ped })) }) },
};
vm.runInNewContext(source.replace(seam, "\n  CBZ.probe = {H, HOUSE, ready, tickBand, inTheWay, blockers, guardsAnswer};" + seam),
  { window: { CBZ, THREE: {} }, console });
const { H, HOUSE, ready, tickBand, inTheWay, blockers, guardsAnswer } = CBZ.probe;
const actor = (x, z) => ({
  pos: { x, z, y: 0 }, target: { set(x, y, z) { Object.assign(this, { x, y, z }); } },
});
const door = { name: "mansion", x: 0, z: 0, nx: 0, nz: -1, thud: 1, did: 0, need: 48 };
Object.assign(H, {
  him: { a: actor(0, -24) }, bands: [], phase: "in", block: [], down: new Set(),
  sec: { doors: { mansion: door }, gate: { x: 0, z: 90 },
    footprints: [{ name: "mansion", minX: -8, maxX: 8, minZ: -10, maxZ: 0 }] },
});
ready(true);
for (let id = 0; id < 5; id++) {
  const men = Array.from({ length: 5 }, (_, i) => ({
    ...actor(i, 75), _stormer: true, _st: { side: i / 5, t: 0 },
  }));
  H.bands.push({ id, men, door, st: "lawn", t: 0, crumbs: [] });
}
function targets() {
  const points = [];
  for (const b of H.bands) {
    tickBand(b, .1);
    for (const p of b.men) points.push([p.target.x, p.target.z]);
  }
  let min = Infinity;
  for (const [i, [x, z]] of points.entries()) for (let j = 0; j < i; j++) {
    min = Math.min(min, Math.hypot(x - points[j][0], z - points[j][1]));
  }
  return { unique: new Set(points.map(p => p.join(","))).size, min };
}
const lawn = targets();
const second = H.bands[1], runner = second.men[0];
const before = [runner.target.x, runner.target.z];
H.bands[0].st = "to";
tickBand(second, .8);
assert.deepEqual([runner.target.x, runner.target.z], before, "a band holds its lane when another leaves");
H.bands.length = 3;
for (const b of H.bands) {
  b.st = "door";
  for (const p of b.men) { p.pos.x = 0; p.pos.z = 2; }
}
const porch = targets();
console.log("Lawn and porch goals", lawn, porch);
assert.equal(lawn.unique, 25);
assert.ok(lawn.min >= .85);
assert.equal(porch.unique, 15);
assert.ok(porch.min >= .62);
assert.equal(HOUSE.lanes.mansion.spots.length, 15);

const p = H.bands[0].men[0];
const a = actor(.5, 2), b = actor(1, 2);
guards.push(a, b);
a._stormN = 3;
blockers();
assert.equal(a._stormN, 0, "lost attackers must free up their opponent");
CBZ.clearLineOfFire = (x, y, z, tx) => tx !== .5;
assert.equal(inTheWay(p), b, "the closest guard is behind cover");
CBZ.clearLineOfFire = () => true;
a._stormN = 2;
assert.equal(inTheWay(p), b, "a free guard is close enough to engage");
p.rage = a;
blockers();
assert.equal(a._stormN, 1);
H.truce = true;
guardsAnswer();
assert.equal(a.rage, undefined);
H.truce = false;
p.pos.y = 4;
guardsAnswer();
assert.equal(a.rage, undefined, "a different floor is out of reach");
p.pos.y = 0;
guardsAnswer();
assert.equal(a.rage, p, "an attacked guard can respond while the President is elsewhere");
assert.equal(b.rage, undefined, "no pursuit from an unengaged distant guard");
console.log("Guard allocation, line of sight, truce, floor and self-defense passed.");
