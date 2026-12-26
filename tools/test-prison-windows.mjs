// Headless prison build. Test the actual drawn layers, LOS meshes and collider bands.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const noop=()=>{};
const painter = new Proxy({
  measureText:()=>({width:10}), createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
},{get:(obj,k)=>obj[k]??noop});
const el=()=>({style:{},addEventListener:noop,getContext:()=>painter});
const ctx=vm.createContext({console,Math,Uint8ClampedArray,Float32Array,navigator:{userAgent:"node"},location:{search:""},setTimeout:noop,clearTimeout:noop,
  document:{createElement:el,body:el(),getElementById:()=>null,addEventListener:noop},performance,addEventListener:noop});
ctx.window=ctx;ctx.self=ctx;
function run(f){ vm.runInContext(readFileSync(new URL("../src/"+f+".js",import.meta.url),"utf8"),ctx,{filename:f}); }
run("vendor/three.r187");
run("config");
const {CBZ:C,THREE:T}=ctx;
C.scene=C.prisonRoot=new T.Scene();
C.game.mode="escape";
Object.assign(C,{onUpdate:noop,onAlways:noop,definePrison:(id,f)=>f(),addPack:noop});
for(const f of ["materials","prisonkit","ladderkit","corridorkit","roombuild","cafeteria","lounge","southblock","prisonwings","adminwing","building_dress"]) run("world/"+f);
C.scene.updateMatrixWorld(true);
const audit=C.prisonFacadeAudit();
const panes=C.colliders.filter(c=>c.ref?.material?.transparent && c.ref.material.opacity===0.28 && c.y0>1);
assert.equal(audit.windows,25);
assert.equal(panes.length,audit.windows+5);
assert.equal(panes.filter(c=>c.noBreach).length,2);
for(const c of panes) {
  const normalX=c.maxX-c.minX<0.1;
  const x=(c.minX+c.maxX)/2+(normalX?0:0.12), z=(c.minZ+c.maxZ)/2+(normalX?0.12:0);
  const y=(c.y0+c.y1)/2+(c.noBreach && normalX ? 0.103 : 0.09);
  const dir=new T.Vector3(normalX?1:0,0,normalX?0:1);
  const ray=new T.Raycaster(new T.Vector3(x,y,z).addScaledVector(dir,-0.5),dir,0,1);
  const hits=ray.intersectObjects(C.scene.children,true);
  assert(hits.some(h=>h.object===c.ref));
  assert(!hits.some(h=>!h.object.material.transparent), "covered opening at "+[x,y,z]);
  assert(!ray.intersectObjects(C.losBlockers,false).length);
  for(const h of [c.y0-0.1,c.y1+0.1]) {
    ray.ray.origin.y=h;
    assert(ray.intersectObjects(C.losBlockers,false).length);
  }
}
console.log(audit,panes.length,"clear glazed openings with LOS blocked above and below");
