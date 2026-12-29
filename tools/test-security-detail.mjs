// Real orders, loyalty decisions, manhunt, custody and NPC fire, without a renderer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { world } from "./lib/hunt-world.mjs";

const verbs = ["shoot","detain","kill"];
function setup(president) {
  const w = world({command:true, guns:false, loyal:100});
  const C = w.CBZ, orders = C.cityOrders2;
  C.game.state = "playing";
  if (!president) {
    C.presidency.seat = () => null;
    C.protection.get = id => id === "paid" ? {principal:{kind:"player"}, fundingSource:"wallet", memberPedRefs:w.detail} : null;
  }
  for (const a of w.detail) {
    a.kind = "security"; a.relPlayer = {loyalty:100, respect:100};
    if (!president) a._protUnit = "paid";
  }
  const cop = w.mkPed("Officer",1,0,{kind:"cop", armed:true});
  w.peds.pop(); C.cityCops.push(cop);
  const handlers = {}, sent = [];
  let host = true;
  C.net = {players:new Map([[2,{}]]), hostId:1, guest:()=>!host, isHost:()=>host,
    noSim:()=>!host, on(){}, onEv(k,f){ handlers[k] = f; }, sendEv(m){ sent.push(m); }};
  const sb = {CBZ:C, THREE:{Vector3:w.P.pos.constructor}, console, performance};
  sb.window=sb;
  vm.createContext(sb);
  // Register the real NPC attack function without starting the city renderer/streamer.
  C.onAlways = C.onUpdate = () => {};
  for (const f of ["city/peds","net/netcases"]) {
    vm.runInContext(readFileSync(new URL("../src/"+f+".js",import.meta.url),"utf8"),sb,{filename:f});
  }
  C.cityHurtCop = (c,d) => c.hp -= d;
  C.combatIQ = { shot:()=>({fire:true,cd:0.2,hit:1,dmg:12}) };
  return {w,C,orders,cop,sent,handlers,guest:()=>{ host=false; C.net.id=2; }};
}
for (const president of [true,false]) {
  {
    const {w,C,orders,cop} = setup(president);
    assert(orders.hasSecurity());
    for(const verb of verbs) {
      assert(orders.canTarget(cop,verb));
      assert(!orders.canTarget(w.P,verb));
      assert(!orders.canTarget({...cop,dead:true},verb));
      assert(orders.canTarget(w.mkPed("Vendor",1,0,{vendor:{},_iOnly:true}),verb));
    }
    assert(w.order("detain",cop).ok);
    assert(!C.custody.cuffed(cop));
    assert(w.until(()=>C.custody.cuffed(cop),5));
    assert.equal(cop.restraint.by,president?"secret service":"private security");
    assert.equal(C.custody.jobOf(cop).phase,"hold");
    assert.equal(w.emits.some(e=>e.k==="guards-detain"),president);
    assert(!orders.canTarget(cop,"detain"));
    assert(!cop._order);
  }
  {
    const {w,C,orders,cop} = setup(president);
    assert(w.order("shoot",cop).ok);
    const order = orders.forceOrder();
    assert.equal(order.crew.length,1);
    const a = order.crew[0], before=a.ammo;
    C.clearLineOfFire=()=>false; C.cityNpcAttack(a,cop,0.1);
    assert.equal(a.ammo,before);
    C.clearLineOfFire=()=>true; a.attackCD=0;
    C.cityNpcAttack(a,cop,0.1);
    assert.equal(a.ammo,before-1);
    assert.equal(cop.hp,88);
    a.attackCD=0; C.cityNpcAttack(a,cop,0.1);
    assert.equal(a.ammo,before-1);
    w.step();
    assert.equal(orders.forceOrder(),null);
    assert(!a.rage);
    assert(w.order("kill",cop).ok);
    assert.equal(orders.forceOrder().crew.length,2);
    w.step();
    assert(w.detail.every(q=>q._order.target===cop && !q._order.singleShot));
    assert(!cop._cmdOrder && !cop.npcWanted);
    orders.standDown();
    assert(w.detail.every(q=>!q.rage));
  }
  {
    const {w,C,orders,sent,handlers,guest} = setup(president);
    C.cityCops[0].pos.x = 8;
    const r = w.mkPed("Guest",1,0,{netKind:"player",netId:2,isPlayer:true,netHurt(){}});
    w.peds.pop(); C.netRemoteActor=id=>id===2?r:null;
    for(const verb of verbs) {
      assert(orders.canTarget(r,verb));
      assert(!orders.canTarget({...r},verb));
      r.driving=true;assert(!orders.canTarget(r,verb));r.driving=false;
    }
    let wounds = 0;
    r.netHurt=dmg=>{ wounds += dmg; };
    C.cityHandsUp=()=>true; // the host's hands do not protect the guest
    assert(w.order("shoot",r).ok);
    C.cityNpcAttack(orders.forceOrder().crew[0],r,0.1);
    w.step();
    assert.equal(wounds,12);assert.equal(orders.forceOrder(),null);
    assert(w.order("detain",r).ok);
    assert(!C.custody.jobOf(r));
    C.clearLineOfFire=()=>false;
    w.secs(1);
    assert.equal(sent.length,0);
    C.clearLineOfFire=()=>true;
    w.secs(0.35); assert.equal(sent.length,0);
    w.secs(1);
    assert.equal(sent.length,1);
    const cuff=sent[0];
    assert.equal(cuff.e,"detailCuff"); assert.equal(cuff.to,2);
    assert.equal(orders.forceOrder(),null);
    assert(w.order("kill",r).ok);
    r.loading=true;w.step();assert.equal(orders.forceOrder(),null);r.loading=false;
    let arrests=0; C.cityBust=()=>{ arrests++; };
    guest();
    assert(!orders.hasSecurity());
    assert(!w.order("kill",r).ok);
    handlers.detailCuff({...cuff,id:1,to:3});
    handlers.detailCuff({...cuff,id:3}); handlers.detailCuff({...cuff,id:1,y:5});
    assert.equal(arrests,0);
    handlers.detailCuff({...cuff,id:1});
    assert.equal(arrests,1);
  }
}
{
  const {w,C,orders,cop} = setup(false);
  assert(w.order("shoot",cop).ok);
  C.protection.get=()=>null; w.step();
  assert.equal(orders.forceOrder(),null);
  assert(w.detail.every(q=>!q.rage));
}
{
  const {C,orders,cop} = setup(false);
  C.protection.get=()=>({principal:{kind:"player"},fundingSource:"gang"});
  assert(!orders.hasSecurity());assert(!orders.canTarget(cop,"shoot"));
}
console.log("Presidential and private security passed officer custody, single-shot fire, sustained orders, guest contact and authority checks.");
