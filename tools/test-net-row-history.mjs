// Replay real codecs and both quick-channel endpoints without graphics.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import R from "../src/net/rooms.js";

const {packRows,unpackRows,rowHistory,packMeta,unpackMeta}=R;
const world=(i,n=70)=>({
  t:"world",n:(i*100)>>>0,id:1,w:i%6,day:.0011,sky:.21,
  pd:Array.from({length:n},(_,j)=>[j*5,(311*j+i)/10,(27*j-i)/10,(i%73)/100,2.5,i%16,100-j%5,.05]),
  cp:[[0xffffff,0,1.1,-3.14,.5,8,155],[1024,.1,.1,0,0,0,82]],
  cr:[[0,7,4,.2,-2.2],[1024,1,3,1,0,.1],[2048,50,8,1.3,4.2]],
});
const frame=(m,h)=>packRows(m,h).slice();
const tx=rowHistory(),rx=rowHistory();
const source=world(0);
source.n=0xffffffff;
const copy=structuredClone(source);
const initial=frame(source,tx);
assert(initial[1]&16);
assert.equal(unpackRows(initial),null);
for(let i=0;i<initial.length;i++) {
  assert.equal(unpackRows(initial.subarray(0,i),rx),null);
  assert.equal(rx.reply,null);
  assert.equal(rx.find(1),null);
}
assert.equal(unpackRows(Uint8Array.from([...initial,0]),rx),null);
const decoded=unpackRows(initial,rx);
assert.deepEqual(decoded,copy);
assert.equal(rx.reply,"$w1");
for(const bad of ["$w0","$w+1","$w01","$w1.0","$w1 ","$s1","$w2","$w99999999999999999999",null]) tx.ack(bad);
assert.equal(tx.confirmed,0);
tx.ack(rx.reply);
assert.equal(tx.confirmed,1);
assert.equal(unpackRows(initial,rx),null);
assert.equal(rx.reply,null);
// Reused source and delivered rows may change before a later delta arrives.
source.pd[3][1]+=100;
decoded.pd[9][2]+=10;
const delta=frame(copy,tx);
assert(delta[1]&32);
assert(delta[1]&64);
assert(delta.length<initial.length/3);
assert.equal(unpackRows(delta,rowHistory()),null);
for(let i=0;i<delta.length;i++)assert.equal(unpackRows(delta.subarray(0,i),rx),null);
for(const [index,value] of [[1,64],[1,128],[6,255],[7,255]]) {
  const broken=delta.slice();broken[index]=value;
  assert.equal(unpackRows(broken,rx),null);
}
assert.deepEqual(unpackRows(delta,rx),copy);
assert.equal(rx.reply,null);
const mixed=frame(copy);
assert.deepEqual(unpackRows(mixed,rx),copy);
assert.equal(rx.reply,null);
assert.equal(packRows({...copy,extra:true},tx),null);
assert.equal(packRows({...copy,cr:[[0,0,0,.005,0]]},tx),null);
assert.equal(tx.sent,1);

// A new seed must not supersede the big first dictionary before its ACK.
// Lose every reply for a while. The sender goes independent and recovers.
{
  const a=rowHistory(),b=rowHistory();
  let standalone=0,refs=0,seedCount=0,reply;
  for(let i=0;i<105;i++) {
    const m=world(i,i===0?180:30),p=frame(m,a);
    if(i<6)assert.equal(a.sent,1);
    if(i===6)a.ack(reply);
    if(i>50&&i<=70&&!(p[1]&32))standalone++;
    if(i>80&&p[1]&32)refs++;
    if(p[1]&16)seedCount++;
    assert.deepEqual(unpackRows(p,b),m);
    if(i===0)reply=b.reply;
    if(i>70&&b.reply)a.ack(b.reply);
  }
  assert(standalone>15&&refs>15&&seedCount>8);
  a.ack(reply);
  assert(a.confirmed>1);
  assert.equal(b.find(1),null);
}

// Reorder at both ends. Drop frames and acknowledgments independently.
// Exercise slot reuse, ID collisions, optional fields and changing row order.
{
  let seed=0x418d9,roundtrips=0;
  const rng=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
  const a=rowHistory(),b=rowHistory(),flights=[],acks=[],buffers=new Set();
  const retain=()=>{
    for(let i=0;i<8;i++){
      const rows=a.find(a.sent-i);
      if(rows){assert.equal(rows.byteLength,36876);buffers.add(rows.buffer);}
    }
  };
  for(let i=0;i<1000;i++) {
    for(let j=acks.length-1;j>=0;j--)if(acks[j].at<=i)a.ack(acks.splice(j,1)[0].reply);
    const m=world(i,rng(80));
    if(i%11===0)m.pd.reverse();
    if(i%7===0)m.cp.push([0,-1677721.5,1677721.5,-167772.15,1677721.5,-0xffffff,0xffffff,-838860.75]);
    const p=frame(m,a);
    retain();
    if(rng(17))flights.push({at:i+rng(5),m,p});
    for(let j=flights.length-1;j>=0;j--)if(flights[j].at<=i) {
      const flight=flights.splice(j,1)[0];
      assert.deepEqual(unpackRows(flight.p,b),flight.m);
      if(b.reply&&rng(8))acks.push({at:i+rng(4),reply:b.reply});
      roundtrips++;
    }
  }
  assert(roundtrips>900&&a.sent>120);
  assert.equal(buffers.size,9); // eight frames plus one reused scratch table
  assert.equal(unpackRows(delta,b),null); // expired reference cannot alias another slot
  assert.equal(b.reply,null);
  a.sent=0x7ffffff;
  assert.deepEqual(frame(copy,a),mixed);
}

// Verify actual PeerJS string transport for the new reserved controls,
// the decimal run boundaries, repeated LZ runs, legacy and custom colors.
const vendor={navigator:{userAgent:"node"},TextEncoder,TextDecoder,console,
  location:{protocol:"https:"},setTimeout,clearTimeout,ArrayBuffer,Uint8Array,window:{navigator:{}}};
vm.runInNewContext(readFileSync(new URL("../assets/vendor/peerjs.min.js",import.meta.url),"utf8"),vendor);
const {util}=vendor.window.peerjs;
const meta=JSON.stringify({t:"ev",e:"meta",peds:Array.from({length:20},(_,i)=>({
  l:{l:{legs:0x2b2b2b,torso:12345678,collar:0x2b2b2b,hairStyle:"short"},s:3900012234},
  nm:"A0000012345 9999999999 268435456 268435455 100000 998877665544332211! "+i,
  i,custom:"x".repeat(256+i)
})),cars:[],gone:[1],id:1});
const code=packMeta(meta,true),oldCode=packMeta(meta);
assert(code.charCodeAt(1)&64);
assert.equal(oldCode.charCodeAt(1)&64,0);
for(const wire of [code,oldCode])assert.equal(unpackMeta(util.unpack(util.pack(wire))),meta);
for(let i=0;i<code.length;i++)assert.equal(unpackMeta(code.slice(0,i)),null);
for(const c of [20,21,22,23,0,31])assert.equal(unpackMeta(code.slice(0,5)+String.fromCharCode(c)),null);
assert.equal(packMeta(meta.replace("A000","Zoë"),true),null);

// Mixed versions, disabled tuning and the live ACK path through twoLines.
for (const supported of [true,false]) {
  const sent=[],replies=[],firm=[],received=[];
  const quick=arr=>({readyState:"open",bufferedAmount:0,send(data){arr.push(data.slice());}});
  const connection=(q,metadata)=>({metadata,peerConnection:{createDataChannel:()=>q},send:s=>firm.push(s)});
  const qa=quick(sent),qb=quick(replies);
  const caps={worldBytes:1,worldRows:1,metaBytes:1,...(supported?{rowHistory:1,metaSeed:1}:{})};
  const a=R.twoLines(connection(qa,caps),()=>{}),b=R.twoLines(connection(qb,{}),s=>received.push(s),true,o=>received.push(o));
  const oldNet=globalThis.CBZ.net;
  try {
    globalThis.CBZ.net={tune:{}};
    a.quick("hi");b.quick("hi");
    a.sendWorld(copy);
    const first=sent.at(-1);
    assert.equal(!!(first[1]&128),supported);
    qb.onmessage({data:first.buffer});
    assert.deepEqual(received.pop(),copy);
    const feedback=replies.find(s=>typeof s==="string"&&s.startsWith("$w"));
    assert.equal(!!feedback,supported);
    if(feedback)qa.onmessage({data:feedback});
    a.sendWorld(copy);
    assert.equal(!!(sent.at(-1)[1]&32),supported);
    a.send(meta);
    assert.equal(firm.at(-1),supported?code:oldCode);
    b.firm(firm.pop());
    assert.equal(received.pop(),meta);
    globalThis.CBZ.net.tune.rowHistory=false;
    a.sendWorld(copy);
    assert.deepEqual(sent.at(-1),mixed);
  } finally {
    globalThis.CBZ.net=oldNet;
    a.stop(); b.stop();
  }
}
console.log("World ACKs, loss, reordering, bounded history, exact appearance and mixed PeerJS versions passed.");
