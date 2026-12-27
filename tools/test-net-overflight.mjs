// Drive actual host scoping and world packet encoding without a browser.
// Optional --ref <git revision> compares identical simulated flyovers.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const rooms = createRequire(import.meta.url)("../src/net/rooms.js");
const source = name => readFileSync(new URL("../src/net/" + name + ".js", import.meta.url), "utf8");
const net = source("net"), current = source("networld");
function unit(nid, x, z, y=0) {
  return { nid, pos:{x,y,z},group:{rotation:{y:0},position:{y}},hp:100,speed:2,v:10,heading:0,color:0x553344 };
}
function harness(world) {
  let now=1000, out=null;
  const ticks={}, at={x:0,y:130,z:0,v:103};
  const pilot={driving:true,fly:{},carWay:{last:()=>at},way:{last:()=>at}};
  const walker={way:{last:()=>({x:0,y:0,z:0})}};
  const C={cityPeds:[],cityCops:[],cityCars:[],game:{mode:"city",state:"playing",wanted:3},
    netRemoteActor:id=>id===2?pilot:id===3?walker:null,onAlways:(i,f)=>ticks[i]=f};
  vm.runInNewContext(net+"\n"+world,{window:{CBZ:C},THREE:{Vector3:class{},Matrix4:class{},Frustum:class{}},performance:{now:()=>now},addEventListener(){},setTimeout(){}});
  Object.assign(C.net,{active:true,id:1,hostId:1,feat:["to"],sendTo:(id,m)=>{
    if(id===3){if(m.t==="world")out.walker=structuredClone(m);return;}
    assert.equal(id,2);
    if(m.e==="meta"){assert(!out.packet);out.meta=structuredClone(m);}
    if(m.t==="world")out.packet=structuredClone(m);
  }});
  C.net.players.set(2,{});
  function tick(){
    now+=100;out={};ticks[61](.1);
    assert.equal(out.packet.n,now);assert.equal(out.packet.w,3);
    return out;
  }
  return {C,at,pilot,tick};
}
{
  const {C,at,pilot,tick}=harness(current);
  const plain=unit(1,12,1), armed={...unit(2,12,3),armed:true}, roof=unit(3,2,5,70);
  const cruiser=unit(4,350,2), medic={...unit(5,2,5),_emergency:true}, traffic=unit(6,30,2);
  C.net.players.set(3,{});
  C.cityPeds=[plain,armed,roof];
  C.cityCops=[{...unit(7,350,2),chaseCar:cruiser,curTarget:pilot}];
  C.cityCars=[cruiser,medic,traffic,{...unit(9,3,1),model:{detailStyle:"firetruck"}}];
  const ids=list=>list.map(r=>r[0]);
  const next=()=>{
    for (const u of [...C.cityPeds,...C.cityCars,...C.cityCops]) u.pos.x+=.2;
    const s=tick();
    assert.deepEqual(ids(s.packet.cp),[7]);
    for (const id of [2,3]) assert.ok(ids(s.packet.pd).includes(id));
    for (const id of [4,5,9]) assert.ok(ids(s.packet.cr).includes(id));
    return s;
  };
  const first=next();assert.equal(first.meta.peds.length,4);assert.equal(first.meta.cars.length,4);
  assert.equal(next().packet.pd.length,3);
  let ped=0,car=0;
  for(let i=0;i<12;i++){
    const {packet:p,walker}=next();
    assert.deepEqual(ids(walker.pd),[1,2,3]);
    assert.deepEqual(ids(walker.cr),[5,6,9]);
    ped+=ids(p.pd).includes(1);car+=ids(p.cr).includes(6);
  }
  assert.equal(ped,3);assert.equal(car,4);
  plain.hp=50;traffic.v=0;
  const hit=next().packet;
  assert.equal(hit.pd.find(r=>r[0]===1)[6],50);
  assert.equal(hit.cr.find(r=>r[0]===6)[4],0);
  traffic.v=10;
  C.cityPeds.push(unit(8,0,0));
  const entry=next();assert.equal(entry.meta.peds[0].i,8);assert.ok(ids(entry.packet.pd).includes(8));
  C.cityPeds.pop();assert.deepEqual(next().meta.gone,[8]);
  // Same low aircraft on the plain and over an elevated mountain pass.
  function full(){for(let i=0;i<6;i++){
    const p=next().packet;assert.equal(p.pd.length,3);assert.equal(p.cr.length,4);
  }}
  at.y=60;full();at.y=130;C.aircraftSurfaceY=()=>70;full();
  C.aircraftSurfaceY=()=>0;at.v=40;full();at.v=103;pilot.fly=null;full();
  pilot.fly={};C.netDelta=false;full();C.netDelta=true;plain.pos.x=400;
  for(let i=0;i<16;i++)assert.equal(next().meta,undefined);
  assert.deepEqual(next().meta.gone,[1]);
}
// With --chase, use recorded fighter poses over the same moving population.
const trace = process.argv.includes("--chase") &&
  JSON.parse(readFileSync(process.argv[process.argv.indexOf("--chase")+1],"utf8"));
function fly(world){
  const {C,at,tick}=harness(world);
  for(let i=0;i<128;i++)C.cityPeds.push(unit(i+1,-165+(i*47%330),-141+(i*31%282)));
  for(let i=0;i<64;i++)C.cityCars.push(unit(i+201,-165+(i*83%330),-142+(i*45%284)));
  const sizes=[],meta=[],rows=[];
  for(let i=0;i<80;i++){
    if(trace){
      const sample=trace.pair[1].out.findLast(r=>r[0]<=trace.epoch+i*100)?.[2];
      assert.ok(sample);
      at.x=sample[1];at.y=sample[2];at.z=sample[3]+700;at.v=sample[8];
    }else at.x=-412+i*10.3;
    for(const p of C.cityPeds)p.pos.z+=.2;
    for(const c of C.cityCars)c.pos.x+=1;
    const {packet,meta:notice}=tick();
    const bytes=rooms.packRows(packet);
    assert.ok(bytes);
    sizes.push(bytes.byteLength);rows.push(packet.pd.length+packet.cr.length);
    if(notice)meta.push([i,JSON.stringify(notice)]);
  }
  const sum=a=>a.reduce((t,v)=>t+v,0);
  return {stats:{rows:sum(rows),worldBytes:sum(sizes),peak:Math.max(...sizes),p90:sizes.sort((a,b)=>a-b)[72],metaPackets:meta.length,metaBytes:sum(meta.map(([,s])=>Buffer.byteLength(rooms.packMeta(s)||s)))},meta};
}
const after=fly(current);
if(process.argv.includes("--ref")){
  const ref=process.argv[process.argv.indexOf("--ref")+1];
  const before=fly(execFileSync("git",["show",ref+":src/net/networld.js"],{encoding:"utf8"}));
  assert.deepEqual(after.meta,before.meta);
  assert(after.stats.worldBytes<before.stats.worldBytes*.55);
  console.log(ref,before.stats);
}
console.log(trace?"Recorded flight over synthetic traffic":"Current 103 m/s flyover",after.stats);
console.log("Scope transitions, combat, cops, vehicles, descent and world timestamps passed.");
