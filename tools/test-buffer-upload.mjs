// Real patched Three over fake GL. The only simulated GC event is a weak
// reference expiring before the next upload of a packed static attribute.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fakeGL, fakeCanvas } from "./lib/fake-gl.mjs";

globalThis.self = globalThis;
const T = createRequire(import.meta.url)("../src/vendor/three.r187.js");
const gl = fakeGL({ parallel: false });
const renderer = new T.WebGLRenderer({ canvas: fakeCanvas(gl), context: gl });
const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1, .1, 100);
const C = globalThis.CBZ = {
  isMobileDevice: true, renderer, scene, camera, CONFIG: {}, net: { active: true },
  steps: fn => (...args) => { for (const _ of fn(...args)) {} },
  pacer: () => () => false,
};
for (const file of ["instcull", "batch", "heldpack"]) {
  Function("window", "self", "document", "THREE", "setInterval", "Worker", "addEventListener",
    readFileSync("src/core/" + file + ".js", "utf8").replace("CBZ.held = { stats:", "CBZ.weak = (h, b) => { const s = h._cbzZ; zR[s] = b ? new WeakRef(b) : null; if (b) zOff[s] = 0; }; CBZ.early = (h, b) => { if (b) readies.set(h._cbzZ, { b: b, at: 0 }); else readies.delete(h._cbzZ); }; CBZ.held = { stats:"))({ CBZ: C, THREE: T }, globalThis, {}, T, () => {}, undefined, () => {});
}
const card = globalThis.__cbzCard, K = globalThis.__cbzGLAttr.get(gl);
const { stats } = C.held;
const copies = new Map(), expected = new Map();
const bufferData = gl.bufferData;
gl.bufferData = function (target, array) {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  copies.set(array.buffer, array.buffer.byteLength);
  assert.deepEqual(bytes, expected.get(card.g)[target === gl.ELEMENT_ARRAY_BUFFER ? "index" : currentAttr(array)]);
  return bufferData.apply(this, arguments);
};
gl.getBufferSubData = () => assert.fail("unexpected readback");
function currentAttr(array) {
  if (array instanceof Float32Array) return "position";
  if (array instanceof Uint8Array) return "color";
  if (array instanceof Int16Array) return "normal";
  throw Error(array.constructor.name);
}
const attrs = g => [...Object.values(g.attributes), g.index];
function fixture(count, id) {
  const g = new T.BufferGeometry(), snapshots = {};
  expected.set(g, snapshots);
  function attach(name, Type, width, size) {
    const raw = new Type(size * width + 7).subarray(7);
    for (let i = 0; i < raw.length; i++) raw[i] = (id * 7 + i) % 113;
    const a = new T.BufferAttribute(raw, width, name === "normal" || name === "color");
    snapshots[name] = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength).slice();
    if (name === "index") g.setIndex(a);
    else g.setAttribute(name, a);
  }
  attach("position", Float32Array, 3, count);
  attach("normal", Int16Array, 4, count);
  attach("color", Uint8Array, 4, count);
  attach("index", count > 65535 ? Uint32Array : Uint16Array, 1, count * 3);
  g.boundingSphere = new T.Sphere(new T.Vector3(), 100);
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true }));
  mesh.position.z = -4;
  scene.add(mesh);
  return g;
}
const geometries = Array.from({ length: 20 }, (_, i) => fixture(16000 + 3 * i, i));
C.held.all(scene, true);
const upload = card.upload;
assert.equal(typeof upload, "function");
function measure(useScratch) {
  card.upload = useScratch ? upload : null;
  copies.clear();
  const start = { ...stats };
  for (let n = 0; n < 4; n++) {
    for (const g of geometries) for (const a of attrs(g)) {
      assert.ok(a._cbzZ);
      C.weak(a);
    }
    renderer.render(scene, camera);
    assert.equal(renderer.info.render.calls, geometries.length);
    for (const g of geometries) {
      for (const a of attrs(g)) {
        assert.equal(K.get(a).size, C.held.size(a)[0]);
        assert.equal(a._cbzUploaded, true);
        assert.equal(a._cbzArr, null);
      }
      K.cbz.forget(g);
    }
  }
  assert.equal(C.held.card().mb, 0);
  return { uploads: stats.bufferCount - start.bufferCount, bytes: stats.bufferBytes - start.bufferBytes,
    distinctBackings: copies.size, backingBytes: [...copies.values()].reduce((a,b) => a+b, 0),
    borrowed: stats.uploadBorrowBytes - start.uploadBorrowBytes };
}
const normal = measure(false), borrowed = measure(true);
assert.equal(borrowed.uploads, normal.uploads);
assert.equal(borrowed.bytes, normal.bytes);
assert.equal(normal.backingBytes, normal.bytes);
assert.equal(borrowed.borrowed, normal.bytes);
assert.equal(borrowed.distinctBackings, 1);
assert.ok(borrowed.backingBytes <= 1048576);
console.log({ normal, borrowed });

// The owner may still hold and edit the original. An upload callback can
// itself request mutable data, and an edited version must upload normally.
const g = geometries[0], a = g.attributes.position;
const source = new Float32Array(expected.get(g).position.buffer);
C.weak(a, source.buffer);
source[17] = -37;
assert.equal(upload(a), undefined);
card.g = g;
K.update(a, gl.ARRAY_BUFFER);
assert.equal(a.array[17], -37);
K.remove(a);
const b = g.attributes.normal, c = g.attributes.color;
let mutable;
b.onUpload(() => { mutable = b.array; });
K.update(b, gl.ARRAY_BUFFER);
assert.ok(mutable instanceof Int16Array);
assert.ok(!copies.has(mutable.buffer));
mutable[0] = -299;
b.needsUpdate = true;
K.update(b, gl.ARRAY_BUFFER);
K.update(c, gl.ARRAY_BUFFER);
assert.equal(b.array[0], -299);
assert.equal(K.get(b).version, b.version);
assert.deepEqual(new Uint8Array(c.array.buffer), expected.get(g).color);
const ix = g.index;
for (const flag of ["_cbzCuts", "_cbzPkIndex", "_cbzQ", "_cbzQn", "_cbzKeep"]) {
  ix[flag] = true;
  assert.equal(upload(ix), undefined);
  ix[flag] = false;
}
ix.setUsage(T.DynamicDrawUsage);
assert.equal(upload(ix), undefined);
ix.setUsage(T.StaticDrawUsage);
C.early(ix, expected.get(g).index.buffer);
assert.equal(upload(ix), undefined);
C.early(ix);
C.CONFIG.HELD_PACKED = false;
assert.equal(upload(ix), undefined);
C.CONFIG.HELD_PACKED = true;
// A wall can be damaged while packed. Its pending cut must be applied
// immediately before the real index upload, including after a cold return.
ix._cbzCuts = [{ h: {}, i0: 6, n: 6 }];
new Uint16Array(expected.get(g).index.buffer).fill(0, 6, 12);
K.update(ix, gl.ELEMENT_ARRAY_BUFFER);
assert.equal(ix._cbzCuts, null);
assert.deepEqual(ix.array.slice(6, 12), new Uint16Array(6));
const large = fixture(90000, 26);
C.held.all(scene, true);
const pos = large.attributes.position;
C.weak(pos);
assert.equal(upload(pos), undefined);
card.g = large;
K.update(pos, gl.ARRAY_BUFFER);
assert.equal(K.get(pos).size, 1080000);
assert.equal(C.gpuOnlyStats.reads, 0);
console.log("PASS identical bytes, lengths, draws, mutable access, active writers, cuts and fallbacks");
