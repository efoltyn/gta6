// A held action can arrive from the pointer and the held-attack update on
// the same frame. A second release must not rewind the two-body animation.
import assert from "node:assert/strict";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";

let tested = 0;
for (const hz of [15, 24, 30, 60, 120]) {
  for (const via of ["grab", "tackle"]) {
    const sim = loadVerbsVM({mode:"city"});
    const C = sim.CBZ, V = C.verbs;
    const phases = [];
    C.playLog = { verb: (kind, phase) => { if (kind==="throw") phases.push(phase); } };
    sim.world();
    const b = sim.actor({x:0,z:.78,yaw:Math.PI,bot:true});
    const a = C.player;
    a.pos.set(0,0,0);
    C.playerChar.group.position.copy(a.pos);
    C.playerChar.group.rotation.set(0,0,0);
    C.cam={yaw:Math.PI,pitch:0};
    const step = () => { C.animChar(C.playerChar,0,1/hz); sim.frame(1/hz); };
    for(let n=0;n<5;n++) step();
    const hold=V[via](a,b,{struggle:0});
    assert(hold);
    const ready=via==="grab"?"hold":"contact";
    for(let n=0;n<hz*3 && hold.phase!==ready;n++) step();
    assert.equal(hold.phase,ready);
    assert.equal(V.release(hold,"throw"),true);
    const flight=V.sessionOf(a);
    assert.equal(flight.verb,"throw");
    let accepted=0;
    for(let n=0;n<2*hz;n++){
      const current=V.sessionOf(a);
      if(current){
        if(V.release(current,"throw")) accepted++;
        if(V.throw(a,b)) accepted++;
      }
      step();
    }
    assert.equal(accepted,0,`${via} at ${hz} Hz accepted another throw during the same animation`);
    assert(flight.done);
    assert.equal(phases.filter(ph=>ph==="drive").length,1);
    assert.equal(phases.filter(ph=>ph==="outcome").length,1);
    assert.deepEqual(sim.errors,[]);
    tested++;
  }
}
console.log("PASS",tested,"repeated throw sequences");
