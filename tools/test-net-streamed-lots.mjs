// A guest can first visit a building long after the host's town packet.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const {CBZ:C, THREE:T, print, errors} = loadGame({frontier,device:"phone"});
const net=C.net, S=C.structure, D=C.cityDemolition;
const A=C.city.arena={root:new T.Group(),lots:[],annex:{lots:[]}};
C.scene.add(A.root);
Object.assign(C.game,{mode:"city",state:"playing"});
Object.assign(net,{id:2,hostId:1,active:true});
let time=performance.now(), day=10, scans=0, hits=0;
Object.defineProperty(performance,"now",{value:()=>time,configurable:true});
C.paceTime=v=>v==null?day:(day=v);
const all=S.allLots;
S.allLots=()=>{scans++;return all();};
C.cityHurtPlayer=C.cityKillPlayer=C.cityKillPed=C.cityExplosion=C.detonate=S.hit=S.charge=()=>{hits++;};
const run=C.always.find(t=>t.order===46.31).fn;
function tick(ms=500) {time+=ms;run(.016);}
function ev(e,m,id=1) {for(const f of net._evHandlers[e])f({...m,e,id});}
function lot(x) {
  const group=new T.Group(); A.root.add(group); group.position.x=x;
  const col={minX:x-3,maxX:x+3,minZ:-4,maxZ:4};
  C.colliders.push(col);
  return {cx:x,cz:0,kind:"bank",building:{ox:x,oz:0,w:6,d:8,h:6.4,storeys:2,
    windows:[],platforms:[],losMeshes:[],doors:[],colliders:[col],group}};
}
const down=x=>({x,z:0,at:10});
const damage=x=>({k:x+",0",dmg:7,sev:.2,fl:[.9,.8],g:{1:.2}});
const snap=(list,r)=>ev("town",{p:10,d:{v:1,list},s:{v:1,r}});
snap([down(20),down(30),down(40)],[damage(50),damage(60)]);
tick();
const annex=lot(20), extra=lot(30), cold=lot(50), canceled=lot(40);
const group=cold.building.group;cold.building.group=null;
A.annex.lots.push(annex); S.extraLots.push(extra);
A.lots.push(cold,canceled);
ev("bldr",down(40));ev("bldr",down(60));
ev("bldr",down(20),9);ev("bldx",down(40),9);
tick(499);assert.equal(D.has(annex),false);
tick(1);
for (const l of [annex,extra]) {
  assert.ok(D.has(l)&&l.demolished);
  assert.equal(l.building.group.visible,false);
  assert.ok(!C.colliders.includes(l.building.colliders[0]));
}
assert.equal(D.has(canceled),false);
assert.equal(S.serialize().r.length,0);
cold.building.group=group;tick();
assert.deepEqual(S.serialize().r,[damage(50)]);
const idle=scans;
for(let i=0;i<120;i++)tick();
assert.equal(scans,idle);
ev("bldr",down(20));
assert.ok(!D.has(annex)&&annex.building.group.visible);
assert.ok(C.colliders.includes(annex.building.colliders[0]));
assert.ok(D.applyOne(down(20)));
assert.equal(D.applyOne(down(20)),false);
ev("bldr",down(30)); assert.equal(D.has(extra),false);
assert.ok(D.applyOne(down(30)));

// A rebuild can arrive before the town callback, or while the lot is absent.
snap([down(40)],[damage(60)]);
ev("bldr",down(40)); ev("bldr",down(60)); tick();
A.lots.push(lot(60));tick();
assert.ok(!D.has(canceled));assert.equal(S.serialize().r.length,1);
ev("bldx",down(40));tick();
assert.ok(D.has(canceled));
ev("bldr",down(40));ev("bldx",{...down(40),at:0});tick();
assert.equal(D.has(canceled),false);
ev("bldx",{...down(40),at:0,h:1});tick();
assert.ok(D.held(canceled));

// A queued snapshot never crosses worlds. A large ready batch is sliced.
snap([],[damage(70)]);tick();
C.game.townRun=(C.game.townRun||0)+1;tick();C.game.townRun=(C.game.townRun||0)+1;
A.lots.push(lot(70));tick();
assert.equal(S.serialize().r.length,1);
const n=Array.from({length:9},(_,i)=>80+10*i);
A.lots.push(...n.map(lot));snap([],n.map(damage));tick();
assert.equal(S.serialize().r.length,5);
tick(16);tick(16);
assert.equal(S.serialize().r.length,10);
// Same-length annex replacement invalidates the cached lot list.
snap([down(200)],[]);tick();
const fresh=lot(200);
A.annex.lots[0]=fresh;tick();
assert.ok(D.has(fresh));
fresh.building.group.removeFromParent();
ev("bldr",down(200));
assert.ok(D.healed(fresh));
assert.ok(!C.colliders.includes(fresh.building.colliders[0]));
A.root.add(fresh.building.group);
C.updaters.find(t=>t.order===34.5).fn(.016);
assert.ok(!D.has(fresh));
assert.ok(C.colliders.includes(fresh.building.colliders[0]));
assert.equal(hits,0);
assert.deepEqual(errors,[]);
print("PASS streamed guest buildings",{frontier,scans,hits});
