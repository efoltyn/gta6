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
// (Follow and Hold are one word: the one of the two he is not doing)
const press=(word)=>{ const o=I.cardOf(cand(guard)).set.find(v=>(typeof v.label==="function"?v.label():v.label)===word); assert(o,word+" not in "+labels(guard)); o.fn(); };
assert.deepEqual(labels(guard),["Follow","Threaten"]);
assert(!labels({...guard,_protUnit:"other"}).includes("Follow"));
assert(!labels({...guard,ko:2}).includes("Follow"));
press("Follow"); assert(labels(guard).includes("Hold")&&!labels(guard).includes("Follow"));
player.pos.x=8; tick();
assert.equal(guard.go.x,8);
// a man who comes at you while he is with you
const stranger={pos:{x:2,z:1}};
CBZ.cityPeds.push(stranger); tick();
assert.notEqual(guard.rage,stranger);
player.pos.x=0; guard.pos.x=1; tick(); guard.group.rotation.y=1;
press("Hold"); assert(labels(guard).includes("Follow"));
guard.pos.x=4; tick();
assert.equal(guard.go.x,1);
guard.pos.x=1; tick();
assert.equal(guard.group.rotation.y,1);
// beside a door he holds the door
press("Follow"); CBZ.now=(CBZ.now||0)+5000;
CBZ.city.arena.lots.push({building:{door:{x:0,z:3,nx:0,nz:1}}}); guard._doorNear=null; tick();
press("Guard door"); tick();
assert.equal(guard.go.z,2);
assert(Math.abs(guard.go.x)>0.9);
// the gate of the house, for the House's own men
CBZ.presidency={serves:p=>p._protUnit==="mansion"?"security":null,seat:()=>({id:"president"}),site:()=>({security:{gate:{x:1,z:4}}})};
CBZ.city.arena.lots.length=0; guard._protUnit="mansion"; guard.staffPost={}; guard._protIndoor={}; guard.pos.z=-0.8;
press("Follow"); assert(!guard.staffPost && !guard._protIndoor);
CBZ.now+=5000; guard._doorNear=null; press("Guard door"); tick();
assert.equal(guard.go.z,3);
// not his any more
CBZ.presidency.serves=()=>null; tick();
assert(!guard._order);
console.log("Guard Follow, Hold, Guard door and authority loss passed.");
