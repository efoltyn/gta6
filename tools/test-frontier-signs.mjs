import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const C={FRONTIER:true,platforms:[],CITY:{},CONFIG:{},game:{mode:"city"},seedStream:()=>()=>.45,onAlways(){},onUpdate(){},
  steps:g=>(...a)=>Array.from(g(...a)),addLandmass(){},buildHighway(){},registerCityRegion(){},lazyCanvasTexture:()=>({_cbzRelease(){}})};
const ctx=vm.createContext({Math,CBZ:C,location:{search:"?frontier=1"},URLSearchParams,console,performance});
ctx.window=ctx.self=ctx;
for(const name of ["vendor/three.r187","city/airport_kit","city/outskirts_kit","frontier/world","frontier/places","frontier/towns","frontier/dress","frontier/street","frontier/border","frontier/first_hour","frontier/sea_lanes","frontier/estate_west"])
  vm.runInContext(readFileSync(new URL("../src/"+name+".js",import.meta.url),"utf8"),ctx,{filename:name});
const T=ctx.THREE,F=C.frontier,A={root:new T.Group(),roads:[],lots:[]},bounds=m=>new T.Box3().setFromObject(m,true);
F.roads(A);
assert(A.root.children.length>10);
let feet=0,bars=0;
function inspect(group){
  const [left,right,face]=group.children;
  for(const leg of [left,right]){
    const p=leg.getWorldPosition(new T.Vector3()),b=bounds(leg);
    assert(leg.userData.packAll);
    assert(b.min.y<=F.bedY(p.x,p.z)+1e-4);
    assert(b.intersectsBox(bounds(face)));
    feet++;
  }
}
for(const q of A.root.children)inspect(q);
const {height,bedY}=F;
F.height=(x,z)=>10+x*.32-z*.24;
F.bedY=(x,z)=>F.height(x,z)-.045;
for(const yaw of [0,.72,Math.PI/2,Math.PI,-1.1]){
  F.sign(A,0,0,yaw,()=>"Road",()=>"Turn here",7);
  inspect(A.root.children.at(-1));
}
Object.assign(F,{height,bedY,lightAt(){}});
const frame=()=>new C.outskirts.Frame(A.root,0,0,0,0);
const box=g=>{g.computeBoundingBox();return g.boundingBox};
function blade(lot,sh){
  const K=frame(),lot0={...lot,cx:0,cz:0};
  A.lots=[{...sh,cx:0,cz:0}];
  Array.from(F.streetLife(K,A,{x:0,z:0,id:1},{def:{},lots:[lot0],dead:[]},()=>false,()=>false));
  const wall=new T.Box3(new T.Vector3(-sh.w/2,0,-sh.d/2),new T.Vector3(sh.w/2,lot.front?lot.front.st*lot.front.fh:6,sh.d/2));
  const board=box(K.bk.dark[0]);
  assert(!wall.intersectsBox(board));
  assert.equal(K.bk.steel.length,1);      // (the foot's rod; the arm above is a fitting: world/wallfix.js signArm)
  for(const g of K.bk.steel)assert(box(g).intersectsBox(wall)&&box(g).intersectsBox(board));
  bars++;
}
for(let i=0;i<F.places.length;i++)for(const l of F.layoutOf(i)?.lots||[])if(l.pick?.shopKind==="bar"){
  for(const inset of [.15,.75,2])blade(l,{w:l.w-2*inset,d:l.d-2*inset});
}
assert(bars>10);
const built=[];
C.outskirts.mats=()=>new Proxy({},{get:()=>()=>null});
F.finishPaint=K=>{built.push(K);const group=new T.Group();group.add(new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial()));return group;};
function supports(K,m,k){
  const tr=new T.Matrix4().makeRotationY(K.ry).setPosition(K.ox,K.oy,K.oz);
  return K.bk[k].some(g=>bounds(m).intersectsBox(box(g).clone().applyMatrix4(tr)));
}
for(const ry of [0,Math.PI/2,Math.PI,-Math.PI/2]){
  F.shelter(A,80,140,ry,"Town","12:00");
  for(const m of A.root.children.slice(-2))assert(supports(built.at(-1),m,"green"));
}
built.length=0;
const start=A.root.children.length;
F.boatSigns(A);
const ferry=A.root.children.slice(start);
assert(ferry.length>0);
for(const m of ferry)assert(built.some(K=>K.bk.post && supports(K,m,"post")));
for(const K of built.filter(K=>K.bk.post)){
  const [a,b,cap]=K.bk.post.map(box);
  assert(a.intersectsBox(cap)&&b.intersectsBox(cap));
}
built.length=0;
F.hut=()=>{};
F.lands={cross:[{x:0,z:0,dx:1,dz:0,a:0,b:1}],n:2,name:i=>"Country "+i};
F.borderStands(A);
const gate=A.root.getObjectByName("border post");
const plates=gate.children.filter(m=>m.name==="border sign");
assert.equal(plates.length,2);
for(const m of plates){
  assert(supports(built[0],m,"steelB"));
  const {normal,uv}=m.geometry.attributes;
  const front=[];
  for(let i=0;i<uv.count;i++)if(normal.getZ(i)>.9)front.push(uv.getX(i));
  assert.equal(Math.max(...front)-Math.min(...front),.5);
}
C.cityMakeBuilding=()=>null;
F.vaneRoad=()=>F.vane.road.map(([x,z])=>({x:x+F.vane.x,z:z+F.vane.z}));
const before=A.root.children.length;
F.westEstate(A);
const vane=A.root.children.slice(before).filter(o=>o.name==="board");
assert.equal(vane.length,3);
for(const m of vane){
  const supports=built.at(-1).bk.wood.map(box).filter(b=>bounds(m).intersectsBox(b));
  assert.equal(supports.length,2);
}
console.log("PASS",feet,"road sign footings,",bars,"bar/shell combinations, four shelter orientations,",ferry.length,"pier boards, two border plates and all Vane Rock plates.");
