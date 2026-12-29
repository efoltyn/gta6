// Exercise the real sweep, FPS gunHit and movement code on a tiny city street.
import assert from "node:assert/strict";
import fs from "node:fs";
import {loadGame} from "./lib/city-node.mjs";
const read=fs.readFileSync;
fs.readFileSync=function(path,...args){
  const src=read.call(this,path,...args);
  if(String(path).endsWith("/city/peds.js")) return src.replace("function gunpointSweep(dt) {",
    "CBZ.testGunpoint={gunpointSweep,think,move,rebuildPedGrid}; function gunpointSweep(dt) {");
  if(String(path).endsWith("/systems/fpsmode.js")) return src.replace("function cityGunHit(a, hit, w, shotDir) {",
    "CBZ.testGunHit=cityGunHit; function cityGunHit(a, hit, w, shotDir) {");
  return src;
};
const frontier=process.argv.includes("--frontier"), device=process.argv.includes("--phone")?"phone":"desktop";
const {CBZ:C,THREE:T,print,errors}=loadGame({frontier,device});
fs.readFileSync=read;
Object.assign(C.game,{mode:"city", state:"playing", wanted:0});
C.cityNav=C.pedNav=null;C.floorAt=()=>0;
const G=C.testGunpoint;
C.player.pos.set(0,0,0);C.camera.position.set(0,1.5,1);
C.city.arena={root:new T.Group(),lots:[],roads:[],shopLots:[],groundHeightAt:()=>0,clampToCity(){}};
C.cityWorldEnsure();
let ads=false, clear=true, rays=0;
C.cityHasGun=()=>true; C.isADS=()=>ads; C.playerAimDir=out=>out.set(0,0,-1);
C.clearLineOfFire=()=>{rays++;return clear;};
C.now=1500;
function person(x,z) {
  const p=C.cityMakePed(x,z,()=>.54,{armed:false,job:"clerk",allowVisibleSpawn:true});
  Object.assign(p,{armed:false,_holster:null,hp:100,maxHp:100,aggr:.1,state:"idle",controlled:false,alarmed:0,fear:0});
  C.cityPeds.push(p); C.city.arena.root.add(p.group); return p;
}
function tick(n,t) {
  for(let i=0;i<n;i++) {
    C.now+=1000/60;
    G.rebuildPedGrid(); G.gunpointSweep(1/60);
    if(t && i%5===0) G.think(t,5/60,true);
  }
}
for(const grid of [false,true]) {
  C.CONFIG.PED_SCAN_GRID=grid;
  ads=false;tick(1);C.cityPeds.length=0;
  const p=person(0,-3), behind=person(0,-5), side=person(2,-3);
  rays=0;tick(20,side);
  assert.equal(rays,0);assert(!p.surrender && !side.surrender);
  ads=true;clear=false;tick(30);assert(!p.surrender);
  clear=true;tick(5,p);assert(!p.surrender);
  tick(30,p);assert(p.surrender && p.char.handsUp);
  assert(C.cityGunpointTarget()===p && !side.surrender && !behind.surrender);
  C.testGunHit(p,{head:false,dist:3,point:new T.Vector3(0,1,-3)},
    {key:"pistol",damage:6,dropStart:10,range:40,knock:1,headMult:1},new T.Vector3(0,0,-1));
  assert(p.hp>0 && p.hp<100);assert(!p.surrender && !p.poseHandsUp && !p.char.handsUp);
  assert.equal(p.state,"flee");assert(p.target.z<p.pos.z);
  assert.equal(C.cityMarkGunpoint(p,1.6),false);
  assert.equal(C.cityScare(p,C.player),"bolt");
  const target=p.target.clone();
  C.citySurvivedShot(p,2,0);
  assert.deepEqual(p.target,target);
  C.fpsFiring=()=>true;tick(60,p);
  assert(!behind.surrender && !side.surrender);
  C.fpsFiring=()=>false;tick(30,p);
  assert.equal(p.state,"flee");assert(!p.surrender && !p.char.handsUp);
  const start=p.pos.z;
  for(let i=0;i<36;i++) {tick(1); G.move(p,1/60,false,1,16);}
  assert(p.pos.z<start-.2);
  ads=false;tick(2);
  assert(!behind.surrender);
  // A remote character's yaw points toward +Z. Only the acquired
  // person raises their hands, and a wounded runner stays in flight.
  const guest={aim:true,armed:true,pos:new T.Vector3(0,0,-8),group:{rotation:{y:0}}};
  C.cityRemoteGunpoint(guest); C.now+=400; C.cityRemoteGunpoint(guest);
  assert(behind.surrender && !p.surrender && !side.surrender);
  assert(C.citySurvivedShot(behind,0,-8));C.now+=400;C.cityRemoteGunpoint(guest);
  assert(!behind.surrender && behind.target.z>behind.pos.z);
  print({frontier,device,grid,hp:p.hp,flightMetres:+(start-p.pos.z).toFixed(2)});
}
assert.deepEqual(errors,[]);
