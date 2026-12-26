// Deterministic Node transport timing, no browser. Use --ref <commit> to
// record the same simulated frames and channel events with earlier code.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import vm from "node:vm";
const ref = process.argv.includes("--ref") && process.argv[process.argv.indexOf("--ref")+1];
const source = file => ref ? execFileSync("git",["show",ref+":src/net/"+file+".js"],{encoding:"utf8"}) :
  readFileSync(new URL("../src/net/"+file+".js",import.meta.url),"utf8");
const files = ["net","rooms","netactors","networld"].map(source);
for (const frontier of [false,true]) for (const fps of [24,30,60,120]) {
  const ticks=new Map(), packets=[], ordered=[], unreliable=[], events=[], options=[];
  let now=0;
  class WS {
    readyState=1;
    send(s){ packets.push(JSON.parse(s)); }
  }
  const body=[20,0];
  const appearance=[1,3,0,1,0,0,1,0,1];
  const C={game:{mode:"city",state:"playing"}, player:{pos:{x:0,y:0,z:0}},
    readPlayerLook:()=>appearance, playerLookOptions:look=>look.join()===appearance.join()?{skin:123}:null,
    makeCharacter:o=>{options.push(o); return {group:{userData:{},position:{set(){}},rotation:{}}};},
    FRONTIER:frontier, isMobileDevice:fps<=30, onAlways:(o,f)=>ticks.set(o,f)};
  const matrix=class { set(){return this;} };
  const env=vm.createContext({CBZ:C,THREE:new Proxy({},{get:()=>matrix}),WebSocket:WS,
    location:{protocol:"http:",host:"example.invalid"},performance:{now:()=>now},module:{exports:{}},
    localStorage:{getItem:()=>JSON.stringify(body)},console,TextDecoder,addEventListener(){},setInterval:(f,ms)=>{events.push([ms,f]);return 1;},clearInterval(){},setTimeout(){}});
  env.window=env;
  if(!ref)vm.runInContext(readFileSync(new URL("../src/entities/career_build.js",import.meta.url),"utf8"),env);
  for(const file of files)vm.runInContext(file,env);
  const n=C.net,R=env.module.exports;
  n.connect({name:"test"}); n.ws.onopen();
  const hello=packets.shift();
  assert.equal(hello.at,frontier?"Frontier":"Gang City");
  if (!ref) {
    assert.deepEqual(hello.look,appearance);
    assert.deepEqual(hello.body,body);
  }
  n.ws.onmsgobj({t:"welcome",id:1,hostId:1,players:[]});
  n.ws._relay={compactRoom:()=>true};
  for(let i=1;i<=fps*10;i++){
    now=i*1000/fps;
    C.wallDt=1/fps;
    ticks.get(61)(1/fps);
  }
  const worlds=packets.filter(m=>m.t==="world").length;
  if(!ref)assert.equal(worlds,100);
  C.wallDt=0.8; ticks.get(61)(0.8);
  C.wallDt=0.01; ticks.get(61)(0.01);
  assert.equal(packets.filter(m=>m.t==="world").length,worlds+1);
  // Mixed or busy links keep the original cadence, including frame overshoot.
  n.ws._relay={compactRoom:()=>false};
  C.wallDt=0.1; ticks.get(61)(0.1);
  const prior=packets.filter(m=>m.t==="world").length;
  for(let i=1;i<=fps*10;i++){
    now+=1000/fps;
    C.wallDt=1/fps;
    ticks.get(61)(1/fps);
  }
  const fallbackWorlds=packets.filter(m=>m.t==="world").length-prior;
  assert.equal(fallbackWorlds,({24:80,30:100,60:85,120:92})[fps]);
  const q={readyState:"connecting",bufferedAmount:0,send:s=>unreliable.push(s)};
  const c={metadata:{},dataChannel:{bufferedAmount:0},send:s=>ordered.push(s),peerConnection:{createDataChannel:()=>q}};
  const link=R.twoLines(c,()=>{},false);
  const relay=R.makeRelay(), host=relay.join({send(){},close(){},buffered:()=>0}),other=relay.join(link);
  host.message(JSON.stringify(hello)); other.message(JSON.stringify({...hello,name:"remote"}));
  const welcome=ordered.map(s=>JSON.parse(s)).find(m=>m.t==="welcome");
  if(!ref){
    assert.deepEqual(welcome.players[0].look,appearance);
    assert.deepEqual(welcome.players[0].body,body);
  }
  // Data channel connects 15 ms after construction. The remote acknowledges
  // the probe after one simulated round trip of 40 ms.
  now=15;q.readyState="open";q.onopen?.();
  if(!unreliable.includes("hi")) { now=events[0][0];events[0][1](); }
  assert(unreliable.includes("hi"));
  now+=40;q.onmessage({data:"ok"});
  const readyMs=now;
  if(!ref)assert.equal(readyMs,55);
  c.dataChannel.bufferedAmount=320*1024;
  const move=i=>host.message(JSON.stringify({t:"state",p:[i,0,0],n:i}));
  const frames=Math.min(fps,40);
  for(let i=0;i<frames;i++)move(i);
  const sent=unreliable.filter(s=>s.startsWith('{"t":"state"')).length;
  if(!ref)assert.equal(sent,frames);
  q.bufferedAmount=300*1024; move(200);
  q.readyState="closed";move(201);
  assert.equal(unreliable.filter(s=>s.startsWith('{"t":"state"')).length,sent);
  assert(!ordered.some(s=>s.includes('"state"')));
  link.stop();
  if(!ref) {
    n.ws.onmsgobj({t:"state",id:2,p:[1,0,0],n:10,ld:1});
    ticks.get(46.2)(0.05); assert.equal(options.length,0);
    n.ws.onmsgobj({t:"join",id:2,name:"remote",role:"police",look:appearance,body});
    ticks.get(46.2)(0.05);
    assert.equal(C.netRemoteActor(2)._mass,56);
    assert.equal(C.netRemoteActor(2).char._mass,56);
    assert.equal(options[0].stature,1.12); assert.equal(options[0].physique,"slim");
    assert.equal(options[0].skin,123); assert.equal(options[0].torso,0x1d2e55);
  }
  console.log(JSON.stringify({ref:ref||"working",frontier,fps,worlds,fallbackWorlds,readyMs,sent,frames}));
}
