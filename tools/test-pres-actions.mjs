// Run once per profile, e.g. node tools/test-pres-actions.mjs --frontier --phone.
// Real city NPCs, button dispatch, orders and custody. Each game owns Node's global.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const { CBZ: C, THREE: T, print } = loadGame({ frontier, device });
const root = new T.Group(), I = C.interactions;
C.scene.add(root);
Object.assign(C.game, { mode: "city", state: "playing" });
C.city.arena = { root, lots: [], roads: [], shopLots: [], groundHeightAt: () => 0 };
C.cityWorldEnsure();
C.player.pos.set(0, 0, 0);
C.gov.holds = () => ({ kind: "country", id: "republic", rec: { kind: "country", id: "republic" } });

function person(job, name, x) {
  const t = C.cityMakePed(x, -1, () => .51, { job, armed: false, allowVisibleSpawn: true });
  t.name = name;
  root.add(t.group);
  C.cityPeds.push(t);
  return { kind: "ped", layers: ["ped:civ", "ped"], t, d: Math.hypot(x, 1) };
}
const agent = person("secret service", "Pat Gray", 1);
agent.t._protUnit = "mansion";
const target = person("clerk", "Alex Rivera", 0);
const other = person("cashier", "Kim Jones", -.2);
let asked;
I.registerFor(other.t, { id: "ask-news", label: "Ask", onSelect(t) { asked = t; } });

// Make the agent willing to obey. Preserve the actual execution and custody pipeline.
const issued = [], issue = C.command.issue;
C.command.issue = (from, to, verb, t, opts) => {
  issued.push({ verb, t });
  return issue(from, to, verb, t, { ...opts, delta: 2 });
};
const words = c => I.cardOf(c).set.map(o => o.label);
const front = ["Threaten", "Order", "Grab"];
function click(c, id) {
  const row = I.listOf(c).find(r => r.opt.id === id);
  assert(row, "Missing " + id + " in " + words(c));
  if (device === "phone") I.cardOf(c).set.find(o => o.id === id).fn();
  else assert(I.fireOn(c, row.opt));
}
function order(c) {
  const count = issued.length;
  const own = l => l !== "Ask";                    // (whatever is his alone comes before)
  assert.deepEqual(words(c).filter(own), front);
  assert.deepEqual(I.listOf(c).map(r => r.label).filter(own), front);
  if (device === "phone") assert(I.touchOn(c));
  click(c, "to-order");
  assert.equal(issued.length, count);
  assert(I.stepOf()?.t === c.t);
  assert.equal(I.cardOf(c).name, c.t.name);
  assert(words(c).length <= 3);
  for (const id of ["order-detain", "order-kill"]) {
    const r = I.listOf(c).find(v => v.opt.id === id);
    assert(r?.opt.harm && /^[ijk]$/.test(r.key), id + " needs its own explicit action");
    assert(words(c).includes(id === "order-detain" ? "Detain" : "Kill"));
  }
}

assert.equal(I.listOf(target).find(r => r.label === "Grab").key, "hold e");
// your own man: he comes with you, and what an order can be about him is one word further
// (the only one there is: nobody else to send at him, so the one order left stands there itself)
assert.deepEqual(words(agent), ["Follow", "Threaten", "Fire", "Grab"]);
// A valid card can open beyond the 4.5 m default for generic follow-ups.
target.t.pos.z = -I.REACH;
target.d = I.REACH;
order(target);
assert.deepEqual(words(target), ["Kill", "Detain", "Escort out"]);
I.choose(null);
target.t.pos.z = -1;
target.d = 1;

target.t._iOnly = true;
order(target);
assert.deepEqual(words(target), ["Kill", "Detain", "Escort out"]);
delete target.t._iOnly;
const oldKill = I.cardOf(target).set.find(o => o.id === "order-kill");
I.touchOn(other);
assert(!I.stepOf(), "switching people cancels the previous submenu");
assert.deepEqual(words(target), front);
order(other);
oldKill.fn();
assert.equal(issued.length, 0, "a button from an old person cannot issue an order");
assert(I.stepOf()?.t === other.t);
I.choose(null);
click(other, "ask-news");
assert(asked === other.t);
order(target);
I.choose(null);
assert(!I.stepOf());
assert.equal(issued.length, 0);

order(target);
const stale = I.cardOf(target).set.find(o => o.id === "order-detain");
target.t.pos.x = 20;
assert(!I.stepOf(), "walking out of reach closes the orders");
stale.fn();
assert.equal(issued.length, 0, "a stale button cannot order a detention");
target.t.pos.x = 0;

for (const [index, verb] of ["detain", "kill"].entries()) {
  order(target);
  click(target, "order-" + verb);
  assert.equal(issued.length, index + 1);
  assert(issued[index].t === target.t && issued[index].verb === verb);
  const action = C.cityOrders2.forceOrder();
  assert(action?.target === target.t && action.crew[0] === agent.t);
  assert.equal(action.mode, verb);
  assert.equal(action.by, "president");
  assert.equal(!!C.custody.jobOf(target.t), verb === "detain");
  C.cityOrders2.standDown(true);
}
print(JSON.stringify({ frontier, device, front, orders: issued.map(o => o.verb) }));
