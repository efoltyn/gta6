// A real relay and native swept rounds. The test supplies the two airplane
// poses so it can check misses and late copies without a renderer.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const rooms = createRequire(import.meta.url)("../src/net/rooms.js");
const THREE = createRequire(import.meta.url)("../src/vendor/three.r187.js");
const code = ["net/net", "city/airfight", "net/netair"].map(file =>
  readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8")).join("\n");
let now=500;
const relay=rooms.makeRelay();
function pilot(id, z) {
  const pos={x:0,y:130,z}, c={pos, vx:0,vy:0,vz:100,armed:true};
  const damage=[], packets=[], remotes=[], stats={traces:0};
  const C={game:{mode:"city",wanted:0},player:{pos,_aircraft:c},
    netRemoteList:out=>out.push(...remotes),netRemoteActor:i=>remotes.find(r=>r.id===i),
    cityIsFighter:craft=>craft===c,cityPlayerAircraftDamage:dmg=>damage.push(dmg),
    roundStreak:()=>stats.traces++};
  vm.runInNewContext(code,{window:{CBZ:C},THREE,performance:{now:()=>now}});
  const n=C.net;
  n.id=id;n.hostId=1;n.active=true;
  n.players.set(1,{});n.players.set(2,{});
  function receive(m){for(const fn of n._evHandlers[m.e]||[])fn(m);}
  const socket=relay.join({close(){},buffered:()=>0,send:s=>{
    const m=JSON.parse(s);
    if(m.t==="ev"){packets.push(m);receive(m);}
  }});
  socket.message(JSON.stringify({t:"hello",name:"pilot"+id}));
  n.ws={readyState:1,send:s=>socket.message(s)};
  function tick(dt) {pos.x+=dt*c.vx;pos.z+=dt*c.vz;C.airFight.step(dt);}
  return {C,c,pos,damage,stats,packets,remotes,receive,tick};
}
function pose(id,z,type){
  const p={x:0,y:130,z,n:now,v:100};
  return {id,fly:{type,up:now,q:[0,0,0,1]},carWay:{last:()=>p},way:{last:()=>p}};
}
const owner=pilot(1,0), guest=pilot(2,108);
const target=pose(2,108,"b2_spirit"), fighter=pose(1,0,"f35");
owner.remotes.push(target);guest.remotes.push(fighter);
const shot={x:0,y:130,z:8,dx:0,dy:0,dz:1,vz:100,mine:true,spread:0,dmg:9999};
const fire=()=>owner.C.airFight.fire(shot);
fire();
const packet=guest.packets[0];
assert.equal(packet.id,1);assert.equal(packet.to,2);
assert.equal(packet.dmg,undefined);
guest.receive(packet);
assert.equal(guest.C.airFight.live().rounds,1);
guest.tick(.06);
assert.deepEqual(guest.damage,[]);
guest.tick(.041);
assert.deepEqual(guest.damage,[18]);
guest.receive(packet);
assert.equal(guest.C.airFight.live().rounds,0);
// Reliable and quick can reorder. A shot received twice still flies once.
fighter.fly.type="jet";
guest.receive({...packet,s:3});guest.receive({...packet,s:2});guest.receive({...packet,s:3});
assert.equal(guest.C.airFight.live().rounds,2);
guest.tick(.16);
assert.deepEqual(guest.damage,[18,18,18]);assert.ok(guest.stats.traces>0);
assert.equal(owner.packets.length,0);
function rejected(update){
  guest.receive({...packet,s:31,...update});
  assert.equal(guest.C.airFight.live().rounds,0,JSON.stringify(update));
}
for(const bad of [{id:3},{id:2},{to:1},{n:now-500},{s:1.3},{ai:1},{b:[null]},
  {b:[0,1300,80,0,0,-11000]},{b:[0,1300,80,0,0,4000]},{b:[20000,1300,80,0,0,11000]}])rejected(bad);
fighter.fly.type="b2_spirit";rejected({});fighter.fly.type="f35";
guest.c.onGround=true;rejected({});guest.c.onGround=false;
guest.C.player._aircraft=null;rejected({});guest.C.player._aircraft=guest.c;
// A crossing aircraft can fly through a shot entirely in one long frame.
guest.pos.z=108;guest.pos.x=-18;guest.c.vx=180;
guest.receive({...packet,s:4});guest.tick(.18);
assert.equal(guest.damage.length,4);
// The cannon is not hitscan. A real miss, then leaving the seat in flight.
guest.c.vx=0;guest.pos.x=15;guest.pos.z=108;
guest.receive({...packet,s:5});guest.tick(.18);guest.tick(1);
assert.equal(guest.damage.length,4);
guest.pos.x=0;guest.pos.z=108;
guest.receive({...packet,s:6});guest.C.player._aircraft={...guest.c};guest.tick(.14);
assert.equal(guest.damage.length,4);
guest.C.player._aircraft=guest.c;
owner.C.airFight.clear();
// Host AI can fire at a wanted pilot but not at the host's own aircraft.
owner.C.armyHunt={fugitive:()=>({id:2,actor:target})};
owner.C.netWanted=guest.C.netWanted=()=>5;
guest.pos.z=108;
owner.C.airFight.fire({...shot,mine:false,by:{}});
const ai=guest.packets.at(-1);
assert.equal(ai.ai,1);guest.receive(ai);
guest.tick(.11);
assert.deepEqual(guest.damage,[18,18,18,18,5]);
owner.pos.z=108;owner.tick(.01);owner.tick(.11);
assert.deepEqual(owner.damage,[]);
owner.C.netWanted=()=>5;
owner.receive({...ai,id:2,to:1});assert.equal(owner.C.airFight.live().rounds,1);
// Saturated or stale input cannot grow the pool unbounded.
now+=250;
for(let s=70;s<95;s++)guest.receive({...packet,s});
assert.equal(guest.C.airFight.live().rounds,5);
guest.C.airFight.clear();
now+=100;guest.receive({...packet,s:7});assert.equal(guest.C.airFight.live().rounds,0);
now+=400;guest.receive({...packet,s:100});assert.equal(guest.C.airFight.live().rounds,0);
console.log("Cannon flight, owner damage, crossing, misses, exits, old and reordered shots, wanted AI and rate limit passed.");

// A guest may opt into a direct copy with a second guest. Only a player
// projectile may use this route, tagged with the introduced peer's ID.
{
  const sent=[], received=[], ch={label:"play",readyState:"open",bufferedAmount:0,
    send:data=>sent.push(JSON.parse(data))};
  const mod={exports:{}};
  vm.runInNewContext(readFileSync(new URL("../src/net/rooms.js",import.meta.url),"utf8"),{
    module:mod,setTimeout(){},clearTimeout(){},RTCPeerConnection:class{
      createDataChannel(){return ch} async setLocalDescription(){} close(){}
    }
  });
  const links=mod.exports.shortcuts({readyState:1,send(){},_in:m=>{if(links.receive(m))received.push(m)}});
  const shot={t:"ev",e:"airgun",to:3,s:40,n:105,b:[0,100,0,0,0,11000]};
  links.send(shot);assert.equal(sent.length,0);
  links.set(true,2);links.receive({t:"link",id:3,start:true});
  links.send({...shot,to:4});links.send({...shot,ai:1});links.send({...shot,b:[]});
  links.send(shot);assert.equal(sent.length,1);
  const copy={...sent[0],to:2,id:1};
  ch.onmessage({data:JSON.stringify(copy)});
  assert.equal(received.length,1);assert.equal(received[0].id,3);
  links.set(false,2);
  assert.equal(links.receive({...copy,id:3}),false);
  links.send(shot);assert.equal(sent.length,1);
}
