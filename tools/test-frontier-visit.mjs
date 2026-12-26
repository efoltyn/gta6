import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {pruneHtmlForMode} from './mode-slices.mjs';

const {kept}=pruneHtmlForMode(readFileSync("index.html","utf8"),"city",{sourceRoot:process.cwd()});
const house={id:"execmansion",cx:770,cz:-910,gate:{x:770,z:-788},rect:{minX:646,maxX:894,minZ:-1032,maxZ:-788}};
const C={FRONTIER:true,CITY:{},CONFIG:{},steps:f=>f,game:{mode:"city",state:"playing",cityWorld:{}},player:{pos:{x:2440,z:-780}},govComplexes:[house],onUpdate(){},cityPeds:[]};
const ctx=vm.createContext({window:{CBZ:C,THREE:{}},location:{search:""},URLSearchParams,console});
function run(path){
  const file="src/"+path+".js";
  assert.ok(kept.includes(file),file+" absent from city/Frontier release");
  vm.runInContext(readFileSync(file,"utf8"),ctx,{filename:file});
}
for(const file of ["city/statevisit","city/headsofstate","city/president_office","city/statetalk","city/statetrouble"])assert.ok(kept.includes("src/"+file+".js"));
for(const file of ["systems/roadgraph","city/motorcade","frontier/world","frontier/capital"])run(file);
const F=C.frontier,k=C.motorcade.kit;
let samples=0;
for(const dir of [1,-1]){
  C.leave={unseen:p=>dir*(p.x-house.cx)>0};
  const r=F.visitRoute(k);
  assert.ok(r.gate>270&&r.stop>r.gate+95&&r.end>r.stop+270);
  const stop=k.pathAt(r.P,r.stop);
  assert.ok(Math.hypot(stop.x-k.door().x,stop.z-k.door().z)<1);
  for(let d=0;d<r.P.len;d+=.5){
    const p=k.pathAt(r.P,d);
    if(p.z<=house.gate.z)continue;
    const hw=F.wayPoint(0,p.x);
    assert.ok(Math.abs(p.z-hw.z)<11||Math.abs(p.x-house.cx)<5.6,JSON.stringify(p));
    samples++;
  }
}
C.leave.unseen=()=>false;
assert.equal(F.visitRoute(k),null);
F.realm={onSize:[],index:id=>id==="frontier1"?1:-1,id:i=>"frontier"+i,head:i=>i,short:String};
run("frontier/seats");
const m={pos:F.seatFront(1),group:{visible:true},state:"idle",name:"Raul Vega"};
C.cityPeds.push(m);
F.towns=[{id:0},{id:1,mayor:m}];
let offstage=false,frees=0,returns=0;
F.rulerHome=()=>{returns++;m._recKeep=true;};
C.cityFirstKit={TALKS:[],level:()=>true,offstage:()=>offstage,upset:p=>p.ko||p.restraint,gone:p=>!C.cityPeds.includes(p),floor:()=>0,stand:p=>p.controlled=true};
C.cityErrand={free:p=>{frees++;p.controlled=false;}};
run("frontier/chair");
const h=F.meetingHost(1);
assert.equal(h.ped,m);
assert.equal(F.meetingHost(1),null);
h.release();h.release();assert.equal(frees,1);
for(const prop of ["_dormant","_part","ko","_stale","_custody","dead","inCar"]){
  m[prop]=true;
  assert.equal(F.meetingHost(1),null,prop);
  m[prop]=false;
}
m.pos.x+=20;assert.equal(F.meetingHost(1),null);
assert.equal(F.visitGuest("frontier1"),null);
assert.equal(F.visitGuest("kesh").ped,undefined);
offstage=true;
C.cityPersonWake=p=>{p._dormant=false;};
m._dormant=true;
for(const prop of ["healthy","dead","_custody"]){
  const guest=F.visitGuest("frontier1");
  assert.equal(guest.ped,m);
  assert.equal(F.visitGuest("frontier1"),null);
  m[prop]=true;m.group.visible=false;m._mcCar=m.inCar={pos:{x:772,z:-722}};
  guest.release();guest.release();
  assert.equal(m.inCar,null);assert.ok(m.group.visible);
  assert.equal(m._recKeep,undefined);assert.equal(m._headOf,undefined);assert.equal(returns,1);
  m[prop]=false;
}
assert.equal(frees,2);
console.log("PASS: release scripts, both highway approaches,", samples, "exterior route samples, leader identity and release");
