// Exercise the real city death ledger, crowd damage, rolls and newsroom.
// A lightweight death function replaces only hit physics. No renderer.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
const always={}, player={isPlayer:true,pos:{x:0,y:0,z:10}};
let seated=true;
const C={game:{state:"playing",mode:"city"},now:10,player,city:{playerActor:player},cityPeds:[],CONFIG:{CROWD_CAP:300},
  govComplexes:[{id:"execmansion",rect:{minX:-40,maxX:40,minZ:-70,maxZ:0}}],
  presidency:{seat:()=>seated?{kind:"country"}:null},
  onAlways:(i,f)=>always[i]=f,onUpdate(){},onThird(){},cityZoneAt:()=>({name:"Downtown"}),
  cityKillPed(p){p.dead=true;},cityHurtCop(){},cityKillPlayer(){},floorAt:()=>0};
const ctx=vm.createContext({CBZ:C,THREE,window:{CBZ:C,THREE},console,performance});
for(const file of ["entities/crowdstore","city/killfeed","city/newsroom"])
  vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),ctx,{filename:file});
const B=C.crowds,N=C.news,group=B.group({kind:"protest",place:"the Mansion",frame:true});
C.mob={group:()=>group};
const ped=(i,other=false)=>({name:"Luca "+i,kind:"civilian",pos:{x:i,y:0,z:8},hp:1,_mob:other?null:"M"});
const row=(x)=>group.add(x,0,9,0,0);
function pass(secs){
  for(let f=0;f<secs*10;f++){
    C.now+=100;B._step(.1);always[46.9]();N._tick(.1);
  }
  N._poll();
}
function story(tag){
  const found=N.stories().filter(s=>s.tag===tag);
  assert.equal(found.length,1,JSON.stringify(N.stories().map(s=>[s.tag,s.h])));
  return found[0];
}
N._poll();
// A whole massacre between two polls: nobody is lost.
for(let i=0;i<19;i++)C.cityKillPed(ped(i),{byPlayer:true},"shot");
assert.equal(C.cityRecentDeaths.length,19);
N._poll();
assert.match(story("pres:kill").h,/President shoots and kills 19 protesters outside White House/);
C.cityKillPed(ped(20,true),{car:{player:true}},"run over");
C.cityKillPed(ped(22),{attacker:{kind:"cop",name:"Lee"},byPlayer:false},"shot");
const mark=ped(23,true);
C.cityKillPed(mark,{attacker:{_order:{kind:"attack",target:mark},name:"Rob"},byPlayer:false},"shot");
pass(4);
// One killing is one story, however he does it. What his men do on his word, and what others do, is told apart.
assert.match(story("pres:order").h,/Guards kill one person outside White House on president's orders/);
assert.match(story("pres:kill").h,/President kills 20 people outside White House/);
assert(N.stories().some(s=>/^inc:/.test(s.tag)&&/shot dead/.test(s.h)));
// Unpromoted rows are additive, then report cumulative changes once.
// A rig recorded individually must not join the nearby open crowd event again.
for(let i=0;i<5;i++) B.kill(row(i),"gunfire",{byPlayer:true});
B.noteDead(row(14),null,{logged:true});
pass(7);
assert.match(story("pres:kill").h,/kills 25 people/);
B.kill(row(8),"gunfire",{byPlayer:true});
pass(8);
assert.match(story("pres:kill").h,/26 people/);
B.kill(row(6),"car crash",{byPlayer:true});
B.kill(row(9),"gunfire",{ordered:true,by:"police"});
B.kill(row(10),"gunfire",{by:"police"});
// Lose office between impact and the delayed report. The original attribution stands.
seated=false;pass(9);
assert.match(story("pres:kill").h,/27 people outside White House/);
assert.match(story("pres:kill").sub,/people are dead there in all/);
const law=()=>N.stories().filter(s=>/^pres:order/.test(s.tag)).map(s=>s.h).join("|");
assert.match(law(),/Police kill a protester outside White House on president's orders/);
const promoted=ped(27);
B.roundOnPed(promoted,{by:"police",ordered:true,attacker:{kind:"cop",name:"Lee"},cause:"gunfire",head:true});
assert(promoted.dead && promoted._mobLogged && !promoted._lineOrder);
pass(4);
assert.match(law(),/Police kill two protesters outside White House on president's orders/);
assert(N.stories().some(s=>/^mass:/.test(s.tag)&&/Police shoot and kill a protester/.test(s.h)));
// When the same player attacks after losing office, start a distinct event.
B.kill(row(11),"car crash",{byPlayer:true});
pass(9);
assert.match(story("pres:kill").h,/27 people/);
assert(N.stories().some(s=>/^inc:/.test(s.tag)&&/One person struck and killed/.test(s.h)),JSON.stringify(N.stories().map(s=>[s.tag,s.h])));
const q=ped(17);
C.vitals={wound(p,opts){assert.equal(opts.by,player);C.cityKillPed(p,{byPlayer:true},"shot");}};
B.roundOnPed(q,{byPlayer:true,cause:"gunfire",head:true});
assert(q.dead);
pass(3);
assert.match(story("pres:kill").h,/27 people/);
// He follows them for a mile as they run: still one story, told from where it began, and the phone has the number.
const phone=[];C.phoneNotify=(o)=>phone.push(o.text);
// Somebody is trampled before the first shot hits, and a blast that kills nobody goes off in the middle of it.
pass(95);B.kill(row(12),"stampede",{});pass(4);assert(N.stories().some(s=>/Stampede/.test(s.h)));
for(let i=0;i<60;i++){const p=ped(i,true);p.pos.z=8+i*25;C.cityKillPed(p,{byPlayer:true},"shot");pass(.5);}
N.event("explosion",{x:30,z:1400});pass(20);
const run=N.stories().filter(s=>s.casualties&&s.dead>=60);
assert(!N.stories().some(s=>/Stampede|^Explosion/.test(s.h)),JSON.stringify(N.stories().map(s=>s.h)));
assert.equal(run.length,1,JSON.stringify(N.stories().map(s=>[s.tag,s.h])));
const told=+phone.at(-1).match(/\d+/)[0];assert(Math.abs(told-run[0].dead)<=run[0].dead*.1,JSON.stringify(phone));assert(phone.length<=6,JSON.stringify(phone));
console.log("phone",phone,N.stories().map(s=>[s.tag,s.h,s.dead]));
assert(!N.massHeadline({family:"shooting",dead:2,byPlayer:true,place:"West End"}).includes("President"));
assert(!N.massHeadline({family:"car",dead:2,place:"West End"}).includes("White House"));
console.log(N.stories().map(s=>s.h));
// The crime is reported *inside* the wrapped death function. A car
// death raises "murder" or "_copkill", neither one is evidence of gunfire.
for(const kind of ["driver","cop","shooter"]){
 const seat={kind:"country",id:"demo",rec:{approval:42,office:{holder:"me",deputy:"vp"}}};
 const W={game:{state:"playing",mode:"city",cityPolitics:{scandal:83}},CONFIG:{},now:20000,
   player,city:{playerActor:player},cityPeds:[],govComplexes:C.govComplexes,
   gov:{holds:()=>seat.rec.office.holder==="me"?seat:null},
   onAlways(){},onUpdate(){},onThird(){},cityKillPlayer(){},cityZoneAt:()=>({name:"Downtown"})};
 function death(p){
   const type=kind==="cop"?"_copkill":"murder";
   p.dead=true;
   W.presidency.onPresidentialCrime({type,stars:3,x:2,z:10,kill:true,copKill:kind==="cop"});
   W.news.event("crime",{type,crime:"Murder",you:true,x:2,z:10});
 }
 W.cityKillPed=death; W.cityHurtCop=death;
 const scope=vm.createContext({CBZ:W,THREE,window:{CBZ:W,THREE},console,performance});
 for(const file of ["city/newsroom","city/killfeed","city/presidency"])
   vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),scope,{filename:file});
 W.news._poll();
 if(kind==="shooter"){
   W.game.cityPolitics.scandal=0;
   W.presidency.onPresidentialCrime({type:"shots-fired",stars:2,x:2,z:10});
   assert.equal(W.news.stories().filter(s=>s.tag==="pres:kill").length,1);
   W.game.cityPolitics.scandal=83;
   W.now+=5500;
 }
 const victim=ped(2,true);
 if(kind==="cop")W.cityHurtCop(victim,200,{byPlayer:true,cause:"run over"});
 else W.cityKillPed(victim,kind==="driver"?{car:{player:true}}:{byPlayer:true},kind==="driver"?"run over":"shot");
 // he is still President in that frame: what it costs him the office is a case (city/removal.js, tools/removal-check.mjs)
 assert.equal(seat.rec.office.holder,"me");
 W.news._poll();W.news._poll();
 const stories=W.news.stories();
 const reports=stories.filter(s=>s.casualties);
 assert.equal(reports.length,1,JSON.stringify(stories.map(s=>[s.tag,s.h])));
 assert.equal(reports[0].tag,"pres:kill");
 assert.equal(stories.filter(s=>s.tag===reports[0].tag).length,1);
 if(kind!=="shooter") assert(!stories.some(s=>/shot|shoot|opening fire/i.test(s.h)));
 assert(!stories.some(s=>/removes president|warrant/i.test(s.h)));
 console.log(kind,stories.map(s=>s.h));
}

// The same incident point changes copy only as it crosses real geometry.
const site=C.govComplexes[0];
site.layout={house:{u:0,v:0,w:30,d:12},frame:{side:3},frameFn:()=>({x:0,z:-35})};
const fire=(x,z)=>N.massHeadline({x,z,family:"shooting",president:true,place:"the Mansion",dead:25,crowd:"protest"});
assert.equal(fire(0,4),"President shoots and kills 25 protesters outside White House");
assert.match(fire(10,-35),/on White House grounds$/);
assert.match(fire(0,-25),/inside White House$/);
assert.match(fire(0,150),/downtown$/);
assert.match(fire(null,null),/at White House$/);
assert.equal(N.massHeadline({family:"shooting",dead:3,x:0,z:3}),"Shooting outside White House kills three");
assert.equal(N.massHeadline({family:"car",dead:0,hurt:6,president:true,x:2,z:6}),"President drives into crowd outside White House, injuring six");
for (const [name,mask,known] of [["Ari Pike",false,true],["Ari Pike",true,false],["",false,false]]) {
 pass(95); // (sooner than that it would be the same killing)
 C.holler={suspect:()=>({y:name,mask})};
 const x=known?240:mask?400:600;
 for(let j=0;j<3;j++)C.cityKillPed(ped(x+j,true),{byPlayer:true},"shot");
 pass(5);
 const report=N.stories().find(s=>s.at?.x===x);
 assert.equal(report?.h,known?"Ari Pike shoots and kills three people downtown":"Shooting downtown kills three");
}
