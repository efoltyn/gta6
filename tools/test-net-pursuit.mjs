import {loadGame,bootCity} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const frontier=process.argv[2]==="Frontier";
const G=loadGame({device:"phone",frontier}),C=G.CBZ,g=C.game;
const A=bootCity(G,{passes:false});
g.state="playing";C.cityPoliceForceReset();
const S=C.cityPrecinctSite?.(),pc=C.cityPoliceStation?.();
G.print("station",S?.x,S?.z,pc?.x,pc?.z,!!C.cityPoliceFleet,C.landAt?.(S?.x,S?.z));
const tick=(order,dt)=>C.updaters.filter(u=>u.order===order).forEach(u=>u.fn(dt));
const p=C.player.pos;
p.set(S.x,.12,S.z+18);C.camera.position.copy(p);
if(C.slice?.stream&&C.streamTick)for(let i=0;i<900&&!C.streamTick(true,40);i++);
tick(32.94,.1);
for(let i=0;i<6;i++)tick(34.94,.3);
const fleet=C.cityPoliceFleet();
G.print("reserve",fleet.available,fleet.slots.map(s=>[s.id,s.ready,s.car?.pos.x,s.car?.pos.z]));
assert.equal(fleet.available,4);
const x=S.x+16,z=S.z+18;
// Actual host. Simulated guest arrivals enter at the same handlers as the
// relay. The shop, item, relay and readable-identity tests run separately.
const net=C.net;
Object.assign(net,{active:true,id:1,hostId:1});
const remotes=new Map([[2,{netId:2,isPlayer:true,netKind:"player",pos:new G.THREE.Vector3()}],
  [3,{netId:3,isPlayer:true,netKind:"player",pos:new G.THREE.Vector3(x,.1,z)}]]);
for(const [id,r] of remotes)net.players.set(id,{name:"G"+id});
C.netRemoteActor=id=>remotes.get(id);
const events=[],calls=[];
net.sendEv=m=>events.push(m);
const send=(id,e,m)=>{for(const f of net._evHandlers[e])f({...m,id,e});};
const sync=()=>C.always.find(u=>u.order===61.12).fn(.1);
const dispatch=C.cityPoliceDispatch;
C.cityPoliceDispatch=(x,z,o)=>{const v=dispatch(x,z,o);calls.push({v,o});return v;};
for(const [i,q] of fleet.slots.entries()){
  if(q.van)continue;
  const c=q.car;c.nid=i+10;
  remotes.get(2).pos.copy(c.pos);
  send(2,"carHold",{n:c.nid,k:i});
  assert.equal(events.at(-1).e,"carPermit");
  send(2,"carAccept",{n:c.nid,k:i,paid:true});
  assert.equal(events.at(-1).ok,true);
}
remotes.get(2).pos.set(S.x+70,.1,S.z+98);
send(3,"caseStatus",{s:2});sync();
const fired=events.filter(m=>m.e==="carFired");
G.print("after call",calls.length,"fires",fired.length,"lost",C.cityPoliceFleet().lost,"available",C.cityPoliceFleet().available);
assert.equal(C.cityPoliceFleet().available,0);
assert.equal(g.wanted||0,0);assert.equal(calls[0].o.actor,remotes.get(3));
assert(fired.every(m=>m.owner===2&&m.police));assert(fired.length>=3);
send(2,"caseStatus",{s:5});sync();
tick(38.74,.5);
const H=C.armyHunt;
assert.equal(H.fugitive()?.id,2);assert.equal(H.columns()[0]?.state,"muster");
assert.equal(g.wanted||0,0);
const target=remotes.get(3);
const cop=C.citySpawnCop(x+1,z,false);
Object.assign(cop,{_fugitive:target,_fugitiveId:3,retarget:0,searchT:0,_post:null,ambient:true,sees:true});
cop.group.rotation.y=-Math.PI/2;
for(let n=0;n<100;n++){
  C.now+=1000/30;tick(35,1/30);
  if(n%20===19)G.print(n,cop.sees,cop.pos.x,cop.pos.z,cop._remoteCuff,cop._losClear,cop.searchT);
  if(events.some(e=>e.e==="caseCuff"))break;
}
G.print("officer",cop.curTarget?.netId,"cuff",events.filter(e=>e.e==="caseCuff").map(e=>e.to),"host wanted",g.wanted);
assert.equal(cop.curTarget?.netId,3);
assert.equal(g.wanted||0,0);assert(!g.busted);
assert.equal(events.find(e=>e.e==="caseCuff")?.to,3);
G.print("PASS",frontier,"the physical response targets only the individual guests");
