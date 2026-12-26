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
  return {hits,blasts,out,add,net,emit,fire:(x,path=true)=>C.detonate(x,2,4,"tank",{replay:path?{}:null}),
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
