// One real armored car, its two guards, two robbers and host/guest event
// handlers. Run with --frontier and/or --phone to cover deferred cabins.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--phone") ? "phone" : "desktop";
const {CBZ:C, THREE:T, print, errors} = loadGame({frontier,device});
const root = new T.Group(), P = C.player, g = C.game, net = C.net;
const road = {x:141,z:0,vertical:true,len:380,width:12};
Object.assign(g,{mode:"city",state:"playing",elapsed:20,cityHolstered:true});
C.scene.add(root);
C.city.arena = {root,lots:[],roads:[road],shopLots:[],minX:-500,maxX:500,minZ:-500,maxZ:500,groundHeightAt:()=>0};
P.pos.set(0,0,0);
C.cityWorldEnsure();
C.roadPick = () => ({road,x:144,z:0,dirSign:1,lane:3,laneIdx:0,heading:0});
assert(C.cityArmored.spawn());
const car = C.cityArmored.truck();
P.pos.set(145.8,0,.6);
C.playerChar.group.position.copy(P.pos);
C.camera.position.set(148,2,-4); C.camera.lookAt(144,1,0);
C.cityMaterializeCar(car);
const step = (n,t) => C.updaters.find(u => u.order===n && String(u.fn).includes(t)).fn;
const dt = 1/30, sync = step(38,"syncOccupants"), armored = step(54.3,"ensureWraps");
for (let j=0; j<5; j++) { C.now+=1000*dt; sync(dt); armored(dt); }
const crew = car.armoredGuards.slice();
assert.deepEqual(crew.map(p=>p._occSeat.slot),["driver","shotgun"]);
assert(crew.every(p=>p.inCar===car && p.armed && p.ammo>0));

// The host streams the occupied cab without two extra people standing at
// seat-local coordinates. Requesting the car from across town is harmless.
const snapshots = [], packets = [];
const tickNet = C.always.find(t=>t.order===61 && String(t.fn).includes("packInto")).fn;
const guest = {pos:new T.Vector3(),netKind:"player",netId:2,isPlayer:true,way:{last(){return guest.pos;}}};
Object.assign(net,{active:true,hostId:1,id:1,send:m=>snapshots.push(m),hasFeat:()=>false,sendEv:m=>packets.push(m)});
C.netRemoteActor = id => id===guest.netId ? guest : null;
C.wallDt=.12;
tickNet(.12);
const meta = packets.find(m=>m.e==="meta");
assert(meta.cars.some(c=>c.cab===3));
assert.equal(snapshots[0].pd.length,0);
const request = t => net._evHandlers.carReq[0]({id:guest.netId,nid:t.nid});
request(car);
assert(!car.armoredGuardsOut && C.cityCars.includes(car));
assert.equal(packets.at(-1).e,"carDeny");
net.active=false;

function robber(x,z) {
  const p = C.cityMakePed(x,z,()=>.54,{job:"clerk",allowVisibleSpawn:true});
  Object.assign(p,{ammo:20,hp:100,state:"idle",kind:"civilian",controlled:false,
    aggr:.95,fear:0,armed:true,weapon:"Pistol",_holstered:false,cash:50});
  C.cityPeds.push(p); root.add(p.group);
  return p;
}
const gang = [robber(150,1),robber(148,4)], reports = [];
const heist = step(36,"CITY_NPC_HEISTS");
C.cityTagWitnesses = (x,z,m,k,p) => { if (k==="robbery") reports.push(p); };
C.cityPanic = ()=>{};
net.active=true; net.id=guest.netId;
for (let j=0; j<100; j++) heist(1);
assert(!gang[0]._npcJob);
net.active=false; net.id=1;
for (let j=0; j<100 && !gang[0]._npcJob; j++) heist(1);
assert.equal(gang[0]._npcJob,"truck");

// No real shot through cover. Once clear, only the actual shooter gets
// reported. No cash appears and the nearby player receives no heat.
const run = ()=>{ C.now+=1000*dt; for (const p of gang) p.attackCD-=dt; heist(dt); };
C.clearLineOfFire = ()=>false;
for (let j=0; j<20; j++) run();
assert(!car.armoredGuardsOut && !car.armoredCracked);
assert.equal(reports.length,0);
assert(gang.every(p=>p.ammo===20));
C.clearLineOfFire = ()=>true;
for (let j=0; j<80 && !car.armoredGuardsOut; j++) run();
run();
assert(car.armoredGuardsOut && !car.armoredCracked);
assert.equal(g.wanted|0,0);
assert.equal(reports.length,1);
assert(gang.includes(reports[0]) && reports[0].ammo<20);
assert(crew.every(p=>!p.inCar && p.rage===reports[0]));
assert(gang.every(p=>crew.includes(p.rage) && p.cash===50));

// Guest takes the now clear cab, never the host's cash record.
net.active=true; tickNet(.12);
assert(crew.every(p=>snapshots.at(-1).pd.some(row=>row[0]===p.nid)));
assert.equal(packets.at(-1).cars.find(c=>c.i===car.nid).cab,0);
guest.pos.set(146,0,0);
const before = C.cityArmored.snapshot(car);
request(car);
const grant = packets.at(-1);
assert(grant.e==="carGrant" && !C.cityCars.includes(car));
armored(dt);
net._evHandlers.carRel[0]({id:guest.netId,m:grant.m,x:100,z:100,h:1,balance:1});
const returned = C.cityCars.find(c=>c.pos.x===100);
assert.deepEqual(C.cityArmored.snapshot(returned),before);
assert.equal(returned.armoredGuards.length,0);

const occupied = C.cityArmored.make(150,0,0,true);
C.cityMaterializeCar(occupied);
tickNet(.12); guest.pos.set(152,0,0);
request(occupied);
assert.equal(packets.at(-1).e,"carDeny");
assert(occupied.armoredGuardsOut && occupied.armoredGuards.length===2 && occupied.armoredGuards.every(p=>p.rage===guest));
const challenged = C.cityArmored.make(154,0,0,true);
C.cityMaterializeCar(challenged);
const driver = challenged.npcDriver;
const pulled = C.cityPullOccupant(challenged, "driver", gang[0], {all:true});
assert(pulled.length === 1 && pulled[0] === driver);
assert(challenged.armoredGuards.every(p=>!p.inCar && p.rage === gang[0]));
assert.equal(g.wanted | 0, 0);
assert.deepEqual(errors,[]);
print({frontier,device,crew:crew.length,reports:reports.length,balance:before.balance,guestAttempt:true});
