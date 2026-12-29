// Run the actual town sheet, mesh, and fixture actions. Hold portrait delivery
// for a few ticks so we can distinguish a queued job from a displayed face.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const calls = [], photos = new Map(), requested = new Set(), attempts = [], accepted = [], pings = [];
const draw = new Proxy({
  fillText(value, ...args) { calls.push({ text: String(value), args }); },
  drawImage(image, ...args) { calls.push({ image, args }); },
  measureText(s) { return { width: String(s).length * 15 }; },
}, { get: (obj, key) => key in obj ? obj[key] : () => {} });
const world = vm.createContext({
  document: { createElement(tag) {
    assert.equal(tag, "canvas");
    return { width: 0, height: 0, getContext: () => draw };
  } },
  console,
});
world.window = world;
function load(f) {
  vm.runInContext(readFileSync(new URL("../src/" + f + ".js", import.meta.url), "utf8"), world, { filename: f });
}
load("vendor/three.r187");
const T = world.THREE;
const arena = { root: new T.Group() };
let goods, active, choicesShown;
const offer = (name, id, reward) => ({
  name, id, reward, tag: "Fugitive", ref: { name, pos: new T.Vector3(12, 0, 5), dead: false },
});
const a = offer("Iris Wong", "bo31", 3100), b = offer("Jon Bell", "bo75", 7500), c = offer("Ana Ruiz", "bo94", 9400);
a.ref.pos.x = 7; c.ref.pos.x = 55;
let offers = [c, a, b];
const F = {
  height: () => 0, places: [["Juniper", 0, 0]], GOODS: { apples: { n: "apples", from: 0 } },
  trade: { want: () => [{ id: "apples", have: 0, pay: 80 }], book: () => ({ day: 1 }) },
};
const C = world.CBZ = {
  frontier: F, game: { mode: "city", state: "playing" }, city: { arena, note() {} },
  player: { pos: new T.Vector3(0, 0, 1) }, loads: { all: () => [], carried: () => null },
  cityPeds: [a.ref, b.ref, c.ref], deviceClass: process.argv.includes("--phone") ? "phone" : "desktop",
  interactions: {
    registerFixtures(spec) { if (spec.id === "goods") goods = spec; },
    then(row, choices) { assert.equal(row.k, "board"); choicesShown = choices; },
  },
  onUpdate() {}, onAlways() {},
  cityContracts: () => offers.slice(), cityContract: () => active,
  cityContractTake(id) {
    attempts.push(id);
    const q = offers.find(o => o.id === id);
    if (!q || q.ref.dead || active) return null;
    accepted.push(id);
    offers = offers.filter(o => o !== q);
    return active = { id, target: q.ref, targetName: q.name, reward: q.reward };
  },
  cityContractPing() { pings.push(active?.target); },
  cityMugshotSoon({ ped }, opts) {
    assert(C.cityPeds.includes(ped), "portraits must use the real contract target");
    assert.equal(opts.frame, "bust");
    assert(opts.w > 0 && opts.h > 0);
    requested.add(ped);
    return photos.get(ped) || null;
  },
};
load("city/verbword");
load("frontier/street");
load("frontier/goods");
const board = F.crates.boards[0] = { i: 0, x: 0, z: 0, ry: 0, A: arena, main: true };
const tick = () => { calls.length = 0; F.crates.second(.5); };
const painted = () => calls.filter(c => c.text).map(c => c.text).join(" ").toLowerCase();
function posted(q) {
  assert(painted().includes(q.name.toLowerCase()), "missing " + q.name + " on " + painted());
  assert(painted().replaceAll(",", "").includes(String(q.reward)), "missing reward " + q.reward);
}
function displayed(q) {
  const call = calls.find(c => c.image && c.image === photos.get(q.ref));
  assert(call, "missing real portrait for " + q.name);
  const [x, y, w, h] = call.args.slice(-4);
  assert(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= canvas.width && y + h <= canvas.height);
}
tick();
const poster = arena.root.children.find(m => m.isMesh && m.material.map?.isCanvasTexture);
assert(poster && poster.visible);
const texture = poster.material.map, canvas = texture.image;
const record = () => F.crates.near({}, C.player.pos.x, C.player.pos.z)?.find(r => r.k === "board");
const read = goods.verbs.find(v => v.id === "goods-read");
assert.equal(record().B, board);
assert(read.canShow(record()) && !read.canShow({ k: "crate" }));
const text = () => F.crates.reads(board).toLowerCase();
function choose(label) {
  const r = record();
  assert(r.id && r.id === record().id, "regenerated board rows must match an open choice");
  assert.equal(C.cityVerbWord(read.label(r)), label);
  choicesShown = null;
  if (C.deviceClass === "phone") {
    const tap = F.thingsNear().set.find(o => o.id === "goods-read");
    assert.equal(C.cityVerbWord(tap.label), label);
    tap.fn();
  } else read.onSelect(r);
  assert(choicesShown);
  for (const o of choicesShown) assert.equal(C.cityVerbWord(o.label), o.label, "preserve target name and price");
  return choicesShown;
}
posted(a); posted(b);
assert(!painted().includes(c.name.toLowerCase()) && !requested.has(c.ref));
assert(requested.has(a.ref) && requested.has(b.ref));
assert(text().includes(a.name.toLowerCase()) && text().includes(b.name.toLowerCase()));
const pendingVersion = texture.version;
photos.set(a.ref, { width: 112, height: 148 });
photos.set(b.ref, { width: 112, height: 148 });
tick();
assert(texture.version > pendingVersion, "portrait arrival must repaint an unchanged offer list");
displayed(a); displayed(b);
const readyVersion = texture.version;
tick();
assert.equal(texture.version, readyVersion, "static boards do not re-upload a texture every tick");
const choices = choose("Bounties");
assert.equal(choices.length, 2);
function pick(menu, q) {
  const entry = menu.find(e => e.label.includes(q.name));
  assert(entry, "choose by the person's name");
  assert(entry.label.replaceAll(",", "").includes(String(q.reward)));
  entry.fn();
}
// Recycled offer IDs and changed rewards both invalidate an open menu.
offers = [a, { ...c, id: b.id }];
tick();
posted(a); posted(c);
pick(choices, b);
offers = [a, { ...b, reward: b.reward + 500 }, c];
tick();
pick(choices, b);
assert.deepEqual(attempts, [], "stale pick must never take a different person or price");
offers = [a, b, c];
tick();
calls.length = 0;
pick(choose("Bounties"), b);
assert.deepEqual(accepted, [b.id]);
posted(b);
displayed(b);
assert(!painted().includes(a.name.toLowerCase()), "the accepted contract is shown alone");
assert.equal(choose("Track").length, 0);
assert.deepEqual(pings, [b.ref]);
active = null;
photos.set(c.ref, { width: 112, height: 148 });
tick();
posted(a); posted(c);
assert(!painted().includes(b.name.toLowerCase()));
a.ref.dead = true;
tick();
posted(c);
assert(!painted().includes(a.name.toLowerCase()));
assert.equal(choose("Take bounty").length, 0);
assert.deepEqual(accepted, [b.id, c.id], "one live offer is accepted directly");
active = null;
offers = [];
tick();
assert(!poster.visible && !record() && !text(), "empty board has no sheet or prompt");
offers = [c];
tick();
assert(poster.visible && record());
C.player.pos.x = 70;
tick();
assert(!poster.visible && !record(), "distant boards are not rendered");
console.log(C.deviceClass, "bounty board passed proximity, delayed portraits, stale choices, removal, death, direct acceptance, active ping and empty board");
