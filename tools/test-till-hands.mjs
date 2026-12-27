// A till and a teller's drawer, emptied by whoever's it is at your gun, and by you: node tools/test-till-hands.mjs
import { loadGame } from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const G = loadGame({ device: "phone" }), C = G.CBZ, T = G.THREE, g = C.game, P = C.player, bags = C.cashBags, TL = C.cityTill;
g.mode = "city"; g.state = "playing"; g.heat = g.wanted = 0; g.cash = 0; C.now = 10000;
const root = new T.Group();
C.city.arena = { root, shopLots: [], lots: [], roads: [] }; C.scene.add(root);
g.wanted = 1;                                                    // (wanted: the take stays hot from one place to the next)
let armed = true; C.cityHasGun = () => armed; C.playerArmed = () => false;
C.cityPeds = C.cityPeds || [];
const out = [];
function clerk(x, z, more) {
  const char = C.makeCharacter({}), p = Object.assign({ char, group: char.group, pos: char.group.position, hp: 100, maxHp: 100, nerve: 0.4, sid: 5, slice: 3, kind: "civilian", baseSpeed: 1.4, fear: 0, state: "idle" }, more);
  p.pos.set(x, 0, z); char.group.rotation.y = Math.PI; root.add(char.group); C.cityPeds.push(p);
  return p;
}
const sum = src => TL.holds(src, src.building ? { point: "register" } : {}).amount + bags.list().reduce((n, b) => n + b.amount, 0) + C.moneyWork.held() + g.cash;
function run(src, until, what, max = 40) {
  const was = sum(src);
  for (let t = 0; t < max; t += 0.05) {
    C.now += 50;
    for (const u of C.updaters) if (u.order === 38.56 || u.order === 40 || u.order === 91.45 || u.order === 91.7) u.fn(0.05);
    assert.equal(sum(src), was, what + ": a dollar went missing at " + t.toFixed(2) + " s");
    if (until()) return +t.toFixed(2);
  }
  assert.fail(what + " never ended " + JSON.stringify(C.verbs.works.map(J => [J.key, J.t, J.there])));
}
const heaps = () => bags.list().filter(b => b.style === "loose"), idle = () => !C.verbs.works.length;
const left = (src) => TL.holds(src, src.building ? { point: "register" } : {}).amount;
function clean() { for (const b of bags.list().slice()) bags.deposit(b); g.cash = 0; }

let x = 0;
for (const [what, of] of [["till", 0], ["window", 9400], ["window", 24800], ["window", 1300]]) {
  x += 20;
  C.colliders.push({ minX: x - 2, maxX: x + 2, minZ: 1.25, maxZ: 1.95, y0: 0, y1: 1.15 }); C.markCollidersDirty && C.markCollidersDirty();
  let src, rec;
  const man = clerk(x, 2.42, what === "till" ? {} : { _venueStaff: "bank", job: "bank teller" });
  if (what === "till") {
    src = { kind: "store", cx: x, cz: 0, w: 14, d: 14, building: { w: 14, d: 14, ox: x, oz: 0, name: "Shop", vendor: man, vendorSpot: { x, z: 2.42, face: Math.PI }, floorTops: [0], door: { x, z: -7 } } };
    man.vendor = src; C.city.arena.shopLots.push(src);
    C.cityRegisterPoint(x, 1.05, 1.96, 0, 1, { underCounter: true }); rec = C.cityRegisters.forLot(src);
  } else {
    src = C.cityBankDrawerDeclare(null, 0, x, 0.85, of); src.y = 0; src.drawerPos = { x, y: 0.70, z: 1.96, outX: 0, outZ: 1 }; src.spotAt = { x, y: 1.163, z: 1.48 };
    rec = C.cityRegisters.forBankDrawer(src);
  }
  const rob = () => what === "till" ? C.cityKeeper.handOver(man, rec) : C.cityKeeper.emptyDrawer(man, src);
  P.pos.set(x + 0.3, 0, 0.4); armed = true; clean();
  const all = left(src), before = C.cityStickup.state().taken; assert.ok(all > 0, what + " is empty");
  // the gun comes off him half way: what he held is lying there, the rest is still in the drawer
  assert.ok(rob()); assert.ok(C.verbs.workOf(man), "by his own hands"); assert.equal(left(src), all, "asking takes nothing");
  assert.ok(!C.cityBankDrawerReach || what === "till" || !C.cityBankDrawerReach(x, 0.4, 3, 0), "nobody else's hands in it meanwhile");
  run(src, () => C.moneyWork.held() > 0, what); armed = false; P.pos.set(x + 0.3, 0, -20);
  if (all < 12000) C.verbs.workOf(man).stop("gun");               // (so little in it that he is done before he notices)
  run(src, idle, what); assert.ok(left(src) > 0 && left(src) < all, what + ": broken off half way"); assert.ok(heaps().length);
  assert.equal(heaps().reduce((n, b) => n + b.amount, 0), all - left(src));
  assert.ok(man.surrender || man.dead, "his hands come back up"); assert.ok(!man.controlled && !man._keepBusy);
  // and again, to the last of it
  P.pos.set(x + 0.3, 0, 0.4); armed = true;
  assert.ok(rob()); const secs = run(src, () => idle() && !left(src), what);
  assert.equal(left(src), 0);
  const hot = C.cityStickup.state(); assert.equal(hot.taken - before, all, "every dollar he handed over is a dollar taken");
  // swept into a jacket
  armed = false; const h = heaps().sort((a, b) => b.amount - a.amount);
  for (const b of h) { P.pos.set(b.x, 0, b.z > 1.6 ? b.z + 0.7 : 0.6); assert.ok(C.moneyWork.gather(P, b)); run(src, () => b.dead && idle(), what + " swept up"); }
  assert.equal(g.cash, all); assert.equal(C.cityStickup.state().notes, hot.notes + all, "and it is hot in your pocket");
  if (what === "till") assert.equal(TL.holds(src, { point: "register" }).amount, 0);
  out.push(what + " $" + all + "  emptied in " + secs + " s");
  C.verbs.works.length = 0; g.elapsed = 0;
}
// your own hands in one, stopped half way
{
  x += 20;
  const src = C.cityBankDrawerDeclare(null, 0, x, 0.85, 22000); src.y = 0; src.drawerPos = { x, y: 0.70, z: 1.96, outX: 0, outZ: 1 };
  const rec = C.cityRegisters.forBankDrawer(src);
  clean(); armed = false; P.pos.set(x, 0, 2.6); const all = left(src);
  assert.ok(C.cityRegisters.grab(rec)); run(src, () => C.moneyWork.held() > 0, "your own hands"); C.verbs.workOf(P).stop("moved"); run(src, idle, "your own hands");
  assert.ok(left(src) > 0 && left(src) < all); assert.ok(heaps().length);
  assert.ok(C.cityRegisters.grab(rec)); const secs = run(src, () => idle() && !left(src), "your own hands");
  out.push("your own hands $" + all + "  " + secs + " s");
}
// no room in the world for one more bag: he still gives you the money
{
  x += 20; clean();
  const src = C.cityBankDrawerDeclare(null, 0, x, 0.85, 9000); src.y = 0; src.drawerPos = { x, y: 0.70, z: 1.96, outX: 0, outZ: 1 };
  const man = clerk(x, 2.42, { _venueStaff: "bank", job: "bank teller" });
  while (bags.canSpawn()) assert.ok(bags.spawn(x + 30, 0, 30, 10, {}));
  P.pos.set(x + 0.3, 0, 0.4); armed = true; const was = sum(src);
  assert.ok(C.cityKeeper.emptyDrawer(man, src)); assert.equal(left(src), 0); assert.equal(sum(src), was);
}
// asked twice while he is at it: one job, one take, and nothing by arithmetic behind his back
{
  x += 20; clean(); C.verbs.works.length = 0;
  const src = C.cityBankDrawerDeclare(null, 0, x, 0.85, 9000); src.y = 0; src.drawerPos = { x, y: 0.70, z: 1.96, outX: 0, outZ: 1 };
  const man = clerk(x, 2.42, { _venueStaff: "bank", job: "bank teller" }), rec = C.cityRegisters.forBankDrawer(src);
  C.body.phys(man);                                                // (somebody once had him by the collar: that is over, and his hands are as good as anybody's)
  P.pos.set(x + 0.3, 0, 0.4); armed = true; const all = left(src);
  assert.ok(C.cityKeeper.handOver(man, rec)); run(src, () => !!rec.job, "asked twice"); const J = rec.job, had = left(src);
  assert.ok(C.cityKeeper.handOver(man, rec)); assert.equal(rec.job, J, "the same job"); assert.equal(left(src), had); assert.equal(C.cityRegisters.grab(rec), false, "and not your hands beside his");
  run(src, () => idle() && !left(src), "asked twice"); assert.equal(heaps().reduce((n, b) => n + b.amount, 0), all);
}
// on the Isles there are no shop lots: the drawer that was asked for stays while he empties it, and goes when you have
{
  x += 20; clean(); C.verbs.works.length = 0; g.mode = "archipelago";
  assert.ok(C.economyMode(g.mode));
  const src = C.cityBankDrawerDeclare(null, 0, x, 0.85, 5200); src.y = 0; src.drawerPos = { x, y: 0.70, z: 1.96, outX: 0, outZ: 1 };
  const man = clerk(x, 2.42, { _venueStaff: "bank", job: "bank teller" }), rec = C.cityRegisters.forBankDrawer(src), all = left(src), sites = C.updaters.filter(u => u.order === 38.55);
  assert.equal(sites.length, 1);
  P.pos.set(x + 0.3, 0, 0.4); armed = true;
  assert.ok(C.cityKeeper.handOver(man, rec));
  run(src, () => { sites[0].fn(0.05); return idle() && !left(src); }, "the Isles");
  assert.ok(rec.mesh); assert.equal(heaps().reduce((n, b) => n + b.amount, 0), all, "and it is on his counter");
  P.pos.set(x + 400, 0, 0); sites[0].fn(0.05); assert.ok(!rec.mesh && !src._regSite, "gone with you");
  g.mode = "city";
}
const A = C.cityTillAudit(); assert.equal(A.minted, 0);
G.print(out.join("\n") + "\nno dollar made, none lost");
