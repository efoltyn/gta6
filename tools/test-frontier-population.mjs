// Exercise streamed pavements on real town layouts, without Chrome. Node does not measure device FPS.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const ctx=vm.createContext({Math,Map,Set,Object,Number,Array,console,performance,URLSearchParams,location:{search:"?frontier=1&seed=90210"},addEventListener(){},setInterval(){}});
ctx.window=ctx.self=ctx;
const C=ctx.CBZ={steps:f=>f,FRONTIER:true,CONFIG:{},CITY:{},deviceClass:"phone",cityPeds:[],colliders:[],
  game:{mode:"city"},player:{pos:{x:0,z:0}},city:{arena:{lots:[],groundHeightAt:()=>0}},onUpdate(){},onAlways(){},onThird(){},on(){},
  cityHour:()=>12};      // (no body factory here: rows only)
const load=(...names)=>{for(const n of names)vm.runInContext(readFileSync(new URL("../src/"+n+".js",import.meta.url),"utf8"),ctx,{filename:n});};
const looks=[null];
C.crowdGPU={look:o=>looks.push(o)-1,lookOf:k=>looks[k]};
load("vendor/three.r187","core/seed","entities/crowdstore","city/streetlife","city/residents","frontier/world","frontier/towns","frontier/town_walks","frontier/locals");
const F=C.frontier,SL=C.streetLife,RS=C.residents;
assert.equal(F.places.length,17);
assert.equal(SL.budget().rows,200);      // (whole people, all of them)
const table=[],mixes=new Set(),profileOf=F.populationOf;
for(const [name] of [...F.places,["Saltlands"]]){
  const p=profileOf(name);
  const hist=new Map();
  for(let k=0;k<10000;k++){
    const skin=p.skin(C.hash01(k,3,601));
    hist.set(skin,(hist.get(skin)||0)+1);
  }
  assert.equal(hist.size,8,name);
  mixes.add(JSON.stringify([...hist].sort()));
}
assert.equal(mixes.size,18);
// Two passes over identical edges, one with original density. The arena is empty here
// so Juniper measures the outer streets only. No other town should be active.
F.populationOf=undefined;
load("frontier/town_walks");
const beforeWalks=C.walkTowns.map(t=>{const w=t.walks();return {...t,walks:()=>w};});
F.populationOf=profileOf;
load("frontier/town_walks");
const afterWalks=C.walkTowns;
for(const [i,[name]] of F.places.entries()){
  const lay=F.layoutOf(i),w=F.walks(i),l=lay.lots.find(l=>l.pick.shopKind && l.pick.shopKind!=="gas")||lay.lots[0];
  C.player.pos={x:l.door.x,z:l.door.z};
  const p=profileOf(name);
  for(const r of w.rings)assert.equal(r.mix.profile,p);
  const measure=()=>{
    SL.reset();
    for(let k=0;k<10;k++)SL._step(.1);
    const a=SL.audit();
    assert.equal(a.sites,1);
    assert.equal(a.rigs,0);
    assert.ok(a.rows>0&&a.rows<=a.budget.rows&&a.target<=a.budget.rows);
    return a;
  };
  C.walkTowns=beforeWalks;
  const before=measure();
  C.walkTowns=afterWalks;
  const after=measure();
  assert.ok(after.target>=before.target);
  table.push({name,before:before.target,after:after.target,rows:after.rows});

}
console.table(table);
const sum=k=>table.reduce((a,t)=>a+t[k],0);
console.log("Street targets, sampled separately",sum("before"),"->",sum("after"));
assert.ok(sum("after")>1.65*sum("before"));
SL.reset();
// Control the number of doors, so differences here only reflect the second adult and household size.
const lots=F.places.flatMap(([,x,z])=>Array.from({length:100},(_,k)=>({
  cx:x+k%10*9,cz:z+Math.floor(k/10)*9,w:8,d:8,kind:"home",building:{home:true}
})));
const census=on=>{
  C.city.arena={lots};
  F.populationOf=on?profileOf:undefined;
  return RS.census().reduce((a,t)=>a+t.people,0);
};
const old=census(false),now=census(true);
assert.ok(now>old*1.10);
console.log("Census fixture, same 1,700 homes",old,"->",now);
for(const h of RS.homes()){
  const face=RS.face(h,0),key=RS.key(h,0),a=looks[SL.lookOf(key)];
  assert.equal(a.skin,profileOf(h.town).skin(face.a));
  // (one head in nine is grey, the rest have the hair of their town)
  if(face.b>=.89)assert.ok(a.hair===0x55524e||a.hair===0xb9b1a6);else assert.equal(a.hair,profileOf(h.town).hair(face.b/.89));
  C.dayCount=()=>7;
  const b=looks[SL.lookOf(key)];
  assert.equal(a.skin,b.skin);assert.equal(a.hair,b.hair);
  C.dayCount=()=>0;
}
load("world/materials","systems/fphands","entities/footwear","entities/facedata","entities/faces","entities/character","entities/heritage","entities/watch","city/outfits","city/peds");
const spawn=(i,opts)=>{
  F.lands={at:()=>i};
  const rng=C.seedStream("local");
  const p=C.cityMakePed(0,0,rng,opts);
  return {skin:p.skin,job:p.job,cash:p.cash,next:rng(),name:p.name};
};
const north=spawn(2,{}),south=spawn(16,{});
assert.notEqual(north.skin,south.skin);
// Another palette is another person, with his own people's name; never another job, purse or draw.
for(const k of ["job","cash","next"])assert.equal(north[k],south[k]);
assert.match(north.name,/^\S+ \S+$/);
assert.equal(spawn(16,{skin:0x123456}).skin,0x123456);
assert.deepEqual(spawn(2,{name:"Named person"}),spawn(16,{name:"Named person"}));
console.log("PASS",north,south);
