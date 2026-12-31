// Deterministic shared queue for both lines per direction. Measures serialization,
// retransmissions and ordered stalls, not a particular browser's SCTP stack.
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import vm from "node:vm";
const arg = k => process.argv.includes(k) && process.argv[process.argv.indexOf(k) + 1];
const current = readFileSync(new URL("../src/net/rooms.js", import.meta.url), "utf8");
const old = arg("--baseline") && readFileSync(arg("--baseline"), "utf8");
const trace = arg("--trace");
const flight = Number(arg("--flight")) || 0;
function input(game) {
  if (!trace) return {
    worlds: Array.from({ length: 120 }, (_, n) => ({ t: "world", pd: Array.from({ length: 30 }, (_, i) =>
      [i + 1, 700 + i + n / 10, -901.3, 0.51, 2.6, 0, 100, 0.1]), cp: [], cr: [] })),
    meta: new Map([[30, {t:"ev", e:"meta", peds:[], cars:[], gone:[14,16]}]])
  };
  const read = ext => readFileSync(trace+"/duel-"+game+".json"+ext,"utf8").trim().split("\n").map(s=>JSON.parse(s));
  const frames=read("-meta-t.jsonl");
  return { worlds: read(".ndjson"), meta: new Map(read("-meta.jsonl").map((m,i)=>[frames[i][0],m])) };
}
function run(data, hostSrc, guestSrc, rate, loss) {
  let now = 0, seq = 0;
  const todo = [], jobs = [];
  const at = (time, fn) => {
    let lo = 0, hi = todo.length;
    while (lo<hi) { const mid=(lo+hi)>>1; if(todo[mid].time<=time) hi=mid; else lo=mid+1; }
    todo.splice(lo, 0, {time,fn});
  };
  function load(src) {
    const ctx={module:{exports:{}}, CBZ:{net:{tune:{}}}, ArrayBuffer,Uint8Array,DataView,TextDecoder,console,
      Promise:{resolve:()=>({then:fn=>jobs.push(fn)})}, setInterval(){},clearInterval(){},setTimeout(fn,ms){at(now+ms,fn);},performance:{ now:()=>now }};
    vm.runInNewContext(src,ctx);return ctx.module.exports;
  }
  const H=load(hostSrc),G=load(guestSrc),relay=H.makeRelay();
  const stats=()=>({hits:[],shots:[],moves:[],worlds:0,meta:0,wire:0,play:0,received:new Set()});
  const down=stats(),up=stats(),sent=new Map();
  // Identify receipts by a real coordinate. No test IDs or new gameplay
  // fields are added to the old wire, even with mixed versions.
  const keyOf=m=>[m.e,m.id,m.e==="pvp"?m.o[0]:m.l[0][2]].join("/");
  function take(s,r) {
    const m=JSON.parse(s);
    if(m.t==="world") r.worlds++;
    if(m.t==="state") r.moves.push(now-m.n);
    if(m.e==="meta") r.meta++;
    if(m.e!=="pvp"&&m.e!=="shots")return;
    const key=keyOf(m);
    const original=sent.get(key);
    assert(original,"unknown shot "+key);
    assert(!r.received.has(key),"duplicate outcome "+key);
    r.received.add(key);
    assert.deepEqual(m,original.m);
    (m.e==="pvp"?r.hits:r.shots).push(now-original.n);
  }
  const host=relay.join({send:s=>take(s,up),buffered:()=>0,close(){}});
  host.messageObj({t:"hello",name:"owner"});
  let remote;
  const peers=[];
  function line(R,isGuest,r){
    let free=0,blocked=0,combat=0,other=0,reliable=0;
    const dst=()=>peers[+!isGuest],q={readyState:"open",bufferedAmount:0},firm={bufferedAmount:0};
    function send(m,quick){
      if(m==="hi"||m==="ok")return;
      const payload=typeof m==="string"?m:m.slice().buffer;
      const size=typeof m==="string"?Buffer.byteLength(m):m.byteLength;
      const ch=quick?q:firm;
      const play=typeof m==="string" && m.startsWith("!");
      r.wire+=size+64;
      if(play)r.play+=size+64;
      free=Math.max(now,free)+(size+64)*8/rate;
      ch.bufferedAmount+=size;
      at(free,()=>ch.bufferedAmount-=size);
      // Loss is indexed separately for combat and world traffic so a change
      // in unrelated volume cannot pick easier losses for the new sender.
      const i=quick?(play?++combat:++other):++reliable;
      if(quick && (i*73%100)<loss) return;
      const arrive=free+80+(i*13%17)-8;
      // Model delayed reliable recovery, in order even when quick is lost.
      if(!quick) blocked=Math.max(blocked,arrive+(i%21===0?175:0));
      at(quick?arrive:blocked,()=>quick?dst().q.onmessage({data:payload}):dst().p.firm(payload));
    }
    q.send=s=>send(s,true);
    const metadata={eventBytes:1,stateBytes:1,stateGroup:1,worldRows:1,worldBytes:1,worldFine:1,
      rowHistory:1,stateHistory:1,metaBytes:1,metaSeed:1,duelBytes:G.duelBytes};
    const c={metadata,peerConnection:{createDataChannel:()=>q},dataChannel:firm,send:s=>send(s,false)};
    const p=R.twoLines(c,isGuest?s=>take(s,down):s=>remote.message(s),isGuest);
    peers.push({p,q});q.onmessage({data:"ok"});return p;
  }
  const a=line(H,false,down), b=line(G,true,up);
  remote=relay.join(a);remote.messageObj({t:"hello",name:"guest"});
  const end=500+100*data.worlds.length;
  for (const [i,m] of data.meta) at(500+i*100,()=>host.messageObj({...m}));
  data.worlds.forEach((w,i)=>at(500+i*100,()=>{
    host.messageObj({...w,n:now});
  }));
  for(let t=500;t<end;t+=25) at(t,()=>{
    const m={t:"state",p:[723.52,.2,-721.39],h:1.27,s:4.5,hp:100,w:"carbine",aim:1,n:now};
    host.messageObj({...m}); b.send(JSON.stringify(m));
  });
  for(let t=514;t<end;t+=93) at(t,()=>{
    for(const id of [1,2]){
      const to=3-id, r=++seq, modern=!!(id===1?H:G).duelBytes;
      // Same moving muzzle, 50 m target and carbine on both builds. At
      // 905 m/s with dragK=.57 the trip takes about 56 ms. The old
      // preview stopped at the actor. The new sight line uses full range.
      const x=(72138+r)/100, o=[x,1.26,-789.67];
      const l=[0,"carbine",...o,x,1.26,modern?-671.67:-739.67,4,0,10,0];
      if(modern)l.push(r);
      // Scoped host sends t first. The guest sender appends t in sendEv.
      const shot=id===1?{t:"ev",e:"shots",flash:1,l:[l],h:[]}:{e:"shots",flash:1,l:[l],h:[],t:"ev"};
      const hit={e:"pvp",to,dmg:28,head:0,nl:0,c:.82,k:"carbine",p:[.15,1.65,-.02]};
      if(modern)Object.assign(hit,{zone:"chest",r,d:5000});
      hit.o=o; hit.t="ev";
      function submit(m){
        const expected={...m,id}, key=keyOf(expected);
        assert(!sent.has(key)); sent.set(key,{m:expected,n:now});
        if(id===1)host.messageObj(m);else b.send(JSON.stringify(m));
      }
      submit(shot);
      if (flight) at(now+flight,()=>submit(hit)); else submit(hit);
    }
  });
  while(todo.length){const e=todo.pop(); now=e.time;e.fn();while(jobs.length)jobs.shift()();}
  a.stop();b.stop();
  const p95=arr=>arr.length && +(arr.sort((a,b)=>a-b)[Math.ceil(.95*arr.length)-1]).toFixed(1);
  function summary(r){
    assert.equal(r.hits.length,seq/2);assert.equal(r.shots.length,seq/2);
    return {hits:r.hits.length,hit95:p95(r.hits),shot95:p95(r.shots),move95:p95(r.moves),
      moves:r.moves.length,worlds:r.worlds,meta:r.meta,wire:r.wire,play:r.play};
  }
  assert.equal(down.meta,data.meta.size);
  return {down:summary(down),up:summary(up)};
}
for(const game of (trace?["gc","fr"]:["synthetic"])) {
  const data=input(game);
  for(const [rate,loss] of [[256,2],[160,2],[128,10],[112,2],[160,100]]) {
    const before=old&&run(data,old,old,rate,loss);
    const after=run(data,current,current,rate,loss);
    if(old){
      for(const [h,g] of [[old,current],[current,old]]){
        const mixed=run(data,h,g,rate,loss);
        // Original senders keep the old packet shape. A new sender
        // talking to an old peer sends the extra fields via eventBytes.
        if(h===old)assert.equal(mixed.down.play,before.down.play);
        if(g===old)assert.equal(mixed.up.play,before.up.play);
      }
    }
    console.log(JSON.stringify({game,flight,rate,loss,before,after}));
  }
}
