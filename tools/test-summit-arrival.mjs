#!/usr/bin/env node
// Run the real appointment, road geometry, motor court, drive, greeting and
// departure clocks. Only rendering, vehicles/people and the office are doubles.
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { postBeat } from "./lib/postbeat.mjs";

function arrival(frontier, role) {
  const cid = frontier ? "frontier1" : "kesh", seat = {id:"republic", kind:"country"};
  const home = {id:seat.id, name:"Republic", kind:"country", office:{holder:"player"}};
  const foreign = {id:cid, name:"Harbor", kind:frontier?"city":"country", office:{holder:"pres-2"}};
  const world = {}, callbacks = new Map(), posted = new Set(), cars = new Set();
  const site = {id:"execmansion", cx:770, cz:-910, gate:{x:770,z:-788}, rect:{minX:680,maxX:860,minZ:-1020,maxZ:-788}};
  let time = 4.5, received, court, releases = 0, failures = 0;
  const mayor = {name:"Eva Cho",pos:{x:420,z:100},group:{rotation:{y:0}}};
  const flags = [];
  const C = {
    game:{cityWorld:world,mode:"city",state:"playing"}, player:{pos:{x:950,y:0,z:-980}},
    onUpdate:(order,fn)=>callbacks.set(order,fn),
    dayCount:()=>Math.floor(time), dayTime:()=>time, dayCycleSeconds:()=>2880, citySunHour:()=>time%1*24,
    cityWorldEnsure:()=>world, presidency:{seat:()=>seat}, govComplexes:[site],
    city:{arena:{roads:[{x:770,z:-700,len:1000,vertical:false}]}},
    polity:{get:id=>id===cid?foreign:id===seat.id?home:null,list:()=>[home,foreign]},
    officials:{identityOf:()=>({name:"Eva Cho",gender:"f"}), titleFor:()=>"President"},
    presidentStaff:{mint:(key,gender,title)=>({sid:key,name:"Robin "+title,gender})},
    relations:{get:()=>28}, flags:{car:(car,o)=>flags.push(o.id)},
    cityFirstKit:{TALKS:[],stand(){},floor:()=>0,offstage:()=>true,upset:()=>false,gone:()=>false},
    cityErrand:{free(p){assert.equal(p,mayor);releases++;}},
    cityPostNpc(x,z,opts) {
      const p = {...opts, pos:{x,y:0,z}, group:{rotation:{y:0}}};
      posted.add(p); return p;
    },
    cityUnpostNpc:p=>assert.ok(posted.delete(p),"duplicate release or unposting the resident mayor"),
    presidentOffice:{
      walkHouse(p,goal,opts) { Object.assign(p.pos,goal); opts.done(true); },
      receive(v,p) { received={v,p}; return true; }
    }
  };
  if (frontier) C.frontier = {
    towns:[{}, {id:1,mayor}],places:[["Juniper"],["Harbor"]],
    seatFront:()=>({x:420,z:100}),rulerHome(i,q){Object.assign(mayor.pos,q);},
    government:{execmansion:[770,-910],capitol:[-640,-895]},
    realm:{short:()=>"Harbor",LAND:[0,1],index:id=>id===cid?1:id===seat.id?0:-1,id:i=>i?cid:seat.id,
      head:i=>i,calm:()=>55,likes:()=>32,allied:()=>false}
  };
  postBeat(C);
  const context = vm.createContext({CBZ:C, THREE:{Vector3:class {}}});
  context.window = context;
  function load(file) { vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),context,{filename:file}); }
  load("systems/roadgraph"); load("city/motorcade"); load("city/headsofstate");
  if (frontier) { load("frontier/capital"); load("frontier/chair"); }
  load("city/president_meet");
  load("city/statevisit");
  const M = C.motorcade, K = M.kit, SV = C.stateVisit, H = C.headsOfState;
  M.yieldCourt = active => {court=active;return true;};
  Object.assign(K,{
    roadRoute:(a,b)=>({pts:[a,{x:b.x,z:a.z},b],radii:[0,12,0]}),
    spawnCar(type,x,z) { const c={type,pos:{x,z},slots:{},group:{}};cars.add(c);return c; },
    carLive:c=>cars.has(c), removeCar:c=>cars.delete(c),
    poseCar(c,q,v) {
      assert.ok(Number.isFinite(q.x+q.z+q.h+v));
      c.pos.x=q.x;c.pos.z=q.z;c.heading=q.h;
      for (const p of Object.values(c.slots)) Object.assign(p.pos,c.pos);
    },
    seatIn(p,c,slot) {
      assert.ok(!p.inCar && !c.slots[slot],"occupied seat");
      if (frontier && slot==="rearR" && failures===0) {failures++;return false;}
      c.slots[slot]=p; p._mcCar=c; p.inCar=c; p.slot=slot; Object.assign(p.pos,c.pos); return true;
    },
    unseat(p,x,z) { delete p.inCar.slots[p.slot]; p.inCar=p._mcCar=null; Object.assign(p.pos,{x,z}); }
  });
  const tick = callbacks.get(36.64), arms = callbacks.get(91.3);
  function advance(phase) {
    for (let i=0;i<3000;i++) {
      if (SV.state().phase===phase) return;
      time+=0.1/2880; tick(.1); arms(.1);
    }
    assert.fail("waiting for "+phase+" "+JSON.stringify(SV.state()));
  }
  const sovereign = H.of(cid);
  if (role) H.feel(cid,-10,"phoneThreat");
  const menu = SV.meetingChoice(cid).run();
  const pick = (m,k)=>m.choices.find(c=>c.id==="meet-"+k).run();
  const answer = pick(menu,"home");
  const agreement = role ? pick(answer,role) : answer;
  assert.ok(agreement.ok);
  assert.equal(SV.plan().role,role);
  const expected = role ? H.delegate(cid,role) : sovereign;
  time=SV.plan().t-3/2880;
  advance("ready"); advance("coming");
  assert.equal(court,true);
  const count = role==="minister" ? 2 : role==="envoy" ? 1 : 4;
  assert.equal(failures,frontier?1:0);
  assert.equal(SV.cars().length,count);
  assert.equal(cars.size,count);
  assert.equal(flags.length,(1+failures)*(role==="envoy"?0:role?1:2));
  assert.ok(flags.every(id=>id===cid));
  assert.equal(SV.cars().filter(c=>c.slots.driver?.inCar===c).length,count);
  const car = SV.cars().find(c=>c.type===(role||"guest")), guest = SV.ped();
  assert.equal(car.slots.rearR,guest);
  assert.equal(SV.guest().sid,expected.sid);
  if (frontier && !role) assert.equal(guest,mayor);
  else assert.equal(guest._sid,expected.sid);
  assert.equal(SV.person(cid).sid,expected.sid);
  assert.equal(guest.name,expected.name);
  assert.ok(guest._presGuest);
  if (role) {
    assert.equal(guest._delegateRole,role);
    assert.equal(guest._delegateOf,cid);
    assert.equal(guest._headOf,undefined);
    assert.ok(!SV.partner() && !car.slots.rearL);
  } else {
    assert.equal(guest._headOf,cid);
    assert.ok(SV.partner() && SV.partner()===car.slots.rearL);
  }
  advance("greet");
  assert.ok(!guest.inCar && SV.state().stands);
  assert.ok(Math.hypot(guest.pos.x-K.door().x,guest.pos.z-K.door().z)<4);
  C.player.pos = {...guest.pos,z:guest.pos.z-1.05};
  assert.ok(SV.shake());
  advance("inside");
  assert.equal(received.p,guest);
  assert.equal(C.presidentMeet.faceOf(received.v).sid,expected.sid);
  assert.equal(H.mem(cid).met,role?0:1);
  assert.equal(received.v.head.sid,expected.sid);
  assert.equal(SV.guest().sid,expected.sid);
  assert.equal(H.of(cid).sid,sovereign.sid);
  assert.ok(SV.takeBack(guest,{over:"done"}));
  assert.equal(guest.inCar,car);
  C.player.pos.x+=200;
  advance("going"); advance(null);
  assert.equal(cars.size,0);
  assert.equal(posted.size,0);
  assert.equal(court,false);
  assert.ok(!SV.guest() && !SV.ped() && !SV.plan());
  assert.equal(world.stateVisit.done.at(-1)?.cid,cid);
  assert.equal(world.stateVisit.done.at(-1)?.role,role);
  assert.equal(releases,frontier && !role ? 2 : 0,"one release per borrowed mayor");
  assert.ok(!mayor.inCar && !mayor._headOf && !mayor._presGuest && mayor.pos.x===420);
  console.log("PASS",frontier?"Frontier":"Gang City",role||"head of state","arrival, greeting, reception, return");
}
for (const role of [null,"minister","envoy"]) for (const frontier of [false,true]) arrival(frontier,role);
