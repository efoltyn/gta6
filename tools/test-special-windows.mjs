// Actual game glass, collision, carbine and traversal, with deterministic
// local fixtures. No browser or world generation is needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadGame } from './lib/city-node.mjs';
import { windowShot } from './lib/window-shot.mjs';
const frontier = process.argv.includes('--frontier');
const G = loadGame({frontier,device:process.argv.includes('--desktop')?'desktop':'phone'});
const {CBZ:C, THREE:T, print} = G, root = new T.Group();
C.scene.add(root);
Object.assign(C.game,{mode:'city',state:'playing'});
C.city.arena={root,lots:[],roads:[],shopLots:[],minX:-5000,minZ:-5000,maxX:5000,maxZ:5000,groundHeightAt:()=>0};
C.cityWorldEnsure();
const P=C.airfieldParts, player=C.player, tr=C.characterTraversal, rig=C.playerChar;
player.radius=.38;
const crossing={speed:7,sprinting:true,running:true,allowTop:true,cars:false};
const tests = [], noop=()=>{};
function test(name,build,filter=()=>true,feet=()=>0){
  const before=C.cityGlassRecs.length;
  build();
  const panes=C.cityGlassRecs.slice(before).filter(filter);
  assert(panes.length,name+' has no panes');
  tests.push({name,panes,feet,shots:0,sweeps:0,dives:0});
}
function site(x,z,angle) {
  const parent = new T.Group(); root.add(parent);
  parent.position.set(x,0,z);parent.rotation.y=angle;
  const worldPt=(u,v)=>[x+Math.cos(angle)*u+Math.sin(angle)*v,z-Math.sin(angle)*u+Math.cos(angle)*v];
  const toW=(u,v)=>{const [x,z]=worldPt(u,v);return {x,z};};
  const solid=(u,v,w,d,lo,hi,turn=0)=>void C.colliders.push(C.orientedCollider(...worldPt(u,v),w/2,d/2,angle+turn,lo,hi));
  return {worldPt,worldYaw:angle,toW,parent,solid,
    build(r){parent.add(r.group);for(const [u,v,w,d,turn,lo,hi] of r.cols)solid(u,v,w,d,lo,hi,turn);},
    glass(group,u,y,v,w,h,d,o){return C.addBreakableGlass(group,{...o,x:u,y,z:v,w,h,d,worldPt,yaw:angle+(o.localYaw||0)});}};
}
const a=site(-190,0,.41);
test('terminal',()=>P.terminal({x0:-70,x1:70,z0:-24,z1:24,levels:1},
  {...a,root,F:a.parent,plat:noop,seat:noop,door:noop,post:noop,ap:{id:'test'}}),
  p=>Math.abs(Math.abs(a.parent.worldToLocal(new T.Vector3(p.x,p.y,p.z)).x)-70)<.05&&p.y<3);
const b=site(0,-160,-.58);
test('tower',()=>{
  const options={...b, slot:true, H:24,apothem:3,cabHalf:4.4,door:{w:1.2,h:2.4},base:{w:12,d:10,h:7,door:{w:1.9,h:2.5}}};
  const r=P.tower(b.parent,0,0,options,root);
  P.climbTower(r.group,{...options,yaw:b.worldYaw,wall:.3,root});
},p=>p.y<7 && p.hw>.5);
for(const [i,kind] of ['hangar','hangar','shed','fireStation','rentalCanopy'].entries()){
  const f=site(200,100*i-200,.34);
  test(kind+(i===0?'Arch':''),()=>f.build(P[kind]({...f,w:50,d:34,h:14,type:i?'portal':'arch',bays:3},root)));
}
const bridge=site(-200,100,.34);
let jet;
test('bridge',()=>{
  jet=P.jetBridge(bridge.parent,{...bridge,ax:0,az:0,ya:4.5,wnx:0,wnz:-1,bx:-6,bz:-19,yb:4.2,nx:1,nz:0},root);
  for(const [x,z,w,d,lo,hi,turn] of jet.walls)bridge.solid(x,z,w,d,lo,hi,turn);
},p=>Math.abs(p.y-6.075)<.001);
const base=site(-200,-200,0);
test('base',()=>{
  const plan=C.basePlan({hx:460,hz:220,northGate:true});
  plan.build=[{kind:"booth",x:0,z:0,w:3.2,d:3.2},{kind:"firestation",x:24,z:4,w:28,d:20,bays:2}];
  plan.hesco=[];plan.boxes=[];plan.poles=[];plan.signs=[];
  C.baseKit.raise(plan,{root:base.parent,toWorld:base.toW,ground:false,solid:(...args)=>base.solid(...args.slice(0,6))});
});
if(!frontier) {
  // Run the real dock builders over a flat shoreline and a turned one.
  const towns = [{settlements:[{id:"lowport",cx:1000,cz:1200,hx:150}]}];
  const host=Object.create(C), builders=[];
  Object.assign(host,{addLandmass:fn=>builders.push(fn),COUNTRIES:towns,buildHighway:null,registerCityRegion:noop,registerWorkAnchor:null,
    worldPlan:{landAt:(x,z)=>x<0?4790-z:1340-x+(z-1200)*.18}});
  for(const file of ['kingsport_docks','lowport_harbour']){
    const text=readFileSync(new URL('../src/city/'+file+'.js',import.meta.url),'utf8');
    builders.length=0; vm.runInNewContext(text,{window:{CBZ:host,THREE:T},document,console,performance},{filename:file});
    test(file,()=>builders[0]({root,roads:[],regions:[]}),()=>true,()=>file==='lowport_harbour'?.1:.48);
  }

  test('arena',()=>C.arenaVenue.build({root,cx:0,cz:260,py:0,focus:{x:0,z:260},liveSeats:42,
    floorSeatRings:[{x:0,z:239,r0:9.1,rings:1},{x:0,z:281,r0:9.4,rings:1}]}),()=>true,()=>.2);
}
C.markCollidersDirty();C.markPlatformsDirty();root.updateMatrixWorld(true);
let rendered=0,paths=0;
const structure=[];
root.traverseVisible(mesh=>{
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.material?.transparent || mesh.isSkinnedMesh) return;
  if (mesh.geometry.boundingBox==null) mesh.geometry.computeBoundingBox();
  structure.push([mesh,mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)]);
});
const misses=[];
for(const side of [1,-1]){
  if(side<0)C.cityGlassReset();
  for(const row of tests)for(const pane of row.panes){
    const {x,y,z,yaw,hh,hw,hd}=pane, o=new T.Vector3(x,y,z);
    const n=(hw>hd?new T.Vector3(Math.sin(yaw),0,Math.cos(yaw)):new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw))).multiplyScalar(side);
    const from=o.clone().addScaledVector(n,-.65),to=o.clone().addScaledVector(n,.65);
    const floor=row.feet(pane),rise=y-hh-floor;
    const problem=(...args)=>misses.push([row.name,side,...[x,y,z].map(v=>+v.toFixed(2)),...args]);
    const at=()=>{player.pos.copy(o).addScaledVector(n,-1.18);player.pos.y=floor;rig.group.position.copy(player.pos);player.grounded=true;player.vy=0;};
    at();
    const fits=hh>.31&&hw>.31&&rise>=.43&&rise<1.32;
    const sweep=()=>C.sweepCircle(from,to,.38,y-hh+.43,y-hh+Math.min(1.74,2*hh-.04),{});
    if(fits&&!sweep())problem('intact clearance');
    // At least one unobstructed ray in the central area of each pane.
    // Test the actual pool transform including the parent yaw.
    if(side===1) {
      const cast=new T.Raycaster(from,n,0,1.3);
      if(!cast.intersectObject(pane.pool).some(hit=>hit.instanceId===pane.inst))problem('pool transform');
      else rendered++;
    }
    if (side===1 && fits) {
      // Look through the central area in the opaque building skin as
      // well. A mullion may cover the exact midpoint of a pane.
      const cast=new T.Raycaster(from,n,0,1.3);
      const ok=[0,.22,-.22].some(dx=>{
        cast.ray.origin.copy(from).addScaledVector(new T.Vector3(n.z,0,-n.x),dx);
        return !structure.some(([mesh,box])=>cast.ray.intersectsBox(box)&&box.distanceToPoint(cast.ray.origin)<1.3&&cast.intersectObject(mesh,false).length);
      });
      if(!ok)problem('opaque backing');else paths++;
    }
    const shot=windowShot(C,from,to,{pane});
    if(!shot.clear||!shot.broke)problem('shot',shot.reason,shot.broke);
    else row.shots++;
    if(fits){
      if(sweep())problem('body blocked');else row.sweeps++;
      at();tr.clearWhy();
      const state=tr.start(player,rig,n.x,n.z,crossing);
      if(!state){problem('jump',tr.stats().why);continue;}
      for(let i=0;i<120&&player._traversal;i++)tr.step(player,rig,1/60,false);
      if(player._traversal||player.pos.clone().sub(o).dot(n)<player.radius)problem('stuck',state.kind);
      else row.dives++;
      if(player._traversal)tr.cancel(player);
    }
  }
}
const beforeRelease=C.cityGlassRecs.length;
assert.equal(C.cityGlassRelease(jet.glassRecs),jet.glassRecs.length);
assert.equal(C.cityGlassRecs.length,beforeRelease-jet.glassRecs.length);
assert(!jet.glassRecs.some(r=>r.col||!r.released));
print(JSON.stringify({frontier,rendered,paths,sites:tests.map(({panes,...s})=>({...s,panes:panes.length})),errors:misses.length,misses:misses.slice(0,20)}));
assert.equal(misses.length,0);
