// Exercise the city event bus, hands, security controls and damage with both layouts.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier");
const world=loadGame({frontier,device:frontier?"phone":"desktop"});
const C=world.CBZ,T=world.THREE,N=C.news;
C.game.mode="city"; C.game.state="playing";
C.city.arena={root:new T.Group(),roads:[],lots:[],shopLots:[],groundHeightAt:()=>0};
C.player.pos.set(0,0,0);
C.cityAlarm=C.cityCrime=()=>{};
const now=()=>N.audit().pushed;
const d={attacker:"republic",target:"republic",attackerName:"Republic",nationName:"Republic",byPlayer:true,place:"Port Don",x:3,z:4};
const begin=now();
if (frontier) {
  assert.equal(C.aerial.locate(770,-910),"White House");
  assert.equal(C.aerial.locate(670,-710),"200 m southwest of the White House");
  assert.equal(C.aerial.locate(-640,-895),"Capitol");
  assert.equal(C.aerial.locate(0,-2900),"Pinecrest");
  assert.equal(C.aerial.locate(0,-2100),"800 m south of Pinecrest");
}
assert.equal(C.aerial.locate(NaN,0),"");
for(const type of ["nuke-launched","airstrike-ordered","bunker-strike-ordered","sortie","attack-armed","nuclear-inbound","missile-launched","bomb-armed","airstrike-aborted","nuke-cancelled"])
  N.event(type,{...d,text:"Test operation"});
N.event("act",{verb:"strike-own",headline:"Test operation"});
N.wire("Nuclear sortie airborne, one weapon inbound.");
N.event("explosion",{x:1,z:9,nuke:true,managed:true});
assert.equal(now(),begin);
N.event("nuke",{...d,sortie:"sortie:001"});
assert.match(N.current().h,/^President orders nuclear strike on own people/);
assert.equal(N.current().at.x,3);
N.event("airstrike",{...d,sortie:"sortie:002"});
assert.match(N.current().h,/^President orders airstrike on own people/);
N.event("airstrike",{...d,intended:"other",sortie:"sortie:003"});
assert.match(N.current().h,/hits home territory/);
N.event("nuke",{...d,attacker:"other",attackerName:"Northland",sortie:"sortie:004"});
assert.match(N.stories().at(-1).h,/Northland uses nuclear weapon against Republic/);
N.event("nuke",{x:78,z:123,place:"The Docks"});
assert.match(N.stories().at(-1).h,/Nuclear blast in The Docks/);
console.log("PASS incidents",N.stories().map(s=>s.h));
// A breaking story must survive a burst of downstream casualty notices.
const held=N.current();
for(let i=0;i<24;i++) N.push("Test notice "+i,{kind:"breaking",rank:2});
assert.equal(N.current(),held);
assert(N.stories().includes(held));
assert.equal(N.stories().length,16);

C.now=800;
const npc=()=>({kind:"ped",hp:100,maxHp:100,pos:new T.Vector3(),group:new T.Group(),target:new T.Vector3(),char:{}});
const testThrow=(v,wall,kind="floor")=>{
  const p=npc(); C.cityThrowStart(p,kind);
  assert.equal(p.hp,100);
  C.trauma.slam(p,v,{wall});
  if(wall){const hp=p.hp; C.trauma.slam(p,5,{}); assert.equal(p.hp,hp)}
  return 100-p.hp;
};
const hurt=[testThrow(3),testThrow(6),testThrow(9),testThrow(9,true),testThrow(13,true)];
assert(hurt[0]<=2 && hurt[1]>0 && hurt[1]<hurt[2] && hurt[2]<hurt[3] && hurt[3]<hurt[4] && hurt[4]===38);
assert(testThrow(8,false,"bed") < testThrow(8));
console.log("PASS throw harm",hurt);
const guard=Object.assign(npc(),{_protUnit:"mansion",_protIndoor:"door",staffPost:{},moveOrder:{},_faceT:0.5,speed:4,state:"fight",rage:{isPlayer:true}});
C.cityGuardShot(guard);
assert(!guard.staffPost&&!guard.moveOrder&&!guard.speed&&!guard._faceT);
assert(C.cityGuardReeling(guard));
C.now+=310;
guard.char.footStep={on:true};
assert(C.cityGuardReeling(guard));
guard.char.footStep.on=false;
assert(!C.cityGuardReeling(guard)&&C.cityGuardOffPost(guard));
guard.state="walk";guard.rage=null;
assert(!C.cityGuardOffPost(guard));
guard.char.fall={on:true};
assert(C.cityGuardOffPost(guard));
console.log("PASS interrupted guard motion");
C.presidency.seat=()=>true;
const api={alive:()=>true,label:o=>o.label,fire:o=>o.id};
const opts=["order-detain","order-kill","rs-hand-grab","order-here","order-follow","order-stand"].map(id=>({id,label:id.split("-").pop(),bad:true}));
const whole=C.peopleWords.fold({t:npc(),layers:["ped"]},opts,api), top=whole.filter(o=>!o.silent);
const labels=[],ids=whole.filter(o=>o.silent).map(o=>o.id);   // (hold E takes him whether the word stands there or not)
function scan(rows,depth=0){
  assert(depth<10&&rows.length<=5,rows.map(o=>o.id).join());
  for(const o of rows){
    const label=typeof o.label==="function"?o.label():o.label;
    assert(!label.includes("/"));
    labels.push(label);ids.push(o.id);
    if(o.next)scan(o.next(),depth+1);
    else if(o.fn)assert.equal(o.fn(),o.id);
  }
}
scan(top);
const order=top.find(o=>o.label==="Order");
assert(order);
assert(!top.some(o=>o.id==="order-kill"||o.id==="order-detain"));
assert.deepEqual(Array.from(order.next(),o=>o.id).slice(0,2),["order-kill","order-detain"]);
for(const o of opts) assert(ids.includes(o.id),o.id+" not in "+ids.join());
// With one eligible order it still takes the word Order first.
const publicActions = [{id:"rs-hand-grab",label:"Grab"},{id:"threaten",label:"Threaten"}];
function menu(pass, layers = ["ped"]) {
  return C.peopleWords.fold({t:npc(),layers},pass,api).filter(o=>!o.silent);
}
for (const order of opts.slice(0,2)) {
  const single = menu([...publicActions,order]);
  assert.deepEqual(single.map(o=>o.label), ["Threaten","Order","Grab"]);
  assert.deepEqual(single[1].next().map(o=>o.id), [order.id]);
}
const service = menu([...publicActions,...opts.slice(0,2),{id:"sell",label:"Buy",counter:true}],["ped","ped:vendor"]);
assert.equal(service[0].label,"Buy");
assert(service.some(o=>o.label==="Order"));
assert(!menu(publicActions).some(o=>o.label==="Order"));
process.stdout.write(JSON.stringify({frontier,hurt,labels,stories:N.stories().map(s=>s.h)})+"\n");
