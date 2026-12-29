// Inspect the actual pooled sprite positions, without a GPU or a game loop.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
globalThis.self=globalThis.window=globalThis;
const load=f=>vm.runInThisContext(fs.readFileSync(new URL("../src/"+f,import.meta.url),"utf8"),{filename:f});
load("vendor/three.r187.js");
globalThis.document={};
function sea(phone) {
  const strokes=[];
  const C=globalThis.CBZ={now:0,scene:new THREE.Scene(),onUpdate(){},waterModeOn:()=>true,
    cityWaterAt:()=>true,qScale:(lo,hi)=>phone?lo:hi,waterWakeSource(){},
    waterWakeStamp:r=>strokes.push(r),strokes};
  load("world/water_wake.js");
  return C;
}
function hull(x,heading) {
  return {obj:{_hullSpec:{engine:false}},o:{x,z:0,heading,loa:8,beam:4,planeMs:7,kind:"boat"},
    count:[0,0],last:0,blade:0,packets:0};
}
function emit(C,h,dt,planing,speed,scale) {
  const {obj,o}=h, b=C.waterParticleCount(), strokes=C.strokes.length;
  Object.assign(o,{planing,speed,scale});
  assert(C.waterWakeFor(obj,dt,o));
  const e=C.waterParticleCount();
  assert(C.waterWakeFor(obj,dt,o));
  assert.equal(C.waterParticleCount(),e,"the same frame emitted twice");
  const rx=Math.cos(o.heading),rz=-Math.sin(o.heading);
  if(C.strokes.length>strokes) {
    const q=C.strokes.at(-1), side=Math.sign((q.x-o.x)*rx+(q.z-o.z)*rz);
    assert.notEqual(side,h.blade,"paddle repeated"); h.blade=side;
  }
  const {position:p,aKind:k,aSize:size,aAlpha:alpha}=C.scene.getObjectByName("world-water-spray").geometry.attributes;
  // Mist and rooster tail are separate. The test hull has no engine.
  let prior=0;
  for(let i=b;i<e;i++){
    if(k.getX(i)!==0)continue;
    const side=Math.sign((p.getX(i)-o.x)*rx+(p.getZ(i)-o.z)*rz);
    if(side!==prior) {
      assert.notEqual(side,h.last,"consecutive packets on the same side");
      h.last=prior=side;
      h.count[side>0?1:0]++; h.packets++;
    }
    assert(size.getX(i)>0 && size.getX(i)<=.035*1.3*1.4*(planing?.66:.72));
    assert(alpha.getX(i)>0 && alpha.getX(i)<=(planing?.601:.371));
  }
}
for(const phone of [true,false])for(const fps of [24,30,60,120]){
  const C=sea(phone),a=hull(10,0),b=hull(-10,1.3);
  for(let i=0;i<fps*8;i++){
    C.now++;
    emit(C,a,1/fps,0,6,2);
    emit(C,b,1/fps,.6,9,.8);
  }
  for(const h of [a,b]){
    assert(h.blade && h.packets>8 && Math.abs(h.count[0]-h.count[1])<=1);
  }
  const {drops,dropBudget}=C.waterFxAudit();
  assert(drops<dropBudget);
  assert.equal(dropBudget,phone?900:4096);
  console.log({phone,fps,displacement:a.count,planing:b.count,drops});
}
// A fast hull throws multiple packets in a frame, then slows and resumes
// without resetting its side. The phone pool cannot grow under overload.
const C=sea(true),fast=hull(0,.53);
for(let i=0;i<30;i++){ C.now++;emit(C,fast,.1,i<8?0:1,i<8?6:25,2.2); }
assert(fast.packets>50);
for(let i=0;i<100;i++){ C.now++;emit(C,fast,.1,1,25,2.2); }
assert.equal(C.waterParticleCount(),900);
const fresh=sea(true);
assert(fresh.waterEmit({size:.30,alpha:.8}));
assert.equal(fresh.waterParticleCount(),10);
const plain=fresh.scene.getObjectByName("world-water-spray").geometry.attributes;
assert(Math.abs(plain.aAlpha.getX(0)-.8)<1e-6);
console.log({burst:fast.count,phoneLimit:C.waterParticleCount(),otherSplash:fresh.waterParticleCount()});
