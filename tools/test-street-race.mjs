// Play both sides of a window conversation, then let the real traffic and
// player integrators decide the sprint on a straight, level, empty avenue.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"), phone=!process.argv.includes("--desktop");
let seed=15;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const G=loadGame({frontier,device:phone?"phone":"desktop",search:"seed=90210"});
const {CBZ:C,THREE:T,print}=G, P=C.player, g=C.game, I=C.interactions, R=C.streetRace;
const root=new T.Group();
const road={x:0,z:0,w:20,len:700,name:"Market St",vertical:true,grid:true,lanesPerDir:2,laneW:4};
C.scene.add(root);
C.city.arena={root,lots:[],roads:[road],shopLots:[],intersections:[],zLines:[0],xLines:[0],minX:-40,maxX:40,minZ:-350,maxZ:350,ROAD:20,nearestIntersection:()=>null,groundHeightAt:()=>0};
Object.assign(C,{cityWaterAt:()=>false,groundAt:()=>0,floorAt:()=>0,builtTopAt:()=>-Infinity,cityMenuOpen:false,touchMode:phone});
Object.assign(g,{mode:"city",state:"playing",wanted:0,elapsed:3,cityInv:{},cityGarage:[],cityHolstered:true});
Object.assign(P,{driving:false,dead:false,hp:100});
C.cityWorldEnsure();g.cash=3500;P.pos.set(-2,0,-100);
C.camera.position.set(-2,3.5,-108);C.camera.lookAt(-2,1,-100);C.camera.updateMatrixWorld();
C.city.playerActor={isPlayer:true,pos:P.pos};
// what the race display is told
const shown={race:null,words:[],last:null,home:null};
C.raceHud={start:o=>Object.assign(shown,{race:o,words:[],last:null,home:null}),update:u=>{shown.last={time:u.time,left:u.left,place:u.place,ahead:u.ahead,behind:u.behind,me:{...u.racers.me},them:{...u.racers.them}};},
  say:t=>shown.words.push(t),lights(){},finish:f=>{shown.home=f;},stop(){shown.race=null;},on:()=>shown.race?shown.race.id:false,face:()=>null};
const pink=process.argv.includes("--pink");
const me=C.citySpawnOwnedCar(-2,-100,pink && phone ? "Bison Apex" : "Voltra Ion");
const r=C.cityMakeCar(-6,-100,0,true,C.cityEcon.carByName(pink && phone ? "Voltra Ion" : "Bison Apex"),.7);
for(const c of [me,r]) {
  C.cityWakeCar(c);Object.assign(c,{v:0,baseV:13,road,dirSign:1,lane:c.pos.x});
}
assert(C.cityEnterVehicle(me,{instant:true}));
const dt=phone?1/30:1/60;
function updater(order,mark) {
  return [...C.updaters,...C.always].find(u=>u.order===order&&String(u.fn).includes(mark)).fn;
}
const tick=updater(37.8,"look(car)"),detect=updater(39,"holdPinTap = false");
const throttle=updater(11,"carDynamics"),ai=updater(37,"activeCars"),glass=updater(38.43,"");
function step(drive=false) {
  C.now+=dt*1000;g.elapsed+=dt;
  if(drive){throttle(dt);ai(dt);}
  tick(dt);glass(dt);
}
function approach(honk=true) {
  C.keys.h=false;step();
  C.keys.h=honk;
  for(let i=0;i<2/dt && !R.offer();i++) step();
  C.keys.h=false;
  const s=R.offer();
  assert(s,"no offer at the driver window");
  assert.equal(s.ped,r.npcDriver);
  assert(s.price.cash>0);
  assert.equal(C.streetStakes.quote(me,r,s.ped).cash,s.price.cash);
  return s;
}
function options() {
  I.refresh();detect(.18);
  assert.equal(I.current()?.kind,"street-challenge");
  const rows=I.rowsFor(), words=C.dockWords.find(f=>f.seated && f()?.set[0]?.id?.startsWith("sprint-"))();
  assert.deepEqual(rows.map(t=>t.label),words.set.map(t=>t.label));
  return Object.fromEntries(words.set.map((w,i)=>[w.id.split("-").at(-1),phone?w.fn:()=>I.fireOn(I.currentCand(),R.offer().rows[i].opt)]));
}
const before=g.cash;
g.wanted=1;C.keys.h=true;step();assert(!R.state());
g.wanted=0;R.reset();
const saved=Math.random;Math.random=()=>.12;
const s=approach(false);
Math.random=saved;
const d=s.ped,cash=d.cash;
assert(s.price.pink);
const stale=s.words.set[0].fn;
options().pass();assert(!R.state());assert.equal(g.cash,before);assert.equal(d.cash,cash);
approach();options().pink();
assert(!R.course());assert.equal(R.offer().phase,"confirm");
options().pass();assert(me.owned && !r.owned);
approach();assert.equal(stale(),false);
for(let i=0;i<8/dt;i++)step();
assert(!R.state());assert.equal(g.cash,before);
me.stolen=true;me.owned=false;
assert.equal(approach().price.pink,false);
assert(!options().pink);
options().pass();
me.stolen=false;me.owned=true;
const held=approach().price.cash;options().cash();
assert.equal(g.cash,before-held);assert.equal(d.cash,cash-held);
step();assert(R.course());assert.equal(shown.race.racers[1].label,r.npcDriver.name);assert.deepEqual(shown.words,["3"]);
g.state="paused";for(let i=0;i<4/dt;i++)step();assert.deepEqual(shown.words,["3"]);
g.state="playing";R.reset();assert.equal(shown.race,null);assert.equal(g.cash,before);assert.equal(d.cash,cash);
approach();options().cash();P.driving=false;step();P.driving=true;
assert.equal(g.cash,before-held);assert.equal(d.cash,cash+held);assert(!R.course());
assert.equal(R.stats().losses,1);
const offer=approach(), amount=offer.price.cash, prev=g.cash, other=d.cash;
if(pink) {
  options().pink();assert.equal(R.course(),null);options().pink();
  assert.equal(g.cash,prev);assert.equal(d.cash,other);
} else options().cash();
const q=R.course();
for(let i=0;i<42/dt && R.course();i++) {
  C.keys.w=!!q.green;
  step(true);
  if(shown.race && !shown.home && shown.last) {
    const {me,them,place}=shown.last;
    assert(Number.isFinite(me.x+me.z+me.heading+them.x+them.z));
    assert.equal(place,q.green?me.z<=them.z?1:2:0);      // nobody leads before the green
  }
}
C.keys.w=false;
print({frontier,phone,name:d.name,stake:pink?"cars":amount,metres:q.distance,player:q.playerM,rival:q.rivalM,elapsed:q.elapsed,winner:q.winner,reason:q.reason,shown:shown.home,cash:g.cash,record:R.stats()});
assert.equal(q.reason,"finish");assert.deepEqual(shown.words,["3","2","1","GO"]);
assert.equal(shown.home.place,q.winner==="player"?1:2);assert.equal(shown.home.rows.length,2);assert.equal(shown.home.rows[shown.home.place-1].label,"You");
assert(q.rivalM>10);assert(q.playerM>10);
if(pink){
  assert.equal(g.cash,prev);
  assert.equal(q.winner,phone?"player":"rival");
  const settle=updater(40.8,"finishHandover");
  for(let i=0;i<18/dt && (me._streetHandover||r._streetHandover);i++) {
    step(true); settle(dt);
  }
  assert(!r._streetHandover && !me._streetHandover);
  assert.equal(me.owned,phone);
  assert.equal(!!r.owned,phone);assert.equal(P.driving,phone);
  assert.equal(R.stats().cars,phone?1:-1);
  assert.equal(phone?!r.npcDriver:me._streetOwner===d.name,true);
} else assert.equal(g.cash,prev+(q.winner==="player"?amount:-amount));
assert.equal(g.cash+d.cash,prev+other);
assert.equal(R.stats().wins+R.stats().losses,2);
assert.equal(C.cityWorldCollect().streetRaces.cash,g.cash-before);
assert(!r._streetCourse && !R.course());
print("PASS");
