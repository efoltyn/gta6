// Run the real chase camera over identical straight sections with steady and uneven presentation.
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const phone=process.argv.includes('--phone');
const {CBZ:C,THREE:T}=loadGame({device:phone?'phone':'desktop',frontier:phone});
const root=new T.Group();C.scene.add(root);
C.city.arena={root,roads:[],lots:[],groundHeightAt:()=>0};
Object.assign(C,{floorAt:()=>0,cityWaterAt:()=>false,ceilingOver:()=>Infinity,cityArmorRec:()=>null});
C.game.mode='city';C.game.state='playing';
const P=C.player, cam=C.camera;
cam.aspect=phone?390/844:16/9;cam.updateProjectionMatrix();
C.cam.pitch=.14;C.cam.yaw=Math.PI;C.colliders.length=0;C.markCollidersDirty();
P.driving=true; P.dead=false;
const car=P._vehicle={model:'pickup',pos:new T.Vector3(),heading:0,group:new T.Group()};
const rows=[];
for(const speed of [18,38,-9])for(const pattern of [[1/60],[1/30],[1/60,1/30,1/120,1/60,.055,1/90,1/60,1/40]]){
 P.speed=Math.abs(speed);car.v=car.vz=speed;car.vx=0;
 let last=0,max=0,sum=0;
 for(let i=0;i<310;i++){
  const dt=pattern[i%pattern.length];
  C.now=(C.now||0)+1000*dt;C.feelDt=C.wallDt=dt;C.game.elapsed+=dt;
  car.pos.z+=speed*dt;P.pos.copy(car.pos);
  C.updateCamera(dt);
  const gap=car.pos.z-cam.position.z;
  if(i>=150){max=Math.max(max,Math.abs(gap-last));sum+=gap;}
  last=gap;
 }
 rows.push({speed,hz:pattern.length===1?1/pattern[0]:'mixed',max:+max.toFixed(5),gap:+(sum/160).toFixed(3)});
}
process.stdout.write(JSON.stringify(rows)+'\n');
assert.ok(rows.every(r=>r.max<.003 && r.gap>3),'camera oscillated relative to truck');
