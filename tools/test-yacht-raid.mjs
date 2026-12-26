// Script a moving yacht, actual deck/crew, handset, marine patrol and combat.
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const has=s=>process.argv.includes('--'+s),phone=!has('desktop'),frontier=has('frontier');
let seed=471;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const G=loadGame({frontier,device:phone?'phone':'desktop',search:'seed=90210'});
const {CBZ:C,THREE:T,print}=G;
const g=C.game,P=C.player,dt=1/(phone?30:60);
Object.assign(g,{mode:'city',state:'playing',cash:1200,cityHolstered:true,cityInv:{}});
const root=new T.Group();C.scene.add(root);
C.city.arena={root,minX:-5000,maxX:5000,minZ:-5000,maxZ:5000,xLines:[],zLines:[],lots:[],shopLots:[],roads:[],groundHeightAt:()=>0};
C.cityWorldEnsure();
Object.assign(C,{vehicleRoot:()=>root,cityWaterAt:()=>true,citySeaHeightAt:()=>0,citySeaBedDepth:()=>20,floorAt:()=>0,builtTopAt:()=>-Infinity,cityMenuOpen:false,touchMode:phone});
const key=['yacht46','yacht88','yacht156'].find(has)||'yacht';
const r=C.marineHulls.get(key),model=C.cityEcon.carByName(r.model);
const b=C.cityMakeCar(20,120,.42,false,model,0,null);
C.cityWakeCar(b);b.owned=true;b._boatKey=key;b._hullSpec=r.spec;
P.pos.copy(b.pos);P.driving=b.player=true;P._vehicle=b;P.dead=false;
P.hp=100;g.invuln=0;
C.camera.position.copy(b.pos);C.camera.position.y+=8;
const up=(order,mark='')=>C.updaters.find(u=>Math.abs(u.order-order)<.001&&String(u.fn).includes(mark))?.fn;
const raid=up(34.62,'crewTick'),N=C.yachtRaids;
const ticks=[up(9.4,'deckScanT'),up(9.4,'tickRamp'),up(9.5,'activeMode'),up(12.76),up(33.8,'syncAttached'),raid,up(35.5,'GD.clock'),up(36,'poseList'),up(38.5,'hullSeakeep'),up(38.8,'nMarine'),up(38.86),up(91,'stepSession')].filter(Boolean);
assert(N&&raid);
print({ticks:ticks.length,player:!!C.playerChar,rig:!!b._deckRig});
const line=s=>C.always.find(t=>String(t.fn).includes(s))?.fn;
const state=line('RINGING'),render=line('wasRinging');
const guest=()=>{
 const a=C.cityPostNpc(b.pos.x,b.pos.z,{kind:'civilian',job:'deckhand',name:'Deckhand',allowVisibleSpawn:true,wealth:.7,armed:false});
 const rooms=new T.Group();b.group.add(rooms);
 const s=r.deck.decks.filter(d=>d.top<1&&d.d>.4).sort((a,b)=>a.z-b.z)[0];
 C.npcLife.attach(a,rooms,{x:-s.w*.34,y:s.top,z:s.z,pose:'stand'});
 a.armed=false;a._seaShip=b;
 return a;
};
const guest1=(has('crew')||has('interrupted')||has('hostage'))&&guest();
if(has('hostage'))guest1.surrender=true;
const phases=[],ms=[];
let sent=false,interrupted=false,rx=false,active,call=false,reported=false,seized=false,across=false,held=false;
let guns=false,turned=0,broken=false,retreat=false,returning=false,shots=0, maxCrew=0, maxBoats=0, peak=0;
for(let n=0;n<(has('hostage')?85:has('call')||has('crew')||has('resist')?100:180)/dt;n++){
 const t=n*dt;
 g.elapsed+=dt;C.now+=dt*1000;
 if(P.driving){
  if(turned&&t-turned<1.1)b.heading+=dt*.37;
  b.v=has("fast")?r.spec.topMs:5;b.vx=Math.sin(b.heading)*b.v;b.vz=Math.cos(b.heading)*b.v;
  b.pos.x+=b.vx*dt;b.pos.z+=b.vz*dt;b.group.position.copy(b.pos);b.group.rotation.y=b.heading;
  P.pos.copy(b.pos);C.camera.position.copy(P.pos);C.camera.position.y+=7;
 }
 const start=performance.now();
 for(const tick of ticks){
  const t0=performance.now();
  tick(dt);
  if(has("perf")&&performance.now()-t0>9)print("long",t,ticks.indexOf(tick),performance.now()-t0);
 }
 ms.push(performance.now()-start);
 const q=N.current();
 if(!q){if(active)break;continue;}
 active=q;
 maxCrew=Math.max(maxCrew,q.members.length);maxBoats=Math.max(maxBoats,q.boats.length);
 if(has('turn')&&!turned&&q.boats[0]?._across){turned=t;}
 if(turned&&!q.boats[0]._across&&!q.count)broken=true;
 if(q.count&&P.driving&&has('join')){
  C.boatStandUp(b);assert(!P.driving);
  C.cityGiveWeapon("Pistol");g.cityHolstered=true;
  const man=q.members.find(a=>a._pirAboard&&a._pirDeck&&!a.dead);
  assert(man && C.cityOwnsGun()&&!C.cityHasGun());
  P.pos.copy(man.pos);P.pos.z+=.6;
  const cand={kind:"ped",layers:["ped:civ","ped"],t:man,d:.6};
  const L=C.interactions.listOf(cand),join=L.find(r=>r.opt.id==="pir-signon");
  assert(join,"Missing sign-on at the rail: "+L.map(r=>r.label));
  C.interactions.fireOn(cand,join.opt);
  assert(C.factions.isMember("pirates")&&q.joined&&q.state==="leave");
  assert(!C.pirateEmergency());
 }
 if(q.count&&P.driving&&has('resist')){
  C.boatStandUp(b);assert(!P.driving);
  C.cityGiveWeapon("Pistol");g.cityHolstered=false;assert(C.cityHasGun());
 }
 if(q.hailed&&q.members.some(a=>a._weaponProp?.visible&&a.weapon==='AK-47'))guns=true;
 if(q.state==="leave"){
  returning||=q.members.some(a=>a._back);
  retreat||=q.members.every(a=>a.dead||a._npcAttached);
 }
 shots=Math.max(shots,q.members.reduce((n,a)=>n+(a._pirPilot?0:90-a.ammo),0));
 peak=Math.max(peak,C.marinePolice.status()?.boats?.length||0);
 if(has('hostage')&&q.hold){
  const pos=guest1.group.getWorldPosition(new T.Vector3());
  assert(pos.distanceTo(b.pos)<r.spec.loa*.65,"Hostage on board "+pos.toArray());
  assert.equal(guest1.restraint?.by,q.id);
  if(t>64)q.guard.ko=100;
 }
 // The normal game loop processes tailoring jobs between frames.
 const pending=C.cityPeds.find(a=>a._tailorJ&&!a._tailorJ.done);
 if(pending)pending._tailorJ.finish();
 if(q.state!==phases.at(-1)){
  phases.push(q.state);print(+t.toFixed(2),q.state,q.boats.length,q.members.length,q.count,q.aboard.length,!!b._deckRig,P.driving,q.visible);
 }
 if(has('debug')&&n%Math.round(4/dt)===0)print(t,q.boats.map(o=>[Math.round(o.pos.distanceTo(b.pos)),o.v.toFixed(1),o._matched?.toFixed(1)]),q.members.map(a=>[a._way,a._cross?.toFixed(1),a.hp,a._pirDeck,a._spawnHidden].join('/')),C.marinePolice.status()?.hits);
 if(q.caller&&has('interrupted')){guest1.ko=100;interrupted=true;}
 if(q.visible&&!call&&(has('call')||has('hangup'))){
  assert(!C.pirateCallPolice(),'No call without the phone');
  assert(C.phoneOpen());state(.1);render(.1);
  const tap=word=>{
   const h=C._phoneHits().find(h=>h.word===word);
   assert(h,word);assert(C._phoneTap(h.x+h.w/2,h.y+h.h/2));
  };
  assert.equal(C._phoneState().app,'home');
  assert(!C._phoneHits().some(h=>h.word==='Call police'||h.word==='Call Police'));
  tap('Calls');assert.equal(C._phoneState().app,'calls');assert(!C.pirateEmergency().calling);
  tap('Call Police');assert(C.pirateEmergency().calling);
  call=t;
  if(has('hangup')){tap('Hang up');assert(!C.pirateEmergency().calling);}
  C.phoneClose();
 }
 if(q.reported&&!reported){print('reported',t,q.reported===P?'player':'crew');reported=true;}
 const police=C.marinePolice.status();
 if(police){assert(q.reported);sent=true;rx||=police.hits>0;}
 across||=!!q.count;held||=!!q.grabbed;seized||=!!q.hold;
}
ms.sort((a,b)=>a-b);
print({key,phone,frontier,phases,guns,shots,hp:P.hp,turned,broken,retreat,returning,maxCrew,maxBoats,peak,call,reported,sent,rx,interrupted,seized,across,held,p95:ms[Math.floor(.95*ms.length)],max:ms.at(-1),cash:g.cash});
assert(active);assert(guns);assert(phases.includes('approach'));
if(has('call')||has('crew')){assert(reported&&sent);assert(rx);}
else {assert(!reported&&!sent);assert(across);}
if(has('interrupted'))assert(interrupted);
if(has('hostage')){assert(seized);assert(!guest1.restraint);}
if(has('turn'))assert(turned&&broken);
if(has('resist'))assert(shots>0&&(P.hp<100||P.dead));
if(has('join')){assert(C.factions.isMember('pirates'));assert(returning&&retreat);assert.equal(g.cash,1200);
 const broker={name:"Lou",kind:"civilian",hp:100,_marinaRole:"broker",job:"yacht broker",pos:P.pos.clone()};
 const cand={kind:"ped",layers:["ped:civ","ped"],t:broker,d:.5};
 const rows=C.interactions.listOf(cand);
 const get=o=>o.id==="ped-leave-crew"?o:o.next?.().map(get).find(Boolean);
 const quit=rows.map(r=>get(r.opt)).find(Boolean);
 assert(quit,"No way out at the broker");
 if(rows.some(r=>r.opt===quit))C.interactions.fireOn(cand,quit);else quit.fn();
 assert(!C.factions.isMember("pirates"));
}
if(has('solo')){assert(held&&g.cash===912);assert(returning&&retreat);}
assert.equal(maxBoats,r.spec.loa>=80?4:3);
assert.equal(maxCrew,maxBoats*3);
C.cityPiracyReset();assert(!N.current());assert(!C.marinePolice.status());
