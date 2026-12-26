// Interrupt a real prone character's get-up at each stage of the reach.
import assert from "node:assert/strict";
import {loadVerbsVM} from "./lib/verbs-vm.mjs";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const v=loadVerbsVM({mode:"city"}), C=v.CBZ, V=C.verbs, M=C.meleePoses;
vm.runInContext(readFileSync(new URL("../src/systems/verbs_pickup.js",import.meta.url),"utf8"),v.ctx);
for(const hz of [24,60,120])for(const variant of ["back","face"])for(const cancel of [false,true]){
  v.clearActors();v.world();
  const dt=1/hz,a=v.actor({x:0,z:0}),b=v.actor({x:0.1,z:1.05,yaw:Math.PI});
  const step=()=>v.frame(dt);
  for(let i=0;i<12;i++)step();
  b.ko=1;
  M.startFall(b.char,{variant,hold:true,ko:true});
  for(let i=0;i<2*hz&&b.char.fall.phase!=="down";i++)step();
  assert.equal(b.char.fall.phase,"down");
  let calls=0;
  const p=V.takeFrom(a,b,{search:true,onTaken(){calls++}});
  assert(p&&!p.done&&b.char._searchTake===p);
  for(let i=0;i<Math.floor(hz*.1);i++)step();
  M.getUp(b.char);
  assert.equal(b.char.fall.phase,"down");
  if(cancel)p.cancel();
  for(let i=0;i<hz*2&&!p.done;i++){assert.equal(b.char.fall.phase,"down");step()}
  assert.equal(calls,1);assert(p.done&&!b.char._searchTake);
  assert.equal(b.char.fall.phase,"getup");
  for(let i=0;i<3*hz;i++)step();
  assert(!b.char.fall.on);
  assert.deepEqual(v.errors,[]);
  console.log("PASS",hz,variant,cancel?"interrupted":"complete",p.opts.at);
}
