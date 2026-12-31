// Cheap contract checks against the production helpers. For the real relay,
// geometry and damage path see test-net-hidden-house.mjs.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
function extract(file, names, CBZ) {
  const src=readFileSync(new URL("../src/city/"+file+".js",import.meta.url),"utf8");
  const functions=names.map(name=>{
    const a=src.indexOf("  function "+name+"("), z=src.indexOf("\n  }",a);
    assert(a>=0 && z>a,name);
    return src.slice(a,z+4);
  });
  return Function("CBZ", '"use strict"; const _t2={};\n'+functions.join("\n")+"\nreturn {"+names.join(",")+"};")(CBZ);
}
const b={ox:4,oz:-1,gy:2,w:16,d:5,h:9.6,frameYaw:Math.PI/2,group:{visible:false}};
const lot={building:b};
const C={structure:{allLots:()=>[lot]},queryCollidersNear:()=>[]};
const {visibleIn}=extract("collapse",["visibleIn"],C);
const {isTargetBuildingDown}=extract("fracture",["structureGone","isTargetBuildingDown"],C);
const {insideBuilding,killInside}=extract("structural",["storeysOf","turned","insideBuilding","killInside"],C);
const hit={x:4,y:3,z:5};
for (const flag of ["_cbzScopeHidden","_cbzFarcullHid","_cbzFogHid"]) {
  b.group[flag]=true;
  const wall={visible:true,parent:b.group};
  assert(visibleIn(wall,null));
  assert(!visibleIn({...wall,visible:false},null));
  for (const colliders of [[],[{minX:3,maxX:5,minZ:5,maxZ:6,ref:{parent:{userData:{bld:b}}}}]]) {
    C.queryCollidersNear=()=>colliders;
    assert(!isTargetBuildingDown(hit));
    b._tornDown=true; assert(isTargetBuildingDown(hit)); b._tornDown=false;
  }
  delete b.group[flag];
  assert(!visibleIn(wall,null));
}
assert(insideBuilding(b,4,2,5));
assert(!insideBuilding(b,10,2,-1)); // alongside the long wall
assert(!insideBuilding(b,4,90,5)); // above
assert(!insideBuilding(b,4,-2,5)); // below
let hurts=0, killed=[], contacts=[];
C.cityPeds=[hit,{x:10,y:3,z:-1},{x:4,y:92,z:5},{x:4,y:0,z:5}].map(pos=>({pos}));
C.crowds={crush(x,z,r,o){contacts=C.cityPeds.map(({pos:p})=>Math.hypot(p.x-x,p.z-z)<=r&&o.contains(p.x,p.y,p.z));}};
C.cityKillPed=p=>killed.push(p);
C.cityHurtPlayer=()=>hurts++;
C.player=C.cityPeds[2];
killInside({b});
assert.equal(hurts,0); assert.deepEqual(killed,[C.cityPeds[0]]);
assert.deepEqual(contacts,[true,false,false,false]);
C.player=C.cityPeds[0];
killInside({b},false); assert.equal(hurts,0);
killInside({b}); assert.equal(hurts,1);
console.log("PASS culled and demolished walls, rotated lot, ground, aircraft, basement, snap and moving collapse");
