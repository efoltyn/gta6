#!/usr/bin/env node
// Both city variants use the same impact bus and world-space player body.
// Exercise the actual composers and collision grid without a renderer.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";

for (const frontier of [false, true]) {
  const { CBZ: C, THREE, load, update } = carWorld({ phone: true });
  const hits = [], knocks = [], by = { pos: { x: 25, y: 2, z: 10 } }, replay = {};
  Object.assign(C, {
    FRONTIER: frontier, city: { playerActor: C.player }, colliders: [], platforms: [],
    cityPeds: [], cityCops: [], cityMedics: [], floorAt: () => 0,
    cityHurtPlayer: (...args) => hits.push(args),
    body: { knockdown: () => knocks.push(true), hit: () => knocks.push(true) }
  });
  for (const f of ["systems/physics", "systems/modecaps", "weapons/munitiontable", "systems/breach", "city/crashfx", "systems/impactbus"]) load("src/" + f + ".js");
  function hit(x, feet, y, kind = "grenade", extra = {}) {
    C.player.pos = { x, y: feet, z: 0 };
    hits.length = knocks.length = 0;
    C.detonate(0, y, 0, kind, { by, replay, quiet: true, ...extra });
    assert.ok(hits.length <= 1, "one hit per explosion");
    return hits[0]?.[0] || 0;
  }
  const floor = top => ({ minX: -4, maxX: 4, minZ: -4, maxZ: 4, top });
  const street = hit(2, 0, 0);
  assert.equal(street, C.blastPlayerDamage(2, 6, 1));
  assert.equal(hit(2, 32, 32), street, "upper storey outside street footprint");
  assert.equal(hits[0][5], by);
  assert.equal(hits[0][7].replay, replay);
  assert.equal(hits[0][7].point.y, 32);
  assert.equal(hit(0, 32, 0), 0);
  assert.equal(hit(0, 0, 32, "jdam"), 0);
  assert.equal(hit(0, 32, 0, "jdam"), 0);
  assert.ok(hit(0, 32, 32, "jdam") > 100);
  assert.equal(hit(0, 32, 32, "jdam", { noDamage: true }), 0);
  assert.equal(hit(0, 32, 32, "grenade", { noDamage: true }), 0);
  assert.ok(hit(0, 3.2, 0) > 0 && hits[0][0] < street, "open vertical falloff");
  C.platformAddMany([floor(0.14), floor(3.2)]);
  assert.equal(hit(2, 0.14, 0), C.blastPlayerDamage(Math.hypot(2, .14), 6, 1));
  assert.equal(hit(0, 3.2, 0), 0, "slab protects upstairs");
  assert.equal(knocks.length, 0);
  assert.equal(hit(0, 0, 3.2), 0, "slab protects downstairs");
  assert.equal(knocks.length, 0);
  assert.equal(hit(2, 3.2, 3.2), street);
  assert.ok(hit(0, 3.2, 0, "bomb") > 100, "room-destroying charge");
  C.platformRemoveMany([...C.platforms]);
  C.colliderAdd({ minX: .9, maxX: 1.1, minZ: -2, maxZ: 2, y0: 0, y1: 3 });
  assert.equal(hit(2, 0, 1), 0, "intact wall");
  assert.equal(knocks.length, 0);
  assert.equal(hit(2, 3.2, 4.2), street, "wall below player");
  C.player._aircraft = { hp: 100 };
  assert.equal(hit(2, 85, 0), 0);
  assert.equal(hit(2, 85, 85, "grenade", { airburst: true }), street);
  C.player._aircraft = null;
  C.player.driving = true;
  assert.equal(hit(-2, 0, 0), street);
  // Fire into an airborne obstacle near the pilot. The regular damage
  // wrapper and the missile's wider proximity fuse must not stack.
  C.city.arena = { root: new THREE.Group(), lots: [] };
  C.munitions = { claimFlares: () => 0, flareOff() {}, acquire: () => new THREE.Group(),
    spec: () => ({ L: 3, burn: 1 }), release() {}, motorFlare() {} };
  for (const f of ["aircraftphysics", "aircraft", "playeraircraft"]) load("src/city/" + f + ".js");
  C.colliderAdd({ minX: -1, maxX: 1, minZ: 0, maxZ: 1, y0: 80, y1: 90 });
  function missile(x) {
    const pos = C.player.pos = new THREE.Vector3(x, 85, -1);
    const craft = C.player._aircraft = { pos, hp: 220, maxHp: 220, onGround: false };
    hits.length = 0;
    assert.ok(C.cityFireMissile(0, 85, -10, 0, 0, 1, { byPlayer: false, munition: "aam", silent: true }));
    for (let i = 0; i < 10 && C.cityMissileStats().live; i++) update(42, 0.02);
    assert.equal(C.cityMissileStats().live, 0);
    return 220 - craft.hp;
  }
  const near = missile(2);
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(near - hits[0][0] * .82 / .18) < 1e-6, "one cockpit hit");
  const far = missile(17);
  assert.ok(far > 0, "wider aircraft splash still reaches the pilot");
  assert.equal(hits.length, 0);
  console.log((frontier ? "Frontier" : "Gang City") + " passed. Street and tower damage " + street + " HP, intact floor and wall 0 HP. Aircraft direct " + near.toFixed(2) + " HP, proximity " + far + " HP.");
}
