// Test the live work queue without a renderer. Long, higher-priority
// builders must not keep canceled portrait or vehicle jobs alive.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/core/loop.js",import.meta.url),"utf8");
const body=source.slice(source.indexOf("  const piecesQ ="),source.indexOf("  CBZ.stepLoadStats"));
const C={}, marks=[];
let time=0;
const {queue,pump}=Function("CBZ","performance",'"use strict";let load=0;'+body+';return {queue:piecesQ, pump:pieces};')(C,{now:()=>time});
const big=C.inPieces((function*(){while(true){time+=.5;yield;}})(),{soon:true,name:"far car"});
const stale=[];
for(let i=0;i<500;i++){
  const job=C.inPieces((function*(){yield;return i;})(),{name:"a walker's clothes",ms:()=>2});
  stale.push(job);
  if(i%2) job.drop();
  else assert.equal(job.finish(),i);
}
assert.equal(queue.length,1);
for(const job of stale){
  assert(job.done && !job.it && !job.ms);
  job.drop();
  assert.equal(job.finish(),job.value);
}
assert.equal(queue[0],big);
const reentrant=C.inPieces((function*(){reentrant.drop();yield;throw Error("canceled");})());
reentrant.first(1,-1);
pump(0,{boundary:(...entry)=>marks.push(entry)});
assert.equal(queue.length,1);
assert(!reentrant.busy && reentrant.done && !reentrant.it);
assert.equal(queue[0],big);
big.drop();
const tail=C.inPieces((function*(){yield;return 42;})(),{name:"a face"});
pump(0,{boundary:(...entry)=>marks.push(entry)});
assert.equal(tail.finish(),42);
assert.equal(queue.length,0);
assert(marks.some(x=>x[0]===3 && x[1]==="a face" && x[2]===1));
console.log("PASS 500 canceled or finished jobs released, priority and nested cancellation preserved");
