// Three small numbers a corner lie on the card as four (tools/three/build.mjs). The renderer's own buffer list over
// an in-memory card: what is sent whole and in pieces, and what every reader of core/batch.js gets back, is what was there.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fakeGL, fakeCanvas } from "./lib/fake-gl.mjs";
globalThis.self = globalThis;
const T = createRequire(import.meta.url)("../src/vendor/three.r187.js"), gl = fakeGL({ parallel: false }), store = new Map(), bound = new Map(), steps = [];
const view = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
globalThis.WebGL2RenderingContext = Object.getPrototypeOf(gl).constructor === Object ? class { static [Symbol.hasInstance]() { return true; } } : gl.constructor;
Object.assign(gl, { BYTE: 5120, UNSIGNED_BYTE: 5121, SHORT: 5122, UNSIGNED_SHORT: 5123, UNSIGNED_INT: 5125, FLOAT: 5126, COPY_READ_BUFFER: 36662, COPY_WRITE_BUFFER: 36663, TIMEOUT_EXPIRED: 37147, WAIT_FAILED: 37149, ALREADY_SIGNALED: 37146,
  bindBuffer: (t, b) => bound.set(t, b), deleteBuffer: (b) => store.delete(b),
  bufferData: (t, x) => store.set(bound.get(t), typeof x === "number" ? new Uint8Array(x) : view(x).slice()),
  bufferSubData: (t, at, x, from = 0, n = x.length - from) => store.get(bound.get(t)).set(view(x.subarray(from, from + n)), at),
  getBufferSubData: (t, at, x, from = 0, n = x.length - from) => view(x.subarray(from, from + n)).set(store.get(bound.get(t)).subarray(at, at + n * x.BYTES_PER_ELEMENT)),
  copyBufferSubData: (r, w, i, j, n) => store.get(bound.get(w)).set(store.get(bound.get(r)).subarray(i, i + n), j),
  fenceSync: () => ({}), clientWaitSync: () => gl.ALREADY_SIGNALED, deleteSync() {}, flush() {}, isContextLost: () => false,
  vertexAttribPointer: (i, size, type, norm, step) => steps.push(step),
});
const renderer = new T.WebGLRenderer({ canvas: fakeCanvas(gl), context: gl }), scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1, 0.1, 100);
const C = globalThis.CBZ = { isMobileDevice: false, renderer, scene, camera, CONFIG: {}, steps: (f) => f, pacer: () => () => false };
for (const f of ["instcull", "batch"]) Function("window", "self", "document", "THREE", "setInterval", "addEventListener", readFileSync(new URL("../src/core/" + f + ".js", import.meta.url), "utf8"))({ CBZ: C, THREE: T }, globalThis, {}, T, () => {}, () => {});
const K = globalThis.__cbzGLAttr.get(gl), N = 70001, some = (A, n, k) => { const a = new A(n); for (let i = 0; i < n; i++) a[i] = (i * 7919 + k) % 65521; return a; };
for (const [k, A] of [[1, Int8Array], [2, Uint8Array], [3, Uint16Array], [4, Uint8ClampedArray]]) {
  const g = new T.BufferGeometry(), src = some(A, N * 3, k), a = new T.BufferAttribute(src.slice(), 3, true), four = new T.BufferAttribute(some(A, N * 4, k), 4, true);
  const P = new T.BufferAttribute(some(Float32Array, N * 3, k), 3); g.setAttribute("position", P); g.setAttribute("normal", a); g.setAttribute("color", four);
  g.boundingSphere = new T.Sphere(new T.Vector3(), 100); const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true })); m.frustumCulled = false; scene.add(m); steps.length = 0; renderer.render(scene, camera); scene.remove(m);
  const d = K.get(a), E = A.BYTES_PER_ELEMENT; assert.equal(d.wide, 4); assert.equal(K.get(four).wide, 0); assert.equal(K.get(P).wide, 0); assert.equal(d.size, src.byteLength); assert.equal(store.get(d.buffer).length, N * 4 * E);
  if (steps.length) for (const s of steps) assert.equal(s % 4, 0, "a step of " + s);
  const there = () => { const s = new A(store.get(d.buffer).buffer); for (let i = 0; i < N; i++) for (let c = 0; c < 4; c++) if (s[i * 4 + c] !== (c < 3 ? src[i * 3 + c] : 0)) return false; return true; };
  assert(there());
  for (const [at, n] of [[5, 1], [100, 301], [N * 3 - 2, 2]]) { for (let i = at; i < at + n; i++) a.array[i] = src[i] = (src[i] ^ 85) & 127; a.addUpdateRange(at, n); } a.needsUpdate = true; K.update(a, gl.ARRAY_BUFFER); assert(there());
  for (let i = 0; i < src.length; i++) a.array[i] = src[i] = (src[i] + 1) & 127; a.needsUpdate = true; K.update(a, gl.ARRAY_BUFFER); assert(there());
  a.array = null; assert(C.batchReadbackGeo(g)); assert(a.array.length === src.length && a.array.every((v, i) => v === src[i]));
  a.array = null; const it = C.batchFetchSteps([g]); let r = it.next(); while (!r.done) r = it.next(); assert.equal(r.value.length, 1); assert(a.array.length === src.length && a.array.every((v, i) => v === src[i]));
}
console.log("PASS three numbers lie as four: whole, in pieces, read at once and behind a fence;", steps.length, "steps looked at");
