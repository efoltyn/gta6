// Use the engine's WebGL renderer with the Node GL stub. Tests geometry,
// camera math, program readiness and budgets. Pixel test: water-planar-smoke.js.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"), phone=process.argv.includes("--phone");
const {CBZ:C,THREE:T,print,errors}=loadGame({device:phone?"phone":"desktop",frontier});
await import("./water-planar-smoke.js");
const smoke=window.waterPlanarSmoke(false);
assert.equal(smoke.draws,2);
assert.equal(smoke.triangles,60);

const W=C.waterPlanar, r=C.renderer;
const cam=new T.PerspectiveCamera(65,phone ? .5 : 1.6,.05,360);
cam.position.set(0,2,7); cam.lookAt(-.3,1,-3); cam.rotateZ(.21);
cam.setViewOffset(1800,900,120,0,1580,900);
const scene=new T.Scene();
const mat=C.waterSeaMaterial({kind:"city"}), U=mat.uniforms;
const sea=new T.Mesh(C.waterBuildSeaGeometry(1),mat);
const cube=new T.BoxGeometry(3,3,3);
const solid=new T.MeshBasicMaterial({color:0x559966});
const wall=new T.Mesh(cube,Array.from({length:6},()=>solid));
wall.position.set(1,2,-4);
const block=new T.Group(); block.position.x=.1; block.add(wall);
const tree=new T.InstancedMesh(cube,solid,2);
tree.setMatrixAt(0,new T.Matrix4().makeTranslation(-2,1,-6));
tree.setMatrixAt(1,new T.Matrix4().makeTranslation(-5,1,-7));
const skin=cube.clone(), n=skin.attributes.position.count;
skin.setAttribute("skinIndex",new T.Uint16BufferAttribute(new Uint16Array(n*4),4));
skin.setAttribute("skinWeight",new T.Float32BufferAttribute(Array.from({length:n*4},(_,i)=>+(i%4===0)),4));
const body=new T.SkinnedMesh(skin,solid), bone=new T.Bone();
body.add(bone);body.bind(new T.Skeleton([bone]));body.position.set(0,1,-2);
scene.add(block,tree,body,sea);
Object.assign(C,{scene,camera:cam,game:{mode:"city",state:"playing"},citySea:sea,citySeaUniforms:U,seaShown:true,
  qualityLevel:phone?0:3,qualityAuto:true,qualityLocked:false,wallDt:.016,frameWorkMs:7,cardUp:2});
let coast=10;
C.waterField={coastAt:()=>coast};
U.uSeaY.value=-.48;
const now=performance.now.bind(performance);let t=now();
Object.defineProperty(performance,"now",{configurable:true,value:()=>t});
const pass=()=>{t+=420;return W.update();};
let done, draws=0, mirrored;
const compile=r.compile.bind(r);
r.compileAsync=(sc,cam)=>{
  assert.notEqual(sc,scene);assert(r.getRenderTarget());
  compile(sc,cam);
  return new Promise(resolve=>{done=resolve;});
};
const render=r.render.bind(r);
r.render=(sc,c)=>{
  if(sc!==scene){
    assert(!W.update(),"never recurse");
    assert(r.getRenderTarget());
    assert(sc.children.every(o=>!o.children.length),"child graph leaked");
    mirrored=c.matrixWorld.clone();draws++;
  }
  return render(sc,c);
};
assert(!pass()); assert(done,"programs should launch behind the loading card");
assert.equal(r.getRenderTarget(),null);
C.cardUp=0; r.render(scene,cam);
assert(!pass(),"never stall waiting for compiling shaders");
done(); await Promise.resolve();
if(phone) {
  C.wallDt=.047;
  for(let i=0;i<28;i++)assert(!pass());
  C.wallDt=.033;
  for(let i=0;i<23;i++)assert(!pass());
}
assert(pass(),"expected first eligible mirrored pass");
assert.equal(W.stats.draws,8,"six wall groups, trees and moving rig");
assert.equal(W.stats.triangles,48);
assert.equal(Math.max(W.stats.width,W.stats.height),phone?160:512);
assert.equal(draws,1);assert(!W.update(),"cadence");
assert.equal(wall.parent,block);assert.equal(tree.parent,scene);
assert.equal(r.getRenderTarget(),null);
assert.equal(mirrored.elements[13],2*U.uSeaY.value-cam.position.y);
assert(Math.abs(mirrored.determinant()-1)<1e-6);
const onPlane=new T.Vector3(1,-.48,-3);
const screen=onPlane.clone().project(cam), reflection=onPlane.clone().applyMatrix4(U.uPlanarVP.value);
assert(Math.abs(screen.x*.88-reflection.x)<1e-6);
assert(Math.abs(screen.y*.88+reflection.y)<1e-6);
C.seaShown=false;assert(!pass());C.seaShown=true;
coast=140;assert(!pass());coast=-1;
cam.position.y=-1;assert(!pass());assert.equal(U.uPlanarLevel.value.y,0);
cam.position.y=1.9;
const matPool=C.waterPoolMaterial(), pool=new T.Mesh(new T.PlaneGeometry(7,4).rotateX(-Math.PI/2),matPool);
pool.position.set(0,.25,1);pool.pool={};scene.add(pool);
r.render(scene,cam);assert(pass());
assert.equal(matPool.uniforms.uPlanarLevel.value.x,.25);
assert.equal(matPool.uniforms.uPlanarLevel.value.y,1);
assert.equal(U.uPlanarLevel.value.y,0);
assert.equal(U.uPlanarImage.value,matPool.uniforms.uPlanarImage.value);
for(let i=0;i<110;i++) {
  const m=new T.Mesh(cube,solid);
  m.position.set((i%7)-3,.5,-i*.05);
  scene.add(m);
}
r.render(scene,cam);
assert(pass());assert.equal(W.stats.draws,phone?12:72);
const stats={...W.stats};
C.qualityLevel=0;C.qualityAuto=false;C.qualityLocked=true;
assert(!pass());assert.equal(U.uPlanarImage.value,null);
assert.equal(matPool.uniforms.uPlanarLevel.value.y,0);
assert.deepEqual(errors,[]);
print(JSON.stringify({frontier,phone,smoke,stats,draws}));
