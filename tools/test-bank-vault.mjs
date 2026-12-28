// Run in a fresh process per title. node tools/test-bank-vault.mjs [Frontier]
import { loadGame } from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const frontier = process.argv.includes("Frontier");
const G = loadGame({device:"phone", frontier}), C = G.CBZ, T = G.THREE, g = C.game;
const bags = C.cashBags, P = C.player;
g.mode = "city"; g.state = "playing"; g.heat = g.wanted = 0; g.cash = 900; C.now = 10000;
const root = new T.Group(), lots = [];
C.city.arena = {root, shopLots:lots, lots, roads:[]}; C.scene.add(root);
const calls = [];
C.cityPoliceDispatch = (x, z) => calls.push([x, z]);
let alarms = 0;
C.cityAlarm = () => alarms++;
function bank(x) {
  const group = new T.Group();
  root.add(group);
  const lot = {kind:"bank", cx:x, cz:200, building:{w:24,d:24,wt:0.4,FH:3.2,ox:x,oz:200,
    name:"Test Trust",group,door:{x,z:188,nx:0,nz:1},lbox(){}}};
  lots.push(lot);
  return lot;
}
// what the leaf, the job layer and the money in the air run on (city/bank.js, systems/verbs_work.js, city/moneywork.js)
function work(until, max = 60) {
  for (let t = 0; t < max; t += 0.05) {
    C.now += 50;
    for (const u of C.updaters) if (u.order === 38.45 || u.order === 91.45 || u.order === 91.7) u.fn(0.05);
    const inBags = bags.list().reduce((n, b) => n + b.amount, 0);
    assert.equal(ledger + inBags + C.moneyWork.held() + g.cash - 900, before, "a dollar went missing at " + t.toFixed(2) + " s");
    if (v.stock) assert.equal(v.stock.cash.reduce((n, b) => n + b, 0), ledger, "the shelves and the ledger disagree");
    if (until()) return t;
  }
  assert.fail("the job never ended");
}
const lot = bank(100), reserve = bank(200);
let ledger = 2172567;
C.cityTill.declare(lot, {kind:"bank",point:"vault",name:"Test Trust",amount:()=>ledger,drain:n=>ledger-=n});
const openRoom = () => C.cityVaultRoom(lot,{kind:"bank",tier:"branch"});
let v = openRoom();
assert.ok(v?.trays?.length);
const before = C.cityVaultState(lot).holds;
assert.ok(before > 0);
const cart = v.trays[0];
P.pos.set(cart.x, v.y, cart.z - 0.58);
assert.equal(C.cityVaultPack(cart),false);
assert.equal(C.cityVaultTry(v), false);
C.cityKeys.grant(v.id, "Vault Key · Test Trust");
// it takes a man at the lock and the wheel to open it, and the leaf its time to come round
P.pos.set(v.x - v.inx * 1.3, v.y, v.z - v.inz * 1.3);
assert.ok(C.cityVaultTry(v));
assert.ok(!v.open && C.verbs.workOf(P));
work(() => v.draw > 0.4);
C.verbs.workOf(P).stop("moved");
work(() => !C.verbs.works.length);
assert.ok(!v.open && v.draw > 0.4 && C.colliders.includes(v.col), "broken off, it stays shut, its bolts as he left them");
assert.ok(C.cityVaultTry(v));
work(() => v.open);
assert.equal(v.draw, 1);
assert.equal(C.cityVaultState(lot).holds,before);
assert.equal(bags.count(),0);
P.pos.set(cart.x, v.y, cart.z - 0.58);
assert.equal(C.cityVaultPack(cart), false);
P.pos.set(v.x - v.inx * 1.3, v.y, v.z - v.inz * 1.3);
work(() => !v.opening && !C.verbs.works.length);
P.pos.set(cart.x, v.y, cart.z - 0.58);
assert.ok(v.swing > 1 && !C.colliders.includes(v.col));
assert.equal(calls.length + alarms + g.wanted, 0);
assert.equal(v.stock.cash.reduce((n,b) => n+b,0),before);
const prints = v.cashMesh.count;
assert.ok(prints > 0);
P.pos.y += 3; assert.equal(C.cityVaultPack(cart),false); P.pos.y -= 3;
P.pos.z = v.z - 0.2; assert.equal(C.cityVaultPack(cart),false);
P.pos.z = cart.z - 0.58;
const first = v.stock.cash[0];
const cand = {t:cart,d:.58,layers:["vault-cash"],kind:"vault-cash"};
const row = C.interactions.listOf(cand).find(r => r.opt.id === "vault-pack");
assert.equal(row.label,"Bag $" + first.toLocaleString("en-US"));
// he goes to work on it with his hands: nothing has moved on the press, and it
// moves an armful at a time
assert.ok(row.opt.onSelect(cart)); assert.equal(v.cashMesh.count, prints);
work(() => bags.list().length && bags.list()[0].amount > 0);
const some = bags.list()[0].amount;
assert.ok(some < first && v.cashMesh.count < prints && bags.list()[0].open);
// broken off with an armful in his hands: it is on the floor, and it is money
work(() => C.moneyWork.held() > 0);
C.verbs.workOf(P).stop("gun");
assert.equal(C.moneyWork.held(), 0); assert.equal(bags.list().length, 2);
work(() => !C.verbs.works.length);
const heap = bags.list().find((b) => b.style === "loose");
assert.ok(heap && heap.amount > 0);
P.pos.set(heap.x, v.y, heap.z - 0.6); assert.ok(bags.pickup(heap));
work(() => heap.dead && !C.verbs.works.length);
// back to the tray, the same open bag beside him
P.pos.set(cart.x, v.y, cart.z - 0.58); assert.ok(C.cityVaultPack(cart));
const secs = work(() => !v.stock.cash[0] && !C.verbs.works.length);
assert.equal(bags.list().length, 1);
assert.equal(g.cash,900); assert.equal(C.cityVaultState(lot).holds, before - first);
assert.equal(C.cityVaultPack(cart),false); assert.equal(C.cityVaultPack(v.trays[1]),false);
const open = bags.list()[0];
assert.ok(open.open && !bags.carried()); assert.ok(bags.pickup(open));
work(() => bags.carried() && !C.verbs.works.length);
const bag = bags.carried();
assert.ok(!bag.open);
assert.ok(bag && bag.amount === first && bags.encumbrance() > 0);
C.updaters.find(u => u.order === 40 && String(u.fn).includes("seenBags.clear")).fn(.05);
assert.ok(bag._hotBank); assert.equal(bag._hotAmt, first);
assert.equal(calls.length + alarms + g.wanted,0);
bags.drop(); assert.equal(bags.full(),false);
assert.ok(bags.pickup(bag));
const car = {body:"sedan",group:new T.Group(),pos:new T.Vector3(100,0,205)};
root.add(car.group); C.cityCars.push(car);
assert.equal(bags.load(car,"cab"),true);
assert.equal(bags.inVehicle(car)[0],bag);
assert.equal(bags.full(),false);
assert.ok(bags.pickup(bag));
assert.equal(bags.deposit(bag),first); assert.equal(bags.deposit(bag),0);
assert.equal(bags.pickup(bag),false);
assert.equal(g.cash, 900+first);
const left = v.cashMesh.count;
C.cityVaultDrop(v);
v = openRoom();
assert.ok(v.open && !C.colliders.includes(v.col));
assert.equal(v.cashMesh.count,left); assert.equal(C.cityVaultPack(cart),false);
// with nobody to do it, the arithmetic alone
const load = C.moneyWork.load; C.moneyWork.load = null;
for (const slot of v.trays) if (v.stock.cash[slot.id]) {
  P.pos.set(slot.x, v.y, slot.z - 0.65);
  assert.ok(C.cityVaultPack(slot));
  bags.deposit(bags.carried());
}
C.moneyWork.load = load;
assert.equal(C.cityVaultState(lot).holds,0);
assert.equal(v.cashMesh.count,0); assert.equal(g.cash, 900+before);
assert.equal(bags.count(),0);
if (reserve._vaultRoom) C.cityVaultDrop(reserve._vaultRoom);
const r = C.cityVaultRoom(reserve,{kind:"bank",tier:"reserve"});
const balance = C.cityVaultState(reserve).holds;
r._breachReg.defeat();
assert.ok(r.breached && r.open && calls.length && alarms);
assert.equal(bags.count(),0); assert.equal(balance,C.cityVaultState(reserve).holds);
assert.equal(calls.length,1);
assert.equal(ledger,0); assert.ok(first < before);
G.print({frontier,before,first,prints,some,secs,reserve:balance,alarms,calls:calls.length});
