// Exercise an actual vehicle entry, driving auto-lock and cold save across
// the whole road catalogue. The act of opening a door has its own tests.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const { CBZ:C, THREE:T, print, errors } = loadGame({ frontier, device });
const { game:g, player:P } = C;
const root = new T.Group();
C.scene.add(root);
C.city.arena = { root, lots: [], roads: [], shopLots: [], groundHeightAt: () => 0, spawn: {x:0,z:0} };
C.registerGroundBase("city", C.city.arena.groundHeightAt);
Object.assign(g, {mode:"city", state:"title", cityOrigin:"exec"});
const key = frontier ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2";
localStorage.setItem(key, JSON.stringify({...C.cityWorldEnsure(),origin:"exec",originPlayed:true,lastPos:{x:16,y:0,z:27}}));
function resume() {
  g.state = "title"; g.cityWorld = null;
  C.cityWorldBeginRun(g);
  C.setCityOrigin(C.cityContinueOrigin());
  C.cityContinueSettle(C.cityOriginApply(g));
  g.state = "playing";
}
resume();
const roster = [...C.cityEcon.CARS, ...C.cityEcon.SPECIAL_VEHICLES.filter(m=>m.body==="motorcycle"),
  ...Object.values(C.emergencyKit.models).flat(), { name:"Bison Longhauler", body:"semi", s:1 }];
let crimes = 0;
C.cityCrime = () => crimes++;
for (const model of roster) {
  const c = C.cityAddParkedCar(16,27,1.25,{model});
  assert(c && !c.owned && !c.stolen,model.name);
  assert(C.cityEnterVehicle(c,{instant:true}),model.name);
  assert(c.stolen && !c.owned && c.player,model.name);
  c.v = 21; c.pos.set(36,0,39); P.pos.copy(c.pos);
  c.engineHp = 78; c._fuel = 3;
  C.pullOut.tick(1/30);
  assert(c.locked,model.name);
  const before = crimes;
  g.state = "paused";
  assert(C.cityContinueSave());
  const rec = JSON.parse(localStorage.getItem(key)).lastPos.seat?.car;
  assert.equal(rec?.name,model.name);
  C.cityVehiclesReset(); C.cityScrapCar(c);
  P.driving = false; P._vehicle = null;
  resume();
  const back = P._vehicle;
  assert(P.driving && back && back !== c && back.stolen && !back.owned,model.name);
  assert.equal(C.cityCars.length,1);
  assert.equal(back.model.name,model.name);
  assert.equal(back.model.unit,model.unit);
  assert.equal(back.color,c.color);
  assert.equal(back.engineHp,78);
  assert.equal(back.heading,1.25);
  assert.equal(back.v,0);
  assert.equal(crimes,before);
  assert.deepEqual([back.pos.x,back.pos.z],[36,39]);
  C.cityScrapCar(back); P.driving=false; P._vehicle=null;
  P.pos.set(16,0,27);
}
assert.deepEqual(errors,[]);
print({frontier,device,roadCars:C.cityEcon.CARS.length,total:roster.length});
