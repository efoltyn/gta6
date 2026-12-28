// Node-only regression for firing amid a busy scene, and an Apache tracking
// the same point long enough for a stale-aim timeout to trigger.
// node tools/test-air-muzzle.mjs [--frontier] [--phone]
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const arg=x=>process.argv.includes(x);
const game=loadGame({frontier:arg('--frontier'),device:arg('--phone')?'phone':'desktop'});
const {CBZ:C,THREE:T}=game;
const mounts={
  ah64_apache:['m230_30mm','agm114_hellfire','hydra70'],uh60_black_hawk:['gun'],
  mq9_reaper:['agm114_hellfire','gbu12'],a400m:['drop'],b52:['bomb','gbu31_jdam'],
  f35:['aim120c','gbu31_jdam','gun'],b2_spirit:['bomb']
};
C.studio||={};C.studio.root='src/';C.loopHold=true;C.game.mode='city';
const ids=Object.keys(mounts);
const pending=C.milModels.load(ids);
for(let k=0;k<180&&!ids.every(C.milModels.has);k++)await game.play(1);
await pending;
const scene=new T.Scene(),parent=new T.Group(),out=new T.Vector3();
scene.add(parent);
let sweeps=0;
const original=scene.updateMatrixWorld;
scene.updateMatrixWorld=function(force){sweeps++;original.call(this,force);};
let apache,points=0;
for(const [id,ws] of Object.entries(mounts)){
  const unit=C.milModels.build(id);
  const {rig,group:g}=unit;
  parent.add(g);
  if(id==='ah64_apache')apache=unit;
  for(const wid of ws){
    // Aim and sample between render frames. Both parent and aircraft have moved.
    parent.rotation.y+=.43;parent.position.set(4,10+points,9);
    g.position.set(16,2*points,20);g.rotation.set(.12,.9,-.23,'YXZ');
    const shot={wid,n:1};
    const actual=rig.muzzleWorld(out,shot).clone();
    original.call(scene,true);
    const full=rig.muzzleWorld(out,shot);
    assert(actual.distanceTo(full)<1e-6,id+' '+wid+' stale muzzle position');
    points++;
  }
}
const mountSweeps=sweeps;
const {group:g,rig}=apache;
parent.rotation.set(0,0,0);parent.position.set(0,0,0);
g.position.set(0,0,0);g.rotation.set(0,0,0);
const gun={wid:'m230_30mm'};
function track(on){
  for(let i=0;i<420;i++){
    if(on)assert(C.milAirAim(g,24,-5,52));
    assert(C.milAirDrive(g,{agl:0,speed:0},1/60));
  }
  return rig.aimError(gun);
}
const held=track(true),stowed=track(false);
// A fixed cost scene, independent of generated world size. Count full
// traversals separately so GC and device speed cannot affect the assertion.
for(let i=0;i<20000;i++)scene.add(new T.Object3D());
const point=()=>C.milAirPoint(g,'gun',0,out);
for(let k=0;k<10;k++)assert(point());
sweeps=0;
const elapsed=[];
for(let k=0;k<120;k++){
  const start=performance.now();
  g.position.z+=.1;
  C.milAirAim(g,24,-5,52);
  point();
  elapsed.push(performance.now()-start);
}
elapsed.sort((a,b)=>a-b);
process.stdout.write(JSON.stringify({points,mountSweeps,held,stowed,sweeps,queries:elapsed.length,
  medianMs:elapsed[60],p95Ms:elapsed[114]})+'\n');
assert.equal(mountSweeps,0,'sampling a mount should leave unrelated scenery alone');
assert.equal(sweeps,0,'aiming and firing should leave unrelated scenery alone');
assert(held<1e-5,'steady aim should keep the chin gun on target');
assert(stowed>.1,'the gun should stow after aim is released');
