// No renderer. Check connectivity at both levels and matching plant transforms.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const load = f=>vm.runInThisContext(fs.readFileSync(new URL("../src/"+f,import.meta.url),"utf8"),{filename:f});
globalThis.self=globalThis.window=globalThis;
load("vendor/three.r187.js");
for (const deviceClass of ["phone","desktop"]) {
  const F={}, root=new THREE.Group(), base=new THREE.Matrix4(), detail=new THREE.Matrix4();
  globalThis.CBZ={frontier:F,deviceClass};
  load("core/seed.js"); load("frontier/trees.js");
  const kind="sage";
  const plants=[.5,.75,1,1.35].map((h,i)=>({h,x:3+i*2,z:3,y:i*.05}));
  F.grow(root,kind,plants);
  const [coarse,fine]=root.children;
  assert.equal(root.children.length,2);
  assert(coarse.material===fine.material && !fine.castShadow && !coarse.castShadow);
  assert.equal(fine.userData.softEnd,deviceClass==="phone"?32:48);
  assert.equal(fine.userData.drawDist,fine.userData.softEnd);
  assert(coarse.geometry.index.count<=54*3 && coarse.geometry.attributes.position.count<80);
  const low=coarse.geometry, high=fine.geometry;
  assert(high.index.count<=252*3);
  const vertex=(g,i)=>new THREE.Vector3().fromBufferAttribute(g.attributes.position,i);
  const triangle=(g,i)=>new THREE.Triangle(...[0,1,2].map(j=>vertex(g,g.index.array[i+j])));
  const skeleton=Array.from({length:low.index.count/3},(_,i)=>triangle(low,3*i));
  // Every connected triangle patch, including stem leaves,
  // has a vertex on the core. The core itself reaches below the surface.
  for (const geo of [low,high]) {
    const count=geo.index.count;
    const tris=Array.from({length:count/3},(_,i)=>triangle(geo,3*i));
    const p=new THREE.Vector3(),roots=tris.filter(t=>[t.a,t.b,t.c].some(v=>geo===low ? v.y===0 :
      skeleton.some(b=>b.closestPointToPoint(v,p).distanceToSquared(v)<1e-12)));
    const connected=new Set(roots);
    for (const t of connected) for (const b of tris) {
      if (!connected.has(b) && [b.a,b.b,b.c].some(v=>v.equals(t.a)||v.equals(t.b)||v.equals(t.c))) connected.add(b);
    }
    assert.equal(connected.size,tris.length,"detached "+kind);
    assert(tris.every(t=>t.getArea()>1e-9));
  }
  for (let i=0;i<plants.length;i++) {
    coarse.getMatrixAt(i,base); fine.getMatrixAt(i,detail);
    assert(base.equals(detail));
    const box=new THREE.Box3().setFromBufferAttribute(low.attributes.position).applyMatrix4(base);
    assert(box.min.y<plants[i].y && box.max.y-plants[i].y<.84);
  }
  console.log(deviceClass,{kind,plants:plants.length,coreFaces:low.index.count/3,coreVertices:low.attributes.position.count,nearFaces:high.index.count/3});
}
