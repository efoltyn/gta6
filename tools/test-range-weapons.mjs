#!/usr/bin/env node
// CPU-only. Exercise the actual city grant, armour, shot, rig, and avatar
// paths so a new catalog row can't silently appear as a fallback pistol.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = file => readFileSync(new URL("../" + file, import.meta.url));
const ctx = vm.createContext({
  console, performance, navigator: { userAgent: "" }, document: { addEventListener() {} },
  CBZ: { onThirdDriving() {}, onUpdate() {}, CONFIG: {}, player: {}, game: { mode: "city", state: "playing" } },
});
ctx.window = ctx.self = ctx;
for (const file of [
  "vendor/three.r187", "weapons/weapon-data", "weapons/ballistics", "weapons/weapon-scale",
  "weapons/optics", "weapons/appearances/sidearm", "weapons/appearances/range",
  "systems/armour", "systems/actorweapons", "systems/audio", "city/economy", "city/combat",
]) vm.runInContext(read("src/" + file + ".js").toString(), ctx, { filename: file });

const { THREE: T, CBZ: c } = ctx, b = c.ballistics;
const socket = new T.Group();
const actor = { isPlayer: true, armed: true, char: { sockets: { thirdPersonWeapon: socket } } };
const rows = [], icons = JSON.parse(read("assets/icons/items/index.json")).icons;
for (const [name, rounds, mode, cart, round, hands, power] of [
  ["Kestrel", 18, "semi", "9x19", "9mm", 1, 1],
  ["Tempest", 30, "auto", "556", "556", 2, 1],
  ["Ranger", 20, "semi", "762lr", "762x51", 2, 4],
]) {
  const id = name.toLowerCase(), w = c.weaponById(id), stock = c.cityEcon.ITEMS[name];
  assert(w.cityOnly && c.cityEcon.stockFor("guns").includes(name));
  assert.equal(c.cityGunIdOf(name), id);
  assert.equal(stock.gun, id);
  assert.equal(stock.dmg, w.damage);
  assert.equal(stock.rof, w.fireDelay);
  assert.equal(w.fireMode, mode);
  assert.equal(w.auto, mode === "auto");
  assert.equal(w.magSize, rounds);
  assert.equal(w.mag, stock.ammo);
  assert.equal(w.reserve % rounds, 0);
  assert.equal(w.interval, w.fireDelay);
  assert.equal(w.reloadTime, w.reload);
  c.cityGiveWeapon(name);
  assert.equal(c.equippedWeapon(), w);
  assert.equal(c.cityCurrentWeapon(), stock);
  assert.equal(c.holds.hands(id), hands);
  assert.equal(c.holds.hands(id, { view: "fp", aimed: true }), 2);
  for (const alias of [name, id, w.label]) {
    assert.equal(c.gunVoiceName(alias), w.sfx);
    assert.equal(c.weaponIdFromName(alias), id);
  }
  const gun = b.gun(id);
  assert.equal(gun.cart, cart);
  assert.equal(b.cartOf(id), b.CART[cart]);
  assert.equal(c.armour.roundOf(id), c.armour.ROUNDS[round]);
  const speed = b.muzzleV(id, w), drag = b.dragOf(id, w);
  assert.equal(speed, w.v0);
  assert.equal(drag, w.dragK);
  assert(Math.abs(b.poi(speed, drag, gun.zero, gun.zero, gun.sightH)) < 1e-8);
  assert(b.tof(speed, drag, w.range) > w.range / speed);
  assert(b.vAt(speed, drag, w.range) < speed);
  assert.equal(c.weaponFalloffMul(w, w.dropStart), 1);
  assert(Math.abs(c.weaponFalloffMul(w, w.range) - w.minDamage) < 1e-6);

  actor.weapon = name;
  const held = c.syncActorWeapon(actor);
  assert.equal(held.userData.weaponId, id);
  assert.equal(held.parent, socket);
  assert.equal(held.scale.x, c.weaponHeldScale(id));
  assert.equal(socket.children.length, 1);
  actor.weapon = id;
  assert.equal(c.syncActorWeapon(actor), held);
  const model = c.buildActorWeapon(id);
  model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.scale.setScalar(1);
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model), a = model.userData.anchors;
  assert(a.mag.well && a.charge && a.grip && a.support && a.trigger && a.muzzle);
  assert.equal(a.optic.mag, power);
  assert.equal(c.weaponOptic(w).mag, power);
  assert.equal(!!model.getObjectByName("_baseOptic"), power > 1);
  assert(model.getObjectByName("part_mag"));
  assert(model.getObjectByName(hands === 1 ? "part_slide" : "part_charge"));
  const length = (bounds.max.z - bounds.min.z) / a.k;
  assert(Math.abs(length - w.real.len) < 0.002, id + " length " + length);
  assert(Math.abs(bounds.min.z - a.muzzle.pos.z) < 1e-5);
  assert(Math.abs((a.sight.front.y - a.muzzle.pos.y) / a.k - gun.sightH) < 0.001);
  let meshes = 0, triangles = 0, bore = 0;
  model.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const geo = o.geometry;
    for (const field of ["position", "normal"]) assert(geo.attributes[field].array.every(Number.isFinite));
    triangles += (geo.index || geo.attributes.position).count / 3;
    if (o.userData.weaponBore) {
      bore++;
      const end = new T.Box3().setFromObject(o);
      assert(Math.abs(end.min.z - bounds.min.z) < 1e-5);
    }
  });
  assert.equal(bore, 1);
  rows.push({ name, rounds, mode, cart, speed, power, lengthMM: Math.round(1000 * length), meshes, triangles });
  assert(c.lockWeapon(id));
  assert.equal(c.hasWeapon(id), false);
}
assert.equal(new Set(rows.map(r => icons["gun|" + r.name.toLowerCase()])).size, rows.length);
for (const row of rows) {
  const image = read("assets/icons/items/" + icons["gun|" + row.name.toLowerCase()]);
  assert.equal(image.toString("ascii", 8, 12), "WEBP");
}
console.log(JSON.stringify(rows, null, 2));
