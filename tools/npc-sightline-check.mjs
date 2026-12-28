// Exercise the actual city's draw, tracking and fire-time pose sequence.
// Run with node tools/npc-sightline-check.mjs [--city] [--bench].
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';
// Keep gait phase and the small variation in each build reproducible.
let seed=42817;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const { CBZ:C, THREE:T, print, errors } = loadGame({ frontier:!process.argv.includes('--city'), device:'phone' });
C.game.mode='city';
const H = C.gunHold, misses = [];
const near = (a,b,t,message) => {
  if (!Number.isFinite(a) || Math.abs(a-b)>t) misses.push(message+' (got '+a+', wanted '+b+')');
};
const now = () => { C.now=(C.now || 0)+1000/60; H.readyDecay(1/60); };
const forward = gun => new T.Vector3(0,0,-1).applyQuaternion(gun.getWorldQuaternion(new T.Quaternion()));
for(const [wardrobe,weapon] of [['detail','Pistol'],['police','SMG'],['soldier','Rifle'],['street','AK-47']]){
  const fit=C.cityOutfitCatalog()[wardrobe];
  const ch=C.human.build({...fit.colors,age:35,gender:'m',skin:0xb17750,hair:0x221911,bodySeed:65},1);
  C.human.dress(ch,fit);
  const actor={char:ch,group:ch.group,pos:ch.group.position,weapon,armed:true};
  C.gunDiscipline.trigger(actor,'fired',3);
  const prop=C.syncActorWeapon(actor); assert(prop);
  const poses=[];
  for (const pitch of [-.25,.212,0]) {
    let repeat=0;
    for (let frame=0;frame<45;frame++) {
      now();
      C.animChar(ch,0,1/60);
      // Combat can update after the base weapon pose, and reassert at shot time.
      H.ready(ch,prop,true);
      H.pitchNpc(ch,prop,pitch);
      const a=ch.neck.rotation.x;
      H.pitchNpc(ch,prop,pitch);
      repeat=Math.max(repeat,Math.abs(a-ch.neck.rotation.x));
    }
    // computeArmC subtracts body lean from the requested world pitch.
    const elevation=Math.asin(forward(prop).y)+ch.body.rotation.x;
    poses.push([pitch,ch._weldL,elevation].map(n=>+n.toFixed(4)));
    near(ch._weldL,-H.HEAD_UP*pitch,.004,weapon+' eye pitch');
    near(elevation,-pitch,.019,weapon+' bore elevation');
    near(repeat,0,.00001,weapon+' repeated at same time');
  }
  // Once the shooter lowers the gun, the old head tilt must clear,
  // including a pistol which never rolled the shoulders toward a stock.
  for (let frame=0;frame<20;frame++) { now(); H.pitchNpc(ch,prop,-.25); }
  for (let frame=0;frame<60;frame++) now();
  near(ch._weldU,0,.001,weapon+' stopped tracking');
  print(weapon,'[pitch, head, bore]',poses);
  if (process.argv.includes('--bench')) {
    const timings=[];
    let writes=0;
    const handPose=ch.setHandPose;
    ch.setHandPose=function(...args) { writes++;return handPose.apply(this,args); };
    for(let trial=0;trial<10;trial++){
      writes=0;
      const start=performance.now();
      for(let frame=0;frame<2000;frame++) {
        C.now+=1000/60;
        H.pitchNpc(ch,prop,frame%2?-.25:.212);
      }
      if(trial) timings.push(performance.now()-start);
    }
    timings.sort((a,b)=>a-b);
    near(writes/2000,2,0,weapon+' cached hand pose calls');
    print(weapon,'hand poses per track',writes/2000,'median us/track',+(timings[4]/2).toFixed(2));
  }
}
assert.deepEqual(errors,[]);
assert.deepEqual(misses,[]);
