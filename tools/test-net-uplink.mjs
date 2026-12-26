// Simulated shared uplink, deterministic scheduling. The twoLines sender,
// negotiated packet formats, host relay and deduplication are the game code.
// Not SCTP emulation: a serialized byte queue per direction + fixed one-way
// delay, no rendering or internet. --ref loads the earlier transport via git.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import vm from "node:vm";
import assert from "node:assert/strict";
const ref=process.argv.includes("--ref") && process.argv[process.argv.indexOf("--ref")+1];
// Optional JSON lines captured at the host's world send. Replace only
// timestamps so both transports see the same scoped traffic on this clock.
const trace=process.argv.includes("--trace") && readFileSync(process.argv[process.argv.indexOf("--trace")+1],"utf8")
  .trim().split("\n").map(s=>JSON.parse(s));
// Replay real reliable metadata in order. --frames accepts corresponding
// zero-based world indices as a JSON array. Default is uniform spacing.
const metadata=process.argv.includes("--meta") && readFileSync(process.argv[process.argv.indexOf("--meta")+1],"utf8")
  .trim().split("\n").map(s=>JSON.parse(s));
const frames=process.argv.includes("--frames") && JSON.parse(readFileSync(process.argv[process.argv.indexOf("--frames")+1],"utf8"));
if(frames)assert.equal(frames.length,metadata.length);
const src=readFileSync(new URL("../src/net/rooms.js",import.meta.url),"utf8");
const old=ref && execFileSync("git",["show",ref+":src/net/rooms.js"],{encoding:"utf8"});
function test(rtt,kbps,hostSrc,guestSrc,mode) {
  let now=0;
  const queue=[],at=(t,f)=>queue.push({t,f}),max=10000;
  function transport(text) {
    const env={Uint8Array,ArrayBuffer,DataView,TextDecoder,console,module:{exports:{}},
      setInterval:()=>1,clearInterval(){},setTimeout:(cb,t)=>at(now+t,cb)};
    vm.runInNewContext(text,env); return env.module.exports;
  }
  const H=transport(hostSrc), G=transport(guestSrc), relay=H.makeRelay();
  const stat=()=>({bytes:0,moves:[],hits:[],binary:0,world:0,old:0,last:-1,lastWorld:-1});
  const down=stat(), up=stat(), received=[];
  function take(s,r) {
    const m=JSON.parse(s);
    if(m.t==="state"){
      if(m.n<=r.last){r.old++;return;}
      r.last=m.n; r.moves.push(now-m.n);
      assert.deepEqual(m.p,pos(m.n));
    }
    if(m.t==="world") {
      if(trace){
        const i=(m.n-500)/100;
        assert(Number.isInteger(i)&&i>r.lastWorld&&i<95);
        assert.deepEqual(m,{...trace[i%trace.length],n:m.n});
        r.lastWorld=i;
      }
      r.world++;
    }
    if(metadata && m.t==="ev" && m.e==="meta")received.push(m);
    if(m.t==="ev"&&m.e==="pvp")r.hits.push(now-m.ts);
  }
  const host=relay.join({send:s=>take(s,up),buffered:()=>0,close(){}});
  host.message(JSON.stringify({t:"hello",name:"owner"}));
  let remote;
  const wraps=[];
  function line(R,isGuest,r) {
    let free=0;
    const q={readyState:"open",bufferedAmount:0}, firm={bufferedAmount:0};
    const i=wraps.length, other=()=>wraps[1-i];
    function send(data,quick){
      if(typeof data==="string"&&(data==="hi"||data==="ok"))return;
      const len=typeof data==="string"?Buffer.byteLength(data):data.byteLength;
      const ch=quick?q:firm;
      r.bytes+=len;
      free=Math.max(now,free)+(len+56)*8/kbps;
      ch.bufferedAmount+=len;
      at(free,()=>ch.bufferedAmount-=len);
      const payload=typeof data==="string"?data:data.slice().buffer;
      if(typeof data!=="string"&&data[0]>=2)r.binary++;
      at(free+rtt/2,()=>quick ? other().q.onmessage({data:payload}) : other().wire.firm(payload));
    }
    q.send=s=>send(s,true);
    const c={metadata:{worldBytes:G.unpackWorld?1:0,worldRows:G.unpackRows?1:0,metaBytes:G.metaBytes||0,
      stateBytes:G.unpackState?1:0,eventBytes:G.eventBytes||0},dataChannel:firm,
      peerConnection:{createDataChannel:()=>q},send:s=>send(s,false)};
    const wire=R.twoLines(c,isGuest?s=>take(s,down):s=>remote.message(s),isGuest);
    wraps.push({q,wire}); q.onmessage({data:"ok"}); return wire;
  }
  const a=line(H,false,down), b=line(G,true,up);
  remote=relay.join(a); remote.message(JSON.stringify({t:"hello",name:"guest"}));
  const pos=n=>[Math.round(100*(6000+4*Math.sin(n/1000)))/100,0.14,-935.27];
  function each(step,fn){for(let t=500;t<max;t+=step)at(t,()=>fn(t));}
  // Same inputs both ways, world simulation on the owner, damage by both
  // players. One occasional reliable metadata burst per second.
  each(25,n=>{
    const s=JSON.stringify({t:"state",p:pos(n),h:-1.27,s:4.5,hp:190,w:"pistol",aim:1,n});
    host.message(s); b.send(s);
  });
  each(100,n=>host.messageObj(trace ? {...trace[((n-500)/100)%trace.length],n} :
    {t:"world",pd:Array.from({length:35},(_,i)=>[i,23.6,370.2,0.32,0,150,1]),cp:[],cr:[],n}));
  const expected=[];
  if(metadata){
    metadata.forEach((m,i)=>{
      const t=500+(frames?frames[i]*100:9000*i/metadata.length);
      if(t>=max)return;
      expected.push({...m,id:1});
      at(t,()=>host.messageObj({t:"ev",e:"to",id:2,d:{...m}}));
    });
  }else each(1000,n=>host.message(JSON.stringify({t:"ev",e:"meta",n,peds:"m".repeat(3000)})));
  each(400,ts=>{
    host.message(JSON.stringify({t:"ev",e:"pvp",to:2,dmg:1,ts}));
    b.send(JSON.stringify({t:"ev",e:"pvp",to:1,dmg:1,ts}));
  });
  // Sort by simulated delivery time, stable within a single event loop turn.
  while(queue.length) {
    queue.sort((a,b)=>a.t-b.t); const e=queue.shift(); now=e.t; e.f();
  }
  const compact=!!(H.packState && G.unpackState);
  if(H.packState)assert.equal(relay.compactRoom(),compact);
  for(const line of [down,up]){
    assert.equal(line.hits.length,24);
    assert.equal(line.moves.length,380);
    assert.equal(line.binary,compact?380:0);
  }
  // An old sender can exceed the 12 KiB world budget when actual join
  // bursts coincide. Expose those gaps and require every current update.
  if(!metadata || mode==="current")assert.equal(down.world,95);
  assert.deepEqual(received,expected);
  a.stop();b.stop();
  const p90=a=>Math.round(a.sort((x,y)=>x-y)[Math.floor(a.length*0.9)]*10)/10;
  const out=s=>({bytes:s.bytes,movementP90:p90(s.moves),damageP90:p90(s.hits)});
  return {rtt,kbps,mode,hostToGuest:{...out(down),worlds:down.world},guestToHost:out(up)};
}
for(const delay of [100,180,250]) for(const rate of [256,128]) {
  const base=old&&test(delay,rate,old,old,"baseline");
  const after=test(delay,rate,src,src,"current");
  if (base) {
    assert(after.hostToGuest.bytes<base.hostToGuest.bytes);
    assert(after.guestToHost.bytes<=base.guestToHost.bytes);
    for (const side of ["older host","older guest"]) {
      const fallback=test(delay,rate,side==="older host"?old:src,side==="older guest"?old:src,side);
      assert.equal(fallback.hostToGuest.worlds,base.hostToGuest.worlds);
      for(const key of ["hostToGuest","guestToHost"])assert.equal(fallback[key].bytes,base[key].bytes);
    }
    console.log(JSON.stringify(base));
  }
  console.log(JSON.stringify(after));
}
