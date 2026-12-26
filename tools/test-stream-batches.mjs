// Measure the same parked shells in a large live world. A geometry pass must
// preserve wall identities, knockable props and floors without indexing a
// single absent building in the live collision grid.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const profile=process.argv.includes("--profile");
const live=process.argv.includes("--live");
const device=process.argv.includes("--phone")?"phone":"desktop";
const G=loadGame({device,frontier:process.argv.includes("--frontier")});
const {CBZ:C,THREE:T}=G;
const count=+process.env.BOXES||30000, jobs=+process.env.PARCELS||28;
const root=new T.Group(),mat=new T.MeshLambertMaterial({color:0xb23d33});
C.scene.add(root); C.city.arena={root};
if(live){root.userData._batched=true;C.slice={stream:true};}
const solid=(x,z,ref)=>({minX:x-.5,maxX:x+.5,minZ:z-.2,maxZ:z+.2,ref,y0:0,y1:2});
for(let i=0;i<count;i++) {
  const ref={isGroup:i%20===0};
  C.colliders.push(solid(2*(i%200), 2*Math.floor(i/200),ref));
  if(i%5===0)C.losBlockers.push(ref);
  if(i%8===0)C.platforms.push({ref});
}
const sizes=()=>[C.colliders.length,C.losBlockers.length,C.platforms.length];
const before=sizes();
C.colliderRefHas(root);
const stock=C.colliderGridWork.rebuilds;
const items=[];
for(let i=0;i<jobs;i++) {
  const x=900+20*i,g=new T.Group();
  g.position.x=x;
  const b=g.userData.bld={ox:x,oz:0,w:10,d:12,h:6.4,group:g,storeys:2};
  const box=()=>new T.Mesh(new T.BoxGeometry(1,2,.4),mat);
  const walls=Array.from({length:8},(_,j)=>{
    const m=box();m.position.set(j-4,1,0);g.add(m);return m;
  });
  const post=new T.Group();post.add(box(),box());g.add(post);
  for(let j=0;j<25;j++){const trim=box();trim.position.set(j%4,8+j%2,j%5);g.add(trim);}
  if(live){items.push({x,g,post,walls});continue;}
  const job=C.streamParkPruned(g,root,new T.Box3().setFromObject(g),b);
  job.cols.push(...walls.slice(0,4).map(m=>solid(x+m.position.x,0,m)),solid(x,0,post));
  job.plats.push({ref:walls[4]},{ref:walls[5]});
  C.streamParkLos(g,walls[6]);C.streamParkLos(g,walls[7]);
  items.push({job,post,walls});
}
if(global.gc)global.gc();
const times=[];
let frozenPost=0,stale=0,missing=0,draws=0,triangles=0,slices=0;
for(const item of items) {
  const {post,walls,x,g}=item;let job=item.job;
  const start=performance.now();
  if(live){
    job=C.streamOwnJob({minX:x-5,maxX:x+5,minZ:-6,maxZ:6},()=>{
      root.add(g);
      C.colliders.push(...walls.slice(0,4).map(m=>solid(x+m.position.x,0,m)),solid(x,0,post));
      C.platforms.push({ref:walls[4]},{ref:walls[5]});
      C.losBlockers.push(...walls.slice(6));
    },"stream test");
  } else assert.equal(C.streamCompactParked(root,1),1);
  if(!C.colliderGridInSync())stale++;
  C.colliderRefHas(root);
  times.push(performance.now()-start);
  assert.deepEqual(sizes(),live?before.map((n,i)=>n+[5,2,2][i]*times.length):before);
  assert.equal(job.objs.length,1);
  assert.equal(post.matrixAutoUpdate,true);
  if(post.children.length!==2)frozenPost++;
  for(const m of walls) {
    if(!m.parent)missing++;
    const rec=C.batchWallSliceOf(m);
    if(rec){
      slices++;
      const attr=rec.mesh.geometry.attributes.position, a=attr.array||attr._cbzQ.q;
      const prior=a.slice(),start=rec.start*3,end=start+rec.count*3;
      assert.ok(C.batchWallHide(m));
      assert.ok(a.subarray(start,end).every(v=>v===0));
      assert.ok(C.batchWallShow(m));
      assert.deepEqual(a,prior);
    }
  }
  // A live shell starts far-culled. Count its intact buffers regardless of
  // distance, excluding the hidden originals used only for raycasts.
  job.objs[0].o.traverse(o=>{
    if(o.isMesh&&o.parent?.name!=="cbz-hidden-bin"){draws++;triangles+=(o.geometry.index||o.geometry.attributes.position).count/3;}
  });
}
assert.equal(C.streamCompactParked(root,1),0);
const rebuilds=C.colliderGridWork.rebuilds-stock;
const grid=C.colliderGridAudit();
assert.ok(grid.ok&&!grid.stale);
times.sort((a,b)=>a-b);
const pct=p=>+times[Math.floor(p*times.length)].toFixed(3);
G.print({device,frontier:!!C.FRONTIER,jobs,phase:live?"live":"parked",background:before,stale,rebuilds,frozenPost,draws,triangles,missing,slices,
 medianMs:pct(.5),p95Ms:pct(.95),maxMs:+times.at(-1).toFixed(3),sumMs:+times.reduce((a,b)=>a+b,0).toFixed(2),errors:G.errors.slice(0,2)});
assert.equal(triangles,35*12*jobs);
assert.equal(missing,0);
assert.equal(slices,8*jobs);
assert.equal(G.errors.length,0);
if(!profile)assert.equal(stale+rebuilds+frozenPost,0);
