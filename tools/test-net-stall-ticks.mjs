// Real loop.js in a virtual compositor. The JS thread still runs timers,
// but the next display callback can be withheld or report an old timestamp.
import vm from "node:vm";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/core/loop.js",import.meta.url),"utf8");

function rig(enabled=true) {
  let clock=0, pending=null, timer=null, wakes=0, renders=0, samples=0, drawMs=0;
  const events=[], stepped=[], waits=[], fps=[], doc={hidden:false};
  const C={
    game:{state:"playing",mode:"city",elapsed:0}, net:{active:true,players:new Map([[1,{}]])},
    CONFIG:{NET_STALL_TICKS:enabled}, renderer:{render(){renders++;clock+=drawMs;}},
    fmtTime:String,el:{timer:{}},sampleFPS(dt){samples++;fps.push(dt);}, always:[],
    updaters:[{fn(dt){
      assert.ok(dt>=0&&dt<=0.1);
      assert.ok(!stepped.length||C.now>stepped.at(-1));
      stepped.push(C.now);
      while(events.length&&events[0]<=clock) waits.push(clock-events.shift());
    }}]
  };
  const ctx={window:{CBZ:C},document:Object.assign(doc,{addEventListener(){}}),performance:{now:()=>clock},
    requestAnimationFrame(fn){assert.equal(pending,null,"two drawing callbacks");pending=fn;},
    setTimeout(fn,ms){assert.equal(timer,null,"two rescue timers");timer={fn,at:clock+ms};return 1;},
    console:{error(msg,err){throw err || new Error(msg);}}
  };
  vm.runInNewContext(source,ctx);
  function advance(now){
    while(timer&&timer.at<=now) {
      const {fn,at}=timer;
      timer=null;
      clock=Math.max(clock,at);
      wakes++;
      fn();
    }
    clock=now;
  }
  function display(now,stamp=now,cost=0){advance(now);drawMs=cost;const f=pending;pending=null;f(stamp);}
  return {C, events, doc, fps, advance, display, boot:()=>C.startLoop(), stepped,
    stats:()=>({renders,samples,wakes,steps:stepped.length,queued:events.length,
      maxDispatchMs:Math.max(0,...waits),maxSimGapMs:Math.max(0,...stepped.slice(1).map((t,i)=>t-stepped[i])),
      droppedMs:Math.round(1000*(C.droppedWorldTime||0))})};
}
function gap(enabled) {
  const r=rig(enabled);
  r.boot(); r.display(20);
  for(let t=21;t<2344;t+=140)r.events.push(t);
  r.advance(2343);
  assert.equal(r.stats().renders,1);
  assert.equal(r.stats().samples,1);
  r.display(2344);r.display(2364);
  assert.equal(r.stats().renders,3);
  assert.equal(r.fps[1],0.25);
  return r.stats();
}
const before=gap(false), after=gap(true);
assert.equal(before.maxDispatchMs,2323);
assert.ok(after.maxDispatchMs<=75&&after.maxSimGapMs<=75&&after.droppedMs===0);

// out of sight the world of a room goes on, undrawn (core/loop.js)
{ const r=rig(true); r.boot(); r.display(20); r.doc.hidden=true; const was=r.stats(); r.advance(1020);
  assert.ok(r.stats().steps-was.steps>=10,"hidden, with others in the room"); assert.equal(r.stats().renders,was.renders); }
for(const disabled of ["inactive","alone","held","card","fixed","other","paused","config","drawHeld","noRender"]){
  const r=rig();
  r.boot();r.display(20);
  const c=r.C;
  if(disabled==="inactive")c.net.active=false;
  if(disabled==="alone")c.net.players.clear();
  if(disabled==="hidden")r.doc.hidden=true;
  if(disabled==="held")c.loopHold=true;
  if(disabled==="drawHeld")c.drawHeld=true;
  if(disabled==="card")c.cardUp=1;
  if(disabled==="fixed")c.fixedStep={on:()=>true};
  if(disabled==="other")c.game.mode="survival";
  if(disabled==="paused")c.game.state="paused";
  if(disabled==="noRender")c.CONFIG.RENDER_FRAMES=false;
  if(disabled==="config")c.CONFIG.NET_STALL_TICKS=false;
  r.advance(2500);
  assert.equal(r.stats().steps,1,disabled);
  assert.equal(r.stats().wakes,1,disabled);
}
for(const oldStamp of [60,95,99]){
  const r=rig();r.boot();r.display(20);r.advance(95);
  assert.equal(r.stats().steps,2);
  r.display(99,oldStamp);r.display(115);
  assert.deepEqual(r.stepped,[20,95,115]);
  assert.equal(r.fps.length,3);
  assert.ok(r.fps[1]>=0.075);
  assert.equal(r.stats().renders,3);
}
const normal=rig();normal.boot();
for(let i=1;i<=600;i++)normal.display(i*16);
assert.equal(normal.stats().renders,600);
assert.equal(normal.stats().steps,600);
assert.ok(normal.stats().wakes<160);
const alone=rig();alone.C.net.active=false;alone.boot();
for(let i=1;i<=600;i++)alone.display(i*16);
assert.equal(alone.stats().wakes,0);
const long=rig();long.boot();long.display(20);long.advance(60000);
assert.equal(long.stats().steps,33);
assert.equal(long.stats().wakes,33);
console.log({before,after,normal:normal.stats(),soloWakes:alone.stats().wakes});

// Optional replay of the duel trace's recorded render intervals and receipt
// times. JS timers run between renders only. This isolates the wait until an
// updater can consume a packet and says nothing about time to visible pixels.
if(process.argv[2]){
  const rows=JSON.parse(readFileSync(process.argv[2],"utf8"));
  for(const [client,data] of rows.entries()) {
    const frames=data.stage.render,t0=frames[0][0]-20;
    for(const enabled of [false,true]){
      const r=rig(enabled);
      r.events.push(...data.packet.map(([t,delay])=>t+delay-t0).filter(t=>t>=20&&t<=frames.at(-1)[0]-t0).sort((a,b)=>a-b));
      r.boot();
      for(const [start,end] of frames)r.display(start-t0,start-t0,end-start);
      console.log({client,enabled,...r.stats()});
    }
  }
}
