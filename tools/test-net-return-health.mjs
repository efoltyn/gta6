// A stationary shooter receives the other player's resolved health in an
// ordinary state packet. Measure dispatch before simulated one-way transit.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const current=readFileSync(new URL("../src/net/rooms.js",import.meta.url),"utf8");
function run(src,{busy=false,loss=false,active=false,stop=false,legacy=false}={}) {
  let now=0, dropped=0, worlds=0;
  const sends=[], queue=[], seen=[];
  const later=(fn,ms)=>queue.push({t:now+ms,fn});
  const ctx={module:{exports:{}},CBZ:{net:{tune:{}}},setInterval(){},clearInterval(){},
    Uint8Array,DataView,ArrayBuffer,TextDecoder,performance:{now:()=>now},setTimeout:later};
  vm.runInNewContext(src,ctx);
  const R=ctx.module.exports;
  const q={readyState:"open",bufferedAmount:busy?740:0,send(s) {
    if(typeof s==="string")return;
    if(s[0]===0){worlds++;return;}
    const m=JSON.parse(R.unpackState(s));
    if(m.hp===200)return;
    sends.push([now-100,m.n,m.hp]);
    if(loss && !dropped++)return;
    seen.push(now-100);
  }};
  const metadata={eventBytes:1,duelBytes:legacy?0:1,stateGroup:1,stateBytes:1,worldRows:1,worldBytes:1};
  const p=R.twoLines({metadata,peerConnection:{createDataChannel:()=>q},send(){assert.fail("ordered pose");}},()=>{},false);
  p.quick("ok"); if(busy)q.onmessage({data:"slow"});
  const batch=busy?(f,severe)=>later(f,severe?33:9):undefined;
  const move=hp=>p.send(JSON.stringify({t:"state",id:1,p:[4,0,6],h:0,s:0,hp,w:"rifle",n:now}),batch);
  move(200);
  for(let i=0;i<=3;i++)later(()=>p.sendWorld({t:"world",n:now,pd:[[71,2.4,4,0,0,0,100]],cp:[],cr:[]}),100*i);
  later(()=>move(167),100);
  if(stop)later(()=>p.stop(),104);
  if(active)later(()=>move(167),125);
  if(!stop)later(()=>move(167),350);
  while(queue.length){queue.sort((a,b)=>a.t-b.t);const e=queue.shift();now=e.t;e.fn();}
  p.stop();
  if(!stop)assert.equal(worlds,4);
  return {seen,sends};
}
const ref=process.argv.indexOf("--before");
for(const busy of [false,true])for(const loss of [false,true]){
  const before=ref>0&&run(readFileSync(process.argv[ref+1],"utf8"),{busy,loss});
  const after=run(current,{busy,loss});
  assert.equal(after.seen[0],loss?32:0);
  assert.deepEqual(after.sends.slice(0,2),[[0,100,167],[32,100,167]]);
  assert.equal(run(current,{busy,loss,legacy:true}).seen[0],(busy?33:0)+(loss?250:0));
  console.log(JSON.stringify({busy,loss,before,after}));
}
assert.deepEqual(run(current,{active:true}).sends,[[0,100,167],[25,125,167],[250,350,167]]);
assert.deepEqual(run(current,{stop:true}).sends,[[0,100,167]]);
// Reordered duplicate HP samples must not get forwarded back out by the owner.
const R=(await import("../src/net/rooms.js")).default;
const relay=R.makeRelay(), got=[];
const host=relay.join({send:s=>{const m=JSON.parse(s);if(m.t==="state")got.push(m.hp);}});
host.messageObj({t:"hello",name:"host"});
const guest=relay.join({duelBytes:1,send(){}});
guest.messageObj({t:"hello",name:"guest"});
for(const [n,hp] of [[100,200],[200,164],[200,164],[120,192],[250,140]])
  guest.messageObj({t:"state",n,hp,p:[1,0,1]});
assert.deepEqual(got,[200,164,140]);
console.log("Newer motion supersedes retry, stopped links send none, old HP stays old.");
