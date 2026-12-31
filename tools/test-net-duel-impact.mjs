// Real city projectile integrator, gun FX pool, room relay and damage handlers.
// No browser, broker or sockets. Inject only an entry point to the FX tick.
import assert from "node:assert/strict";
import fs from "node:fs";
import {loadGame} from "./lib/city-node.mjs";
import rooms from "../src/net/rooms.js";

const frontier=process.argv.includes("--frontier"), read=fs.readFileSync;
let game;
try {
  fs.readFileSync=function(path,...args){
    const s=read.call(this,path,...args);
    if(!String(path).endsWith("/systems/gunfx.js"))return s;
    return s.replace("  function stepRounds(dt) {","  CBZ.testStepRounds=stepRounds; function stepRounds(dt) {");
  };
  game=loadGame({frontier,device:"phone"});
} finally { fs.readFileSync=read; }
const {CBZ:C,THREE:T,print}=game, N=C.net;
assert(C.testStepRounds && C.fpsStepObserved && C.endPeerRound);
Object.assign(C.game,{mode:"city",state:"playing"});
Object.assign(N,{active:true,id:1,hostId:1,feat:[]});
N.players.set(2,{name:"A"});N.players.set(3,{name:"B"});
const gun=C.weaponById("sidearm");
assert(gun?.v0>0 && gun?.range>35);
const from=new T.Vector3(0,2,0), to=new T.Vector3(0,2,-60);
C.player.pos.set(50,0,-5); C.player.hp=900;
const records=[], streaks=[], hurts=[], wounds=[];
const tracer=C.tracer;
C.tracer=function(a,b,o){
  const r=tracer.call(this,a,b,o); records.push(r); return r;
};
C.roundStreak=(x0,y0,z0,x1,y1,z1)=>streaks.push([-z0,-z1]);
C.cityHurtPlayer=(hp,x,z,why,head,actor,nl,impact)=>{
  hurts.push({hp,x,z,why,head,actor,nl,impact});C.player.hp-=hp;
};
C.bodyWound=(a,p,o)=>wounds.push([N.id,a.nid,o.wkey]);
C.body=null;C.surfaceHit=null;C.groundAt=()=>0;C.losRaycast=()=>[];
C.netRemoteActor=()=>null;
for(const key of ["cityHearRound","muzzleFlash","ejectBrass","gunVoice","doHitstop","cityAlarm","netOffense"])C[key]=()=>{};
const events=(name,m)=>{for(const f of N._handlers[name]||[])f(m);};
const receive=s=>{const m=JSON.parse(s);for(const f of N._evHandlers[m.e]||[])f(m);};
const firm=[],quick=[];
const link=rooms.pair(s=>firm.push(s),s=>{if(s.startsWith("!"))quick.push(s);return true;},
  receive,()=>true,undefined,()=>true);
link.quick("ok");
const room=rooms.makeRelay(), peers=[];
for(let i=1;i<=3;i++){
  const h=room.join({send:s=>{if(i===1 && JSON.parse(s).t==="ev")link.send(s);},close(){}});
  h.messageObj({t:"hello",name:"peer"+i}); peers[i]=h;
}
N.send=m=>{if(m.t==="ev")peers[N.id].messageObj(m);};
async function act(id,fn){
  N.id=id;
  try {fn();await Promise.resolve();} finally {N.id=1;}
  assert.equal(firm.length,1);
  assert.equal(quick.length,1);
  const s=quick.shift();assert.equal(firm.shift(),s);
  // Every transport copy reaches the same receiver, including a late retry.
  link.quick(s);link.firm(s);link.quick(s);
}
async function flash(id,serial,lit=true) {
  const count=records.length;
  await act(id,()=>N.onShot(from,to,gun,{flight:true,tracer:lit,serial}));
  assert.equal(records.length,count+1);
  const r=records.at(-1);
  assert.equal(r.peer,id);assert.equal(r.serial,serial);
  assert.equal(r.tracer,lit);assert.equal(r.w,gun);
  return r;
}
async function hit(id,serial,dist,zone="chest") {
  const before=hurts.length;
  await act(id,()=>N.localGunHit({netKind:"player",netId:1},
    {round:serial,dist,muzzle:from,head:false,vitalZone:zone},gun,21));
  assert.equal(hurts.length,before+1);
  const {impact}=hurts.at(-1);
  assert.equal(impact.zone,zone);
  assert.equal(impact.wkey,gun.key);
}
const tick=dt=>{C.wallDt=dt;C.testStepRounds(dt);};
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,a+" differs from "+b);
const resetBudget=()=>{for(const u of C.always)if(u.order===46.36)u.fn(1/60);};
// The same serial may be in flight on two peers. A cap can arrive first.
// A packet can land before the remote's rig and foot position exist.
// A vehicle or state sample still anchors a nearby, validated muzzle.
C.netRemoteActor=id=>id===2?{at:new T.Vector3(1,0,-2)}:null;
await hit(2,7,5.12,"armR");
assert.equal(hurts[0].actor,null);
assert.deepEqual([hurts[0].x,hurts[0].z],[0,0]);
const origin=hurts[0].impact.origin;
assert.deepEqual([origin.x,origin.y,origin.z],from.toArray());
C.netRemoteActor=()=>null;
const b=await flash(3,7,false), a=await flash(2,7);
near(a.max,5.12);near(b.max,60);
tick(.01);
assert(a.on && b.on && a.dist>0);
await hit(3,7,12.75,"legL");
assert.equal(hurts[1].impact.origin,null);
near(a.max,5.12);near(b.max,12.75);
tick(.08);
near(a.dist,5.12);near(b.dist,12.75);
assert(!a.on && !b.on && streaks.length>=4);
assert(Math.max(...streaks.map(s=>s[1]))<=12.75+1e-7);
assert.equal(C.roundsLive(),0);assert.equal(hurts.length,2);
resetBudget();
// A retired slot and queued cap from the last room must both clear.
C.endPeerRound(3,99,62);
C.roundsReset();
// An untrusted muzzle too far away falls back to the last known pose.
C.netRemoteActor=id=>id===2?{at:new T.Vector3(44,0,-14)}:null;
await hit(2,7,8.35);
assert.equal(hurts[2].impact.origin,null);
assert.deepEqual([hurts[2].x,hurts[2].z],[44,-14]);
C.netRemoteActor=()=>null;
near((await flash(2,7)).max,8.35);
near((await flash(3,99)).max,60);
resetBudget();
C.endPeerRound(2,900,100);
C.endPeerRound(3,900,300);
const later={t:"ev",e:"shots",flash:1,l:[[0,"sidearm",0,2,0,0,2,-60,4,0,10,100,55]],h:[]};
for(const id of [2,3])receive(JSON.stringify({...later,id}));
assert.equal(N.shotsHeard(),2);
events("leave",{id:2});
assert.equal(N.shotsHeard(),1);assert.equal(C.roundsLive(),1);
events("join",{id:2});
near((await flash(2,900)).max,60);
near((await flash(3,900)).max,3);
events("_offline",{});
assert.equal(N.shotsHeard(),0);assert.equal(C.roundsLive(),0);
assert.equal(hurts.length,3);assert.equal(C.player.hp,837);
// A third player receives the flight cap without receiving the victim's HP event.
function finish(serial, victim, dist) {
  N.id=2;
  try { N.roundLanded(serial,{actor:{netKind:"player",netId:victim},dist}); }
  finally { N.id=1; }
  assert.equal(firm.length,1);
  if(quick.length)link.quick(quick.shift());
  link.firm(firm.shift());
}
finish(410,3,4.25);
const observer=await flash(2,410);
near(observer.max,4.25);
const late=await flash(2,411);
finish(411,3,14.25);
near(late.max,14.25);
const victim=await flash(2,412);
finish(412,1,2.3);
near(victim.max,60); // direct PvP is the victim's own source of truth
assert.equal(hurts.length,3);assert.equal(C.player.hp,837);
// A late cap may end an already flying tracer but never creates a
// backwards streak, an impact, or another damage event.
tick(.01);
assert(victim.dist>0);
const seen=streaks.length;
C.endPeerRound(2,412,1);
tick(.01);
assert(!victim.on);
assert(streaks.slice(seen).every(([a,b])=>b>a));
assert.equal(hurts.length,3);
C.roundsReset();
// The guest must identify the target class separately from the gun key.
// The host's two actual lookup paths mutate distinct authorities exactly once.
const person=(netKind,nid)=>({netKind,nid,group:new T.Group(),pos:new T.Vector3(),hp:100});
const cop=person("cop",77),ped=person("ped",88);
C.cityCops=[cop];C.cityPeds=[ped];
C.cityHurtCop=(a,dmg)=>{assert.equal(a,cop);a.hp-=dmg;};
C.citySurvivedShot=()=>true;
for(const target of [cop,ped]){
  const puppet=person(target.netKind,target.nid);
  await act(2,()=>N.localGunHit(puppet,{dist:5,head:false,point:from},gun,23));
  assert.equal(target.hp,77);assert.equal(puppet.hp,100);
}
assert.deepEqual(wounds.filter(v=>v[0]===1),[[1,77,gun.key],[1,88,gun.key]]);
link.stop();N.active=false;
print("PASS "+(frontier?"Frontier":"Gang City")+" hit zones, pre-render muzzle, peer caps, observed flight, duplicate handling, reset/rejoin, observer endpoints, cop and civilian authority");
