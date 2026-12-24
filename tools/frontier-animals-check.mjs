// Exercise the actual survey, rig, pet costs and camera driver without a renderer.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import * as THREE from "three";
const C = {FRONTIER:true, CITY:{}, CONFIG:{}, game:{mode:"city",state:"playing"},
  onAlways(){}, onUpdate(){}, addLandmass(){},
  seedStream(){let x=77; return ()=> (x=Math.imul(x,1664525)+1013904223>>>0)/2**32;}};
const ctx=vm.createContext({window:{CBZ:C,THREE}, THREE, location:{search:"?frontier=1"},URLSearchParams, performance});
function source(name){return readFileSync(new URL("../src/"+name+".js",import.meta.url),"utf8");}
for(const name of ["frontier/world","frontier/places","city/wildlife_rig","city/wildlife_tame","city/dogbrain"])
  vm.runInContext(source(name),ctx,{filename:name});
const F=C.frontier, groups=[];
C.cityWildlifeStock=(_,opts)=>opts.populate();
C.cityWildlifeSpawnHerd=(id,points)=>groups.push({id,points});
F.wildlife({});
const all=groups.flatMap(g=>g.points);
assert.ok(all.length>=90 && all.length<=100,all.length);
assert.equal(new Set(groups.map(g=>g.id)).size,10);
for(const {id,points} of groups){
  for(const p of points){
    assert.ok(F.clearance(p.x,p.z)>=18 && F.coast(p.x,p.z)>=23);
    if(id==="polar_bear")assert.ok(points.length===1 && p.z < -3500 && F.coast(p.x,p.z)<=275);
    if(id==="gray_wolf" || id==="moose")assert.ok(p.z < -2000 && points.length>1);
    if(id==="bison")assert.ok(p.z>-400 && points.length===6);
    for(const q of points)if(p!==q)assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>4);
  }
}
const dog={role:"stray"}, bear={species:{id:"polar_bear",danger:0.85,scale:1.45}};
assert.ok(C.dogBrain.feed(dog,1));
assert.ok(!C.dogBrain.feed(dog,2));
assert.ok(C.dogBrain.feed(dog,4000) && C.dogBrain.canAdopt(dog));
assert.ok(C.wildlifeFeedsNeeded(bear.species)>C.wildlifeFeedsNeeded({danger:0.55,id:"gray_wolf"}));
const v=C.animalPace(bear,5,0,0.1);
assert.ok(v>0 && v<1);
assert.equal(C.animalPace(bear,5,Math.PI,0.1),0);
// Load the loft and beast kit before the bodies that capture them at init.
for(const name of ["units/kit/loft","city/wildlife_species","city/wildlife/beast_kit","city/wildlife/beast_move",
                   "city/wildlife/beast_bodies","city/wildlife/bears"])
  vm.runInContext(source(name),ctx,{filename:name});
const species=C.WILDLIFE_SPECIES.polar_bear;
assert.ok(species.hp>C.WILDLIFE_SPECIES.black_bear.hp && species.bite>C.WILDLIFE_SPECIES.black_bear.bite);
const group=species.build({THREE,rng:()=>0.5});
group.scale.setScalar(species.scale);
const actor={species,group,heading:0};
C.wildlifeRig.buildGait(actor);
assert.equal(actor.gait.cols.length,4);
for(const speed of [1,5,0]){
  for(let i=0;i<90;i++){
    group.position.y=0;
    group.position.x+=speed/60;
    C.wildlifeRig.animateGait(actor,1/60);
    assert.ok(actor._motionAlignment>0.999);
    assert.ok(actor.gait.cols.every(c=>c.parts.every(p=>Number.isFinite(p.m.position.y))));
  }
  if(speed===5)assert.ok(actor.gait.run>0.99);
}
assert.ok(actor.gait.k<0.02);
const camera=source("systems/camera");
vm.runInContext(`const CBZ=window.CBZ, player={}, hb={}, camera={};
function fpOn(){return CBZ.fp;}
let introT=1,introOpts={};
const FP_HIP_FOV=70,HANDS_SETTLE=0.1,HANDS_T=0.2;
${camera.slice(camera.indexOf("  let maulTime"),camera.indexOf("  function leaveEye()"))}
CBZ.drive=handsDrive;`,ctx);
C.onIntroComplete=()=>C.introDone=true;
C.fp=true;
C.playerChar={group:{visible:false}};
C.viewForHands=()=>"fp";
C.fpsApplyView=on=>C.fp=on;
C.camHandsSnap=()=>vm.runInContext('hb.target="tp";hb.k=0',ctx);
C.predatorSeized=()=>true;
C.drive(0.016);
assert.ok(C.introDone && !C.fp && C.playerChar.group.visible);
C.predatorSeized=()=>false;
for(let i=0;i<40;i++)C.drive(0.016);
assert.ok(C.fp);
console.log("Frontier animal checks passed",groups.length,"groups,",all.length,"animals");
