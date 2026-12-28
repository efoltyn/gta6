// Real player controls, aircraft rigs and updates on a clear synthetic runway.
// node tools/test-flight-camera.mjs [--frontier] [--phone] [--measure]
import { loadGame } from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const has = key => process.argv.includes('--' + key);
const G=loadGame({device:has('phone')?'phone':'desktop', frontier:has('frontier')});
const {CBZ:C, THREE:T} = G;
const log = (...s) => process.stdout.write(s.join(' ')+'\n');
const tick = C.updaters.find(u => u.order===12 && String(u.fn).includes('integrateV2')).fn;
const root = new T.Group();
const stick=null,roof=0,store=false;
C.city.arena={root, roads:[], lots:[], groundHeightAt:()=>0};
C.scene.add(root);
Object.assign(C, {vehicleRoot:()=>root, cityWaterAt:()=>false, floorAt:()=>0,
  surfaceTopAt:(x,z,top)=>top>=roof?roof:0, airports:[{x:0,z:0,yaw:Math.PI/2,runway:{len:3000}}],
  touchStickAxis:()=>stick, airspace:null, airBreak:null, cityInDogfight:()=>false,
  cityStorageHangarHit:()=>store, cityStorage:null});
C.game.mode='city';C.game.state='playing';
C.player ||= {pos:new T.Vector3()};
C.studio ||= {}; C.studio.root='src/'; C.loopHold=true;
const ids=['f35','b52','b2_spirit'];
const pending=C.milModels.load(ids);
for(let i=0;i<100&&!ids.every(id=>C.milModels.has(id));i++) await G.play(1);
await pending;
// Steady cruise over Port Dawn. Measure view-space motion separately from
// world motion. Mixed deltas reproduce a missed present and recovery.
C.camera.aspect=has('phone')?390/844:16/9;
C.camera.updateProjectionMatrix();
const rows=[];
for(const [type,speed] of [['b2_spirit',232],['f35',372],['b52',137],['narrowbody',121]]){
  C.player._aircraft=null; C.player.dead=false; C.keys={};
  C.cityMilitaryVehicles.length=0; C.colliders.length=0; C.markCollidersDirty();
  const rec=C.citySpawnMilitaryUnit(ids.includes(type)?type:null,0,0,0,ids.includes(type)?{y:0}:{civilAirframe:type,name:type,y:0});
  const c=C.cityAirborneStart(rec,{alt:1750,speed,heading:0,here:true});
  assert(c);
  for(const pattern of ['60','30','mixed']){
    const dts=pattern==='mixed'?[1/60,1/30,1/120,1/60,.055,1/90,1/60,1/40]:[1/Number(pattern)];
    c.pos.set(6060,1750,-2300); C.cam.pitch=.14;
    let prev=null,back=0,peak=0,bob=0,min=Infinity,max=-Infinity,pixels=0;
    const ndc=new T.Vector3();
    for(let i=0;i<330;i++){
      const dt=dts[i%dts.length];
      C.now=(C.now||0)+dt*1000;C.game.elapsed+=dt;C.wallDt=C.feelDt=dt;
      tick(dt);
      assert(C.player._aircraft===c && c.pos.distanceTo(C.player.pos)<1e-5);
      C.updateCamera(dt);
      const cam=C.camera;
      cam.updateMatrixWorld(true);
      const z=c.pos.z-cam.position.z;
      ndc.copy(c.pos).project(cam);
      if(i>=120){
        min=Math.min(z,min);max=Math.max(z,max);
        if(prev) {
          if(cam.position.z<prev.cz)back++;
          peak=Math.max(peak,Math.abs(z-prev.z));
          bob=Math.max(bob,Math.abs(ndc.y-prev.y));
        }
        prev={cz:cam.position.z,z,y:ndc.y};
      }
    }
    // The outer tips are aft of the origin. Checking the centre alone misses
    // an aircraft whose span overflows the sides throughout a steady cruise.
    if (type === 'b2_spirit' && has('phone') && !has('measure')) {
      c.group.updateWorldMatrix(true,false);
      const span = c.group.userData.aircraftDims?.span || 52.43;
      for (const side of [-1,1]) {
        const tip = new T.Vector3(side*span/2,0,-8).applyMatrix4(c.group.matrixWorld).project(C.camera);
        assert(Math.abs(tip.x)<.98 && Math.abs(tip.y)<.82, JSON.stringify({pattern,tip}));
      }
    }
    pixels=bob*(has('phone')?844:900)/2;
    rows.push({type,pattern,back,peak,min,max,pixels,speed:c.speed});
  }
  rec.group.removeFromParent();
}
log(JSON.stringify(rows));
if(!has('measure'))for(const r of rows){
  assert.equal(r.back,0,r.type);
  assert(r.peak<.08&&r.pixels<.5&&r.min>6,JSON.stringify(r));
}
