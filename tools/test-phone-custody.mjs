// Loaded game scripts, with a fixed jail directory and a fork in the road.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"),device=process.argv.includes("--phone")?"phone":"desktop";
const G=loadGame({frontier,device}), C=G.CBZ, app=C.phoneApps, game=C.game, P=C.player;
game.mode="city"; game.state="playing";
const A=C.city.arena={root:new G.THREE.Group(),minX:-5000,maxX:5000,minZ:-5000,maxZ:5000,roads:[],lots:[],groundHeightAt:()=>0};
C.scene.add(A.root);P.pos.set(0,0,0);
const map=C.fullMap;
const tick=C.always.find(t=>t.order===73&&String(t.fn).includes("rebuildRoute")).fn;
const ringTick=C.always.find(t=>t.order===50.4&&String(t.fn).includes("RINGING")).fn;
let plans=0;
C.roadGraph={of:()=>({}),route(){plans++;return {ok:true,pts:[{x:0,z:400},{x:300,z:400}]};}};
map.setWaypoint(300,400,"Jail",{exact:true});
assert.equal(map.route().kind,"streets");assert.equal(plans,1);
for(const kind of ["jet","heli"]){
  P._aircraft={kind};
  const count=plans;
  tick(.02);assert.equal(map.route().kind,"air");
  for(const x of [0,30,300]){
    P.pos.set(x,300,x===300?400:0);tick(.25);
    const r=map.route();
    assert.deepEqual(r.points,[{x:P.pos.x,z:P.pos.z},{x:300,z:400}]);
    assert.equal(C.navigation.remaining(r,P.pos),r.distance);
  }
  map.setWaypoint(300,400,"Jail",{exact:true});
  P.pos.set(0,300,0);tick(.5);assert.equal(map.route().distance,500);
  assert.equal(plans,count);
  P._aircraft=null;P.pos.y=0;tick(.02);assert.equal(map.route().kind,"streets");
}
const held=[
  {id:1,name:"Pat North",agency:"police",status:"held",facility:{name:"Central Jail"}},
  {id:2,name:"Lee South",agency:"fbi",status:"convicted",facility:{name:"Island Prison"}},
  {id:3,name:"Out",agency:"police",status:"released"},
  {id:4,name:"Gang",agency:"gang",status:"held"},
  {id:5,name:"In car",agency:"police",status:"transit"}
];
let president=false, orders=[], visits=[];
const staff={id:"vp",name:"Jo West",sid:"vp-1",title:"Vice President",kind:"vp",role:"vp"};
C.custody={held:()=>held};
C.jailVisits={
 access:r=>r.id===2?{ok:false,msg:"Permission required"}:{ok:true,msg:"Visitors welcome"},
 route(id){visits.push(id);return {ok:true,msg:"Directions set."};},
 canOrder:p=>president&&p.id!=="forbidden",
 order(p){orders.push(p.id);return {ok:true,msg:"Police notified."};}
};
C.warroom={nation:()=>president?"local":null};
C.cityDialogue={contacts:()=>[{id:"a",name:"Alex East"}]};
C.presidentMeet={people:()=>[staff,{...staff,id:"forbidden"}]};
C.polity={list:()=>[{id:"other"}],get:id=>({id,name:id})};
C.phoneBook=frontier?[{contacts:()=>[{id:"land:1",kind:"leader",name:"A ruler"}]}]:[];
if(frontier) C.frontier.realm={id:n=>"town"+n};
C.stateVisit={person:cid=>({id:"state:"+cid,name:"Head of "+cid,kind:"state",org:cid,sid:cid})};
assert.deepEqual(app.inmates().map(r=>r.id),[1,2]);assert.deepEqual(app.jailTargets(),[]);
assert.equal(C.jailCall(held[4]),null);
C.jailCall(held[0]);ringTick(.1);assert.equal(app.ringing().name,"Police");
app.decline();const missed=app.log()[0];assert(missed.missed&&missed.text.includes("Central Jail"));
held[0].facility.name="County Jail";
assert(app.callBack(missed.n).line.includes("County Jail"));assert(app.choose("visit").ok);assert.deepEqual(visits,[1]);app.hangup();
C.jailCall(held[1]);
for(let i=0;i<80&&!app.ringing();i++)ringTick(.25);
assert.equal(app.answer().name,"Police");
held[1].status="released";assert(!app.choose("visit").ok);app.hangup();
assert.deepEqual(visits,[1]);
president=true;
assert.deepEqual(app.jailTargets().map(p=>p.id),["vp","met:a","state:other",...(frontier?["state:town1"]:[])]);
C.heldItem=null; C.cityMenuOpen=false;
assert(C.phoneOpen("calls"));
function tap(word){
 const h=C._phoneHits().find(h=>h.word===word);assert(h,word+" in "+JSON.stringify(C._phoneHits()));
 assert(C._phoneTap(h.x+h.w/2,h.y+h.h/2));
}
assert(!C._phoneHits().some(h=>h.word==="View Jail visits"||h.word==="Call Island Prison"));
tap("Call County Jail");tap("Visit Pat North");assert.deepEqual(visits,[1,1]);app.hangup();
C.phoneOpen("calls");tap("Call Police");tap("Order an arrest");tap("Select Jo West");
assert.equal(orders.length,0);
staff.sid="vp-2";tap("Confirm Issue arrest order");assert.equal(orders.length,0);
tap("Select Jo West");tap("Confirm Issue arrest order");assert.deepEqual(orders,["vp"]);
C.phoneClose();
G.print(JSON.stringify({device,frontier,orders,visits,plans,passed:true}));
