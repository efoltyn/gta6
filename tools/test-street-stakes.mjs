// Both participants bring their real wallets and physical cars to a straight road.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"),device=process.argv.includes("--desktop")?"desktop":"phone";
let seed=24;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const G=loadGame({frontier,device,search:"seed=90210"});
const {CBZ:C,THREE:T,print}=G, P=C.player,g=C.game,S=C.streetStakes;
Object.assign(g,{mode:"city",state:"playing",cityInv:{},wanted:0,cash:2000,cityGarage:[]});
const root=new T.Group();C.scene.add(root);
const road={vertical:true,x:0,z:0,from:-4800,to:4800,half:12,width:24};
C.city.arena={root,minX:-5000,maxX:5000,minZ:-5000,maxZ:5000,xLines:[0],zLines:[],lots:[],shopLots:[],roads:[road],ROAD:24,nearestIntersection:()=>null,groundHeightAt:()=>0};
Object.assign(C,{vehicleRoot:()=>root,cityWaterAt:()=>false,groundAt:()=>0,floorAt:()=>0,builtTopAt:()=>-Infinity,cityMenuOpen:false,touchMode:device==="phone"});
Object.assign(P,{hp:100,dead:false,driving:false});P.pos.set(0,0,0);C.camera.position.set(0,2,0);
C.cityWorldEnsure();assert(S);
const dt=device==="phone"?1/30:1/60;
const tick=(order,mark)=>C.updaters.find(u=>u.order===order&&String(u.fn).includes(mark)).fn;
const playerStep=tick(11,"carDynamics"),traffic=tick(37,"activeCars"),titles=tick(40.8,"finishHandover");
const start=(x)=>{const c=C.citySpawnOwnedCar(x,0,"Bison Vista");C.cityWakeCar(c);
  assert(C.cityEnterVehicle(c,{instant:true}));assert.equal(P._vehicle,c);return c;};
const rival=(x)=>{
  const b=C.cityMakeCar(x,0,0,true,C.cityEcon.carByName("Bison Hauler"),.55,0x287742);
  C.cityWakeCar(b);b.road=road;b.lane=x;b.baseV=16;b.v=b.vz=0;
  const d=C.carOccupantsReal(b,"driver")[0];
  assert(d?.pos&&d.inCar===b&&b.npcDriver===d,"real driver at the window");
  d.cash=625; return [b,d];
};
const a=start(-4),[b,d]=rival(4);
const q=()=>S.quote(a,b,d),amount=q().cash;
assert(amount>0 && q().pink);
a.nid=72;b.nid=58;assert(q().pink,"native host car IDs");
for (const [obj,k,v] of [[a,"_netOwned",true],[b,"_netNid",3],[b,"_patrolCar",true],[b,"_raceCar",true],[b,"owned",true],[b,"dead",true],[b,"_onFire",true],[d,"dead",true],[b,"model",{name:"Clone",value:4200,body:"van"}]]){
  const old=obj[k];obj[k]=v;
  assert(!q().pink&&!q().cash,k);
  obj[k]=old;
}
a.stolen=true;a.owned=false;assert(!q().pink && q().cash);
assert(!S.open(a,b,d,"pink"));a.stolen=false;a.owned=true;
const model=b.model;b.model=C.cityEcon.carByName("Adler Kanzler");assert(!q().pink);b.model=model;
const cash0=g.cash,d0=d.cash;
d.cash=6;assert(!S.open(a,b,d,"cash",amount));assert.equal(g.cash,cash0);d.cash=d0;
g.cash=2;assert(!S.open(a,b,d,"cash",amount));assert.equal(d.cash,d0);g.cash=cash0;
for(const result of ["win","void","loss"]){
  const p0=g.cash,r0=d.cash,n=q().cash,t=S.open(a,b,d,"cash",n);
  assert(t&&Object.isFrozen(t));assert.equal(g.cash,p0-n);assert.equal(d.cash,r0-n);
  assert.equal(S.open(a,b,d,"cash",n),null);
  assert.equal(S.settle({...t},result),null);
  assert.equal(S.settle(t,"bad"),null);
  const paid=S.settle(t,result);
  assert.equal(paid.result,result);assert.equal(paid.cash,result==="win"?n:result==="loss"?-n:0);
  assert.equal(S.settle(t,result),null);assert.equal(g.cash,p0+paid.cash);assert.equal(d.cash,r0-paid.cash);
  assert.equal(g.cityWorld.cash,g.cash);assert.equal(g.cash+d.cash,p0+r0);
}
const route={x:90,z:-30,label:"Old trip"};let pin=route;
C.fullMap={waypoint:()=>pin,setWaypoint:(x,z,label,o)=>{assert(o.exact);pin={x,z,label};}};
const tx=S.open(a,b,d,"pink");
assert(tx); b.mods={booster:true};b.engineHp=82;
b.v=b.vz=16;
const win=S.settle(tx,"win");
assert.equal(win.car,b);assert(b.owned&&b._streetHandover&&b.npcDriver===d);
assert.equal(S.settle(tx,"win"),null);
function pullUp(c,step){
  const initial=c.pos.z;
  let t=0;
  while(c._streetHandover&&t<15){
    C.now+=dt*1000; step(dt); titles(dt);t+=dt;
  }
  assert(!c._streetHandover,"handover in time at "+c.v);
  assert.equal(c.v,0);assert(c.pos.z>initial+1,"actual stopping distance");
  return {seconds:+t.toFixed(2),meters:+(c.pos.z-initial).toFixed(2)};
}
const trafficStop=pullUp(b,traffic);
assert(!b.ai&&!b.npcDriver&&!d.inCar&&!b.stolen);
assert.equal(pin,route);
assert.equal(g.cityGarage.length,1);
const saved=JSON.parse(JSON.stringify(C.cityWorldCollect()));
assert.equal(saved.cityGarage.length,1);assert.equal(saved.cityGarage[0].name,b.model.name);
assert.equal(saved.cityGarage[0].color,b.color);assert(saved.cityGarage[0].mods.booster);
assert.equal(saved.cityGarage[0].wreck.hp,82);
C.cityExitVehicle();
C.cityCars.splice(C.cityCars.indexOf(b),1);b.group.removeFromParent();
g.cityWorld=saved;C.cityRealEstateReset();
titles(1.1);titles(1.1);
const recovered=C.cityCars.filter(c=>c.model?.name===b.model.name);
assert.equal(recovered.length,1,"one saved body only");
const prize=recovered[0];
assert(!prize.npcDriver&&prize.owned&&!prize.stolen);
assert(Math.abs(prize.pos.z-b.pos.z)<.05);assert.equal(prize.engineHp,82);
assert(C.cityWorldAdopt(JSON.parse(JSON.stringify(C.cityWorldCollect()))));
C.cityRealEstateReset();
prize.pos.z += 18;
titles(1.1);
assert.equal(C.cityCars.filter(c=>c.model?.name===b.model.name).length,1,"live adoption never duplicates the car");
assert.equal(C.cityWorldCollect().cityGarage[0].street.z,prize.pos.z);
assert(C.cityEnterVehicle(prize,{instant:true}));assert(!prize.stolen);
const [e,f]=rival(-8);
const loss=S.open(prize,e,f,"pink");assert(loss);
prize.v=prize.vz=19;C.keys.w=true;
assert.equal(S.settle(loss,"loss").car,prize);assert(P.driving&&!prize.owned);
const playerStop=pullUp(prize,playerStep);C.keys.w=false;
assert(!P.driving&&!prize.player&&!prize.owned&&!prize.stolen);
assert.equal(g.cityGarage.length,0);assert.equal(g.cityWorld.cityGarage.length,0);
assert(C.cityEnterVehicle(prize,{instant:true}));assert(prize.stolen,"taking lost car back is theft");C.cityExitVehicle();
assert(C.cityEnterVehicle(a,{instant:true}));
const walk=S.open(a,e,f,"pink");assert(walk);
C.cityExitVehicle();
assert.equal(S.settle(walk,"loss").car,a);assert(!a.owned&&!a._streetHandover);
assert.equal(S.settle(walk,"win"),null);
const other=start(-15);
const stale=S.open(other,e,f,"cash",S.quote(other,e,f).cash);
assert(stale);
const savedCash=g.cash+stale.cash, npcCash=f.cash+stale.cash;
for(let i=0;i<3;i++){
  const autosave=C.cityWorldCollect();
  assert.equal(autosave.streetEscrow,stale.cash);
  assert.equal(autosave.cash,savedCash-stale.cash);
}
const prior=JSON.parse(JSON.stringify(g.cityWorld));
const next=JSON.parse(JSON.stringify(prior));next.cash=132;delete next.streetEscrow;
assert(C.cityWorldAdopt(next));
assert.equal(S.settle(stale,"win"),null);assert.equal(g.cash,132);
assert.equal(f.cash,npcCash);
for(let i=0;i<3;i++){
  assert(C.cityWorldAdopt(prior));
  assert.equal(g.cash,savedCash);
  assert.equal(g.cityWorld.cash,savedCash);
  assert(!g.cityWorld.streetEscrow);
  C.cityWorldCollect();
}
const reload=S.open(other,e,f,"cash",S.quote(other,e,f).cash);
assert(reload);C.cityWorldBeginRun();
assert.equal(g.cash,savedCash);assert.equal(f.cash,npcCash);
assert.equal(S.settle(reload,"win"),null);
assert(!g.cityWorld.streetEscrow);

print({device,frontier,amount,trafficStop,playerStop,actualDriver:d.name,escrow:true,garageRoundTrip:true,abandon:true,refundOnce:true});
