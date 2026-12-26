// Build the real storefront catalog and deterministic exchange on a synthetic
// street grid. Leave rendering, save hooks and the phone out of this test.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source = file => readFileSync(new URL("../src/" + file + ".js", import.meta.url), "utf8");
const ticks = new Map();
const firms = [];
const CBZ = {
  game: {mode:"city"}, city:{}, PACE_DAY_SECONDS:1200,
  onUpdate: (priority,fn) => ticks.set(priority,fn),
  cityCompanies: {list:()=>firms, valueOf:()=>1250000},
};
const context = vm.createContext({window:{CBZ}, console});
for (const file of ["sim/corporations","sim/stocks"]) vm.runInContext(source(file),context,{filename:file});
const dir = CBZ.businessDirectory;
assert.equal(dir.locations().length,0);
const catalog = vm.runInNewContext(source("city/buildings").match(/const SHOPS = (\[[\s\S]*?\n  \]);/)[1]);
let seq = 0;
function shop(spec) {
  const cx = ++seq*10;
  return {cx,cz:15,district:0,building:{name:spec.name,shop:spec,door:{x:cx+1,z:10}}};
}
const shops = catalog.flatMap(spec=>[shop(spec),shop(spec),shop(spec)]);
const royal = shop({name:"Royale Casino",kind:"casino"});
royal.chain="royale";
const crown = shop({name:"Crown Bank",kind:"bank"});
crown.chain="crown";
shops.push(royal,crown);
const hq = {cx:0,cz:20,district:0,building:{door:{x:0,z:13}}};
const arena = CBZ.city.arena = {districts:[{name:"Midtown"}],shopLots:shops,lots:[...shops,hq]};
const firm = {name:"Vantage Holdings",id:"co7",sector:"finance",hq,lots:[hq,crown]};
firms.push(firm);
hq._company = crown._company = firm;
ticks.get(41.75)(1);
assert.equal(dir.forLot(royal).sym,"RYL");
assert.equal(dir.forLot(crown).public,false);
assert.equal(dir.forLot(crown).sym,null);
assert.equal(dir.forLot(crown).industry,"Finance");
assert.equal(dir.forLot(hq),dir.forSymbol("co7"));
assert.equal(dir.forLot(hq).properties,2);
assert.equal(dir.forLot(hq).count,1);
assert.equal(dir.forLot(hq).locations[0].x,0);
assert.equal(dir.forSymbol("ZEN").count,0);
assert.equal(dir.forSymbol("NONE"),null);
assert.equal(dir.forLot(shops.find(l=>l.building.shop.kind==="cityhall")),null);
for (const co of CBZ.corps.list()) {
  const item=dir.forSymbol(co.tickerSym);
  assert(item?.public && item.industry);
  assert.equal(item.count,co.outlets.length);
  for (const {lot} of co.outlets) {
    assert.equal(dir.forLot(lot),item);
    assert(item.aliases.includes(lot.building.name));
  }
}
const bank = shops.find(l=>l.building.shop.kind==="bank");
const priv = dir.forLot(bank);
assert.equal(priv.count,3);
assert(!priv.public && priv!==dir.forLot(crown));
assert.equal(priv.name,"Meridian Trust");
assert.notEqual(priv,dir.forSymbol("MER"));
assert.equal(dir.locations(),dir.locations());
for (const loc of dir.locations()) {
  const item=dir.forLot(loc.lot);
  assert(item===dir.byId(item.id) && item.locations.includes(loc));
  assert.equal(loc.district,"Midtown");
  assert.equal(loc.x,loc.lot.building.door.x);
}
const satellite=shop({kind:"bank",name:"Crown Bank",chain:"crown"});
satellite.town="East Ferry"; satellite.streetAddress="3 Wharf Lane";
shops.push(satellite);
assert.equal(dir.forLot(crown).count,2);
assert.equal(dir.forLot(satellite).locations[1].district,"East Ferry");
assert.equal(dir.forLot(satellite).locations[1].address,"3 Wharf Lane");
const previous = CBZ.corps.get("royale").outlets.map(entry=>entry.lot);
const late = shop({name:"Royale Casino",kind:"casino",chain:"royale"});
const privateCasino = shop({name:"Family Casino",kind:"casino",chain:"family"});
late.address = {num:14, street:"Oak Drive"};
late.building.door.y = 3;
shops.push(late,privateCasino);
ticks.get(41.75)(1);
assert.equal(dir.forLot(late).sym,"RYL");
assert.equal(dir.forLot(late).locations.at(-1).address,"14 Oak Drive");
assert.equal(dir.forLot(late).locations.at(-1).y,3);
assert.equal(CBZ.corps.companyOfLot(late).id,"royale");
assert.equal(dir.forLot(privateCasino).public,false);
assert(previous.every(lot=>dir.forLot(lot).sym==="RYL"));
const original = dir.forLot(late).count;
late.demolished=true;
ticks.get(41.75)(1);
assert.equal(dir.forLot(late),null);
assert.equal(dir.forSymbol("RYL").count,original-1);
late.demolished=false;
ticks.get(41.75)(1);
assert.equal(dir.forLot(late).count,original);
CBZ.corps.createIPO({id:"ipo_test",sym:"TST",name:"New Brand",sector:"goods",dailySeed:1});
assert.equal(dir.forSymbol("TST").count,0);
assert.equal(dir.byId(priv.id).count,3);
const closed = CBZ.corps.serialize();
closed.co.royale.bankrupt=true;
CBZ.corps.apply(closed);
ticks.get(41.75)(1);
assert.equal(dir.forLot(royal).public,false);
assert.equal(CBZ.corps.companyOfLot(royal),null);
assert.equal(dir.forSymbol("RYL")?.count || 0,0);
CBZ.city.arena={shopLots:[],lots:[]};
firms.length=0;
ticks.get(41.75)(1);
assert.equal(dir.forLot(crown),null);
assert.equal(dir.locations().length,0);
console.log("Business directory passed.", catalog.length, "shop kinds, named chains, private shops, landlord, IPO, closure, and arena reset.");
