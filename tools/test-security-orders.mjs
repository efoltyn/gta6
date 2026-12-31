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
// Where a guard stands is one word at most: Hold on one who walks with you, Follow on one you told to hold, none at his own post.
const WHERE=/^(?:Hold|Guard door|Follow|Stand down|Back to post)$/, where=t=>labels(t).filter(l=>WHERE.test(l)).join();
const press=(word)=>{ const o=I.cardOf(cand(guard)).set.find(v=>(typeof v.label==="function"?v.label():v.label)===word); assert(o,word+" not in "+labels(guard)); o.fn(); };
const run=(s)=>{ for(let i=0;i<s*10;i++) tick(); };
assert.deepEqual(labels(guard),["Hold","Threaten"]);
assert.equal(where({...guard,_protUnit:"other"}),"");
assert.equal(where({...guard,ko:2}),"");
// told to hold he stands there, looking where he looked, and is not dragged along
press("Hold"); assert.equal(where(guard),"Follow");
guard.pos.x=4; tick(); assert.equal(guard.go.x,1);
guard.pos.x=1; tick(); assert.equal(guard.group.rotation.y,1);
player.pos.x=60; run(6); assert(guard._order,"sixty metres off he still holds");
// a street away for good: he comes by himself, and nobody pressed anything
player.pos.x=140; run(2); assert(guard._order,"not at once"); run(2); assert(!guard._order,"he was left behind"); assert.equal(where(guard),"Hold");
// called back: the detail has him again, and no order of its own
player.pos.x=0; press("Hold"); press("Follow"); assert(!guard._order); assert.equal(where(guard),"Hold");
// beside a door he holds the door
CBZ.now=(CBZ.now||0)+5000;
CBZ.city.arena.lots.push({building:{door:{x:0,z:3,nx:0,nz:1}}}); guard._doorNear=null; tick();
press("Guard door"); tick();
assert.equal(guard.go.z,2);
assert(Math.abs(guard.go.x)>0.9);
// (a guard you pay yourself keeps the door while you are out; the state's man comes after you)
const paid=CBZ.protection.get; CBZ.protection.get=id=>Object.assign(paid(id)||{},{fundingSource:"wallet"}); player.pos.x=140; run(6); assert(guard._order,"the paid man left the door");
CBZ.protection.get=paid; run(4); assert(!guard._order,"the state's man still stands at a door nobody is behind"); player.pos.x=0;
// the gate of the house, for the House's own men
CBZ.presidency={serves:p=>p._protUnit==="mansion"?"security":null,seat:()=>({id:"president"}),site:()=>({security:{gate:{x:1,z:4}}})};
CBZ.city.arena.lots.length=0; guard._protUnit="mansion"; guard.staffPost={}; guard._protIndoor={}; guard.pos.z=-0.8;
assert.equal(where(guard),"","a man on the gate has no word for where he stands");
// sent at somebody: Stand down, and nothing beside it that means the same
guard._order={kind:"detain",force:true,target:{pos:{x:3,y:0,z:0}},t:0}; assert.equal(where(guard),"Stand down"); guard._order=null;
// brought along from the gate, and left: he goes back to it by himself
CBZ.city.playerActor=player; assert(CBZ.cityOrders2.give(guard,"guard",player,true)); assert.equal(where(guard).replace("Guard door","Hold"),"Hold");
player.pos.x=140; run(4); assert(!guard._order,"he never goes back to the gate"); player.pos.x=0;
// not his any more
guard._protUnit="hire"; CBZ.presidency=null; CBZ.now+=5000; guard._doorNear=null; press("Hold"); assert(guard._order); guard._protUnit="gone"; guard.kind="civilian"; tick();
assert(!guard._order);
console.log("Guards: one word for where they stand, the door, left behind, on a job, and authority loss passed.");
