// Node-only pursuit replay. Compare the same poses, packet losses and render
// times with --ref <commit>. --traces <path> also replays *.json.chase files
// that recorded both receiver and sender clock baselines (climb3 onwards).
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync, readdirSync} from "node:fs";
import {createRequire} from "node:module";
import {join} from "node:path";
import vm from "node:vm";

const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
const {Vector3:V,Quaternion:Q,Euler}=THREE;
const arg=k=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:null;
const source=name=>readFileSync(new URL("../src/"+name+".js",import.meta.url),"utf8");
function factory(ref) {
  const src=ref?execFileSync("git",["show",ref+":src/net/netactors.js"],{encoding:"utf8"}):source("net/netactors");
  const start=src.indexOf("function airTrack()"), end=src.indexOf("\n  }",start);
  assert(start>=0 && end>start);
  return vm.runInNewContext("("+src.slice(start,end+4)+")",{THREE});
}
const now=factory(), before=arg("--ref")&&factory(arg("--ref"));
const sim={game:{},onUpdate(){},onAlways(){}};
const scope=vm.createContext({window:{CBZ:sim,THREE},THREE,console,addEventListener(){}});
for(const name of ["aircraftphysics","playeraircraft"]) vm.runInContext(source("city/"+name),scope);

function tracker(make) {
  const motion=make();
  let last;
  return {
    push(n,f) {
      if (last && n<=last.n) return;
      motion.push(n,f,last);
      last={n,x:f[1],y:f[2],z:f[3],v:f[8]};
    },
    at(t,rtt) { return last && motion.at(t,last,rtt); },
    motion
  };
}
const pct=(arr,q)=>+arr[Math.ceil(arr.length*q)-1].toFixed(3);
function stats() {
  const distance=[], angle=[], wobble=[], angularStep=[], jerk=[];
  let prev, prior;
  return {
    add(t,x,p,q) {
      if (!x) return;
      const err=new V(x.x,x.y,x.z).sub(p);
      const delta=x.q.clone().multiply(q.clone().invert());
      assert(Number.isFinite(err.length()) && Math.abs(delta.length()-1)<1e-5);
      distance.push(err.length());
      angle.push(q.angleTo(x.q)*180/Math.PI);
      // Error at the middle of each consecutive frame triplet compared
      // with the line through its neighbors, in metres. Accounts for
      // irregular frame spacing, camera rate and real plane acceleration.
      const next={t,err,delta};
      if (prev && t-prev.t>=8 && t-prev.t<=100) {
        angularStep.push(delta.angleTo(prev.delta)*180/Math.PI);
        if (prior) wobble.push(prev.err.distanceTo(prior.err.clone().lerp(err,(prev.t-prior.t)/(t-prior.t))));
        // Third divided difference of tracking error over four frames.
        // Convert from metres per ms³ to kilometres per second³.
        next.v=err.clone().sub(prev.err).divideScalar(t-prev.t);
        if(prev.v) {
          next.a=next.v.clone().sub(prev.v).multiplyScalar(2/(t-prior.t));
          next.start=prior.t;
          if(prev.a) jerk.push(3e6*next.a.distanceTo(prev.a)/(t-prev.start));
        }
        prior=prev;
      } else prior=null;
      prev=next;
    },
    read() {
      const result={frames:distance.length};
      for (const [name,values] of Object.entries({metres:distance,degrees:angle,wobble,angularStep,jerk})) {
        values.sort((a,b)=>a-b);
        for(const q of [50,90,99]) result[name+q]=pct(values,q/100);
      }
      return result;
    }
  };
}

const horizon=10500;
function flight(jet) {
  // Use the production flight controls and rows, then quantize exactly as
  // net.js does. Include yaw, turn bleed, alternating banks and a steep dive.
  const row=sim.cityWingRow(jet?"jet":"airliner"), history=[];
  const st={airspeed:jet?188:134,heading:1.55,pitch:.01,roll:0,thr:.65};
  const pos=new V(jet?-90:30,450,20);
  for(let n=0;n<=horizon;n++) {
    if(n%10===0) {
      const t=n-(jet?180:0);
      const roll=t<900?0:t<2600?.9:t<3980?-.76:t<4890?0:t<6400?1:t<7800?-.63:t<9150?.92:0;
      const pitch=t<1540?0:t<2440?.84:t<3700?0:t<4640?-.78:t<5100?.28:t<7230?0:t<7830?-.41:t<8750?.75:0;
      sim.aeroPhysics.planeStep(st,{pitch,roll,yaw:t>5420&&t<6240?.58:0,thr:t>7040?-.4:0},.01,{agl:pos.y},row);
    }
    pos.x+=.001*st.vx; pos.y+=.001*st.vy; pos.z+=.001*st.vz;
    const q=new Q().setFromEuler(new Euler(-st.pitch,st.heading,st.roll,"YXZ"));
    history.push({p:pos.clone(),q,speed:Math.round(st.airspeed)});
  }
  return history;
}
function schedule(path,jet,delay,back,jitter,loss,hz,fps,gaps,trial) {
  const arrivals=[];
  let seed=17827+jet+trial*313;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let k=0;;k++) {
    const n=Math.round(k*1000/hz);
    if(n>horizon) break;
    if(rand()<loss || (gaps && ((n>=2310 && n<2440) || (n>=6380 && n<6570)))) continue;
    const {p,q,speed}=path[n];
    const f=[jet?"f35":"b2_spirit",...p.toArray().map(a=>Math.round(a*100)/100),
      ...q.toArray().map(a=>Math.round(a*(k%17?-1000:1000))/1000),speed];
    arrivals.push({n,f,when:n+delay+rand()*jitter});
  }
  arrivals.sort((a,b)=>a.when-b.when);
  return (motion,collect)=>{
    let cursor=0;
    for(let k=0;;k++) {
      const t=Math.round(k*1000/fps);
      if (t>=horizon) break;
      if(gaps && t>=4380 && t<4500) continue;
      while(cursor<arrivals.length && arrivals[cursor].when<=t) {
        const {n,f}=arrivals[cursor++];
        motion.push(n,f);
      }
      const x=motion.at(t-delay,delay+back);
      if(t>=700) collect.add(t,x,path[t].p,path[t].q);
    }
  };
}
function measured(data,i) {
  const offset=data.off.map(([rtt,off],k)=>rtt<data.end[k][0]?off:data.end[k][1]);
  const {frames,arrived}=data.pair[i];
  const truth=data.pair[1-i].frames.filter(f=>f[2]);
  return (motion,collect)=>{
    let cursor=0,index=1;
    for(const f of frames) {
      const t=f[0]-offset[i];
      if (t-data.epoch>=8500) break; // stop before damage
      while(cursor<arrived.length && arrived[cursor][0]<=f[0]) {
        const [,n,,wire]=arrived[cursor++];
        if(wire) motion.push(n,wire);
      }
      if(!Number.isFinite(f[14])) continue;
      const x=motion.at(f[0]-data.walls[i]-f[14],Number.isFinite(f[15])?f[14]+f[15]:0);
      if(t-data.epoch<550 || !f[2] || !f[3] || f[6]===false) continue;
      const u=t+offset[1-i];
      while(index<truth.length && truth[index][0]<u) index++;
      if(index>=truth.length) break;
      const a=truth[index-1], b=truth[index], gap=b[0]-a[0];
      if(gap<=0 || gap>150 || u<a[0]) continue;
      const k=(u-a[0])/gap;
      const p=new V().fromArray(a[2]).lerp(new V().fromArray(b[2]),k);
      const q=new Q().fromArray(a[2],3).normalize().slerp(new Q().fromArray(b[2],3).normalize(),k);
      collect.add(t,x,p,q);
    }
  };
}
function run(name,replays) {
  function replay(make) {
    const collect=stats();
    for(const fn of replays) fn(tracker(make),collect);
    return collect.read();
  }
  const baseline=before?replay(before):undefined, result=replay(now);
  assert(result.frames>100);
  console.log(JSON.stringify({name,baseline,result}));
  return result;
}
const paths=[flight(false),flight(true)];
for (const [label,...config] of [
  ["lan",5,5,2,0,40,60,false],["regional",45,45,14,.04,30,60,false],
  ["wifi",80,80,26,.08,30,60,true],["distant",130,130,32,.1,20,30,true],
  ["ocean",180,180,42,.12,40,60,true],["asym-up",80,140,29,.08,30,60,true],
  ["asym-down",140,80,29,.08,30,60,true]
]) {
  for(const i of [0,1]) {
    const name=label+"-"+(i?"f35":"b2");
    const result=run(name,Array.from({length:5},(_,trial)=>schedule(paths[i],i,...config,trial)));
    assert(result.metres90<(label.startsWith("asym")?8:3),name+" p90");
    assert(result.metres99<11,name+" p99");
    assert(result.degrees90<26,name+" attitude");
    assert(result.wobble90<1.5,name+" movement");
  }
}
if(arg("--traces")) {
  const dir=arg("--traces"), all={};
  for(const name of readdirSync(dir).filter(s=>s.endsWith(".json.chase")).sort()) {
    const data=JSON.parse(readFileSync(join(dir,name),"utf8"));
    if(!data.pair.every(r=>r.frames.some(f=>Number.isFinite(f[15])))) continue;
    for(const i of [0,1]) {
      const test=measured(data,i);
      const game=name.endsWith("gc.json.chase")?"gc":"fr";
      const target=data.pair[1-i].final.role;
      (all[game+"-"+target]??=[]).push(test);
      run(name.split(".")[0]+"-"+target,[test]);
    }
  }
  assert(Object.keys(all).length,"No flight traces with measured baselines");
  for(const [key,replays] of Object.entries(all)) run("recorded-"+key,replays);
}

// Exercise failures with a reciprocal clock sample active, including a
// burst of stale updates, then a stop or teleport on the recovering link.
for (const [x,speed] of [[30,0],[30,200],[33,2],[50,200],[920,200]]) {
  const track=tracker(now);
  const send=(n,pos,v)=>track.push(n,["f35",pos,95,0,0,.707,0,.707,v]);
  send(0,0,200);send(50,10,200);send(100,20,200);send(150,30,200);
  const a=track.at(160,360);
  assert(Math.abs(a.x-68)<.01);
  send(100,3000,200);
  assert(track.at(1900,360).x<=90.001);
  assert(track.at(1900,0).x<=54.001);
  send(200,x,speed);
  assert.equal(track.at(400,360).x,x,"stop or teleport must snap immediately");
}
{
  const track=tracker(now);
  for (const n of [0,50,100,350]) track.push(n,["b2_spirit",0,130,.1*n,0,0,0,1,100]);
  assert.equal(track.motion.vz,0,"gap must not change interception velocity");
  assert(Math.abs(track.at(350,180).z-44)<.001,"aligned motion can bridge a lost update");
}
