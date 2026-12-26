// Sample the actual skirt rings through a gait cycle. The inside facing
// deliberately doubles back, so measure only the outside of the panel.
import {loadPeople,lookFor,dress,pose} from "./rig-render.mjs";
import assert from "node:assert/strict";
const {CBZ:C}=loadPeople();
let cases=0, arch=0, worst=0;
for(const shape of ["average","slim","heavy"]) for(const fit of ["dress","sundress"]) {
  const ch=C.makeCharacter(lookFor("f:"+shape,1,fit));
  dress(C,ch,fit);
  const mesh=ch._skirtMesh, base=mesh.geometry, {N,inner}=base.userData.skirt;
  const source=base.attributes.position.array.slice();
  assert.equal(mesh.material.map,ch._clothesMat.map);
  function checkTexture() {
    const {uv,position}=mesh.geometry.attributes;
    assert.equal(uv.count,position.count);
    for(let j=0;j<uv.count;j++) {
      assert(uv.getX(j)>.5 && uv.getX(j)<.782);
      assert(uv.getY(j)>.005 && uv.getY(j)<.312);
    }
  }
  for(let k=0;k<61;k++){
    if(k===0)pose(ch,"run");
    else {
      const swing=Math.cos((k-1)*Math.PI/30);
      ch.parts.ll.rotation.x=-.21-.69*swing;
      ch.parts.rl.rotation.x=-.21+.69*swing;
      ch.low.ll.rotation.x=.8+.3*swing;
      ch.low.rl.rotation.x=.8-.3*swing;
    }
    C.skirtFollow(ch,1/60);
    if(k===0)checkTexture();
    const a=mesh.geometry.attributes.position;
    let high=-Infinity, low=Infinity;
    for(let j=0;j<inner*N;j++) {
      const y=a.getY(j);
      if(j<N)assert.equal(y,source[j*3+1]);
      else worst=Math.max(worst,y-a.getY(j-N));
      if(j>=(inner-1)*N){high=Math.max(high,y);low=Math.min(low,y);}
    }
    arch=Math.max(arch,high-low);
    cases++;
  }
  ch.parts.ll.rotation.x=ch.parts.rl.rotation.x=-1.57;
  C.skirtFollow(ch,1/60);checkTexture();
  assert.equal(mesh.geometry.userData.lapOf,base);
  assert.deepEqual(base.attributes.position.array,source);
  dress(C,ch,"suit");assert(!mesh.visible && !mesh.userData.own);
}
console.log({cases,worst,arch});
assert(worst<1e-5 && arch<.29);
