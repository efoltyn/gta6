import {loadVerbsVM} from "./lib/verbs-vm.mjs";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

for (const frontier of [false,true]) {
  const {ctx,CBZ:C,updaters}=loadVerbsVM({mode:"city"});
  const run=file=>vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),ctx,{filename:file});
  for (const file of ["systems/verbs_pickup","city/doorwork","city/door_attempt","city/door_contact"]) run(file);
  const p=C.player,ch=C.playerChar=C.makeCharacter({build:"m",physique:"average",skin:0xcc9988,hair:0x352820,torso:0x123456,arms:0x123456,collar:0x234567,legs:0x333333,shoes:0x222222});
  C.FRONTIER=frontier; C.cam={yaw:0}; C.now=1;
  let unit=null,street=[],strength=1,crimes=0,words=0,lock=false;
  C.city={note(){words++;}}; C.cityCrime=()=>crimes++; C.careerBuild={stats:()=>({strength})};
  C.cityDoorsNear=()=>street; C.cityHomeDoor={level:()=>0,broken:()=>lock=true};
  C.cityUnitDoors={at:()=>unit,mayOpen:d=>d.free||d.forced,setOpen:(d,b)=>d.open=b};
  const early=updaters.find(u=>u.order===9.95).fn;
  const timers=updaters.filter(u=>[86,91.55,91.58,91.6].includes(u.order)).sort((a,b)=>a.order-b.order);
  const scan=updaters.find(u=>u.order===40.81).fn;
  function runFor(t){
    const dt=1/(frontier?30:60);
    for(let i=0;i<t;i+=dt){
      C.now+=dt*1000;C.feelDt=dt;early(dt);
      ch.group.position.copy(p.pos);C.animChar(ch,0,dt);
      for(const {fn} of timers)fn(dt);
    }
  }
  function kick(d){
    p.pos.set(1,0,2); const wear=d._doorWear;
    assert(C.doorStrike());assert.equal(d._doorWear,wear);
    runFor(1.2);
  }
  p.pos.set(1,0,2);p.moveZ=-1;runFor(.1);
  const dr={wx:1,wz:1,col:{y0:0},_homeLot:{},_playerLock:()=>true};
  street=[dr];
  assert(C.doorDenied(dr,1,1));runFor(.26);
  assert(!dr.open);assert.equal(dr._doorWear,undefined);
  kick(dr);assert.equal(dr._doorWear,1);kick(dr);assert(!dr.open);kick(dr);assert(dr.open&&lock);
  p.moveZ=0;
  street=[{...dr,open:false,col:{y0:3}}];assert(!C.doorStrike());
  street=[];
  unit={x:1,z:1,free:true};assert(!C.doorStrike());unit.free=false;
  p.pos.z=0;assert(!C.doorStrike());p.pos.z=4;assert(!C.doorStrike());
  for(const [rating,hits] of [[1,3],[.72,5],[1.35,3]]){
    unit={x:1,z:1};strength=rating;
    for(let n=0;n<hits;n++){assert(!unit.forced);kick(unit);}
    assert(unit.open&&unit.forced);
  }
  unit={x:1,z:1,noForce:true};strength=1;
  for(let n=0;n<8;n++){assert(!unit.forced);kick(unit);}
  assert(unit.open&&unit.forced);
  const door={};p.pos.set(1,0,2);p.moveZ=-1;
  C.airDoorTry=k=>C.doorContact(door,1,1,k,true,6,()=>{door.open=true;});
  scan(.1);assert(!door.open);runFor(1);assert(door.open);
  unit={x:1,z:1};p.driving=true;assert(!C.doorStrike());p.driving=false;
  C.cityHasGun=()=>true;assert(!C.doorStrike());assert.equal(words,0);
  assert.equal(crimes,19);
  console.log({frontier,crimes,words,reinforcedHits:8,street:dr.open,airDoor:door.open});
}
