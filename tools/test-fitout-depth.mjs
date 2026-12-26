// Project parallel horizontal finishes onto a 24-bit depth buffer. Use the
// game's material factory and Three camera, with canvas paint stubbed out.
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const read = path=>readFileSync(new URL("../src/"+path+".js",import.meta.url),"utf8");
const ctx = vm.createContext({console,performance,CBZ:{onUpdate(){},onAlways(){},game:{}}});
ctx.window = ctx.self = ctx;
vm.runInContext(read("vendor/three.r187"),ctx);
const T = ctx.THREE;
const src = process.argv[2] ? readFileSync(process.argv[2],"utf8") : read("city/fitout");
const factory = src.slice(src.indexOf("  function texMat("),src.indexOf("  /* WARM BEFORE THE FIRST ROOM"));
const mat = vm.runInNewContext(factory+"\ntexMat",{
  THREE:T,CBZ:{},MATS:{},DECALS:{},TEX_SIZE:{},PAINT:{plaster(){}},
  canvas:()=>({getContext(){}}),fitShader(){},glowShader(){}
});
const levels = 2**24-1;
const cam = new T.PerspectiveCamera(62,16/9,0.1,1000);
function depth(key, y, u, v, h) {
  const at = (x,z)=>{
    const p = new T.Vector3(x,z,0).unproject(cam);
    const t = (y-cam.position.y)/(p.y-cam.position.y);
    return (cam.position.clone().lerp(p,t).project(cam).z+1)*0.5;
  };
  const d = at(u,v), m = mat(key);
  const slope = Math.max(Math.abs(at(u+2/(h*cam.aspect),v)-d),Math.abs(at(u,v+2/h)-d));
  return Math.round((d + slope*m.polygonOffsetFactor)*levels + m.polygonOffsetUnits);
}
let failed = 0;
for (const [base,top,gap] of [
  ["parquet","decal:ovalrug",.008], ["carpet","flat",.006],
  ["wood","flat",.012], ["tile","flat",.012], ["marble","rug",.010],
  ["flat","flat",.003],
]) {
  let total = 0, hidden = 0, min = Infinity;
  for (const h of [390,720,1080,1440]) for (const height of [1.6,2.8])
    for (const dist of [2,4,6,8,11,14]) for (const yaw of [-45,-30,0,30,45]) {
      cam.position.set(0,height,0);
      cam.rotation.set(-Math.atan2(height,dist),yaw*Math.PI/180,0,"YXZ");
      cam.updateMatrixWorld();
      const p = new T.Vector3(0,0,-dist).project(cam);
      if (Math.abs(p.x)>1 || Math.abs(p.y)>1) continue;
      const delta = depth(base,0,p.x,p.y,h)-depth(top,gap,p.x,p.y,h);
      if (delta <= 0) hidden++;
      total++; min = Math.min(min,delta);
    }
  console.log({base,top,gap,total,hidden,min});
  assert(total>100);
  failed += hidden;
}
assert(!mat("glass").polygonOffset && !mat("set").polygonOffset);
if (!process.argv[2]) assert.equal(failed,0);

// Execute the actual house rug helper with the concentric pattern of a
// Frontier chairroom, then an independent rug in the room next door.
const house = read("city/fitout_house"), heights = [];
const rug = vm.runInNewContext(house.slice(house.indexOf("    let lastRug ="),house.indexOf("    const art = function (r, w, a,"))+"\nrug",{
  fy:0, hb(d,y,t,sd,h){heights.push(y+h/2);}
});
rug(3,1,5,5.4,0x1f2f4a);
rug(3,1,4.6,5,0x7d2f34);
rug(9,1,2.6,3,0x5a3a30);
assert.deepEqual(heights.map(v=>Math.round(v*1000)),[12,15,12]);
