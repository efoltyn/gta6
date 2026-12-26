// Actual person cards, faction ledger, dispatch and character save round trip.
// A flat scene supplies only the actors and geography needed by each contact.
import {loadGame} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const frontier=process.argv.includes("--frontier"),device=process.argv.includes("--desktop")?"desktop":"phone";
const {CBZ:C,THREE:T,print}=loadGame({frontier,device});
const I=C.interactions,F=C.factions,g=C.game;
Object.assign(g,{state:"playing",mode:"city",wanted:0,cityHolstered:true,cityInv:{}});
Object.assign(C.player,{pos:new T.Vector3(),hp:100,dead:false,driving:false});
C.city.arena={root:new T.Group(),lots:[],roads:[],groundHeightAt:()=>0};
C.city.playerActor={isPlayer:true,pos:C.player.pos};
C.cityWorldEnsure();
const career=C.updaters.find(u=>String(u.fn).includes("wireCareer")).fn;
career(.05);
const person=extra=>({pos:new T.Vector3(1,0,0),group:new T.Group(),hp:120,kind:"civilian",name:"Mate",nameKnown:true,...extra});
function card(p) {
  const cop=p.kind==="cop";
  return {kind:cop?"cop":"ped",layers:p.armyUnit?["ped:army"]:[cop?"ped:cop":"ped:civ","ped"],d:1,t:p};
}
function ask(p,id) {
  const cand=card(p),rows=I.listOf(cand);
  const get=o=>o.id===id?o:o.next?.().map(get).find(Boolean);
  const opt=rows.map(r=>get(r.opt)).find(Boolean);
  assert(opt,"Missing "+id+" in "+rows.map(r=>r.label));
  if (rows.some(r=>r.opt===opt)) I.fireOn(cand,opt);
  else opt.fn();
}
const guard=person({organization:"military",milRank:"private"});
const deployed=person({armyUnit:true,force:{side:{nation:"kesh"},hostile:"never"}});
const town=person({organization:"army:frontier2",_land:2,_townBase:2,job:"soldier"});
const cop=person({kind:"cop",ambient:true,...(frontier?{_office:0}:{_watch:true})});
assert(!I._raw(card(person({job:"soldier"}))).includes("ped-prospect"));
assert(!I._raw(card(person({...guard,restraint:{}}))).includes("ped-prospect"));
g.wanted=1;ask(guard,"ped-prospect");assert(!F.isMember("army"));g.wanted=0;
ask(guard,"ped-prospect");
assert.equal(F.militaryCountry(),"republic");
assert.equal(F.reactionTo(C.city.playerActor,guard),1);
assert(!F.inOutfit(town));
ask(town,"ped-prospect");assert.equal(F.militaryCountry(),"republic");
ask(guard,"ped-leave-crew");assert(!F.isMember("army"));
if(frontier) {
  for(let i=0;i<C.frontier.realm.N;i++){
    const id=C.frontier.realm.id(i);
    town.organization="army:"+id;town._land=i;town._townBase=i;
    ask(town,"ped-prospect");assert.equal(F.militaryCountry(),id);
    assert(F.inOutfit(town));assert(F.of(town).includes("army"));
    ask(town,"ped-leave-crew");assert(!F.isMember("army"));
  }
  ask(deployed,"army-enlist");assert.equal(F.militaryCountry(),"kesh");
  const a=C.frontier.adar;
  if(a){a._tick(a.center,4);assert.equal(a.state().hot,0);}
  ask(deployed,"army-discharge");assert(!F.isMember("army"));
}
ask(guard,"ped-prospect");
F.credit("army","orders",1);
const saved=JSON.parse(JSON.stringify(C.cityWorldCollect()));
assert.equal(saved.organizations.orgs.army.org,"army:republic");
ask(guard,"ped-leave-crew");
C.cityWorldAdopt(saved);
assert.equal(F.membership("army").credits.orders,1);
F.ownCasualty(guard);assert(!F.isMember("army"));
ask(cop,"cop-enlist");assert(F.isMember("police"));assert(g.cityInv.Handcuffs>0);
let marker;
C.fullMap.setWaypoint=(x,z,label)=>{marker={x,z,label};};
C.cityCops.push(cop);
const call=C.cityPoliceCall({x:27,z:16,alarm:true});
assert(call);
ask(cop,"cop-enlist");assert.deepEqual(marker,{x:27,z:16,label:"Alarm"});
C.player.pos.set(27,0,16);
C.player.driving=true;
for(let i=0;i<65;i++)career(.1);
assert(!call.serviced);
C.player.driving=false;
for(let i=0;i<90;i++)career(.1);
assert(call.serviced);
assert.equal(F.membership("police").credits.orders,1);
assert.equal(F.membership("police").credits.served,30);
C.player.pos.set(0,0,0);
ask(cop,"cop-resign");assert(!F.isMember("police"));
ask(cop,"cop-enlist");assert(F.isMember("police"));
g.wanted=2;for(let i=0;i<12;i++)career(.1);assert(!F.isMember("police"));g.wanted=0;
const k=person({organization:"cell",_kite:"k0",job:"militant"}),camp={id:k._kite,dead:false,up:false,men:[]};
C.militants.camps.push(camp);
F.markMissionDone("cell:tryout");
ask(k,"ped-prospect");assert(F.inOutfit(k));assert(C.militants.member());
ask(k,"ped-leave-crew");assert(!F.isMember("cell"));
const gangs=["Red","Blue"].map((name,i)=>{
  const id="hood"+i,boss=person({gang:id});
  return {id,name,boss,members:[boss],turf:[],strikeT:0,hostility:0};
});
C.cityGangs=gangs;C.cityGangById=id=>gangs.find(r=>r.id===id);
for(const rec of gangs){
  ask(rec.boss,"ped-prospect");assert.equal(C.cityProspectGangId(),rec.id);
  C.cityJoinGang(rec,"work");assert.equal(F.orgIn("gang"),rec.id);
  assert.equal(g.playerGangId,rec.id);
  ask(rec.boss,"ped-leave-crew");assert(!F.isMember("gang"));
}
print({frontier,device,armies:frontier?C.frontier.realm.N+1:1,gangs:gangs.length,police:true,cell:true,save:true});
process.exit(0);
