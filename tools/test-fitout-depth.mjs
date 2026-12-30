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
  THREE:T,CBZ:{screens:{mat:()=>new T.MeshBasicMaterial()}},MATS:{},DECALS:{},TEX_SIZE:{},PAINT:{plaster(){}},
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
if (!process.argv[2]) assert.equal(failed,0);

// What lies before what is a matter of place alone: every surface of a room is
// pulled before the bare shell by the same steps, and none by its slope. (With
// some pulled and some not, a set's case covered its picture seen aslant, and
// every television hung in a room was a dark board.)
const pull = key=>{const m=mat(key);return m.polygonOffset ? [m.polygonOffsetFactor,m.polygonOffsetUnits] : [0,0];};
for (const key of ["glass","set","screen","flat","parquet","carpet","marble","rug","decal:ovalrug"])
  assert.deepEqual(pull(key),pull("wood"),key+" is pulled otherwise than wood");
assert.equal(pull("wood")[0],0); assert(pull("wood")[1]<0);

// ... so the picture, 3 mm before the front of its set (television.js parts,
// fitout.js B.tv), stands before it from any side
const tv = read("city/fitout"), before = +/screens\.push\(\{ x: x \+ fx \* ([\d.]+)/.exec(tv)[1];
const body = read("city/television"), panel = /add\(0, 0, (-[\d.]+), sw \+ 2 \* B, sh \+ 2 \* B, ([\d.]+),/.exec(body), front = +panel[1] + panel[2]/2;
let covered = 0, looks = 0;
for (const h of [390,720,1440]) for (const dist of [1.5,3,6,12]) for (const aslant of [0,30,60,75,80]) {
  const a = aslant*Math.PI/180;
  cam.position.set(Math.sin(a)*dist,0,Math.cos(a)*dist); cam.rotation.set(0,a,0,"YXZ"); cam.updateMatrixWorld();
  const at = (z,u)=>{const p=new T.Vector3(u,0,0).unproject(cam),t=(z-cam.position.z)/(p.z-cam.position.z);return (cam.position.clone().lerp(p,t).project(cam).z+1)/2;};
  const of = (key,z)=>{const [f,n]=pull(key),d=at(z,0);return Math.round((d+Math.abs(at(z,2/(h*cam.aspect))-d)*f)*levels+n);};
  looks++; if (of("screen",before)>=of("set",front)) covered++;
}
console.log({picture:before,front,looks,covered});
assert(before>front); assert.equal(covered,0);

// Execute the actual house rug helper with the concentric pattern of a
// Frontier chairroom, then an independent rug in the room next door: one laid
// on another lies over it, the one next door on the floor.
const house = read("city/fitout_house"), lifts = [];
const rug = vm.runInNewContext(house.slice(house.indexOf("    const laid = [], RUGS"),house.indexOf("    // a door mat\n"))+"\nrug",{
  B:{},look:{rug:0,rugKind:"persian"},roomAt:()=>null,F:{alongX:true,P:(d,t)=>({x:d,z:t})},
  FP:{rug(B,x,z,w,d,sort,col,lift){lifts.push(lift);}}
});
rug(3,1,5,5.4,0x1f2f4a);
rug(3,1,4.6,5,0x7d2f34);
rug(9,1,2.6,3,0x5a3a30);
assert.deepEqual(lifts.map(v=>Math.round(v*1000)),[0,12,0]);
// What keeps faces apart (facadeOpenings.apart) must not tear a wall made of
// sheets: lengths of plaster that lap by 6 mm stay in one plane, whatever is
// laid over their seams, and what is laid over them stands before them all.
vm.runInContext(process.argv[3] ? readFileSync(process.argv[3],"utf8") : read("city/facade_openings"),ctx);
const parts = [], sheet = (x0,x1,y0,y1,z,look)=>{
  parts.push(new Float32Array([x0,y0,z, x1,y0,z, x1,y1,z, x0,y1,z]),new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),0,4,look+"\n"+parts.length);
};
for (let i=0;i<8;i++) sheet(i*1.2-.003,i*1.2+1.203,0,3,5,"plaster white");
sheet(0,9.6,0,.12,5,"wood brown"); sheet(1,1.4,1,2,5,"card red"); sheet(4.6,5,1,2,5.0004,"card blue");
ctx.CBZ.facadeOpenings.apart(parts,true);
const z = parts.filter((p,i)=>i%5===0).map(p=>Math.round((p[2]-5)*1e5)/100), wall = z.slice(0,8);
console.log({"the wall's lengths, mm":wall.join(" "),"skirting and cards, mm":z.slice(8).join(" ")});
assert(Math.max(...wall)-Math.min(...wall)<0.1,"the wall is torn at its seams"); assert(Math.min(...z.slice(8))-Math.max(...wall)>=1,"what is laid on the wall is in its plane");

console.log("PASS  a room's finishes, a television's picture, rugs on rugs and a wall's sheets keep their order in the depth buffer");
