// Exercise actual street builds, height/visibility gates and mast destruction.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {fakeGL, fakeCanvas} from "./lib/fake-gl.mjs";
import {fakeDocument} from './lib/fake-canvas.mjs';
function check(deviceClass, floor, frontier=false) {
  const ctx=vm.createContext({console,Math,performance,URLSearchParams,document:fakeDocument(),location:{search:""},navigator:{userAgent:"node"},innerWidth:390,innerHeight:844,addEventListener(){}});
  ctx.window=ctx.self=ctx;
  function load(path) { vm.runInContext(readFileSync(new URL("../src/"+path+".js",import.meta.url),"utf8"),ctx,{filename:path}); }
  load("vendor/three.r187");
  const T=ctx.THREE, root=new T.Group(), updates=new Map();
  const A={root,minX:0,maxX:140,minZ:0,maxZ:140,center:{x:70,z:70},xLines:[10,70,130],zLines:[10,70,130],N:2,ROAD:20,
    intersections:[{x:70,z:70,i:1,j:1,hx:10,hz:10}],roads:[],lots:[],regions:[],streetProps:[],groundHeightAt:()=>floor,street:{heightAt:()=>floor},rng:()=>.4};
  const C=ctx.CBZ={steps:f=>(...a)=>{for(const _ of f(...a)){}}, *stepped(f,t,a){return f.apply(t,a);},CONFIG:{BLAST_PROP_PACE:false},deviceClass,isMobileDevice:deviceClass==="phone",city:{arena:A},
    camera:new T.PerspectiveCamera(60,390/844,.2,5600),scene:new T.Scene(),player:{pos:new T.Vector3(70,floor,70)},
    game:{mode:"city",state:"playing"},colliders:[],platforms:[],losBlockers:[],cityPeds:[],cityCops:[],
    hash01:()=>.42,cmat:c=>new T.MeshLambertMaterial({color:c}),onAlways:(o,f)=>updates.set(o,f),onUpdate(){},onThird(){},onReset(){},colliderAdd(){},colliderRemove(){}};
  C.scene.add(root);
  if(frontier) {
    const gl=fakeGL({parallel:false});
    ctx.WebGL2RenderingContext=function(){};
    Object.defineProperty(ctx.WebGL2RenderingContext,Symbol.hasInstance,{value:o=>o===gl});
    C.renderer=new T.WebGLRenderer({canvas:fakeCanvas(gl),context:gl});
    C.renderer.setSize(390,844,false);
    C.CONFIG.DRAW_PACK=true;
    load("core/instcull"); load("core/drawpack");
  }
  C.CITY={}; C.FRONTIER=frontier;
  const labels=[], create=ctx.document.createElement.bind(ctx.document);
  ctx.document.createElement=(...args)=>{
    const e=create(...args);
    if(args[0]==="canvas")e.getContext("2d").fillText=t=>labels.push(t);
    return e;
  };
  for (const f of ["city/downtown_plan","core/sight","systems/debris","city/street_hardware","city/props","world/detail_kit","world/street_furniture","frontier/world"]) load(f);
  const plan=A.plan=frontier ? C.frontier.plan(0,0) : C.downtownPlan(0,0);
  const x=frontier ? plan.xLines[5] : 70, z=frontier ? plan.zLines[2] : 70;
  if (frontier) {
    Object.assign(A,{xLines:plan.xLines,zLines:plan.zLines,NX:6,NZ:4,N:4});
    Object.assign(A.intersections[0],{x,z,i:5,j:2});
  }
  C.sight=()=>({reach:300}); C.sightPixelRange=()=>200;
  C.cityProps(A);
  assert(labels.includes(frontier?"SUMMIT AVE":"CENTRAL AVE"));
  assert(!labels.includes(frontier?"CENTRAL AVE":"SUMMIT AVE"));
  const hardware=name=>root.children.find(m=>m.userData.streetHardware===name);
  const arm=hardware("signal-arm"), mast=hardware("signal-mast"), lum=hardware("mast-luminaire");
  function at(x,y){if(C.renderer)C.renderer.info.render.frame++; C.camera.position.set(x,y,z); C.camera.updateMatrixWorld(); updates.get(999.3)(.4);}
  at(x,floor+2);
  assert.equal(A._signalBlades.length,4);
  const sheet=arm.children.find(o=>o.name==="detail-sheet-mast-sign");
  const pos=sheet.geometry.attributes.position;
  function count() {let n=0; for(let i=0;i<pos.count;i+=36) if(pos.getX(i)!==0)n++; return n;}
  assert.equal(count(),4);
  // Cast through both mounting straps and check they reach the arm above
  // each panel. Do this in world coordinates with the real scaled arm.
  root.updateMatrixWorld(true);
  for (let i=0; i<pos.count; i+=36) for (const j of [i+6,i+12]) {
    const from=new T.Vector3().fromBufferAttribute(pos,j);
    const top=new T.Vector3().fromBufferAttribute(pos,j+2);
    from.x=(from.x+top.x)/2; from.z=(from.z+top.z)/2;
    assert(from.y<pos.getY(i+2));
    const cast=new T.Raycaster(from,new T.Vector3(0,1,0),0,top.y-from.y);
    assert(cast.intersectObject(arm,false).length>0,"strap misses mast arm");
  }
  for(const m of [arm,mast,lum,hardware("ped-head")]) {assert(m.visible);assert.equal(C.endOf(m),200);}
  if (frontier) {
    // At the eastern intersection on Main Street, look across the junction.
    const seen=new Set();
    for(const m of [mast,arm,sheet])m.onBeforeRender=()=>seen.add(m);
    C.camera.position.set(x-28,floor+2,z); C.camera.lookAt(x,floor+6,z);
    C.renderer.render(C.scene,C.camera);
    assert.equal(seen.size,3,"missing from packed first frame");
  }
  // A pilot start parks whole city blocks. The signal set still culls its
  // cells while detached, so hide and restore blades before reattaching.
  load("core/citystream");
  C.batchStaticUnder=()=>{};
  const fixed=new T.Mesh(new T.BoxGeometry());
  arm.add(fixed);root.remove(arm);
  C.streamParkPruned(arm,root,new T.Box3().setFromObject(arm));
  assert.equal(C.streamCompactParked(root,1),1);
  assert.equal(fixed.geometry.attributes.position.array,null,"static neighbours still compact");
  at(x+165,floor+2);
  assert.equal(count(),0);
  at(x,floor+2);
  assert.equal(count(),4);
  arm.remove(fixed);root.add(arm);
  at(x,floor+373);assert(C.endOf(mast)%1>.5);assert(!arm.visible || count()===0);
  at(x,floor+430);for(const m of [arm,mast,lum,hardware("ped-head")])assert(!m.visible);
  at(x+165,floor+2);assert.equal(count(),0);
  at(x,floor+2);assert.equal(count(),4);
  const matrix=new T.Matrix4();lum.getMatrixAt(0,matrix);
  const [bx,by,bz]=matrix.elements.slice(12,15);
  const hit=C.cityPropsBlast(bx,by+.5,bz,1.5,10,{blast:true});assert.equal(hit.broken,1);
  assert.equal(count(),3);
  lum.getMatrixAt(0,matrix);assert.equal(matrix.determinant(),0);
  at(x+165,floor+2);at(x,floor+2);assert.equal(count(),3);
  console.log(deviceClass, frontier?"Frontier":"Gang City", floor, "pass");
}
for(const d of ["phone","desktop"])for(const h of [0,610])check(d,h);
check("phone",0,true);
