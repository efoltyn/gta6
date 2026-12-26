// Exercise actual city physics, combat and throws with deterministic controller input.
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol, a+" vs "+b);
function trial(frontier,size){
  const v=loadVerbsVM({mode:"city"}),{ctx,THREE:T,CBZ:C}=v;
  const load=name=>vm.runInContext(readFileSync(new URL("../src/"+name+".js", import.meta.url),"utf8"),ctx,{filename:name});
  ctx.localStorage={getItem:key=>key===(frontier?"cbz.frontier.size.v1":"cbz.city.size.v1")?JSON.stringify(size):null};
  C.FRONTIER=frontier;
  C.scene=new T.Scene();
  Object.assign(C.TUNE,{walkSpeed:2,runSpeed:5,crouchSpeed:1.2,playerRadius:.38});
  C.CITY={sprintMul:3.5};
  C.lerpAngle=(a,b,k)=>a+(b-a)*k;
  C.damp=(a,b)=>b;
  C.cityPeds=[];C.cityCops=[];
  // Replace the VM fixture with a player built from the saved measurements.
  load("entities/career_build");
  load("entities/player");
  const s=C.careerBuild.stats(),p=C.player,ch=C.playerChar;
  assert.deepEqual([...C.careerBuild.indices()],size);
  close(ch.metric.height,1.82*s.height);
  close(C.playerEyeHeight(),1.65*s.height);
  p.crouch=true; close(C.playerEyeHeight(),1.18*s.height); p.crouch=false;
  close(C.bodyMass(p),80*s.weight);
  close(C.bodyMass(C.verbs.playerActor()),80*s.weight);
  load("systems/physics");
  p.pos.set(0,0,0); p.stamina=100;
  C.keys.shift=true;C.keys.w=true;
  const walk=n=>{for(let i=0;i<n;i++){C.now+=1000/60;C.updatePlayer(1/60);}};
  walk(60);
  const start=p.pos.z;
  walk(60);
  const speed=start-p.pos.z;
  close(speed,7*s.speed,1e-3);
  close(C.playerSprintSpeed(),7*s.speed);
  p._mountedAnimal={}; close(C.playerSprintSpeed(),7);
  p._mountedAnimal=null; p._rideScale=1; close(C.playerSprintSpeed(),7*s.speed);
  C.keys.shift=false;
  walk(60);close(p.speed,5*s.speed);
  // Walk into a solid face. The resolved clearance must follow this body's radius.
  const edge=p.pos.z-1;
  v.world({colliders:[{minX:-2,maxX:2,minZ:edge-.1,maxZ:edge,y0:0,y1:4}]});
  walk(30); close(p.pos.z-edge,p.radius,1e-3);
  v.world();
  C.keys.w=false; walk(30);
  p.pos.set(0,0,0);
  ch.group.position.copy(p.pos);ch.group.rotation.set(0,0,0);
  const reach=C.verbs.reachOf("cross",p);
  const target=v.actor({x:0,z:1,yaw:Math.PI,stature:1});
  C.cityPeds=[target];
  C.scene.add(target.group);
  const punch=C.meleeScale(p,target);
  close(punch,s.strength*Math.pow(78/C.bodyMass(target),.6));
  C.cityEcon={count:()=>1,take:()=>true,ITEMS:{}};
  load("city/throwns");
  assert(C.cityThrowFromInventory({item:"Smoke Grenade",power:1}));
  const b=C.cityThrowns.live[0];
  close(b.y,1.68*s.height);
  close(-b.vz,15*s.strength);
  let stepBrick,brick;
  C.onAlways=(priority,fn)=>{if(priority===53.7)stepBrick=fn;};
  C.buildC4Brick=()=>brick=new T.Group();
  load("city/explosives");
  assert(C.cityC4Throw());
  const z0=brick.position.z;
  stepBrick(1/60);
  close((z0-brick.position.z)*60,13*s.strength);
  C.city={playerActor:C.verbs.playerActor(),note(){}}; C.onThird=C.onUpdate;
  load("city/combat");
  const tick=()=>{C.animChar(ch,0,1/60);v.frame(1/60);};
  for(let j=0;j<5;j++)tick();
  assert(C.citySwingOn(target));
  const hit=C.verbs.strikeOf(C.verbs.playerActor());
  assert(hit);
  for(let j=0;j<64&&!hit.landed;j++)tick();
  assert.deepEqual(v.errors,[]);
  assert(hit.landed);
  const damage=100-target.hp;
  close(damage,32*hit.res.dmgMul*punch);
  const impact=hit.res.force;
  for(let j=0;j<80;j++)tick();
  const t=v.actor({x:p.pos.x,z:p.pos.z+.9,yaw:Math.PI,stature:1});
  const grab=C.verbs.throw(p,t);
  assert(grab);
  for(let j=0;j<120&&!grab.tFree;j++)tick();
  const flight=C.verbs.flights[0] || t._phys;
  const launch=Math.hypot(flight.vx,flight.vz);
  assert.equal(grab.result.outcome,"open");
  assert.deepEqual(v.errors,[]);
  const result={speed,radius:p.radius,reach,punch,throwSpeed:-b.vz,impact,damage,launch};
  console.log(JSON.stringify({game:frontier?"Frontier":"Gang City",size,...result}));
  return result;
}
for(const frontier of [false,true]){
  const result=[[0,0],[10,10],[20,20],[20,0]].map(size=>trial(frontier,size));
  const [light,average,heavy,tall]=result;
  assert(light.speed>average.speed&&average.speed>heavy.speed);
  for(const k of ["radius","reach","punch","throwSpeed","impact","damage","launch"])assert(light[k]<average[k]&&average[k]<heavy[k]);
  close(tall.reach,heavy.reach);
}

// Other modes ignore a saved city build. A short sprint starts from rest.
{
  const {ctx,CBZ:C,THREE:T}=loadVerbsVM({mode:"escape"});
  ctx.localStorage={getItem:key=>key==="cbz.city.size.v1"?"[20,20]":null};
  C.scene=new T.Scene();
  Object.assign(C.TUNE,{walkSpeed:2,playerRadius:.38});
  C.SURV={sprintMul:3.2,staminaMax:100};
  C.lerpAngle=(a,b,k)=>a+(b-a)*k;
  C.damp=(a,b)=>b;
  for(const name of ["entities/career_build","entities/player","systems/physics"])
    vm.runInContext(readFileSync(new URL("../src/"+name+".js",import.meta.url),"utf8"),ctx,{filename:name});
  C.keys.w=C.keys.shift=true;
  C.player.stamina=0;
  C.updatePlayer(1/60);
  close(C.playerChar.stature,1);
  close(C.player.radius,.38);
  close(C.player.speed,6.4);
  close(C.playerEyeHeight(),1.65);
}
console.log("PASS");
