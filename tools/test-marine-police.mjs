// A real Kestrel, uniformed crew and yacht on a controlled piece of water.
// Run with node tools/test-marine-police.mjs [--frontier] [--desktop]
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const frontier=process.argv.includes("--frontier"), device=process.argv.includes("--desktop")?"desktop":"phone";
const {CBZ:C,THREE:T,print}=loadGame({frontier,device,search:"seed=90210"});
const {game:g,player:P,marinePolice:M}=C,root=new T.Group();
Object.assign(g,{mode:"city",state:"playing",cityOrigin:"exec",cityOriginPicked:true});
C.scene.add(root);
C.city.arena={root,minX:-800,maxX:800,minZ:-800,maxZ:800,xLines:[],zLines:[],lots:[],shopLots:[],roads:[],groundHeightAt:()=>0};
C.cityWorldEnsure();
const water=(x,z)=>z<0;
Object.assign(C,{cityWaterAt:water,citySeaHeightAt:()=>0,citySeaBedDepth:()=>15,floorAt:()=>0});
const rec=C.marineHulls.get("yacht"), yacht=C.cityMakeCar(0,-390,0,false,C.cityEcon.carByName(rec.model),0,null);
C.cityWakeCar(yacht);
// The saloon has solid side walls and an opening at the stern. Use a
// rotated, pitching yacht to exercise the shared world-to-hull conversion.
const shot=(x,z,dx,dz,n)=>{
  const from=yacht.group.localToWorld(new T.Vector3(x,rec.spec.deckY+1,z));
  const d=new T.Vector3(dx,0,dz).transformDirection(yacht.group.matrixWorld);
  return C.marineCabinBetween(yacht,from,d,n);
};
yacht.group.rotation.set(.09,1.1,.02);
assert(shot(-6,0,1,0,10));
assert(!shot(-6,0,1,0,2));
assert(!shot(0,-12,0,1,7));
assert(shot(1.9,-12,0,1,7));
yacht.group.rotation.set(0,0,0);
const hz=device==="phone"?30:60,step=C.updaters.find(k=>k.order===12.76).fn;
const decks=C.updaters.find(k=>k.order===9.4&&String(k.fn).includes("deckScanT")).fn;
const platforms=C.updaters.find(k=>k.order===9.5&&String(k.fn).includes("activeMode")).fn;
const marine=C.updaters.find(k=>k.order===38.8&&String(k.fn).includes("nMarine")).fn;
const tick=t=>{for(let i=0;i<Math.round(t*hz);i++){
  decks(1/hz);platforms(1/hz);step(1/hz);marine(1/hz);
  const s=M.status();
  if(s) for(const o of s.crew)if(o._npcAttached)C.npcLife.syncAttached(o,1/hz);
}};
function person(x,pirate){
  const a=C.cityPostNpc(x,-403,{kind:pirate?"gang":"civilian",job:"Deckhand",armed:pirate,weapon:pirate?"AK-47":null,
    hp:100,controlled:true,allowVisibleSpawn:true});
  a.pos.set(x,2.44,-403);a.pirateCrew=pirate;a._pirAboard=pirate;return a;
}
const a=person(0,true),guest=person(1,false),other=person(-6,true);
P.pos.set(-2,2.44,-400);P.dead=false;P.hp=100;
guest.hostage=guest._pirCaptured=true;
g.cityWanted=5;
tick(2);assert.equal(M.status(),null);
assert(!M.dispatch(yacht,[]));assert(!M.dispatch(yacht,[guest]));
a.restraint=true;assert(!M.dispatch(yacht,[a]));a.restraint=false;
C.cityWaterAt=(x,z)=>Math.hypot(x,z+390)<30;assert(!M.dispatch(yacht,[a]));
C.cityWaterAt=water;
const roster=C.cityPeds.length;
assert(M.dispatch(yacht,[a]));
const canceled=M.status().boat;
tick(.1);M.clear();tick(.3);
assert(!M.status() && !canceled.group.parent);
assert.equal(C.cityPeds.length,roster,"Canceled launch left crew in the world");
assert(M.dispatch(yacht,[a]));
// Calls to the same incident reuse the responding unit.
const assigned=M.status().boat;
assert(M.dispatch(yacht,[a]));
assert.equal(M.status().boats.length,1);
assert.equal(M.status().boat,assigned);
const first=M.status(),b=first.boat,old=b.pos.clone();
assert(first.eta>0 && b._marinePolice);
assert.equal(C.cityEnterVehicle(b),false);
g.state="paused";tick(1);assert.equal(old.distanceTo(b.pos),0);g.state="playing";
// Include the actual Kestrel moving deck. A probe at the helm returns a
// floor, but the captain must be able to drive despite that floor.
guest.pos.copy(a.pos);tick(1);
const surface=C.builtTopAt(b.pos.x,b.pos.z,2);
assert(surface>-.25 && b._deckRig?.contains(b.pos.x,surface,b.pos.z));
assert(C.mpSails(b.pos.x,b.pos.z,surface));
const height=C.frontier?.height;
let terrain=0;
if(height)C.frontier.height=(...args)=>{terrain++;return height(...args);};
try { assert.equal(C.ground.sink(b.pos.x,b.pos.z,surface),0); }
finally { if(height)C.frontier.height=height; }
assert.equal(terrain,0,"The foot solver sampled terrain beneath a moving hull");
assert(b.pos.distanceTo(old)>2 && b.v>0,"stopped by own moving deck");
tick(12);
let s=M.status();
assert(s && !s.shots && !s.hits);
assert(s.crew.length===3 && s.crew.every(o=>o._castFit==="police" && o._marinePolice && o._npcAttached.parent===b.group));
const light=b.group.getObjectByName("marine-police");
assert(light && b.group.getObjectByName("deck_gun_muzzle"));
assert.equal(b.group.getObjectByName("hull_surface").material.color.getHex(),0xecf0ee);
assert.equal(C.marineHulls.build("patrol").getObjectByName("hull_surface").material.color.getHex(),0x415160);
assert(old.distanceTo(b.pos)>120);
const channel=light.children.filter(m=>m.material.isMeshBasicMaterial&&!m.material.map)[0],flash=new Set();
for(let i=0;i<10;i++){tick(.09);flash.add(channel.material.color.getHex());}
assert.equal(flash.size,2);
guest.pos.z-=12;P.pos.copy(a.pos);tick(2);
assert.equal(M.status().shots,0);
P.pos.set(3,2.44,-380);
const net=C.net, list=C.netRemoteList;
C.net={...net,active:true};C.netRemoteList=out=>out.push({way:{last:()=>a.pos}});
tick(.6);assert.equal(M.status().shots,0);C.net=net;C.netRemoteList=list;
const clear=C.clearLineOfFire;C.clearLineOfFire=()=>false;tick(2);assert.equal(M.status().shots,0);
C.clearLineOfFire=clear;
for(let i=0;i<hz*12&&!M.status()?.shots;i++)tick(1/hz);
assert(M.status()?.shots>0);
// A bystander steps into a round already in flight.
guest.pos.copy(a.pos);tick(.18);assert.equal(a.hp,100);guest.pos.z-=15;
tick(5);s=M.status();
assert(a.dead && s.hits===3 && s.phase==="returning" && s.eta===null);
assert.deepEqual([P.hp,guest.hp,other.hp],[100,100,100]);
tick(37);assert(!M.status());assert(!b.group.parent);assert(!b._deckRig);
for(const o of first.crew.concat(s.crew)) assert(!C.cityPeds.includes(o));
const raiders=[other,...Array.from({length:4},(_,n)=>person(n,true))];
assert(M.dispatch(yacht,raiders));tick(5);
const both=M.status();
assert.equal(both.boats.length,2);assert.equal(both.crew.length,6);
assert(both.boats.every(c=>c._deckRig?.active && c.v>0));
const killed=both.crew[0];
C.cityHurtPed(killed,999,{attacker:other,byPlayer:false,cause:"shot"});
assert(killed.dead);tick(.25);
assert.equal(both.boats[0].v,0);
const taken=both.boats[1],at=taken.pos.clone();taken.player=true;
tick(.5);assert.equal(at.distanceTo(taken.pos),0);
M.clear();M.clear();assert.equal(M.status(),null);
assert(!both.boats[0].group.parent&&both.boats[0]._reap);
assert(taken.group.parent && taken._deckRig && !taken._marinePolice && !taken._navalMission);
assert(C.cityPeds.includes(killed) && !killed._npcAttached);
assert(both.crew.slice(1).every(o=>!C.cityPeds.includes(o)));
print(JSON.stringify({frontier,device,hz,eta:first.eta,shots:s.shots,hits:s.hits,crew:both.crew.length,boats:both.boats.length,
  lights:flash.size,deckTop:surface,protected:[P.hp,guest.hp,other.hp],cleanup:true}));
