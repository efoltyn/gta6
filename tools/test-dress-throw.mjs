// Exercise the verb, live actor, wardrobe geometry and desk in one simulation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
import { fakeDocument } from "./lib/fake-canvas.mjs";
import { dress } from "./rig-render.mjs";
const v = loadVerbsVM({mode:"city"}), {CBZ:C, THREE:T} = v;
v.ctx.document = fakeDocument();
C.CONFIG.RAGDOLL_ANY_MODE = true;
for (const name of ["city/furniture","city/clothes","city/outfits","entities/wornkit","city/ragdoll"]) {
  vm.runInContext(readFileSync(new URL("../src/"+name+".js", import.meta.url),"utf8"),v.ctx,{filename:name});
}
v.updaters.sort((a,b)=>a.order-b.order);
const scene = new T.Scene(), pt = new T.Vector3();
for(const fps of [30,60,120]) for(const face of [1,-1]) for(const fit of ["dress","sundress","longcoat"]) {
  const colliders=[];
  C.furnish.desk(0,0,0,0,{seats:0,box(x,y,z,w,h,d,color,o){
    if(o.solid) colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,y0:o.y0,y1:o.y1,noStep:o.noStep});
  }});
  const desk=colliders.find(c=>c.y1===.74 && c.noStep);
  v.clearActors();v.world({colliders});
  const a=v.actor({x:0,z:face*2.1,yaw:face>0?Math.PI:0,bot:true});
  const b=v.actor({x:0,z:face*1.2,yaw:face>0?0:Math.PI,build:"f",bot:true});
  scene.add(a.group,b.group); C.cityPeds=[a,b];
  if(fit==="longcoat")C.wornKit.wear(b.char,"longcoat",0x222233);
  else dress(C,b.char,fit);
  for(let j=0;j<6;j++)v.frame(1/fps);
  const mesh=b.char._skirtMesh||b.char._wornKit;
  assert(mesh?.visible);
  const shared=mesh.userData.own?.base||mesh.geometry;
  const original=shared.attributes.position.array.slice();
  const s=C.verbs.throw(a,b);
  let posed=0, draped=0, worst=0, buried=0, contacts=0, flight=0, last;
  for(let j=0;j<4*fps;j++){
    v.frame(1/fps);
    if(!s.tFree) continue;
    if(C.verbs.flights.length)flight++;
    if(b._ragSlot==null&& !C.verbs.flights.length)continue;
    b.group.updateMatrixWorld(true);
    const attr=mesh.geometry.attributes.position, pos=attr.array;
    if(last && pos.some((x,k)=>Math.abs(x-last[k])>.0001)) draped++;
    last=pos.slice();
    if(b._ragSlot!=null)posed++;
    for(let i=0;i<attr.count;i++){
      pt.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld);
      assert(Number.isFinite(pt.x+pt.y+pt.z));
      const edge=Math.min(desk.maxX-pt.x,pt.x-desk.minX,desk.maxZ-pt.z,pt.z-desk.minZ);
      if(edge>0&&pt.y<desk.y1+.04)contacts++;
      const d=Math.max(-pt.y,Math.min(edge,desk.y1-pt.y,pt.y-desk.y0));
      worst=Math.max(worst,d);
      if(d>.01)buried++;
    }
  }
  console.log(JSON.stringify({fps,face,fit,outcome:s.result?.outcome,posed,draped,flight,worst,buried,contacts,errors:v.errors.length}));
  if(v.errors.length)throw Error(v.errors[0]);
  assert.deepEqual(shared.attributes.position.array, original);
  assert.equal(s.result?.outcome,"table");
  assert(posed>fps*.25 && draped>posed*.7 && !flight);
  assert(worst<.012);
  if(face>0)assert(contacts>0);
  C.ragdollDrop(b);scene.remove(a.group,b.group);
}
