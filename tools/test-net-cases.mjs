// Real room relay, three independent city clients, deterministic reliable queues.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const script = name => readFileSync(new URL("../src/net/"+name+".js",import.meta.url),"utf8");
const rooms = {module:{exports:{}}};
vm.runInNewContext(script("rooms"),rooms);
// Use the game's item and ignition code with a stub renderer. Only the
// explosion damage and inventory backing store are replaced for this relay.
const cars=script("../city/vehicles");
const item=cars.slice(cars.indexOf("CBZ.carBomb = (function"),cars.indexOf("// ---- enter / exit ----",cars.indexOf("CBZ.carBomb = (function")));
for(const frontier of [false,true]){
  const relay=rooms.module.exports.makeRelay(),queue=[],errors=[],dispatch=[];
  const flush=()=>{while(queue.length)queue.shift()();};
  function client(name){
    const sent=[],ticks=new Map(),remotes=new Map(),blasts=[];
    let stock=6;
    class Socket {
      readyState=1;
      link=relay.join({send:s=>queue.push(()=>this.onmessage({data:s})),buffered:()=>0,close:()=>this.close()});
      send(s){sent.push(JSON.parse(s));this.link.message(s);}
      close(){this.link.gone();this.readyState=3;this.onclose();}
    }
    const g={mode:"city",state:"playing",cityWorld:{},wanted:0};
    const C={FRONTIER:frontier,game:g,player:{pos:{x:0,y:0,z:0}},onAlways:(o,f)=>ticks.set(o,f),onUpdate(){},
      cityCars:[],city:{note(){}},cityPoliceDispatch:(x,z,o)=>dispatch.push(o),
      cityCrime:(n,o)=>g.wanted=o.type==="police-bomb"?4:3,cityReport:()=>g.wanted=2,cityBust:()=>g.busted=true,
      cityEcon:{count:()=>stock,add:()=>++stock,take:()=>stock>0&&stock--},
      netRemoteActor:id=>{
        if(!remotes.has(id))remotes.set(id,{netId:id,netKind:"player",pos:{x:0,y:0,z:0}});
        return remotes.get(id);
      }};
    const env=vm.createContext({CBZ:C,location:{protocol:"http:",host:"example.invalid"},
      console:{error:(...a)=>errors.push(a),log(){},warn(){}},performance,WebSocket:Socket,addEventListener(){},setInterval(){},setTimeout(){},
      THREE:{Vector3:class{},Matrix4:class{},Frustum:class{}},g,wakeCar(){},explodeCar(c){c.dead=true;blasts.push(c.nid);}});
    env.window=env;
    vm.runInContext(item,env);
    for(const f of ["net","networld","netcases"])vm.runInContext(script(f),env,{filename:f});
    const net=C.net;net.connect({name});net.ws.onopen();flush();
    return {net,C,g,sent,blasts,stock:()=>stock,tick:()=>ticks.get(61.12)(.05)};
  }
  const h=client("host"),a=client("A"),b=client("B"),id=x=>x.net.id;
  assert(a.net.individualHeat&&b.net.individualHeat);
  const car=n=>({pos:{x:n===8?90:2,y:0,z:0},nid:n,_fleetId:"test-"+n});
  const set=h.C.cityCars=[car(1),car(2),car(3),car(4),car(8)];
  // The owner reserves the car after the old driver leaves and before the
  // new one sits. A late grant must not pull a guest off another door.
  const reserved = car(6);
  set.push(reserved);
  h.C.boarding = {playerCar:()=>reserved};
  b.net.sendEv({e:"carReq",to:id(h),nid:6});flush();
  assert(set.includes(reserved));
  h.C.boarding = null;
  b.C.player._doorArc = true;
  let returned = 0, grabbed = 0;
  h.C.cityMakeCar=()=>{returned++;return {};};
  b.C.cityMakeCar=()=>{grabbed++;return {};};
  b.net.sendEv({e:"carReq",to:id(h),nid:6});flush();
  assert(!set.includes(reserved) && returned===1 && grabbed===0);
  b.C.player._doorArc=false;
  assert(a.C.carBomb.plant(car(1)));assert(b.C.carBomb.plant(car(1)));flush();
  assert.equal(a.stock(),5);assert.equal(b.stock(),6);assert.equal(set[0]._carBomb.owner,id(a));
  a.C.netPlantCarBomb(car(8));flush();assert.equal(a.stock(),5);
  assert(a.C.carBomb.plant(car(2)));
  queue.shift()();queue.shift()();assert.equal(a.stock(),4);
  set[1].v=5;flush();assert.equal(a.stock(),5);assert(!set[1]._carBomb);set[1].v=0;
  for(const n of [2,3,4]){assert(a.C.carBomb.plant(car(n)));flush();}
  assert.equal(a.stock(),2);
  const suspect=h.C.netRemoteActor(id(b));
  let identified;
  h.C.cityTagWitnesses=(x,z,s,t,r)=>identified=r;
  assert(b.C.netIncident("armed-robbery",0,0,120));flush();h.tick();
  assert.equal(dispatch.length,0);assert.equal(identified,suspect);
  h.C.netReport(suspect,120,"armed-robbery",0,0);flush();h.tick();
  assert.equal(dispatch.length,1);assert.equal(dispatch[0].actor,suspect);
  assert.equal(b.g.wanted,2);assert.equal(a.g.wanted,0);
  b.net.sendEv({e:"carReq",to:id(h),nid:1});flush();
  assert.deepEqual(h.blasts,[1]);assert.equal(a.g.wanted,4);
  for(const c of set.slice(1,4)){assert(h.C.carBomb.start(c));assert(!h.C.carBomb.start(c));}
  flush();h.tick();
  assert.equal(h.C.netWanted(id(a)),4);assert.equal(h.C.netWanted(id(b)),2);assert.equal(h.g.wanted,0);
  assert.equal(dispatch.length,2);assert.equal(dispatch[1].suspectId,id(a));assert.deepEqual(h.blasts,[1,2,3,4]);
  h.net.sendEv({e:"to",id:id(b),d:{t:"world",w:5,n:100,cr:[],pd:[],cp:[]}});flush();
  assert.equal(b.g.wanted,2);assert.equal(h.C.netFugitives().length,2);
  // The host's infantry rig stays on the ground when this guest takes off.
  // Dispatch must follow the airframe, respect terrain and forget a stale pilot.
  const pilot=h.C.netRemoteActor(id(a));
  pilot.driving=true;pilot.carWay={last:()=>({x:29,y:130,z:70,v:143})};
  pilot.fly={type:"b2_spirit",up:performance.now(),motion:{vx:141,vy:6,vz:-8}};
  pilot.carVis={parent:{},position:{x:40,y:135,z:69}};
  const quarry=()=>h.C.netFugitives().find(q=>q.id===id(a));
  const flight=quarry().flight;
  assert(flight.airborne&&flight.remote&&flight.fastAir);
  assert.deepEqual([quarry().x,flight.y,quarry().z,flight.vx,flight.vy,flight.vz],[40,135,69,141,6,-8]);
  h.C.floorAt=()=>130;assert.equal(quarry().flight,null);
  h.C.floorAt=()=>0;pilot.fly.up-=1000;assert.equal(quarry().flight,null);
  pilot.driving=false;pilot.fly=pilot.carVis=pilot.carWay=null;
  assert.equal(quarry().x,0);
  const count=()=>[h,a,b].reduce((s,x)=>s+x.sent.length,0),before=count();
  for(let i=0;i<300;i++){h.tick();a.tick();b.tick();flush();}
  assert.equal(count(),before);assert.equal(dispatch.length,2);
  h.C.netCuff({pos:{x:1,z:0},sees:true},suspect);flush();
  assert(b.g.busted);assert(!a.g.busted&&!h.g.busted);assert.equal(h.C.netFugitives().length,1);
  b.g.cityMasked=true;
  b.C.netIncident("sensor",2,0);flush();assert.equal(dispatch.length,3);
  assert(dispatch[2].alarm&&!dispatch[2].actor);assert.equal(h.g.wanted,0);
  a.net.ws.close();flush();assert.equal(h.C.netFugitives().length,0);assert.deepEqual(errors,[]);
  console.log({frontier,blasts:h.blasts,dispatch:dispatch.map(d=>[d.suspectId??"unidentified",d.stars??0]),idle:0});
}
