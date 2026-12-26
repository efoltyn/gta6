/* node tools/test-gunsmith.mjs [--phone] [--frontier]
   Build the actual gun store in a one-lot arena. Exercise its fixtures and the
   DOM actions. Check the real preview transforms without needing a GPU. */
import {loadGame} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({ frontier, device }), C = G.CBZ, T = G.THREE, g = C.game;
assert.equal(!!C.FRONTIER, frontier);
g.state = "playing"; g.mode = "city"; g.cash = 34000;
const vendor = {pos:new T.Vector3(0, .15, 1)};
const b = {ox:0, oz:0, w:15, d:18, localDoor:{x:0,z:-9,nx:0,nz:1}, group:new T.Group(), vendor};
b.gunstore = C.gunShopPlan(b).descriptor(0, 0, "Guns");
const lot = {kind:"guns", cx:0, cz:0, name:"Guns", building:b};
const arena = C.city.arena = {gunShopLot:lot, root:new T.Group(), minX:-500, maxX:500, minZ:-500, maxZ:500,
  roads:[], lots:[lot], shopLots:[lot], groundHeightAt:()=>0};
arena.root.add(b.group);
C.scene.add(arena.root);
C.player.pos.set(0,.15,-2);
C.camera.position.copy(C.player.pos);
C.cityWorldEnsure();
let wall;
const register = C.interactions.registerFixtures;
C.interactions.registerFixtures = spec => {
  if (spec.id === "gunwall") wall = spec;
  return register(spec);
};
const tick = C.updaters.find(t => t.order === 37 && String(t.fn).includes("wireFixtures")).fn;
for (const name of ["Kestrel", "Tempest", "Ranger"]) {
  const before = g.cash;
  assert.ok(C.cityGunstoreBuy(name));
  assert.equal(g.cash, before - C.cityEcon.buyPrice(name));
  assert.ok(C.hasWeapon(name.toLowerCase()));
}
tick(.016);
const list = wall.list({tap:true}, 0, -2);
const counter = list.find(s => s.till), S = counter.store;
const verb = id => wall.verbs.find(v => v.id === "gunwall-" + id);
const mod = id => S.slots.find(s => s.modId === id);
{
  C.playerChar = C.human.build({build:"m"});
  const forms = S.slots.filter(s => s.armor);
  assert.equal(forms.length,3);
  const count = () => {
    let n = 0;
    C.playerChar.group.traverse(o => { if (o.userData?.armorKind) n++; });
    return n;
  };
  const vest = forms.find(s => s.kit === "plateCarrier"), cash = g.cash;
  assert.ok(verb("fit-armor").canShow(vest));
  verb("fit-armor").onSelect(vest);
  assert.ok(count() > 0);
  assert.equal(C.player._armor,0);
  assert.equal(C.cityWorldCollect().wornArmor,null);
  assert.equal(g.cash,cash);
  verb("fit-armor").onSelect(vest);
  assert.equal(count(),0);
  verb("fit-armor").onSelect(vest);
  verb("armor").onSelect(vest);
  assert.ok(count() > 0);
  assert.equal(C.player._armor,100);
  assert.equal(g.cash,cash-vest.price);
  assert.equal(C.cityWorldCollect().wornArmor.chest,"plateCarrier");
  verb("armor").onSelect(vest);
  assert.equal(g.cash,cash-vest.price);
  C.cityArmorResetPlayer();
  assert.equal(count(),0);
  g.cash=cash;
}
assert.ok(S.longNames.includes("Tempest") && S.longNames.includes("Ranger"));
assert.ok(S.pistolNames.includes("Kestrel"));
assert.ok(verb("customize").canShow(counter));
assert.ok(verb("customize").canShow(S.benchCand));
assert.ok(verb("preview").canShow(mod("marksman")));
for (const part of C.gunModsCatalog()) {
  const slot = mod(part.id);
  assert.ok(slot.bank && slot.print.length, part.id);
  const cell = S.sheet.cells.get("acc:" + part.id);
  assert.ok(cell?.u0 > 0 && cell.u1 < 1 && cell.v0 > 0 && cell.v1 < 1, part.id);
}
assert.ok(S.sheet.cy + S.sheet.rowH <= S.sheet.px);
assert.equal(S.sheet.px, device === "phone" ? 1024 : 2048);

// Collect actual cameras and models. No raster, driver or image assertions.
const frames = [], views = [];
const renderer = C.renderer, raf = globalThis.requestAnimationFrame;
let target = null;
globalThis.requestAnimationFrame = f => frames.push(f);
globalThis.ImageData = class {};
C.renderer = {
  setRenderTarget(t){target = t;}, getRenderTarget(){return target;}, clear(){},
  setClearColor(){}, getClearColor(c){return c;}, getClearAlpha(){return 1;},
  readRenderTargetPixelsAsync: async () => {},
  render(scene, camera) {
    scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const gun = scene.children[0], point = new T.Vector3();
    let count = 0, extent = 0;
    gun.traverseVisible(o => {
      const attr = o.geometry?.attributes.position;
      for (let i=0; i<(attr?.count || 0); i++) {
        point.fromBufferAttribute(attr, i).applyMatrix4(o.matrixWorld).project(camera);
        extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y), Math.abs(point.z));
        count++;
      }
    });
    views.push({extent, count, id:gun.userData.weaponId, width:target.width, height:target.height});
  }
};
const elements = root => [root, ...root.children.flatMap(elements)];
const dom = () => elements(G.doc.body.children.at(-1));
const node = cls => dom().find(el => el.className === "gm-" + cls);
const part = id => dom().find(el => el.dataset.part === id);
const buy = () => node("fit").onclick();
const change = id => { const picker = node("guns"); picker.value = id; picker.onchange(); };
const slot = id => dom().find(el => el.dataset.slot === id).onclick();
async function show() {
  const canvas = dom().find(el => el.tagName === "CANVAS");
  canvas.clientWidth = device === "phone" ? 350 : 540;
  canvas.clientHeight = device === "phone" ? 145 : 309;
  const before = views.length;
  while (frames.length) await frames.shift()();
  assert.equal(views.length, before + 1);
  assert.equal(target, null);
  assert.equal(canvas.hidden, false);
  assert.ok(node("message").hidden);
  const v = views.at(-1);
  assert.ok(v.extent < .91 && v.extent > .55 && v.count > 100 && v.width <= 1152 && v.height <= 680, JSON.stringify(v));
}

// No money or live model changes when trying an optic or leaving the shop.
const start = g.cash;
assert.ok(verb("preview").onSelect(mod("marksman")));
await show();
assert.equal(views.at(-1).id, "ranger");
assert.equal(node("stats").children[0].children[1].textContent, "5×");
assert.equal(node("stats").children[0].children[2].textContent, "was 4×");
assert.equal(g.cash, start);
assert.equal(C.gunModsEquipped("ranger").scope, null);
for (let i=0;i<3;i++) { node("turn").onclick(); await show(); }
part("match").onclick(); await show();
C.cityGunsmith.close(false);
assert.ok(!C.cityMenuOpen && !mod("marksman").sold && !mod("match").sold);
assert.equal(g.cash, start);

// Expiring haggle cannot silently charge more. Worn parts go back to the
// parts box, and a free fit never consumes a second item from the shelf.
vendor._haggle = {cut:.2, t:(C.now || 0)/1000};
assert.ok(C.cityCustomize("ranger","marksman"));
assert.match(node("fit").textContent, /2,880/);
vendor._haggle = null; buy();
assert.equal(g.cash, start); assert.match(node("fit").textContent, /3,600/);
vendor._haggle = {cut:.2, t:(C.now || 0)/1000};
part("marksman").onclick(); buy(); buy();
assert.equal(g.cash, start - 2880);
vendor._haggle = null;
assert.equal(C.gunModsEquipped("ranger").scope, "marksman");
assert.ok(mod("marksman").sold && mod("marksman").restockT > 0 && !S.till.held.length);
const at = mod("marksman").print[0] * 3;
assert.ok(S.sheet.mesh.geometry.attributes.position.array.subarray(at,at+18).every(x => !x));
part("prism").onclick(); buy();
const after = g.cash;
assert.equal(after, start - 2880 - C.gunModsSpec("prism").price);
assert.deepEqual(C.gunModsBench.parts(), ["marksman"]);
part("").onclick(); buy(); buy();
assert.equal(C.gunModsEquipped("ranger").scope, null);
assert.deepEqual(C.gunModsBench.parts(), ["marksman", "prism"]);
part("marksman").onclick(); buy();
assert.equal(C.gunModsEquipped("ranger").scope, "marksman");
assert.deepEqual(C.gunModsBench.parts(), ["prism"]);
change("tempest");
assert.match(node("fit").textContent, /Move from RANGER/);
buy();
assert.equal(C.gunModsEquipped("tempest").scope, "marksman");
assert.equal(C.gunModsEquipped("ranger").scope, null);
assert.equal(g.cash, after);
assert.equal(C.currentWeaponId, "ranger");

// Compatibility, closed till, insufficient cash and a sold-out hook.
change("kestrel");
assert.equal(part("marksman"), undefined);
slot("under");
assert.ok(!part("angled") && part("laser"));
part("laser").onclick(); await show();
vendor.dead = true; buy();
assert.ok(node("fit").disabled);
assert.equal(g.cash, after);
vendor.dead = false;
g.cash = 1;
part("laser").onclick(); buy();
assert.match(node("fit").textContent, /Need/);
assert.equal(g.cash, 1);
g.cash = after;
part("laser").onclick(); buy();
assert.equal(C.gunModsEquipped("kestrel").under, "laser");
assert.equal(g.cash, after - C.gunModsSpec("laser").price);
assert.equal(node("stats").children[4].children[1].textContent, "78%");
change("tempest"); slot("under");
part("angled").onclick(); await show();
slot("mag"); part("drummag").onclick(); await show();
slot("muzzle"); assert.equal(part("choke"), undefined); part("suppressor").onclick(); await show();
mod("suppressor").sold = true;
buy();
assert.equal(node("fit").textContent, "Sold out");
assert.equal(C.gunModsEquipped("tempest").muzzle, null);
C.cityGunsmith.close(false);
globalThis.requestAnimationFrame = raf;
C.renderer = renderer;

// Use the actual physical Take / Return / Pay / theft actions, only
// collapsing the reach animation to isolate its onTaken transaction.
const initial = g.cash;
C.verbs.pickup = (actor,item,opts) => opts.onTaken();
C.gunModsSet("ranger","scope","acog");
const trial = mod("match");
verb("take").onSelect(trial);
assert.equal(C.gunModsEquipped("ranger").scope, "match");
assert.ok(!verb("customize").canShow(counter) && !C.cityCustomize());
assert.equal(C.cityWorldCollect().cityGunMods.ranger.scope, "acog");
assert.equal(C.gunModsEquipped("ranger").scope, "match");
verb("take").onSelect(mod("reddot"));
assert.equal(S.till.held.length,1);
verb("return").onSelect(trial);
assert.equal(C.gunModsEquipped("ranger").scope, "acog");
assert.deepEqual(C.gunModsBench.parts(), ["prism"]);
verb("take").onSelect(trial);
assert.ok(verb("pay").onSelect(counter));
assert.ok(trial.sold);
assert.deepEqual(C.gunModsBench.parts(), ["prism","acog"]);
verb("take").onSelect(mod("reddot"));
S.till.steal();
assert.ok(mod("reddot").sold);
assert.equal(C.gunModsEquipped("ranger").scope, "reddot");
assert.equal(g.cash, initial - trial.price);
assert.deepEqual(C.gunModsBench.parts(), ["prism","acog","match"]);
assert.ok(verb("customize").onSelect(S.benchCand));
C.player.pos.x = 100;
C.always.find(t => t.order === 38.5 && String(t.fn).includes("here(ui.store)")).fn(.016);
assert.ok(!C.cityMenuOpen && !C.cityCustomize());
// A gun off the wall and an optic on trial must not survive a save.
C.player.pos.x = 0;
const pending = S.slots.find(s => s.name === "Shotgun" && !s.sold);
verb("take").onSelect(pending);
assert.ok(C.hasWeapon("shotgun"));
const twin = S.slots.find(s => s.name === "Shotgun" && s !== pending && !s.sold);
if (twin) { verb("take").onSelect(twin); assert.equal(S.till.held.length, 1); }
verb("take").onSelect(mod("choke"));
assert.equal(S.till.held.length, 2);
const pendingSave = C.cityWorldCollect();
assert.ok(!pendingSave.weapons.includes("shotgun") && pendingSave.currentWeapon !== "shotgun" && pendingSave.weapon !== "Shotgun");
verb("return").onSelect(pending);
assert.ok(!C.hasWeapon("shotgun"));
assert.ok(!S.till.held.length && !mod("choke").held);
assert.equal(C.gunModsEquipped("shotgun").muzzle, null);
assert.ok(C.cityGunstoreBuy("Shotgun"));
assert.ok(verb("preview").onSelect(mod("choke")));
assert.equal(node("stats").children[4].children[1].textContent, "74%");
const preChoke = g.cash;
buy();
assert.equal(g.cash, preChoke - C.gunModsSpec("choke").price);
assert.equal(C.gunModsEquipped("shotgun").muzzle, "choke");
C.cityGunsmith.close(false);

// Use the localStorage mirror, invalidate the in-memory copy and repeat the
// reset order in city/mode.js. Let the first FPS frame roll the clock back.
C.setCurrentWeapon("ranger");
C.gunModsSet("tempest", "mag", "drummag");
const fpsTick = C.always.find(t => t.order === 52 && String(t.fn).includes("checkReset()")).fn;
g.elapsed = 15; fpsTick(.016);
C.cityWorldCommit();
const storageKey = C.FRONTIER ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2";
const persisted = JSON.parse(localStorage.getItem(storageKey));
assert.ok(persisted?.cityGunMods?.tempest?.mag === "drummag");
assert.deepEqual(persisted.cityGunParts, ["prism","acog","match"]);
g.cityWorld = null;
C.resetWeaponInventory();
C.gunModsReset();
C.fpsResetWeapons();
C.cityWorldBeginRun();
g.elapsed = 0; fpsTick(.016);
assert.ok(C.cityGunModsRestored());
assert.equal(C.gunModsEquipped("ranger").scope, "reddot");
assert.equal(C.gunModsEquipped("tempest").mag, "drummag");
assert.equal(C.gunModsEquipped("shotgun").muzzle, "choke");
assert.deepEqual(C.gunModsBench.parts(), ["prism","acog","match"]);
const i = C.FPS_WEAPONS.findIndex(w => w.id === "tempest");
const base = C.FPS_WEAPONS[i].mag;
assert.equal(C.fps.rounds[i], Math.round(base*2.5));
const initialAmmo = C.fps.rounds[i] + C.fps.reserves[i];
C.gunModsSet("tempest", "mag", null);
assert.equal(C.fps.rounds[i], base);
assert.equal(C.fps.rounds[i] + C.fps.reserves[i], initialAmmo);

// Round-trip the actual multiplayer csave and cload client, isolating
// transport with an in-memory event queue. A stale magazine capacity
// should not resurrect an oversize magazine or destroy extra ammunition.
const hooks = {}, client = C.net, onAlways = C.onAlways;
let netTick, payload;
C.net = {active:true, isHost:()=>false, on:(k,fn)=>hooks[k]=fn, onEv:(k,fn)=>hooks[k]=fn,
  sendEv:m=>{if(m.e==="csave") payload=JSON.stringify(m);}};
C.onAlways = (order,fn) => {netTick = fn;};
vm.runInThisContext(fs.readFileSync(new URL("../src/net/netpersist.js",import.meta.url),"utf8"));
C.net = client; C.onAlways = onAlways;
hooks.welcome({feat:["persist"]});
netTick(61);
assert.ok(payload);
const incoming = JSON.parse(payload);
incoming.char.ammo.tempest = [base + 11, 17];
C.gunModsReset();
for (let n=0; n<2; n++) {
  hooks.cload(structuredClone(incoming));
  netTick(.5);
  assert.equal(C.gunModsEquipped("ranger").scope, "reddot");
  assert.equal(C.gunModsEquipped("tempest").scope, "marksman");
  assert.deepEqual(C.gunModsBench.parts(), ["prism","acog","match"]);
  assert.equal(C.fps.rounds[i],base);
  assert.equal(C.fps.reserves[i],28);
}
const invalid = structuredClone(persisted);
invalid.cityGunMods.kestrel = {scope:"marksman",mag:"grip",under:"nosuchpart"};
invalid.cityGunParts = ["prism","prism","not-a-part",null];
C.cityWorldAdopt(invalid);
assert.equal(C.gunModsEquipped("kestrel").scope,null);
assert.equal(C.gunModsEquipped("kestrel").mag,null);
assert.deepEqual(C.gunModsBench.parts(),["prism","prism"]);
C.resetWeaponInventory();
C.cityWorldSet(null);
C.cityWorldBeginRun();
assert.deepEqual(C.gunModsBench.parts(),[]);
assert.equal(C.gunModsEquipped("ranger").scope,null);
assert.ok(!C.weaponInventory.length);
G.print(JSON.stringify({ok:true,frontier,device,saveReload:true,netReload:true,displays:S.slots.filter(s=>s.gun).length,
  cards:S.slots.filter(s=>s.acc).length, texture:S.sheet.px, used:S.sheet.cy+S.sheet.rowH,
  previews:views.length, vertices:views.reduce((n,v)=>n+v.count,0), maxClipExtent:Math.max(...views.map(v=>v.extent))}));
