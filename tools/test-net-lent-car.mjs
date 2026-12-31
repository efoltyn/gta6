/* tools/test-net-lent-car.mjs: whose car it is (net/networld.js). A guest who drops out leaves the car where he was; two in one
   car at once: the one the host refuses gets out and keeps no copy. The handlers themselves, run with stubs. */
import assert from "node:assert/strict"; import vm from "node:vm"; import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../src/net/networld.js", import.meta.url), "utf8");
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert(i > 0 && j > i, "not found: " + a); return src.slice(i, j); };
const on = {}, ev = {}, said = [], made = [], root = {};
const car = { nid: 7, model: { name: "Sedan" }, color: 3, pos: { x: 1, y: 0, z: 2 }, group: {} }, g = { mode: "city" };
const CBZ = { cityCars: [car], city: { arena: { root } }, player: {}, cityMakeCar: (x, z, h, _a, model, _b, color) => { const c = { x, z, h, model, color }; made.push(c); return c; } };
const net = { host: true, isHost: () => net.host, guest: () => !net.host, hostId: 1, players: new Map(), on: (k, f) => (on[k] = on[k] || []).push(f), onEv: (k, f) => { ev[k] = f; }, sendEv: (m) => said.push(m), carModel: (m) => m, carPaint: (c) => c.color };
const always = []; CBZ.onAlways = (_n, f) => always.push(f);
vm.runInNewContext("const knownGone=[],cashLoans=new Map(),armoredSeats=()=>0;let pendingCar=0;const pup={cars:new Map()};" + cut("  // Keep the vault record", "  // car ownership requests").replace("const cashLoans = new Map();", "") + cut('  net.onEv("carReq"', "  // ---- physics events out") + cut('  net.onEv("carDeny"', "  // returning the car to the host sim"), { CBZ, net, g, console, Math, Number, Map });
ev.carReq({ id: 2, nid: 7 }); assert.equal(said.at(-1).e, "carGrant"); assert.equal(CBZ.cityCars.length, 0);
ev.carReq({ id: 3, nid: 7 }); assert.equal(said.at(-1).e, "carDeny"); assert.equal(said.at(-1).to, 3);
for (const f of on.leave) f({ id: 2, way: { x: 50, z: 60, h: 1 } });
assert.equal(made.length, 1); assert.deepEqual([made[0].x, made[0].z, made[0].color], [50, 60, 3]);
for (const f of on.leave) f({ id: 2, way: { x: 9, z: 9, h: 1 } }); assert.equal(made.length, 1, "twice");
CBZ.cityCars.push(Object.assign(car, { nid: 8 })); ev.carReq({ id: 2, nid: 8 }); ev.carRel({ id: 2, m: car.model, p: 3, x: 4, z: 5 }); assert.equal(made.length, 2);
for (const f of on.leave) f({ id: 2, way: { x: 4, z: 5 } }); assert.equal(made.length, 2, "given back, and once more on leaving");
net.host = false; const his = { _netNid: 9, model: {}, group: {} }; CBZ.cityCars.length = 0; CBZ.cityCars.push(his); CBZ.player = { driving: true, _vehicle: his }; let out = 0; CBZ.cityExitVehicle = () => { out++; assert.equal(his._netOwned, false, "would give back a car that was never his"); CBZ.player._vehicle = null; };
always[0](); assert.equal(said.at(-1).have, 1); assert.equal(his._netOwned, true);
ev.carDeny({ nid: 9 }); assert.equal(out, 1); assert.equal(CBZ.cityCars.length, 0);
console.log("ok: left standing once where he was; refused, he is out and the copy is gone");
