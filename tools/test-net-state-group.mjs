// Simulate a congested host sending through the real room relay. Only
// movement may wait. Every datagram must be independently decodable.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import rooms from "../src/net/rooms.js";
const state = (n,id,w="pistol") => ({t:"state",p:[6020+id,.14,-935.27],h:1.27,s:4.5,hp:190,w,aim:1,n,id});
let seed=321,raw=0,total=0;
function random(max) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return Math.floor(seed/4294967296*max);
}
for(let j=0;j<300;j++){
  const frames=[],parts=[];
  let size=1;
  for(let i=0,n=2+random(14);i<n;i++){
    const m=state(1000+random(5000),i+1,["pistol",0,"SMG","Longname-2_2"][random(4)]);
    m.p[2]=(random(300000)-150000)/100;
    if(random(3)===0)m.fly=["b2_spirit",102,13,-18,.083,-.01,.998,0,137];
    const data=rooms.packState(JSON.stringify(m),true);
    if(size+1+data.length>1060)break;
    size+=1+data.length;frames.push(m);parts.push(data);
  }
  const payload=rooms.packGroup(parts,size);
  raw+=size;total+=payload.length;
  assert(payload.length<=size);
  assert.deepEqual(rooms.unpackGroup(payload).map(s=>JSON.parse(s)),frames);
  assert.equal(rooms.unpackGroup(payload.subarray(0,-1)),null);
}
assert(total<raw);
for(const malformed of [[255],[255,0],[255,0,32,0],[255,17,2],[255,255],Array(1100).fill(255)])
  assert.equal(rooms.unpackGroup(Uint8Array.from(malformed)),null);
console.log("300 self-contained mixed bundles,",raw,"->",total,"bytes");

let now=0;
const timers=[];
const ctx={module:{exports:{}},ArrayBuffer,Uint8Array,DataView,TextDecoder,performance:{now:()=>now},
  setInterval(){},clearInterval(){},setTimeout(fn,ms){timers.push({fn,ms});}};
vm.runInNewContext(readFileSync(new URL("../src/net/rooms.js",import.meta.url),"utf8"),ctx);
const R=ctx.module.exports;
function peer(capable=true) {
  const sent=[], firm=[], q={readyState:"open",bufferedAmount:120,send:s=>sent.push(s)};
  const p=R.twoLines({metadata:{stateBytes:1,stateGroup:+capable,eventBytes:1},
    peerConnection:{createDataChannel:()=>q},send:s=>firm.push(s)},()=>{},false);
  p.quick("ok");sent.length=0;
  return {p,sent,firm,q};
}
const relay=R.makeRelay({maxPlayers:8}),owner=relay.join({send(){},close(){}});
owner.messageObj({t:"hello",name:"Owner"});
const peers=Array.from({length:7},(_,i)=>peer(i!==6));
function join(i) {
  peers[i].handle=relay.join(peers[i].p);
  peers[i].handle.messageObj({t:"hello",name:"Guest"+i});
}
function move(n){
  now=n;owner.messageObj(state(now,1));
}
for(let i=0;i<4;i++)join(i);
move(0);move(95);
assert.equal(timers.length,0,"small rooms never wait");
for(let i=4;i<7;i++)join(i);
const welcome=i=>peers[i].firm.find(s=>s.startsWith('{"t":"welcome"'));
const accepted=welcome(0), legacy=welcome(6);
assert.equal(JSON.parse(accepted).stateGroup,1);
assert.equal(JSON.parse(legacy).stateGroup,undefined);
peers[4].q.bufferedAmount=0;
move(100);move(188);
assert.equal(timers.length,0);
for(const p of peers)p.sent.length=p.firm.length=0;
move(193);
peers[1].handle.messageObj(state(194,3));
assert.equal(timers.length,1,"all busy guests share a deadline");
assert.equal(peers[4].sent.length,2);
assert.equal(peers[6].sent.length,2);
assert.equal(peers[0].sent.length,0);
function fire(e) {
  owner.messageObj(e==="shots"?{t:"ev",e,flash:1,l:[[0,"pistol"]],h:[]}:{t:"ev",e,to:2,dmg:5});
}
fire("pvp");
assert.equal(peers[0].firm.length,1);
assert.equal(peers[0].sent.length,1);
const wake=timers.shift();assert.equal(wake.ms,9);wake.fn();
const both=rooms.unpackGroup(peers[0].sent[1]).map(s=>JSON.parse(s).id);
assert.deepEqual(both,[1,3]);
assert.equal(peers[1].sent.length,1);
assert.equal(peers[1].sent[0][0],8,"single sample has no extra header");
timers.length=0;
for (const {q} of peers)q.bufferedAmount=1700;
move(310); move(321);
const alarm=timers.shift();
assert.equal(alarm.ms,33);
const host=peers[0];
const retries=()=>timers.filter(t=>t.ms===18).length;
fire("shots"); await Promise.resolve();
assert(host.sent.at(-1).startsWith("!p"));
assert(host.firm.at(-1).startsWith("!p"));
const before=retries();
fire("shots");fire("pvp");
assert(host.sent.at(-1).includes("\n!p"));
assert.equal(retries(),before+1,"damage always gets its extra copy");
host.p.stop();const count=host.sent.length;
alarm.fn();
assert.equal(host.sent.length,count,"a stopped channel sends nothing");
for(const p of peers)p.q.bufferedAmount=0;
timers.length=0;move(1500);
assert.equal(timers.length,0,"ordinary delivery resumes when pressure clears");
console.log("Room size, opt-in, pressure, single timer, combat bypass, close and recovery passed");

// The guest and host have unrelated clock origins. Feed actual binary world
// rows through the negotiated quick channel, including reordering and loss.
const world=n=>({t:"world",n,pd:[],cp:[],cr:[]});
function receiver(welcome){
  const sent=[],worlds=[],q={readyState:"open",bufferedAmount:0,send:s=>sent.push(s)};
  const p=R.twoLines({peerConnection:{createDataChannel:()=>q},send(){assert.fail("feedback must use quick");}},
    ()=>{},true,w=>worlds.push(w.n));
  p.firm(welcome);p.quick("ok");sent.length=0;
  function sample(relative,delay){
    now=10000+relative+delay;
    const bytes=R.packRows(world(90000+relative));
    q.onmessage({data:bytes.slice().buffer});
  }
  return {sent,worlds,sample,p,q};
}
for(const welcome of [legacy,accepted]){
  const r=receiver(welcome);
  const negotiated=welcome===accepted;
  r.sample(0,0);r.sample(100,0);
  r.sample(200,75);r.sample(200,80);r.sample(150,150);
  assert.deepEqual(r.sent,[],"stale and repeated arrivals cannot raise pressure");
  // Long frames: most of them late, one in seven on time. The line is free.
  let t=300;const run=(n,delay)=>{for(let i=0;i<n;i++)r.sample(t+=100,typeof delay==="function"?delay(i):delay);};
  run(29,i=>i%7?70+i%5*9:4);
  assert.deepEqual(r.sent,[],"long frames are not a full line");
  run(7,75);
  assert.deepEqual(r.sent,[],"seven late ones may still be a long frame");
  run(1,75);
  assert.deepEqual(r.sent,negotiated?["slow"]:[]);
  run(6,80);
  assert.equal(r.sent.length,+negotiated,"700 ms cooldown");
  run(1,80);
  assert.equal(r.sent.length,2*negotiated,"sustained delay sends another request");
  t+=2900;run(8,300);
  assert.equal(r.sent.length,2*negotiated,"after a long silence accept a new baseline");
  run(8,365);
  assert.equal(r.sent.length,3*negotiated);
  r.q.readyState="closed";run(8,400);
  assert.equal(r.sent.length,3*negotiated);
  assert.equal(r.worlds.length,73,"feedback must not consume world packets");
  r.p.stop();
}

// A report from one guest should batch only that guest's state even when
// bufferedAmount is zero. Once pressure expires the next sample goes alone.
{
  now=20000;
  const sent=[],firm=[],inbox=[],q={readyState:"open",bufferedAmount:0,send:s=>sent.push(s)};
  const host=R.twoLines({metadata:{stateBytes:1,stateGroup:1,worldBytes:1,worldRows:1},
    peerConnection:{createDataChannel:()=>q},send:s=>firm.push(s)},s=>inbox.push(s),false);
  host.quick("ok");sent.length=0;
  const batches=[],batch=(flush,severe)=>batches.push({flush,severe});
  const send=(id)=>host.send(JSON.stringify(state(now,id)),batch);
  send(1);
  assert.equal(sent.length,1);
  q.onmessage({data:"slow"});
  assert.deepEqual(inbox,[],"feedback never leaks to gameplay");
  send(1);send(2);
  assert.equal(sent.length,1);
  assert.equal(batches.length,1);assert.ok(batches[0].severe);
  batches.shift().flush();
  assert.deepEqual(rooms.unpackGroup(sent.at(-1)).map(s=>JSON.parse(s).id),[1,2]);
  q.bufferedAmount=1501;host.sendWorld(world(now));
  assert.equal(sent.length,2,"a bulky world cannot fill the pressured link");
  q.bufferedAmount=0;
  now=22999;send(3);
  assert.ok(batches[0].severe);
  q.bufferedAmount=1601;batches.shift().flush();
  assert.equal(sent.length,2,"stale movement is discarded under sustained congestion");
  q.bufferedAmount=0;now=24001;send(1);
  assert.equal(batches.length,0);
  assert.equal(sent.length,3,"clear feedback expires after four seconds");
  q.bufferedAmount=1501;host.sendWorld(world(now));
  assert.equal(sent.at(-1)[0],0);
  assert.equal(sent.length,4,"normal world budget returns");
  assert.deepEqual(firm,[]);
  q.bufferedAmount=0;now=25000;
  for(let id=1;id<=6;id++)send(id);
  assert.equal(batches.length,0,"short burst does not wait");
  send(7);send(8);
  assert.equal(batches.length,1);
  assert.equal(batches[0].severe,false,"full room uses the short deadline first");
  batches.shift().flush();
  assert.deepEqual(rooms.unpackGroup(sent.at(-1)).map(s=>JSON.parse(s).id),[7,8]);
  now+=131;send(1);
  assert.equal(batches.length,0,"quiet peers resume immediately");
  host.stop();
}
console.log("Receiver feedback negotiation, timing, stale packets, backoff and expiry passed");
