// Exercise the game's real codec and worker message protocol, including
// non-aligned source offsets, in-flight edits, and independent recovery.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const src = readFileSync("src/core/heldpack.js", "utf8");
const C = { isMobileDevice: true, arrayDoor: {}, gpuOnlyStats: { tick: 0 } };
const world = { CBZ: C };
let worker;
class Loopback {
  constructor(source) {
    const impl = { postMessage: (data, transfer) => {
      this.onmessage({ data: structuredClone(data, { transfer }) });
    } };
    Function("self", source.code)(impl);
    this.postMessage = (data, transfer) => impl.onmessage({ data: structuredClone(data, { transfer }) });
    worker = this;
  }
}
Function("window", "self", "document", "setInterval", "Worker", "URL", "Blob",
  src.replace("CBZ.held = { stats:", "CBZ.test = { PACKER, CHUNK, intern, queue, hire, sendOff, takeBack }; CBZ.held = { stats:")
)(world, world, {}, () => {}, Loopback, { createObjectURL: (b) => b }, class { constructor(parts) { this.code = parts.join(""); } });
const { PACKER, CHUNK, intern, queue, hire, sendOff, takeBack } = C.test;
let seed = 1, planar = 0, delta = 0, mixed = 0, checked = 0;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed >>> 24; }
for (const T of [Float32Array, Uint32Array, Int16Array, Uint16Array, Int8Array, Uint8Array, Uint8ClampedArray]) {
  const b = T.BYTES_PER_ELEMENT;
  for (const st of [0, 1, 2, 3, 4, 16]) for (const n of [1, 31, 768, 2049, CHUNK / b - 1, CHUNK / b, 3 * CHUNK / b + 17]) {
    const a = new T(n + 11).subarray(7, 7 + n);
    const bits = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < bits.length; i++) {
      bits[i] = i < CHUNK ? (i % 4 === 3 ? 63 : random()) : i < CHUNK * 2 ? i & 7 : random();
    }
    const pieces = [];
    for (let i = 0; i < bits.length; i += CHUNK) pieces.push(PACKER.piece(a, st, i));
    if (pieces.some(p => p[0])) planar++;
    if (pieces.some(p => !p[0])) delta++;
    if (new Set(pieces.map(p => p[0])).size > 1) mixed++;
    assert.deepEqual(new Uint8Array(PACKER.whole(pieces, bits.length, b, b === 1 ? 0 : st)), bits);
    checked += bits.length;
  }
}
assert(planar && delta && mixed);
// Equal lookup signatures are insufficient. A non-sampled byte differs.
const same = new Uint8Array(1024), other = same.slice();
other[23] = 7;
assert.equal(intern(same), intern(same.slice()));
assert.notEqual(intern(same), intern(other));
assert.equal(hire(), worker);
function job(T, n, st) {
  const src = new T(n + 8).subarray(5, n + 5);
  for (let i = 0; i < src.length; i++) src[i] = (i % 7) + 1;
  const h = { _cbzArr: src, _cbzAsk: true, version: 1, _cbzSeen: 10 };
  queue.push(h, st);
  return [h, src.slice()];
}
let initial;
for (let rep = 0; rep < 15; rep++) {
  const edits = job(Uint16Array, 4301, 1)[0], pair = [job(Float32Array, 14001, 3),job(Float32Array, 14001, 3)];
  const tasks = [...pair,job(Uint8Array, 3001, 3),job(Int16Array, 4321, 3)];
  sendOff(1500000);
  edits._cbzArr[3] = 987;
  edits.version++;
  takeBack();
  assert.equal(edits._cbzZ, undefined);
  assert.equal(edits._cbzArr[3], 987);
  assert.equal(C.held.card().flying, 0);
  for (const [h, expected] of tasks) {
    assert(h._cbzZ);
    h._cbzZ.r = { deref: () => undefined }; // discard last reference to original
    const restored = C.held.open(h);
    assert.deepEqual(restored, expected);
  }
  pair[0][0]._cbzArr[0] = -123;
  assert.equal(pair[1][0]._cbzArr[0], 1);
  if (!rep) initial = C.held.stats.stageBytes;
  assert.equal(C.held.stats.stageBytes, initial);
}
console.log({ checked, planar, delta, mixed, sent: C.held.stats.sentBytes, allocated: initial });

// Synchronous table reads reuse scratch space; a subsequent body, terrain
// edit or context restoration must still see an independent exact source.
const snapshots = [];
for (let i=0; i<6; i++) snapshots.push(job(i&1 ? Int16Array : Float32Array, 16501+i, i+1));
sendOff(1500000);
takeBack();
for (const [h] of snapshots) h._cbzZ.r = {deref:()=>undefined};
const scratch = snapshots.map(([h],i)=>C.held.borrow(h,i));
const created = C.held.stats.scratchBytes;
for (const [i,[h,expected]] of snapshots.entries()) {
  assert.deepEqual(scratch[i],expected);
  assert.equal(h._cbzArr,null);
  assert(h._cbzZ);
  scratch[i].fill(9);
  assert.deepEqual(C.held.borrow(h,i),expected);
}
assert.equal(C.held.stats.scratchBytes,created);
for (const [i,[h,expected]] of snapshots.entries()) {
  const restored=C.held.open(h);
  assert.deepEqual(restored,expected);
  assert.notEqual(scratch[i].buffer,restored.buffer);
}
console.log('Six scratch slots and immutable compressed sources passed');
