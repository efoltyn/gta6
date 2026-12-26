// A 100m chase with 100ms of transit. Test the actual airgun receiver,
// local aircraft history and native relative-motion contact sweep.
import assert from "node:assert/strict";
import vm from "node:vm";
import {createRequire} from "node:module";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
import {readFileSync} from "node:fs";
const scripts=["net/net","city/airfight","net/netseen","net/netair"].map(k=>
  new vm.Script(readFileSync(new URL("../src/"+k+".js",import.meta.url),"utf8"),{filename:k}));
function trial({history=true,ai=false,stale=false,clock=true,extra=0,curve="chase"}={}){
  let now=50000;
  const damage=[], ticks=new Map(), pos={x:0,y:130,z:118};
  const c={pos,vx:0,vy:0,vz:100};
  const shooter={id:1,fly:{type:"f35",up:now,sampled:now-(stale?4001:100),other:-10900,q:[0,0,0,1]},
    clock:{baseline:()=>clock?11100:null},carWay:{last:()=>({x:0,y:130,z:0,v:100,n:38900})}};
  const C={game:{mode:"city",state:"playing"},player:{pos,_aircraft:c},netRemoteActor:()=>shooter,
    netWanted:()=>5,cityPlayerAircraftDamage:d=>damage.push({d,at:now-50000}),onAlways:(n,f)=>ticks.set(n,f)};
  const ctx=vm.createContext({window:{CBZ:C,THREE},THREE,console,performance:{now:()=>now}});
  for(const script of scripts)script.runInContext(ctx);
  const n=C.net;Object.assign(n,{active:true,id:2,hostId:1});n.players.set(1,{});
  const record=ticks.get(52.09);
  for(let t=-120;t<=0;t+=10){
    now=50000+t;
    pos.z=118+t*.1;
    if(curve==="teleport"&&t<-30)pos.z+=100;
    if(curve==="crossing"||curve==="swerve"){
      c.vx=240;c.vz=0;pos.x=(t+40)*.24;pos.z=56.4;
      if(curve==="swerve")pos.y=130+Math.max(0,13-Math.abs(t+40)*.34);
    }
    if(history)record();
  }
  const packet={e:"airgun",id:1,to:2,b:[0,1300,80,0,0,11000],n:38900-extra,s:1,ai:ai?1:undefined};
  const receive=n._evHandlers.airgun[0];
  receive(packet);receive(packet);
  for(let i=0;i<210;i++){
    now++;pos.x+=c.vx*.001;pos.z+=c.vz*.001;
    C.airFight.step(.001);
  }
  assert(damage.length<=1,"one incoming packet can apply damage once");
  if(damage.length)assert.equal(damage[0].d,ai?5:18);
  return damage[0]?.at??null;
}
const raw=trial({history:false}),corrected=trial();
assert.equal(raw,106);
assert.equal(corrected,14);
assert.equal(trial({extra:80}),7); // total compensation capped at 90ms
assert.equal(trial({ai:true}),raw);
assert.equal(trial({stale:true}),raw);
assert.equal(trial({clock:false}),raw);
assert.equal(trial({curve:"teleport"}),raw);
assert.equal(trial({curve:"crossing"}),0);
assert.equal(trial({curve:"crossing",history:false}),null);
assert.equal(trial({curve:"swerve"}),null); // endpoints alone would imply a hit
console.log(JSON.stringify({transitMs:100,rangeM:100,arrivalToDamageMs:{raw,corrected},
  shotToDamageMs:{raw:100+raw,corrected:100+corrected}}));
console.log("Native chase, crossing, evasive arc, clock expiry, AI, teleport and duplicate checks passed.");
