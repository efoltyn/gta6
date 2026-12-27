// Exercise the actual diary -> office queue -> touch prompt -> map handoff.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const noop = () => {};
const element = () => ({
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  style: {}, addEventListener: noop, appendChild: noop, getContext: () => ({}),
  setAttribute: noop, getAttribute: () => null, removeAttribute: noop,
  querySelector: element, querySelectorAll: () => [],
});
const document = {
  body: element(), createElement: element, createDocumentFragment: element,
  getElementById: id => ["fullMap", "fullMapCanvas"].includes(id) ? element() : null,
  addEventListener: noop, querySelector: () => null, querySelectorAll: () => [],
};
const events = [];
let isPresident = true, riding = false, launcher = null;
const limo = { pos: { x: -8, z: 15 } };
const C = {
  game: { mode: "city", state: "playing" }, CONFIG: {}, touchMode: true,
  city: { arena: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 } },
  onAlways: noop, onUpdate: noop, cityArmorFireMode: () => launcher,
  presidency: {
    status: () => ({ seat: "home" }), current: () => ({ kind: isPresident ? "player" : "npc" }),
    site: () => ({ cx: -10, cz: 21 }), emit: (type, detail) => events.push({ type, ...detail }),
  },
  motorcade: { active: () => riding ? { phase: "drive" } : null, car: () => limo },
};
class Scratch {}
const ctx = vm.createContext({
  CBZ: C, THREE: { Vector3: Scratch, Quaternion: Scratch, Euler: Scratch, Box3: Scratch },
  document, console, performance, addEventListener: noop, setTimeout: noop, clearTimeout: noop,
});
ctx.window = ctx;

// Expose just the otherwise private entry points in this VM.
function load(file, hooks = "") {
  const text = readFileSync(new URL("../src/" + file + ".js", import.meta.url), "utf8");
  vm.runInContext(text.replace(/\}\)\(\);\s*$/, hooks + "\n})();"), ctx, { filename: file });
}
load("city/campaign_ui");
load("systems/fullmap", "CBZ.setPicker = p => { PICK = p; };");
load("city/president_office", "CBZ.office = { converse, AIDE, M };");
load("city/president_public", "CBZ.diary = { remind, stateOf, B, cancelItem };");

const { office, diary, campaignUI: UI, fullMap: map } = C;
office.AIDE.ped = { name: "Alex" };
diary.B.inside = { x: 5, z: 7 };
let seq = 0;
function invite(kind = "visit", stage) {
  const it = { id: "event-" + ++seq, kind, place: { x: 30, z: 33, name: "Market Park", stage } };
  diary.remind(it);
  const m = office.M.aideQ.shift();
  assert.equal(m?.id, "pub:" + it.id);
  office.converse(m, "aide");
  const prompt = UI.cinematic();
  assert(prompt, "missing touch choices");
  assert.equal(prompt.left, null, "schedule should not have a countdown");
  return { it, slots: prompt.slots };
}
async function answer(id) {
  assert.equal(UI.choose(id), id);
  await Promise.resolve();
}
for (const [kind, stage, yes, no, label, x, z] of [
  ["speech", "balcony", "Give balcony speech", "Cancel speech", "Balcony door upstairs", 5, 7],
  ["speech", "rally", "Speak at Market Park", "Cancel rally", "Rally at Market Park", 30, 33],
  ["visit", null, "Visit Market Park", "Cancel visit", "Motorcade to Market Park", -8, 15],
  ["motorcade", null, "Ride to Market Park", "Cancel trip", "Motorcade to Market Park", -8, 15],
]) {
  const { it, slots } = invite(kind, stage);
  assert.deepEqual({ ...slots }, { left: yes, right: no });
  assert.equal(map.waypoint(), null, "prompt alone rerouted the player");
  await answer("yes");
  const state = diary.stateOf(it);
  assert.equal(state.phase, "pending", "a reminder must not start the event");
  assert.deepEqual({ ...map.waypoint() }, { x, z, label, fireControl: false });
  assert.equal(state.pin, map.waypoint());
  diary.cancelItem(it, "lockdown");
  assert.equal(map.waypoint(), null, "cancelled event left its pin on the map");
}

C.motorcade.car = () => null;
const trip = invite().it;
await answer("yes");
assert.equal(map.waypoint().x, -10);
assert.equal(map.waypoint().z, 16.5, "missing car should direct to motor court");
const mine = map.setWaypoint(11, 5, "My shop", { exact: true });
diary.cancelItem(trip, "lockdown");
assert.equal(map.waypoint(), mine, "event cleanup removed the replacement pin");

const skipped = invite().it;
await answer("no");
assert.equal(diary.stateOf(skipped).phase, "cancelled");
assert(events.some(e => e.type === "appearance" && e.phase === "cancel" && e.place === skipped.place && e.reason === "cancelled"));
assert.equal(map.waypoint(), mine);

// Conditions can change while the aide is waiting for an answer.
for (const guard of ["ride", "patriot", "mlrs", "picker", "missed", "removed"]) {
  const it = invite().it;
  riding = guard === "ride";
  launcher = ["patriot", "mlrs"].includes(guard) ? guard : null;
  isPresident = guard !== "removed";
  if (guard === "picker") C.setPicker({ x: 19, z: 21 });
  if (guard === "missed") diary.stateOf(it).phase = "missed";
  await answer("yes");
  assert.equal(map.waypoint(), mine, guard + " changed the player's waypoint");
  if (guard === "picker") assert.equal(map.picking().x, 19, "moved the open target picker");
  riding = false; launcher = null; isPresident = true; C.setPicker(null);
}

// Only calendar invitations lose the timer. Ordinary and urgent asks keep theirs.
for (const [urgent, seconds] of [[false, 16], [true, 8]]) {
  C.presidentOffice.offer({ topic: "budget", line: "Approve?", who: { name: "Alex" }, via: "aide", urgent });
  office.converse(office.M.aideQ.shift(), "aide");
  assert.equal(UI.cinematic().left, seconds);
  await answer("no");
}
console.log("Appearance invitations passed: touch labels, timers, destinations, cancellation, routing guards and replacement pins.");
