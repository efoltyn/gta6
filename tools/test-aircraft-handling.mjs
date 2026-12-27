// Real player controls, aircraft rigs and updates on a clear synthetic runway.
// node tools/test-aircraft-handling.mjs [--frontier] [--phone] [--measure]
import { loadGame } from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const has = key => process.argv.includes('--' + key);
const G=loadGame({device:has('phone')?'phone':'desktop', frontier:has('frontier')});
const {CBZ:C, THREE:T} = G;
const log = (...s) => process.stdout.write(s.join(' ')+'\n');
const tick = C.updaters.find(u => u.order===12 && String(u.fn).includes('integrateV2')).fn;
const root = new T.Group();
let stick=null,roof=0,store=false;
C.city.arena={root, roads:[], lots:[], groundHeightAt:()=>0};
C.scene.add(root);
Object.assign(C, {vehicleRoot:()=>root, cityWaterAt:()=>false, floorAt:()=>0,
  surfaceTopAt:(x,z,top)=>top>=roof?roof:0, airports:[{x:0,z:0,yaw:Math.PI/2,runway:{len:3000}}],
  touchStickAxis:()=>stick, airspace:null, airBreak:null, cityInDogfight:()=>false,
  cityStorageHangarHit:()=>store, cityStorage:null});
C.game.mode='city';C.game.state='playing';
C.player ||= {pos:new T.Vector3()};
C.studio ||= {}; C.studio.root='src/'; C.loopHold=true;
const ids=['ah64_apache','uh60_black_hawk','a400m','f35','b52','b2_spirit'];
const pending=C.milModels.load(ids);
for(let i=0;i<100&&!ids.every(id=>C.milModels.has(id));i++) await G.play(1);
await pending;
let previous;

const make = (type, start=null, full=false) => {
  C.player._aircraft=null; C.player.dead=false; stick=null; C.keys={};
  C.cityMilitaryVehicles.length=0; C.colliders.length=0; C.markCollidersDirty();
  if(previous) { previous.hold?.dispose(); previous.collider=null; previous.group.removeFromParent(); }
  const mil=ids.includes(type);
  let rec;
  if(['police','news','medical'].includes(type)){
    const group=C.airframes.build('heli',{variant:type});
    root.add(group);
    const off=group.userData.belly || 1.075;
    group.position.y=off+roof;
    rec={kind:'heli',group,pos:group.position,groundOffset:off,heading:0,civilian:true,owned:true,model:{name:type}};
  } else rec=C.citySpawnMilitaryUnit(mil ? type : null,0,0,0,mil?{y:roof}:{civilAirframe:type,name:type,y:roof});
  previous=rec;
  assert.ok(rec,'ready '+type);
  if(full) {
    const tank={kind:'tank',unitId:'m1_abrams',group:new T.Group()};
    root.add(tank.group); tank.pos=tank.group.position.set(0,1.55,4);
    assert.ok(rec.hold.latchVehicle(tank));
  }
  const c=start?C.cityAirborneStart(rec,{alt:500,heading:0,speed:0,here:true,...start}):C.citySpawnFlyableFromProp(rec);
  if(!c) throw Error('failed '+type);
  // boarded cold: the engines take a moment to start before she answers the lever
  if(!start) run(60,5);
  return c;
};
const run=(hz,s,keys={},axis=null)=>{C.keys=keys;stick=axis;for(let i=0;i<Math.round(hz*s);i++)tick(1/hz)};
const check=(cond,msg)=>{if(!has('measure'))assert.ok(cond,msg)};
const fmt=x=>x.toFixed(2);
const rows={};
for(const type of ['single','turboprop','bizjet','narrowbody','widebody','b52','b2_spirit','f35','a400m','loaded']){
  const spawn=start=>make(type==='loaded'?'a400m':type,start,type==='loaded');
  const rolls=[];
  let c;
  for(const hz of [24,30,60,120]){
    c=spawn();
    C.keys={' ':true,s:true};
    if(has('phone'))stick={x:0,y:-1};
    for(let i=0;i<hz*13 && c.pos.y<0.35;i++)tick(1/hz);
    rolls.push(c.pos.z);
    check(c.pos.y>=.35&&c.vy>0&&Math.abs(c.pos.x)<.01&&!c.lastTouchdown&&!c.destroyed,type+' takeoff');
  }
  c=spawn();run(60,1.75,{' ':true,d:true},has('phone')?{x:1,y:0}:null);
  check(c.onGround&&c.heading<-.1&&c.pos.x<0,type+' nosewheel turns right');
  const speed=type==='f35'?220:type==='b2_spirit'?232:90;
  c=spawn({speed});run(30,2);
  const gear=C.airframes.rig(c.group)?.state.gear;
  if(!ids.includes(type)&&type!=='loaded')check(c._afs.gear===0&&gear===0,type+' cruise gear');
  if(!ids.includes(type)&&type!=='loaded')check(C.cockpitFlightState(c,{}).gear===(type==='single'),type+' gear gauge');
  check(Math.abs(c.pos.y-500)<.01&&Math.abs(c.pos.z-2*speed)<.1,type+' stable trimmed cruise');
  if(ids.includes(type)){
    check(c.gearDown===false && !C.cockpitFlightState(c,{}).gear,type+' airborne start with gear up');
    c=spawn({speed:65,alt:118,pitch:-.11});
    run(60,1);
    check(c._gearCmd===1 && !c.gearDown,type+' starts lowering on approach');
    run(60,8.3);
    check(c.pos.y>8 && c.gearDown && C.cockpitFlightState(c,{}).gear,type+' wheels locked before touchdown');
    c=spawn({speed});run(30,2);
  }
  if(type==='b2_spirit'){
    const st=c.group.userData.rig.state;
    check(c.flightProfile==='spirit' && c.airClass==='airliner' && st.gearK<.01,'B-2 cruise gear and profile');
    run(60,1.2,{e:true});
    check(c.airspeed<speed-.75 && st.surfs.some(s=>s.split && s.o>.05),'split-flap yaw trades speed for drag');
  }
  const turn=[];
  for(const hz of [24,30,60,120]){
    c=spawn({speed:type==='f35'?220:90});
    run(hz,1.5,{d:true},has('phone')?{x:1,y:0}:null);
    turn.push(c.heading);
    if(type==='b2_spirit'||type==='a400m')check(Math.abs(c.group.userData.rig.state.lean.rotation.z)<.001,type+' canopy and camera bank together');
    check(c.heading<-.1&&c.roll>0&&c.pos.x<0,type+' right bank');
  }
  check(Math.max(...turn)-Math.min(...turn)<.003,type+' turn drift');
  check(Math.max(...rolls)-Math.min(...rolls)<3,type+' takeoff drift');
  check(rolls.every(x=>x<325),type+' fits the strip');
  rows[type]=rolls[2];
  c=spawn({speed:65,alt:1.6,pitch:-.05});
  run(30,16,{control:true});
  check(!c.destroyed && c.lastTouchdown?.sink>0 && c.onGround && c.airspeed===0, type+' approach and brake');
  log(type,c.airClass,c.flightProfile||'-','takeoff m',rolls.map(fmt),'turn rad',turn.map(fmt),'gear',gear??'mil','brake m',fmt(c.pos.z));
}
check(rows.single<rows.turboprop && rows.turboprop<rows.bizjet && rows.bizjet<rows.narrowbody && rows.narrowbody<rows.widebody, 'wing classes');
check(Math.abs(rows.b2_spirit-rows.narrowbody)>15 && rows.b2_spirit>rows.bizjet,'distinct flying wing');
check(rows.loaded>1.3*rows.a400m && rows.b52>rows.f35*1.8,'heavy and loaded runs');
for(const type of ['heli','vip','news','medical','police','uh60_black_hawk','ah64_apache']){
  const lift=[],fwd=[],land=[];
  for(const hz of [24,30,60,120]){
    let c=make(type);
    if(!ids.includes(type))check(!c.gun && !c.armed && !c.flares && !c.ammo && c.civilian, type+' unarmed');
    run(hz,2,{' ':true});lift.push(c.pos.y-c.groundOffset);
    run(hz,4,{w:true},has('phone')?{x:0,y:1}:null); fwd.push(c.speed);
    const gauges=C.cockpitFlightState(c,{});
    check(gauges.ias>65 && gauges.rotor>.94 && gauges.rotor<=1 && gauges.thr===.5, type+' instruments');
    c=make(type,{alt:35}); run(hz,5,{control:true});
    land.push(c.destroyed?'crash':c.slide?'slide':c.onGround?fmt(c.hp/c.maxHp):'air');
  }
  const reverse=make(type,{alt:100,speed:40});run(30,.5,{s:true});
  check(reverse.speed>30 && reverse.pitch>0,type+' flare resists instantaneous reversal');
  check(land.every(h=>h==='1.00'),type+' feathered descent');
  check(Math.max(...lift)-Math.min(...lift)<.2,type+' lift drift');
  log(type,'rise m',lift.map(fmt),'forward m/s',fwd.map(fmt),'touchdown hp',land);
}
roof=36;let c=make('vip');run(30,1);log('roof above street',fmt(c.pos.y-c.groundOffset));
check(Math.abs(c.pos.y-c.groundOffset-36)<.01,'VIP roof boarding');
c=make('uh60_black_hawk');run(30,1);
check(Math.abs(c.pos.y-c.groundOffset-36)<.01,'wheel origin on roof');
roof=0;store=true;c=make('vip',{alt:300});c.hot=true;run(30,1);log('still hot aloft',c.hot);
check(c.hot,'no airborne storage');
run(30,35,{control:true});check(!c.hot && c.onGround,'ownership after touchdown');store=false;
c=make('vip',{alt:250});
run(30,1.5,{}, {x:1,y:0});
check(c.heading<-.8&&Math.hypot(c.pos.x,c.pos.z)<.1,'touch pedal');
run(30,5,{}, {x:0,y:1});const h=c.heading;
run(30,1.5,{}, {x:.7,y:.7});
check(c.heading<h-.25 && c.roll>.12,'touch cyclic right');
c=make('vip',{alt:75}); c.windX=10;run(60,2);
const gauges=C.cockpitFlightState(c,{});
log('hover in crosswind',fmt(c.pos.x),'m, indicated',fmt(gauges.ias),'kt, over ground',fmt(gauges.gs),'kt');
check(Math.abs(c.pos.x-20)<.1 && gauges.ias<.1 && gauges.gs>19,'crosswind and true ground speed');
c=make('vip',{alt:35});c.hp=.15*c.maxHp;run(30,8,{' ':true});
check(c.autorotating && c.onGround && c.hp>0,'engine out flare');
c=make('a400m',{alt:200,speed:125},true);run(60,1);
const hold=c.sourceRec.hold;
check(c.load>.1,'latched payload');hold.release(hold._hold.vehicles[0].rec);run(60,.1);
check(c.load===0,'load release');
hold._hold.rampT=1;run(60,2);
log('cargo 125 m/s after release, ramp open',fmt(c.airspeed));
check(c.airspeed<124,'open ramp drag');
c=make('bizjet',{alt:450,speed:15,pitch:.6});run(30,1,{s:true});
log('full back stick in stall, vertical m/s',fmt(c.vy));
check(c.stalled&&c.vy<-4,'no engine hanging in stall');
c=make('bizjet',{alt:450,speed:100});c.hp=0; c.thr=1;run(30,.5,{' ':true});
check(c.airspeed<100 && c.vy<0,'no thrust after engine loss');
c=make('bizjet',{alt:2,speed:65});run(30,1);
check(Math.abs(c.pos.y-2)<.02,'ground effect cannot lift level aircraft');
c=make('uh60_black_hawk');const auto=C.airFlyTo({to:{x:170,z:220,y:0},low:70});
let t=0;
for(;t<60*30 && c._auto;t++)tick(1/30);
const miss=Math.hypot(c.pos.x-170,c.pos.z-220);
log('crewed helicopter',auto.phase(),'after',fmt(t/30),'s, miss',fmt(miss),'m');
check(auto.phase()==='landed'&&miss<4,'pilot reaches destination');
log(has('frontier')?'Frontier':'Gang City',has('phone')?'touch':'keyboard',has('measure')?'measured':'passed');
process.exit(0);
