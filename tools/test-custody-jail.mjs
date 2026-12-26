// Real city / prison rigs, arrest pipeline and intake ledger, without a browser.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
for(const frontier of [false,true]){
  const {ctx,THREE:T,CBZ:C}=loadVerbsVM({mode:"city"});
  const load=(...names)=>{for(const name of names)vm.runInContext(readFileSync(new URL("../src/"+name+".js", import.meta.url),"utf8"),ctx,{filename:name});};
  const updates=new Map(), arrivals=[], routes=[];
  Object.assign(C,{FRONTIER:frontier,CITY:{},scene:new T.Scene(),cityPeds:[],cityCops:[],npcs:[],guards:[],JAIL_CROWD:0,
    onThird(){},onThirdDriving(){},onUpdate:(order,f)=>updates.set(order,f),definePrison:(_,f)=>f(),econ:{pickOffer:()=>null,rng:()=>.4},
    jailVisits:{booked:r=>arrivals.push(r.id),route:id=>routes.push(id)},
    jailDesk:()=>({x:1,z:5,cell:{x:1,z:2},cells:[{x:1,z:2},{x:3,z:2}]})});
  C.game.cityWorld={version:2};
  if(frontier)C.frontier={jailAt:()=>({x:12,z:17})};
  load("city/peds","city/occupy","city/residents","city/outfits","city/custody");
  const CU=C.custody;
  const t=C.cityPostNpc(12,13,{gender:"f",name:"Vera West",skin:0xbb8060,hairStyle:"bob",job:"pilot",rigSeed:912,stature:1.06,physique:"heavy",armed:true,weapon:"Pistol",allowVisibleSpawn:true});
  assert.ok(t);
  t._sid="page9";C.residents.body("home|0",t);
  const first=CU.take(t,{by:"police",verb:"detain"});
  assert.ok(first.done);assert.equal(C.cityPeds.includes(t),false);
  const id=first.rec.id;
  assert.deepEqual(arrivals,[id]);assert.equal(CU.reserved("page9"),true);
  C.game.cityWorld=JSON.parse(JSON.stringify(C.game.cityWorld));
  const r=CU.held()[0];
  assert.equal(r.status,"held");assert.equal(r.facility.id,frontier?"redbluff":"precinct");
  assert.equal(C.residents.body("home|0"),true);
  assert.deepEqual(arrivals,[id]);CU.visit(id);assert.deepEqual(routes,[id]);assert.equal(CU.inmate(id),null);
  function same(n){
    assert.ok(n);assert.equal(n.name,t.name);assert.equal(n._sid,t._sid);assert.equal(n.gender,t.gender);
    for(const k of ["skin","build","hair","hairStyle"])assert.equal(n.char.look[k],t.char.look[k],k);
    assert.equal(n.char.stature,t.char.stature);assert.equal(n.char.physique,t.char.physique);
  }
  load("city/jail_visits");
  assert.ok(CU.visit(id).ok);assert.equal(C.jailVisits.selected(),id);
  if(!frontier){
    assert.equal(C.jailVisits.admit(r),false);
    C.player.pos.set(1,0,5);
    assert.ok(C.jailVisits.admit(r));
    const b=CU.inmate(id);same(b);assert.equal(b.armed,false);assert.equal(b._named.id,"inmate");assert.equal(b.pos.z,2);
    CU.visit(id,{admit:true});assert.equal(CU.inmate(id),b);assert.equal(r.visits,1);
    C.jailVisits.finish();assert.equal(C.cityPeds.length,0);assert.equal(CU.held().length,1);
    assert.ok(CU.visit(id,{admit:true}).ok);same(CU.inmate(id));
    CU.release(id,{how:"escaped"});assert.equal(C.cityPeds.length,1);same(C.cityPeds[0]);assert.equal(C.cityPeds[0].staffPost,null);
  }else{
    load("entities/npc","systems/prisonoutfits","frontier/jail_visit");
    const F=C.frontier,base=C.npcs.length;
    for(let i=0;i<8;i++)CU.book({name:"Other "+i});
    C.game.cityWorld.custody.records.push(C.game.cityWorld.custody.records.shift());
    C.game.mode="escape";
    F.jailFill({who:id});const v=F.jailDoor.visited();same(v.n);assert.equal(v.n.char._prisonOutfitKey,"inmate");assert.equal(v.n.pos.z,108.2);
    F.jailFill({as:"intruder"});assert.equal(C.npcs.length,base+6);
    const n=F.jailDoor.men()[0].n;same(n);assert.equal(n._held,id);assert.equal(n.pos.z,34);
    C.prisonCrew={withYou:()=>[n]};const L=F.jailWith();C.game.mode="city";F.jailOut(L);updates.get(40.61)();
    assert.equal(C.npcs.length,base);assert.equal(C.cityPeds.length,1);same(C.cityPeds[0]);assert.equal(C.cityPeds[0].npcWanted,2);
    F.jailOut(L);assert.equal(C.cityPeds.length,1);
  }
  assert.equal(r.status,"escaped");assert.equal(CU.reserved("page9"),false);
  assert.equal(C.residents.body("home|0"),C.cityPeds[0]);
  // A second arrest goes to a fresh entry. Reloading while in transit
  // settles once, with no duplicate calls, and the same face on bail.
  const again=CU.book(C.cityPeds[0],{status:"transit"});
  assert.notEqual(again.id,id);assert.equal(again.sid,r.sid);
  C.cityUnpostNpc(C.cityPeds[0]);
  C.game.cityWorld=JSON.parse(JSON.stringify(C.game.cityWorld));
  CU.held();const now=CU.get(again.id);
  assert.equal(now.status,"held");assert.ok(now.notified);
  C.game.cash=50000;
  if(!frontier){
    assert.ok(C.jailVisits.admit(now));assert.ok(C.jailVisits.free(now,false));
    assert.equal(now.status,"bail");assert.equal(C.cityPeds.length,1);same(C.cityPeds[0]);
  }else{
    C.game.mode="escape";C.frontier.jailFill({who:now.id});
    C.jailHost={on:true,as:"visitor",busy:()=>false};C.player.pos.set(76,0,112);
    assert.ok(C.jailVisitBail());assert.equal(now.status,"bail");
    assert.equal(C.jailVisitBail(),false);
  }
  assert.equal(C.game.cash,50000-C.jailVisits.cost(now));
  console.log(frontier?"Frontier":"Gang City","PASS",id,t.name,"identity, save/load, uniform, visits, escape, rebooking and bail");
}
