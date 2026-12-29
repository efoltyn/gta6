// node tools/test-shop-goods.mjs [--frontier] [--phone]
// Exercise the same shelf interaction code, paying at the real till.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {loadGame} from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--phone")?"phone":"desktop";
const G = loadGame({frontier, device, skip:/src\/city\/storegoods\.js/});
const C = G.CBZ, T = G.THREE, g = C.game, P = C.player, E = C.cityEcon;
let zone;
const register = C.interactions.registerZone;
C.interactions.registerZone = z => { if (z.kind === "storegoods") zone=z; return register(z); };
vm.runInThisContext(readFileSync(new URL("../src/city/storegoods.js",import.meta.url),"utf8"),{filename:"storegoods.js"});
C.interactions.registerZone = register;
assert.ok(zone);
const root = new T.Group();
C.scene.add(root);
C.city.arena = {root, lots:[], shopLots:[], roads:[], groundHeightAt:()=>0};
g.state="playing"; g.mode="city"; g.cityInv={}; g.cash=100000;
C.cityWorldEnsure();
const ch=C.playerChar=C.human.build({build:"m"});
const money = () => g.cash;
const v = id => zone.options.find(o => o.id==="storegoods-"+id);
const shelfStep = C.updaters.find(u=>u.order===37.6 && String(u.fn).includes("ledgersTick")).fn;
const baked=JSON.parse(readFileSync(new URL("../assets/icons/items/index.json",import.meta.url))).icons;
for(const name of ["Dog Food","Fresh Meat","Sand Linen Suit","Ivory Peak Tuxedo","Wine Dress"]){
  const type=C.itemKind(name), key=E.ITEMS[name].visualId ? "garment|"+E.ITEMS[name].visualId : type+"|"+Array.from(C.itemTone(name)).join("|");
  assert.ok(baked[key], key);
  const m=C.itemAsset(name), box=new T.Box3().setFromObject(m);
  assert.equal(m.userData.itemAsset,type);
  assert.ok(!box.isEmpty() && Number.isFinite(box.max.y));
  assert.ok(m.children.length>=5);
}
const totals=[];
for (const [index,kind] of ["food","store","pharmacy","hardware"].entries()){
  const group=new T.Group();
  group.rotation.y=index*Math.PI/2;
  group.position.set(10,0,-8); root.add(group);
  const b={group,w:18,d:21,wt:0.4,FH:3.2,shop:{kind},localDoor:{nx:0,nz:1},
    vendor:{pos:new T.Vector3(11,.2,-7)},shopBays:[[-7,-2,.5,2.2],[2,7,.5,2.2]],clearFloorPoint:()=>true};
  const lot={kind,cx:10,cz:-8,building:b};
  const {plan:p,dispose}=C.storeGoodsMount(lot);
  assert(p.window && C.storeGoodsBuildNow(p));
  const F=p.F, w=p.window;
  function stand(d,l,y=.2){
    P.pos.copy(p.toWorld(F.x(d,l),y,F.z(d,l)));
    C.camera.position.copy(P.pos);
    return zone.find(P.pos.x,P.pos.z);
  }
  stand(w.d1+.45,w.l);
  shelfStep(.5);
  assert.equal(stand(-.15,w.l),null,"cannot buy through a window");
  assert.equal(stand(w.d1+.45,w.l,3.4),null,"cannot buy through a floor");
  // Moving up to a shelf should only check reachable stock. Exercise the
  // real zone finder at each orientation and compare every offered product.
  let stockReads=0;
  const shortage=C.shopShort;
  C.shopShort=(...args)=>{ stockReads++; return shortage?.(...args); };
  const first=stand(w.d1+.45,w.l);
  C.shopShort=shortage;
  assert(first,"inside shopper");
  assert(stockReads>0 && stockReads<p.slots.length/2,"inventory scans outside arm's reach");
  const expected=[first.name,...first._alts.map(q=>q.name)];
  const again=stand(w.d1+.45,w.l);
  assert.deepEqual([again.name,...again._alts.map(q=>q.name)],expected);
  // A shortage removes the item immediately even while the player stands still.
  C.shopShort=(l,name)=>name===first.name || shortage?.(l,name);
  const other=stand(w.d1+.45,w.l);
  assert(!other || other.name!==first.name && !other._alts.some(q=>q.name===first.name));
  C.shopShort=shortage;
  assert(p.cols.length);
  totals.push([kind,p.names.length,p.units,p.tris]);
  if(index<2){
    const pickup=C.verbs.pickup;
    C.verbs.pickup=(actor,obj,o)=>{o.onTaken();o.onDone();};
    for(const name of index?["Dog Food","Fresh Meat"]:["Soda","Water"]){          // (a kitchen sells no dog food)
      const sl=p.slots.find(s=>s.name===name);
      assert.ok(sl,name);
      const l0=sl.left,c0=E.count(name),cash=money();
      assert.ok(v("take").label(sl).includes("$"));
      v("take").onSelect(sl);
      assert.equal(sl.left,l0-1);
      assert.equal(E.count(name),c0);
      assert(v("putback").canShow(sl));
      v("putback").onSelect(sl); assert.equal(sl.left,l0);
      v("take").onSelect(sl);
      g.cash=0;assert.equal(p.till.pay(),false);assert.equal(E.count(name),c0);
      g.cash=cash;
      assert(p.till.pay()); assert.equal(p.till.pay(),false);
      assert.equal(money(),cash-E.buyPrice(name));
      assert.equal(E.count(name),c0+1);
    }
    C.verbs.pickup=pickup;
  }
  dispose();root.remove(group);
}
// A room with ordinary lamps reuses the pinned light set. New shadows,
// changed views and budgets still force a full gather before compilation.
if (device==="phone" && C.CONFIG.LIGHT_COUNT_PIN) {
  const traverse=C.scene.traverseVisible, lamp=new T.PointLight(), room=new T.Group();
  room.add(lamp); root.add(room);
  let reads=0;
  C.scene.traverseVisible=function(cb){ reads++; return traverse.call(this,cb); };
  function refresh() { reads=0; Array.from(C.readySteps(room,1)); return reads; }
  refresh(); assert.equal(refresh(),0);
  lamp.castShadow=true; assert.equal(refresh(),1);
  lamp.castShadow=false; root.remove(room);
  C.camera.layers.toggle(1); assert.equal(refresh(),1); assert.equal(refresh(),0);
  C.camera.layers.toggle(1); refresh();
  const budget=C.CONFIG.LIGHT_BUDGET_POINT;
  C.CONFIG.LIGHT_BUDGET_POINT=budget+1; assert.equal(refresh(),1);
  C.CONFIG.LIGHT_BUDGET_POINT=budget; refresh();
  C.scene.traverseVisible=traverse;
}
// Front and back door lite. The glass and the clear opening line up
// when viewed from either side of each cardinal wall.
for (const [nx,nz] of [[1,0],[0,1],[-1,0],[0,-1]]) for (const glass of [false,true]){
  const d=C.cityDoorPanel(root,0,0,{x:0,z:0,nx,nz},1.6,{recess:.1,y0:.155,y1:2.255,glazed:glass});
  root.updateMatrixWorld(true);
  const pane=d.pivot.children.find(o=>o.material.transparent);
  assert(pane);
  for (const side of [-1,1]){
    const ray=new T.Raycaster(new T.Vector3(-nx*side,1.625,-nz*side),new T.Vector3(nx*side,0,nz*side));
    assert.equal(ray.intersectObject(d.leaf,false).length,0);
    assert.ok(ray.intersectObject(pane,false).length);
    ray.ray.origin.y=.25;assert.ok(ray.intersectObject(d.leaf,false).length);
  }
}
// The same garment from a counter or a bag must select its actual cut.
assert(C.cityShopAcquire({kind:"clothing"},"Forest Tweed Suit",1));
assert(C.cityOwnsItem("suit_30"));
assert.equal(ch._clothesKey,"suit|30");
assert(C.cityUseItem("Forest Tweed Suit"));
const shop={kind:"security"};
C.cityArmorResetPlayer();
assert(C.cityShopAcquire(shop,"Body Armor",1));
assert.equal(P._armor,50);
assert.equal(P._armorKit.chest,"softVest");
assert.equal(C.cityArmorHit(10,true),0);
assert.equal(C.cityArmorHit(20,false),11);
assert(C.cityEquipArmor("helmet"));
assert.equal(P._armor,64);
assert.equal(C.cityArmorHit(20,true),15);
assert.equal(P._armorLeft.chest,39);
assert(C.cityEquipArmor("plateCarrier"));
assert.equal(P._armorLeft.head,10);
assert(C.cityShopAcquire(shop,"Body Armor",1));
assert.equal(E.count("Body Armor"),1);
assert.equal(C.cityUseItem("Body Armor"),false);
const saved=C.cityArmorSave();
C.cityArmorResetPlayer();
C.cityArmorLoad(JSON.parse(JSON.stringify(saved)));
assert.equal(P._armor,110);
assert.equal(C.cityArmorHit(300,true),10);
assert.equal(P._armorKit.head,null);
assert.equal(P._armor,100);
assert.equal(C.cityArmorHit(500,false),100);
assert.equal(P._armor,0);
assert(C.cityUseItem("Body Armor"));
assert.equal(P._armor,50);
assert.equal(E.count("Body Armor"),0);
const net=C.net, sent=[];
net.active=true; net.id=1; net.hostId=1; net.players.set(2,{id:2,name:"Shopper",role:"civ"});
net.sendEv=m=>sent.push(m);
const always=n=>C.always.find(u=>u.order===n).fn;
const sync=always(52.16);
const receive=k=>net._evHandlers.wornArmor.forEach(f=>f({id:2,k}));
sync();sync();assert.deepEqual(sent.map(m=>m.k),[1]);
C.cityEquipArmor("helmet");sync();assert.equal(sent.at(-1).k,5);
receive(5);
net._handlers.state.find(fn=>String(fn).includes("R.way"))({id:2,n:200,hp:200,p:[11,.2,-7]});
always(46.2)(.016);
const remote=C.netRemoteActor(2);
assert(remote.armorForm?._armorMeshes?.length);
receive(55);assert.equal(remote.armorCode,5);
receive(0);assert.equal(remote.armorForm,null);
assert.equal(P._armor,75);
G.print(JSON.stringify({frontier,device,totals,doorFaces:16,armor:P._armor,netEvents:sent.length}));
process.exit(0);
