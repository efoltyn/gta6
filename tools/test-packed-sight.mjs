// A signal at Main Street disappeared while its lenses were still drawn.
// Run with node tools/test-packed-sight.mjs. No renderer or city build required.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const scope = {};
scope.window = scope.self = scope;
vm.runInNewContext(readFileSync(new URL('../src/core/sight.js', import.meta.url), 'utf8'), scope);
const {CBZ, __cbzSoft} = scope;
const render = {frame: 1};
CBZ.renderer = {info: {render}};
const elements = new Float32Array(16);
CBZ.camera = {matrixWorld: {elements}};
const packed = {userData: {packLets: {}}};
const ordinary = {userData: {drawDist: 180}};
const signal = [-96.05, 4.9, -698.2];
const cutoff = (eye) => CBZ.softCut(Math.hypot(...signal.map((n, i) => n - eye[i])), 180);
elements.set([-111, 3.2, -697.8], 12);
assert.equal(cutoff([0, 0, 0]), 1);
const eye = [...__cbzSoft(packed)];
assert.equal(cutoff(eye), 0);
assert.equal(eye[3], 0); // Per-instance distance lives in r3.w
assert.deepEqual([...__cbzSoft(ordinary)], [...eye.slice(0, 3), 180]);
assert.deepEqual([...__cbzSoft(packed)], eye);
assert.deepEqual([...__cbzSoft({userData: {}})], [0, 0, 0, 0]);
elements[12] -= 146;
render.frame++;
const fade = cutoff(__cbzSoft(packed));
assert.ok(fade > 0 && fade < 1);
elements[12] -= 70;
render.frame++;
assert.equal(cutoff(__cbzSoft(packed)), 1);
console.log('PASS packed draws follow camera, preserve per-instance fade and disappear at range');
