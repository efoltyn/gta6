#!/usr/bin/env node
// tools/trunk-person-interact-check.mjs — headless end-to-end check proving that
// standing at a car trunk when a person walks up lets you interact with BOTH
// the trunk ([E] Open / Shut / Take out) AND the person ([I/J/K/L] + [HOLD E] Grab),
// regardless of whether you look at the person or at the car/trunk.
//   node tools/trunk-person-interact-check.mjs
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sysInteractSrc = fs.readFileSync(path.join(root, "src/systems/interactions.js"), "utf8");
const cityInteractSrc = fs.readFileSync(path.join(root, "src/city/interactions.js"), "utf8");

// Minimal DOM + event bus harness supporting capture/bubble order like a browser
function makeEl(tag, id) {
  const classes = new Set();
  const children = [];
  const attrs = {};
  const listeners = {};
  const el = {
    tagName: (tag || "DIV").toUpperCase(),
    id: id || "",
    style: { display: "", visibility: "", opacity: "1", left: "", top: "", width: "", transform: "" },
    dataset: {},
    children,
    parentNode: null,
    isConnected: true,
    offsetWidth: 160,
    offsetHeight: 72,
    textContent: "",
    innerHTML: "",
    className: "",
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); el.className = [...classes].join(" "); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); el.className = [...classes].join(" "); },
      toggle(c, v) { if (v == null ? !classes.has(c) : v) classes.add(c); else classes.delete(c); el.className = [...classes].join(" "); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k] || null; },
    appendChild(ch) { ch.parentNode = el; children.push(ch); return ch; },
    removeChild(ch) { const i = children.indexOf(ch); if (i >= 0) children.splice(i, 1); ch.parentNode = null; return ch; },
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
    getBoundingClientRect() { return { left: 100, top: 100, right: 200, bottom: 136, width: 100, height: 36 }; },
    querySelector(sel) {
      if (sel === ".wverb") return findClass(el, "wverb");
      if (sel === ".wsub") return findClass(el, "wsub");
      if (sel === ".wkey") return findClass(el, "wkey");
      return null;
    },
    querySelectorAll(sel) {
      if (sel === ".wprompt .tpill") {
        const out = [];
        walk(el, (n) => { if (n.className && n.className.includes("tpill")) out.push(n); });
        return out;
      }
      return [];
    },
    closest(sel) {
      let cur = el;
      while (cur) {
        if (sel === ".wprompt" && cur.className && cur.className.includes("wprompt")) return cur;
        cur = cur.parentNode;
      }
      return null;
    },
  };
  return el;
}
function walk(n, fn) { fn(n); for (const c of n.children || []) walk(c, fn); }
function findClass(rootEl, cls) {
  let hit = null;
  walk(rootEl, (n) => { if (!hit && n.className && n.className.split(/\s+/).includes(cls)) hit = n; });
  return hit;
}

const byId = {};
const body = makeEl("body");
const interactPanel = makeEl("div", "interact");
const interactName = makeEl("div", "interactName");
const interactNote = makeEl("div", "interactNote");
const interactOpts = makeEl("div", "interactOpts");
interactPanel.appendChild(interactName);
interactPanel.appendChild(interactNote);
interactPanel.appendChild(interactOpts);
body.appendChild(interactPanel);
byId.interact = interactPanel;
byId.interactName = interactName;
byId.interactNote = interactNote;
byId.interactOpts = interactOpts;

const doc = {
  body,
  createElement(t) { return makeEl(t); },
  getElementById(id) {
    if (byId[id]) return byId[id];
    let hit = null;
    walk(body, (n) => { if (!hit && n.id === id) hit = n; });
    return hit;
  },
  querySelectorAll() { return []; },
};

const winListeners = { keydown: { cap: [], bub: [] }, keyup: { cap: [], bub: [] } };
function addEventListener(type, fn, cap) {
  const bucket = winListeners[type];
  if (!bucket) return;
  (cap ? bucket.cap : bucket.bub).push(fn);
}
function dispatchKey(type, key) {
  const e = {
    key,
    repeat: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    stopped: false,
    target: body,
    preventDefault() { e.defaultPrevented = true; },
    stopImmediatePropagation() { e.stopped = true; },
  };
  for (const fn of winListeners[type].cap) {
    if (e.stopped) break;
    fn(e);
  }
  for (const fn of winListeners[type].bub) {
    if (e.stopped) break;
    fn(e);
  }
  return e;
}

class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  applyMatrix4() { return this; }
  lerpVectors(a, b, t) { this.x = a.x + (b.x - a.x) * t; this.y = a.y + (b.y - a.y) * t; this.z = a.z + (b.z - a.z) * t; return this; }
  project() { this.x = 0; this.y = 0; this.z = 0.5; return this; }
}
class Box3 {
  makeEmpty() { return this; }
  setFromObject() { return this; }
  isEmpty() { return true; }
}
const THREE = { Vector3: Vec3, Box3 };

const updates = [];
const always = [];
let nowMs = 1000;
const CBZ = {
  game: { mode: "city", state: "playing", cash: 500, cityInv: {} },
  CONFIG: {},
  player: { pos: new Vec3(0, 0, 0), dead: false, driving: false },
  cam: { yaw: 0 }, // yaw=0 looks along -z
  camera: { updateMatrixWorld() {}, getWorldDirection(v) { v.set(0, 0, -1); return v; }, matrixWorld: { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,1.6,0,1] } },
  el: { interact: interactPanel },
  colliders: [],
  platforms: [],
  economyMode() { return true; },
  onThirdDriving(order, fn) { this.onUpdate(order, fn); },
  onUpdate(order, fn) { updates.push({ order, fn }); updates.sort((a, b) => a.order - b.order); },
  onAlways(order, fn) { always.push({ order, fn }); always.sort((a, b) => a.order - b.order); },
};

const win = { CBZ, THREE, innerWidth: 1440, innerHeight: 900, document: doc, addEventListener, getComputedStyle: (el) => el.style };
win.window = win;
const sandbox = {
  window: win, CBZ, THREE, document: doc, console, addEventListener,
  getComputedStyle: (el) => el.style,
  performance: { now: () => nowMs },
  innerWidth: 1440, innerHeight: 900,
};
vm.createContext(sandbox);
vm.runInContext(sysInteractSrc, sandbox);
vm.runInContext(cityInteractSrc, sandbox);

const I = CBZ.interactions;
let log = [];
CBZ.cityTrunkUse = () => { log.push("trunk-open"); return true; };
CBZ.cityDoorEnter = () => { log.push("door-enter"); return true; };
CBZ.cityTryNearestRide = () => { log.push("ride-enter"); return true; };

// Register a ped + car + grab/mug/recruit options matching city/interact.js + city/restrain.js
const state = { ped: null, car: null, counter: null, gunDrawn: false };
CBZ.cityCurrentWeapon = () => (state.gunDrawn ? { gun: true, key: "pistol" } : null);
CBZ.cityHasGun = () => state.gunDrawn;

I.registerSource({
  id: "src-gunpoint", kind: "ped:gunpoint", layers: ["ped:civ", "ped"], prio: 0, gunpoint: true, driving: false,
  find(px, pz, ctx, push) { if (ctx.gunDrawn && state.ped) push(state.ped, Math.hypot(state.ped.pos.x - px, state.ped.pos.z - pz)); },
});
I.registerSource({
  id: "src-ped", kind: "ped", layers: ["ped:civ", "ped"], prio: 6, driving: false,
  find(px, pz, ctx, push) { if (state.ped) push(state.ped, Math.hypot(state.ped.pos.x - px, state.ped.pos.z - pz)); },
});
I.registerSource({
  id: "src-car", kind: "vehicle", layers: ["vehicle"], prio: 3, driving: false,
  find(px, pz, ctx, push) { if (state.car) push(state.car, Math.hypot(state.car.pos.x - px, state.car.pos.z - pz)); },
});
I.registerZone({
  id: "zone-counter", kind: "counter", prio: 10, driving: false,
  find() { return state.counter; },
  options: [{ id: "counter-buy", slot: "e", label: "Buy", onSelect() { log.push("counter-buy"); } }],
});

I.describe("ped", (p) => ({ label: p.name }));
I.describe("ped:gunpoint", (p) => ({ label: p.name }));
I.register("ped:civ", { id: "ped-recruit", slot: "i", prio: 40, label: "Recruit", onSelect() { log.push("ped-recruit"); } });
I.register("ped:civ", { id: "ped-mug", slot: "j", prio: 10, bad: true, label: "Mug", onSelect() { log.push("ped-mug"); } });
I.register("ped:civ", { id: "gp-rob", slot: "i", needsGunDrawn: true, bad: true, label: "Rob", onSelect() { log.push("gp-rob"); } });
I.register("ped:civ", { id: "gp-hostage", slot: "j", needsGunDrawn: true, bad: true, label: "Grab", onSelect() { log.push("gp-hostage"); } });
I.register("ped", { id: "rs-hand-grab", slot: "e", hold: true, prio: 20, bad: true, label: "Grab", onSelect() { log.push("ped-grab"); } });
I.register("vehicle", { id: "car-get-in", slot: "e", ride: true, label: "Get in", onSelect() { log.push("car-get-in"); } });

function tick(dt, armPins) {
  nowMs += dt * 1000;
  if (armPins) armPins();
  for (const u of updates) u.fn(dt);
  for (const a of always) a.fn(dt);
}
function settle(armPins) {
  for (let i = 0; i < 6; i++) tick(0.05, armPins);
}

let fails = 0;
function check(ok, msg) {
  if (!ok) fails++;
  console.log((ok ? "ok   " : "FAIL ") + msg);
}

// ============================================================================
// SCENARIO 1: Standing at trunk, person walks up straight ahead (looking at person!)
// AND car-door [F] is ALSO armed closer in look direction!
// ============================================================================
state.car = { pos: new Vec3(0, 0, -2.5) };
state.ped = { name: "Marcus", pos: new Vec3(1.2, 0, -1.6) }; // off to right-front
state.counter = null;
state.gunDrawn = false;
// Look DIRECTLY at Marcus (fc ≈ 1.0, fp(trunk) ≈ 0.8)
CBZ.cam.yaw = Math.atan2(-state.ped.pos.x, -state.ped.pos.z);
const armTrunkAndDoor = () => {
  CBZ.prisonPrompt("car-door", "@cityDoorEnter", "Sit", { at: { x: 0.9, y: 1.0, z: -1.4 }, d2: 0.8, key: "F", city: true });
  CBZ.prisonPrompt("car-trunk", "@cityTrunkUse", "Open", { at: { x: 0, y: 0.95, z: -0.9 }, d2: 0.9, key: "e", bind: true, city: true });
};
settle(armTrunkAndDoor);

check(CBZ.prisonPromptShownFor("e")?.id === "car-trunk", "1a. car-trunk [E] beats unbound car-door [F] even when looking toward door/person");
check(I.current()?.target === state.ped, "1b. person is live target on #interact card");
check(CBZ.cityUseOwner("e") === "pill", "1c. useOwner('e') is 'pill' (trunk) even while looking straight at person");
check(interactOpts.innerHTML.includes("Recruit") && interactOpts.innerHTML.includes("HOLD E") && interactOpts.innerHTML.includes("Grab"),
  "1d. person card keeps BOTH I/J options AND [HOLD E] Grab visible alongside trunk [E]");

// Tap E → opens TRUNK (not person!)
log = [];
dispatchKey("keydown", "e");
tick(0.08, armTrunkAndDoor);
dispatchKey("keyup", "e");
check(log.join(",") === "trunk-open", "1e. tap E opens TRUNK while looking at person (got: " + log.join(",") + ")");

// Hold E → grabs PERSON (not trunk!)
log = [];
dispatchKey("keydown", "e");
for (let i = 0; i < 10; i++) tick(0.05, armTrunkAndDoor); // 0.50s > 0.38s
dispatchKey("keyup", "e");
check(log.join(",") === "ped-grab", "1f. hold E grabs PERSON without toggling trunk (got: " + log.join(",") + ")");

// Press I → interacts with PERSON!
log = [];
dispatchKey("keydown", "i");
check(log.join(",") === "ped-recruit", "1g. press I interacts with PERSON (got: " + log.join(",") + ")");

// Press J → interacts with PERSON!
log = [];
dispatchKey("keydown", "j");
check(log.join(",") === "ped-mug", "1h. press J interacts with PERSON (got: " + log.join(",") + ")");

// Press F → still enters the CAR!
log = [];
dispatchKey("keydown", "f");
check(log.join(",") === "ride-enter", "1i. press F enters CAR via ride router (got: " + log.join(",") + ")");

// ============================================================================
// SCENARIO 2: Looking straight at the CAR TRUNK while person stands beside it!
// SILENT_RIDE (src-car) must NOT hide the person's card!
// ============================================================================
CBZ.cam.yaw = 0; // dead-on looking at car/trunk at (0, -2.5), ped at (1.2, -1.6) has face ≈ 0.8
settle(armTrunkAndDoor);
check(I.current()?.target === state.ped, "2a. looking dead-on at car trunk STILL keeps nearby person live (SILENT_RIDE does not hide person)");
check(CBZ.prisonPromptShownFor("e")?.id === "car-trunk", "2b. trunk [E] pill is live when looking at trunk");
log = [];
dispatchKey("keydown", "e"); tick(0.05, armTrunkAndDoor); dispatchKey("keyup", "e");
dispatchKey("keydown", "i");
check(log.join(",") === "trunk-open,ped-recruit", "2c. can open trunk (E) AND recruit person (I) while facing trunk (got: " + log.join(",") + ")");

// ============================================================================
// SCENARIO 3: Gunpoint at trunk (gun drawn, person in aim cone)
// ============================================================================
state.gunDrawn = true;
CBZ.cam.yaw = Math.atan2(-state.ped.pos.x, -state.ped.pos.z);
settle(armTrunkAndDoor);
check(I.current()?.gunpoint === true && I.current()?.target === state.ped, "3a. gunpoint target active on person");
check(CBZ.cityUseOwner("e") === "pill", "3b. trunk still owns [E] during gunpoint");
log = [];
dispatchKey("keydown", "e"); // no hold-E under gunpoint → fires immediately on keydown!
dispatchKey("keydown", "i");
check(log.join(",") === "trunk-open,gp-rob", "3c. under gunpoint: E opens trunk immediately AND I robs person (got: " + log.join(",") + ")");

// ============================================================================
// SCENARIO 4: Non-living card with REAL tap-E (counter) vs trunk pin compares look
// ============================================================================
state.gunDrawn = false;
state.ped = null;
state.counter = { x: 1.5, z: -0.2 }; // right side
CBZ.cam.yaw = Math.atan2(-state.counter.x, -state.counter.z); // looking straight at counter
const armTrunkOnly = () => {
  CBZ.prisonPrompt("car-trunk", "@cityTrunkUse", "Open", { at: { x: 0, y: 0.95, z: -0.9 }, d2: 0.5, key: "e", bind: true, city: true });
};
settle(armTrunkOnly);
check(CBZ.cityUseOwner("e") === "card", "4a. real non-alias tap-E card (counter) wins E when looked at squarely");
log = [];
dispatchKey("keydown", "e");
check(log.join(",") === "counter-buy", "4b. pressing E uses counter when looking at counter (got: " + log.join(",") + ")");

// ============================================================================
// SCENARIO 5: Side door alone (not near trunk) -> car-door [F] still shows normally
// ============================================================================
state.counter = null;
CBZ.prisonPromptClear("car-trunk");
const armDoorOnly = () => {
  CBZ.prisonPrompt("car-door", "@cityDoorEnter", "Drive", { at: { x: 0.9, y: 1.0, z: -1.4 }, d2: 0.8, key: "F", city: true });
};
settle(armDoorOnly);
check(CBZ.prisonPromptShown()?.id === "car-door", "5a. away from trunk, car-door [F] still shows normally");

console.log(fails ? `\nTRUNK-PERSON-INTERACT: ${fails} FAILED` : "\nTRUNK-PERSON-INTERACT: ALL PASS");
process.exit(fails ? 1 : 0);
