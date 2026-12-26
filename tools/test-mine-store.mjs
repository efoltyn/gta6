// node tools/test-mine-store.mjs [--phone] [--frontier]
// Build a real store and examine the merged sample, tag and purchase verbs.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({frontier,device}), C = G.CBZ, T = G.THREE, e = C.cityEcon, g = C.game;
const name = "Proximity Mine", price = e.buyPrice(name);
assert.equal(!!C.FRONTIER,frontier);
assert.ok(e.ITEMS[name]?.mine && price > 0);
assert.equal(e.stockFor("guns").filter(n => n === name).length,1);
g.state = "playing"; g.mode = "city"; g.cash = price * 2;
const b = {ox:0, oz:0, w:15, d:18, localDoor:{x:0,z:-9,nx:0,nz:1}, group:new T.Group(), vendor:{pos:new T.Vector3(0,.15,1)}};
b.gunstore = C.gunShopPlan(b).descriptor(0,0,"Guns");
const lot = {kind:"guns",cx:0,cz:0,name:"Guns",building:b};
const A = C.city.arena = {root:new T.Group(), gunShopLot:lot, lots:[lot], shopLots:[lot],
  roads:[], minX:-500, maxX:500, minZ:-500, maxZ:500, groundHeightAt:()=>0};
A.root.add(b.group); C.scene.add(A.root);
C.player.pos.set(0,.15,-2); C.camera.position.copy(C.player.pos); C.cityWorldEnsure();
let wall;
const register = C.interactions.registerFixtures;
C.interactions.registerFixtures = spec => { if(spec.id==="gunwall") wall=spec; return register(spec); };
assert.ok(C.cityGunstoreBuy(name));
assert.equal(g.cash,price);
assert.equal(e.count(name),1);
C.updaters.find(t => t.order === 37 && String(t.fn).includes("wireFixtures")).fn(.016);
const list = wall.list({tap:true},0,-2), mine = list.find(s => s.name===name), c4 = list.find(s=>s.name==="C4 Charge");
assert.equal(list.filter(s=>s.name===name).length,1);
assert.ok(mine.print?.length && mine.store.sheet.cells.has("tag:"+name));
const apart = Math.hypot(c4.x-mine.x,c4.z-mine.z);
assert.ok(apart>0.4 && apart<1);
const colors = new Set();
mine.store.group.traverse(o => {
  const {position:p,color:c} = o.geometry?.attributes || {};
  if (!p || !c || !o.material?.vertexColors) return;
  for (let i=0;i<p.count;i++) {
    if (Math.abs(p.getX(i)-mine.x)>.1 || Math.abs(p.getZ(i)-mine.z)>.1 || Math.abs(p.getY(i)-mine.ay)>.026) continue;
    colors.add([c.getX(i),c.getY(i),c.getZ(i)].join(","));
  }
});
assert.ok(colors.size>=4, "Lost the display model's vertex paint");
const verb = id => wall.verbs.find(v=>v.id==="gunwall-"+id), buy = verb("buy");
assert.ok(buy.canShow(mine) && !verb("grab").canShow(mine));
assert.ok(!verb("car-bomb-1").canShow(mine) && verb("car-bomb-1").canShow(c4));
assert.match(buy.label(mine), new RegExp(price));
assert.equal(buy.onSelect(mine),true);
assert.equal(g.cash,0);
assert.equal(e.count(name),2);
assert.equal(C.cityGunstoreBuy(name),false);
assert.equal(e.count(name),2);
assert.equal(e.count("C4 Charge")+e.count("Car Bomb"),0);
b.vendor.dead=true;
assert.ok(!buy.canShow(mine) && verb("grab").canShow(mine));
G.print("mine store passed",{frontier,device,price,apart,colors:colors.size});
