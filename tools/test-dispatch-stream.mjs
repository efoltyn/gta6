// The radio can send a car across town without building its body in that frame.
// Move the observer to intercept it while the original lot is still unloaded.
import {loadGame,bootCity} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const frontier=process.argv[2]==="Frontier";
const G=loadGame({device:"phone",frontier}),C=G.CBZ;
bootCity(G,{passes:false});
C.game.state="playing";
C.cityPoliceForceReset();
const S=C.cityPrecinctSite(),P=C.player;
function observe(x,z) {
  P.pos.set(x,.12,z);
  C.camera.position.copy(P.pos);
}
const tick=(order,dt)=>C.updaters.filter(u=>u.order===order).forEach(u=>u.fn(dt));
observe(S.x+900,S.z+900);
for(let i=0;i<6;i++)tick(34.94,.3);
const slots=C.cityPoliceFleet().slots;
assert.equal(slots.length,5);
assert.ok(slots.every(s=>s.ready&&s.car._deferred));
const target={pos:{x:S.x+250,y:0,z:S.z+32}};
const t=performance.now();
const call=C.cityPoliceDispatch(target.pos.x,target.pos.z,{suspectId:2,actor:target,stars:2,alarm:true});
const van=C.responseFleet.take(true,target.pos.x,target.pos.z);
const elapsed=performance.now()-t;
const car=call?.unit;
assert.equal(car,slots[0].car);
assert.equal(van,slots[4].car);
assert.ok(car._deferred && van._deferred);
assert.equal(C.cityPoliceFleet().available,3);
const start=car.pos.clone();
for(let i=0;i<45;i++){
  C.now=(C.now||0)+1000/30;
  tick(34.94,1/30);tick(37,1/30);
}
const travelled=car.pos.distanceTo(start);
assert.ok(travelled>0.5);
assert.ok(car._deferred);
observe(car.pos.x+6,car.pos.z+8);
for(let i=0;i<60&&car._deferred;i++)tick(37,1/60);
assert.equal(car._deferred,false);
assert.ok(car.group.children.length>0 && car.group.visible && car._rbBar);
assert.ok(car._crewIn && car._unitResp?.call===call);
assert.equal(car._fleetId,slots[0].id);
assert.equal(C.cityPoliceFleet().available,3);
assert.equal(G.errors.length,0);
G.print("PASS",frontier?"Frontier":"Gang City","cold dispatch ms",elapsed.toFixed(2),"drove m",travelled.toFixed(2),"on approach",car.group.children.length,"parts",car.occ?.seats?.length,"seats");
