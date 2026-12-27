// node tools/test-optician.mjs [--frontier] [--desktop]
// Exercise both the physical display and a smaller clerk-only counter.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--desktop")?"desktop":"phone";
const {CBZ:C, THREE:T, print, loadErrors}=loadGame({frontier, device});
assert(!loadErrors.some(([f])=>/shops|eyewear|bling|outfits|itemassets|storegoods/.test(f)),JSON.stringify(loadErrors));
const g=C.game, E=C.cityEcon, W=C.eyewear;
Object.assign(g,{mode:"city",state:"playing",cityInv:{},cityOutfit:{},cash:100000});
const root=new T.Group(), group=new T.Group();
C.scene.add(root); root.add(group);
C.city.arena={root,lots:[],shopLots:[],roads:[],groundHeightAt:()=>0};
C.citySunHour=()=>12;
C.cityWorldEnsure();
const ch=C.playerChar=C.human.build({build:"m"});
root.add(ch.group);
const sync=C.updaters.find(o=>String(o.fn).includes("syncPlayerRag(false)")).fn;
const styles=()=>ch.neck.children.filter(m=>m.visible && m.userData?.eyewear).map(m=>m.userData.eyewear);
const all=E.stockFor("eyewear");
assert.equal(new Set(all).size,24);
assert.equal(C.cityBlingAudit().holes,0);
assert.equal(new Set(all.map(W.styleFor)).size,all.length);
if(device==="phone")assert.equal(new Set(all.map(name=>C.itemIcon(name))).size,all.length);
const counter=(kind,name)=> {
  const list=[];
  function visit(rows) {
    assert(rows.length<=3,JSON.stringify(rows.map(r=>r.label)));
    for (const r of rows) if(r.next) visit(r.next); else if(r.id.startsWith("buy-"))list.push(r.id.slice(4));
  }
  visit(C.cityCounterRows({vendor:{kind,name,building:{shop:{name,kind}}}}));
  return list;
};
assert.deepEqual(new Set(counter("eyewear","Optical")),new Set(all));
C.cityClothingLive=()=>true;
assert(counter("clothing","POWDER & EDGE").includes("Aurora Goggles"));
const b={group,w:18,d:21,wt:.4,FH:3.2,shop:{kind:"eyewear"},localDoor:{nx:0,nz:1},vendor:{pos:new T.Vector3(1,.2,1)},shopBays:[[-7,-2,.5,2.2],[2,7,.5,2.2]],clearFloorPoint:()=>true};
const lot={kind:"eyewear",cx:0,cz:0,building:b};
const {plan,dispose}=C.storeGoodsMount(lot);
assert(C.storeGoodsBuildNow(plan));
assert.deepEqual(new Set(plan.slots.map(s=>s.name)),new Set(all));
assert(plan.tris<=45000,plan.tris);
assert(plan.slots.every(sl=>sl.units.length===1));
const models=new Set();
for(const name of all){
  const id=W.styleFor(name), shape=W.STYLES[id].shape;
  models.add(shape);
  assert.equal(C.cityBlingParts(name)[0].eyewear,id);
  const model=C.itemAsset(name).children[0], shelf=C.itemAssetBaked(null,name,null,{lod:.5});
  assert.equal(model.userData.eyewear,id,name);
  assert.equal(model.geometry,W.geometry(shape,"m",1));
  const box=new T.Box3().setFromObject(model,true);
  assert(Math.abs(box.min.y)<1e-5 && box.max.x-box.min.x>.14 && box.max.x-box.min.x<.19);
  assert(shelf.geometry.attributes.position.array.every(Number.isFinite),name);
  assert(shelf.geometry.attributes.position.count/3<300,name);
  const normals = shelf.geometry.attributes.normal;
  for (let i=0;i<normals.count;i++) assert(Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i))>.8,name+" shelf normals");
  const start=g.cash;
  assert(C.cityShopAcquire(lot,name,1));
  assert.equal(g.cash,start-E.buyPrice(name));
  assert.equal(E.count(name),1);
  sync(.016);
  assert.deepEqual(styles(),[id]);
}
assert(E.equip("Ski Goggles"));sync(.016);assert.deepEqual(styles(),["alpine"]);
const saved=JSON.parse(JSON.stringify(C.cityWorldCollect()));
assert(E.unequip("glasses"));sync(.016);sync(1.1);
assert.deepEqual(styles(),[]);
assert(C.cityWorldAdopt(saved));sync(1.1);assert.deepEqual(styles(),["alpine"]);
const combat=C.combatKit;
assert(combat?.wear);
combat.wear(ch,{loadout:"rifleman"});
assert.deepEqual(styles(),["eyepro"]);
combat.strip(ch);
assert.deepEqual(styles(),["alpine"]);
for (const job of ["skier","snowboarder","ski patrol","Secret Service"]) {
  const outfit=C.cityOutfitFor({job,seed:5});
  assert(C.cityRecolorRig(ch,outfit.colors,outfit));
  const id=job==="Secret Service"?"agent":outfit.kit.shades;
  if (job!=="Secret Service") assert(W.SHAPES[W.STYLES[id].shape].shield);
  assert.deepEqual(styles(),[id],job);
}
const street=C.cityOutfitCatalog().street;
assert(C.cityRecolorRig(ch,street.colors,street));
assert.deepEqual(styles(),["alpine"]);
print({frontier,device,styles:all.length,cuts:models.size,slots:plan.slots.length,units:plan.units,tris:plan.tris});
dispose();
