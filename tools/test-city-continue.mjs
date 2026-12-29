/* Exercise both ledgers and real reset callbacks without building a whole map.
   node tools/test-city-continue.mjs [--phone] [--frontier] */
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { loadGame } from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const { CBZ: C, THREE: T, listeners, print, errors } = loadGame({ frontier, device });
const g = C.game, P = C.player;
const active = frontier ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2";
const other = frontier ? "CBZ_CITY_WORLD_V2" : "CBZ_FRONTIER_WORLD_V2";
const read = () => JSON.parse(localStorage.getItem(active));
const hide = () => { for (const [type, f] of listeners) if (type === "pagehide") f(); };
const saveTick = C.updaters.find(u => u.order === 32.4 && String(u.fn).includes("saveT")).fn;
const root = new T.Group();
C.scene.add(root);
C.city.arena = { root, lots: [], roads: [], shopLots: [], groundHeightAt: () => 0, spawn: { x: 0, z: 0 } };
C.registerGroundBase("city", C.city.arena.groundHeightAt);
Object.assign(g, { mode: "city", state: "title", cityOrigin: "exec" });
const fresh = C.cityWorldEnsure();
assert.equal(C.cityContinueOrigin(),null);
assert(!localStorage.getItem(active));
g.cityWorld = {...fresh, cash:986};
delete g.cityWorld.originPlayed;
assert.equal(C.cityContinueOrigin(),"exec");
g.cityWorld = null;
const a = {x: 11.125, y: 9.6, z: -4.75}, b = {x: 12.25, y: 9.6, z: -7.125};
C.platforms.push({minX: 10, maxX: 18, minZ: -9, maxZ: -2, top: a.y});
C.cityNav = { indoorLotAt: (x,z) => x >= 10 && x <= 18 && z >= -9 && z <= -2
  ? { building: { door: { x: 12, z: -2, nx: 0, nz: 1 } } } : null };
const coords = p => p && [p.x,p.y,p.z];
const stand = p => { P.pos.set(p.x,p.y,p.z); P.grounded = true; };
const first = { ...fresh, originPlayed: true, origin: "president", cash: 14561, lastPos: a };
localStorage.setItem(active, JSON.stringify(first));
localStorage.setItem(other, "other game untouched");
g.cityWorld = null;
if (!frontier) {
  // Primary is newer than the mirror and unavailable until after the title.
  const sqlite = C.sqlitedb;
  localStorage.setItem(active,JSON.stringify({...first, origin:"exec",lastSaved:1}));
  let ready = false;
  C.sqlitedb = {ready:async () => { ready=true; },isAvailable:()=>ready,cachedWorld:()=>first};
  assert.equal(C.cityContinueOrigin(),"exec");
  await C.cityWorldStoreReady();
  assert.equal(C.cityContinueOrigin(),"president");
  C.sqlitedb = sqlite;
}
// Independent starts with a stalled primary. Turn only the startup timeout,
// keeping the game clock and world builder idle.
if (!frontier) {
  const source = fs.readFileSync(new URL("../src/city/worldstate.js", import.meta.url), "utf8");
  for (const scenario of ["stale", "missing", "current", "cleared"]) {
    const game = {mode:"city", state:"title"};
    let finish, timeout, primary, writes = 0;
    const ready = new Promise(resolve => {finish = resolve;});
    const sqlite = {ready:()=>ready, isAvailable:()=>true, cachedWorld:()=>primary,
      saveWorld:()=>{ writes++; return true; }};
    const mock = { game, onUpdate(){}, sqlitedb:sqlite, player:{hp:200} };
    const old = scenario === "missing" ? null : JSON.stringify({...first,origin:"exec",cash:950,lastSaved:42});
    let bytes = old;
    const storage = {getItem:()=>bytes, setItem:(key,value)=>{bytes = value;}};
    vm.runInNewContext(source, {window:{CBZ:mock,localStorage:storage},localStorage:storage,
      setTimeout(fn){timeout = fn;}, clearTimeout(){}});
    mock.cityWorldEnsure();
    const loaded = mock.cityWorldStoreReady(0), limited = mock.cityWorldStoreReady(6000);
    timeout();
    assert.equal(await limited,false);
    mock.cityWorldBeginRun();
    game.state = "playing";
    game.cash = 701;
    mock.cityWorldCommit();
    assert.equal(mock.cityWorldCanSwitch(),false);
    assert.equal(bytes, old);
    assert.equal(writes,0);
    primary = {...first,lastSaved:scenario==="current" ? 41 : 43};
    if (scenario === "cleared") { game._citySaveBlocked = true; game.cityWorld = null; bytes = null; }
    finish();
    await loaded;
    if (scenario === "current") {
      assert.equal(JSON.parse(bytes).cash,701);
      assert.equal(writes,1);
    } else if (scenario === "cleared") {
      assert.equal(bytes,null);
      assert.equal(writes,0);
    } else {
      mock.cityWorldCommit();
      assert.equal(mock.cityContinueSave(),false);
      assert.equal(bytes,old);
      assert.equal(writes,0);
      assert.equal(game.cash,701);
      assert.equal(mock.cityWorldPreview().origin,"president");
      mock.cityWorldBeginRun();
      assert.equal(game.cash,first.cash);
      assert.equal(mock.cityWorldCanSwitch(),true);
      assert.equal(mock.cityContinueSave(),true);
      assert.equal(writes,1);
      assert.equal(JSON.parse(bytes).origin,"president");
    }
  }
}
const begin = () => {
  C.cityWorldBeginRun(g);
  C.setCityOrigin(C.cityContinueOrigin?.() || g.cityWorld.origin);
  const origin = C.cityOriginApply(g);
  C.cityContinueSettle?.(origin);
  g.state = "playing";
  return origin;
};
const start = begin(), resumed = coords(P.pos);
stand(b);
P.hp = 158;
C.playerChar.group.rotation.y = 0.419;
Object.assign(C.cam, {yaw: -1.5, pitch: 0.231});
saveTick(5.01);
const auto = coords(read().lastPos);
stand(a);
g.cash += 89;
g.state = "paused";
hide();
print({device, frontier, resumed, auto, hidden:coords(read().lastPos), cash:read().cash});
assert.deepEqual(resumed, coords(a));
assert.equal(start.introActive, false);
assert.deepEqual(auto, coords(b));
assert.equal(read().cash, 14650);
assert.deepEqual(coords(read().lastPos), coords(a));
assert.equal(localStorage.getItem(other), "other game untouched");
const returnToGame = () => { g.state = "title"; g.cityWorld = null; begin(); };
P.hp = 200;
stand({x:0,y:0,z:0});
C.cam.yaw = 1;
returnToGame();
assert.equal(P.hp,158);
assert.equal(C.cam.yaw,-1.5);
assert.equal(C.cam.pitch,0.231);
assert.equal(C.playerChar.group.rotation.y,0.419);
assert.equal(C.cityContinueOrigin(), "president");
const vault = frontier ? "CBZ_FRONTIER_CHARS_V1" : "CBZ_CITY_CHARS_V1";
localStorage.setItem(vault,JSON.stringify({active:"president", chars: {
  exec:{...fresh, originPlayed:true, origin:"exec", cash:23, lastPos:b},
}}));
// Outgoing vault write rejected, then incoming world write rejected.
// Both characters must survive, with no pilot intro or new story grants.
const put = localStorage.setItem;
const failWrite = key => { localStorage.setItem = (k,v) => {
  if (key === k) throw Error("QuotaExceededError");
  put(k,v);
}; };
for (const key of [vault,active]) {
  const ledger = g.cityWorld, stored = localStorage.getItem(active), parked = localStorage.getItem(vault);
  failWrite(key);
  assert.equal(C.citySwitchLedger("exec", {preservePos:true}),false);
  assert.equal(g.cityWorld,ledger);
  assert.equal(localStorage.getItem(active),stored);
  assert.equal(localStorage.getItem(vault),parked);
  if (key === vault) {
    C.setCityOrigin("pilot",true);
    assert.equal(C.cityOriginApply(g).introActive,false);
    assert.equal(g.cityOrigin,"president");
    assert.equal(g.cash,14650);
    assert.equal(g.cityWorld,ledger);
    assert.equal(localStorage.getItem(vault),parked);
  }
  localStorage.setItem = put;
}
C.cityWorldBeginRun(g);
stand({x:1234,y:0,z:0});
C.setCityOrigin("exec",true);
C.cityOriginApply(g);
assert.deepEqual(coords(P.pos),coords(b));
assert.equal(g.cash,23);
assert.equal(C.citySwitchLedger("president"),true);
begin();
assert.deepEqual(coords(P.pos),coords(a));
assert.equal(g.cash,14650);
assert.equal(g.cityWorld.origin,"president");
assert.equal(JSON.parse(localStorage.getItem(vault)).chars.exec.cash,23);
const invalid = () => {const old=localStorage.getItem(active); assert.equal(C.cityContinueSave(),false); assert.equal(localStorage.getItem(active),old);};
P.dead = true; invalid(); P.dead = false;
for(const k of ["_citySaveBlocked","_cityGameOver","busted"]) { g[k] = true; invalid(); g[k] = false; }
const old = g.cityWorld;
g.cityWorld = {...fresh};
assert.equal(C.cityContinueOrigin(),null);
g.cityWorld = old;
stand({x:-40,y:0,z:6});
const car = C.citySpawnOwnedCar(-40,6,"Bison Vista");
car.owned = false; car.stolen = true; car.heading=0.6; car.engineHp=77;
assert(C.cityEnterVehicle(car,{instant:true}));
car._fuel = 3;
for (const k of ["_netNid", "_raceCar", "_carBomb"]) {
  car[k] = true;
  C.cityContinueSave();
  assert(!read().lastPos.seat);
  car[k] = false;
}
// A moving car is always locked. A garage title for another Vista has no
// bearing on this driver's hot vehicle. Neither should erase the seat.
car.v = 15;
C.pullOut.tick(1/30);
assert.equal(car.locked,true);
g.cityGarage.push({name:car.model.name});
C.cityContinueSave();
assert.equal(read().lastPos.seat.car.name, "Bison Vista");
C.cityVehiclesReset(); C.cityScrapCar(car);
P.driving = false; P._vehicle = null;
returnToGame();
assert(P._vehicle);
assert.equal(P._vehicle.engineHp,77);
assert.equal(P._vehicle._fuel,3);
assert.equal(P._vehicle.owned,false);
assert.equal(P._vehicle.stolen,true);
assert.equal(P._vehicle.heading,0.6);
assert.equal(P._vehicle.v,0);
assert.equal(P._vehicle.locked,false);
assert.equal(g.cityGarage.filter(v => v.name === car.model.name).length,1);
assert.deepEqual(coords(P.pos),[-40,0,6]);
const net = C.net;
C.net = { active: true };
C.cityContinueCapture(g.cityWorld);
assert(!g.cityWorld.lastPos.seat);
C.net = net;
P._vehicle.dead = true;
C.cityContinueSave();
assert(!read().lastPos.seat);
C.cityScrapCar(P._vehicle);
P.driving = false; P._vehicle = null;
// Use a real parked car, enter as a thief, save on pause, retain the
// world fixture through traffic reset and force a cold ledger read.
const hot = C.cityAddParkedCar(-78, 9, 0, {modelName:"Kotori Pip"});
stand(hot.pos);
assert(C.cityEnterVehicle(hot,{instant:true}));
assert(hot.stolen && !hot.owned);
hot.v = 11; hot.pos.set(-52,0,11); P.pos.copy(hot.pos);
C.pullOut.tick(1/30);
assert(hot.locked);
const oldCrime = C.cityCrime;
let repeat = 0;
C.cityCrime = () => repeat++;
g.state = "paused";
assert(C.cityContinueSave());
const color = hot.color;
C.cityVehiclesReset(); C.clearCityCars();
P.driving = false; P._vehicle = null;
const otherCar = C.citySpawnOwnedCar(-52,11,"Bison Vista");
returnToGame();
assert.equal(repeat,0);
assert(P._vehicle === hot && P.driving && hot.stolen && !hot.owned);
assert.equal(hot.color,color);
assert.equal(hot.v,0);
assert.equal(hot.pos.x,-52);
assert(Math.abs(hot.pos.z - otherCar.pos.z) >= (hot.dims.length + otherCar.dims.length) * 0.5);
assert.deepEqual(coords(P.pos),coords(hot.pos));
assert.equal(C.cityCars.filter(c => c.model.name === "Kotori Pip").length,1);
C.cityCrime = oldCrime;
C.cityScrapCar(hot); C.cityScrapCar(otherCar);
P.driving = false; P._vehicle = null;
const jet = C.citySpawnMilitaryUnit("bizjet",210,-150,0.1,{hot:true,civilAirframe:"bizjet",name:"Business Jet"});
const f = C.cityAirborneStart(jet,{here:true, x:211,z:-110,alt:820,heading:1.2,speed:155});
f.hp-=10; f.fuel.litres-=5;
C.cityContinueSave();
assert.equal(read().lastPos.seat.air.name,"Business Jet");
C.cityPlayerAircraftReset();
returnToGame();
assert(P._aircraft);
assert.equal(P._aircraft.hp,f.hp);
assert.equal(P._aircraft.fuel.litres,f.fuel.litres);
assert.equal(P._aircraft.airspeed,155);
assert.deepEqual(coords(P.pos),[211,820,-110]);
assert.equal(C.cityMilitaryVehicles.filter(r=>r.model.name==="Business Jet").length,1);
C.cityPlayerAircraftReset();
jet.locked = true;
returnToGame();
assert(!P._aircraft);
assert.equal(P.pos.y,0);
assert.equal(C.cityMilitaryVehicles.filter(r=>r.model.name==="Business Jet").length,1);
// A legacy save must not receive the selected story's role, grant or scene
// when parking the old life is impossible.
const legacy = {...fresh, cash:88312, lastPos:b};
delete legacy.originPlayed;
localStorage.setItem(active,JSON.stringify(legacy));
g.cityWorld = null;
g.state = "title";
C.cityWorldBeginRun();
C.setCityOrigin("pilot",true);
const parked = localStorage.getItem(vault);
failWrite(vault);
assert.equal(C.cityOriginApply(g).introActive,false);
localStorage.setItem = put;
assert.equal(g.cash,88312);
assert.equal(g.cityWorld.origin,"previous");
assert.deepEqual(coords(P.pos),coords(b));
assert.equal(localStorage.getItem(vault),parked);
assert.equal(read().cash,88312);
for (const flag of ["_citySaveBlocked","_cityGameOver"]) {
  g[flag] = true;
  assert.equal(C.citySwitchLedger("president"),false);
  assert.equal(localStorage.getItem(vault),parked);
  g[flag] = false;
}
C.setCityOrigin("exec",true);
assert.equal(C.cityOriginApply(g).introActive,false);
assert.equal(g.cash,23);
assert.equal(JSON.parse(localStorage.getItem(vault)).chars.previous.cash,88312);
assert.equal(localStorage.getItem(other),"other game untouched");
assert.deepEqual(errors,[]);
print("ok: title switch, saved view and health, dead/busted, new life, stolen car, airborne business jet, quota rollback, legacy save" + (frontier ? "" : ", delayed SQLite"));
