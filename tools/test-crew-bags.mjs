// Two of the crew empty a strongroom into the car at the door, seen and unseen, and one of them is shot at every kind of moment: node tools/test-crew-bags.mjs
import { loadGame } from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const G = loadGame({ device: "phone" }), C = G.CBZ, T = G.THREE, g = C.game, P = C.player, bags = C.cashBags;
g.mode = "city"; g.state = "playing"; g.heat = g.wanted = 0; g.cash = 0; C.now = 10000;
const root = new T.Group();
C.city.arena = { root, shopLots: [], lots: [], roads: [] }; C.scene.add(root);
C.cityPeds = C.cityPeds || [];
let X = 0;
function man(x, z, body) {
  const char = body ? C.makeCharacter({}) : null, group = char ? char.group : new T.Group();
  const p = { char, group, pos: group.position, hp: 100, maxHp: 100, kind: "civ", state: "idle", target: new T.Vector3(), companion: true };
  p.pos.set(x, 0, z); root.add(group); C.cityPeds.push(p);
  return p;
}
function place(tier, amount) {
  X += 60;
  const group = new T.Group(); root.add(group); group.position.x = X;
  const lbox = (x, y, z, w, h, d, c, o) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), C.cmat(c)); m.position.set(x, y, z); group.add(m);
    if (o && o.solid) C.colliders.push({ minX: X + x - w / 2, maxX: X + x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: y - h / 2, y1: y + h / 2 });
    return m;
  };
  const lot = { kind: "bank", cx: X, cz: 0, building: { w: 14, d: 14, wt: 0.3, FH: 3.4, ox: X, oz: 0, name: "Bank", group, floorTops: [0], door: { x: X, z: -7, nx: 0, nz: 1 }, lbox } }, S = { left: amount };
  C.city.arena.lots.push(lot); C.city.arena.shopLots.push(lot);
  C.cityTill.declare(lot, { kind: "bank", point: "vault", name: "Bank", amount: () => S.left, drain: n => { S.left -= n; } });
  const v = C.cityVaultRoom(lot, { kind: "bank", tier, name: "Bank" }); assert.ok(v, "a strongroom");
  P.pos.set(X - 3, 0, 0);
  v._breachReg.defeat(); for (let i = 0; i < 80; i++) step(0.05);
  assert.ok(v.open && v.swing > 1 && v.stock, "the door is off");
  const car = C.cityMakeCar(X + 0.6, -11.2, Math.PI, false, C.cityEcon.carByName("Kotori Sprout"), 0.3); car.owned = true; car.ai = false;
  assert.ok(bags.cargoOf(car).trunk.slots.length > 2, "a car that takes them");
  return { lot, v, car, S };
}
function step(dt) {
  C.now += dt * 1000;
  for (const p of C.cityPeds) if (!p.dead && p.state === "walk" && !p.controlled) {      // (what city/pednav.js does, on a straight line through the door)
    const v0 = p.v, s0 = p.pos.z < v0.z ? -1 : 1, s1 = p.target.z < v0.z ? -1 : 1, thru = s0 !== s1 || Math.abs(p.pos.z - v0.z) < 0.6;
    const x = thru ? v0.x : p.target.x, z = thru ? v0.z + 0.95 * (Math.abs(p.pos.x - v0.x) > 0.16 ? s0 : s1) : p.target.z, d = Math.hypot(x - p.pos.x, z - p.pos.z), k = Math.min(1, (p._boardRun ? 3.4 : 1.7) * dt / Math.max(d, 1e-6));
    p.pos.x += (x - p.pos.x) * k; p.pos.z += (z - p.pos.z) * k; if (d > 0.05) p.group.rotation.y = Math.atan2(x - p.pos.x, z - p.pos.z);
  }
  for (const p of C.cityPeds) if (!p.dead && p._cbzBag && !C.crewBags.tick(p, p._cbzBag, dt)) { p._cbzBag = null; p.state = "idle"; }
  for (const u of C.updaters) if (u.order === 37.42 || u.order === 38.45 || u.order === 38.7 || u.order === 40.05 || u.order === 58.2 || u.order === 91.45 || u.order === 91.5 || u.order === 91.7) u.fn(dt);
}
const DBG = process.argv.includes("-v");
const out = [];
for (const [tier, amount, seen, shots] of [["branch", 640000, true, [null, 5.2, 8.1, 14.9, 15.6, 16.4, 21.0, 26.2, 27.1, 28.0, 28.6]], ["branch", 640000, false, [null, 13.3]], ["reserve", 2100000, true, [null, 22.0]]]) for (const shot of shots) {
  for (const b of bags.list().slice()) bags.deposit(b);
  C.cityPeds.length = 0; g.cash = 0;
  const W = place(tier, amount), men = [man(X, W.v.z + 1, seen), man(X + 1, W.v.z + 1, seen)];
  if (C.camera) C.camera.position.set(X, 2, seen ? 0 : -300);
  for (const p of men) { p.v = W.v; p._cbzBag = { job: "seek", to: W.car, lot: W.lot }; }
  const sum = () => W.S.left + bags.list().reduce((n, b) => n + b.amount, 0) + C.moneyWork.held() + g.cash, what = tier + (seen ? "" : " unseen") + (shot ? " shot at " + shot : "");
  let t = 0, hit = null;
  for (; t < 400 && (men.some(p => !p.dead && (p._cbzBag || p._cbzTaking)) || C.verbs.works.length || hit && bags.list().some(b => b.air)); t += 0.05) {
    if (shot && !hit && t >= shot) { hit = men.find(p => p._cbzHeldBag || p._cbzTaking || C.verbs.workOf(p)) || men[0]; hit.dead = true; hit.hp = 0; }
    if (DBG) for (const p of men) { const J = C.verbs.workOf(p), k = [J && J.key, p._cbzBag && p._cbzBag.goal && p._cbzBag.goal.kind, p._cbzHeldBag && "bag"].join("/"); if (k !== p.k) { p.k = k; G.print(t.toFixed(2), men.indexOf(p), k, (p.pos.x - X).toFixed(2), p.pos.z.toFixed(2)); } }
    step(0.05);
    // (one more lying there because its man fell: whoever is left is told again, as city/stickup.js does)
    if (hit && bags.berth({ mesh: null }, W.car, "trunk") !== "full") for (const p of men) if (!p.dead && !p._cbzBag && !p._cbzTaking && C.crewBags.left(W.lot, p) > 0) p._cbzBag = { job: "seek", to: W.car, lot: W.lot };
    assert.equal(sum(), amount, what + ": a dollar went missing at " + t.toFixed(2) + " s");
    if (hit && t > shot + 0.3) assert.ok(!hit._cbzHeldBag && !bags.list().some(b => b._cbzBy === hit), what + ": a dead man holds on to nothing");
  }
  assert.ok(t < 400, what + " never ended: " + JSON.stringify(men.map(p => [p.pos.x - X, p.pos.z, p.state, p._cbzBag && p._cbzBag.goal && p._cbzBag.goal.kind])));
  assert.equal(W.S.left, 0, what + ": the shelves are empty"); assert.equal(C.moneyWork.held(), 0);
  const inCar = bags.inVehicle(W.car).reduce((n, b) => n + b.amount, 0), out0 = bags.list().filter(b => !b.car), room = bags.berth({ mesh: null }, W.car, "trunk") !== "full";
  assert.ok(!out0.some(b => b.carried || b._cbzBy), what + ": nothing hangs on nobody");
  assert.ok(!(room && out0.length), what + ": there is room in it and money left behind: " + JSON.stringify(out0.map(b => [b.style, b.amount, b.x - X, b.z])));
  out.push(what + ": " + t.toFixed(0) + " s, $" + inCar + " in the car in " + bags.inVehicle(W.car).length + " bags" + (out0.length ? ", " + out0.length + " more by it" : ""));
}
G.print(out.join("\n"));
G.print("two men, one strongroom, one car: no dollar made, none lost");
