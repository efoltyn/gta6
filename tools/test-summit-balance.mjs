// Exercise venue negotiations, going to the other capital and a real dialogue
// choice. Keep time and the player under test control. No renderer or browser.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const callbacks=[], world={}, seat={id:"home"}, at={x:0,y:0,z:0};
const records=["home","other","third","unsafe"].map((id,i)=>({
  id,name:id.toUpperCase(),kind:"country",wealthLevel:.7,treasury:80000,office:{holder:i?id+"-sid":"player"},army:500,
  city:{id,cx:i*100,cz:80}
}));
const by=id=>records.find(r=>r.id===id);
let date=7.5, like=12, war=null, shut=false, waypoint, removed=0, session, releaseCount=0;
const C={
  game:{mode:"city",state:"playing"}, player:{pos:at},onUpdate:(order,fn)=>callbacks.push(fn),
  dayTime:()=>date,dayCount:()=>Math.floor(date),citySunHour:()=>date%1*24,cityWorldEnsure:()=>world,
  presidency:{seat:()=>seat},polity:{get:by,list:()=>records},presidentOffice:{shut:()=>shut},
  officials:{identityOf:sid=>({name:sid,gender:"f"}),titleFor:()=>"President"},
  presidentStaff:{mint:key=>({sid:key,name:"Alex Goldman"})},
  polwar:{capitalOf:id=>by(id).city,militaryOf:id=>({soldiers:by(id).army,readiness:1}),
    activeWarFor:id=>id==="unsafe"?{sides:["unsafe","x"]}:war?.sides.includes(id)?war:null,
    makePeace:id=>{assert.equal(id,"other");war=null;}},
  relations:{get:(a,b)=>b==="other"?like:2,event(){}},
  fullMap:{setWaypoint:(x,z,label)=>waypoint={x,z,label},waypoint:()=>waypoint,clearWaypoint:()=>waypoint=null},
  interactions:{registerFor:(p,o)=>p._iopts=[o]},
  cityPostNpc:(x,z)=>({pos:{x,y:0,z},group:{rotation:{}}}),cityUnpostNpc:()=>removed++,
  presidentMeet:{talk(v,p,done){session={v,p,done}; C.stateTalk.hello(v);}, ended:(v,k)=>C.stateTalk.ended(v,k)}
};
const ctx=vm.createContext({CBZ:C});ctx.window=ctx;
for(const f of ["headsofstate","statetalk","statevisit"])vm.runInContext(readFileSync(new URL("../src/city/"+f+".js",import.meta.url),"utf8"),ctx,{filename:f});
const S=C.stateVisit,H=C.headsOfState, T=C.stateTalk;
const go=k=>S.meetingChoice("other").run().choices.find(c=>c.id==="meet-"+k).run();
const tick=()=>{for(let i=0;i<7;i++)for(const f of callbacks)f(.1);};
const travel=()=>{
  Object.assign(at,{x:waypoint.x,z:waypoint.z});tick();
  const ped=S.ped();assert(ped);
  const start=ped._iopts.find(v=>v.id==="sv-talk");
  assert(start.canShow());start.onSelect();assert(!start.canShow());
  assert.equal(session.p,ped);assert.equal(S.state().phase,"talking");
  return session;
};
records[0].army=3200;like=30;
assert(go("home").ok);S.stop();
assert(go("away").pending);assert(!S.plan());
records[0].army=90;records[1].army=2500;
assert(go("home").pending);assert(go("away").ok);S.stop();
records[0].army=records[1].army=500;
assert(go("away").ok);assert.equal(waypoint.x,100);
const first=travel();first.done("done");
assert(!S.plan());assert.equal(removed,1);assert(!waypoint);
assert.equal(H.mem("other").lastHost,"other");assert(!go("home").ok);
date+=3;assert(go("away").pending);assert(go("home").ok);S.stop();
date+=14;like=-31;
assert(go("home").pending);assert(go("neutral").ok);assert.equal(S.plan().place.host,"third");
const talks=travel();assert.equal(talks.v.head.sid,"other-sid");
at.x+=35;tick();assert(!S.plan());assert.equal(world.stateVisit.done.at(-1).how,"walkedout");
date+=3;like=15;war={sides:["home","other"]};
assert(!go("home").ok);assert(!go("away").ok);assert(go("neutral").ok);
const {v,done}=travel();
assert.equal(T.menu(v)[0].label,"Make peace");assert(T.act(v,"d:yes").end);done("done");assert(!war);
date+=5;H.feel("other",-10,"phoneThreat");
assert(go("home").pending);assert(go("envoy").ok);S.stop();
for(const role of ["minister","envoy"]) {
  const v={id:"state:other",head:H.delegate("other",role)};
  T.hello(v);assert.equal(v.dem.length,1);assert.equal(T.act(v,"y:money"),null);assert(T.act(v,"d:yes").end);
}
assert.equal(H.mem("other").channel,Math.floor(date));assert(go("home").ok);S.stop();
assert(go("away").ok);date+=2;tick();assert(!S.plan());assert.equal(world.stateVisit.done.at(-1).how,"missed");
assert(go("away").ok);records[1].office.holder="new-sid";tick();assert(!S.plan());
const mayor={pos:{x:150,y:0,z:10},group:{rotation:{}}};
C.frontier={realm:{N:3,id:i=>records[i].id,index:id=>records.indexOf(by(id)),likes:()=>28,allied:()=>false,
  head:i=>i,calm:()=>85,short:i=>records[i].name},seatFront:i=>i===1?mayor.pos:null,
  meetingHost:i=>{assert.equal(i,1);return {ped:mayor,release(){releaseCount++;}};}};
assert(go("away").ok);const inTown=travel();assert.equal(inTown.p,mayor);inTown.done("done");
assert.equal(releaseCount,1);assert.equal(mayor._iopts.length,0);
console.log("PASS asymmetric travel, reciprocity, third countries, negotiation, missed meetings, succession and Frontier mayor");
