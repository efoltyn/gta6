// Run the real order-11 controller and the real mountain height sampler.
// No renderer, traffic or foliage. Only the rider's keys are scripted.
// node tools/test-mountain-bikes.mjs [--phone] [--city]
import {loadGame} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
const log = console.log.bind(console);
const frontier = !process.argv.includes("--city");
const G = loadGame({frontier,device:process.argv.includes("--phone")?"phone":"desktop"});
const {CBZ:C, THREE:T} = G, P=C.player, F=C.frontier;
C.game.mode="city"; C.game.state="playing";
const ground=(x,z)=>frontier ? F.height(x,z) : 0;
const A=C.city.arena={root:new T.Group(),minX:-7000,maxX:7000,minZ:-5000,maxZ:5000,roads:[],lots:[],shopLots:[],groundHeightAt:ground};
C.scene.add(A.root);
C.cityWorldEnsure();
C.city.note=()=>{};
C.carAudio=null;
C.floorAt=ground; C.groundAt=ground;
const drive=C.updaters.find(u=>u.order===11&&String(u.fn).includes("carDynamics")).fn;
const bikes=C.phoneApps.carvanaList("all").filter(o=>o.body==="motorcycle");
assert.ok(bikes.length>=4);
const erase=car=>{
  if(P.driving)C.cityExitVehicle();
  assert.equal(car.group.userData.carVisual.userData.leanRider.visible,false);
  car.group.parent?.remove(car.group);
  C.cityCars.splice(C.cityCars.indexOf(car),1);
};
const start=(name,x,z,heading)=>{
  P.pos.set(x,ground(x,z),z);P.dead=false;
  const car=C.cityAddParkedCar(x,z,heading,{modelName:name,force:true});
  const vis=car.group.userData.carVisual;
  assert.equal(car.model.name,name);
  assert.equal(vis.userData.leanRider.visible,false);
  assert(C.cityEnterVehicle(car,{instant:true}));
  assert.equal(vis.userData.leanRider.visible,true);
  assert.equal(vis.userData.playerWheels.length,2);
  assert.equal(C.cityCarDynamics(car).wheelbase,1.42);
  return car;
};
for (const item of bikes) {
  const m=C.cityEcon.carByName(item.name);
  assert.equal(m.value,item.price); assert(existsSync(item.photo));
  const car=start(m.name,0,0,Math.PI/2);
  const vis=car.group.userData.carVisual;
  let draws=0;
  vis.traverseVisible(o=>{if(o.isMesh)draws++});
  C.keys.w=true;C.keys.a=false;
  for(let i=0;i<100;i++) drive(1/60);
  C.keys.a=true;
  for(let i=0;i<25;i++) drive(1/60);
  log(item.name,{draws,lean:vis.rotation.z,angle:car.heading-Math.PI/2});
  assert(vis.rotation.z<-.02 && car.heading>Math.PI/2);
  erase(car);
}
// Purchase through a kerb delivery, using a single real road record.
P.pos.set(0,0,0); C.game.cash=50000; C.game.cityBank=0;
const oldRoads=C.roadsNear;
C.roadsNear=()=>A.roads;
const id="pro:Summit 450 Enduro";
assert.equal(C.phoneApps.carvanaBuy(id,"here").ok,false);
assert.equal(C.game.cash,50000);
A.roads.push({x:0,z:45,w:18,len:330,vertical:false});
const sale=C.phoneApps.carvanaBuy(id,"here");
log(sale); assert(sale.ok);
assert.equal(C.game.cash,41300);assert.equal(C.cityCars.at(-1).model.name,"Summit 450 Enduro");
const sold=C.cityCars.at(-1); P.pos.copy(sold.pos); assert(C.cityEnterVehicle(sold,{instant:true}));erase(sold); A.roads.length=0; C.roadsNear=oldRoads;

if(frontier) {
  const x=-760,z=-2120,h=F.height(x,z);
  assert(h>640); assert.equal(C.ground.at(x,z),"snow");
  function run(name,dir,target,hz){
    let harm=0;
    C.cityHurtPlayer=d=>harm+=d;
    const heading=dir*Math.PI/8;
    const c=start(name,x,z,heading);
    let air=0,longest=0,max=0,secs=0,rollback=false;
    for (let i=0;i<hz*120;i++) {
      const a=Math.atan2(Math.sin(heading-c.heading),Math.cos(heading-c.heading));
      C.keys.w=c.v<target-.5; C.keys.s=c.v>target+.5;
      C.keys.a=a>.055; C.keys.d=a<-.055;
      drive(1/hz);
      assert(Number.isFinite(c.pos.y));
      secs=i/hz;
      air = c._offGround ? air+1/hz : 0;
      longest=Math.max(longest,air);
      max=Math.max(max,c.v);
      // The straight north line ends in a snowy bowl and a 57% uphill.
      // Losing traction here should allow the rider to turn or roll back.
      if(dir===8 && secs>30 && c.v<-.1){rollback=true;break;}
      if(!P.driving || c.pos.y<100)break;
    }
    const result={name,dir,target,hz,descent:Math.round(h-c.pos.y),secs:+secs.toFixed(1),air:+longest.toFixed(2),peak:+max.toFixed(1),ejected:!P.driving,rollback,harm};
    log(JSON.stringify(result));
    erase(c);
    return result;
  }
  for (const hz of [30,60]){
    const steady=run("Summit 450 Enduro",10,8,hz);
    const fast=run("Summit 450 Enduro",10,60,hz);
    const east=run("Ridge 900 Rally",2,6,hz);
    assert(!steady.ejected && steady.descent>540 && steady.air>.1);
    assert(fast.ejected && fast.peak>steady.peak && fast.harm>0);
    assert(!east.ejected && east.descent>540);
    const bowl=run("Ridge 900 Rally",8,8,hz);
    assert(!bowl.ejected && bowl.descent>200 && bowl.rollback);
  }
}
log("PASS");
