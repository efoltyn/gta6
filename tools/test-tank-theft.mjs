import {loadGame,startRun} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const [device="phone",world="GangCity"]=process.argv.slice(2);
// Country-border paths use a canvas API missing from the headless DOM.
globalThis.Path2D ||= class { moveTo(){} lineTo(){} };
const G=loadGame({device,frontier:world==="Frontier"}), C=G.CBZ;
import {readFileSync} from "node:fs";
// city-node has no currentScript.getAttribute and does not fetch the army realm.
C.studio ||= {};
C.studio.root="src/";
C.army.io.text=async rel=>readFileSync(new URL("../src/"+rel,import.meta.url),"utf8");
assert.ok(C.doorContact);
const now=()=>Number(process.hrtime.bigint())/1e6;
const t0=now();
await startRun(G,{origin:"exec"});

const build=C.milModels.build; C.milModels=Object.create(C.milModels,{build:{writable:true}});
// Include preparation in the measured work, even on frames where no
// vehicle was placed. Never count a faster final build as the entire cost.
const prepare=C.milModels.prepare, prepared=new Map(),slices=[];
Object.defineProperty(C.milModels,"prepare",{value:function*(id,opts){
  const it=prepare.call(this,id,opts);
  for(;;) {
    const t=now(),step=it.next();
    if(slice)slice.push([id+"/prepare",now()-t]);
    if(step.done)return;
    prepared.set(id,(prepared.get(id)||0)+1);
    yield step.value;
  }
}});
let slice;
C.milModels.build=function(...args){
  const start=now(),unit=build.apply(this,args);
  if(slice)slice.push([args[0],now()-start]);
  return unit;
};
const off=C.worldOff("military");
C.player.pos.set(-350+off.dx,.2,-700+off.dz);
C.camera.position.copy(C.player.pos);
for(let j=0;j<220&&C.fortBrandtFleet?.state()!=="ready";j++){
  slice=[];await G.play(1);
  if(slice.length)slices.push(slice);
}
slice=null;
G.print("template yields",Object.fromEntries(prepared));
assert.equal(C.fortBrandtFleet.state(),"ready");
for(const id of ["a400m","b52","ah64_apache","uh60_black_hawk","m1_abrams","bradley_ifv","b2_spirit"])assert.ok(prepared.get(id)>1,id+" template never prepared");
G.print("fleet build peak count and ms",Math.max(...slices.map(s=>s.length)),Math.max(...slices.map(s=>s.reduce((t,x)=>t+x[1],0))),"worst models",slices.flat().sort((a,b)=>b[1]-a[1]).slice(0,4));
G.print(C.fortBrandtFleet?.work(),C.player.pos);
const tanks=C.cityMilitaryVehicles.filter(v=>v.kind==="tank"&&!v.taken&&!v._world);
G.print(device,world,C.game.state,"load",now()-t0,"ms",G.errors.length,G.loadErrors.map(x=>x[0]),tanks.length,tanks.slice(0,1).map(v=>[v.pos,v.heading,v.footW,v.footL]));
if(!tanks.length)G.print(G.errors.slice(-2),G.warns.slice(-3));
for(let i=0;C.cardUp&&i<240;i++)await G.play(1);
const v=tanks[0],P=C.player;
assert.ok(v);
const ca=Math.cos(v.heading),sa=Math.sin(v.heading),side=v.footW/2+.63;
const x0=v.pos.x,z0=v.pos.z;
function stand(d){
  P.pos.set(x0+ca*d,v.pos.y+.15,z0-sa*d); P.vy=0;P.grounded=true;
  C.camera.position.copy(P.pos);
}
stand(side+2);
let tries=0,contacts=0;
const attempt=C.doorAttempt;
C.doorAttempt=(point,kick,gives,fn)=>attempt(point,kick,gives,()=>{if(kick)contacts++;else tries++;fn();});
const timed=[];
let phase="arrival";
for(const u of C.updaters){
  const f=u.fn;
  u.fn=function(dt){
    const t=now(),r=f.call(this,dt),d=now()-t;
    if(d>=4)timed.push([+d.toFixed(2),phase,u.order,f.name]);
    return r;
  };
}
async function frames(name,n){
  phase=name;
  let a=[];
  for(let i=0;i<n;i++){
    const t=now(); await G.play(1);a.push(now()-t);
  }
  a.sort((a,b)=>a-b);
  G.print(phase,"n",n,"median p95 max >50",...[.5,.95,.999].map(k=>+a[Math.floor(n*k)].toFixed(2)),a.filter(d=>d>=50).length,P.pos,C.game.state,P.dead);
}
await frames("arrival",35);
assert.equal(C.cityBoardMilitaryVehicle(v),false,"out of reach");
stand(side);
C.cam.yaw=v.heading+Math.PI/2;
C.keys.w=true;
await frames("approach",25);
C.keys.w=false;
G.print("lock",v.taken,C.game.wanted,C.cam.yaw,tries,contacts);
assert.ok(tries>0&&!v.taken);
for(let i=1;i<=8&&!v.taken;i++){
  C.cam.yaw=v.heading+Math.PI/2;
  const tried=C.doorStrike();
  await frames("strike-"+i,18);
  G.print("strike",i,tried,v._doorWear,v.taken,C.game.wanted,contacts);
}
assert.ok(contacts>=3&&v.taken&&C.cityArmorRec()===v&&C.game.wanted>=3);
const {Session}=await import("node:inspector");
const session=new Session();
const post=method=>new Promise((ok,fail)=>session.post(method,(e,r)=>e?fail(e):ok(r)));
if(process.env.PROFILE){
  session.connect(); await post("Profiler.enable");await post("Profiler.start");
}
C.keys.w=true;
await frames("drive",90);
if(process.env.PROFILE){
  const {profile}=await post("Profiler.stop");
  session.disconnect();
  const nodes=profile.nodes;
  for(const q of nodes)q.total=q.hitCount||0;
  for(let i=nodes.length-1;i>=0;i--){
    const q=nodes[i];for(const k of q.children||[])q.total+=nodes[k-1]?.total||0;
  }
  for(const how of ["hitCount","total"]){
    const seen=new Set();let printed=0;
    for(const q of [...nodes].sort((a,b)=>b[how]-a[how])){
      const f=q.callFrame,k=(f.url||"").split("/").pop()+"#"+(f.lineNumber+1)+" "+(f.functionName||"");
      if(seen.has(k))continue;seen.add(k);G.print(how,q.hitCount,q.total,k);
      if(++printed>=36)break;
    }
  }
}
assert.ok(Math.hypot(v.pos.x-x0,v.pos.z-z0)>1);
C.keys.w=false;
C.cityExitArmor();
assert.ok(!P.driving&&!v.taken&&v._hatchOpen&&!v._colliderDetached);
G.print("attempts",tries,contacts,C.game.wanted,C.fortAudit?.().impossibleOrders);
G.print("dist",Math.hypot(v.pos.x-x0,v.pos.z-z0),"steps",timed.sort((a,b)=>b[0]-a[0]).slice(0,18),G.errors.map(e=>e.split("\n")[0]).slice(-2));
