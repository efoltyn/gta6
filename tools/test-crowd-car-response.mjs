// A promoted pedestrian has a hidden crowd row. Hit one such pedestrian
// and observe real mob and crowdstore decisions across the driver's exit.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const THREE = createRequire(import.meta.url)("../src/vendor/three.r187.js");
function run({driver=true, fence=false, paused=false, immediate=false, armed=false, seed=33}={}) {
  const pos = new THREE.Vector3(0,0,-9);
  const player = {pos,velX:0,velZ:0};
  const PA = {pos,isPlayer:true};
  const C = {
    now:0, game:{mode:"city",state:"playing"}, city:{playerActor:PA}, cityPeds:[], cityCops:[], player,
    camera:{position:pos}, scene:new THREE.Scene(), deviceClass:"phone", CONFIG:{CROWD_CAP:200},
    floorAt:()=>0, onUpdate(){}, onAlways(){}, onReset(){}, cityHasGun:()=>armed,
    cityPaxAboard:()=>!driver, isSittingPresident:()=>true,
    cityFleeFrom(p,x,z){p.state="flee";p.target.set(p.pos.x-x,0,p.pos.z-z);},
    setCharPose(c,pose){c.pose=pose;},
    cityPostNpc(x,z,o){
      const group = new THREE.Group(); group.position.set(x,0,z); group.rotation.y=o.face;
      const p={group,pos:group.position,target:new THREE.Vector3(),kind:"civilian",state:"idle",char:{},hp:100};
      C.cityPeds.push(p); return p;
    }
  };
  const ctx=vm.createContext({window:{CBZ:C,THREE},CBZ:C,THREE,console,Math,performance});
  for(const file of ["entities/crowdstore","city/mob"])
    vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),ctx,{filename:file});
  const M=C.mob,S=C.crowds.S,id=M.form({at:{x:0,z:0},face:0,size:66,seed,kind:"protest",hold:true,quiet:true,anger:.75});
  const step=n=>{for(let k=0;k<n;k++){C.now+=1000/30;C.crowds._step(1/30);M._step(1/30);}};
  step(90);
  const A=M._agents();
  const rigged=Array.from(M.group(id).rows).filter(i=>S.hide[i]&&M.rigOf(i)&&!A.aside[i]);
  assert(rigged.length>=10, "need full rigs");
  const [hit,held,shot,watch,...rest]=rigged.map(i=>M.rigOf(i));
  pos.copy(hit.pos);
  player.driving=true; player._vehicle={pos,player:true,v:paused?0:10};
  if (paused) {
    step(30);
    assert(!rest.some(p=>p.state==="flee" || p.rage===PA),"parked car provoked a stampede");
    return;
  }
  held.restraint=true;
  shot._shotEscapeUntil=C.now+10000; shot.state="flee";
  watch.state="watch"; watch._cbResp="watch";
  let watched=0;
  C.cityBrain={unwatch(p){p._cbResp=null;watched++;}};
  for(const p of [watch,...rest]) {p._mobPose="pubFist";p.char.pose="pubFist";p.moveOrder={face:0};}
  if (fence) C.perimeter={clampOut(x,z,out){return Object.assign(out,{x,z,moved:true});}};
  M.carContact(hit,pos.x,pos.z,driver);
  hit.hp-=20;hit.ko=3;
  if(!immediate)step(36);
  player.driving=false;player._vehicle=null;
  step(96);
  const nearby=[watch,...rest];
  const charging=nearby.filter(p=>p.rage===PA && p.state==="fight").length;
  const escaping=nearby.filter(p=>p.state==="flee").length;
  assert.equal(watched,1);
  // The city witness system can also grab a person *after* the impact.
  const runner=nearby.find(p=>p.state==="flee" && !p.rage);
  assert(M.roadResponse(runner));
  runner.state="film"; runner._cbResp="film"; runner._cbUntil=C.now+5000;
  step(10);
  assert.equal(runner.state,"flee");
  assert.notEqual(runner._cbResp,"film");
  runner.state="film"; runner._cbResp="watch";
  step(10);
  assert.equal(runner.state,"flee"); assert.equal(watched,2);
  assert.equal(held.rage??null,null);
  assert.equal(shot.state,"flee");
  assert.equal(escaping+charging,nearby.length,"bystander returned to rally");
  assert(escaping>0);
  assert(nearby.every(p=>!p.moveOrder && !/pub(Fist|Cheer|Jeer|Push)/.test(p.char.pose)));
  if (driver && !fence && !armed) assert(charging>0 && charging<=7);
  if (!driver || fence) assert.equal(charging,0);
  if (armed) assert(charging<=2);
  // A blow after exit normally summons an audience for a fistfight. It
  // must not erase the crowd's decision to get away from the driver.
  if(charging && !armed){
    const target=nearby.find(p=>p.rage===PA);
    let audience=0;
    C.cityBrain.perform=(_,resp)=>{if(resp==="film") audience++;};
    target.mem=PA; target.hp-=5; step(2);
    assert.equal(audience,0);
    assert(nearby.every(p=>p.rage || M.roadResponse(p)));
  }
  console.log({driver, fence, immediate, armed, charging, escaping});
}
for(const options of [{},{driver:false},{fence:true},{immediate:true},{armed:true},{paused:true}])run(options);
