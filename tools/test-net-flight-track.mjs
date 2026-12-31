// Remote aircraft draw clock, turn/bank prediction and overflight collisions.
// No browser, network or model downloads. Supply --ref for a matched replay.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import vm from "node:vm";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
const ref=process.argv.includes("--ref")&&process.argv[process.argv.indexOf("--ref")+1];
const source=(file,rev)=>rev?execFileSync("git",["show",rev+":src/net/"+file+".js"],{encoding:"utf8"})
  :readFileSync(new URL("../src/net/"+file+".js",import.meta.url),"utf8");
const scripts=new Map();
function load(rev,world=false) {
  let now=0;
  const ticks=new Map(), callback=(p,fn)=>ticks.set(p,fn);
  const hit={player:0,ped:0,cop:0};
  const CBZ={game:{mode:"city",state:"playing"},onAlways:callback,onUpdate:callback,
    player:{pos:new THREE.Vector3()},city:{arena:{root:new THREE.Group()}},
    airframes:{build:()=>new THREE.Group(),types:["jet","single"]},
    milModels:{has:()=>true,build:()=>({group:new THREE.Group()})},
    cityBuildAmbientCarVisual:()=>new THREE.Group(), makeCharacter:()=>({group:new THREE.Group()}), cityPeds:[],cityCops:[],cityCars:[],
    cityKillPed(){hit.ped++},cityHurtCop(){hit.cop++},cityHurtPlayer(){hit.player++}};
  const env=vm.createContext({window:{CBZ},console,THREE,performance:{now:()=>now},
    setTimeout(){},addEventListener(){},document:{addEventListener(){}}});
  for(const f of world?["net","netactors","networld"]:["net","netactors"]) {
    const key=f+rev;
    if(!scripts.has(key))scripts.set(key,new vm.Script(source(f,rev),{filename:f+".js"}));
    scripts.get(key).runInContext(env);
  }
  const N=CBZ.net;
  Object.assign(N,{active:true,id:1,hostId:1,send(){},sendEv(){}});
  N.players.set(2,{name:"Jet"});N.players.set(3,{name:"Wing"});
  return {CBZ,N,hit,ticks,clock(t){now=t;},receive(m){N._handlers.state[0](m);},
    draw(t,dt){now=t;CBZ.wallDt=dt;ticks.get(.02)?.();ticks.get(46.2)(dt);}};
}
const q100=x=>Math.round(x*100)/100;
function sample(id,n,type,v,p,q,sign=1) {
  const wire=q.toArray().map(a=>Math.round(a*sign*1000)/1000);
  const xyz=p.toArray().map(q100);
  return {t:"state",id,n,p:xyz,h:0,s:0,hp:200,w:0,fly:[type,...xyz,...wire,v]};
}
const horizon=7800;
// Piecewise pilot input with finite roll/pitch rates. Reverse a hard bank,
// pull up, dive and level off. The trailing jet turns a little later.
function path(speed,jet) {
  const history=[], p=new THREE.Vector3(170,245+(jet?9:0),jet?145:40);
  let bank=0,pitch=0,yaw=2.93;
  const approach=(a,b,k)=>a+Math.min(k,Math.max(-k,b-a));
  for(let n=0;n<=horizon;n++) {
    const u=n-(jet?140:0);
    const command=u<1350?0:u<2800?.95:u<4450?-.98:u<5600?.65:0;
    bank=approach(bank,command,jet?.0034:.0012);
    pitch=approach(pitch,u<2000?0:u<3330?.25:u<4700?-.19:0,jet?.0008:.00038);
    yaw-=Math.sin(bank)*(jet?.001:.00044);
    p.x+=speed*Math.sin(yaw)*Math.cos(pitch)/1000;
    p.z+=speed*Math.cos(yaw)*Math.cos(pitch)/1000;
    p.y+=speed*Math.sin(pitch)/1000;
    const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch,yaw,bank,"YXZ"));
    history.push({p:p.clone(),q});
  }
  return history;
}
// The real control integrator and tuning rows used by playeraircraft.js
// and strategic.js. Run a second pass with thrust, stall and turn bleed.
const engine={game:{},onUpdate(){},onAlways(){}};
const flightEnv=vm.createContext({window:{CBZ:engine,THREE},THREE,console,addEventListener(){}});
for(const file of ["aircraftphysics","playeraircraft"]) {
  const src=readFileSync(new URL("../src/city/"+file+".js",import.meta.url),"utf8");
  vm.runInContext(src,flightEnv,{filename:file+".js"});
}
function powered(speed,jet) {
  const history=[], p=new THREE.Vector3(170,245+(jet?9:0),jet?145:40);
  const row=engine.cityWingRow(jet?"jet":"airliner");
  const state={airspeed:speed,heading:2.93,pitch:0,roll:0,thr:.48};
  for(let n=0;n<=horizon;n++){
    if(n%10===0) {
      const t=n-(jet?140:0);
      const roll=t<1350?0:t<2800?1:t<4450?-1:t<5600?.7:0;
      const pitch=t<2000?0:t<2440?.85:t<3330?0:t<4140?-.9:t<4500?.4:0;
      engine.aeroPhysics.planeStep(state,{pitch,roll,yaw:0,thr:0},.01,{agl:p.y},row);
    }
    p.x+=state.vx*.001;p.y+=state.vy*.001;p.z+=state.vz*.001;
    const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-state.pitch,state.heading,state.roll,"YXZ"));
    history.push({p:p.clone(),q,speed:Math.round(state.airspeed)});
  }
  return history;
}
const profiles=[
  {jet:80,wing:50,hz:40,fps:60,oneWay:5,jitter:2,loss:0},
  {jet:165,wing:125,hz:30,fps:60,oneWay:45,jitter:14,loss:.04},
  {jet:200,wing:165,hz:20,fps:30,oneWay:90,jitter:33,loss:.08},
  {jet:200,wing:125,hz:40,fps:60,oneWay:160,jitter:42,loss:.12},
];
const pct=(a,k)=>+a.sort((a,b)=>a-b)[Math.floor(k*a.length)].toFixed(3);
function replay(config,paths,rev,enabled,timing=false) {
  const {CBZ,N,clock,receive,draw}=load(rev);
  N.tune.flightPredict=enabled;
  if(timing)CBZ.player._aircraft={};
  const next=[300,300];
  let seed=17604;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const {jet,wing,hz,fps,oneWay,jitter,loss}=config;
  const messages=[], errors=[[],[]],angles=[[],[]], offsets=[[],[]], skips=[-1,-1];
  for(const i of [0,1])for(let f=0;;f++){
    const n=Math.round(f*1000/hz)+i*7;
    if(n>=horizon)break;
    if(rand()<loss)continue;
    const {p,q,speed}=paths[i][n];
    const msg=sample(i+2,n+41000*i,i?"jet":"b2_spirit",speed??(i?jet:wing),p,q,f%17===0?-1:1);
    messages.push({i,msg,t:n+oneWay+rand()*jitter});
  }
  messages.sort((a,b)=>a.t-b.t);
  let cursor=0;
  for(let frame=0;;frame++){
    const t=Math.round(frame*1000/fps);
    if(t>=horizon)break;
    while(cursor<messages.length&&messages[cursor].t<=t){
      const {i,msg,t:stamp}=messages[cursor++];
      if(msg.n<=skips[i])continue; // net.js ignores stale quick packets
      skips[i]=msg.n;
      clock(stamp);receive(msg);
      if(timing && stamp>=next[i]){
        next[i]=stamp+1800;
        N._evHandlers.airtime[0]({id:i+2,to:1,d:oneWay+i*41000});
      }
    }
    draw(t,1/fps);
    if(t<750)continue;
    for(const i of [0,1]){
      const R=CBZ.netRemoteActor(i+2), vis=R.carVis;
      assert(vis,"missing remote aircraft");
      assert.equal(R.carWay.last().n,skips[i]);
      const ideal=paths[i][t], delivered=paths[i][t-oneWay];
      errors[i].push(vis.position.distanceTo(ideal.p));
      offsets[i].push(vis.position.distanceTo(delivered.p));
      angles[i].push(vis.quaternion.clone().normalize().angleTo(ideal.q)*180/Math.PI);
    }
  }
  return [0,1].map(i=>({airframe:i?"jet":"b2",speed:i?jet:wing,
    pos90:pct(errors[i],.9),angular90:pct(angles[i],.9),transitAdjusted90:pct(offsets[i],.9)}));
}
for(const trajectory of [path,powered])for(const c of profiles){
  const paths=[trajectory(c.wing,false),trajectory(c.jet,true)];
  const before=replay(c,paths,ref||null,false),after=replay(c,paths,null,true);
  const timed=replay(c,paths,null,true,true);
  console.log(JSON.stringify({trajectory:trajectory.name,profile:c,before,after,timed}));
  for(let i=0;i<2;i++){
    assert(timed[i].pos90<=after[i].pos90,"peer baseline must improve or preserve p90");
    assert(timed[i].angular90<=after[i].angular90,"leave short-hop bank accuracy intact");
    // (next door the plain track is as good, without a bank to follow)
    if(c.oneWay>20)assert(after[i].pos90<before[i].pos90,"position error must improve");
    assert(after[i].angular90<before[i].angular90,"bank/turn error must improve");
  }
}

// Bound extrapolation across silence, break on a teleport, stop immediately,
// and never reuse one plane's trajectory when the pilot changes vehicles.
{
  const {CBZ,clock,receive,draw}=load(null);
  const actor=()=>CBZ.netRemoteActor(2);
  const send=(t,x,v=200,type="jet",alt=100)=>{
    clock(t);
    receive(sample(2,t,type,v,new THREE.Vector3(x,alt,1),new THREE.Quaternion()));
    draw(t,1/60);
  };
  send(10,0);send(60,10);send(110,20);
  assert.equal(actor().fly.motion.vx,200);
  assert.equal(actor().fly.motion.vy,0);
  assert.equal(actor().fly.motion.vz,0);
  draw(1100,1/60);
  assert(actor().at.x<=44 && actor().at.x>20);
  assert.equal(actor().carWay.last().x,20);
  send(1110,220);
  assert.equal(actor().at.x,220);
  assert.equal(actor().fly.motion.vx,0);
  send(1160,230);send(1210,232,0);
  draw(1300,1/60);
  assert.equal(actor().at.x,232);
  send(1310,1200);send(1360,3000);
  assert.equal(actor().fly.motion.vx,0);
  send(1410,3001,50,"b2_spirit");
  assert.equal(actor().carWay.length(),1);
  assert.equal(actor().fly.motion.vx,0);
  send(1460,3002,50,"b2_spirit",101);
  assert.equal(actor().fly.motion.vy,20);
  send(1510,3003,50,"b2_spirit",101);
  assert.equal(actor().fly.motion.vy,0);
}
{
  const {CBZ,clock,receive,draw,ticks,hit}=load(null,true);
  CBZ.cityPeds.push({nid:1,pos:new THREE.Vector3()});
  CBZ.cityCops.push({nid:2,pos:new THREE.Vector3()});
  function tick(t){
    draw(t,.1);
    ticks.get(61)(.1);
    ticks.get(45.6)(.1);
  }
  clock(100);
  receive(sample(2,100,"jet",200,new THREE.Vector3(0,400,0),new THREE.Quaternion()));
  tick(100);
  assert.deepEqual(hit,{player:0,ped:0,cop:0});
  assert.equal(CBZ.player.pos.length(),0);
  clock(200);
  receive({t:"state",id:2,n:200,p:[0,0,0],car:["sedan",0,0,0,16],hp:200});
  tick(200);
  assert.deepEqual(hit,{player:1,ped:1,cop:1});
  assert(CBZ.player.pos.length()>0);
}
console.log("Flight pose, mode changes, bounds, velocity, overflight and ground collisions passed.");
