import vm from "node:vm";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const ctx = vm.createContext({ console, performance, setInterval(){}, addEventListener(){} });
ctx.window = ctx.self = ctx;
const world = { heads: { island: {sid:"leader", met:7, like:22} } };
const country = {name:"Isle",id:"island",office:{holder:"leader"}};
const C = ctx.CBZ = {CONFIG:{},cityPeds:[],game:{mode:"city"},cityWorldEnsure:()=>world,polity:{get:()=>country},
  onThird(){},onAlways(){},onUpdate(){},on(){},cityAddParkedCar:(x,z,h,spec)=>({spec,engineHp:95})};
for(const f of ["vendor/three.r187","world/materials","systems/fphands","entities/footwear","entities/character","entities/watch","city/outfits","city/peds","city/occupy","city/president_staff","city/headsofstate","city/motorcade","city/president_meet"]) {
  vm.runInContext(readFileSync(new URL("../src/"+f+".js",import.meta.url),"utf8"),ctx,{filename:f});
}
C.city={arena:{root:new ctx.THREE.Group()}};
const H=C.headsOfState, slots=new Set();
for(const role of ["minister","envoy"]) {
  const d=H.delegate("island",role);
  assert.deepEqual(H.delegate("island",role),d);
  slots.add(d.sid);
  const visitor = C.presidentMeet.faceOf({id:"state:island",head:d});
  assert.equal(visitor.title,d.title);
  assert.equal(visitor.sid,d.sid);
  const p=H.delegateBody("island",role,{x:2,z:3,y:1},.5);
  assert(p && p.char);
  assert.equal(p.name,d.name);
  assert.equal(p._sid,d.sid);
  assert.equal(p._delegateRole,role);
  assert.equal(C.officeTitle(p), d.title);
  assert.equal(C.wristwatch.styleOf(p.char),d.watch);
  assert(!p._headOf);
  const car=C.motorcade.kit.spawnCar(role,0,0,0);
  assert.equal(car.spec.modelName,role==="envoy"?"Adler Kanzler":"Voltra Ion");
  assert.equal(car.engineHp,95);
  assert(!car.armor);
  console.log(d.title,d.name,d.age,C.cityOutfitCatalog()[d.outfit].name,d.watch,car.spec.modelName);
}
assert.equal(slots.size,2);
country.office.holder="next";
assert(!slots.has(H.delegate("island","envoy").sid));
assert.deepEqual(world.heads,{island:{sid:"leader",met:7,like:22}});
country.dissolved=true;
assert.equal(H.delegate("island","envoy"),null);
