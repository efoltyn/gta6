// Node integration of actual people plans, desktop rows, touch cards and orders.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

function world(guard = {}, target = {}) {
  const ped = (x) => ({ pos:{x,z:0}, group:{}, kind:"civ" });
  const agent = {...ped(2), kind:"crew", organization:"military", ...guard};
  const person = {...ped(1), name:"Sam", ...target};
  const calls = [];
  const CBZ = {
    game:{mode:"city", state:"playing"}, player:ped(0), cityPeds:[agent, person, ped(0.3)],
    custody:{jobOf(){return null},take(t){return {t}}}, onThirdDriving(){}, onAlways(){}, onUpdate(){}, cityIsKnockedOut:t=>!!t.ko,
    command:{ issue(by, crew, verb, t) {
      calls.push({verb, t, crew}); return {obey:crew, refuse:[], turn:[], hesitate:[]};
    } },
  };
  const ctx = vm.createContext({console, performance, addEventListener(){}, window:{CBZ}});
  for (const f of ["interactions","peoplewords","orders"]) {
    const source = new URL("../src/city/" + f + ".js", import.meta.url);
    vm.runInContext(readFileSync(source,"utf8"),ctx,{filename:f});
  }
  const I = CBZ.interactions;
  for (const id of ["ped-recruit","ped-mug","rs-hand-grab","ped-pickpocket"]) I.register("ped",{id,label:id,onSelect(){}});
  const cand = {kind:"ped", layers:["ped"], t:person, d:1};
  return {I,CBZ,cand,calls,agent,person};
}

for (const touch of [false,true]) for (const verb of ["detain","kill"]) {
  const {I,CBZ,cand,calls,agent,person} = world();
  CBZ.touchMode = touch;
  const id = "order-" + verb;
  if (touch) {
    I.touchOn(cand);
    assert.equal(calls.length,0);
    const card = I.cardOf(cand);
    assert(card.set.length <= 3);
    card.set.find(o=>o.id===id).fn();
  } else {
    const rows = I.listOf(cand);
    assert(rows.length <= 3);
    const row = rows.find(o=>o.opt.id===id);
    assert(row.opt.harm && !row.opt.next && /^[ijk]$/.test(row.key));
    I.fireOn(cand,row.opt);
  }
  assert.equal(calls.length,1);
  assert.equal(calls[0].verb,verb);
  assert.equal(calls[0].t,person);
  assert.equal(calls[0].crew[0],agent);
  assert.equal(CBZ.cityOrders2.forceOrder().target,person);
}

for (const [guard,target,want] of [
  [{}, {}, "detain,kill"], [{},{_iOnly:true},"detain,kill"], [{},{ko:true},"detain,kill"],
  [{organization:null}, {}, "kill"], [{},{restraint:true},"kill"], [{},{vendor:{}},"kill"],
  [{},{kind:"cop"},"kill"], [{},{kind:"dog"},""], [{},{kind:"crew"},""],
  [{},{_iBout:true},""], [{},{dead:true},""], [{},{player:true},""],
  [{inCar:true},{},""], [{_protRole:"counter-sniper"},{},""], [{pos:{x:46,z:0}},{},""],
]) {
  const {I,cand} = world(guard,target);
  const ids = I.listOf(cand).map(x=>x.opt.id).filter(id=>/^order-(detain|kill)$/.test(id));
  assert.equal(ids.map(id=>id.slice(6)).join(","),want,JSON.stringify([guard,target]));
}

for (const change of [
  ({person})=>person.pos.x=20, ({person})=>person.restraint=true, ({agent})=>agent.dead=true,
  ({agent})=>agent.pos.x=55, ({person})=>person.kind="crew", ({CBZ})=>CBZ.cuffedPlayer={on:()=>true},
]) {
  const w = world();
  const old = w.I.cardOf(w.cand).set.find(o=>o.id==="order-detain");
  change(w);
  old.fn();
  assert.equal(w.calls.length,0);
}
console.log("Target orders passed desktop + touch dispatch, 15 eligibility cases and 6 stale-card cases");
