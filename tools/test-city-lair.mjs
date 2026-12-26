// Node only. Exercise the real floor, ceiling, collider grid and ground mask.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const ctx = vm.createContext({ console, performance });
ctx.window=ctx.self=ctx;
const load=f=>vm.runInContext(fs.readFileSync(new URL("../src/"+f,import.meta.url),"utf8"),ctx,{filename:f});
load("vendor/three.r187.js");
const T=ctx.THREE, C=ctx.CBZ={CONFIG:{}, TUNE:{}, game:{mode:"city"}, player:{pos:new T.Vector3()},
  renderer:{}, colliders:[], platforms:[], onUpdate(){}, city:{arena:{}}};
load("core/groundmask.js"); load("systems/solidground.js"); load("systems/physics.js"); load("city/lair.js");
const root=new T.Group();
let steps=0;
for(const frontier of [false,true]){
  const grade=frontier?0:.05;
  C.frontier=frontier?{}:null;
  C.city.arena.groundHeightAt=()=>grade;
  C.registerGroundBase("city",C.city.arena.groundHeightAt);
  for(const [nx,nz] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const plot={x:1400.5,z:-307.15,nx,nz,id:"owner"};
    const at=(u,v,h=0)=>new T.Vector3(plot.x+nz*u+nx*v,grade+h,plot.z-nx*u+nz*v);
    const L=C.cityLair.build(root,plot);
    assert.ok(L && root.children.length===1 && C.carvings.length===2);
    assert.ok(C.groundMaskSlotted().length===3);
    const mesh=root.children[0], aabb=new T.Box3().setFromObject(mesh);
    assert.ok(mesh.material.defines.CBZ_NOMASK && mesh.geometry.attributes.position.count<20000);
    assert.ok(aabb.min.x>plot.x-20 && aabb.min.z>plot.z-20 && aabb.max.x<plot.x+20 && aabb.max.z<plot.z+20);
    const points=[new T.Vector3().copy(L.entry)];
    for(let i=0;i<=218;i++){
      const v=12.6-i*.1;
      points.push(at(16.5,v,Math.min(0,Math.max(-4.5,(v-12)/3))));
    }
    points.push(new T.Vector3().copy(L.stash));
    let y=grade;
    for(const p of points.concat(points.slice().reverse())){
      const prev=y;
      y=C.groundAt(p.x,p.z,y);
      assert.ok(Math.abs(y-p.y)<.01 && Math.abs(y-prev)<.08,"discontinuity at "+p.toArray()+" ground="+y);
      assert.ok(C.ceilAt(p.x,p.z,y+.1)-y>=2.7);
      const q=p.clone();
      C.collide(q,.38,y+.42,y+1.7);
      assert.ok(q.distanceTo(p)<1e-5,"blocked at "+p.toArray());
      steps++;
    }
    // The opening and the slab are different height queries at the same x,z.
    const s=L.stash;
    assert.equal(C.floorAt(s.x,s.z),grade);
    assert.equal(C.ceilAt(s.x,s.z,s.y+.1),grade-1.5);
    assert.ok(C.underLid(s.x,s.z,s.y+1));
    const nearWall=at(16.4,-10.11,-4.5);
    C.collide(nearWall,.38,s.y+.42,s.y+1.7);
    assert.ok(nearWall.distanceTo(s)<.85,"vault must block walking");
    const ray=new T.Raycaster(at(16.5,7,2),new T.Vector3(0,-1,0));
    const [floor]=ray.intersectObject(mesh);
    assert.ok(floor && Math.abs(floor.point.y-grade+5/3)<.04);
    ray.set(at(16.4,-9.1,-3.25),new T.Vector3(-nx,0,-nz));
    assert.ok(ray.intersectObject(mesh)[0].distance<1.2,"vault front faces player");
    C.game.mode="prison";
    assert.equal(C.groundMaskSync().length,0);
    assert.equal(C.floorAt(s.x,s.z,s.y),0);
    C.game.mode="city";
    L.dispose();L.dispose();
    assert.equal(C.colliders.length+C.carvings.length+C.groundMaskSlotted().length+root.children.length,0);
    assert.equal(C.floorAt(s.x,s.z,s.y),grade);
  }
  console.log(frontier?"Frontier":"Gang City", "four orientations, ramp, vault, room ceiling and cleanup passed");
}
const p={id:12,x:0,z:0,nx:0,nz:1};
C.city.arena.groundHeightAt=(x,z)=>z*.3;
assert.equal(C.cityLair.build(root,p),null);
C.city.arena.groundHeightAt=()=>0;
assert.equal(C.cityLair.build(root,{...p,nz:.6,nx:.8}),null);
const a=C.cityLair.build(root,p), b=C.cityLair.build(root,{...p,id:13,x:90});
assert.equal(C.groundMaskSlotted().length,6);
a.dispose();
assert.equal(C.groundMaskSlotted().length,3);
assert.equal(C.groundAt(b.stash.x,b.stash.z,b.stash.y),b.stash.y);
b.dispose();
assert.equal(C.colliders.length+C.carvings.length+C.groundMaskSlotted().length+root.children.length,0);
console.log(steps,"walking samples passed, invalid plots rejected, independent removal passed");
