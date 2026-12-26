// Exercise the real channel negotiation, including new clients in older rooms.
import assert from "node:assert/strict";
import rooms from "../src/net/rooms.js";
const base = {t:"state",p:[374.79,2.03,-315.75],h:1.7,s:28.7,hp:100,w:0,n:2225};
const sedan = {...base,cm:"Bison Vista",cp:3960790,car:["Bison Vista",374.79,-315.75,1.7,28.7]};
const air = {...base,p:[6147.66,143.51,-1252.17],h:.67,s:110,fly:["narrowbody",6147.66,143.51,-1252.17,.112,.592,-.083,.794,110]};
const emergency = {...sedan,car:["Interceptor",0,-3.02,379.99,-20.3,.19],
  cp:0xffffff,cm:{name:"Interceptor",livery:"police",s:1,armed:true}};
let count=0;
for (const original of [sedan,emergency,air,{...air,p:base.p},{...sedan,h:1.71},{...sedan,cm:0,car:[0,...sedan.car.slice(1)]}]) {
  for (const flags of [{},{id:6,aim:1,dead:1,q:1,cr:1,ld:1,w:"someone-else_4"}]) {
    const message={...original,...flags},raw=JSON.stringify(message);
    assert.equal(rooms.packState(raw),null);
    const packet=rooms.packState(raw,true);
    assert.ok(packet && packet.length < raw.length);
    assert.deepEqual(JSON.parse(rooms.unpackState(packet)),message);
    const padded=new Uint8Array(packet.length+7);
    padded.set(packet,4);
    assert.deepEqual(JSON.parse(rooms.unpackState(padded.subarray(4,-3))),message);
    for(let i=0;i<packet.length;i++)assert.equal(rooms.unpackState(packet.subarray(0,i)),null);
    assert.equal(rooms.unpackState(padded.subarray(4)),null);
    count++;
  }
}
for (const invalid of [{...sedan,car:[...sedan.car,0.003]}, {...sedan,cm:"Unknown"}, {...sedan,cp:1.5},
  {...sedan,cp:-1},{...sedan,car:[...sedan.car,2,3]}, {...air,cm:0},{...air,fly:["",...air.fly.slice(1)]},
  {...air,fly:[...air.fly.slice(0,6),.00001,1,2]}, {...air,passengers:1},{...air,car:sedan.car}])
  assert.equal(rooms.packState(JSON.stringify(invalid),true),null);
const walk=JSON.stringify(base);
assert.deepEqual(rooms.packState(walk,true),rooms.packState(walk));
function endpoint(guest,rides){
  const got=[],out=[];
  const q={readyState:"open",bufferedAmount:0,send:s=>out.push(s)};
  const c={send(){throw new Error("unexpected ordered send")},metadata:{stateBytes:1,rideBytes:rides},
    peerConnection:{createDataChannel(){return q;}}};
  const wire=rooms.twoLines(c,s=>got.push(JSON.parse(s)),guest);
  q.onmessage({data:"ok"});out.length=0;
  return {wire,q,got,out};
}
for (const rides of [undefined,1]) {
  const owner=endpoint(false,rides), guest=endpoint(true,1);
  try {
    guest.wire.send(JSON.stringify(air));
    assert.equal(typeof guest.out.pop(),"string");
    guest.wire.firm(JSON.stringify({t:"welcome",stateBytes:owner.wire.stateBytes,rideBytes:owner.wire.rideBytes}));
    guest.got.length=0;
    for(const [from,to] of [[owner,guest],[guest,owner]]){
      for (const state of [air,sedan,emergency,base]) {
        from.wire.send(JSON.stringify(state));
        const data=from.out.shift();
        assert.equal(typeof data,rides||state===base?"object":"string");
        to.q.onmessage({data:data.buffer || data});
        assert.deepEqual(to.got.shift(),state);
      }
    }
  } finally {owner.wire.stop();guest.wire.stop();}
}
console.log(count,"exact ride packets, all truncations, mixed rooms, both directions and on-foot compatibility passed");
