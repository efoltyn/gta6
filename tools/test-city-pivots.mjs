// Measure the final articulated legs, including late hold/strike writers.
import assert from 'node:assert/strict';
import {loadVerbsVM} from './lib/verbs-vm.mjs';
const sim=loadVerbsVM({mode:'city'}), {CBZ:C,THREE:T}=sim;
const point=(o)=>new T.Vector3().setFromMatrixPosition(o.matrixWorld);
const results=[];
function test(hz,rate,speed,kind='circle') {
  sim.clearActors();sim.world();
  const a=sim.actor({x:0,z:0}),ch=a.char, V=C.verbs;
  const grip=kind==='grip', b=grip&&sim.actor({x:0,z:0.74,yaw:Math.PI});
  if(grip)V.grab(a,b,{struggle:0});
  const last=new Map();
  let maxGap=0, peak=0, cross=0, spread=0, crossed=0, knee=0, hip=0, maxSpeed=0,steps=0;
  const dt=1/hz;
  for(let j=0;j<3*hz;j++){
    if(grip){V.punchHold(a,()=>{});sim.frame(dt);}
    else {
      const yaw=kind==='eight' ? Math.sin(j*dt*4)*rate/4 :
        kind==='reverse' ? Math.PI*Math.max(0,Math.min(1,(j*dt-1)*5)) : j*dt*rate;
      const p=ch.group.position;
      p.x+=Math.sin(yaw)*speed*dt;
      p.z+=Math.cos(yaw)*speed*dt;
      if(kind==='snap'&&j>hz*.75&&j%Math.round(hz*.23)===0) p.x+=1.25;
      ch.group.rotation.y=yaw;
      C.now+=dt*1000; C.animChar(ch,speed,dt);
    }
    for(const rig of grip?[ch,b.char]:[ch]) {
      rig.group.updateMatrixWorld(true);
      const f=[rig.parts.ll,rig.parts.rl], roots=f.map(o=>o.position.clone());
      const local=f.map(o=>rig.group.worldToLocal(point(o.userData.foot)));
      if(j>hz/2) {
        const separation=(local[0].x-local[1].x)*Math.sign(roots[0].x-roots[1].x);
        cross=Math.min(cross,separation); if(separation<0)crossed++;
        spread=Math.max(spread,Math.abs(separation));
        maxSpeed=Math.max(maxSpeed,rig._gv?.v||0);
        steps++;
      }
      for(let i=0;i<2;i++) {
        const leg=f[i], prev=last.get(leg);
        if(prev&&j>hz/2) {
          peak=Math.max(peak,local[i].distanceTo(prev.p));
          knee=Math.max(knee,leg.quaternion.angleTo(prev.q));
          hip=Math.max(hip,roots[i].distanceTo(prev.r)*rig.model.scale.y);
        }
        last.set(leg,{p:local[i],q:leg.quaternion.clone(),r:roots[i]});
      }
      const old=rig._legRootsMoved;
      C.charLegRoots(rig);
      for(let i=0;i<2;i++){
        maxGap=Math.max(maxGap,roots[i].distanceTo(f[i].position)*rig.model.scale.y);
        f[i].position.copy(roots[i]);
      }
      rig._legRootsMoved=old;
    }
  }
  const metric={hz,kind,speed,rate,hip,maxGap,peak,knee,cross,spread,crossed:crossed/steps,maxSpeed};
  for(const k in metric) if(typeof metric[k]==='number') metric[k]=+metric[k].toFixed(4);
  return metric;
}
for(const hz of [60,30,120]){
  for(const [rate,speed,kind] of [[0,0,'grip'],[7,0],[4,2.4],[5,6.7],[8,8],[0,3,'snap'],[0,6.7],[8,6.7,'eight'],[0,6.7,'reverse']])results.push(test(hz,rate,speed,kind));
}
console.table(results);
for(const r of results) assert(Number.isFinite(r.hip+r.maxGap+r.peak+r.knee+r.cross+r.spread));
for (const r of results) {
  assert.ok(r.maxGap < 0.003, 'separated thigh root ' + JSON.stringify(r));
  assert.ok(r.crossed <= 0.02 && r.spread < 0.54, 'crossed legs or wide splits ' + JSON.stringify(r));
  assert.ok(r.maxSpeed <= r.speed + 1, 'root correction became a sprint ' + JSON.stringify(r));
  assert.ok(r.peak * r.hz < 20, 'ankle snapped ' + JSON.stringify(r));
}
