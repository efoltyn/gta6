// Run the actual barrier, gate and reserve logic without a scene or GPU.
// Front contacts are a controlled input. The store and officer travel are stubbed.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const tips = [], alarms = [], reserves = [], events = [];
const gate = { x: 0, z: 0 }, flank = { x: -75, z: 3 };
let onPost = 10, there = 8;
const CBZ = {
  game: { mode: "city" }, crowds: { S: {}, cap: () => 2000 },
  presidency: { site: () => ({ gate }), emit: (kind, data) => { if (kind === "protest") events.push(data.phase); } },
  protection: {
    alarm: (x, z, reason) => alarms.push(reason),
    gateDefenseCount: () => ({ onPost, total: 10, guards: [] }),
  },
  pushables: { tip: r => tips.push(r.x) },
};
const context = vm.createContext({ window: { CBZ, THREE: { Vector3: class {}, Quaternion: class {} } }, console });
function load(file, seam, probe) {
  const source = readFileSync(new URL("../src/city/" + file + ".js", import.meta.url), "utf8");
  assert.ok(source.includes(seam), file + " test seam");
  vm.runInContext(source.replace(seam, probe + "\n" + seam), context, { filename: file + ".js" });
}
load("mob", "\n  CBZ.mob = {", "CBZ.physics = {barOf, holdOf, tickBar, tickTemper};");
load("president_public", "\n  CBZ.presidentPublic = {", "CBZ.gate = {PROT, PEN, racksGo, gateResponse, holdingGate, gateOrder, gateBar, setFlank: fn => { flankFor = fn; }};");
const { PROT, PEN, racksGo, gateResponse, holdingGate, gateOrder, gateBar, setFlank } = CBZ.gate;
const { barOf, holdOf, tickBar, tickTemper } = CBZ.physics;
CBZ.mob.lineOf = () => ({ officers: 8, there });
CBZ.mob.reinforce = (id, n, from) => { assert.equal(from, flank); reserves.push(n); return n; };
setFlank(() => flank);
Object.assign(PROT, {
  active: true, gateAlert: 0, pressT: 0, reserveT: 0, reserve: 0, mob: 1, mobLine: 1,
  pen: { gate, out: { x: 0, z: 1 }, along: { x: 1, z: 0 } },
});
PEN.recs = [-12, -6, -3, 0, 3, 6, 12].map(x => ({ x, z: 6 }));
const m = {
  stage: "rally", rest: true, agents: new Array(1600), size: 80000, frontContacts: 200,
  bar: barOf(gateBar()), anger: .2, mood: 0, jolt: 0, fatigue: 0, seed: 1, slot: 0, copsDown: 0, give: 0, push: 0, holdF: 0,
  hotT: 0, t: 0, shoveT: 0, back: 0, press: 0, events: [], centroid: gate, at: gate, quiet: true,
};
function advance(seconds) {
  for (let i = 0; i < seconds * 4; i++) {
    m.t += .25;
    CBZ.now = m.t * 1000;
    tickTemper(m, .25);
    tickBar(m, .25);
    gateResponse({ ...m, hold: m.holdF, fighting: !!m.clash }, .25);
    if (m.stage === "confront" && m.give > .3 && m.push > 0) racksGo(m.give);
  }
}
advance(90);
assert.equal(m.stage, "rally");
assert.equal(holdingGate(m), false);
assert.deepEqual([m.give, m.fatigue, alarms.length, reserves.length, tips.length], [0, 0, 0, 0, 0]);
const intact = holdOf(m);
onPost = 5;
advance(1);
assert.ok(holdOf(m) < intact);
onPost = 10;
m.anger = .98;
m.clash = { on: true };
advance(35);
assert.equal(m.give, 0);
assert.equal(alarms.length, 0);
m.clash = null;
m.frontContacts = 0;
advance(25);
assert.equal(m.give, 0);
assert.equal(alarms.length, 0);
const contactAt = m.t;
m.frontContacts = 200;
there = 0;
advance(1);
assert.equal(alarms.length, 0);
while (m.give < 1.3 && m.t < contactAt + 50) advance(.25);
assert.ok(m.give >= 1.3);
assert.equal(holdingGate(m), true);
assert.equal(tips[0], 0);
assert.deepEqual(events, ["contact"]);
assert.equal(reserves.length, 0, "the first squad has not arrived");
assert.ok(Math.abs(m.bar.brace() - .45) < 1e-6);
assert.ok(holdOf({ ...m, fatigue: 0 }) < intact, "fallen racks weaken the actual mob barrier");
there = 8;
while (m.stage !== "breach" && m.t < contactAt + 150) advance(.25);
assert.equal(m.stage, "breach");
assert.equal(holdingGate(m), true);
assert.deepEqual(events, ["contact", "last-stand"]);
assert.deepEqual(reserves, [8]);
assert.equal(alarms.length, 2);
PROT.breached = true;
assert.equal(gateOrder("shield").ok, false);
// A crowd backing off loses its accumulated shove. The next brief
// contact must not count as the previous crowd still pressing forward.
PROT.breached = false;
for (let i = 0; i < 120; i++) gateResponse({ stage: "rally", mood: "calm", push: 0 }, .25);
assert.equal(PROT.pressT, 0);
assert.equal(holdingGate({ stage: "rally", mood: "calm" }), false);
assert.equal(alarms.length, 2);
assert.deepEqual(reserves, [8]);
console.log("PASS", { tips, alarms, reserves, events, gateLostAfterContact: m.t - contactAt });
