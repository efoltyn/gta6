import { makeWorld } from "./lib/security-world.mjs";
import assert from "node:assert/strict";
// A live detail in the Oval Office, then the same guards outdoors.
// Simulate the footstep pose while the actual protection brain is running.
for(const device of ["phone","desktop"]){
 const w=makeWorld({device}), C=w.CBZ;
 const room=C.presidentInteriorRooms().find(r=>r.key==="ovaloffice");
 const {x,z}=room.landmarks.presidentialDesk;
 w.P.pos.set(x+room.approach.nx*1.4,room.floorY,z+room.approach.nz*1.4);
 w.seat.on=true; C.game.state="title"; w.run(.6); C.game.state="playing"; w.run(5);
 for(const outside of [false,true]){
   if(outside){w.P.pos.set(w.site.cx,0,w.site.rect.maxZ+25);w.run(20)}
   const detail=w.det().sort((a,b)=>a.pos.distanceTo(w.P.pos)-b.pos.distanceTo(w.P.pos));
   const guard=detail[0];assert(guard);
   const prior=guard._protIndoor;
   guard.state="fight";guard.rage=w.PA;
   C.cityGuardShot(guard);guard.char.footStep={on:true};
   let conflicts=0;
   for(let i=0;i<24;i++){
     if(i===8)C.cityGuardShot(guard);
     if(i===16)guard.char.footStep.on=false;
     w.tick();
     if(guard.moveOrder||guard.staffPost||guard._secWay||guard._protIndoor)conflicts++;
   }
   console.log({device,outside,prior,conflicts,state:guard.state,detail:detail.length});
   assert.equal(conflicts,0);
   assert(!C.cityGuardReeling(guard));
   guard.rage=null;guard.state="walk";w.run(2);
   assert.equal(C.cityGuardOffPost(guard),false);
   assert.deepEqual(w.errors,[]);
 }
}
