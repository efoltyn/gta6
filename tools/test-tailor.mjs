/* node tools/test-tailor.mjs [--phone] [--frontier]
   The live catalog, store fixtures, wardrobe and reliable event handlers run
   against the Node arena. No rendered frames or simulated network latency. */
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({frontier, device}), C = G.CBZ, T = G.THREE, g = C.game;
assert.equal(!!C.FRONTIER, frontier);
g.state = "playing"; g.mode = "city"; g.cash = 100000;
const b = {ox:0, oz:0, w:15, d:18, door:{nx:0,nz:1}, group:new T.Group(),
  shop:{kind:"clothing"}, vendor:{pos:new T.Vector3(0, .2, 1)}};
const lot = {kind:"clothing", cx:0, cz:0, name:"Threads", building:b};
const arena = C.city.arena = {clothingLot:lot, root:new T.Group(), minX:-500, maxX:500, minZ:-500, maxZ:500,
  roads:[], lots:[lot], shopLots:[lot], groundHeightAt:()=>0};
arena.root.add(b.group);
C.scene.add(arena.root);
C.player.pos.set(0,.2,-2);
C.camera.position.copy(C.player.pos);
C.cityWorldEnsure();
const ch = C.playerChar = C.human.build({build:"m"});
const other = C.human.build({build:"f"});
let rack;
const register = C.interactions.registerFixtures;
C.interactions.registerFixtures = spec => {
  if (spec.id === "clothes-rack") rack = spec;
  return register(spec);
};
const tick = C.updaters.find(u => u.order === 38.6 && String(u.fn).includes("wireFixtures")).fn;
tick(.016);
const audit = C.cityClothingDressAudit();
tick(.016);
const slots = rack.list({tap:true}, 0, -2), S = slots[0].store;
const verb = id => rack.verbs.find(v => v.id === "clothes-" + id);
const items = C.cityEcon.itemsByTag("clothing");
const mannequins = slots.filter(s=>s.mannequin);
assert.equal(mannequins.length,5);
assert.equal(new Set(mannequins.map(m=>m.visualId)).size,5);
assert.equal(S.formRigs.length,5);
assert.ok(S.bench && S.bench.cushionH===0.46);
const stock = new Set(slots.filter(s=>s.visualId).map(s=>s.visualId).concat(S.tux.visualId));
for (const it of items) assert.ok(stock.has(it.visualId), it.visualId);
G.print('stock', items.length, 'forms', mannequins.map(m=>m.visualId), 'audit', audit);
// what hangs is what he sells: one off its hanger when taken, back when put back, gone when paid for
{
  const rack = slots.find(s=>s.hung && s.hung.length > 1 && !mannequins.some(m=>m.visualId===s.visualId));
  assert.ok(slots.filter(s=>s.hung).every(s=>s.hung.length > 0));
  const on = () => rack.hung.filter(h=>h.on).length, n = on(), cash = g.cash;
  verb("take").onSelect(rack); assert.equal(on(), n-1);
  verb("putback").onSelect(rack); tick(.016); assert.equal(on(), n);
  verb("take").onSelect(rack); verb("pay").onSelect(S.till); tick(.016);
  assert.ok(C.cityOwnsItem(rack.visualId)); assert.equal(on(), n-1); assert.ok(g.cash < cash);
}
const suit = mannequins.find(s=>s.visualId.startsWith("suit_"));
const display = S.formRigs.find(r=>r.userData.visualId===suit.visualId);
assert.ok(display);
C.cityGrantItem("suit_11"); C.cityWear("suit_11");
assert.equal(C.cityOutfitGetEffective().style,11);
assert.equal(ch._clothesKey,"suit|11");
assert.equal(C.cityOwnsItem(suit.visualId),false);
const before = g.cash, respect = g.respect;
assert.ok(verb("fit").canShow(suit));
verb("fit").onSelect(suit);
assert.equal(C.cityOutfitGetEffective().itemId,suit.visualId);
assert.equal(C.cityOwnsItem(suit.visualId), false);
let match = 0;
display.traverseVisible(o=>{ if (o.isMesh && o.material === ch._clothesMat) ++match; });
assert.ok(match>0,"mannequin and preview use the same atlas material");
assert.equal(g.cash,before);
assert.equal(g.respect,respect);
assert.equal(g.cityWornOutfit.style,11);
C.cityWardrobeStamp();
assert.equal(g.cityWorld.cityWornOutfit.style,11);
assert.ok(!g.cityWorld.cityItemsOwned[suit.visualId]);
verb("putback").onSelect(suit);
assert.equal(ch._clothesKey,"suit|11");
verb("take").onSelect(suit);
const booth = slots.find(s=>s.kind==="booth");
assert.ok(C.propSit(C.player,S.bench,{instant:true}));
assert.ok(verb("tryon").canShow(booth));
verb("tryon").onSelect(booth);
assert.equal(C.player._propSeat,S.bench);
assert.equal(C.cityOutfitGetEffective().itemId,suit.visualId);
C.propStand(C.player,{instant:true});
const cost = C.clothingHeld().total;
g.cash=0;
verb("pay").onSelect(S.till);
assert.equal(C.cityOwnsItem(suit.visualId),false);
assert.equal(C.clothingHeld().total,cost);
g.cash=before;
verb("pay").onSelect(S.till);
assert.equal(g.cash,before-cost);
assert.equal(C.cityOwnsItem(suit.visualId),true);
assert.equal(g.cityWornOutfit.itemId,suit.visualId);
assert.equal(C.clothingHeld().total,0);
const purchasedKey = ch._clothesKey;
C.cityWardrobeStamp();
const saved = JSON.parse(JSON.stringify(g.cityWorld));
C.cityWear("suit_11");
C.cityWorldAdopt(saved);
assert.equal(ch._clothesKey,purchasedKey);
assert.ok(C.cityOwnsItem(suit.visualId));
assert.ok(C.cityOwnsItem("suit_11"));
C.cityGrantItem("hoodie_black"); C.cityWear("hoodie_black");
assert.equal(C.cityOwnsItem("hoodie_grey"),false);
C.cityGrantItem("dress_wine"); C.cityWear("dress_wine");
assert.equal(C.cityOwnsItem("dress_red"),false);
assert.ok(C.cityUnwear("dress_wine"));
assert.equal(g.cityWornOutfit.id,"civvies");
const checked = new WeakSet();
function finite(rig,id){
  rig.group.updateMatrixWorld(true);
  rig.group.traverse(o=>{
    if(!o.isMesh || !o.visible) return;
    assert.ok(o.matrixWorld.elements.every(Number.isFinite),id+" matrix");
    const geom = o.geometry;
    if(checked.has(geom)) return;
    checked.add(geom);
    assert.ok(geom.attributes.position.array.every(Number.isFinite),id+" vertices");
  });
}
function visibleGeometry(group){
  const result={meshes:0,triangles:0};
  group.traverseVisible(o=>{
    if (!o.isMesh) return;
    result.meshes++;
    result.triangles+=(o.geometry.index?.count ?? o.geometry.attributes.position.count)/3;
  });
  return result;
}
let beforeMeshes=0,afterMeshes=0;
for (const form of S.formRigs){
  const id = form.userData.visualId;
  finite({group:form},id);
  const raw = visibleGeometry(C.clothingStoreForm(id,false,.3)), shown = visibleGeometry(form);
  assert.equal(shown.triangles,raw.triangles,id+" preserved triangles");
  beforeMeshes+=raw.meshes;
  afterMeshes+=shown.meshes;
}
if (device==="phone") assert.ok(afterMeshes<beforeMeshes);
G.print("mannequin visible meshes",{beforeMeshes,afterMeshes});
const catalog = C.cityOutfitCatalog();
for(const [id,rec] of Object.entries(catalog)){
  assert.ok(C.cityRecolorRig(other,rec.colors,rec),id);
  finite(other,id);
}
G.print("catalog",Object.keys(catalog).length);
const keys = new Set(), suits = new Set();
for(const item of items){
  const id = item.visualId;
  assert.ok(C.cityGrantItem(id) && C.cityWear(id),id);
  const local = C.cityOutfitGetEffective();
  const remote = C.cityWardrobeDecode(JSON.parse(JSON.stringify(C.cityWardrobeWire())));
  assert.ok(remote && C.cityRecolorRig(other,remote.colors,remote),id);
  assert.equal(remote.itemId, local.itemId,id);
  assert.equal(other._clothesKey,ch._clothesKey,id);
  if (C.cityComposableSpec(id).painted){
    assert.equal(local.itemId,id);
    assert.ok(ch._clothesKey,id);
    keys.add(ch._clothesKey);
    if(id.startsWith("suit_")){
      const style=+id.slice(5);
      assert.equal(local.style,style);
      assert.equal(ch._clothesKey,"suit|"+style);
      assert.equal(local.colors.torso,C.citySuitStyles[style].body);
      suits.add(style);
    }
  }
  finite(ch,id);
}
assert.equal(suits.size,28);
assert.ok(keys.size>=50);
G.print("worn",items.length,"suits",suits.size,"unique painted looks",keys.size);
// Live role uniforms, new looks, bad packets and pose-before-clothing order.
const net = C.net, sent = [];
const always = n => C.always.find(u=>u.order===n).fn;
const send = always(52.15), animate = always(46.2);
net.active = true; net.id = 1; net.hostId = 2;
net.players.set(2, { id:2, name:"Customer", role:"civ" });
net.sendEv = ev => sent.push(ev);
const arrived = msg => net._evHandlers.wardrobe.forEach(f=>f({...msg,id:2}));
const state = net._handlers.state.find(fn=>String(fn).includes("R.way"));
const remote = ()=>C.netRemoteActor(2);
C.cityWear("suit_30"); send();
assert.equal(sent.at(-1).e,"wardrobe");
arrived(sent.at(-1));
state({id:2, n:1000, hp:200, p:[1,.2,-2]});
animate(.016);
assert.equal(remote().ch._clothesKey,"suit|30");
for(let i=0;i<600;++i) send();
assert.equal(sent.length,1);
for(const look of ["__proto__", "constructor", ["bogus"], ["suit_32","suit_33"], [null], {style:1}]) arrived({look});
assert.equal(remote().ch._clothesKey,"suit|30");
C.cityWear("varsity_cream"); send(); arrived(sent.at(-1));
assert.equal(remote().ch._clothesKey,ch._clothesKey);
C.cityWearOutfit("president_suit"); send(); arrived(sent.at(-1));
assert.equal(remote().ch._clothesKey,ch._clothesKey);
C.cityWear("suit_31"); send(); arrived(sent.at(-1));
assert.equal(remote().ch._clothesKey,"suit|31");
const meet = net._handlers.join.find(f=>f.name==="resendWardrobe");
meet(); send();
assert.equal(sent.length,5);
const welcome = net._handlers.welcome.find(f=>String(f).includes("featPersist"));
welcome({feat:["persist"]});
const persist = C.always.find(t=>t.order===62 && String(t.fn).includes("featPersist")).fn;
C.cityTrialGarments(["suit_34"]);
assert.equal(ch._clothesKey,"suit|34");
persist(61);
const blob = sent.find(ev=>ev.e==="csave").char;
assert.equal(blob.ledger.cityWornOutfit.itemId,"suit_31");
C.cityTrialGarments(null);
C.cityWear("suit_18");
net._evHandlers.cload.forEach(f=>f({char:blob}));
persist(.5);
assert.equal(ch._clothesKey,"suit|31");
net.active=false;
G.print('wardrobe events',sent.filter(m=>m.e==="wardrobe").length, 'errors', G.errors.slice(-2));
const tailor = C.clothingStoreMount(lot,{cs:{...S.cs,cx:32,dwx:32,
    bounds:{minX:24,maxX:40,minZ:-9,maxZ:9}},root:arena.root,tailor:true});
const specialist = C.cityClothingDressAudit("island");
assert.equal(specialist.tailor,true);
assert.equal(specialist.mannequins,5);
const models = tailor.store.formRigs;
for (const m of models) assert.match(m.userData.visualId,/^suit_/);
const ids = models.map(m=>m.userData.visualId);
assert.equal(new Set(ids).size,5);
const seat = tailor.store.bench;
assert.ok(seat);
tailor.dispose();
assert.equal(tailor.store.bench,null);
// Spawn a planned town room with a side entrance. Exercise its real
// stream-in, reuse its shelves, then unload the building under the shopper.
const tb = {ox:46, oz:0, w:18, d:15, townShop:true, localDoor:{x:-9,z:0,nx:1,nz:0},
  door:{nx:-1,nz:0}, group:new T.Group(), shop:{kind:"clothing"}};
tb.shopPlan = C.shopRoomPlan(tb,"clothing");
assert.ok(tb.shopPlan);
const town = {kind:"clothing", cx:46, cz:0, town:"Harbor", name:"Threads", building:tb};
arena.shopLots.push(town);
arena.lots.push(town);
arena.root.add(tb.group);
C.player.pos.set(45,.2,0);
C.camera.position.copy(C.player.pos);
tick(1);
assert.ok(C.cityClothingLive(town));
assert.ok(C.cityClothingBuy("Forest Tweed Suit"));
tick(.016);
const townSlots = rack.list({tap:true},45,0), townStore = townSlots[0].store;
assert.equal(townStore.lot,town);
assert.equal(townSlots.filter(s=>s.mannequin).length,5);
assert.ok(townStore.bench);
assert.equal(townStore.formRigs.length,5);
if(device==="phone") assert.ok(townStore.baked.length>=3);
const townIds = new Set(townSlots.filter(s=>s.visualId).map(s=>s.visualId).concat(townStore.tux.visualId));
assert.equal(townIds.size,items.length);
assert.equal(C.cityOutfitGetEffective().itemId,"suit_30");
arena.root.remove(tb.group);
tick(1);
assert.equal(C.cityClothingLive(town),false);
assert.equal(townStore.bench,null);
if(device==="phone") assert.equal(townStore.baked,null);
assert.deepEqual(G.errors,[]);
G.print({device,frontier,tailor:ids, townStock:townIds.size, passed:true});
