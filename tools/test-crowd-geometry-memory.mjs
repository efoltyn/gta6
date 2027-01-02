// Pure Node. Drive the real texture upload callback without a renderer.
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';
const { CBZ: C, errors, print } = loadGame({ device: 'phone', frontier: process.argv.includes('--frontier') });
globalThis.Worker = undefined; // The harness worker stub accepts jobs without completing them.
const F = C.faces;
const charts = new Set();
for (const tier of [1, 2]) for (const look of [0, 1, 2, 3]) {
  const a = F.head(F.idOf({ form: 'm', seed: 12 }), tier, 0, look);
  const b = F.head(F.idOf({ form: 'f', seed: 21, years: 2 }), tier, 2, look);
  assert.equal(a.index, b.index);
  assert.equal(a.attributes.uv, b.attributes.uv);
  assert.notEqual(a.attributes.position, b.attributes.position);
  assert.notEqual(a.attributes.bodyFx, b.attributes.bodyFx);
  assert.equal(a.attributes.position.count, a.attributes.uv.count);
  for (const i of a.index.array) assert.ok(i < a.attributes.position.count);
  charts.add(a.index);
}
assert.equal(charts.size, 3);
const bake = C.crowdGPU.bake();
const expected = bake.data.slice();
let atlas, holder;
const upload = C.freeDataAfterUpload, after = C.held.after;
C.freeDataAfterUpload = t => {
  if (t.image.data === bake.data) atlas = t;
  return upload(t);
};
C.renderer.capabilities = { maxVertexTextures: 16, maxTextureSize: 4096 };
assert.ok(C.crowdGPU.ok());
assert.ok(atlas);
C.held.after = (h, flag) => {
  if (h.array === bake.data) holder = h;
  return after(h, flag);
};
atlas.onUpdate(atlas);
C.held.after = after;
assert.ok(holder);
// The original bytes count as collected from the start, so the decoder must restore them.
const Weak = globalThis.WeakRef; globalThis.WeakRef = class { deref() {} };
for (let i = 0; i < 200 && !holder._cbzZ; i++) C.held.frame(1/60);
globalThis.WeakRef = Weak;
assert.ok(holder._cbzZ);
const packed = C.held.size(holder)[1];
assert.equal(holder._cbzArr, null);
assert.ok(Object.getOwnPropertyDescriptor(bake, 'data').get);
assert.deepEqual(new Uint8Array(bake.data.buffer), new Uint8Array(expected.buffer));
assert.equal(bake.data, atlas.image.data);
assert.deepEqual(errors, []);
print({ charts: charts.size, original: expected.byteLength, packed });
