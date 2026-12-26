/* Run once per world with node tools/test-fleet-mooring.mjs [--frontier] [--desktop].
   A register full of unique IDs hid three superyachts at one coordinate.
   Exercise the real dealer and the traffic wrappers, then compare actual hull footprints. */
import { strict as assert } from "node:assert";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const { CBZ: C } = loadGame({ frontier, device, search: "seed=90210" });
const { game, cityBerth: B, cityBoatyard: yard } = C;
Object.assign(game, { mode: "city", cityOrigin: "exec", cityOriginPicked: true });
C.city.build();
game.state = "playing";
C.spawnCityTraffic(0);
const traffic = B.list().filter(b => b.id.startsWith("yacht-road-"));
assert.equal(traffic.length, 3);
const initial = traffic.map(b => b.occupant);
const fleet = [], failures = [];
function register(h, car, id) {
  const row = { ...h, x: car.pos.x, z: car.pos.z, heading: car.heading, id };
  assert(C.cityWaterAt(row.x, row.z), id + " on land");
  const sx = Math.sin(row.heading), sz = Math.cos(row.heading);
  for (const step of [-.5, -.25, 0, .25, .5]) for (const side of [-.5, 0, .5]) {
    const x = row.x + step * h.loa * sx + side * h.beam * sz;
    const z = row.z + step * h.loa * sz - side * h.beam * sx;
    if (!C.cityWaterAt(x, z) || C.citySeaBedDepth(x, z) < h.draft) {
      failures.push([id, "grounded", step, side, C.citySeaBedDepth(x, z)]);
    }
  }
  // Separating axes of two oriented rectangles in the XZ plane.
  const reach = (r, a) => (Math.abs(Math.cos(a-r.heading))*r.loa + Math.abs(Math.sin(a-r.heading))*r.beam)/2;
  for (const other of fleet) {
    const axes = [row.heading, other.heading].flatMap(a => [a, a + Math.PI/2]);
    const gap = Math.max(...axes.map(a => Math.abs((row.x-other.x)*Math.sin(a)+(row.z-other.z)*Math.cos(a))-reach(row,a)-reach(other,a)));
    if (gap < -.001) failures.push([other.id,id,"overlap",gap]);
  }
  fleet.push(row);
}
for (const [i,b] of traffic.entries()) {
  assert(b.resident && b.occupant);
  assert(!B.claim(b, "test"));
  register(C.marineHulls.get(["yacht46","yacht88","yacht156"][i]).spec,b.occupant,b.id);
}
const naval = [];
for (const key of ["patrol", "landing", "cutter"]) {
  const b = B.byId("naval-" + key);
  assert(b?.resident && b.occupant?._naval === key, "no station for " + key);
  assert(!B.claim(b, "test") && !b.occupant.owned && !b.occupant.ai);
  register(C.marineHulls.spec(key), b.occupant, b.id);
  naval.push([key,Math.round(b.x),Math.round(b.z)]);
}
game.cash = 1e12;
const catalog = yard.catalog();
assert(catalog.length >= 17);
const joined = [];
for (const h of catalog) {
  const before = game.cash;
  assert(yard.buy(h.key), "purchase " + h.key);
  assert.equal(before-game.cash, h.price);
  const rec = C.boatOwned(h.key), b = yard.berthOf(rec);
  assert(b && !b.resident && b.claim === h.key, h.key);
  assert(b.loa+.5 >= h.loa && b.beam+.5 >= h.beam);
  const v = b.occupant;
  assert(v && v.owned && v._boatRec === rec && v._boatKey === h.key);
  assert.equal(yard.deliver(rec), v);
  assert.equal(C.cityCars.filter(c => c._boatKey === h.key).length, 1);
  assert(!B.claim(b, "somebody-else"));
  register(h, v, b.id + "/" + h.key);
  joined.push(b.id);
}
assert.equal(new Set(joined).size, catalog.length);
for (const [i,b] of traffic.entries()) assert.equal(b.occupant, initial[i]);
const sold = catalog.find(h => h.key === "yacht156");
const old = yard.berthOf(C.boatOwned(sold.key));
assert(yard.sell(sold.key)); assert(!old.claim && !old.occupant);
assert(yard.buy(sold.key));
assert.equal(C.boatFleet().length, catalog.length);
const restored = { ...C.boatOwned(sold.key), berthId: traffic[0].id };
assert.equal(yard.berthOf(restored)?.id, C.boatOwned(sold.key).berthId);
const report = { frontier, device, resident: traffic.length, naval, bought: catalog.length, unique: new Set(joined).size, probes: fleet.length*15, pairs: fleet.length*(fleet.length-1)/2, failures };
process.stdout.write(JSON.stringify(report) + "\n");
assert.deepEqual(failures, []);
if (frontier) {
  const F = C.frontier, P = F.vane, lot = P.built.shells.house;
  const rec = C.boatOwned("boat"), boat = yard.deliver(rec), before = yard.berthOf(rec);
  boat.pos.x = P.x + P.boat.x - P.pier.half - 1.78;
  boat.pos.z = P.z + P.pier.launch + 1;
  boat.heading = .08;
  assert(!F.homeSlip(rec, boat));
  P.sell();
  assert(C.cityZillow.buyByLot(lot) && C.cityOwnsLot(lot), "buy Vane House through the real property registry");
  const slip = F.homeSlip(rec, boat);
  assert(slip, "home berth offered");
  boat.v = 6;
  assert(!F.homeSlip(rec, boat));
  boat.v = 0;
  assert(yard.anchorToggle(boat));
  assert(boat._anchor.tied && !before.claim && slip.claim === rec.key);
  const tied = C.updaters.find(u => u.order === 11.6 && String(u.fn).includes("a.tied"));
  assert(tied);
  for (let i=0;i<120;i++) tied.fn(1/60);
  assert(Math.hypot(boat.pos.x-slip.x,boat.pos.z-slip.z)<.01);
  assert(yard.anchorToggle(boat) && !boat._anchor);
  assert.equal(yard.berthOf(JSON.parse(JSON.stringify(rec))).id,slip.id);
  assert(!F.homeSlip(C.boatOwned("dinghy"), boat));
  assert(C.cityZillow.sellByLot(lot));
  const reassigned = yard.berthOf(rec);
  assert(reassigned && reassigned.id !== slip.id && reassigned.claim === rec.key);
  assert(!slip.claim);
  process.stdout.write("Vane House purchase, moor, settle, cast off, restore and sale passed\n");
}
// A shore home may have both a pier and a garage. Legacy saves used
// plain vehicle names, and the drive must never relocate an owned hull.
const lot = { cx: 137, cz: -7, building: { garage: { x: 137, z: -7 } } };
assert(!C.cityHome.keepOnDrive(lot, { name: "Speedboat" }));
const legacy = { name: "Speedboat", lot: "137,-7" };
game.cityGarage.push(legacy);
assert.equal(C.cityHome.cars(lot).length, 0);
game.cityGarage.pop();
assert(C.cityHome.keepOnDrive(lot, { name: "Police Cruiser" }));
assert.equal(C.cityHome.cars(lot).length, 1);
assert.equal(C.cityBerthAudit(), 0);
const water = C.cityWaterAt, count = C.cityCars.length;
try {
  C.cityWaterAt = () => false;
  assert.equal(C.citySpawnOwnedCar(137, -7, "Speedboat"), null);
  assert.equal(C.cityCars.length, count);
  assert.equal(C.boatFleet().length, catalog.length);
} finally { C.cityWaterAt = water; }
process.stdout.write("Shore driveway and unavailable water checks passed\n");
