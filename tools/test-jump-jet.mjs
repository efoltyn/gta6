// Real player controls, aircraft rigs and updates on a clear synthetic runway.
// node tools/test-jump-jet.mjs [--frontier] [--phone]
import { loadGame } from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const has = key => process.argv.includes('--' + key);
const G=loadGame({device:has('phone')?'phone':'desktop', frontier:has('frontier')});
const {CBZ:C, THREE:T} = G;
const log = (...s) => process.stdout.write(s.join(' ')+'\n');
const tick = C.updaters.find(u => u.order===12 && String(u.fn).includes('integrateV2')).fn;
const root = new T.Group();
let stick=null,roof=0;
C.city.arena={root, roads:[], lots:[], groundHeightAt:()=>0};
C.scene.add(root);
Object.assign(C, {vehicleRoot:()=>root, cityWaterAt:()=>false, floorAt:()=>0,
  surfaceTopAt:(x,z,top)=>top>=roof?roof:0, airports:[{x:0,z:0,yaw:Math.PI/2,runway:{len:3000}}],
  touchStickAxis:()=>stick, airspace:null, airBreak:null, cityInDogfight:()=>false,
  cityStorageHangarHit:()=>false, cityStorage:null});
C.game.mode='city';C.game.state='playing';
C.player ||= {pos:new T.Vector3()};
C.studio ||= {}; C.studio.root='src/'; C.loopHold=true;
const ids=['f16','rafale','harrier','f15','f35'];
const pending=C.milModels.load(ids);
for(let i=0;i<100&&!ids.every(id=>C.milModels.has(id));i++) await G.play(1);
await pending;
let previous;

function make(type,start) {
  C.player._aircraft=null; C.player.dead=false; C.keys={};
  C.cityMilitaryVehicles.length=0; C.colliders.length=0; C.markCollidersDirty();
  if (previous) { previous.destroyed=true; previous.group.removeFromParent(); }
  const rec=previous=C.citySpawnMilitaryUnit(type,0,0,0,{y:roof});
  assert.ok(rec,'ready '+type);
  const c=start?C.cityAirborneStart(rec,{alt:500,heading:0,speed:180,here:true,...start}):C.citySpawnFlyableFromProp(rec);
  assert.ok(c && C.cityIsFighter(c));
  assert.equal(c.flightProfile,type==='f35'?'jet':type);
  assert.equal(C.cockpitSpec(c).id,'fighter');
  if(!start) run(60,5);      // boarded cold: the engine starts first
  return c;
}
function run(hz,s,keys={}) {
  C.keys=keys;
  stick=has('phone') ? {x:(keys.d?1:0)-(keys.a?1:0),y:(keys.w?1:0)-(keys.s?1:0)} : null;
  for(let i=0;i<Math.round(hz*s);i++) tick(1/hz);
}
const up={' ':true}, down={control:true};
for (const hz of [24,30,60,120]){
  roof=hz===30?36:0;
  const c=make("harrier");
  run(hz,3,up);
  const alt=c.pos.y;
  run(hz,3);
  const trim=c.pos.y;
  log(hz,"lift",alt-roof,"hover",trim-roof,"vy",c.vy,"z",c.pos.z);
  assert.ok(alt>roof+10 && Math.abs(c.vy)<.1 && Math.abs(c.pos.z)<.01 && !c.stalled && !c.onGround && c.vector===1);
  run(hz,.75,{d:true}); run(hz,2,{w:true}); run(hz,3);
  assert.ok(c.heading<-.4 && c.pos.x< -1 && c.speed<.2);
  assert.ok(C.cityToggleVector());
  run(hz,8,up);
  log("wing",c.airspeed,c.vector,"y",c.pos.y-roof);
  assert.ok(c.airspeed>75&&c.vector===0&&!c.stalled&&!c.destroyed);
  assert.ok(C.cityToggleVector());
  run(hz,15);
  log("capture",c.airspeed,c.vector,c.vy,c.pos.y-roof);
  assert.ok(c.airspeed<.3&&c.vector===1&&Math.abs(c.vy)<.2&&!c.stalled&&c.gearDown);
  run(hz,13,down);
  log("landed",c.pos.y,c.hp,c.lastTouchdown?.sink);
  assert.ok(Math.abs(c.pos.y-roof)<.01&&c.onGround&&!c.destroyed&&c.hp===c.maxHp&&c.lastTouchdown?.sink<2.2);
  roof=0;
}
for(const type of ids){
  let c=make(type,{speed:185});
  run(60,2);
  assert.ok(Math.abs(c.pos.z-370)<.08&&!c.gearDown&&!c.stalled);
  const state=c.group.userData.rig.state;
  if(type!=='f35'){
    assert.equal(c.ammo,4);
    C.cityFireMissile=()=>false; C.cityAircraftFireMissile();
    assert.ok(c.ammo===4&&state.stores.every(s=>s.visible));
    C.cityFireMissile=()=>true; C.cityAircraftFireMissile();
    assert.ok(c.ammo===3&&!state.stores[0].visible);
  }
  if(type==="harrier"){
    assert.equal(c.hover,false);
    C.cityToggleVector(); run(60,23);
    assert.ok(c.airspeed<1 && Math.abs(c.pos.y-500)<.3 && !c.stalled);
    c.hp=0;run(60,1.5);assert.ok(c.vy< -3 && !c.afterburner);
    continue;
  }
  run(60,2,up);
  assert.ok(c.afterburner>.99 && state.ab.visible && state.abK>.98);
  run(60,.25,down);
  assert.ok(!c.afterburner&&!state.ab.visible);
  run(60,.8,up);c.hp=0;run(60,.05,up);assert.ok(!state.ab.visible);
  c=make(type);run(60,2,up);
  assert.ok(c.onGround&&c.group.userData.rig.state.ab.visible);
  for (let i=0;i<8*60 && c.pos.y<1.5;i++)run(60,1/60,{...up,s:true});
  assert.ok(!c.onGround&&c.vy>0);
  log(type,"takeoff",c.pos.z.toFixed(1),"m");
}
for(const [W,H] of [[375,667],[390,844],[844,390],[1024,768],[667,375]]){
  const present={pwrUp:1,pwrDn:1,vector:1,fire:1,flare:1,dial:1,exit:1,view:1};
  const {rects}=C.touchLayout.flightDeck({W,H,safe:{top:0,left:0,bottom:0,right:0},present,avoid:[]});
  const b=rects.vector;
  assert.ok(b&&b.x>=0&&b.x+b.w<=W+.1&&b.y>=0&&b.y+b.h<=H+.1);
  for(const [name,o] of Object.entries(rects)) if(name!=='vector'){
    assert.ok(b.x+b.w<=o.x+.1||o.x+o.w<=b.x+.1||b.y+b.h<=o.y+.1||o.y+o.h<=b.y+.1,'overlaps '+name);
  }
}
log("passed");
