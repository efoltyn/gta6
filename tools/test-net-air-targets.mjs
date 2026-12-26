// The game relay, aircraft pool, seeker and reliable boom handler. Use
// real pilot HP with stubbed visuals and local explosion callbacks.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const THREE=require("../src/vendor/three.r187.js");
const rooms=require("../src/net/rooms.js");
const relay=rooms.makeRelay();
let now=1000;
const code=["net/net","city/aircraftphysics","city/aircraft","city/playeraircraft","net/netseen"].map(k=>
  new vm.Script(readFileSync(new URL("../src/"+k+".js",import.meta.url),"utf8"),{filename:k+".js"}));
function pilot(id,z){
  const ticks=new Map(), remotes=new Map(), packets=[], damage=[], effects=[];
  const pos=new THREE.Vector3(0,160,z), craft={pos,hp:220,dims:{span:52.4},onGround:false};
  const bind=(n,f)=>ticks.set(n,f);
  const C={game:{mode:"city",state:"playing",wanted:0},player:{pos,_aircraft:craft},
    onUpdate:bind,onAlways:bind,netRemoteActor:id=>remotes.get(id),
    city:{arena:{root:new THREE.Group(),lots:[]}},floorAt:()=>0,
    munitions:{claimFlares:()=>0,flareOff(){},acquire:()=>new THREE.Group(),spec:()=>({L:3,burn:1}),release(){},motorFlare(){}},
    cityHurtPlayer(){},
    detonate:(x,y,z,k,o)=>{effects.push({x,y,z,k,o});if(C.nativeDmg)C.cityHurtPlayer(C.nativeDmg,x,z);}};
  const ctx=vm.createContext({window:{CBZ:C,THREE},THREE,console,performance:{now:()=>now},
    setTimeout(){},addEventListener(){},document:{addEventListener(){}}});
  for(const s of code)s.runInContext(ctx);
  const apply=C.cityPlayerAircraftDamage;
  C.cityPlayerAircraftDamage=(d,x,z)=>{damage.push(d);return apply(d,x,z);};
  const n=C.net;
  Object.assign(n,{id,hostId:1,active:true});
  n.players.set(id===1?2:1,{});
  const socket=relay.join({close(){},buffered:()=>0,send:s=>{
    const m=JSON.parse(s);if(m.t==="ev")packets.push(m);
  }});
  socket.message(JSON.stringify({t:"hello",name:"Pilot "+id}));
  n.ws={readyState:1,send:s=>socket.message(s)};
  for(const f of n._handlers.welcome)f({});
  const receive=m=>{for(const f of n._evHandlers[m.e])f(m)};
  return {id,C,craft,pos,n,remotes,packets,damage,effects,receive,
    tick:dt=>ticks.get(42)(dt),record:()=>ticks.get(52.09)()};
}
const owner=pilot(1,140),guest=pilot(2,0);
const {C}=guest;
const state={x:0,y:160,z:140,n:now,v:200};
const target={id:1,driving:true,fly:{type:"b2_spirit",up:now,motion:{vx:0,vy:0,vz:200}},
  carVis:{position:new THREE.Vector3(0,160,140)},carWay:{last:()=>state}};
guest.remotes.set(1,target);
let lock;
C.cityAircraftEnumTargets((obj,seek,x,y,z,r,kind)=>{lock={obj,seek,x,y,z,r,kind};});
assert.equal(lock.kind,"aircraft");assert.equal(lock.z,140);
assert.equal(C.cityAircraftAcquireTarget(0,160,0,0,0,1).seek().z,140);
assert.equal(C.cityAircraftAcquireTarget(0,160,0,0,0,-1),null);
target.carVis.position.x=4;
assert.equal(lock.seek().x,4);
target.carVis.position.x=0;
target.loading=true;
assert.equal(lock.seek(),null);
target.loading=false;
target.fly.up=now-1000;
assert.equal(lock.seek(),null);
target.fly.up=now;
target.carVis.position.y=.1;
assert.equal(lock.seek(),null);
target.carVis.position.y=160;
const fire=(direction=1,byPlayer=true)=>C.cityFireMissile(0,160,0,0,0,direction,
  {site:"air:jet-missile",byPlayer,maxLife:1.7,silent:true});
assert(fire()); assert(fire(1,false)); // A guest simulates only their own round.
owner.record();
for(let i=1;i<=75;i++) {
  now+=20;
  // The bomber is moving at 200 m/s and its current projected drawing is
  // one 20ms step ahead of the last authoritative position.
  target.fly.up=state.n=now-20;
  state.z=owner.pos.z;
  owner.pos.z+=4;
  target.carVis.position.z=owner.pos.z;
  owner.record();guest.tick(.02);
  if(i===1)assert.equal(C.cityMissileStats().live,1);
  if(!C.cityMissileStats().live)break;
}
assert.equal(C.cityMissileStats().detonated,1);
assert.equal(C.cityMissileStats().airbursts,1);
const [boom]=owner.packets.filter(m=>m.e==="boom");
assert.equal(boom.air[0],1);
assert.equal(boom.air[1],now);
assert.equal(boom.o.airburst,true);
assert.equal(boom.k,"aam");
assert.equal(guest.effects.length,1);
assert.equal(guest.damage.length,0);
assert.equal(owner.damage.length,0);
for(let i=0;i<12;i++){now+=20;owner.pos.z+=4;owner.record();}
assert(owner.pos.z-boom.p[2]>34); // already clear of the blast on arrival
owner.receive(boom);owner.receive(boom);
assert.equal(owner.damage.length,1);
assert(owner.damage[0]>=10&&owner.damage[0]<=78);
assert.equal(owner.effects.length,1);
assert.equal(owner.craft.hp,220-owner.damage[0]);
assert(!guest.packets.some(m=>m.e==="boom"));
const fresh=(overrides={})=>({...boom,p:[0,160,owner.pos.z],air:[1,now],...overrides});
function later(){now+=950;owner.record();}
later();owner.receive(fresh({air:[1,now-950]})); // no stale history
later();owner.receive(fresh({air:[1,now+250]})); // no future witness
later();owner.receive(fresh({air:[2,now]})); // not the pilot hit
later();owner.receive(fresh({p:[0,.2,owner.pos.z]})); // street strike
later();owner.receive(fresh({o:{}})); // ordinary explosion
later();owner.craft.onGround=true;owner.receive(fresh());owner.craft.onGround=false;
assert.equal(owner.damage.length,1);
later();
const hp=owner.craft.hp;
owner.C.nativeDmg=7;owner.receive(fresh()); // real cockpit damage wins
assert.equal(owner.damage.length,1);
assert(owner.craft.hp<hp&&owner.craft.hp>=hp-7);
owner.C.nativeDmg=0;
later();owner.C.player._aircraft=null;owner.receive(fresh());
assert.equal(owner.damage.length,1);
target.fly=null;
assert.equal(lock.seek(),null);
assert(fire(-1));
for(let i=0;i<100;i++){now+=20;guest.tick(.02);}
assert.equal(C.cityMissileStats().live,0);
assert.equal(C.cityMissileStats().detonated,1);
assert.equal(C.cityMissileStats().expiredQuietly,1);
console.log("Guest launch, lock, loss, swept proximity, moving pilot HP, dedup, native damage and expiry passed.");
