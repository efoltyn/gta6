// Pure Node checks for the negotiated world + appearance codecs. Production
// send() copies synchronously, so retain copies when simulating reordering.
import assert from "node:assert/strict";
import R from "../src/net/rooms.js";
import {readFileSync} from "node:fs";
import vm from "node:vm";

let seed = 271828;
function rand(max) {
  seed = (Math.imul(seed,1664525)+1013904223)>>>0;
  return seed%max;
}
function rows(car) {
  return Array.from({length:rand(40)},(_,i)=>{
    const row = [i%5 ? i+1 : rand(1<<24), (rand(200000)-100000)/10,
      (rand(200000)-100000)/10, (rand(629)-314)/100, (rand(200)-100)/10];
    if (!car) row.push(rand(256),rand(300));
    if (rand(3)) row.push((rand(500)+1)/20);
    return row;
  });
}
const captures=[];
for(let i=0;i<256;i++) {
  const m={t:"world",n:i?rand(0x100000000):0xffffffff,pd:rows(false),cp:rows(false),cr:rows(true)};
  if(i&1)m.w=rand(7);
  if(i&2)m.sky=rand(101)/100;
  if(i&4)m.day=rand(100001)/100000;
  if(i&8)m.id=1;
  const bytes=R.packRows(m).slice();
  assert.equal(bytes[0],0);
  captures.push({m,bytes});
}
// Skip packets and process others backwards. No frame needs an earlier one.
for(const {m,bytes} of captures.reverse().filter((_,i)=>i%3))assert.deepEqual(R.unpackRows(bytes),m);
const {m,bytes}=captures[0];
for(let i=0;i<bytes.length;i++)assert.equal(R.unpackRows(bytes.subarray(0,i)),null);
assert.equal(R.unpackRows(Uint8Array.from([...bytes,0])),null);
assert.equal(R.unpackRows(Uint8Array.of(0,0,0,0,0,0,128,128,128,128,0,0)),null);
for(const patch of [{z:0},{pd:null},{n:-1},{n:2**32},{sky:.301},{cr:[[1,2,3,4,5,NaN]]},
  {pd:[[1,2,3,4,5,6,7,8,9]]},{pd:[[1,"2",3,4,5,6,7]]},{pd:new Array(4097)}]){
  assert.equal(R.packRows({...m,...patch}),null);
}
// Hundredths go to a guest who says he reads them (worldFine), tenths to anybody else, out of the same rows.
{
  const w={t:"world",n:77,pd:[[4,-12.34,8.07,1.23,1.4,0,100,.36],[9,3,-7.71,0,0,2,55]],cp:[],cr:[[70,1.28,2.5,-3.01,13.9,.02]]};
  const fine=R.packRows(w,null,false,true).slice(),coarse=R.packRows(w).slice();
  assert.equal(fine[0],252); assert.deepEqual(R.unpackRows(fine),w);
  assert.deepEqual(R.unpackRows(coarse),{...w,pd:[[4,-12.3,8.1,1.23,1.4,0,100,.35],[9,3,-7.7,0,0,2,55]],cr:[[70,1.3,2.5,-3.01,13.9]]});
  const tx=R.rowHistory(),rx=R.rowHistory();
  for(let i=0;i<40;i++){
    for(const r of [...w.pd,...w.cr]){r[1]=Math.round(r[1]*100+rand(30)-9)/100;r[2]=Math.round(r[2]*100+rand(9))/100;} w.n+=100;
    const p=R.packRows(w,tx,false,true).slice(); if(i%5===3)continue;
    assert.deepEqual(R.unpackRows(p,rx),w); if(rx.reply)tx.ack(rx.reply);
  }
}
const meta=JSON.stringify({t:"ev",e:"meta",peds:Array.from({length:128},(_,i)=>({
  i,nm:"Name\n!"+i,l:{legs:i+100,build:"m",hairStyle:"short"},g:"Pistol"})),cars:[],gone:[134],id:1});
const packed=R.packMeta(meta);
assert.ok(packed.length<meta.length/2);
// Send control bytes through the actual reliable-channel serializer.
const vendor={navigator:{userAgent:"node"},TextEncoder,TextDecoder,console,
  location:{protocol:"https:"},setTimeout,clearTimeout,ArrayBuffer,Uint8Array};
vendor.window={navigator:vendor.navigator};
vm.runInNewContext(readFileSync(new URL("../assets/vendor/peerjs.min.js",import.meta.url),"utf8"),vendor);
const {util}=vendor.window.peerjs;
assert.equal(R.unpackMeta(util.unpack(util.pack(packed))),meta);
assert.equal(R.packMeta(meta.replace("Name","Aĭda🐈")),null);
assert.equal(R.packMeta('{"t":"ev","e":"meta","peds":"foo"}'),null);
assert.equal(R.unpackMeta("#\x7f\x7f\x7f\0"),null);
assert.equal(R.unpackMeta("#\0\0!\x01\0\0"),null);
for(let i=0;i<20;i++)assert.equal(R.unpackMeta(packed.slice(0,-i-1)),null);
for(let i=0;i<200;i++){
  const s=JSON.stringify({t:"ev",e:"meta",peds:[{i,nm:String.fromCharCode(32+rand(95)).repeat(i*4)}]});
  const small=R.packMeta(s);
  assert.equal(small?R.unpackMeta(small):s,s);
}

const wire=[],firm=[],received=[],objs=[];
const channel=()=>({readyState:"open",bufferedAmount:0,send(data){wire.push(data.slice());}});
const a=channel(),b=channel();
const c=(q,metadata)=>({metadata,peerConnection:{createDataChannel:()=>q},send:s=>firm.push(s)});
const host=R.twoLines(c(a,{worldBytes:1,worldRows:1,metaBytes:1}),()=>{});
const guest=R.twoLines(c(b,{}),s=>received.push(s),true,o=>objs.push(o));
const old=R.twoLines(c(channel(),{worldBytes:1}),()=>{});
try {
  assert.equal(old.sendWorld,undefined);
  host.sendWorld(m);
  assert.equal(firm.pop(),JSON.stringify(m));
  host.quick("hi");
  host.sendWorld(m);
  const sent=wire.at(-1);
  assert.equal(sent[0],0);
  b.onmessage({data:sent.buffer});
  assert(guest.two());
  assert.deepEqual(objs,[m]);
  host.sendWorld({...m,future:1});
  const v1=wire.at(-1);
  assert.equal(v1[0],1);
  assert.equal(R.unpackWorld(v1),JSON.stringify({...m,future:1}));
  host.send(meta);
  guest.firm(firm.pop());
  assert.deepEqual(received,[meta]);
  old.send(meta);
  assert.equal(firm.pop(),meta);
  globalThis.CBZ.net={tune:{metaBytes:false,worldRows:false}};
  host.send(meta);
  assert.equal(firm.pop(),meta);
  host.sendWorld(m);
  assert.equal(wire.at(-1)[0],1);
  globalThis.CBZ.net.tune={};
  const count=wire.length;
  a.bufferedAmount=12289;
  host.sendWorld(m);
  assert.equal(wire.length,count);
  assert.equal(firm.length,0);
  host.send(meta);
  assert.equal(firm.pop(),packed);
} finally {host.stop();guest.stop();old.stop();}
console.log("Independent world packets, lossless metadata, mixed versions, malformed input and congestion passed.");
