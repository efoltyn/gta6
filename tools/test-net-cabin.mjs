// Real host world packer and guest world renderer, switching roles between
// steps. No sockets. Each packet is copied at the transport boundary.
import {createRequire} from 'node:module';
const {packState,unpackState}=createRequire(import.meta.url)('../src/net/rooms.js');
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';

const frontier = process.argv.includes('--frontier'), device = process.argv.includes('--desktop') ? 'desktop' : 'phone';
const G = loadGame({frontier,device}), {CBZ:C,THREE:T,print} = G, N = C.net;
const root = new T.Group();
C.scene.add(root);
C.city.arena = {root,lots:[],roads:[],shopLots:[],center:{x:0,z:0},groundHeightAt:()=>0};
Object.assign(C.game,{mode:'city',state:'playing',elapsed:35});
C.player.pos.set(4,0,6); C.camera.position.set(4,2,6);
const tick = (order,dt=.1)=>{
  G.clock.skew+=dt*1000;C.now=performance.now();C.wallDt=dt;C.game.elapsed+=dt;
  for (const u of C.always) if (u.order===order) u.fn(dt);
};
const packets=[];
N.active=true;N.id=N.hostId=1; N.feat=[];
N.send = N.sendEv = msg=>packets.push(JSON.parse(JSON.stringify(msg)));
const car = C.cityMakeCar(4,4,0,false,C.cityEcon.carByName('Bison Vista'),.2,0x123456);
if(car._deferred) C.cityMaterializeCar(car);
root.add(car.group);
car.ai=true;car.road={};
const person=(slot,name)=>{
  const char=C.makeCharacter({torso:0x202020,legs:0x202020,arms:0x202020,hair:0x222222,shoes:0x101010,skin:0xcd9577});
  const p={group:char.group,char,pos:char.group.position,name,hp:100,speed:0,inCar:car};
  root.add(p.group);
  const at=C.carSeatPlacement(car,slot);assert(at);
  assert(C.npcLife.attach(p,at.parent,at.anchor));return p;
};
const driver=person('driver','Agent Rossi'), passenger=person('shotgun','Agent Taylor');
car.npcDriver=driver;
const bench={nid:205,group:new T.Group(),pos:new T.Vector3(0,0,0),inCar:true,_swatPassenger:car};
bench.group.visible=false;
C.cityPeds=[driver,passenger];C.cityCops=[bench];C.cityCars=[car];
tick(61,.2);
const seat=packets.splice(0);
const meta=seat.find(m=>m.e==='meta'), state=seat.find(m=>m.t==='world');
assert.deepEqual(meta.peds.find(p=>p.i===driver.nid).ride,[car.nid,'driver']);
assert.deepEqual(meta.peds.find(p=>p.i===passenger.nid).ride,[car.nid,'shotgun']);
assert.equal(state.cp.length,0);
assert.equal(state.pd.length,2);
assert.equal(state.cr.length,1);
assert.equal(state.pd[0][7]||0,Math.round(driver.pos.y*50)/50);
C.player.driving=true;C.player._vehicle=car;
tick(61,.2);
assert.equal(packets.find(m=>m.t==='world').cr.length,0,'a chauffeured player has just one car on the wire');
assert.deepEqual(packets.find(m=>m.e==='meta').peds.find(p=>p.i===driver.nid).ride,[0,'driver']);
const driven=packets.splice(0);
assert(C.carSeats.claim(car,'rearR',C.carSeats.playerOccupant()));
tick(52.1,.3);
const passengerMsg=packets.splice(0).find(m=>m.t==='state');
assert.equal(passengerMsg.cm._seat,'rearR');
const encoded=packState(JSON.stringify(passengerMsg),true);
assert(encoded,'passenger stays on compact wire');
const remoteMsg=JSON.parse(unpackState(encoded));
assert.equal(remoteMsg.cm._seat,'rearR');
C.carSeats.releaseRef(car,C.player);
tick(52.1,.3);
const ownCar=packets.splice(0).find(m=>m.t==='state');
assert(!ownCar.cm._seat);

C.player.driving=false;C.player._vehicle=null;
for(const p of [driver,passenger]){C.npcLife.detach(p);p.inCar=null;}
car.npcDriver=null;car.ai=false;
tick(61,.2);
const exit=packets.splice(0);
for(const p of exit.find(m=>m.e==='meta').peds)assert.equal(p.ride,undefined);
C.cityPeds=[];C.cityCops=[];C.cityCars=[];root.clear();
N.id=2;C.cardUp=true;
function play(msgs){
  for(const m of msgs)for(const f of (m.e?N._evHandlers[m.e]:N._handlers[m.t])||[])f(m);
  for(let i=0;i<4;i++)tick(46.3);
}
play(seat);
const a=C.netPuppetByNid(driver.nid), b=C.netPuppetByNid(passenger.nid);
assert(a?.inCar&&a.inCar===b?.inCar);
const guest=a.inCar;
for(const [p,slot] of [[a,'driver'],[b,'shotgun']]){
  assert.equal(p.group.parent,guest.group.userData.carVisual);
  assert.equal(p._npcAttached.anchor.carSeat,slot);
  assert.equal(p.group.visible,true);
  assert.equal(p.char.sitting,true);
  assert.equal(guest.seatOcc[slot].ref,p);
  assert(!guest.occ?.seats.find(q=>q.slot===slot)?.blob?.visible);
}
play(seat);
assert.equal(C.netPuppetList([]).length,2,'repeat snapshots must keep one rig per rider');
play(exit);
for(const p of [a,b]){
  assert.equal(p.group.parent,root);assert.equal(p.group.scale.x,1);
  assert(!p.inCar&&!p.char.sitting&&!p._npcAttached);
}
play(seat);
play([{e:'meta',gone:[driver.nid,passenger.nid,car.nid]}]);
assert.equal(C.netPuppetList([]).length,0);
assert(!a._npcAttached&&!b._npcAttached);
// The President sits behind a driver who belongs to the host world.
// On a change of vehicle the player's own rig moves to the new wheel.
C.cardUp=false;
N.players.set(1,{id:1,name:'Alex'});
const drive=m=>{
  for(const f of N._handlers.state)f({...m,id:1});
  tick(46.2);return C.netRemoteActor(1);
};
const R=drive(remoteMsg);
assert.equal(R._npcAttached?.anchor?.carSeat,'rearR');
assert(R.group.visible);
C.cardUp=true;play([...driven.filter(m=>m.e==='meta'),state]);
const rd=C.netPuppetByNid(driver.nid);
assert.equal(rd?._npcAttached?.anchor?.carSeat,'driver');
assert.equal(rd.group.parent,R.group.parent);
assert.equal(R._carProxy.seatOcc.driver.ref,rd);
assert.equal(R._carProxy.seatOcc.rearR.ref,R);
play(exit);C.cardUp=false;
drive(ownCar);tick(46.2);
assert.equal(R._npcAttached?.anchor?.carSeat,'driver');
assert.equal(R._carProxy.seatOcc.driver.ref,R);
drive({p:[2,0,4],hp:200,h:0,s:0,n:ownCar.n+100});
assert.equal(R.group.parent,root);
assert.equal(R.group.scale.x,1);
assert(!R._npcAttached&&!R._riding&&!R.char.sitting);
assert.equal(G.errors.length,0);
print('PASS',frontier?'Frontier':'Gang City',device,'driver, passenger, concealed SWAT, one chauffeured car, duplicate packets, exit, cleanup');
