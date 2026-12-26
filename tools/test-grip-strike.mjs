import assert from 'node:assert/strict';
import {loadVerbsVM} from './lib/verbs-vm.mjs';
const v=loadVerbsVM({mode:'city'}), V=v.CBZ.verbs;
for(const hz of [24,30,60,120]) {
  v.clearActors();v.world();
  const a=v.actor({x:0,z:0}), b=v.actor({x:0,z:0.75,yaw:Math.PI});
  const s=V.grab(a,b,{struggle:0});
  assert(s);
  const tick=()=>v.frame(1/hz);
  for(let i=0;i<3*hz && s.phase!=='hold';i++) tick();
  assert.equal(s.phase,'hold');
  b.restraint={state:"cuffed"};
  assert.equal(V.punchHold(a),false);
  b.restraint={state:"grappled",by:"player"};
  let landed=0,k=0,maxGap=0,maxRetreat=0,recoil=0;
  const base=s.pA[1].clone();
  const start=()=>V.punchHold(a,(t,pt)=>{assert.equal(t,b);landed++; k=s.gripHit.t;});
  assert(start());
  for(let i=0;i<Math.ceil(0.65*hz);i++) {
    tick();
    if(!s.gripHit)continue;
    assert(!start());
    maxGap=Math.max(maxGap,s.resA[0]);
    maxRetreat=Math.max(maxRetreat,base.z-s.pA[1].z);
    recoil=Math.max(recoil,s.gripHit.recoil);
  }
  console.log({hz,landed,k,maxGap,maxRetreat,recoil});
  assert.equal(landed,1);
  assert(k>=.215 && k<.216+1/hz);
  assert(maxGap<.09 && maxRetreat>.12 && recoil>.8);
  assert.equal(V.holding(a),b);
  assert(start());s.cancel();for(let i=0;i<hz;i++)tick();
  assert.equal(landed,1);
}
assert.deepEqual(v.errors,[]);
