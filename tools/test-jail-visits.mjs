// Exercise the shipped scripts and real colliders in the CPU city harness.
import {loadGame,bootCity} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
if(!process.argv[2]){
  for(const name of ["GangCity","Frontier"]){
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),name],{stdio:"inherit"});
    assert.equal(child.status,0,name);
  }
  process.exit();
}
const name=process.argv[2],frontier=name==="Frontier";
const G=loadGame({device:"phone",frontier}),C=G.CBZ;
const A=bootCity(G,{passes:false}),F=C.frontier,U=C.custody,V=C.jailVisits,phone=C.phoneApps,g=C.game;
g.state="playing";g.wanted=0;g.respect=0;g.cash=50000;
C.cityWorldEnsure();
const stand=(x,z)=>{C.player.pos.set(x,.12,z);C.playerChar.group.position.copy(C.player.pos);C.camera.position.copy(C.player.pos);};
const tick=(order,dt=.2)=>{for(const u of C.updaters)if(u.order===order)u.fn(dt);};
const seat={kind:"country",id:"republic",rec:{treasury:1e6}};
let pres=false;C.gov.holds=()=>pres?seat:null;
const D=C.jailDesk?.(),J=F?.prisons.find(j=>j.A===A);
if(frontier){stand(J.x,J.z+153);tick(41.93);}
else stand(D.x,D.z);
if(C.slice?.stream&&C.streamTick)for(let i=0;i<900&&!C.streamTick(true,40);i++);
V.openBook();
G.print(name,"intake",U.held().map(r=>r.name));
assert.equal(phone.inmates().length,2);
const boss=U.get("case:syndicate"),former=U.get("case:executive");
assert.equal(V.access(former).ok,false);assert.equal(V.access(boss).ok,false);
assert.equal(V.canOrder({name:"A"}),false);assert.equal(phone.jailTargets().length,0);
assert.ok(phone.visitInmate(former.id).ok);assert.equal(V.selected(),former.id);
tick(40.63,.5);assert.ok(former.requested&&!former.invited);
tick(40.63,26);assert.ok(former.invited&&V.access(former).ok);
phone._tick(.1);
assert.equal(phone.ringing()?.name,"Police");
assert.ok(phone.answer().line.includes(former.name));assert.ok(phone.choose("visit").ok);phone.hangup();
assert.equal(V.selected(),former.id);
pres=true;assert.ok(V.access(boss).ok);assert.ok(phone.isPresident());
const guest={id:"state:test",name:"Zara Diaz",sid:"zara",kind:"state",org:"test"};
const ped={name:guest.name,_sid:guest.sid,pos:{x:0,z:1}},original=C.stateVisit;
let phase;
C.stateVisit={guest:()=>guest,ped:()=>ped,state:()=>({phase,cid:guest.org})};
for(phase of ["abroad","talking","coming","going","ready","off","back"])assert.equal(V.canOrder(guest),false,phase);
for(phase of ["greet","inside"])assert.ok(V.canOrder(guest),phase);
ped._sid="envoy";assert.equal(V.canOrder(guest),false);
C.stateVisit=original;
pres=false;
const inmate=U.book({name:"Alex Doe",sid:"alex",gender:"m"});
const friend={name:"Val Adams",sid:"val",gender:"f"};
g.cityContacts=[friend];const known=U.book(friend);
const other=U.book({name:"Chris Ridge",sid:"chris"},{by:"gang"});
assert.equal(phone.inmates().length,4);assert.equal(phone.visitInmate(other.id).ok,false);
assert.equal(phone.audit().queue,1);for(let n=0;n<36;n++)phone._tick(.25);
assert.ok(phone.answer().line.includes(friend.name));assert.ok(phone.choose("visit").ok);phone.hangup();
assert.equal(V.selected(),known.id);
const names=[];let page=V.choices(()=>{});
for(let i=0;i<2;i++){
  names.push(...page.slice(0,2).map(k=>k.label()));
  page=page.at(-1).next();
}
assert.equal(names[0],friend.name);assert.equal(new Set(names).size,4);assert.equal(page[0].label(),names[0]);
G.print("Visitor list",names);
if(!frontier){
  assert.equal(V.admit(boss),false);assert.ok(V.admit(known));
  const b=U.inmate(known.id);assert.equal(b.name,friend.name);assert.ok(b.staffPost);
  assert.equal(V.follow(b),false);
  V.finish();assert.equal(U.inmate(known.id),null);
  assert.ok(V.admit(former));g.cash=100;
  assert.equal(V.free(former,false),false);assert.equal(V.free(former,true),false);
  assert.equal(g.cash,100);g.cash=50000;const due=V.cost(former);
  assert.ok(V.free(former,false));assert.equal(g.cash,50000-due);assert.equal(former.status,"bail");
  assert.equal(phone.visitInmate(former.id).ok,false);
  assert.equal(C.cityPeds.filter(b=>b._sid===former.sid).length,1);
  pres=true;assert.ok(V.admit(boss));assert.ok(V.free(boss,true));pres=false;
  assert.equal(g.cash,50000-due);assert.equal(boss.status,"pardoned");
  assert.ok(V.route(inmate.id).ok);
  const wall=D.wall;
  C.contactBreach(wall.x,1,wall.z,{lb:5,contact:true,byPlayer:true,kind:"c4"});
  assert.ok(D.breached);
  const lead=U.inmate(inmate.id);assert.ok(lead);
  stand(lead.pos.x,lead.pos.z-1);
  C.player.driving=true;assert.equal(V.follow(lead),false);C.player.driving=false;
  assert.ok(V.follow(lead));assert.equal(V.follow(lead),false);
  G.print("Before",lead.pos.toArray(),D.out);
  const dt=1/30;
  for(let i=0;i<300&&inmate.status==="held";i++){
    C.now+=dt*1000;C._matrixOwnStamp=(C._matrixOwnStamp||0)+1;
    const p=C.player.pos;
    if(p.z>D.out.z)C.bodyMove(p,0,0,-dt*3.5,{radius:.38,posture:"stand"});
    tick(40.63,dt);tick(34,dt);
    if(i===30)assert.equal(inmate.status,"held");
  }
  G.print("After",lead.pos.toArray(),inmate.status,lead.npcWanted);
  assert.equal(lead.controlled,false);assert.equal(lead._errandTo,null);
  assert.equal(inmate.status,"escaped");assert.ok(lead.pos.z<wall.z-.8&&C.player.pos.z<wall.z);
}else{
  const H=C.jailHost;
  const enter=H.enter({as:"visitor",at:{x:76,z:112.4},who:known.id});
  for(let i=0;i<5000;i++)if(enter.next().done)break;
  assert.ok(H.on&&C.jailVisitTalk());assert.equal(C.prisonHeldFollow(F.jailDoor.visited().n),false);assert.equal(C.jailVisitPardon(),false);
  const due=V.cost(known),cash=g.cash;assert.ok(C.jailVisitBail());assert.equal(g.cash,cash-due);
  assert.equal(known.status,"bail");assert.equal(C.jailVisitBail(),false);
  C.blackCut=(_,fn)=>fn();
  assert.ok(C.jailVisitLeave());assert.equal(g.mode,"city");tick(40.61);
  tick(41.94,5);assert.ok(known.body);assert.equal(C.cityPeds.filter(b=>b._sid===known.sid).length,1);G.print("Visitor exit",known.status,C.player.pos.toArray());
  assert.ok(V.route(inmate.id).ok);
  for(const step of H.enter({as:"intruder",at:{x:-14,z:35}})){}
  const lead=F.jailDoor.men().find(m=>m.r===inmate).n;
  assert.ok(C.prisonHeldFollow(lead));assert.equal(C.prisonHeldFollow(lead),false);
  assert.ok(F.jailWith().some(m=>m.held===inmate.id));
  // Start at the outside edge. test-jail-breach exercises the wall itself.
  stand(-14,163);lead.group.position.set(-14,0,162);
  assert.ok(H.out("wall"));tick(40.61);
  assert.equal(inmate.status,"escaped");assert.equal(g.mode,"city");
  assert.equal(C.cityPeds.filter(b=>b._sid===inmate.sid&&b.npcWanted===2).length,1);
}
// Keep the whole squad out of sight to exercise the serialized delivery.
stand(8000,8000);g.wanted=0;pres=true;
C.presidentMeet._like=()=>100;C.politics.refusalChance=()=>0;C.worldDay=()=>0;
const b=C.cityPostNpc(50,30,{name:"Kara Quinn",gender:"f",skin:0x997766,job:"civilian",allowVisibleSpawn:true});
b.nameKnown=true;b._sid="kara";
const sid=b._sid,skin=b.skin,stature=b.char.stature;
g.cityContacts.push({name:b.name,id:"jailmission",sid,gender:b.gender,friend:true});
const target=phone.jailTargets().find(p=>p.id==="met:jailmission");
assert.ok(target);
assert.equal(phone.orderArrest({...target,name:"stale"}).ok,false);
const sent=phone.orderArrest(target);assert.ok(sent.ok,sent.msg);
assert.equal(phone.orderArrest(target).ok,false);
for(let i=0;i<2000&&C.sentMen.out().length;i++){C.now+=250;tick(36.47,.25);}
assert.equal(C.sentMen.out().length,0);
const delivered=U.get(sid);assert.ok(delivered?.notified);
assert.equal(delivered.status,"held");assert.equal(delivered.gender,"f");
assert.equal(delivered.look.skin,skin);assert.equal(delivered.look.face.stature,stature);
assert.equal(U.held().filter(r=>r.sid===sid).length,1);
G.print("Phone arrest",delivered.name,delivered.status,delivered.facility.name);
G.print("PASS",name);
