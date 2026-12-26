// Exercise the purchase desk, captain picker, actual car factory and seat command cards.
// node tools/test-naval-store.mjs [--frontier] [--desktop]
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const frontier = process.argv.includes("--frontier");
const {CBZ:C,THREE:T,print,listeners} = loadGame({frontier,device});
const {game:g,player:p,interactions:I,marineHulls:R,cityBoatyard:Y} = C;
Object.assign(g,{mode:"city",state:"playing",cash:0,cityBank:0});
const A = C.city.arena = {root:new T.Group(),minX:-5000,maxX:5000,minZ:-5000,maxZ:5000,lots:[],shopLots:[],roads:[],groundHeightAt:()=>0};
C.scene.add(A.root);
C.cityWorldEnsure();
p.pos.set(0,0,0);
C.cityWaterAt=(x,z)=>z>=0;
C.citySeaHeightAt=()=>0;
C.citySeaBedDepth=()=>40;
const boatModels = Y.catalog().filter(r=>r.military);
assert.equal(boatModels.length,3);
assert.equal(C.citySpawnNaval("boat",0,0,0),null);
assert.equal(C.citySpawnNaval("cutter",0,-19,0),null);
assert.equal(C.citySpawnNaval("landing",NaN,5,0),null);
let desk;
const zone=I.registerZone;
I.registerZone=s=>{if(s.id==="boatyard-desk")desk=s;return zone(s);};
C.updaters.find(f=>f.order===14.7 && String(f.fn).includes("wireBroker")).fn(0.05);
C.cityMarina.desk=()=>({x:0,z:0});
const opt=id=>desk.options.find(v=>v.id==="boatyard-"+id);
assert.ok(opt("naval").canShow());
opt("naval").onSelect();
assert.deepEqual(I.stepOf().set.map(s=>s.id),boatModels.map(h=>"broker-"+h.key));
assert.deepEqual(I.stepOf().set.map(s=>C.cityVerbWord(s.label)),boatModels.map(h=>h.label));
const press=id=>{const step=I.stepOf(),o=step?.set.find(v=>v.id===id);assert.ok(o,id);assert.ok(I.fireOn({t:step.t,layers:[],d:0},o));};
press("broker-patrol");
assert.ok(opt("buy").canShow());
const calls=[],report=[];
C.navalLanding={offer:()=>({attackLabel:"Launch landing",defenseLabel:"Defend the shore"}),begin:(b,defend)=>calls.push([b._naval,defend])};
const keyboard=listeners.find(([type,f])=>type==="keydown" && String(f).includes("insideCand"))[1];
const tap=key=>keyboard({key,preventDefault(){},stopImmediatePropagation(){}});
const update=()=>C.updaters.filter(f=>f.order===39).forEach(f=>f.fn(.25));
function pressKey(id){
  update();
  const options=I.rowsFor();
  const row=options.find(r=>r.id===id);
  assert(row,JSON.stringify(options));
  assert.notEqual(row.key,"f","conflicts with exit");
  tap(row.key);
}
for (const [i,h] of boatModels.entries()) {
  const {key}=h,S=R.spec(key);
  assert(C.cityOriginBoats().some(x=>x.id===key));
  assert.equal(S.stab.seats.length,key==="landing"?9:5);
  const m=C.cityEcon.carByName(h.model);
  assert.equal(m.naval,key);
  const c = C.citySpawnNaval(key,0,i*145+40,.23);
  assert(c && !c.ai && !c.owned && !c.mods?.booster && c._hullSpec===S);
  assert.equal(c.armor,m.armor);
  assert.equal(C.farBoats.keyOf(c),key);
  C.cityMaterializeCar(c);
  assert(c.group.getObjectByName("deck_gun_muzzle"),"missing deck gun on "+key);
  assert.equal(R.specFor(c),S);
  assert.equal(Y.buy(key),false);
  C.cityBerth.register({id:"test-"+key,heading:0,loa:h.loa,beam:h.beam,x:100,z:i*145+40});
  g.cash=h.price;
  if(i===0)opt("buy").onSelect();else assert(Y.buy(key));
  assert.equal(g.cash,0);
  const own=C.boatOwned(key), owned=Y.deliver(own);
  assert(owned && owned!==c && owned.model===m && owned._naval===key && owned.owned);
  const cand={t:c,kind:"vehicle:inside",layers:["vehicle:inside"],d:0};
  assert(!I._raw(cand).includes("naval-orders"));
  p._vehicle=c; p.driving=c.player=true; p.pos.copy(c.pos);
  const rows=I.wordsOf(cand);
  const order=rows.find(r=>r.id==="naval-orders");
  assert.ok(order,rows.map(q=>q.id).join(" "));
  const touch=C.dockWords.find(fn=>fn.name==="navalWords")();
  assert.ok(touch?.set.some(s=>s.id==="naval-orders"));
  order.fn();press("naval-attack");press("naval-cancel");assert.equal(calls.length,i);
  order.fn();press("naval-attack");p.driving=false;press("naval-confirm");assert.equal(calls.length,i);
  p.driving=true;
  const choice=i===1?"naval-defense":"naval-attack";
  if(device==="phone"){
    touch.set.find(s=>s.id==="naval-orders").fn();press(choice);
    assert.equal(calls.length,i);press("naval-confirm");
  }else{
    update();tap("q");pressKey("naval-orders");pressKey(choice);
    assert.equal(calls.length,i);pressKey("naval-confirm");
  }
  assert.deepEqual(calls[i],[key,i===1]);
  p.driving=c.player=false;p._vehicle=null;
  report.push({key,price:h.price,station:own.berthId,orders:rows.map(r=>r.id)});
}
C.cityUpdatePlayerCarVisual=C.cityVehicleRunOver=C.cityVehicleTickDamage=C.waterWakeFor=undefined;
C.CONFIG.BOAT_QUAY_COLLIDE=false;
for(const r of report){
  const S=R.spec(r.key), c=C.cityCars.find(c=>c._naval===r.key&&!c.owned);
  const origin=c.pos.clone();
  C.keys={w:true};
  for(let i=1;i<=4500;i++){
    assert(C.marineHelm(c,.04,{}));
    if(i===250) r.speed10s=+c.v.toFixed(1);
  }
  r.knots=+(c.v/.514444).toFixed(1);
  assert(r.knots>S.topKts*.985 && r.knots<=S.topKts+.01,JSON.stringify(r));
  assert(c.pos.distanceTo(origin)>150);
}
print(JSON.stringify({frontier,device,report,calls}));
