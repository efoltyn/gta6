// A shut door is struck until it goes (city/doorwork.js): every blow counts once, the last one takes the leaf off its
// hinges the way he struck it, it comes to lie flat on the floor of that room and stays there, and mended it hangs as it did.
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const show=process.argv.includes("--show");
for(const axis of [0,1])for(const way of [1,-1])for(const style of ["unit","pair"]){
  const {ctx,CBZ:C,updaters}=loadVerbsVM({mode:"city"}),T=ctx.THREE||C.THREE||ctx.window.THREE;
  const run=f=>vm.runInContext(readFileSync(new URL("../src/"+f+".js",import.meta.url),"utf8"),ctx,{filename:f});
  C.camera=C.camera||new T.PerspectiveCamera();C.camera.position.set(0,1.6,0);C.colliders=C.colliders||[];C.now=1000;
  const told=[];C.doorTerms=()=>({hits:3,told:(g,k)=>told.push([g,k])});
  run("systems/loosebody");run("city/doorwork");
  const W=C.doorwork,floor=3.2;C.floorAt=()=>0;                 // (the map's ground is a storey down: a leaf upstairs stays upstairs)
  const root=new T.Group();root.position.set(5,0,-3);root.updateMatrixWorld(true);
  const leafOn=(x,z,dx,dz,L,H,y)=>{const pv=new T.Group();pv.position.set(x-5,y,z+3);const m=new T.Mesh(new T.BoxGeometry(L,H,.045),new T.MeshLambertMaterial());m.position.set(dx*L/2,0,dz*L/2);if(dz)m.rotation.y=Math.PI/2;pv.add(m);root.add(pv);return pv;};
  let d;
  if(style==="unit"){
    const w=1.12;d={id:"t",x:0,z:0,w,h:2.15,floorY:floor,runX:!axis,hinge:-1,kit:true,open:false,t:0};
    const ux=axis?0:1,uz=axis?1:0;d.pivot=leafOn(-ux*w/2,-uz*w/2,ux,uz,w-.04,2.13,floor);
    C.cityUnitDoors={near:(x,z,r,y,o)=>{o.push(d);return o;},hang:()=>d.pivot,broke:q=>{q.open=q.forced=true;},reshut(){},all:()=>[d],count:()=>1};
  }else{
    d={wx:0,wz:0,inx:axis?1:0,inz:axis?0:1,w:2.2,maxAng:-1.66,maxAng2:1.66,leafH:2.4,leafT:.05,glazed:false,open:false,t:0,colIn:true,col:{},doorY:floor+1.5,sliding:false};
    const tx=-d.inz,tz=d.inx,lw=(2.2-.16)/2;
    d.pivot=leafOn(tx*lw,tz*lw,-tx,-tz,lw,2.4,floor+1.2);d.pivot2=leafOn(-tx*lw,-tz*lw,tx,tz,lw,2.4,floor+1.2);
    C.cityDoorsNear=()=>[d];C.cityDoorsGet=()=>[d];
  }
  const L=W.leaves(d),l=L[0],n={x:l.nx*way,z:l.nz*way},rest0=L.map(q=>q.pv.matrix.clone());
  // the ray meets the face, from the side he stands on
  const a=l.L*.7,o={x:l.x+l.ux*a-n.x*1.1,z:l.z+l.uz*a-n.z*1.1},r=W.ray(o.x,floor+1.4,o.z,n.x,0,n.z,2);
  assert(r&&r.d===d&&Math.abs(r.t-(1.1-l.t))<1e-6,"the face, not the middle of it");
  assert.equal(W.ray(o.x,floor+1.4,o.z,-n.x,0,-n.z,2),null);
  assert.equal(W.ray(o.x,floor+l.H+.3,o.z,n.x,0,n.z,2),null);
  const blow=kind=>W.hit(d,{x:r.x,y:floor+.9,z:r.z,bx:n.x,bz:n.z,kind,by:C.player});
  assert.equal(blow("fist"),"held");assert(Math.abs(d._doorWear-.28)<1e-9);
  assert(Math.sign(d.shakeA)===-way&&d.shakeT>0,"it goes the way of the blow");
  assert.equal(blow("boot"),"held");assert.equal(blow("boot"),"held");assert(!d._broken&&W.shut(d));
  assert.equal(blow("boot"),"gave");assert(d._broken&&!W.shut(d)&&d.open);assert.equal(blow("boot"),null,"nothing left to strike");
  assert.equal(told.length,4);
  const step=updaters.filter(u=>u.order>13&&u.order<14.5||u.order===34.42),tick=updaters.filter(u=>/loose|step/.test(u.fn.toString().slice(0,400)));
  const p=new T.Vector3(),u=new T.Vector3(),track=[];
  const bodies=d._broken.bodies.slice();assert.equal(bodies.length,L.length);
  for(let i=0;i<60*8;i++){
    C.now+=1000/60;C.feelDt=1/60;for(const q of updaters)if(q.loose||q.order===C._lbOrder)q.fn(1/60);C.looseBody.step(1/60);
    const b=bodies[0];if(i%6===0&&i<100)track.push([(i/60).toFixed(2),b.x.toFixed(2),b.y.toFixed(2),b.z.toFixed(2),"flat",(1-Math.abs(b.R[4])).toFixed(2),b.o.pins.map(q=>+q.on).join("")].join(" "));
    if(!bodies.some(b=>b.awake))break;
  }
  if(show)console.log(style,axis,way,"\n "+track.join("\n "));
  const b=bodies.find(q=>q.leaf.i===d._broken.leaf),out=(b.x-l.x)*n.x+(b.z-l.z)*n.z;
  assert(!b.awake,"it lies still");assert(Math.abs(b.R[4])<.12,"flat: "+b.R[4]);assert(Math.abs(b.y-floor)<.12,"on this floor: "+(b.y-floor));
  assert(out>.35&&out<3.2,"into the room it was struck into: "+out);assert(b.o.pins.every(q=>!q.on));
  if(style==="pair"){const q=bodies.find(x=>x!==b);assert(q.R[4]>.98&&q.o.pins.every(x=>x.on),"the other leaf stands on its hinges");const g=Math.hypot(q.x-q.leaf.x,q.z-q.leaf.z);assert(Math.abs(g-q.leaf.L/2)<.04,"and is still on them: "+g);}
  // where it lies is what is drawn
  b.leaf.pv.updateWorldMatrix(true,true);p.set(0,0,0).applyMatrix4(b.leaf.pv.children[0].matrixWorld);assert(p.distanceTo(new T.Vector3(b.x,b.y,b.z))<.03+(style==="unit"?1.1:0),"drawn where it lies");
  assert(W.state.get(W.key(d)).b,"and it is known");
  W.mend(d);assert(!d._broken&&!d.open&&W.shut(d)&&!W.state.size);
  L.forEach((q,i)=>{q.pv.updateMatrix();assert(q.pv.matrix.elements.every((v,j)=>Math.abs(v-rest0[i].elements[j])<1e-6||rest0[i].elements[j]===0&&Math.abs(v)<1e-6||j>=12),"hung as it was");});
}
console.log("PASS doors: struck, broken, lying, mended (2 walls, 2 ways, one leaf and two)");
