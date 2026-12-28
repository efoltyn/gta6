// Check the actual driven meshes in both cities. A paint mark initially
// touching the street should stay almost still on a short rolling step.
// node tools/test-supercar-roll.mjs [--frontier] [--phone]
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes('--frontier'), phone=process.argv.includes('--phone');
const {CBZ:C,THREE:T}=loadGame({frontier,device:phone?'phone':'desktop'});
C.game.mode='city';
const errors=[];
for (const name of ['Vitesse Couronne','Falcone Artiglio','Falcone Vortice']) {
  const model=C.cityEcon.carByName(name), group=C.cityBuildAmbientCarVisual(model);
  const car={group,model,pos:group.position,heading:0,v:0,dims:group.userData.vehicleDims};
  C.scene.add(group);
  C.cityPromotePlayerCar(car);
  const vis=car._playerCarVisual, wheels=vis.userData.playerWheels;
  assert.equal(wheels.length,4);
  let maxSlip=0,maxRadiusError=0;
  for(const yaw of [0,.4,Math.PI/4,2.6]) for(const sign of [1,-1]) {
    const dt=1/60;
    car.v=sign*1.2;car.heading=group.rotation.y=yaw;
    group.position.set(0,0,0);
    for(const w of wheels)w.rotation.set(0,0,w.rotation.z,'YXZ');
    delete vis.userData._wheelR;car._wsHead=yaw;
    group.updateMatrixWorld(true);
    const start=wheels.map(w=>{
      const p=w.getWorldPosition(new T.Vector3());
      p.y-=w.geometry.parameters.radiusTop;
      return {p,local:w.worldToLocal(p.clone())};
    });
    const travel=car.v*dt;
    group.position.set(Math.sin(yaw)*travel,0,Math.cos(yaw)*travel);
    C.cityUpdatePlayerCarVisual(car,dt);
    maxRadiusError=Math.max(maxRadiusError,Math.abs(vis.userData._wheelR-wheels[0].geometry.parameters.radiusTop));
    wheels.forEach((w,i)=>{
      const p=w.localToWorld(start[i].local);
      maxSlip=Math.max(maxSlip,Math.hypot(p.x-start[i].p.x,p.z-start[i].p.z));
    });
  }
  const rates=[];
  for(const hz of [30,60,120]) {
    car.v=75;
    const base=wheels[0].rotation.x;
    for(let i=0;i<hz;i++)C.cityUpdatePlayerCarVisual(car,1/hz);
    rates.push(+(wheels[0].rotation.x-base).toFixed(5));
  }
  process.stdout.write(JSON.stringify({frontier,phone,name,maxSlip,maxRadiusError,rates})+'\n');
  if(maxRadiusError>1e-5)errors.push(name+' heading-dependent radius');
  if(maxSlip>.00015)errors.push(name+' skidding at parking speed');
  if(new Set(rates).size!==1||rates[0]<10||rates[0]>12.601)errors.push(name+' high-speed animation aliasing');
  C.cityDemotePlayerCar(car);
  C.scene.remove(group);
}
// The GLB route has nested wheel nodes and a scaled, reverse-facing root.
// Use asymmetric hub and tyre bounds to catch double AABB transforms.
for (const yaw of [0,.43,Math.PI/4]) {
  const group=new T.Group(),vis=new T.Group(),wheel=new T.Group();
  group.add(vis);vis.add(wheel);group.rotation.y=yaw;
  vis.rotation.y=Math.PI;vis.scale.setScalar(.5);
  const tire=new T.Mesh(new T.CylinderGeometry(.7,.7,.4,20));
  tire.rotation.z=Math.PI/2;wheel.add(tire);
  const hub=new T.Mesh(new T.BoxGeometry(.43,.18,.18));wheel.add(hub);
  assert(Math.abs(C.carWheelTurn(vis,[wheel],.035,1/60)-.1)<1e-6);
}
assert.deepEqual(errors,[]);
