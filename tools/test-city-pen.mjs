// Traverse the real barrier collider with the actual NPC motor and the crowd at
// its own 15 Hz cadence. No world, renderer, browser or animation stubs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadGame} from './lib/city-node.mjs';
const read=fs.readFileSync;
fs.readFileSync=function(path,...args){
  const src=read.call(this,path,...args);
  if (String(path).endsWith('/city/mob.js')) return src.replace('function simStep(dt) {','CBZ.testCrowd=simStep; function simStep(dt) {');
  if (String(path).endsWith('/city/peds.js')) return src.replace('function move(ped, dt, animate, lod, d2) {','CBZ.testMove=move; function move(ped, dt, animate, lod, d2) {');
  return src;
};
const {CBZ:C,print,errors}=loadGame({frontier:true});
fs.readFileSync=read;

C.game.mode='city'; C.cityNav=C.pedNav=null; C.game.state='playing'; C.floorAt=()=>0; C.player.pos.set(0,0,2);
C.govComplexes=[{id:'execmansion',def:{keepOut:true},rect:{minX:-80,maxX:80,minZ:-80,maxZ:0},gate:{x:0,z:0}}];
const P=C.perimeter,M=C.mob,pen=P.openPen('execmansion','protest');
const end=pen.half+4.6;
const jump=P.clampOut(end-.01,1.21,{}).z-P.clampOut(end+.01,1.21,{}).z;
const id=M.form({at:pen.at,face:pen.face,size:350,seed:22,side:'opposition',kind:'protest',hold:true,quiet:true,violent:0,anger:.95});
const step=()=>{C.crowds._step(1/15);C.testCrowd(1/15)};
const ped=C.cityMakePed(0,7.55,C.seedStream('p'),{gender:'m',rigSeed:8});
assert(M.stepIn(id,ped));
ped.armed=false;ped.ammo=0;ped.weapon=null;ped.baseSpeed=2; ped.state='fight';ped.rage=C.player;ped.group.rotation.y=Math.PI;ped.pos.y=0;
const collider={minX:-1.2,maxX:1.2,minZ:6.19,maxZ:6.81,y0:0,y1:1.1,pushProp:true}; C.colliderAdd(collider);
let peak=0, vaults=0, minZ=Infinity, maxY=0;
for(const fps of [30,60,120]) for(let frame=0;frame<fps;frame++) {
  const dt=1/fps;
  const old=ped.pos.clone(), was=!!ped._traversal;
  C.now+=dt*1000;
  ped.moveOrder={x:0,z:2,speed:4,stop:.4,t:C.now};ped.target.set(0,0,2);ped._traverseProbeT=0;
  C.testMove(ped,dt,false,1,36);
  if(!was&&ped._traversal)vaults++;
  if((frame+1)%(fps/15)===0) step();
  peak=Math.max(peak,old.distanceTo(ped.pos));minZ=Math.min(minZ,ped.pos.z);maxY=Math.max(maxY,ped.pos.y);
}
print({jump,peak,vaults,minZ,maxY});
{
  assert(jump<.1);assert(peak<.18);assert.equal(vaults,0);assert(minZ>=7.39);assert(maxY<.4);assert.deepEqual(errors,[]);
}
// A squad comes up along the fence, outside the racks, and belongs inside them: every one of them walks in through the
// opening beside the fence, and out again, and nobody through a rack. (They stood outside it for good.)
{
  const inRack=(x,z)=>pen.barricades.some(b=>{ const s=Math.abs(Math.sin(b.yaw))>.5; return Math.abs(x-b.x)<(s?b.len/2:.05)+.3 && Math.abs(z-b.z)<(s?.05:b.len/2)+.3; });
  let slowest=0;
  for(const side of [-1,1]) for(const v of [.6,2,3.4,5]) for(const tv of [1.5,2.8,4.5]) for(const tu of [-7,0,7]) for(const out of [false,true]) {
    const A={x:side*(pen.half+(out?12:40)),z:v},B={x:tu,z:tv},p=out?{...B}:{...A},t=out?A:B; let n=0;
    for(;n<600&&Math.hypot(t.x-p.x,t.z-p.z)>.15;n++){ const w=P.sideWay(p.x,p.z,t.x,t.z)||t,d=Math.hypot(w.x-p.x,w.z-p.z)||1,k=Math.min(.13,d); p.x+=(w.x-p.x)/d*k; p.z+=(w.z-p.z)/d*k; assert(!inRack(p.x,p.z),`through a rack at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); }
    assert(n<600,`never got from ${side*pen.half|0},${v} to ${tu},${tv}${out?' (out)':''}: stands at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); slowest=Math.max(slowest,n);
  }
  print({waysIn:144,slowest});
}
// Tip only the middle racks. Nobody can use still-standing sections.
P.bindRacks(pen.id,pen.barricades);
P.yieldPen(pen.id,2);
assert.equal(P.clampOut(0,3,{}).z,7.4);
for(const rack of pen.barricades) if(Math.abs(rack.x)<5)rack.flat=true;
assert.equal(P.clampOut(0,3,{}).z,5.4);
assert.equal(P.clampOut(10,3,{}).z,7.4);
P.yieldPen(pen.id,0);
ped.pos.z=7.25;ped._mv.vz=-1;ped._mv.vx=1;
M.holdAtBoundary(ped);
assert.equal(ped.pos.z,7.4);assert.equal(ped._mv.vz,0);assert.equal(ped._mv.vx,1);
M.promoteStormers(id,1,{x:500,z:500,r:1});
P.breachPen(pen.id); C.colliderRemove(collider);
assert(!M.boundary(ped));
assert(!P.clampOut(0,3,{}).moved);
for(let i=0;i<80&&ped.pos.z>6;i++){
  ped.moveOrder={x:0,z:2,speed:4,stop:.4,t:C.now};ped.target.set(0,0,2);ped._traverseProbeT=0;
  C.testMove(ped,1/60,false,1,36);
}
assert(ped.pos.z<6.1,'crossing after a breach');
print('Live motor crosses after breach');
