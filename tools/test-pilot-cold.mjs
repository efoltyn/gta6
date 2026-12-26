// Local, no map generation or browser. Compare --direct with menu selection in
// separate processes, because airframe templates intentionally survive a flight.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const arg = flag => process.argv.includes("--" + flag);
const G = loadGame({device:"phone", frontier:arg("frontier"), linkFrames:10});
const C = G.CBZ, M = C.milModels;
C.studio ||= {}; C.studio.root = "src/";
C.army.io.text = async rel => readFileSync(process.cwd() + "/src/" + rel,"utf8");
C.loopHold = true; C.game.mode = "city";
C.city.arena = {root:new G.THREE.Group()}; C.scene.add(C.city.arena.root);
const variant = ["harrier","f15","f16","rafale"].find(arg);
const fighter = !!variant || arg("fighter"), id = variant || (fighter ? "f35" : "b2_spirit");
const label = variant ? {harrier:"AV-8B Harrier II",f15:"F-15 Eagle",f16:"F-16 Fighting Falcon",rafale:"Rafale"}[id] : fighter ? "F-35A LIGHTNING II" : "B-2 SPIRIT";
// Observe the real template generator without changing its return value.
const ms = () => Number(process.hrtime.bigint()) / 1e6;
const costs = [];
let ready = false;
C.milModels = Object.create(M, {prepare: {value:function* (unit,opts) {
  assert.equal(unit,id);
  const steps = M.prepare(unit,opts);
  for (;;) {
    const t = ms(), step = steps.next();
    costs.push(ms()-t);
    if (step.done) { ready = true; return step.value; }
    yield step.value;
  }
}}});
C.game.cityOrigin = "exec";
C.setCityOriginPlane(label);
await G.play(5);
assert.ok(!M.has(id), "a non-pilot should not load the model");
C.game.cityOrigin = "pilot";
if (arg("direct")) M.load([id]);
else {
  C.setCityOriginPlane(label);
  C.setCityOriginPlane("Private Jet");
  await G.play(8);
  assert.equal(costs.length, 0, "stale aircraft was prepared");
  C.setCityOriginPlane(label);
}
for (let i=0; i<80 && !(arg("direct") ? M.has(id) : ready); i++) await G.play(1);
assert.equal(ready,!arg("direct"));
assert.ok(M.has(id));
assert.ok(!M.has(fighter ? "b2_spirit" : "f35"));
const heading = Math.PI/2, x = -338, z = -700;
const t0 = ms(), rec = C.citySpawnMilitaryUnit(id,x,z,heading,{hot:false}), t1 = ms();
const craft = C.cityAirborneStart(rec,{here:true,x,z,alt:130,speed:103,heading}), t2 = ms();
const u = craft.group.userData, state = u.rig.state;
G.print("pilot", {id, direct:arg("direct"), pieces:costs.length, maxPiece:Math.max(0,...costs), totalPrep:costs.reduce((a,b)=>a+b,0), build:t1-t0, enter:t2-t1, role:craft.airClass, gear:state.gearK,
  pos:[state.px,state.py,state.pz], fighter:C.cityIsFighter(craft), ammo:craft.ammo, bombs:craft.bombAmmo, errors:G.errors.slice(0,2)});
assert.equal(craft.airClass, fighter ? "jet" : "airliner");
assert.equal(C.cityIsFighter(craft), fighter);
assert.equal(craft.ammo, variant ? 4 : fighter ? 24 : 8);
if (!fighter) {
  assert.equal(craft.bombAmmo,16);
  craft.bombAmmo--;
  C.strategicEquipB2(craft);
  assert.equal(craft.bombAmmo,15, "first update may not replenish a released bomb");
}
assert.equal(state.gearK,0);
if (variant) {
  assert.equal(craft.flightProfile, variant);
  assert.deepEqual(Array.from(craft.pos.toArray()),[x,130,z]);
  assert.ok(!craft.hover);
} else assert.deepEqual([state.px,state.py,state.pz],[x,130,z]);
assert.ok(u.pilot.visible && !craft.onGround);
assert.equal(G.errors.length,0);
