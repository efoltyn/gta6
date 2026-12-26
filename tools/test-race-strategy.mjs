// Real solver at phone and desktop simulation steps, no renderer.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const session=require("../src/race/race_session.js");
const P=require("../src/race/race_physics.js"),AI=require("../src/race/race_ai.js");
const {DIMS:D,PIT,GRID,ds}=require("../src/race/race_core.js");
const dt=1/30;
const situate=(e,s,u,v=0)=>{
  const c=e.car=P.createCar({id:e.i,s,u,number:e.number,isPlayer:e.player});
  c.vel.x=Math.sin(c.yaw)*v;c.vel.z=Math.cos(c.yaw)*v;c.speed=v;
  e.driver=null;
  return c;
};
// Photo finish in the same frame. The second entry crosses first.
for(const fps of [24,30,60,90]){
  let paid;
  const S=session.create({field:2,laps:1,playerSlot:0,on:{finish:(_,p)=>{paid=p;}}});
  S.begin();S.phase="race";S.raceT=21;
  S.entries.forEach((e,i)=>{
    const c=situate(e,D.L-(i?.13:.32),i?3:-3,45);
    c.lapS=c.s;c._lapHW=0;c.lapStartT=0;c.t=21;
  });
  S.step(1/fps,{throttle:.8});
  assert.equal(S.phase,"done");
  assert.equal(paid,2);
  assert.equal(S.finishOrder[0].i,1);
  const margin=S.interval(...S.entries);
  assert(margin>.0036&&margin<.0049,margin);
  console.log("Photo finish",fps,"fps",margin.toFixed(5),"s");
}
// Reverse through timing line and cut across the middle.
{
  const S=session.create({field:2,laps:2,playerSlot:0});
  S.begin();S.phase="race";const e=S.me;
  const c=situate(e,D.L-.25,-36,34);
  c.lapS=c.s;c._lapHW=0;c.t=10;c.lapStartT=0;
  S.step(dt,{});
  assert.equal(c.lap,0);assert.equal(c.invalidLaps,1);assert(!c.bestLap);
  assert(!e.finishT);
  const safe=situate(e,D.L-.25,PIT.fastU,22);
  safe.lapS=safe.s;safe._lapHW=0;safe.t=30;safe.lapStartT=0;
  S.step(dt,{});assert.equal(safe.lap,1);assert(safe.bestLap>30);
  safe.vel.x*=-1;safe.vel.z*=-1;
  S.step(dt,{});assert.equal(safe.lap,1);
  safe.vel.x*=-1;safe.vel.z*=-1;
  S.step(dt,{});assert.equal(safe.lap,1);assert.equal(safe.lapTimes.length,1);
}
// Only a full stationary stop in the marked concrete stall earns fresh tyres.
{
  const S=session.create({field:2,laps:5,playerSlot:0});
  S.begin();S.phase="race";const c=situate(S.me,PIT.boxS(3),PIT.boxU);
  for(const w of c.wheels){w.wear=.65;w.temp=126;}
  for(let i=0;i<60;i++)S.step(dt,{hold:true,brake:1});
  assert(c.pit && !c.pit.done && c.wheels[1].wear>=.65);
  S.step(dt,{throttle:.2});assert(!c.pit);assert(c.wheels[1].wear>=.65);
  for(let i=0;i<126;i++)S.step(dt,{hold:true,brake:1});
  assert(c.pit?.done && c.wheels.every(w=>w.wear<.001));
  assert.equal(c.gear,1);
}
// Wake cuts drag in line, a stopped or backwards car doesn't tow.
{
  const a=P.createCar({s:7}),b=P.createCar({s:16});
  a.speed=b.speed=48;P.draftAll([a,b]);assert(a.draft>.6&&b.draft===0);
  b.yaw+=Math.PI;P.draftAll([a,b]);assert.equal(a.draft,0);
  b.yaw-=Math.PI;b.speed=0;P.draftAll([a,b]);assert.equal(a.draft,0);
}
// Same gap, different preference for passing side. The line is equal cost.
{
  let s=0; while(Math.abs(AI.lineU(s))>.2 && s<D.L)s+=.2;
  const field=[P.createCar({id:0,s}),P.createCar({id:1,s:s+9})];
  const [a,b]=field;
  a.speed=45;b.speed=40;a.lapS=s+D.L;a.lap=b.lap=1;
  for (const [name,sign] of [["Brandt",-1],["Marchetti",1]]) {
    const d=AI.create(a,{name,skill:1,aggression:.5});d.drive(a,field,dt);
    assert.equal(d.passSide,sign,name);
  }
}
let duels=0, leadChanges=0;
const events=[];
for(const [seed,fps,reverse] of [[17,30,false],[17,60,false],[42,30,false],[42,60,false],[104,30,true],[190,40,true]]){
  const S=session.create({seed,auto:true,field:10,laps:5,playerSlot:5});
  if(reverse)for(const e of S.entries)e.gridSlot=9-e.i;
  S.begin();S.holdT=.5;
  for(const e of S.entries){
    const q=GRID.slot(reverse?9-e.i:e.i);
    assert(Math.abs(ds(e.car.s,q.s))<1e-5&&e.car.u===q.u);
  }
  const tactics=new Set();
  let frame=0;
  while(S.phase!=="done" && frame++<fps*145){
    S.step(1/fps);
    for(const e of S.entries){
      if (e.driver)tactics.add(e.driver.tactic);
      assert(Number.isFinite(e.car.lapS));assert(e.car.u<D.WALL_U+.5);
    }
  }
  assert.equal(S.phase,"done");assert.equal(S.finishOrder.length,10);
  assert(tactics.has("draft")&&tactics.has("inside")&&tactics.has("outside"));
  const rank=S.standings(),c=rank[0].car;
  assert(c.wheels[1].wear>c.wheels[0].wear);
  assert(c.wheels[1].temp>c.wheels[0].temp);
  assert.equal(S.board().rows[0].name,rank[0].name);
  assert.equal(S.leader,rank[0]);
  leadChanges+=S.leadChanges;duels+=S.duels;
  events.push({seed,fps,reverse,winner:rank[0].name,leadChanges:S.leadChanges,duels:+S.duels.toFixed(2),time:+rank[0].finishT.toFixed(3),tactics:[...tactics]});
}
assert(duels>4&&leadChanges>0);
console.log(JSON.stringify(events,null,2));
