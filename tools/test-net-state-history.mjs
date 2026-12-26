// Replay full movement packets with lost, late and reordered updates and ACKs.
import assert from "node:assert/strict";
import rooms from "../src/net/rooms.js";
const {stateHistory,packState}=rooms;
function packet(sender,t,count=7) {
  const sample=[], parts=[];
  let size=1;
  for(let i=1;i<=count;i++){
    const n=361104+t*47+i*5, p=[(t*211+i)/100,(t%700)/100,1243.4-i];
    const s={t:"state",p,h:(t%314)/100,s:4.5,hp:100,w:i%2?"SMG":"pistol",n,id:i};
    if(i===2) s.fly=["b2_spirit",...p,.301,.302,.902,(t%900)/1000,130];
    if(i===3)Object.assign(s,{cm:"Bison Vista",cp:911,car:["Bison Vista",p[0],p[2],s.h,12.5]});
    if(i===1 && !(t%41))s.w="longName-53";
    const b=packState(JSON.stringify(s),true);
    size+=1+b.length;
    sample.push(s);parts.push(b);
  }
  const bytes=sender.pack(parts,size);
  parts.length=0;
  return {bytes,sample,size};
}
function deliver(receiver,pkt) {
  const data=receiver.unpack(pkt.bytes);
  assert.ok(data);
  assert.deepEqual(data.map(x=>JSON.parse(x)),pkt.sample);
  assert.equal(receiver.unpack(pkt.bytes),null);
}
const a=stateHistory(), b=stateHistory();
const delayed=[],acks=[];
let sent=0,raw=0;
for(let t=0;t<2600;t++){
  const p=packet(a,t,t%13===1?1:7);
  sent+=p.bytes.length;raw+=p.size;
  if(t%11===0)continue;
  if(!(t%7))delayed.push(p);
  else deliver(b,p);
  if(!(t%5)&&delayed.length)deliver(b,delayed.shift());
  const ack=b.reply(t*21);
  if(ack && t%3)acks.push(ack);
  if(t%17===0 && acks.length) {
    const ack=acks.pop();
    a.ack(ack);
    if(acks.length)a.ack(acks.shift());
  }
}
assert(sent<raw*.56);
const c=stateHistory(),d=stateHistory();
const one=packet(c,1,1);
deliver(d,one);
c.ack(d.reply(0));
const two=packet(c,2,1);
assert.equal(two.bytes[5],0);
assert.equal(stateHistory().unpack(two.bytes),null);
for(let i=0;i<two.bytes.length;i++)assert.equal(d.unpack(two.bytes.slice(0,i)),null);
deliver(d,two);
for(let i=3;i<200;i++)deliver(d,packet(c,i));
assert.equal(d.unpack(one.bytes),null);
assert.notEqual(packet(c,201).bytes[5],0);
for(const bad of [[254,0,0,1,1,0,0,0,0],[254,0,0,1,1,0,1,2,1,0],Array(1100).fill(254)]) {
  assert.equal(d.unpack(Uint8Array.from(bad)),null);
}
console.log("state history round trip",sent,"of",raw,"bytes, bounded loss and reorder recovery passed");

// A queued world must survive another guest reusing packRows' scratch buffer.
// Exercise ACK routing, legacy fallback and independent recovery of a world
// when the movement reference is missing.
function channel(metadata,welcomed=true) {
  const sent=[],firm=[],received=[],worlds=[];
  const q={readyState:"open",bufferedAmount:0,send:x=>sent.push(x)};
  const p=rooms.twoLines({metadata,peerConnection:{createDataChannel:()=>q},send:x=>firm.push(x)},
    s=>received.push(JSON.parse(s)),!metadata,m=>worlds.push(m));
  if(!metadata && welcomed)p.firm(JSON.stringify({t:"welcome",stateBytes:1,rideBytes:1,stateGroup:1}));
  p.quick("ok");sent.length=received.length=0;
  return {q,p,sent,received,firm,worlds};
}
const v1={stateGroup:1,worldBytes:1,worldRows:1,stateBytes:1};
const sender=channel({...v1,stateHistory:1,rowHistory:1});
const legacy=channel(v1), receiver=channel(), reconnect=channel();
const world=n=>({t:"world",n,pd:[[2,10,9,1,0,1,50]],cp:[],cr:[]});
try{
  function send(c,n,snapshot=world(n)){
    let run;
    c.q.onmessage({data:"slow"});
    for(const id of [1,3])c.p.send(JSON.stringify({t:"state",p:[1,2,3],h:1,s:2,hp:90,w:0,n,id}),f=>run=f);
    c.p.sendWorld(snapshot);
    rooms.packRows(world(n+900));
    run();
    return c.sent.at(-1);
  }
  const first=send(sender,51);
  const early=channel(null,false);
  try{
    early.q.onmessage({data:first.slice().buffer});
    assert.deepEqual(early.worlds,[world(51)]);
    assert.deepEqual(early.received,[]);
  }finally{early.p.stop();}
  assert.equal(first[0],253);
  receiver.q.onmessage({data:first.slice().buffer});
  assert.deepEqual(receiver.worlds,[world(51)]);
  assert.deepEqual(receiver.received.map(m=>m.id),[1,3]);
  assert.ok(receiver.sent.some(x=>x.startsWith("$s")));
  assert.ok(receiver.sent.some(x=>x.startsWith("$w")));
  for(const data of receiver.sent)sender.q.onmessage({data});
  assert.equal(sender.received.length,0);
  const empty={...world(55),pd:[]};
  const joined=send(sender,55,empty);
  assert.equal(joined[0],253);
  assert.equal(joined[8],0);
  for(const c of [receiver,reconnect]){
    c.q.onmessage({data:joined.slice().buffer});
    assert.deepEqual(c.worlds.at(-1),empty);
    for(const data of [[253,0],[253,0,8,254],[253,0,1,254,1,1]])c.q.onmessage({data:Uint8Array.from(data).buffer});
  }
  assert.equal(reconnect.received.length,0);
  assert.deepEqual(receiver.received.map(m=>m.n),[51,51,55,55]);
  let flush;
  sender.p.send(JSON.stringify({t:"state",p:[1,2,3],h:1,s:2,hp:90,w:0,n:67,id:1}),f=>flush=f);
  sender.p.sendWorld(world(67));sender.p.sendWorld(world(68));flush();
  for(const data of sender.sent.slice(-2))receiver.q.onmessage({data:data.slice().buffer});
  assert.deepEqual(receiver.worlds.slice(-2),[world(67),world(68)]);
  assert.equal(send(legacy,51)[0],255);
  assert.equal(legacy.sent[0][0],0);
  assert.equal(legacy.sent.length,2);
  console.log("world and state bundling, recovery, ACK routing, legacy peers passed");
}finally{
  for(const c of [sender,legacy,receiver,reconnect])c.p.stop();
}
