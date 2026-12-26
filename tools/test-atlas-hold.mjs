// Exercise the actual city cargo plane, its doors, deck, payload and pilot seats.
// node tools/test-atlas-hold.mjs [--frontier] [--phone]
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const args = process.argv.slice(2);
const G = loadGame({frontier:args.includes('--frontier'), device:args.includes('--phone')?'phone':'desktop'});
const {CBZ:C, THREE:T} = G;
const root = new T.Group();
C.city.arena = {root, roads:[], lots:[], groundHeightAt:()=>0};
C.scene.add(root);
Object.assign(C,{vehicleRoot:()=>root, cityWaterAt:()=>false, floorAt:()=>0, surfaceTopAt:()=>0,
  cityStorageHangarHit:()=>false, cityStorage:null});
C.game.mode='city'; C.game.state='playing';
C.player ||= {pos:new T.Vector3()};
C.studio ||= {}; C.studio.root='src/'; C.loopHold=true;
const ids=['a400m','m1_abrams','b52','b2_spirit','f35','ah64_apache','uh60_black_hawk'];
const pending=C.milModels.load(ids);
for(let i=0;i<120 && !ids.every(id=>C.milModels.has(id));i++) await G.play(1);
await pending;
const log = (...s)=>process.stdout.write(s.join(' ')+'\n');
const P = C.player;
P.dead=false; P.driving=false; P._aircraft=null; P.pos.set(0,0,-14);
const spawn = (id,z=0,y=0)=>C.citySpawnMilitaryUnit(id,0,z,0,{y});
const r=spawn('a400m'), b=r.group, h=r.hold;
assert(h && !h.inert && !r.collider && h===b.userData.cargoHold);
const step=(order,token)=>C.updaters.find(u=>u.order===order && String(u.fn).includes(token)).fn;
const door=step(55.4,'cancelIfInvalid'), ramp=step(9.4,'tickRamp'), cargo=step(12.7,'H.vehicles');
const dt=1/60;
const tick = n=>{for(let i=0;i<n;i++){ramp(dt); door(dt);}};
const atSill=()=>{
  const p=new T.Vector3(0,1.55,-6.5); C.mpCollide(p,.34,p.y,p.y+1.8); return p.z;
};
const opaque=g=>{
  g.updateMatrixWorld(true);
  const m=[];
  g.traverseVisible(o=>{if(o.isMesh && !o.material.transparent)m.push(o);});
  return m;
};
const ray=(m,from,to,d=10)=>new T.Raycaster(new T.Vector3(...from),new T.Vector3(...to).normalize(),.025,d).intersectObjects(m,false)[0];
assert(atSill()<-6.74,'closed cargo door solid');
h.openRamp();tick(190);
assert(h.open && atSill()===-6.5);
C.milAirDrive(b,{thr:.1,agl:0,gear:1},dt);
assert(b.getObjectByName('a400m-cdoor').rotation.x<-.8);
const mesh=opaque(b);
for(const x of [-1.7,0,1.7])for(const y of [1.74,2.22,3.1,4.1]){
  assert(!ray(mesh,[x,y,-18],[0,0,1],31),'hold obstruction '+x+' '+y);
}
for(const z of [-11.82,-10,-8,-6.45,-6,0,4,9]){
  const ground=C.mpGroundAt(0,z,1.6,0), visual=ray(mesh,[0,3.1,z],[0,-1,0],4);
  assert(visual && Math.abs(ground-visual.point.y)<.05,'plank height at '+z+' '+ground+' '+visual?.point.y);
}
h.closeRamp();tick(190);
let transfers=0;
function board(){
  assert(C.aircraftDoorArc.boardProp(r,()=>{
    transfers++;
    return C.citySpawnFlyableFromProp(r);
  }));
}
board();
let up=0,down=0;
function followArc(ascending){
  for(let i=0;i<540 && C.aircraftDoorArc.active;i++){
    tick(1);
    if(!P._aircraft && P.pos.z>-11.8 && P.pos.z<-6.5){
      const y=C.mpGroundAt(P.pos.x,P.pos.z,1.6,0);
      assert(Math.abs(P.pos.y-y)<.015,'foot misses moving ramp');
      if(ascending)up++; else down++;
    }
  }
  assert(!C.aircraftDoorArc.active,'arc completed');
}
followArc(true);
assert(P._aircraft && up>70 && transfers===1,'walk up to pilot');
tick(190);
assert(!h.open && atSill()<-6.74);
C.cityPlayerAircraftExit();followArc(false);
assert(!P._aircraft && down>70 && P.pos.z < -13,'walk down to apron');
h.openRamp();tick(190);
P.pos.set(0,1.55,1);
board();tick(2);
assert(P._aircraft && transfers===2 && h.phase==='closing','transfer directly from hold');
tick(190);
const tank=spawn('m1_abrams',-5.5,1.55);
assert(!h.latchVehicle(tank),'tracks still on ramp');
tank.pos.z=4; tank.group.rotation.y=.4;
assert(!h.latchVehicle(tank),'turned hull clips sidewall');
tank.group.rotation.y=0;
assert(h.latchVehicle(tank) && !C.colliders.includes(tank.collider));
const straps=b.getObjectByName('Atlas tie-downs');
assert(straps && straps.count===12 && straps.parent===b);
const blocked=new T.Vector3(0,1.55,.01);
C.mpCollide(blocked,.34,1.55,3.35);
assert(blocked.z<-.25,'secured load blocks the aisle');
const overlap=new T.Group();root.add(overlap);overlap.position.copy(tank.pos);
assert(!h.latchVehicle(overlap),'two vehicles cannot share one tie-down position');
root.remove(overlap);
const bag=new T.Group(); root.add(bag);bag.position.set(.5,1.55,11);
assert(h.latchCargo(bag));
b.position.set(203,330,158);b.rotation.set(.16,.77,-.36,'YXZ');cargo(dt);
const lifted=new T.Vector3(0,1.55,4).applyQuaternion(b.quaternion).add(b.position);
assert(tank.pos.distanceTo(lifted)<.001 && tank.group.quaternion.angleTo(b.quaternion)<.001);
assert(bag.position.distanceTo(new T.Vector3(.5,1.55,11).applyQuaternion(b.quaternion).add(b.position))<.001);
b.position.y=0;b.rotation.set(0,.77,0);cargo(dt);
assert(h.release(bag) && h.release(tank) && C.colliders.includes(tank.collider));
assert(Math.abs((tank.collider.minX+tank.collider.maxX)/2-tank.pos.x)<.001,'restored at destination');
assert(!straps.parent && !h.occupants().vehicles);
const clear=new T.Vector3(0,1.55,.01);
C.mpCollide(clear,.34,1.55,3.35);
assert(clear.z===.01,'no ghost wall after load released');
log('Atlas ramp samples' ,up,'in,',down,'out, real tank and bag carried through bank and released');
for (const [id,cls] of Object.entries({a400m:'airliner',b52:'bomber',b2_spirit:'bomber',f35:'fighter',ah64_apache:'heli',uh60_black_hawk:'heli'})){
  const rec=spawn(id),g=rec.group;
  const spec=C.cockpitSpec({group:g,airClass:rec.airClass||(rec.kind==='heli'?'heli':'jet'),displayName:rec.model.name});
  assert.equal(spec.id,cls,id);
  assert.equal(spec.eyeSource,'anchor',id);
  for(const o of [g.userData.pilot,g.userData.cabinShell])if(o)o.visible=false;
  const m=opaque(g), {x,y,z}=spec.eye;
  for (const dy of [0,-.055])assert(!ray(m,[x,y,z],[0,dy,1]),'forward sight line '+id+' '+dy);
  log(id,spec.id,'eye',x,y,z);
}
