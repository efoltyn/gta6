// Feed the actual late-join handler with an unloaded bank. The guest should
// rebuild the host's wall cuts only, never deal the original blast again.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({frontier,device}), C = G.CBZ, T = G.THREE, net = C.net;
const A = C.city.arena = {root:new T.Group(),lots:[],annex:{lots:[]}};
C.scene.add(A.root);
Object.assign(C.game,{mode:"city",state:"playing"});
Object.assign(net,{id:2,hostId:1,active:true});
let time = performance.now();
Object.defineProperty(performance,"now",{value:()=>time,configurable:true});
const tick = order => C.always.find(t=>t.order===order).fn(.016);
const retry = (ms=500) => {time+=ms;tick(46.309);};
function town(b,id=1) {
  for(const f of net._evHandlers.town)f({e:"town",id,b});
  tick(46.31);
}
function lot(ox,oz=0) {
  const group = new T.Group();
  group.position.set(ox,0,oz); A.root.add(group);
  return {cx:ox,cz:oz,kind:"bank",building:{ox,oz,w:12,d:10,h:6.4,storeys:2,
    windows:[],colliders:[],group}};
}
const hit = (x,n=1) => [x,0,x,2,5,2,10,[0,0,1],{direct:true,W:2,ke:n}];
const all = C.structure.allLots, damage = C.collapse.damage;
let scans=0,blasts=0;
const calls = [];
C.structure.allLots = ()=>{scans++;return all();};
C.detonate = C.cityExplosion = C.cityHurtPlayer = ()=>{blasts++;};
C.collapse.damage = (...args)=>{
  const result = damage(...args);
  calls.push(result);
  return result;
};
const bank = lot(-100.003);
town([hit(-100)],7);              // non-host
assert.equal(scans,0);
town([hit(-100)]);
assert.equal(calls.length,0);
C.structure.extraLots.push(bank);
retry(499);
assert.equal(calls.length,0);
retry(1);
assert.equal(calls.length,1);
assert.ok(calls[0]?.queued);
const idle = scans;
for(let i=0;i<500;i++)retry();
assert.equal(scans,idle);
assert.equal(blasts,0);

// Bound the work per update. A missing group, demolition and a changed room
// must not leave a duplicate waiting to cut a rebuilt or unrelated building.
const seen=[];
C.collapse.damage = (b,p,r,e,d,o)=>{seen.push(o.ke);return true;};
const annex = lot(22), down = lot(30), cold = lot(38);
down.demolished = true;
const group = cold.building.group; cold.building.group = null;
A.annex.lots.push(annex);
A.lots.push(down,cold);
town([hit(22,1),hit(30,2),hit(38,3),null,hit(Infinity)]);
assert.deepEqual(seen,[1]);
down.demolished=false; cold.building.group=group;
retry();retry();
assert.deepEqual(seen,[1,3]);
for (const event of ["_offline","host","welcome"]) {
  town([hit(55)]);
  for (const f of net._handlers[event]) if(f.name==="clearCuts") f();
  A.lots.push(lot(55));retry();A.lots.pop();
}
assert.deepEqual(seen,[1,3]);
seen.length=0;
town(Array.from({length:300},(_,i)=>hit(22,i)));
assert.equal(seen.length,4);
for(let i=0;i<70;i++)retry(16);
assert.deepEqual(seen,Array.from({length:260},(_,i)=>i+40));
town([hit(72)]);
C.city.arena = {root:new T.Group(),lots:[lot(72)]};
retry();
const cuts=seen.length;
assert.equal(cuts,260);
assert.equal(blasts,0);
// Check both a new run with the same arena and a fresh arena.
C.game.townRun=(C.game.townRun||0)+1;
tick(.4);
C.collapse.damage(bank.building,{x:1,y:2,z:3},2,10,null,{ke:2});
assert.equal(net.houseBlows().length,1);
town([hit(83)]);
C.game.townRun=(C.game.townRun||0)+1;
C.city.arena.lots.push(lot(83));
retry();
assert.equal(net.houseBlows().length,0);
C.collapse.damage(bank.building,{x:1,y:2,z:3},2,10,null,{ke:2});
assert.equal(net.houseBlows().length,1);
C.city.arena=A;
assert.equal(net.houseBlows().length,0);
const list = Array.from({length:1000},(_,i)=>lot(i,500));
let visits = 0;
const newList = new Proxy(list,{get(o,k){if(k===Symbol.iterator) visits++;return o[k];}});
C.structure.allLots = ()=>newList;
town([hit(-42)]);
for(let i=0;i<60;i++)retry(500);
assert.ok(visits<=12);
C.structure.allLots=()=>[lot(-42)];
const count=seen.length;
retry();
assert.equal(seen.length,count+1);
retry(5000);
assert.equal(seen.length,count+1);
G.print("structural join passed",{frontier,device,cuts,scans,blasts,visits});
