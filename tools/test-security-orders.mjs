// node tools/test-security-orders.mjs — real registry, menu grouping, command decisions and order tick.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const ticks = new Map(), player = {isPlayer:true,pos:{x:0,y:0,z:0}};
const guard = {kind:"security",name:"Pat",_protUnit:"hire",_iOnly:true,pos:{x:1,y:0,z:0},group:{rotation:{y:1}}};
const CBZ = {
  game:{mode:"city",state:"playing"}, player, cityPeds:[guard], city:{arena:{lots:[]}},
  onUpdate(k,fn) { ticks.set(k,fn); }, onThirdDriving(){}, onAlways(){}, economyMode:()=>true,
  protection:{
    get:id=>id==="hire"?{principal:{kind:"player"}}:null,
    moveToward(g,x,z){g.go={x,z}; g.state="walk";}, release(g){g.go=null;}
  },
};
const ctx=vm.createContext({window:{CBZ},performance,console,addEventListener(){}});
for (const name of ["city/interactions","city/peoplewords","systems/command","city/orders"]) {
  vm.runInContext(readFileSync(new URL("../src/"+name+".js",import.meta.url),"utf8"),ctx,{filename:name});
}
const I=CBZ.interactions, tick=()=>ticks.get(36.4)(0.1);
const cand=t=>({t,kind:"ped",layers:["ped"],d:1});
const labels=t=>Array.from(I.listOf(cand(t)),x=>x.label);
function menu(index, third="Secure Area") {
  const actions=I.cardOf(cand(guard)).set;
  assert.equal(actions[0].label,"Order");
  assert(!actions.some(v=>v.label==="Hold here" || v.label==="Come"));
  actions[0].fn();
  const next=I.cardOf(cand(guard)).set;
  assert.deepEqual(Array.from(next,v=>v.label),["Hold Here","Follow Me",third]);
  assert.deepEqual(labels(guard),["Hold Here","Follow Me",third]);
  next[index].fn();
}
assert(!labels({...guard,_protUnit:"other"}).includes("Order"));
assert(!labels({...guard,ko:2}).includes("Order"));
menu(0);
guard.pos.x=4; tick();
assert.equal(guard.go.x,1);
guard.pos.x=1; tick();
assert.equal(guard.group.rotation.y,1);
menu(1);
player.pos.x=8; tick();
assert.equal(guard.go.x,8);
player.pos.x=0;
menu(2);
const stranger={pos:{x:2,z:1}};
CBZ.cityPeds.push(stranger); tick();
assert.notEqual(guard.rage,stranger);
stranger.rage=player; tick();
assert.equal(guard.rage,stranger);
stranger.pos.x=18; tick();
assert(!guard.rage);
CBZ.city.arena.lots.push({building:{door:{x:0,z:6,nx:0,nz:1}}});
menu(2,"Guard Entrance"); tick();
assert.equal(guard.go.z,5);
assert(Math.abs(guard.go.x)>0.9);
CBZ.presidency={serves:p=>p._protUnit==="mansion"?"security":null,seat:()=>({id:"president"}),site:()=>({security:{gate:{x:1,z:4}}})};
guard._protUnit="mansion";
guard.staffPost={}; guard._protIndoor={};
menu(2,"Guard Entrance"); tick();
assert.equal(guard.go.z,3);
assert(!guard.staffPost && !guard._protIndoor);
CBZ.presidency.serves=()=>null; tick();
assert(!guard._order);
console.log("Guard Order, Hold Here, Follow Me, Guard Entrance, Secure Area and authority loss passed.");
