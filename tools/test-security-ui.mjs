// Exercise real registrations, menu packing and the nearby-player source.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const phone = process.argv.includes("--phone"), frontier = process.argv.includes("--frontier");
const { CBZ: C, THREE: T, print } = loadGame({ frontier, device: phone ? "phone" : "desktop" });
const root = new T.Group(), I = C.interactions;
C.touchMode = phone;
C.scene.add(root);
Object.assign(C.game, { mode: "city", state: "playing" });
C.city.arena = { root, lots: [], roads: [], shopLots: [], groundHeightAt: () => 0 };
C.cityWorldEnsure();
C.player.pos.set(0, 0, 0);
let president = true;
C.gov.holds = () => president ? { kind: "country", id: "republic", rec: { kind: "country", id: "republic" } } : null;

function person(job, x, cop = false) {
  const t = C.cityMakePed(x, -1, () => .51, { job, armed: false, allowVisibleSpawn: true });
  root.add(t.group);
  if (cop) t.kind = "cop";
  (cop ? C.cityCops : C.cityPeds).push(t);
  return { kind: cop ? "cop" : "ped", layers: [cop ? "ped:cop" : "ped:civ", "ped"], t, d: Math.hypot(x, 1) };
}
const agent = person("secret service", 1);
Object.assign(agent.t, { _protUnit: "mansion", armed: true, weapon: "Pistol" });
const civilian = person("citizen", -.1), cop = person("police officer", -.25, true);
const remote = {
  group: new T.Group(), name: "Bob", isPlayer: true, netKind: "player", netId: 7,
  pos: new T.Vector3(0, 0, -2), hp: 100, netHurt() {},
};
const soldier = { armyUnit: true, group: new T.Group(), pos: new T.Vector3(-1, 0, -1), force: { hostile: "always" } };
C.cityArmy = [soldier];
C.army ||= { shot() {} };
C.net ||= {};
Object.assign(C.net, { active: true, isHost: () => true, players: new Map([[7, {}]]) });
C.netRemoteTargets = out => { out.push(remote); return out; };
C.netRemoteActor = id => C.net.players.has(id) ? remote : null;
C.netDetailCuff = () => true;
// Remove randomized refusal while keeping command execution intact.
const issue = C.command.issue;
C.command.issue = (from, to, verb, target, opts) => issue(from, to, verb, target, { ...opts, delta: 2 });
const labels = c => Array.from(I.cardOf(c)?.set || [], o => o.label);
function open(c) {
  const security = I.cardOf(c)?.set.find(o => o.id === "to-security");
  assert(security, "Security missing from " + labels(c));
  security.fn();
  return labels(c);
}
for (const privateGuard of [false, true]) {
  if (privateGuard) {
    president = false;
    agent.t._protUnit = "wallet1";
    C.protection.get = id => id === "wallet1" ? {
      principal: { kind: "player" }, fundingSource: "wallet", memberPedRefs: [agent.t],
    } : null;
    C.cityOrders2.claim(() => null);
  }
  assert(C.cityOrders2.hasSecurity());
  assert(I.touchOn(soldier), "battle units must be targetable");
  assert.deepEqual(open(I.chosen()), ["Shoot", "Kill"]);
  I.choose(null);
  for (const c of [cop, civilian, remote]) {
    const peer = c === remote;
    if (peer) assert(I.touchOn(remote));
    const target = peer ? I.chosen() : c;
    assert.deepEqual(labels(target), peer ? ["Security"] : ["Grab", "Threaten", "Security"]);
    const orders = open(target);
    assert.deepEqual(orders.slice(0, 3), ["Shoot", "Detain", "Kill"]);
    assert.deepEqual(Array.from(I.listOf(target), o => o.key), ["i", "j", "k", "l"].slice(0, orders.length));
    if (!peer && c === cop) {
      I.cardOf(target).set.find(o => o.id === "order-shoot").fn();
      const active = C.cityOrders2.forceOrder();
      assert(active && active.mode === "shoot" && active.target === cop.t && active.crew.includes(agent.t));
      C.cityOrders2.standDown(true);
    }
    if (peer) {
      C.net.players.delete(7);
      assert.equal(I.stepOf(), null, "lost peer must invalidate the order page");
      C.net.players.set(7, {});
    }
    I.choose(null);
  }
}
agent.t.armed = false;
assert(!open(cop).includes("Shoot"), "unarmed guards cannot shoot");
I.choose(null);
C.protection.get = () => null;
C.cityOrders2.claim(() => null);
assert(!C.cityOrders2.hasSecurity());
assert(!labels(cop).includes("Security"), "ordinary interactions must not be called Security");
print({ frontier, phone, targets: "officer, civilian, peer, soldier", details: "president, private, unarmed, none" });
