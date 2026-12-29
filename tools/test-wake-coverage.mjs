// Run the real field placement with no GPU. Expose the pending box just before
// the renderer would consume it, without changing the game's public API.
import assert from "node:assert/strict";
import fs from "node:fs";
import {test} from "node:test";
import vm from "node:vm";

const src=f=>fs.readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
globalThis.self=globalThis.window=globalThis;
vm.runInThisContext(src("vendor/three.r187.js"));
const field=src("world/water_wakefield.js").replace(/\}\)\(\);\s*$/, `
  CBZ.probe = () => {
    placeBox();
    return {box:{...nb}, bandN, holding:hold.until>twT};
  };
})();`);
const far=[5000,2580,24], near=[230,4100,32];

function scene(phone) {
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(0,2,4100);
  camera.lookAt(far[0],0,far[1]);
  const C={camera,isMobileDevice:phone,onUpdate(){}};
  vm.runInNewContext(field,{window:{CBZ:C,THREE}},{filename:"water_wakefield.js"});
  const n=C.waterWakeUniforms().uWakeInfo.value.y;
  assert.equal(n,phone ? 256 : 512);
  // The shader fades the last texels to zero. Check the entire event disc,
  // including alignment to the snapped texel grid, plus the local boat.
  function covered(box,x,z,r=0) {
    const {minX,minZ,size}=box;
    const margin=Math.min(x-minX,z-minZ,minX+size-x,minZ+size-z)-r;
    assert(margin>2*size/n,`outside wake field at (${x},${z}), margin ${margin}`);
  }
  function local(box){
    covered(box,0,4100);
    covered(box,13,4096,5);
  }
  function impact(){
    const {box,holding}=C.probe();
    assert(holding && box.size>153.6 && box.size<=2457.6);
    local(box);
    covered(box,...near);
  }
  return {C,local,impact};
}

for(const phone of [true,false]){
  const device=phone?"phone":"desktop";
  test(device+" distant event leaves the local wake at full resolution",()=>{
    const {C,local}=scene(phone);
    const normal=C.probe().box;
    assert.equal(normal.size,153.6);
    C.waterWakeHold(...far);
    assert.deepEqual(C.probe().box,normal);
    local(C.probe().box);
  });
  test(device+" distant large event cannot block or displace a valid smaller event",()=>{
    const {C,impact}=scene(phone);
    C.waterWakeHold(far[0],far[1],96);
    C.waterWakeHold(...near);
    impact();
    C.waterWakeHold(far[0],far[1],96);
    impact();
  });
  test(device+" moving away from a previously valid hold restores the local box",()=>{
    const {C,impact}=scene(phone);
    const normal=C.probe().box;
    C.camera.position.set(far[0]-230,2,far[1]);
    C.waterWakeHold(far[0],far[1],96);
    assert(C.probe().box.size>normal.size);
    C.camera.position.set(0,2,4100);
    assert.deepEqual(C.probe().box,normal);
    C.waterWakeHold(...near);
    impact();
  });
  test(device+" nearby impact fits together with boat, reset clears hold and band",()=>{
    const {C,impact}=scene(phone);
    const normal=C.probe().box;
    C.waterWakeHold(...near);
    impact();
    assert(C.waterWakeBand(15,4100,1,5));
    assert.equal(C.probe().bandN,1);
    C.waterWakeReset();
    const reset=C.probe();
    assert.equal(reset.bandN,0);
    assert.equal(reset.holding,false);
    assert.deepEqual(reset.box,normal);
  });
}
