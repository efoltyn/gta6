import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const companies = [
  {id:"co0", name:"Crown", cash:500000, owner:{name:"Alex"}},
  {id:"co1", name:"Ridge", cash:800000, owner:{name:"Lee"}}
];
const CBZ = {
  game:{cash:2000,mode:"city"}, CONFIG:{FURNISH_DETAIL:false},
  PACE_DAY_SECONDS:240, onUpdate(){},
  cityCompanies:{list:()=>companies, valueOf:c=>c.cash},
  propRegisterBed:(x,y,z,hx,hz)=>({x,y,z,hx,hz})
};
for (const file of ["sim/stocks","city/furniture"]) {
  runInNewContext(readFileSync("src/"+file+".js","utf8"),{window:{CBZ},console});
}
const S=CBZ.stocks;
S.reset();
assert.equal(S.tape()[0].ceo,"Alex");
assert.equal(S.buy("CO0",2).ok,true);
assert.equal(S.leadershipLoss("CO0",0.3),true);
assert.equal(S.position("CO0").value,70);
assert.equal(S.quote("CO1").price,80);
assert.deepEqual([...S.quote("CO0").history],[50,35]);
S.apply(S.serialize());
assert.equal(S.position("CO0").qty,2);
assert.equal(S.sell("CO0",2).ok,true);
assert.equal(S.sell("CO0",1).ok,false);
for (const angle of [0,Math.PI/4,-Math.PI/3,Math.PI]) {
  const yaw=1.2, c=Math.cos(angle),s=Math.sin(angle);
  const bed=CBZ.furnish.bed(3,3.2,-4,yaw,{ox:50,oz:20,frameYaw:angle,box(){}});
  const r=bed.beds[0];
  assert.ok(Math.hypot(r.x-(50+3*c-4*s),r.z-(20-3*s-4*c))<1e-6);
  assert.ok(Math.hypot(r.hx-Math.sin(angle+yaw),r.hz-Math.cos(angle+yaw))<1e-6);
}
console.log("Trade, isolated loss, history, save/load, oversell and four mattress transforms passed.");

// Exercise the real office gates. Failed and duplicate decrees must not trade.
const seat={id:"test",kind:"city",name:"Harbor",office:{holder:null},taxRate:0.1,treasury:500000};
CBZ.polity={list:kind=>kind===seat.kind?[seat]:[]};
CBZ.onNewDay=()=>{};
const corps=["casino","food","materials","media"].map((sector,i)=>({
  id:"firm"+i,tickerSym:"T"+i,sector,active:true,cash:200000,sharesOutstanding:1000000
}));
CBZ.corps={list:()=>corps,get:id=>corps.find(c=>c.id===id)};
runInNewContext(readFileSync("src/city/statecraft.js","utf8"),{window:{CBZ},console});
S.reset();
S.tape();
const start=S.get("T0").price, news=S.get("T3").price;
assert.equal(CBZ.gov.decree("curfew").ok,false);
assert.equal(S.get("T0").price,start);
seat.office.holder="player";
assert.equal(CBZ.gov.decree("curfew").ok,true);
const after=S.get("T0").price;
assert.ok(after<start);
assert.equal(S.get("T3").price,Math.round(news*102)/100);
assert.equal(CBZ.gov.decree("curfew").ok,false);
assert.equal(S.get("T0").price,after);
assert.equal(CBZ.gov.decree("taxUp").ok,true);
assert.ok(S.get("T0").price<after);
const build=S.get("T2").price;
S.policy("rezoning","Docklands rezoning");
assert.ok(S.get("T2").price>build);
S.apply(S.serialize());
assert.equal(S.get("T2").event.reason,"Docklands rezoning");
assert.equal(S.get("T0").event.reason,"Tax increase");
console.log("City decree gates, sector moves, taxes, rezoning and event persistence passed.");

seat.kind="country";
runInNewContext(readFileSync("src/city/politics.js","utf8"),{window:{CBZ},console});
const politics=CBZ.politics;
const state=politics._ensure();
const bill={id:"signed",name:"Press Freedom Act",dim:"press",dir:1,size:.2,
  sponsor:"D",vec:{press:.2},state:"desk"};
state.bills.list.push(bill);
const beforeLaw=S.get("T3").price;
assert.ok(politics.sign(bill.id).ok);
assert.ok(S.get("T3").price>beforeLaw);
assert.equal(S.get("T3").event.reason,bill.name);
const enacted=S.get("T3").price;
assert.equal(politics.sign(bill.id).ok,false);
assert.equal(S.get("T3").price,enacted);
const beforeOrder=S.get("T2").price;
assert.ok(politics.act("wall",{by:"self"}).ok);
assert.ok(S.get("T2").price>beforeOrder);
const beforeTax=S.get("T0").history.length;
assert.ok(CBZ.gov.decree("taxDown").ok);
politics.act("taxDown",{by:"self"});
assert.equal(S.get("T0").history.length,beforeTax+1);
console.log("Signed law, repeat rejection, construction order and single tax print passed.");

// Same shell at different addresses. Keep the best match in either direction,
// never hide an owned property, and resolve a tapped id independently of sort.
const deeds=[0,1,2,3].map(i=>({
  id:"p"+i,name:"House",category:"residence",address:(40+i)+" Park Lane",
  lot:{cx:i*20,cz:30,w:16,d:12,building:{w:16,d:12,storeys:2,wallColor:0xddccbb}},
  price:100000+i*5000,owned:i===2,homeListed:i===3
}));
CBZ.cityZillow={
  listings:()=>deeds,recById:id=>deeds.find(r=>r.id===id),
  buyPriceOf:r=>r.price,isOwned:r=>r.owned,canBuy:r=>!r.owned,
  buy:id=>{deeds.find(r=>r.id===id).owned=true;}
};
runInNewContext(readFileSync("src/city/phone_apps.js","utf8"),{window:{CBZ},console});
const apps=CBZ.phoneApps;
const low=apps.zillowList("homes","asc"), high=apps.zillowList("homes","desc");
assert.deepEqual(Array.from(low,r=>r.id),["zl:p0","zl:p2","zl:p3"]);
assert.deepEqual(Array.from(high,r=>r.id),["zl:p3","zl:p2","zl:p1"]);
CBZ.player={pos:{x:21,z:30}};
assert.deepEqual(Array.from(apps.zillowList("homes","nearest"),r=>r.id),["zl:p1","zl:p2","zl:p3"]);
CBZ.player.pos.x=0;
assert.equal(apps.zillowList("all","nearest")[0].id,"zl:p0");
assert.ok(low.every(r=>!r.photoFallback));
assert.equal(apps.zillowGet(high[2].id).rec.lot,deeds[1].lot);
assert.ok(apps.zillowBuy(high[2].id).ok);
assert.equal(deeds[0].owned,false);
assert.equal(deeds[1].owned,true);
assert.equal(apps.zillowList("owned").length,2);
CBZ.player.pos.z=0;
deeds.push({...deeds[0],id:"bank",category:"shop",lot:{cx:8,cz:5},price:50000},
  {...deeds[0],id:"casino",category:"shop",lot:{cx:1,cz:1},price:90000});
assert.equal(apps.zillowList("biz","nearest")[0].id,"zl:casino");
assert.equal(apps.zillowList("biz","asc")[0].id,"zl:bank");
assert.equal(apps.zillowList("all","nearest")[0].id,"zl:casino");
console.log("Duplicate filtering, sort, owned addresses and exact deed purchase passed.");

CBZ.cityKillPed=ped=>{ped.dead=true;};
runInNewContext(readFileSync("src/sim/billionaires.js","utf8"),{window:{CBZ},console});
CBZ.billionaires.apply({v:1,inited:true,founders:[{companyId:"firm0",sid:"founder",sym:"T0"}]});
const founder={_sid:"founder",name:"Drew"};
const opening=S.get("T0").price, other=S.get("T1").price;
CBZ.cityKillPed(founder);
const closing=S.get("T0").price;
assert.ok(closing<opening);
assert.equal(S.get("T0").event.reason,"CEO death");
CBZ.cityKillPed(founder);
assert.equal(S.get("T0").price,closing);
assert.equal(S.get("T1").price,other);
console.log("Founder death repriced the right company once.");

// Exercise the real parcel checks, house plan and door orientation on both axes.
const THREE=await import("three");
for (const vertical of [false,true]) {
  const world={CONFIG:{},onUpdate(){},onAlways(){}};
  for (const file of ["house_yard","zillow","buildings"])
    runInNewContext(readFileSync("src/city/"+file+".js","utf8"),{window:{CBZ:world,THREE},THREE,console});
  const road={x:0,z:0,vertical,len:480,w:12,metro:"town"};
  const city={center:{x:700,z:700},lots:[],shopLots:[],homeLots:[],roads:[road,{...road,elevated:true,vertical:!vertical}]};
  world.cityWaterAt=(x,z)=>(vertical?x:z)<0;
  // A shallow shore beyond the corner and a local T-junction at +95.
  city.mapTerrain={shoreAt:(x,z)=>(vertical?x:z)>39 && (vertical?z:x)<-90 ? 2 : 50};
  world.metroCities=[{plan:{}}];
  world.metroEach=(m,k,x0,x1,z0,z1,visit)=>k==="streets" && visit({axis:vertical?"z":"x",at:95,w:8,a0:-50,a1:0});
  world.cityMakeBuilding=(root,x,z,w,d,st,col,side,opts)=>opts.retail?null:{x,z,w,d};
  world.cityOutskirts(city);
  assert.equal(city.homeLots.length,3);
  for (const lot of city.homeLots) {
    const {building:b,yard:y}=lot;
    assert.equal(vertical?b.door.nx:b.door.nz,1);
    assert.equal(vertical?lot.cx-lot.w/2:lot.cz-lot.d/2,road.w/2+3.25);
    assert.ok(y.garage && y.front>=8);
    const along=vertical?lot.cz:lot.cx, half=y.lotT/2;
    assert.ok(along-half>=-90 && Math.abs(along-95)>=half+7);
    for(const other of city.homeLots) if(other!==lot)
      assert.ok(Math.abs(other.cx-lot.cx)>=(lot.w+other.w)/2 || Math.abs(other.cz-lot.cz)>=(lot.d+other.d)/2);
  }
}
console.log("Mansions face dry road frontage on both axes with separate yards.");
