// Run the real mobile shelf with a controllable Image loader and upload clock.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";

const code = readFileSync(new URL("../src/core/texfree.js", import.meta.url), "utf8");
const sweeps = [], urls = new Set(), owners = new WeakMap();
let now = 10000, next = 0, pending;
class Image {
  constructor(src) {
    this.currentSrc = src;
    this.naturalWidth = this.naturalHeight = 512;
    this.complete = true;
  }
  set src(url) { this.currentSrc = url; pending = this; }
}
class Registry {
  constructor(fn) { this.drop = fn; }
  register(obj, url) { owners.set(obj, () => this.drop(url)); }
  unregister(obj) { return owners.delete(obj); }
}
const URLStore = {
  createObjectURL() { const u = "blob:test-" + ++next; urls.add(u); return u; },
  revokeObjectURL(u) { assert(urls.delete(u), "only revoke owned, live URLs"); }
};
const renderer = { properties: new WeakMap() };
const C = { deviceClass:"phone", isMobileDevice:true, renderer };
const root = { CBZ:C, THREE:{ Texture:class {}, CanvasTexture:class {} }, URL:URLStore,
  fetch:async u => { assert(u === "blob:caller" || urls.has(u)); return { blob:async () => ({}) }; } };
const doc = { createElement:() => ({ getContext:() => ({drawImage(){}}) }) };
Function("window","self","URL","setInterval","Image","HTMLImageElement","performance","document","FinalizationRegistry",code)(
  root, root, URLStore, fn => sweeps.push(fn), Image, Image, { now:() => now }, doc, Registry
);
const sweep = () => { sweeps[0](); now += 5000; };
const t = { source:{data:new Image("blob:caller")}, version:1 };
renderer.properties.set(t, { __webglInit:true, __version:1 });
async function start() {
  pending = null;
  root.__cbzTexIn(t);
  sweep(); sweep(); await tick();
  assert(pending);
}
for (let i = 0; i < 24; i++) {
  const previous = t.source.data;
  await start();
  pending.onload({type:"load"});
  assert.equal(t.source.data, pending);
  assert.equal(pending.onload, null);
  assert.equal(pending.onerror, null);
  assert.equal(owners.has(previous), false);
  assert(urls.has(t.source.data.currentSrc));
  assert.equal(urls.size, 1);
}
const live = t.source.data;
await start(); pending.onerror({type:"error"});
assert.equal(t.source.data, live);
assert.equal(urls.size, 1);
assert.equal(pending.onload, null);
await start(); t.source.data = new Image("blob:caller"); pending.onload({type:"load"});
assert.notEqual(t.source.data, pending);
assert.equal(urls.size, 1);
owners.get(live)();
assert.equal(urls.size, 0);
renderer.properties.delete(t);

// A held board and a large packed photo can outlast their upload caches.
const board = { image:{ width:3072, height:1024, _cbzTexRefs:[], _cbzRead:"held" } };
const scratch = root.__cbzTexImage(board), area = scratch.width * scratch.height;
assert(area > 1 && scratch !== board.image);
const photo = { version:1, _cbzPack:{ z:Uint32Array.of(2*1024*1024+1,0x1a2b3c4d), w:1024, h:1024, v:1 } };
const image = C.texUnpacked(photo);
assert.equal(image, C.texUnpacked(photo));
sweep();
assert.equal(image, C.texUnpacked(photo));
sweep();
assert.equal(scratch.width * scratch.height, 1);
sweep();
const again = C.texUnpacked(photo);
assert.notEqual(again, image);
assert.deepEqual(again.data, image.data);
assert.equal(new Uint32Array(again.data.buffer)[0], 0x1a2b3c4d);
const restored = root.__cbzTexImage(board);
assert.equal(restored.width * restored.height, area);
assert.equal(board.image.width, 3072);
console.log("PASS 24 photo replacements, failure, stale source, URL ownership, idle caches and byte-exact repaints", { scratchBytes:area*4, decodedBytes:image.data.length });
