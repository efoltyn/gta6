// Every way into a safe, by hand, and the money out of it again: node tools/test-safe-hands.mjs
import { loadGame } from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const G = loadGame({ device: "phone" }), C = G.CBZ, T = G.THREE, g = C.game, P = C.player, bags = C.cashBags;
g.mode = "city"; g.state = "playing"; g.heat = g.wanted = 0; g.cash = 0; C.now = 10000;
const root = new T.Group();
C.city.arena = { root, shopLots: [], lots: [], roads: [] }; C.scene.add(root);
const sum = sf => C.cityTill.holds(sf, {}).amount + bags.list().reduce((n, b) => n + b.amount, 0) + C.moneyWork.held() + g.cash;
function run(sf, until, max = 60) {
  const was = run.sum;
  for (let t = 0; t < max; t += 0.05) {
    C.now += 50;
    for (const u of C.updaters) if (u.order === 38.45 || u.order === 91.45 || u.order === 91.7) u.fn(0.05);
    assert.ok(isFinite(P.pos.x + P.pos.y + P.pos.z + (sf.swing || 0)), "he is nowhere");
    assert.equal(sum(sf), was, "a dollar went missing at " + t.toFixed(2) + " s");
    if (sf.open && sf.stock) assert.equal(sf.stock.left, C.cityTill.holds(sf, {}).amount, "the shelves and the books disagree");
    if (until()) return +t.toFixed(2);
  }
  const J = C.verbs.works[0];
  assert.fail(run.what + " never ended: " + JSON.stringify(J ? { key: J.key, t: J.t, there: J.there, at: J.at, pos: [P.pos.x, P.pos.z], mover: J.mover && J.mover.ph } : { open: sf.open, opening: sf.opening, swing: sf.swing, last: run.cut }));
}
const busy = () => C.verbs.workOf(P), out = [];
const E = C.cityEcon; E.add && (E.add("Crowbar", 1), E.add("Power Drill", 1));
let x = 0;
for (const [grade, how, of] of [["floor", "insider", 46000], ["floor", "ear", 46000], ["floor", "pry", 9000], ["office", "drill", 140000], ["wall", "pry", 12000], ["strong", "insider", 420000], ["office", "key", 30000], ["box", "hand", 2400]]) {
  const sf = C.citySafe({ parent: root, lx: x += 8, ly: grade === "wall" ? 1.05 : grade === "box" ? 0.76 : 0, lz: 0, yaw: 0, grade, of, refillDays: 1e9, name: "Safe", id: "t" + x });
  P.pos.set(sf.fx + 0.3, 0, sf.fz + 0.6);
  g.cash = 0; run.sum = sum(sf); run.what = grade + " " + how;
  const all = C.cityTill.holds(sf, {}).amount;
  assert.ok(all > 0);
  assert.ok(C.citySafeWork(null, sf, how, c => run.cut = c));
  assert.ok(!sf.open && busy(), grade + " " + how + ": it takes a man to open it");
  run(sf, () => sf.open || busy().t > 0.9);
  if (!sf.open) {                                              // broken off: shut, and what he had done is still done
    const at = [sf.heard, sf.forced, sf.bore];
    busy().stop("moved"); run(sf, () => !C.verbs.works.length);
    assert.ok(!sf.open); assert.deepEqual([sf.heard, sf.forced, sf.bore], at);
    assert.ok(C.citySafeWork(null, sf, how, c => run.cut = c));
  }
  const open = run(sf, () => sf.open);
  assert.equal(C.cityTill.holds(sf, {}).amount, all, "opening it takes nothing");
  run(sf, () => !busy() && !sf.opening);
  assert.ok(C.citySafeEmpty(sf));
  if (all > 25000) {                                           // stopped half way: what is in the bag stays in it
    run(sf, () => C.moneyWork.held() > 0); busy().stop("hurt"); run(sf, () => !C.verbs.works.length);
    assert.ok(C.cityTill.holds(sf, {}).amount > 0);
    const heap = bags.list().find(b => b.style === "loose"); assert.ok(heap, "what he held is on the floor");
    C.moneyWork.gather(P, heap); run(sf, () => heap.dead && !busy());
    assert.ok(C.citySafeEmpty(sf));
  }
  const secs = run(sf, () => !busy());
  run(sf, () => !C.verbs.works.length);
  assert.equal(C.cityTill.holds(sf, {}).amount, 0, grade + " " + how + ": it is empty");
  for (const b of bags.list().slice()) bags.deposit(b);
  assert.equal(g.cash, all);
  out.push([grade, how, all, "opens " + open + " s", "emptied " + secs + " s"].join("  "));
  C.citySafeDrop(sf);
}
G.print(out.join("\n"));
