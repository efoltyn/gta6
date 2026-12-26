// Exercise models using the same lazy loader and unitDrive as the game.
// node tools/test-fighter-models.mjs [--frontier] [--phone]
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";
const args=process.argv;
const game=loadGame({frontier:args.includes("--frontier"),device:args.includes("--phone")?"phone":"desktop"});
const {CBZ:C,THREE:T}=game;
const ids=["harrier","f16","f15","rafale","f35"];
C.studio||={}; C.studio.root="src/"; C.loopHold=true;
C.game.mode="city";
const pending=C.milModels.load(ids);
for(let k=0;k<120&&!ids.every(C.milModels.has);k++) await game.play(1);
await pending;
const log=(...s)=>process.stdout.write(s.join(" ")+"\n");

function geometry(group) {
  const box=new T.Box3();
  let draws=0,tris=0,bytes=0;
  const used=new Set();
  group.updateMatrixWorld(true);
  group.traverseVisible(m=>{
    if(!m.isMesh)return;
    const g=m.geometry;
    if(!used.has(g)) {
      used.add(g);
      for(const attr of Object.values(g.attributes)){
        assert(attr.array.every(Number.isFinite),m.name+" invalid attribute");
        bytes+=attr.array.byteLength;
      }
      bytes+=g.index?.array.byteLength||0;
    }
    tris+=(g.index||g.attributes.position).count/3;
    draws++;
    const p=g.attributes.position, v=new T.Vector3();
    for(let i=0;i<p.count;i++)box.expandByPoint(v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld));
  });
  return {draws,tris,bytes,min:box.min,max:box.max};
}

for(const id of ids) {
  assert(C.milModels.has(id),id+" registered");
  const made=C.milModels.build(id), sibling=C.milModels.build(id);
  const {group:g,rig,veh}=made, ud=g.userData, r=rig.state;
  const test=(ok,name)=>assert(ok,id+": "+name);
  test(!ud.pilot.visible,"empty while parked");
  const parked=geometry(g);
  const dims=ud.aircraftDims;
  test(Math.abs(parked.max.x-parked.min.x-dims.span)<.11,"span");
  test(Math.abs(parked.max.z-parked.min.z-dims.length)<.07,"length");
  test(Math.abs(parked.max.y-dims.height)<.04,"fin height");
  test(parked.draws<=24 && parked.tris<12500,"parked draw/triangle budget");
  test(parked.bytes<700*1024,"parked geometry budget");
  rig.setGear(0);
  test(r.gearK===0 && geometry(g).min.y>.55,"airborne gear start");
  rig.setGear(1);
  test(r.gearK===1,"runway gear start");
  log(id,"parked",JSON.stringify(parked));
  test(Math.abs(parked.min.y)<.015,"wheel contact");
  const spec=C.cockpitSpec({group:g,airClass:"jet",displayName:made.name});
  test(spec.id==="fighter"&&spec.eyeSource==="anchor","cockpit");
  const meshes=[];
  g.traverseVisible(m=>{if(m.isMesh&&!m.material.transparent)meshes.push(m);});
  const {x,y,z}=spec.eye;
  for(const slope of [0,-.055,-.087]) {
    const hit=new T.Raycaster(new T.Vector3(x,y,z),new T.Vector3(0,slope,1).normalize(),.025,10).intersectObjects(meshes,false)[0];
    test(!hit,"forward sight line "+slope+" "+hit?.object?.parent?.name);
  }
  const drive=(params,n=1)=>{
    for(let i=0;i<n;i++)C.milAirDrive(g,{thr:1,agl:100,speed:180,pilot:"player",gear:0,...params},1/60);
    test(!veh._animErr,"animation did not throw");
  };
  const jump=id==="harrier";
  drive({agl:0,gear:1,afterburner:1,vector:1},30);
  if(jump) {
    test(!r.engine,"no afterburner on bypass engine");
    test(r.wash.every(m=>m.visible&&m.material.opacity<.25),"duct flow");
    const forward=new T.Vector3(0,0,-1);
    for(const key of ["bypass1","bypass-1","hot1","hot-1"]){
      test(forward.clone().applyQuaternion(r.nodes[key].quaternion).y<-.999,"downward nozzle "+key);
    }
  } else {
    test(r.ab.visible&&r.abK>.99,"afterburner in takeoff roll");
    test(!sibling.rig.state.ab.visible,"independent instance");
    const tail=geometry(r.ab);
    test(tail.min.z>=-17 && tail.max.z-tail.min.z<6.6,"no detached flame behind aircraft");
    test(tail.draws===1,"one plume draw");
    test(r.ab.geometry.attributes.color.itemSize===4,"graded burner alpha");
    test(r.ab.geometry===sibling.rig.state.ab.geometry,"shared plume geometry");
    log(id,"burner",tail.draws,"draws",tail.min.z.toFixed(3),"to",tail.max.z.toFixed(3));
    drive({afterburner:0});
    test(!r.ab.visible&&r.ab.material.opacity===0&&r.abK===0,"no plume at dry power");
  }
  drive({thr:.73,afterburner:0,vector:0},130);
  test(r.gearK===0,"retract");
  test(sibling.rig.state.gearK===1,"independent gear");
  if(jump)test(r.vector===0&&r.nodes.hot1.rotation.x===0,"forward thrust");
  if(id!=="f35")test(r.nodes.body.children[0].geometry===sibling.rig.state.nodes.body.children[0].geometry,"shared body");
  if(id!=="f35"){
    test(geometry(g).min.y>.55,"wheels fully stowed");
    const {canopy}=r.nodes;
    ud.canopyPose(1);
    test(jump?canopy.position.z<z-2:canopy.rotation.x<-.4,"open canopy");
    ud.canopyPose(0);
    test(Math.abs(canopy.position.z-z+1.64)<.01&&canopy.rotation.x===0,"close canopy");
    g.rotation.set(0,.12,.29);
    drive({thr:.5});
    test(r.nodes.flap1.rotation.x*r.nodes["flap-1"].rotation.x<0,"opposite flaperons");
    test(Math.abs(r.nodes.rudder1.rotation.y)>.01,"rudder");
    for(let i=0;i<4;i++) {
      const p=C.milAirPoint(g,"rail",i,new T.Vector3());
      test(p.distanceTo(r.stores[i].getWorldPosition(new T.Vector3()))<.001,"rail position");
      test(C.milAirFire(g,"rail",i)&&!r.stores[i].visible,"missile leaves rail");
    }
    rig.rearm();
    test(r.stores.every(m=>m.visible),"rearm");
  }
  drive({gear:1,thr:0,afterburner:0},160);
  test(r.gearK===1&&!r.abK,"gear down and idle");
  if(jump)test(r.wash.every(m=>!m.visible),"no wash on shutdown");
}
