/* Frontier construction alone, no animation loop or renderer.
   node tools/test-frontier-build-profile.mjs [--desktop] [--profile] [--warm]
   --warm makes a second run, using the first one's exact baked data. */
import {loadGame} from "./lib/city-node.mjs";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {serialize,deserialize} from "node:v8";
import {readFileSync} from "node:fs";
import {Session} from "node:inspector";
import {promisify} from "node:util";
import assert from "node:assert/strict";
const has = s => process.argv.includes("--"+s);
const device = has("desktop") ? "desktop" : "phone";
if (has("warm") && !has("child")) {
  const run = input => {
    const p = spawnSync(process.execPath,[...process.argv.slice(1),"--child",...(input?["--restore"]:[])],{input,maxBuffer:64*1024*1024});
    assert.equal(p.status,0,p.stderr.toString());
    return deserialize(p.stdout);
  };
  const start = run(), end=run(serialize(start.store));
  console.log(start.summary, end.summary);
  for (const layer of ["frontier-range-light","frontier-dunes"]) assert(end.summary.hits.includes(layer),layer);
  assert.equal(start.summary.digest,end.summary.digest);
  assert.deepEqual(start.summary.towns,end.summary.towns);
  assert.equal(start.summary.range,end.summary.range);
  assert.equal(start.summary.townscape,end.summary.townscape);
} else {
  const g = loadGame({frontier:true,device,search:"seed=90210"});
  const {CBZ:C, errors, print} = g, F=C.frontier, warm=has("restore");
  Object.assign(C.game,{mode:"city",cityOrigin:"exec"});
  const store=warm?deserialize(readFileSync(0)):new Map(), hits=[];
  C.bakeGet = (name,sig) => {
    const v = store.get(name);
    if (v?.sig===sig) { hits.push(name); return v.arrays; }
    return null;
  };
  C.bakePut = (name,sig,arrays) => store.set(name,{sig,arrays});
  const times={}, samples=[], start=()=>performance.now();
  let stage=null,last=0, done=false;
  C.bootStep=k=>{
    if (stage) times[stage] = Math.round(start()-last);
    last=start();
    stage=k.replace(/^lm:frontier-|\.js$/g,"");
    if (stage==="motels") done=true;
  };
  const session = new Session(), post=promisify(session.post.bind(session));
  if(has("profile")) { session.connect(); await post("Profiler.enable"); await post("Profiler.start"); }
  const it=C.buildCity.steps(45,-683);
  while (!done && !it.next().done) {}
  if (has("profile")) {
    const {profile:p}=await post("Profiler.stop"); session.disconnect();
    const totals=new Map();
    for (const n of p.nodes) {
      const frame=n.callFrame;
      const k=[frame.url.split("/").pop(),frame.functionName,frame.lineNumber+1].join(":");
      totals.set(k,(totals.get(k)||0)+n.hitCount);
    }
    samples.push(...[...totals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,32));
  }
  assert(done); assert.deepEqual(errors,[]);
  const sig=createHash("sha256"), towns=[];
  const range=createHash("sha256"), townscape=createHash("sha256");
  for (const k of ["A","B","C","D","E","wood","R","S"]) range.update(F.rangeLook.pictures[k]);
  let land=0, vertices=0;
  const A=F.arena;
  A.root.traverse(o=>{
    if(o.name==="painted"||o.name==="paintedFlat"){
      for(const v of Object.values(o.geometry.attributes)) townscape.update(v.array);
      if(o.geometry.index) townscape.update(o.geometry.index.array);
    }
    if(o.name!=="Frontier land") return;
    land++;
    for(const v of Object.values(o.geometry.attributes)) sig.update(v.array);
    if(o.geometry.index) sig.update(o.geometry.index.array);
    vertices+=o.geometry.attributes.position.count;
  });
  for (const t of F.towns) towns.push([t.name,t.layout?.lots.length,t.shops?.length]);
  assert.equal(towns.length,17);
  sig.update(JSON.stringify(A.lots.map(l=>[l.cx,l.cz,l.w,l.d,l.kind,l.building?.name])));
  const field=[];
  for(let x=-4934;x<6650;x+=41.9) for(let z=-3920;z<2950;z+=43.1) field.push(F.height(x,z));
  for(let x=1240;x<3820;x+=10.3) for(let z=-1310;z<2870;z+=12.1) field.push(F.height(x,z));
  sig.update(new Float32Array(field));
  const bytes=Object.fromEntries([...store].map(([k,v])=>[k,Object.values(v.arrays).reduce((a,b)=>a+b.byteLength,0)]));
  townscape.update(JSON.stringify(F.towns.map(t=>t.layout?.heads)));
  const summary={device,warm,times,range:range.digest("hex"),townscape:townscape.digest("hex"),land,vertices,lots:A.lots.length,towns,points:field.length,digest:sig.digest("hex"),bytes,hits,samples};
  if(has("child")) process.stdout.write(serialize({summary,store:warm?null:store}));
  else print(JSON.stringify(summary,null,1));
}
