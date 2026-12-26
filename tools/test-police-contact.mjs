// node tools/test-police-contact.mjs [--frontier]
// Real precinct, real yacht, normal Contacts call. The second player crosses
// the event boundary in memory. There is no raid, wanted case or incident.
import {loadGame, bootCity} from './lib/city-node.mjs';
import assert from 'node:assert/strict';

const frontier = process.argv.includes('--frontier') || process.argv.includes('Frontier');
let seed = 471;
Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296;
const G = loadGame({device:'phone', frontier, search:'seed=90210'});
const {CBZ:C, THREE:T, print} = G;
bootCity(G, {passes:false, origin:'exec'});
const {phoneApps:app, game:g, player:P, net} = C;
Object.assign(g, {state:'playing', cityHolstered:true});
C.cityMenuOpen = false;
C.cityPoliceForceReset();
const order = (n, dt) => { for (const u of C.updaters) if (u.order === n) u.fn(dt); };
const station = C.cityPrecinctSite();
P.pos.set(station.x+16,.12,station.z+18);
C.camera.position.copy(P.pos);
if (C.slice?.stream && C.streamTick) for (let i=0;i<900 && !C.streamTick(true,40);i++);
order(32.94, .1);
for (let i=0;i<6;i++) order(34.94,.3);
assert.equal(C.cityPoliceFleet().available, 4);
assert(!C.cityWaterAt(P.pos.x, P.pos.z));
assert(!C.yachtRaids.current());
const contact = app.contacts().filter(c => c.kind==='service' && c.name==='Police');
assert.equal(contact.length,1);
const id = contact[0].id;
const land = [], sea = [], outgoing = [];
const dispatch = C.cityPoliceDispatch, assist = C.marinePolice.assist;
C.cityPoliceDispatch = (x,z,opts) => {
  const result = dispatch(x,z,opts);
  land.push({x,z,opts,result});
  return result;
};
C.marinePolice.assist = target => {
  const ok = assist(target);
  sea.push({target,ok});
  return ok;
};
net.sendEv = ev => outgoing.push(ev);
const calls = () => outgoing.filter(e => e.e==='callPolice');
const count = () => land.length + sea.length + calls().length;
function peaceful() {
  assert.equal(g.wanted|0,0);
  assert(!g.busted && !C.yachtRaids.current());
}
function phone(cancel=false) {
  const before = count();
  const dialog = app.call(id);
  assert(dialog?.dialing && dialog.name==='Police');
  // Hold just shy of two seconds. Eight quarter-second ticks would connect.
  for(let i=0;i<7;i++) app._tick(.25);
  app._tick(.24);
  assert(app.conv()?.dialing);
  assert.equal(count(),before);
  if(cancel) {
    assert(app.hangup());
    app._tick(.25);
    assert.equal(app.conv(),null);
    assert.equal(app.log()[0].role,'Cancelled');
    assert.equal(count(),before);
  } else {
    app._tick(.02);
    assert.equal(app.conv()?.state,'done');
    assert.equal(count(),before+1);
    assert.equal(app.log()[0].role,'Position received',app.conv().reply);
    app.hangup();
  }
  peaceful();
}
function verifyLand(i,p) {
  const {x,z,result:call} = land[i];
  assert.equal(x,p.x);
  assert.equal(z,p.z);
  assert(call?.unit && call.unit._unitResp?.call===call,'actual assigned patrol');
  assert(C.cityCars.includes(call.unit));
  assert.equal(call.unit._unitResp.phase,'call');
  assert.equal(call.unit._lawOrigin,C.landAt?.(x,z)||'republic');
  assert.equal(call.suspectId,null);
  assert.equal(call.actor,null);
  assert(!call.unit._pursuit);
  peaceful();
  print('land',i,call.unit._fleetId,x,z,'country',call.unit._lawOrigin,'wanted',g.wanted|0);
}
phone(true);
assert.equal(C.cityPoliceFleet().available,4);
phone();
verifyLand(0,P.pos);
assert.equal(sea.length,0);

// Guest phone uses the relay, never local dispatch. The host resolves its own
// copy of the caller's position. Unsupported senders cannot take a patrol.
Object.assign(net,{active:true, id:2, hostId:1});
const remote = {netId:2, isPlayer:true, netKind:'player',
  pos:new T.Vector3(station.x-18,.12,station.z+18)};
assert(!C.cityWaterAt(remote.pos.x,remote.pos.z));
net.players.set(2,{name:'Caller'});
C.netRemoteActor = who => who===2 ? remote : null;
phone(true);
phone();
assert.equal(land.length,1);
assert.equal(calls().length,1);
const msg = calls()[0];
assert.equal(msg.to,1);
assert(!('x' in msg || 'z' in msg));
function relay(who=2) {
  for (const handler of net._evHandlers.callPolice) handler({...msg,id:who,x:9999,z:9999});
}
relay(); // A guest cannot process another guest's request.
net.id = 1;
relay(99);
remote.loading = true; relay(); remote.loading = false;
remote.dead = true; relay(); remote.dead = false;
const x = remote.pos.x;
remote.pos.x = NaN; relay(); remote.pos.x = x;
assert.equal(count(),2);
relay();
verifyLand(1,remote.pos);
assert.notEqual(land[1].result.unit,land[0].result.unit);
relay(); // duplicate within caller cooldown
assert.equal(land.length,2);
assert.equal(C.netWanted(2),0);
assert.equal(C.netCallPolice(),false);
assert.equal(calls().length,1);
print('guest',msg.e,'host',msg.to,'wanted',C.netWanted(2));
net.active = false;

// Use a real yacht from this city's generated fleet. Keep it stationary so
// the only reason a boat could approach is the completed phone call.
C.spawnCityTraffic(0);
const yacht = C.yachtFleet().find(o => o.key==='yacht46').car;
C.cityWakeCar(yacht);
const spec = C.marineHulls.specFor(yacht), h = spec.helm;
yacht.group.updateMatrixWorld(true);
P.pos.copy(yacht.group.localToWorld(new T.Vector3(h.x,h.y,h.z)));
C.camera.position.copy(P.pos);
assert(C.cityEnterVehicle(yacht,{instant:true}) && P.driving && P._vehicle===yacht);
assert(C.cityWaterAt(P.pos.x,P.pos.z));
assert.equal(C.marinePolice.status(),null);
phone(true);
assert.equal(C.marinePolice.status(),null);
phone();
assert.equal(sea.length,1);
assert.equal(sea[0].target,yacht);
assert(sea[0].ok);
assert.equal(land.length,2);
const first = C.marinePolice.status();
assert(first && first.boats.length===1 && C.cityCars.includes(first.boat));
const range = b => Math.hypot(b.pos.x-yacht.pos.x,b.pos.z-yacht.pos.z);
const start = range(first.boat);
let nearest = start, officers = 0, shots = 0;
const dt = 1/30;
for (let frame=0; frame<30*42; frame++) {
  C.now += dt * 1000;
  g.elapsed += dt;
  order(9.5,dt);
  order(12.76,dt);
  order(33.8,dt);
  order(38.8,dt);
  const q = C.marinePolice.status();
  assert(q && q.boat===first.boat && q.boats.length===1);
  for(const a of q.crew) if(a._tailorJ && !a._tailorJ.done) a._tailorJ.finish();
  officers = Math.max(officers,q.crew.filter(a => a._npcAttached && a.group?.parent===q.boat.group).length);
  assert.equal(q.hits,0);
  shots = Math.max(shots,q.shots);
  nearest = Math.min(nearest,range(q.boat));
}
print('sea',yacht.pos.x,yacht.pos.z,'start m',start,'closest m',nearest,'officers',officers,'shots',shots);
assert.equal(shots,0);
assert.equal(officers,3);
assert(start>100 && nearest<65 && nearest<start*.5);
peaceful();
print('PASS',frontier?'Frontier':'Gang City','local, guest, cancelled, marine assistance');
