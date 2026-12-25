// Exercise the live model builders and skin attributes without a GPU.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import * as THREE from "three";
const C={onAlways(){},onUpdate(){},CONFIG:{},game:{mode:"city"},FRONTIER:true};
const env=vm.createContext({window:{CBZ:C,THREE},THREE,performance,console,location:{search:""},URLSearchParams});
const load=f=>vm.runInContext(readFileSync(new URL("../"+f,import.meta.url),"utf8"),env,{filename:f});
for(const [,file] of readFileSync(new URL("../index.html",import.meta.url),"utf8").matchAll(/src="(src\/(?:units\/kit\/(?:canid|loft|gait|quadrig)|city\/(?:wildlife_species|wildlife\/\w+|dogmodel|sea_life)|world\/birdkit)\.js)/g))load(file);

function skin(rig,id,upper,lower){
  const g=rig.mesh.geometry, bones=rig.mesh.skeleton.bones;
  const indices=g.attributes.skinIndex.array;
  assert(indices.includes(upper)&&indices.includes(lower),id+" missing teeth");
  assert(indices.every(i=>i<bones.length),id+" bone range");
  assert(g.index.array.every(i=>i<g.attributes.position.count),id+" index range");
  for(const attr of Object.values(g.attributes))assert(attr.array.every(Number.isFinite),id);
  assert(bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)),id+" pose");
}
const beasts=["polar_bear","brown_bear","black_bear","bengal_tiger","lion","white_lion","cheetah","snow_leopard","gorilla","raccoon"];
for(const id of beasts){
  const species=C.WILDLIFE_SPECIES[id], group=species.build({THREE,rng:()=>.25});
  const rig=group.userData.beast, upper=C.beastKit.NB;
  const actor={species,group,pos:group.position,heading:0,hp:100,maxHp:100,state:"idle",
    _atkStyle:id==="gorilla"?"ape_bite":id.includes("bear")?"maul":"pounce"};
  const angles=[];
  for(let i=0;i<=36;i++){
    actor._atkAnim=i/36;
    C.beastMove.actor(actor,1/60);
    angles.push(rig.st.jaw);
    if(i===11)skin(rig,id,upper,upper+1);
  }
  assert(angles[11]>.85 && angles[19]<.2 && angles[36]<.05,id+" timing");
  assert(!C.beastKit.far(rig.T).attributes.skinIndex.array.includes(upper),id+" far LOD");
}
for(const id of [...Object.keys(C.dogModel.BREEDS),"gray_wolf","arctic_wolf","red_fox","coyote"]){
  const rig=C.canid.rig(id,{seed:17}), B=C.canid.BN;
  const angles=[];
  for(let i=0;i<24;i++){
    C.canid.pose(rig,1/60,{heading:0,bite:i===1,pant:0});
    rig.group.updateMatrixWorld(true);
    angles.push(-2*Math.asin(rig.bones[B.jaw].quaternion.z));
    if(i===6)skin(rig,id,B.upperTeeth,B.lowerTeeth);
  }
  assert(angles[6]>.75 && angles[11]<.1 && angles[23]<=0,id+" timing");
  C.canid.pose(rig,1/60,{gape:1});
  C.canid.pose(rig,1/60,{bite:true,hold:1});
  assert(Math.abs(2*Math.asin(rig.bones[B.jaw].quaternion.z))<.15,id+" grip");
}
console.log("Predator mouths passed for 10 beasts and 9 canids");
