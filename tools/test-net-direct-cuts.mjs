// Two independent netseen clients. The renderer, lot stream and collapse
// acceptance are controlled so a confirmed shell can hit a missing building.
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const source=readFileSync(new URL("../src/net/netseen.js",import.meta.url),"utf8");
let time=0;
function client(id) {
  const handlers={},events={},ticks={},out=[],lots=[],hits=[],blasts=[];
  const net={active:true,id,hostId:1,players:new Map([[3,{}]]),guest:()=>id!==1,isHost:()=>id===1,
    on(k,f){(handlers[k]??=[]).push(f);},onEv(k,f){events[k]=f;},sendEv(m){out.push({...m,id});}};
  const C={net,game:{mode:"city",state:"playing"},city:{arena:{lots}},netRemoteActor:()=>null,
    collapse:{damage(b,p,r,e,d,o){if(b.refused)return null;hits.push(b.ox);return {queued:true};}},
    onAlways(k,f){ticks[k]=f;},
    detonate(x,y,z,k,o){
      if(id===1&&o.replay)assert.equal(out.at(-1).e,"boom");
      blasts.push(x);
      const lot=lots.find(l=>l.building.ox===x);
      if(lot)C.collapse.damage(lot.building,{x,y,z},2,8,{x:0,y:0,z:1},{direct:!lot.indirect,W:2});
    }};
  const env={CBZ:C,THREE:{Matrix4:class{},Vector3:class{}},performance:{now:()=>time},console};
  env.window=env;
  vm.runInNewContext(source,env);
  const emit=k=>{for(const f of handlers[k])f({});};
  emit("welcome");ticks[.4]();
  const add=x=>{const l={building:{ox:x,oz:0,group:{isObject3D:true}}};lots.push(l);return l;};
  return {C,hits,blasts,out,add,net,emit,fire:(x,path=true)=>C.detonate(x,2,4,"tank",{replay:path?{}:null}),
    receive:m=>events[m.e](JSON.parse(JSON.stringify(m))),tick(){time+=500;ticks[46.309]();}};
}
const host=client(1),g=client(2);
host.add(10);host.add(20).indirect=true;host.add(30).building.refused=true;
host.fire(10);host.fire(10);host.fire(20);host.fire(30);host.fire(40);host.fire(10,false);
assert.deepEqual(host.out.map(m=>m.e),["boom","wallCut","boom","wallCut","boom","boom","boom","boom"]);
const [first,cut,next,second]=host.out;
assert.equal(first.seq,cut.seq);assert.equal(next.seq,second.seq);
g.net.houseStrike([[99,0,99,2,4,2,8,0,{direct:true,W:2}]]);
g.receive(cut); // no corresponding boom
g.receive(first);
g.receive({...cut,id:3});
g.receive({...cut,w:[10,0,8,2,4,2,8,0,{direct:true}]});
g.add(10);g.tick();
assert.equal(g.hits.length,0);
g.receive(cut);g.receive(cut);g.tick();
assert.deepEqual(g.hits,[10]);
g.receive(next);g.receive(second);g.tick();g.receive(next);g.receive(second);g.tick();
assert.deepEqual(g.hits,[10,10]);
g.add(99);g.tick();
assert.deepEqual(g.hits,[10,10,99]);
assert.deepEqual(g.blasts,[10,10]);assert.equal(g.out.length,0);
const cold=client(2);
cold.receive(first);cold.receive(cut);cold.tick();
cold.add(10);cold.tick();cold.tick();
assert.deepEqual(cold.hits,[10]);assert.deepEqual(cold.blasts,[10]);
// Confirmations and snapshots can cross during a join. Applying one old
// cut twice must not spawn another physical hit or change the rebuilt lot.
const retry=client(2);
retry.C.game.state="paused";
retry.receive(first);retry.receive(cut);
assert.equal(retry.blasts.length,1);
retry.C.game.state="playing";
retry.net.houseStrike([cut.w]);retry.add(10);retry.tick();
retry.net.houseStrike([cut.w]);retry.tick();
assert.deepEqual(retry.hits,[10]);
retry.net.clearHouseDamage(10,0);
assert.equal(retry.net.houseBlows().length,0);
const rebuilt=client(2);
rebuilt.receive(first);rebuilt.receive(cut);
rebuilt.net.clearHouseDamage(10,0);rebuilt.add(10);rebuilt.tick();
assert.equal(rebuilt.hits.length,0);
// Host receives a geometry-only reply from the guest that has the house.
// No unaffiliated peer or unrelated surface can invent a wall strike.
const away=client(1);
away.C.structure={
  insideBuilding:(b,x,y,z)=>x===b.ox && y<8,
  surfaceContact:(b,x,y,z,W)=>b.ox===x && W===2 ? {normal:{x:0,y:0,z:1},radius:2}:null
};
let pos={x:10,y:4,z:4};
away.C.netRemoteActor=()=>({way:{last:()=>pos},pos:{x:0,y:50,z:0}});
away.C.structure.allLots=()=>[];
away.C.detonate=function(x,y,z,k,o){away.net.missingSurface(x,y,z,2,{});};
away.emit("welcome");
away.C.detonate(10,2,4,"tank",{byPlayer:true});
const msg=away.out.find(m=>m.e==="cutCheck");
assert(msg);
pos.y=80;
const reply={...msg,e:"cutSite",id:3,b:[10,0,0,10,9,10,0]};
for (const bad of [{id:51},{seq:23},{src:3},{b:[85,0,0,1,1,1,0]},{b:[10,0,0,1,1,1e9,0]}]) away.receive({...reply,...bad});
assert.equal(away.net.houseBlows().length,0);
away.receive(reply);away.receive(reply);
assert.equal(away.net.houseBlows().length,1);
assert.equal(away.net.houseBlows()[0][6],8.4);
assert.deepEqual(Array.from(away.net.lastHouseImpact.inside),[3]);
assert.equal(away.net.houseOccupants({ox:10}).length,0);
assert.equal(away.out.filter(m=>m.e==="wallCut").length,1);
const fleet=client(1);
fleet.C.structure={surfaceContact:()=>null};
for (let i=0;i<2;i++) fleet.C.detonate(24,2,4,"carcook",{});
for (let i=0;i<2;i++) fleet.C.detonate(24,2,4,"tank",{byPlayer:true});
assert.deepEqual(fleet.out.map(m=>m.k),["carcook","tank","tank"]);
const reset=client(2);
reset.receive(first);reset.receive(cut);reset.emit("_offline");reset.emit("welcome");
reset.receive(cut);reset.add(10);reset.tick();
assert.equal(reset.hits.length,0);
const many=client(2);
many.net.houseStrike([[99,0,99,2,4,2,8,0,{direct:true,W:2}]]);
for(let seq=1;seq<=300;seq++){many.receive({...first,seq});many.receive({...cut,seq});}
many.add(10);many.add(99);
for(let i=0;i<80;i++)many.tick();
assert.equal(many.hits.length,261);
assert.equal(many.hits.at(-1),99);
assert.equal(many.blasts.length,300);
console.log("Confirmed live direct cuts passed", {bytes:JSON.stringify(cut).length, queued:many.hits.length});
