// Both real city entry points, full render wrappers, real eye bones, synthetic GL.
// Pixel and framebuffer assertions run separately in city-optics-smoke.html.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"),phone=process.argv.includes("--phone");
const {CBZ:C,THREE:T,print,errors,loadErrors}=loadGame({frontier,device:phone?"phone":"desktop"});
const r=C.renderer, cam=C.camera, s=C.scene, sun=C.sun, p=C.player, lens=C.cityOptics;
assert(lens && C.waterPlanar && C.renderFrame);
assert(!loadErrors.some(row=>/optics|planar|lights|water_spec|core\/renderer/.test(row[0])));
Object.assign(C.game,{mode:"city",state:"playing"});
Object.assign(C,{cardUp:0,wallDt:1/60,frameWorkMs:8,qualityLevel:3,qualityAuto:true,
  cityCameraSubmerged:()=>false,dayness:1,directSunVisibility:1});
Object.assign(p,{dead:false,speed:0,driving:false});
C.isADS=()=>false;
C.lightRig.place.inside=0;
cam.position.set(0,1.68,2);cam.near=.08;cam.far=2000;cam.updateProjectionMatrix();cam.lookAt(0,1.68,0);
const hero=C.playerChar;
hero.group.visible=hero.head.visible=true;
hero.group.position.set(0,0,0);
if(!hero.group.parent)s.add(hero.group);
const eye=new T.Vector3();
hero.face.eyeL.getWorldPosition(eye);
cam.position.copy(eye);cam.position.z+=2.1;cam.lookAt(eye);
const npc={char:hero};
C.cityDialogue={active:()=>npc};
sun.castShadow=true;sun.visible=true;sun.intensity=2;
sun.position.set(0,16,-30);sun.target.position.set(0,0,0);
r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;r.shadowMap.needsUpdate=true;
const orig=r.render, draws=[];
r.render=function(sc,camera){
  draws.push(sc===s?"world":sc.userData?.cityOpticsPass?sc.children[0].material.name:"other");
  return orig.apply(this,arguments);
};
function frame(){
  draws.length=0;
  assert(C.renderFrame(),String(errors.slice(-1)));
  assert(!lens.audit().failed);
  assert.equal(r.getRenderTarget(),null);
  assert.equal(draws.filter(x=>x==="world").length,1);
  return draws.slice();
}
const compile=r.compileAsync, waits=[];
r.compileAsync=(scene,camera)=>{
  assert.notEqual(scene,s);
  r.compile(scene,camera);
  return new Promise(ok=>waits.push(ok));
};
C.cardUp=2;
assert.deepEqual(frame(),["world"]);
assert.equal(waits.length,2);
C.cardUp=0;
assert.deepEqual(frame(),["world"]);
assert.equal(lens.audit().width,0);
for(const resolve of waits)resolve();
await Promise.resolve();
await Promise.resolve();
r.compileAsync=compile;
frame();
const passes=frame(), a=lens.audit();
print(JSON.stringify({frontier,phone,passes,a,errors:errors.slice(-1)}));
assert(a.aperture>0 && Math.abs(a.focus-2.1)<.04);
assert(a.volume>0 && a.steps===(phone?12:18));
assert.equal(passes.join(),"world,cityAir,cityFocus");
assert.equal(r.shadowMap.needsUpdate,false);
assert.equal(r.info.autoReset,true);
const keep=C.waterPlanar.update;
let mirrors=0;
C.waterPlanar.update=()=>mirrors++;
C.isADS=()=>true;
assert.deepEqual(frame(),["world"]);
assert.equal(mirrors,1);
C.waterPlanar.update=keep;
C.isADS=()=>false;
for (const flag of ["driving","_aircraft"]) {
  p[flag]=true;assert.deepEqual(frame(),["world"]);p[flag]=false;
}
C.cityCameraSubmerged=()=>true;assert.deepEqual(frame(),["world"]);
C.cityCameraSubmerged=()=>false;
C.qualityLevel=0;C.qualityLocked=true;assert.deepEqual(frame(),["world"]);
C.qualityLocked=false;C.qualityLevel=1;
sun.castShadow=false;
C.directSunVisibility=0;
assert.deepEqual(frame(),["world","cityFocus"]);
C.cityDialogue=null;C.interactions={current:()=>null};
C.isADS=()=>true;frame();C.isADS=()=>false;
assert.deepEqual(frame(),["world"]);
C.directSunVisibility=1;
assert.deepEqual(frame(),["world","citySkyGaps","cityFocus"]);
if(phone) {
  C.qualityLevel=0;
  assert.deepEqual(frame(),["world"]);
  for(let t=0;t<66;t++)lens.draw();
  assert(lens.audit().volume>0);
  C.wallDt=.065;
  for(let t=0;t<10;t++)lens.draw();
  assert.deepEqual(frame(),["world"]);
}
C.game.mode="escape";
assert.deepEqual(frame(),["world"]);
assert.equal(lens.audit().width,0);
assert.deepEqual(errors,[]);
