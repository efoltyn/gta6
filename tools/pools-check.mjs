import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as THREE from "three";

const ticks=new Map(), scene=new THREE.Scene(), P={pos:new THREE.Vector3(),stamina:100};
const C={scene,player:P,game:{mode:"city"},keys:{},islandModeOn:()=>false,
  city:{arena:{minX:-100,maxX:100,minZ:-100,maxZ:100}},
  waterPoolMaterial:()=>new THREE.MeshBasicMaterial(),waterClock:()=>2,
  onUpdate:(order,fn)=>ticks.set(order,fn),swimAnimStep:()=>0,poseSwimmer(){},
  waterSubmergenceAt:()=>0,waterField:{isSurfaceWater:()=>false}};
for(const f of ["pools","swim"])runInNewContext(readFileSync("src/city/"+f+".js","utf8"),{window:{CBZ:C,THREE},THREE,console});
const root=new THREE.Group();
scene.add(root);
root.rotation.y=.63;root.position.set(3,0,8);
const pools=C.cityPools;
const tick=(n=1,dx=0,dz=0)=>{for(let i=0;i<n;i++){
  ticks.get(9.9)(1/30);
  P.pos.x+=dx;P.pos.z+=dz;
  ticks.get(45.8)(1/30);
}};
for(const kind of ["yard","indoor","infinity","courtyard","yacht"]){
  const p=pools.add(root,kind,2,kind==="indoor"?152:.12,-2,8,kind==="courtyard"?8:3.6,2.4,kind==="courtyard");
  pools.list();
  P.pos.set(p.x,p.y-3.2,p.z);tick();
  assert(!C.citySwimming());
  P.pos.set(p.x,p.y,p.z);tick(65);
  assert(C.citySwimming(),kind);
  if(kind==="yacht") {
    root.position.x+=3;
    root.rotation.y+=.1;
    tick();
    assert(Math.hypot(P.pos.x-p.x,P.pos.z-p.z)<.02);
  }
  assert.equal(C.citySwimState().pool,kind);
  assert(Math.abs(P.pos.y-(p.y-1.45))<.14);
  C.keys.c=true;tick(40);C.keys.c=false;
  assert(C.citySwimState().headUnder);
  assert(C.citySwimState().breath<1);
  assert(P.pos.y>=p.y-p.depth);
  tick(100,p.ux*.14,p.uz*.14);
  assert(C.citySwimState().climb,kind+JSON.stringify(C.citySwimState()));
  assert(Math.hypot(P.pos.x-p.x,P.pos.z-p.z)<4);
  C.citySwimClimbOut();tick(2);
  assert(!C.citySwimming());
  assert(P.pos.y>=p.y);
  root.remove(p.mesh);
  assert(!pools.list().length);
}
for(const kind of ["spa","reflecting"]){
  const p=pools.add(root,kind,0,.7,0,2,2,.72);
  pools.list();
  P.pos.set(p.x,p.y,p.z);tick(30);
  assert(!C.citySwimming());
  assert(C.citySwimState().submergence>.3);
  root.remove(p.mesh);
}
console.log("Rotated, raised, circular and deck pools: float, dive, breath, edge, climb, cleanup and shallow wading passed.");
// The same swimmer must still use ocean waves outside every pool.
P.pos.set(300,0,300);
C.waterField.isSurfaceWater=()=>true;
C.waterSample=()=>({y:-.37});
C.waterSubmergenceAt=(x,y,z,h)=>Math.max(0,Math.min(1,(-.37-y)/h));
tick(80);
assert.equal(C.citySwimState().pool,null);
assert(C.citySwimming());
assert.equal(C.citySwimState().surfaceY,-.37);
console.log("Open-ocean fallback passed.");
