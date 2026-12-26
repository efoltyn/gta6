// Simulated input and moving rigs in a controlled room. Record blast events only.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const phone=process.argv.includes('--phone'),frontier=process.argv.includes('--frontier');
const {CBZ:C,THREE:T,print}=loadGame({device:phone?'phone':'desktop',frontier});
const g=C.game, P=C.player, actors=[],remotes=[],blasts=[],V=T.Vector3;
const update=C.always.find(a=>a.order===53.7).fn,hand=C.always.find(a=>a.order===51.9).fn;
g.state='playing';g.mode='city';g.elapsed=1;g.cityHolstered=true;
P.pos=new V(); P.driving=P.dead=false;
C.camera.position.set(0,1.45,0);C.camera.rotation.set(0,0,0);
let wall=false;
C.city.note=()=>{};
Object.assign(C,{sfx:null,cityCrime:null,cityAlarm:null,cityPostEvent:null,cityShatter:null,
  floorAt:()=>0,worldActors:()=>actors,netRemoteList:list=>list.push(...remotes),clearLineOfFire:()=>!wall,
  detonate:(x,y,z,k)=>blasts.push([k,x,y,z]),contactBreach:(x,y,z)=>blasts.push(['c4',x,y,z])});
const tick=(dt=.1)=>{g.elapsed+=dt;update(dt)};
const spot=(x=0,z=0)=>({stick:'ground',pos:{x,y:.025,z},normal:{x:0,y:1,z:0}});
const place=(...args)=>assert(C.cityMinePlantAt(spot(...args)));
function reset(){
  C.cityClearC4();C.heldItem.clear();g.cityInv={'C4 Charge':6,'Proximity Mine':6};
  P.pos.set(0,0,0);wall=false;actors.length=remotes.length=blasts.length=C.cityCars.length=0;
}
function rig(x,z=0){const group=new T.Group(); C.scene.add(group);group.position.set(x,0,z);return {group,pos:group.position,hp:70};}
const wait=n=>{for(let i=0;i<n;i++)tick()};
reset();place();place(2);place(5);assert(!C.cityMinePlantAt(spot(7)));
assert.equal(C.cityMineCount(),3);assert.equal(C.cityC4Planted(),0);assert(!C.cityC4Detonate());
assert(C.cityC4PlantAt(spot(.2)));assert(C.cityC4Detonate());tick();
assert.equal(C.cityMinePlanted(),3);assert.deepEqual(blasts.map(b=>b[0]),['c4']);
reset();place();const person=rig(-2);actors.push(person);
for(let i=0;i<18;i++){person.pos.x+=.1;tick()}
assert.equal(blasts.length,0);wait(8);assert.equal(blasts.length,0);
person.dead=true;person.pos.x=1;tick();person.dead=false;person.pos.x=.2;wait(2);
wall=true;person.pos.x=1;tick();wall=false;person.pos.y=4;tick();wait(2);
assert.equal(blasts.length,0);person.pos.set(2,0,0);tick();wait(4);
assert.equal(blasts.length,0,'vertical motion through the floor');person.pos.x=1.8;tick();wait(5);
assert.deepEqual(blasts.map(b=>b[0]),['proximity']);
reset();place();wait(23);P.pos.z=1;tick();P.pos.z=5;tick();assert.equal(blasts.length,0);
P.pos.z=1;tick();assert.equal(blasts.length,1,'owner returning');
for(const hz of [12,24,30,60,120]){
  reset();place();let car=rig(-9);C.cityCars.push(car);wait(24);
  for(let i=0;i<hz;i++){car.pos.x+=85/hz;tick(1/hz)}
  assert.equal(blasts.length,1,'crossing car '+hz);
}
reset();place();const remote=rig(4);remotes.push(remote);wait(24);remote.pos.x=2;tick();assert.equal(blasts.length,1);
reset();const carrier=rig(1);const pl=spot(1);pl.stick='car';pl.ref=carrier;
assert(C.cityMinePlantAt(pl));wait(24);assert.equal(blasts.length,0);
carrier.pos.z=1.3;tick();assert.equal(blasts.length,1);assert.equal(blasts[0][3],1.3);
reset();C.cam.pitch=C.cam.yaw=0;hand(.01);
assert(C.heldItem.select('mine'));C.heldItem.use(true);C.heldItem.use(false);
for(let i=0;i<60;i++){hand(1/60);tick(1/60)}
assert.equal(C.cityMinePlanted(),1);assert.equal(C.cityMineCount(),5);assert.equal(C.cityC4Planted(),0);
const obj=C.scene.children.find(o=>o.userData.c4Placed);assert.ok(obj);
assert(Math.abs(obj.position.y-.025)<.002);assert(!C.cityC4Detonate());
const x=rig(0,obj.position.z);actors.push(x);wait(7);x.pos.x=.6;tick();assert.equal(blasts.length,0);
wait(15);x.pos.x=1;tick();assert.equal(blasts.length,1);
place();g.elapsed=0;tick();assert.equal(C.cityMinePlanted(),0);
print({phone,frontier,landing:obj.position.toArray(),motion:true,fastPasses:5});
