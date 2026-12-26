// Exercise the same guest seats, wallet and inventory paths as Rob.
import assert from "node:assert/strict";
import {loadGame, bootCity} from "./lib/city-node.mjs";
let seed = 471;
Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296;
const frontier = process.argv.includes("--frontier");
const game = loadGame({device:"phone", frontier, search:"seed=90210"});
const {CBZ:C, print} = game;
bootCity(game, {passes:false, origin:"exec"});
const {player:P, cityEcon:E, game:g} = C;
Object.assign(g,{state:"playing",cityHolstered:true});
C.cityMenuOpen = false;
const order = (n, dt) => { for (const u of C.updaters) if (u.order === n) u.fn(dt); };
C.spawnCityTraffic(0);
order(41.87, 1.6);
for (const f of C.yachtFleet().filter(x => x.key.startsWith("yacht"))) {
  C.cityWakeCar(f.car); C.cityMaterializeCar(f.car);
  f.car.group.updateMatrixWorld(true);
}
order(41.87, 1.6);
const ships = C.seaCrew.ships().filter(s => s.key.startsWith("yacht"));
assert.deepEqual(ships.filter(s => s.key!=="yacht").map(s=>s.key).sort(),["yacht156","yacht46","yacht88"]);
if (!frontier) assert(ships.some(s=>s.key==="yacht"));
for (const s of ships) {
  C.cityWakeCar(s.car);
  C.cityMaterializeCar(s.car);
  s.car.group.updateMatrixWorld(true);
  P.pos.copy(s.car.pos); P.pos.x += 18;
  C.camera.position.copy(P.pos);
  const posts = s.posts.filter(p=>p.id.includes("guest"));
  assert.equal(posts.length, {yacht:2,yacht46:2,yacht88:3,yacht156:4}[s.key]);
  for (const p of posts) {
    assert(C.cityStaffNow(p));
    const q = p.ped;
    C.npcLife.syncAttached(q, .05, 0);
    assert(q._npcAttached && q._seaGuest && !q.seaCrew);
    assert(q.pos.distanceTo(s.car.pos)<C.marineHulls.get(s.key).spec.loa/2);
    assert(q.valuables.every(v=>E.ITEMS[v]?.value>0));
  }
  assert.equal(new Set(s.guests.map(p=>p.name)).size,posts.length);
  const host = posts[0].ped, items = [...host.valuables], cash = host.cash, before = g.cash;
  const worth = items.reduce((n,i)=>n+E.ITEMS[i].value,0);
  assert(cash>=850 && worth>10000);
  const stock = items.map(i=>E.count(i));
  const old = host.pos.clone();
  s.car.group.position.x += 2;
  s.car.group.updateMatrixWorld(true);
  C.npcLife.syncAttached(host, .05, 0);
  assert(Math.abs(host.pos.x - old.x - 2)<0.002);
  P.pos.copy(host.pos); P.pos.z += 0.8;
  C.camera.position.copy(P.pos);
  C.cityBlingResyncPed(host);
  assert(host._bling?.meshes.some(m=>m.userData.wristwatch),s.key+" watch hidden");
  C.cityMugPayout(host);
  C.cityMugPayout(host);
  assert(!host._bling,s.key+" kept jewelry after being robbed");
  assert.equal(g.cash, before + cash);
  assert(host.robbed && host.cash===0 && !host.loot && !host.valuables.length);
  items.forEach((v,i)=>assert.equal(E.count(v),stock[i]+1));
  const quote=C.cityPawnFenceQuote(items[0]), cashBeforeSale=g.cash;
  assert(quote>0 && quote<E.ITEMS[items[0]].value);
  assert(C.cityPawnSell(items[0]));
  assert.equal(g.cash,cashBeforeSale+quote);
  assert.equal(E.count(items[0]),stock[0]);
  assert.equal(C.cityPawnSell(items[0]),stock[0]>0);
  C.cityWorldCommit();
  assert(host._guestPocket.robbed && !host._guestPocket.items.length);
  const p = posts[0];
  C.cityStaffLet(p);
  p.release(host, "far");
  C.cityUnpostNpc(host);
  assert(C.cityStaffNow(p));
  assert(p.ped.robbed && !p.ped.cash && !p.ped.valuables.length);
  print(s.key, posts.length, "guests", cash, items.join(", "), "value",worth,"one payout, pawned",items[0],quote);
}
