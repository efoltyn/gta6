// Turn around actual street hardware well away from the map origin. Test the
// engine fallback (dynamic pools), static culling and stock Three independently.
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const {CBZ:C, ctx, THREE:T} = loadVerbsVM({mode:"city"});
const run = name => vm.runInContext(readFileSync(new URL("../src/"+name+".js",import.meta.url),"utf8"),ctx);
C.deviceClass = "phone";
C.isMobileDevice = true;
C.scene = new T.Scene();
C.camera = new T.PerspectiveCamera(60, .46, .05, 1250);
C.city = {arena: {root: C.scene}};
const stock = T.Frustum.prototype.intersectsObject;
run("core/instcull");
run("city/street_hardware");
run("world/detail_kit");
const H = C.streetHW;
const mat=H.hardwareMaterial(false);
const frustum=new T.Frustum();
const counters={stock:0,static:0,dynamic:0,rays:0,far:0};
let samples=0;
for (const [x,y,z] of [[474,0,333],[-2245,28,-758],[4111,606,-2550]]) {
  const pole=H.chunked("signal-mast",H.mastPole(),mat,[{x,y,z}]).addTo(C.scene).meshOf(0);
  const arm=H.chunked("signal-arm",H.mastArm(),mat,[{x,y:y+H.D.ARM_Y,z,sz:9}]).addTo(C.scene).meshOf(0);
  const batch=C.detailKit.batch("sign-post",new T.BoxGeometry(.11,3,.11),{cls:"solid"});
  for(let i=0;i<105;i++)batch.add(x+(i%5)*.04,y+1.5,z+Math.floor(i/5)*.04);
  batch.build(C.scene);
  const post=batch.meshes[0];
  C.scene.updateMatrixWorld(true);
  for (const [item,dy,dz] of [[pole,3,0],[arm,H.D.ARM_Y+.5*H.D.ARM_RISE,4.5],[post,1.5,0]]) {
    item.instanceMatrix._cbzUploaded = true;
    const target = new T.Vector3(x,y+dy,z+dz);
    for (let i=0;i<36;i++) {
      const a=i*Math.PI/18, cam=C.camera, d=i%3===0?380:9;
      cam.position.set(x+d*Math.cos(a),y+1.7,z+dz+d*Math.sin(a));
      cam.lookAt(target); cam.updateMatrixWorld(true);
      frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
      samples++;
      if(!stock.call(frustum,item))counters.stock++;
      for(const mode of ["static","dynamic"]) {
        item.instanceMatrix.setUsage(mode==="static"?T.StaticDrawUsage:T.DynamicDrawUsage);
        if(!frustum.intersectsObject(item))counters[mode]++;
      }
      if(item===post && d>300 && item.userData.drawDist && item.userData.drawDist<d-10)counters.far++;
      if(item!==post && !new T.Raycaster(cam.position,target.clone().sub(cam.position).normalize()).intersectObject(item,false).length)counters.rays++;
    }
  }
}
console.log({samples,missed:counters});
assert.equal(Object.values(counters).reduce((x,y)=>x+y),0);
